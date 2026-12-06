(function attachGraphTraversalLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GraphTraversalLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createGraphTraversalLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const MODE_META = {
    dfs: {
      title: "深度优先搜索（DFS）",
      frontier: "递归调用栈",
      rule: "简单无向图；邻接点按顶点名称升序检查。DFS 在首次进入顶点时标记访问，递归栈保存尚未完成的调用。",
      pseudocode: [
        "依次选择指定起点及其余未访问顶点作为分量根",
        "访问 u，并压入 u 的递归栈帧",
        "按升序检查 u 的下一个邻接点 v",
        "若 v 未访问，记录树边 (u,v) 并递归访问 v",
        "若没有未访问邻接点，弹栈并返回父顶点",
        "所有顶点访问后得到 DFS 森林"
      ]
    },
    bfs: {
      title: "广度优先搜索（BFS）",
      frontier: "先进先出队列",
      rule: "简单无向图；邻接点按顶点名称升序检查。BFS 必须在入队时标记访问，避免同一顶点被多个前驱重复入队。",
      pseudocode: [
        "依次选择指定起点及其余未访问顶点作为分量根",
        "访问分量根并入队，距离记为 0",
        "队头 u 出队，按升序扫描全部邻接点",
        "若邻接点 v 已访问，则不重复入队",
        "否则记录父边和 dist[v]=dist[u]+1，并把 v 入队",
        "队列为空时完成一个分量；最终得到 BFS 森林"
      ]
    }
  };

  const ATOM_LINES = {
    initialize: 1,
    "start-component": 1,
    "dfs-discover": 4,
    "dfs-skip-visited": 3,
    "dfs-backtrack": 5,
    "finish-component": 5,
    "bfs-dequeue": 3,
    "bfs-discover": 5,
    "bfs-skip-visited": 4,
    "bfs-finish-vertex": 3,
    complete: 6
  };

  const PHASE_LABELS = {
    initialize: "建立完整图与辅助结构",
    "start-component": "开始新的连通分量",
    "dfs-discover": "沿树边递归深入",
    "dfs-skip-visited": "跳过已访问邻接点",
    "dfs-backtrack": "递归返回父顶点",
    "finish-component": "当前分量遍历完成",
    "bfs-dequeue": "取出队头顶点",
    "bfs-discover": "发现邻接点并入队",
    "bfs-skip-visited": "抑制重复入队",
    "bfs-finish-vertex": "完成当前顶点扫描",
    complete: "搜索森林构造完成"
  };

  let mounted = false;
  let steps = [];
  let stepIndex = 0;
  let actionStage = "look";
  let timer = null;
  let autoPlaying = false;
  let renderRun = 0;

  function model() {
    return root?.GraphTraversalModel || (typeof require === "function" ? require("./graph-traversal-model.js") : null);
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") element.setAttribute(key, String(value));
    });
    return element;
  }

  function appendText(parent, x, y, text, className, anchor = "middle") {
    const node = svgElement("text", { x, y, class: className, "text-anchor": anchor });
    node.textContent = String(text);
    parent.append(node);
    return node;
  }

  function addDefinitions(svg) {
    const defs = svgElement("defs");
    const marker = svgElement("marker", { id: "gtArrow", markerWidth: 9, markerHeight: 9, refX: 8, refY: 4.5, orient: "auto", markerUnits: "strokeWidth" });
    marker.append(svgElement("path", { d: "M0,0 L9,4.5 L0,9 Z", fill: "currentColor" }));
    defs.append(marker);
    svg.append(defs);
  }

  function drawZone(svg, options) {
    const group = svgElement("g", {
      class: "gt-zone",
      "data-gt-object": options.id,
      "data-gt-aliases": (options.aliases || []).join("|")
    });
    group.append(svgElement("rect", { x: options.x, y: options.y, width: options.width, height: options.height, rx: 18 }));
    appendText(group, options.x + 16, options.y + 28, options.title, "gt-zone-title", "start");
    svg.append(group);
    return group;
  }

  function drawCard(svg, options) {
    const group = svgElement("g", {
      class: ["gt-card", ...(options.classes || [])].filter(Boolean).join(" "),
      "data-gt-object": options.id,
      "data-gt-aliases": (options.aliases || []).join("|")
    });
    group.append(svgElement("rect", { x: options.x, y: options.y, width: options.width, height: options.height, rx: options.radius || 10 }));
    appendText(group, options.x + options.width / 2, options.y + (options.titleY || 26), options.title, "gt-card-title");
    if (options.sub) appendText(group, options.x + options.width / 2, options.y + (options.subY || 45), options.sub, "gt-card-sub");
    svg.append(group);
    return group;
  }

  function drawEdge(svg, edge, from, to, state) {
    const classes = ["gt-edge"];
    if (state.treeEdgeIds.includes(edge.id)) classes.push("is-tree-edge");
    else if (state.nonTreeEdgeIds.includes(edge.id)) classes.push("is-nontree-edge");
    else classes.push("is-context");
    if (state.activeEdgeId === edge.id) classes.push("is-active");
    const path = svgElement("path", {
      d: `M${from.x} ${from.y} L${to.x} ${to.y}`,
      class: classes.join(" "),
      "data-gt-edge": edge.id
    });
    svg.append(path);
  }

  function vertexClasses(vertex, state) {
    const classes = ["gt-vertex"];
    if (state.visitedIds.includes(vertex.id)) classes.push("is-visited");
    else classes.push("is-unvisited");
    if (state.processedIds.includes(vertex.id)) classes.push("is-processed");
    if (state.currentVertexId === vertex.id) classes.push("is-current");
    if (state.componentRoots.includes(vertex.id)) classes.push("is-root");
    return classes;
  }

  function drawVertex(svg, vertex, state) {
    const group = svgElement("g", {
      class: vertexClasses(vertex, state).join(" "),
      "data-gt-object": vertex.id,
      "data-gt-aliases": state.currentVertexId === vertex.id ? "current" : ""
    });
    group.append(svgElement("circle", { cx: vertex.x, cy: vertex.y, r: 29 }));
    if (state.currentVertexId === vertex.id) group.append(svgElement("circle", { cx: vertex.x, cy: vertex.y, r: 38, class: "gt-current-ring" }));
    appendText(group, vertex.x, vertex.y + 7, vertex.label, "gt-vertex-label");
    const distance = state.distanceByVertex[vertex.id];
    if (state.scene === "bfs" && Number.isInteger(distance)) appendText(group, vertex.x, vertex.y + 51, `d=${distance}`, "gt-vertex-meta");
    svg.append(group);
  }

  function labelOf(state, id) {
    return state.graph.vertices.find(vertex => vertex.id === id)?.label || id;
  }

  function drawFrontier(svg, state) {
    const items = state.scene === "dfs" ? [...state.stack].reverse() : state.queue;
    const title = state.scene === "dfs" ? "递归调用栈（栈顶在上）" : "BFS 队列（队头在左）";
    drawZone(svg, { id: "frontier-zone", aliases: [state.scene === "dfs" ? "stack" : "queue"], x: 760, y: 60, width: 330, height: 245, title });
    if (!items.length) {
      appendText(svg, 925, 188, state.phase === "complete" ? "已清空" : "等待进入顶点", "gt-empty-text");
      return;
    }
    if (state.scene === "dfs") {
      const gap = Math.min(48, 184 / Math.max(1, items.length));
      items.forEach((item, index) => {
        const y = 102 + index * gap;
        drawCard(svg, {
          id: item.id,
          x: 795,
          y,
          width: 260,
          height: 38,
          title: `${index === 0 ? "栈顶 · " : ""}${labelOf(state, item.vertexId)}`,
          sub: `下一邻接项 ${item.nextNeighborIndex + 1}`,
          titleY: 22,
          subY: 35,
          classes: index === 0 ? ["is-front"] : []
        });
      });
    } else {
      const columns = 3;
      items.forEach((item, index) => {
        const x = 790 + (index % columns) * 91;
        const y = 112 + Math.floor(index / columns) * 66;
        drawCard(svg, {
          id: item.id,
          x,
          y,
          width: 78,
          height: 48,
          title: labelOf(state, item.vertexId),
          sub: index === 0 ? "队头" : index === items.length - 1 ? "队尾" : "等待",
          titleY: 23,
          subY: 40,
          classes: index === 0 ? ["is-front"] : []
        });
      });
    }
  }

  function drawOrder(svg, state) {
    drawZone(svg, { id: "order-zone", aliases: ["order", "visited"], x: 760, y: 325, width: 330, height: 125, title: "首次访问序列" });
    state.order.forEach((id, index) => {
      const x = 792 + (index % 7) * 40;
      const y = 370 + Math.floor(index / 7) * 42;
      const group = svgElement("g", { class: "gt-order-item", "data-gt-object": `order:${id}`, "data-gt-aliases": id });
      group.append(svgElement("circle", { cx: x, cy: y, r: 16 }));
      appendText(group, x, y + 6, labelOf(state, id), "gt-order-label");
      svg.append(group);
      if (index < state.order.length - 1) appendText(svg, x + 21, y + 5, "→", "gt-order-arrow");
    });
  }

  function drawForestStatus(svg, state) {
    drawZone(svg, { id: "forest-zone", aliases: ["componentRoots", "processed", "parent", "distance"], x: 760, y: 470, width: 330, height: 130, title: "搜索森林与进度" });
    const roots = state.componentRoots.map(id => labelOf(state, id)).join("、") || "尚未建立";
    appendText(svg, 786, 516, `分量根：${roots}`, "gt-status-text", "start");
    appendText(svg, 786, 546, `树边：${state.treeEdgeIds.length} 条 · 非树边：${state.nonTreeEdgeIds.length} 条`, "gt-status-text", "start");
    appendText(svg, 786, 576, `已访问 ${state.visitedIds.length}/${state.graph.vertices.length} · 已处理 ${state.processedIds.length}`, "gt-status-text", "start");
  }

  function renderDiagram(step, state) {
    const svg = document.getElementById("gtDiagram");
    svg.replaceChildren();
    svg.setAttribute("viewBox", "0 0 1120 650");
    addDefinitions(svg);
    appendText(svg, 560, 34, `${MODE_META[state.scene].title} · 完整图、搜索森林与${MODE_META[state.scene].frontier}`, "gt-diagram-title");
    drawZone(svg, { id: "graph-zone", aliases: ["current"], x: 20, y: 60, width: 710, height: 540, title: "完整无向图（浅色结构始终保留）" });
    const positions = new Map(state.graph.vertices.map(vertex => [vertex.id, vertex]));
    state.graph.edges.forEach(edge => drawEdge(svg, edge, positions.get(edge.from), positions.get(edge.to), state));
    state.graph.vertices.forEach(vertex => drawVertex(svg, vertex, state));
    drawFrontier(svg, state);
    drawOrder(svg, state);
    drawForestStatus(svg, state);
  }

  function objectCenters() {
    const svg = document.getElementById("gtDiagram");
    const centers = new Map();
    svg.querySelectorAll("[data-gt-object]").forEach(node => {
      try {
        const box = node.getBBox();
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        centers.set(node.dataset.gtObject, center);
        String(node.dataset.gtAliases || "").split("|").filter(Boolean).forEach(alias => {
          if (!centers.has(alias)) centers.set(alias, center);
        });
      } catch {}
    });
    return centers;
  }

  function findObject(svg, id) {
    const objects = [...svg.querySelectorAll("[data-gt-object]")];
    return objects.find(node => node.dataset.gtObject === id)
      || objects.find(node => String(node.dataset.gtAliases || "").split("|").includes(id))
      || null;
  }

  function animateMotions(step, previousCenters, runId) {
    const svg = document.getElementById("gtDiagram");
    (step.motions || []).forEach((motion, index) => {
      const from = previousCenters.get(motion.from);
      const target = findObject(svg, motion.to);
      if (!from || !target) return;
      let box;
      try { box = target.getBBox(); } catch { return; }
      const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const group = svgElement("g", { class: "gt-moving" });
      group.append(svgElement("circle", { cx: to.x, cy: to.y, r: 19 }));
      appendText(group, to.x, to.y + 5, motion.label || "移动", "gt-moving-label");
      group.append(svgElement("animateTransform", {
        attributeName: "transform",
        type: "translate",
        from: `${from.x - to.x} ${from.y - to.y}`,
        to: "0 0",
        begin: `${index * 180}ms`,
        dur: "760ms",
        fill: "freeze"
      }));
      svg.append(group);
      setTimeout(() => {
        if (runId !== renderRun) return;
        group.remove();
      }, 1000 + index * 180);
    });
  }

  function flattenRefs(refs) {
    return Object.values(refs || {}).flat().filter(Boolean);
  }

  function emphasizeStage(stage) {
    const step = steps[stepIndex];
    if (!step) return;
    const ids = new Set(flattenRefs(step.action[stage]?.refs));
    const svg = document.getElementById("gtDiagram");
    svg.querySelectorAll(".is-explained").forEach(node => node.classList.remove("is-explained"));
    svg.querySelectorAll("[data-gt-object],[data-gt-edge]").forEach(node => {
      const objectId = node.dataset.gtObject || node.dataset.gtEdge;
      const aliases = String(node.dataset.gtAliases || "").split("|");
      if (ids.has(objectId) || aliases.some(alias => ids.has(alias))) node.classList.add("is-explained");
    });
  }

  function renderPseudocode(mode, atom) {
    const list = document.getElementById("gtPseudocode");
    list.replaceChildren();
    MODE_META[mode].pseudocode.forEach((line, index) => {
      const item = document.createElement("li");
      item.textContent = line;
      if (index + 1 === ATOM_LINES[atom]) item.classList.add("is-current");
      list.append(item);
    });
  }

  function renderInvariantStrip(state) {
    const strip = document.getElementById("gtInvariantStrip");
    const forestEquation = state.treeEdgeIds.length === Math.max(0, state.visitedIds.length - state.componentRoots.length);
    const chips = [
      ["完整图", `${state.graph.vertices.length} 顶点 / ${state.graph.edges.length} 边`, true],
      ["访问无重复", `${state.visitedIds.length} 个唯一顶点`, new Set(state.visitedIds).size === state.visitedIds.length],
      ["森林边数", `E树=${state.treeEdgeIds.length}=V访${state.visitedIds.length}−C${state.componentRoots.length}`, forestEquation],
      [state.scene === "dfs" ? "递归路径" : "分层队列", state.scene === "dfs" ? `栈深 ${state.stack.length}` : `队列长 ${state.queue.length}`, true]
    ];
    strip.replaceChildren(...chips.map(([label, value, ok]) => {
      const item = document.createElement("span");
      item.className = ok ? "is-valid" : "is-invalid";
      item.innerHTML = `<b>${label}</b><small>${value}</small>`;
      return item;
    }));
  }

  function updateExplanation(step, state) {
    document.getElementById("gtLabTitle").textContent = `${MODE_META[state.scene].title}实验台`;
    document.getElementById("gtActionSummary").textContent = step.action.summary;
    ACTION_STAGES.forEach(stage => {
      document.getElementById(`gtAction${stage[0].toUpperCase()}${stage.slice(1)}Text`).textContent = step.action[stage].text;
      const button = document.getElementById(`gtAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.setAttribute("aria-pressed", String(stage === actionStage));
    });
    document.getElementById("gtInputRuleText").textContent = MODE_META[state.scene].rule;
    renderPseudocode(state.scene, step.atom);
  }

  function render(options = {}) {
    const step = steps[stepIndex];
    if (!step) return;
    const runId = ++renderRun;
    const previousCenters = options.animate && actionStage === "result" ? objectCenters() : new Map();
    const state = step.beforeState && actionStage !== "result" ? step.beforeState : step.state;
    renderDiagram(step, state);
    document.getElementById("gtStepBadge").textContent = `${stepIndex + 1} / ${steps.length}`;
    document.getElementById("gtStepPhase").textContent = PHASE_LABELS[step.atom] || step.atom;
    document.getElementById("gtStepFormula").textContent = `访问序列：${state.order.map(id => labelOf(state, id)).join(" → ") || "尚未开始"}`;
    document.getElementById("gtPrevious").disabled = stepIndex === 0 && actionStage === "look";
    document.getElementById("gtNext").disabled = stepIndex === steps.length - 1 && actionStage === "result";
    document.getElementById("gtPlay").textContent = autoPlaying ? "暂停播放" : "自动播放";
    updateExplanation(step, state);
    renderInvariantStrip(state);
    emphasizeStage(actionStage);
    if (options.animate && actionStage === "result") requestAnimationFrame(() => animateMotions(step, previousCenters, runId));
  }

  function pause() {
    if (timer) clearTimeout(timer);
    timer = null;
    autoPlaying = false;
    renderRun += 1;
    document.getElementById("gtDiagram")?.querySelectorAll(".gt-moving").forEach(node => node.remove());
    const play = document.getElementById("gtPlay");
    if (play) play.textContent = "自动播放";
  }

  function scheduleAutoAdvance() {
    if (!autoPlaying) return;
    if (stepIndex === steps.length - 1 && actionStage === "result") {
      pause();
      render();
      return;
    }
    timer = setTimeout(() => {
      if (!autoPlaying) return;
      nextStage(true);
      scheduleAutoAdvance();
    }, actionStage === "result" ? 1450 : 900);
  }

  function nextStage(animate = true) {
    const stageIndex = ACTION_STAGES.indexOf(actionStage);
    if (stageIndex < ACTION_STAGES.length - 1) actionStage = ACTION_STAGES[stageIndex + 1];
    else if (stepIndex < steps.length - 1) {
      stepIndex += 1;
      actionStage = "look";
    }
    render({ animate });
  }

  function previousStage() {
    const stageIndex = ACTION_STAGES.indexOf(actionStage);
    if (stageIndex > 0) actionStage = ACTION_STAGES[stageIndex - 1];
    else if (stepIndex > 0) {
      stepIndex -= 1;
      actionStage = "result";
    }
    render();
  }

  function currentMode() {
    return document.getElementById("gtMode").value;
  }

  function presetsFor(mode) {
    return model()?.PRESETS?.[mode] || [];
  }

  function populatePresets(mode) {
    const select = document.getElementById("gtPreset");
    select.replaceChildren(...presetsFor(mode).map(preset => {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.label;
      return option;
    }));
  }

  function applyPreset() {
    const mode = currentMode();
    const preset = presetsFor(mode).find(item => item.id === document.getElementById("gtPreset").value) || presetsFor(mode)[0];
    if (!preset) return;
    document.getElementById("gtEdges").value = preset.graph;
    document.getElementById("gtStart").value = preset.start;
  }

  function rebuild() {
    pause();
    const error = document.getElementById("gtInputError");
    try {
      const mode = currentMode();
      steps = model().buildTraversalSteps(document.getElementById("gtEdges").value, document.getElementById("gtStart").value.trim(), mode);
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
    document.getElementById("gtMode").addEventListener("change", () => {
      pause();
      populatePresets(currentMode());
      applyPreset();
      rebuild();
    });
    document.getElementById("gtPreset").addEventListener("change", () => { applyPreset(); rebuild(); });
    document.getElementById("gtBuild").addEventListener("click", rebuild);
    document.getElementById("gtPrevious").addEventListener("click", () => { pause(); previousStage(); });
    document.getElementById("gtNext").addEventListener("click", () => { pause(); nextStage(true); });
    document.getElementById("gtReset").addEventListener("click", () => { pause(); stepIndex = 0; actionStage = "look"; render(); });
    document.getElementById("gtPlay").addEventListener("click", () => {
      if (autoPlaying) {
        pause();
        render();
        return;
      }
      autoPlaying = true;
      render();
      scheduleAutoAdvance();
    });
    ACTION_STAGES.forEach(stage => {
      const button = document.getElementById(`gtAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.addEventListener("click", () => {
        pause();
        actionStage = stage;
        render({ animate: stage === "result" });
      });
      button.addEventListener("mouseenter", () => emphasizeStage(stage));
      button.addEventListener("mouseleave", () => emphasizeStage(actionStage));
      button.addEventListener("focus", () => emphasizeStage(stage));
      button.addEventListener("blur", () => emphasizeStage(actionStage));
    });
  }

  function mount() {
    if (!document.getElementById("gtDiagram")) return;
    if (!mounted) {
      mounted = true;
      bind();
      populatePresets(currentMode());
      applyPreset();
      rebuild();
    } else render();
  }

  return {
    mount,
    pause,
    rebuild,
    MODE_META,
    ACTION_STAGES,
    get steps() { return steps; },
    get stepIndex() { return stepIndex; },
    get actionStage() { return actionStage; }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/graph-traversal-lab.js");
