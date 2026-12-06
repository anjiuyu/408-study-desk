(function attachDagAnalysisLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DagAnalysisLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createDagAnalysisLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const MODE_META = {
    topological: {
      title: "拓扑排序实验台",
      rule: "输入简单有向图；为与关键路径共用底图，每条边同时填写 1～99 的正整数持续时间。拓扑排序只使用方向和入度。",
      pseudocode: ["计算每个顶点的入度", "把全部零入度顶点加入队列", "取队头并追加到拓扑序", "处理其每条出边并递减终点入度", "输出数不足 |V| 时判定存在环"]
    },
    "critical-path": {
      title: "关键路径实验台",
      rule: "输入 AOE 网：有向无环、活动持续时间为正整数，并且恰有一个源点和一个汇点；多源、多汇应先添加虚拟事件统一。",
      pseudocode: ["按拓扑序正向计算事件最早时刻 ve", "工期 = 汇点 ve，并初始化全部 vl", "按逆拓扑序计算事件最迟时刻 vl", "对活动求 e=ve[u] 与 l=vl[v]−w", "余量 l−e=0 的活动是关键活动"]
    }
  };
  const ATOM_LABELS = {
    initialize: "建立完整活动网络与初始入度",
    "topo-select-zero": "取出零入度顶点",
    "topo-cycle-detected": "零入度队列为空：检测有向环",
    "critical-forward-select": "正向处理下一个事件",
    "critical-init-latest": "用项目工期初始化 vl",
    "critical-backward-select": "逆拓扑序选择事件",
    "critical-backward-update": "反向收紧最迟时刻",
    "critical-backward-keep": "保留更紧的最迟约束",
    "critical-mark-edge": "零余量：标记关键活动",
    "critical-mark-ordinary": "存在余量：普通活动",
    complete: "算法完成"
  };

  let mounted = false;
  let steps = [];
  let stepIndex = 0;
  let actionStage = "look";
  let autoPlaying = false;
  let timer = null;
  let renderRun = 0;
  let renderPromise = Promise.resolve();

  function model() {
    return root?.DagAnalysisModel || (typeof require === "function" ? require("./dag-analysis-model.js") : null);
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
    return element;
  }

  function appendText(parent, x, y, value, className, anchor = "middle") {
    const text = svgElement("text", { x, y, class: className, "text-anchor": anchor });
    text.textContent = value;
    parent.append(text);
    return text;
  }

  function addDefinitions(svg) {
    const defs = svgElement("defs");
    const marker = svgElement("marker", { id: "dag-arrow", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto" });
    marker.append(svgElement("path", { d: "M 0 0 L 10 5 L 0 10 z", class: "dag-arrow-head" }));
    defs.append(marker);
    svg.append(defs);
  }

  function drawZone(svg, id, x, y, width, height, title, subtitle, aliases = "") {
    const group = svgElement("g", { class: "dag-zone", "data-dag-object": id, "data-dag-aliases": aliases });
    group.append(svgElement("rect", { x, y, width, height, rx: 18 }));
    appendText(group, x + 22, y + 31, title, "dag-zone-title", "start");
    appendText(group, x + 22, y + 54, subtitle, "dag-zone-subtitle", "start");
    svg.append(group);
  }

  function labelOf(state, id) {
    return state.graph.vertices.find(vertex => vertex.id === id)?.label || id;
  }

  function currentRefs(step) {
    return new Set(Object.values(step?.action?.[actionStage]?.refs || {}).flat().filter(Boolean));
  }

  function edgeGeometry(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / length;
    const uy = dy / length;
    return { x1: from.x + ux * 31, y1: from.y + uy * 31, x2: to.x - ux * 38, y2: to.y - uy * 38, mx: (from.x + to.x) / 2, my: (from.y + to.y) / 2, ux, uy };
  }

  function chooseDurationLabelPosition(geometry, placed) {
    const offsets = [-17, 17, -31, 31, -45, 45];
    const candidates = offsets.map(offset => ({ x: geometry.mx - geometry.uy * offset, y: geometry.my + geometry.ux * offset }));
    const score = point => placed.reduce((total, other) => total + Math.max(0, 52 - Math.hypot(point.x - other.x, point.y - other.y)), 0);
    const selected = candidates.sort((left, right) => score(left) - score(right) || left.y - right.y || left.x - right.x)[0];
    placed.push(selected);
    return selected;
  }

  function drawGraph(svg, state, step) {
    const positions = new Map(state.graph.vertices.map(vertex => [vertex.id, vertex]));
    const refs = currentRefs(step);
    const placedLabels = [];
    state.graph.edges.forEach(edge => {
      const geometry = edgeGeometry(positions.get(edge.from), positions.get(edge.to));
      const classes = ["dag-edge"];
      if (state.processedEdgeIds.includes(edge.id)) classes.push("is-processed");
      if (state.currentEdgeId === edge.id || refs.has(edge.id)) classes.push("is-current");
      if (state.criticalEdgeIds.includes(edge.id)) classes.push("is-critical");
      const line = svgElement("line", {
        x1: geometry.x1, y1: geometry.y1, x2: geometry.x2, y2: geometry.y2,
        class: classes.join(" "), "marker-end": "url(#dag-arrow)", "data-dag-edge": edge.id,
        "data-dag-aliases": `${state.currentEdgeId === edge.id ? "current|" : ""}${state.criticalEdgeIds.includes(edge.id) ? "critical|" : ""}activity`
      });
      svg.append(line);
      const labelPosition = chooseDurationLabelPosition(geometry, placedLabels);
      const duration = svgElement("g", { class: "dag-duration", "data-dag-object": `duration:${edge.id}`, "data-dag-aliases": `${edge.id}|duration` });
      duration.append(svgElement("rect", { x: labelPosition.x - 20, y: labelPosition.y - 14, width: 40, height: 27, rx: 8 }));
      appendText(duration, labelPosition.x, labelPosition.y + 5, edge.duration, "dag-duration-text");
      svg.append(duration);
    });
    state.graph.vertices.forEach(vertex => {
      const classes = ["dag-vertex"];
      if (state.topologicalOrder.includes(vertex.id)) classes.push("is-output");
      if (state.currentVertexId === vertex.id || refs.has(vertex.id)) classes.push("is-current");
      if (state.cycleDetected && !state.topologicalOrder.includes(vertex.id)) classes.push("is-cycle");
      const group = svgElement("g", { class: classes.join(" "), "data-dag-object": vertex.id, "data-dag-aliases": `${state.currentVertexId === vertex.id ? "current|" : ""}vertices` });
      group.append(svgElement("circle", { cx: vertex.x, cy: vertex.y, r: 30 }));
      if (state.currentVertexId === vertex.id) group.append(svgElement("circle", { cx: vertex.x, cy: vertex.y, r: 37, class: "dag-current-ring" }));
      appendText(group, vertex.x, vertex.y + 7, vertex.label, "dag-vertex-label");
      svg.append(group);
    });
  }

  function drawSequence(svg, state) {
    appendText(svg, 760, 100, "零入度队列", "dag-panel-heading", "start");
    appendText(svg, 760, 176, "当前拓扑序", "dag-panel-heading", "start");
    if (!state.queueIds.length) appendText(svg, 912, 133, "空", "dag-empty-text");
    state.queueIds.forEach((id, index) => {
      const x = 860 + index * 54;
      const group = svgElement("g", { class: "dag-sequence-item is-queue", "data-dag-object": model().__test.queueItemId(id), "data-dag-aliases": `${id}|queue` });
      group.append(svgElement("rect", { x, y: 109, width: 44, height: 39, rx: 8 }));
      appendText(group, x + 22, 135, labelOf(state, id), "dag-sequence-text");
      svg.append(group);
    });
    if (!state.topologicalOrder.length) appendText(svg, 912, 209, "尚未输出", "dag-empty-text");
    state.topologicalOrder.forEach((id, index) => {
      const x = 860 + index * 54;
      const group = svgElement("g", { class: "dag-sequence-item is-order", "data-dag-object": model().__test.orderItemId(id), "data-dag-aliases": `${id}|order` });
      group.append(svgElement("rect", { x, y: 185, width: 44, height: 39, rx: 8 }));
      appendText(group, x + 22, 211, labelOf(state, id), "dag-sequence-text");
      svg.append(group);
    });
  }

  function drawVertexTable(svg, state) {
    const x = 756;
    const startY = 278;
    appendText(svg, x, 255, state.scene === "topological" ? "剩余入度表" : "事件时刻表", "dag-panel-heading", "start");
    appendText(svg, x + 18, 277, "事件", "dag-table-head", "start");
    appendText(svg, x + 108, 277, "入度", "dag-table-head", "start");
    if (state.scene === "critical-path") {
      appendText(svg, x + 210, 277, "ve", "dag-table-head", "start");
      appendText(svg, x + 310, 277, "vl", "dag-table-head", "start");
    } else appendText(svg, x + 210, 277, "状态", "dag-table-head", "start");
    state.graph.vertices.forEach((vertex, index) => {
      const y = startY + index * 45;
      const classes = ["dag-table-row"];
      if (state.currentVertexId === vertex.id) classes.push("is-current");
      if (state.topologicalOrder.includes(vertex.id)) classes.push("is-output");
      const group = svgElement("g", { class: classes.join(" "), "data-dag-object": model().__test.tableRowId(vertex.id), "data-dag-aliases": `${vertex.id}|indegree|earliest|latest` });
      group.append(svgElement("rect", { x, y, width: 432, height: 38, rx: 8 }));
      appendText(group, x + 18, y + 25, vertex.label, "dag-table-text", "start");
      appendText(group, x + 108, y + 25, state.inDegreeByVertex[vertex.id], "dag-table-value", "start");
      if (state.scene === "critical-path") {
        appendText(group, x + 210, y + 25, state.earliestByVertex[vertex.id], "dag-table-value", "start");
        appendText(group, x + 310, y + 25, state.latestByVertex[vertex.id] === null ? "—" : state.latestByVertex[vertex.id], "dag-table-value", "start");
      } else appendText(group, x + 210, y + 25, state.topologicalOrder.includes(vertex.id) ? "已输出" : state.queueIds.includes(vertex.id) ? "候选" : "等待", "dag-table-text", "start");
      svg.append(group);
    });
  }

  function activityForStep(step, state) {
    const activity = state.currentActivity || step.state.currentActivity;
    if (!activity?.edgeId) return null;
    const edge = state.graph.edges.find(candidate => candidate.id === activity.edgeId);
    if (!edge) return null;
    if (state.currentActivity?.edgeId === activity.edgeId) return { ...activity, edge, revealed: true };
    return { edgeId: activity.edgeId, edge, earliest: null, latest: null, slack: null, revealed: false };
  }

  function drawCurrentFormula(svg, state, step) {
    const x = 756;
    const y = 650;
    const activity = state.scene === "critical-path" ? activityForStep(step, state) : null;
    const id = activity ? model().__test.activityRowId(activity.edgeId) : "dag:activity:none";
    const group = svgElement("g", { class: "dag-formula-box", "data-dag-object": id, "data-dag-aliases": "activity|current|result" });
    group.append(svgElement("rect", { x, y: y - 62, width: 432, height: 82, rx: 11 }));
    if (state.scene === "topological") {
      appendText(group, x + 18, y - 34, state.cycleDetected ? "队列为空但仍有未输出顶点" : "每次只处理一个零入度顶点", "dag-formula-text", "start");
      appendText(group, x + 18, y - 8, `已输出 ${state.topologicalOrder.length}/${state.graph.vertices.length}；队列 ${state.queueIds.length} 个`, "dag-formula-note", "start");
    } else if (activity) {
      appendText(group, x + 18, y - 34, `${activity.edge.labels[0]}→${activity.edge.labels[1]}：e=ve[${activity.edge.labels[0]}]，l=vl[${activity.edge.labels[1]}]−${activity.edge.duration}`, "dag-formula-text", "start");
      appendText(group, x + 18, y - 8, activity.revealed ? `e=${activity.earliest}，l=${activity.latest}，余量=${activity.slack}` : "先读取两个事件时刻，再判断余量是否为 0", "dag-formula-note", "start");
    } else {
      appendText(group, x + 18, y - 34, "正向求 ve，逆向求 vl", "dag-formula-text", "start");
      appendText(group, x + 18, y - 8, `当前工期：${state.projectDuration === null ? "待计算" : state.projectDuration}`, "dag-formula-note", "start");
    }
    svg.append(group);
  }

  function drawSummary(svg, state) {
    const group = svgElement("g", { class: "dag-summary", "data-dag-object": "result", "data-dag-aliases": "order|duration|cycle|critical" });
    appendText(group, 42, 665, state.scene === "topological" ? "当前输出" : "当前关键路径分析", "dag-summary-label", "start");
    if (state.scene === "topological") {
      appendText(group, 42, 697, state.topologicalOrder.map(id => labelOf(state, id)).join(" → ") || "尚未输出顶点", "dag-summary-value", "start");
      appendText(group, 42, 724, state.cycleDetected ? "剩余顶点构成有向环依赖" : "每条已处理边仍以浅色保留在完整图中", "dag-summary-note", "start");
    } else {
      appendText(group, 42, 697, `工期 ${state.projectDuration === null ? "—" : state.projectDuration}　关键活动 ${state.criticalEdgeIds.length} 条`, "dag-summary-value", "start");
      appendText(group, 42, 724, "零余量活动在完整图中形成一条或多条关键路径", "dag-summary-note", "start");
    }
    svg.append(group);
  }

  function renderDiagram(step, state) {
    const svg = document.getElementById("dagDiagram");
    svg.replaceChildren();
    svg.setAttribute("viewBox", "0 0 1220 750");
    addDefinitions(svg);
    drawZone(svg, "graph-zone", 18, 18, 700, 714, "完整 AOV / AOE 网络", "边始终保留；已处理边仅弱化，关键活动另有文字与线型标识", "current|activity|critical");
    drawZone(svg, "state-zone", 736, 18, 466, 714, state.scene === "topological" ? "入度、队列与拓扑序" : "拓扑序、事件时刻与活动余量", "辅助结构与左侧同一顶点、活动精确联动", "indegree|queue|order|earliest|latest|activity");
    drawGraph(svg, state, step);
    drawSequence(svg, state);
    drawVertexTable(svg, state);
    drawCurrentFormula(svg, state, step);
    drawSummary(svg, state);
    return svg;
  }

  function objectCenters() {
    const svg = document.getElementById("dagDiagram");
    const centers = new Map();
    svg?.querySelectorAll("[data-dag-object],[data-dag-edge]").forEach(node => {
      const id = node.getAttribute("data-dag-object") || node.getAttribute("data-dag-edge");
      try {
        const box = node.getBBox();
        centers.set(id, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      } catch {}
    });
    return centers;
  }

  function findObject(svg, id) {
    return [...svg.querySelectorAll("[data-dag-object],[data-dag-edge]")].find(node => {
      const aliases = (node.getAttribute("data-dag-aliases") || "").split("|").filter(Boolean);
      return node.getAttribute("data-dag-object") === id || node.getAttribute("data-dag-edge") === id || aliases.includes(id);
    });
  }

  function animateMotions(step, previousCenters, runId) {
    const svg = document.getElementById("dagDiagram");
    if (!svg || !step?.motions?.length || root?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return Promise.resolve();
    return Promise.all(step.motions.map(motion => {
      const target = findObject(svg, motion.objectId) || findObject(svg, motion.to);
      const from = previousCenters.get(motion.from) || previousCenters.get(motion.objectId);
      let box;
      try { box = target?.getBBox(); } catch { box = null; }
      if (!target || !from || !box) return Promise.resolve();
      const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const moving = target.cloneNode(true);
      moving.removeAttribute("data-dag-object");
      moving.removeAttribute("data-dag-edge");
      moving.querySelectorAll?.("[data-dag-object],[data-dag-edge]").forEach(node => { node.removeAttribute("data-dag-object"); node.removeAttribute("data-dag-edge"); });
      moving.setAttribute("class", `${moving.getAttribute("class") || ""} dag-moving`);
      const animation = svgElement("animateTransform", { attributeName: "transform", type: "translate", from: `${from.x - to.x} ${from.y - to.y}`, to: "0 0", dur: "0.72s", fill: "freeze", begin: "0s" });
      moving.append(animation);
      target.style.visibility = "hidden";
      svg.append(moving);
      return new Promise(resolve => {
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          if (runId !== renderRun) { moving.remove(); resolve(false); return; }
          if (target.isConnected) target.style.visibility = "";
          moving.remove();
          resolve(true);
        };
        animation.addEventListener("endEvent", finish, { once: true });
        setTimeout(finish, 900);
      });
    }));
  }

  function flattenRefs(refs) {
    return Object.values(refs || {}).flat().filter(Boolean);
  }

  function semanticIds(node) {
    return [node.getAttribute("data-dag-object"), node.getAttribute("data-dag-edge"), ...(node.getAttribute("data-dag-aliases") || "").split("|")].filter(Boolean);
  }

  function emphasizeStage(stage) {
    const refs = new Set(flattenRefs(steps[stepIndex]?.action?.[stage]?.refs));
    document.getElementById("dagDiagram")?.querySelectorAll("[data-dag-object],[data-dag-edge]").forEach(node => {
      const match = semanticIds(node).some(id => refs.has(id));
      node.classList.toggle("is-emphasized", match);
      node.classList.toggle("is-deemphasized", refs.size > 0 && !match);
    });
  }

  function bindDiagramInteractions(step) {
    const svg = document.getElementById("dagDiagram");
    svg?.querySelectorAll("[data-dag-object],[data-dag-edge]").forEach(node => {
      if (node.classList.contains("dag-zone") || node.classList.contains("dag-moving")) return;
      const ids = new Set(semanticIds(node));
      const linked = ACTION_STAGES.filter(stage => flattenRefs(step.action[stage].refs).some(id => ids.has(id)));
      if (!linked.length) return;
      node.classList.add("is-linked");
      node.addEventListener("mouseenter", () => emphasizeStage(linked.includes(actionStage) ? actionStage : linked[0]));
      node.addEventListener("mouseleave", () => emphasizeStage(actionStage));
      node.addEventListener("click", event => {
        event.stopPropagation();
        pause();
        actionStage = linked.includes(actionStage) ? actionStage : ["result", "decision", "look"].find(stage => linked.includes(stage)) || linked[0];
        render({ animate: actionStage === "result" });
      });
    });
  }

  function atomLabel(atom) {
    if (ATOM_LABELS[atom]) return ATOM_LABELS[atom];
    if (atom.startsWith("topo-remove-edge")) return atom.endsWith("enqueue") ? "删去出边：新顶点入队" : "删去出边：递减入度";
    if (atom.startsWith("critical-forward")) return atom.includes("update") ? "正向更新事件最早时刻" : "正向保留较长前缀";
    return atom;
  }

  function renderPseudocode(mode, atom) {
    const active = mode === "topological"
      ? atom === "initialize" ? 0 : atom === "topo-select-zero" ? 2 : atom.startsWith("topo-remove-edge") ? 3 : atom === "topo-cycle-detected" || atom === "complete" ? 4 : -1
      : atom === "initialize" || atom.startsWith("critical-forward") ? 0 : atom === "critical-init-latest" ? 1 : atom.startsWith("critical-backward") ? 2 : atom.startsWith("critical-mark") ? 3 : atom === "complete" ? 4 : -1;
    document.getElementById("dagPseudocode").replaceChildren(...MODE_META[mode].pseudocode.map((text, index) => {
      const item = document.createElement("li");
      item.textContent = text;
      item.classList.toggle("is-active", index === active);
      return item;
    }));
  }

  function renderInvariantStrip(state) {
    const items = state.scene === "topological"
      ? [["完整图", `${state.graph.vertices.length} 点 / ${state.graph.edges.length} 边`], ["零入度队列", `${state.queueIds.length} 个候选`], ["已输出", `${state.topologicalOrder.length}/${state.graph.vertices.length}`], ["判环条件", "队列空且输出不足"]]
      : [["完整图", `${state.graph.vertices.length} 事件 / ${state.graph.edges.length} 活动`], ["项目工期", state.projectDuration === null ? "正向计算中" : state.projectDuration], ["关键活动", `${state.criticalEdgeIds.length} 条`], ["核心条件", "活动余量 l−e=0"]];
    document.getElementById("dagInvariantStrip").replaceChildren(...items.map(([label, value]) => {
      const item = document.createElement("div");
      const small = document.createElement("small");
      const strong = document.createElement("b");
      small.textContent = label;
      strong.textContent = value;
      item.append(small, strong);
      return item;
    }));
  }

  function updateExplanation(step, state) {
    const meta = MODE_META[state.scene];
    document.getElementById("dagLabTitle").textContent = meta.title;
    document.getElementById("dagInputRuleText").textContent = meta.rule;
    document.getElementById("dagActionSummary").textContent = step.action.summary;
    ACTION_STAGES.forEach(stage => {
      const button = document.getElementById(`dagAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.querySelector("span").textContent = step.action[stage].text;
      button.setAttribute("aria-pressed", String(stage === actionStage));
      button.classList.toggle("is-active", stage === actionStage);
    });
    document.getElementById("dagCurrentExplanation").textContent = step.action[actionStage].text;
    document.getElementById("dagStepBadge").textContent = `${stepIndex + 1} / ${steps.length} · ${ACTION_STAGES.indexOf(actionStage) + 1}/3`;
    document.getElementById("dagStepPhase").textContent = atomLabel(step.atom);
    document.getElementById("dagStepFormula").textContent = state.scene === "topological"
      ? `队列=${state.queueIds.map(id => labelOf(state, id)).join("、") || "空"}　输出=${state.topologicalOrder.length}/${state.graph.vertices.length}`
      : state.currentActivity ? `e=${state.currentActivity.earliest}　l=${state.currentActivity.latest}　余量=${state.currentActivity.slack}` : `工期=${state.projectDuration === null ? "—" : state.projectDuration}　关键活动=${state.criticalEdgeIds.length}`;
    renderPseudocode(state.scene, step.atom);
    renderInvariantStrip(state);
  }

  function render(options = {}) {
    if (!steps.length) return Promise.resolve();
    const step = steps[stepIndex];
    const previousCenters = objectCenters();
    const runId = ++renderRun;
    const state = actionStage === "result" ? step.state : step.beforeState;
    renderDiagram(step, state);
    updateExplanation(step, state);
    emphasizeStage(actionStage);
    bindDiagramInteractions(step);
    renderPromise = options.animate && actionStage === "result" ? animateMotions(step, previousCenters, runId) : Promise.resolve();
    document.getElementById("dagPrevious").disabled = stepIndex === 0 && actionStage === "look";
    document.getElementById("dagNext").disabled = stepIndex === steps.length - 1 && actionStage === "result";
    document.getElementById("dagPlay").textContent = autoPlaying ? "暂停" : "自动播放";
    return renderPromise;
  }

  function pause() {
    if (timer) clearTimeout(timer);
    timer = null;
    autoPlaying = false;
    renderRun += 1;
  }

  async function scheduleAutoAdvance() {
    if (!autoPlaying) return;
    await renderPromise;
    if (!autoPlaying) return;
    timer = setTimeout(() => {
      timer = null;
      if (!autoPlaying) return;
      if (!nextStage(true)) { pause(); render(); return; }
      scheduleAutoAdvance();
    }, actionStage === "result" ? 350 : 850);
  }

  function nextStage(animate = true) {
    const index = ACTION_STAGES.indexOf(actionStage);
    if (index < 2) actionStage = ACTION_STAGES[index + 1];
    else if (stepIndex < steps.length - 1) { stepIndex += 1; actionStage = "look"; }
    else return false;
    render({ animate });
    return true;
  }

  function previousStage() {
    const index = ACTION_STAGES.indexOf(actionStage);
    if (index > 0) actionStage = ACTION_STAGES[index - 1];
    else if (stepIndex > 0) { stepIndex -= 1; actionStage = "result"; }
    else return false;
    render();
    return true;
  }

  function currentMode() {
    return document.getElementById("dagMode").value;
  }

  function populatePresets(preferredId) {
    const select = document.getElementById("dagPreset");
    const presets = model().PRESETS.filter(preset => preset.modes.includes(currentMode()));
    select.replaceChildren(...presets.map(preset => {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.label;
      return option;
    }));
    if (presets.some(preset => preset.id === preferredId)) select.value = preferredId;
  }

  function applyPreset() {
    const preset = model().PRESETS.find(item => item.id === document.getElementById("dagPreset").value) || model().PRESETS.find(item => item.modes.includes(currentMode()));
    if (preset) document.getElementById("dagEdges").value = preset.graph;
  }

  function rebuild() {
    pause();
    const error = document.getElementById("dagInputError");
    try {
      const mode = currentMode();
      steps = model().buildDagAnalysisSteps(document.getElementById("dagEdges").value, mode);
      const report = model().validateSteps(steps, mode);
      if (!report.valid) throw new Error(report.issues[0]);
      error.hidden = true;
      error.textContent = "";
      stepIndex = 0;
      actionStage = "look";
      render();
    } catch (problem) {
      error.textContent = problem?.message || String(problem);
      error.hidden = false;
    }
  }

  function bind() {
    document.getElementById("dagMode").addEventListener("change", () => {
      pause();
      populatePresets(document.getElementById("dagPreset").value);
      applyPreset();
      rebuild();
    });
    document.getElementById("dagPreset").addEventListener("change", () => { applyPreset(); rebuild(); });
    document.getElementById("dagBuild").addEventListener("click", rebuild);
    document.getElementById("dagPrevious").addEventListener("click", () => { pause(); previousStage(); });
    document.getElementById("dagNext").addEventListener("click", () => { pause(); nextStage(true); });
    document.getElementById("dagReset").addEventListener("click", () => { pause(); stepIndex = 0; actionStage = "look"; render(); });
    document.getElementById("dagPlay").addEventListener("click", () => {
      if (autoPlaying) { pause(); render(); return; }
      autoPlaying = true;
      render();
      scheduleAutoAdvance();
    });
    ACTION_STAGES.forEach(stage => {
      const button = document.getElementById(`dagAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.addEventListener("click", () => { pause(); actionStage = stage; render({ animate: stage === "result" }); });
      button.addEventListener("mouseenter", () => emphasizeStage(stage));
      button.addEventListener("mouseleave", () => emphasizeStage(actionStage));
      button.addEventListener("focus", () => emphasizeStage(stage));
      button.addEventListener("blur", () => emphasizeStage(actionStage));
    });
  }

  function mount() {
    if (!document.getElementById("dagDiagram")) return;
    if (!mounted) {
      mounted = true;
      bind();
      populatePresets();
      applyPreset();
      rebuild();
    } else render();
  }

  return { mount, pause, rebuild, MODE_META, ACTION_STAGES, get steps() { return steps; }, get stepIndex() { return stepIndex; }, get actionStage() { return actionStage; } };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/dag-analysis-lab.js");
