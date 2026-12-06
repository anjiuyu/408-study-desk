(function attachShortestPathLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ShortestPathLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createShortestPathLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const MODE_META = {
    dijkstra: {
      title: "Dijkstra 单源最短路实验台",
      rule: "输入简单有向带权图，边写成 A>B:4。Dijkstra 只接受非负边权；同距顶点与出边按稳定名称顺序处理。",
      pseudocode: ["初始化 dist[s]=0，其余为 ∞", "从 V−S 中选 dist 最小的顶点 u", "把 u 加入已确定集合 S", "对每条出边 (u,v) 执行松弛", "没有有限距离的未确定顶点时结束"]
    },
    floyd: {
      title: "Floyd 全源最短路实验台",
      rule: "输入简单有向带权图。Floyd 可处理负边，但不能存在负权环；每轮固定一个新的允许中间顶点 k。",
      pseudocode: ["用直接边权初始化 D⁽⁰⁾", "依次开放中间顶点 k", "枚举有序顶点对 (i,j)", "比较 D[i][j] 与 D[i][k]+D[k][j]", "完成全部 k 后得到全源最短路矩阵"]
    }
  };
  const ATOM_LABELS = {
    initialize: "建立完整图与初始状态",
    "dijkstra-select-min": "确定当前最短顶点",
    "dijkstra-relax-update": "松弛成功：更新距离",
    "dijkstra-relax-keep": "松弛失败：保留旧值",
    "floyd-open-round": "开放新的中间顶点",
    "floyd-update-cell": "经 k 更短：更新矩阵",
    "floyd-keep-cell": "经 k 不更短：保留矩阵",
    "floyd-finish-round": "固定本轮矩阵",
    complete: "最短路计算完成"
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
    return root?.ShortestPathModel || (typeof require === "function" ? require("./shortest-path-model.js") : null);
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
    const marker = svgElement("marker", { id: "sp-arrow", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto" });
    marker.append(svgElement("path", { d: "M 0 0 L 10 5 L 0 10 z", class: "sp-arrow-head" }));
    defs.append(marker);
    svg.append(defs);
  }

  function drawZone(svg, id, x, y, width, height, title, subtitle, aliases = "") {
    const group = svgElement("g", { class: "sp-zone", "data-sp-object": id, "data-sp-aliases": aliases });
    group.append(svgElement("rect", { x, y, width, height, rx: 18 }));
    appendText(group, x + 22, y + 32, title, "sp-zone-title", "start");
    appendText(group, x + 22, y + 55, subtitle, "sp-zone-subtitle", "start");
    svg.append(group);
  }

  function labelOf(state, id) {
    return state.graph.vertices.find(vertex => vertex.id === id)?.label || id;
  }

  function edgeOf(state, id) {
    return state.graph.edges.find(edge => edge.id === id) || null;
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
    return {
      x1: from.x + ux * 31,
      y1: from.y + uy * 31,
      x2: to.x - ux * 38,
      y2: to.y - uy * 38,
      mx: (from.x + to.x) / 2 - uy * 14,
      my: (from.y + to.y) / 2 + ux * 14
    };
  }

  function drawGraph(svg, state, step) {
    const positions = new Map(state.graph.vertices.map(vertex => [vertex.id, vertex]));
    const refs = currentRefs(step);
    state.graph.edges.forEach(edge => {
      const geometry = edgeGeometry(positions.get(edge.from), positions.get(edge.to));
      const classes = ["sp-edge"];
      if (state.currentEdgeId === edge.id || refs.has(edge.id)) classes.push("is-current");
      if (state.scene === "dijkstra" && state.predecessorByVertex[edge.to] === edge.from) classes.push("is-path");
      const aliases = [edge.id, ...(state.currentEdgeId === edge.id ? ["current"] : [])];
      const line = svgElement("line", { ...geometry, class: classes.join(" "), "marker-end": "url(#sp-arrow)", "data-sp-edge": edge.id, "data-sp-aliases": aliases.join("|") });
      svg.append(line);
      const weight = svgElement("g", { class: "sp-weight", "data-sp-object": `weight:${edge.id}`, "data-sp-aliases": edge.id });
      weight.append(svgElement("circle", { cx: geometry.mx, cy: geometry.my, r: 13 }));
      appendText(weight, geometry.mx, geometry.my + 5, edge.weight, "sp-weight-text");
      svg.append(weight);
    });
    state.graph.vertices.forEach(vertex => {
      const classes = ["sp-vertex"];
      if (state.scene === "dijkstra" && state.settledIds.includes(vertex.id)) classes.push("is-settled");
      if (state.currentVertexId === vertex.id || refs.has(vertex.id)) classes.push("is-current");
      const group = svgElement("g", { class: classes.join(" "), "data-sp-object": vertex.id, "data-sp-aliases": `${state.currentVertexId === vertex.id ? "current|" : ""}vertices` });
      group.append(svgElement("circle", { cx: vertex.x, cy: vertex.y, r: 30 }));
      if (state.currentVertexId === vertex.id) group.append(svgElement("circle", { cx: vertex.x, cy: vertex.y, r: 37, class: "sp-current-ring" }));
      appendText(group, vertex.x, vertex.y + 7, vertex.label, "sp-vertex-label");
      svg.append(group);
    });
  }

  function drawDijkstraPanel(svg, state) {
    const x = 686;
    appendText(svg, x, 102, `起点：${labelOf(state, state.startId)}`, "sp-panel-heading", "start");
    appendText(svg, x, 136, "顶点", "sp-table-head", "start");
    appendText(svg, x + 74, 136, "状态", "sp-table-head", "start");
    appendText(svg, x + 164, 136, "dist", "sp-table-head", "start");
    appendText(svg, x + 246, 136, "前驱", "sp-table-head", "start");
    state.graph.vertices.forEach((vertex, index) => {
      const y = 148 + index * 52;
      const id = model().__test.rowId(vertex.id);
      const group = svgElement("g", { class: `sp-distance-row${state.settledIds.includes(vertex.id) ? " is-settled" : ""}`, "data-sp-object": id, "data-sp-aliases": `${vertex.id}|distances|predecessors|settled` });
      group.append(svgElement("rect", { x, y, width: 430, height: 44, rx: 9 }));
      appendText(group, x + 14, y + 28, vertex.label, "sp-table-text", "start");
      appendText(group, x + 74, y + 28, state.settledIds.includes(vertex.id) ? "已确定" : "未确定", "sp-table-text", "start");
      appendText(group, x + 164, y + 28, model().__test.formatDistance(state.distanceByVertex[vertex.id]), "sp-distance-value", "start");
      appendText(group, x + 246, y + 28, state.predecessorByVertex[vertex.id] ? labelOf(state, state.predecessorByVertex[vertex.id]) : "—", "sp-table-text", "start");
      svg.append(group);
    });
    const edge = state.currentEdgeId ? edgeOf(state, state.currentEdgeId) : null;
    const formula = svgElement("g", { class: "sp-formula-box", "data-sp-object": "relax-formula", "data-sp-aliases": "current|distances" });
    formula.append(svgElement("rect", { x, y: 500, width: 430, height: 92, rx: 12 }));
    appendText(formula, x + 18, 528, "松弛条件", "sp-panel-heading", "start");
    appendText(formula, x + 18, 558, edge ? `dist[${edge.labels[1]}] > dist[${edge.labels[0]}] + ${edge.weight}` : "选择当前 dist 最小的未确定顶点", "sp-formula-text", "start");
    appendText(formula, x + 18, 580, "只有严格变短才改写 dist 与前驱", "sp-formula-note", "start");
    svg.append(formula);
  }

  function drawFloydPanel(svg, state) {
    const vertices = state.graph.vertices;
    const count = vertices.length;
    const cell = Math.min(66, Math.floor(430 / (count + 1)));
    const x = 686;
    const y = 126;
    const triple = state.currentTriple;
    appendText(svg, x, 102, state.kIndex >= 0 ? `当前允许中间顶点：${vertices[state.kIndex].label}` : "初始直接距离矩阵 D⁽⁰⁾", "sp-panel-heading", "start");
    vertices.forEach((vertex, index) => {
      const column = x + (index + 1) * cell;
      const row = y + (index + 1) * cell;
      appendText(svg, column + cell / 2, y + cell / 2 + 5, vertex.label, "sp-matrix-head");
      appendText(svg, x + cell / 2, row + cell / 2 + 5, vertex.label, "sp-matrix-head");
    });
    vertices.forEach((from, rowIndex) => vertices.forEach((to, columnIndex) => {
      const cellX = x + (columnIndex + 1) * cell;
      const cellY = y + (rowIndex + 1) * cell;
      const id = model().__test.cellId(from.id, to.id);
      const key = model().__test.pairKey(from.id, to.id);
      const classes = ["sp-matrix-cell"];
      if (triple && ((triple.i === from.id && triple.j === to.id) || (triple.i === from.id && triple.k === to.id) || (triple.k === from.id && triple.j === to.id))) classes.push("is-current");
      if (triple?.i === from.id && triple?.j === to.id) classes.push("is-target");
      const group = svgElement("g", { class: classes.join(" "), "data-sp-object": id, "data-sp-aliases": `matrix|via|result` });
      group.append(svgElement("rect", { x: cellX, y: cellY, width: cell - 3, height: cell - 3, rx: 7 }));
      appendText(group, cellX + (cell - 3) / 2, cellY + cell / 2 + 3, model().__test.formatDistance(state.matrix[key]), "sp-matrix-value");
      const next = state.nextByPair[key];
      if (next && from.id !== to.id) appendText(group, cellX + cell - 8, cellY + 14, labelOf(state, next), "sp-next-hop", "end");
      svg.append(group);
    }));
    const formula = svgElement("g", { class: "sp-formula-box", "data-sp-object": "floyd-formula", "data-sp-aliases": "current|via|round" });
    formula.append(svgElement("rect", { x, y: 570, width: 430, height: 72, rx: 12 }));
    appendText(formula, x + 18, 598, triple?.i && triple?.j ? `D[${labelOf(state, triple.i)}][${labelOf(state, triple.j)}] = min(原值, 经 ${labelOf(state, triple.k)})` : "D[i][j] = min(D[i][j], D[i][k] + D[k][j])", "sp-formula-text", "start");
    appendText(formula, x + 18, 624, `累计严格缩短 ${state.updateCount} 次`, "sp-formula-note", "start");
    svg.append(formula);
  }

  function drawSummary(svg, state) {
    const group = svgElement("g", { class: "sp-summary", "data-sp-object": "result", "data-sp-aliases": "distances|matrix|predecessors" });
    appendText(group, 42, 590, state.scene === "dijkstra" ? "当前单源结果" : "当前全源结果", "sp-summary-label", "start");
    if (state.scene === "dijkstra") {
      const values = state.graph.vertices.map(vertex => `${vertex.label}:${model().__test.formatDistance(state.distanceByVertex[vertex.id])}`);
      appendText(group, 42, 621, values.join("　"), "sp-summary-value", "start");
      appendText(group, 42, 648, `已确定 ${state.settledIds.length}/${state.graph.vertices.length} 个顶点`, "sp-summary-note", "start");
    } else {
      appendText(group, 42, 621, `已开放 ${Math.max(0, state.kIndex + 1)}/${state.graph.vertices.length} 个中间顶点`, "sp-summary-value", "start");
      appendText(group, 42, 648, `矩阵更新 ${state.updateCount} 次；∞ 表示当前仍不可达`, "sp-summary-note", "start");
    }
    svg.append(group);
  }

  function renderDiagram(step, state) {
    const svg = document.getElementById("spDiagram");
    svg.replaceChildren();
    svg.setAttribute("viewBox", "0 0 1180 690");
    addDefinitions(svg);
    drawZone(svg, "graph-zone", 18, 18, 630, 654, "完整有向带权图", "全部顶点、方向、边权始终保留；浅色结构仍是上下文", "current|result");
    drawZone(svg, "state-zone", 662, 18, 500, 654, state.scene === "dijkstra" ? "距离上界与前驱" : "Floyd 距离矩阵", state.scene === "dijkstra" ? "已确定集合 S 只增不减" : "右上角小字表示当前下一跳", state.scene === "dijkstra" ? "distances|predecessors|settled" : "matrix|via|round");
    drawGraph(svg, state, step);
    if (state.scene === "dijkstra") drawDijkstraPanel(svg, state);
    else drawFloydPanel(svg, state);
    drawSummary(svg, state);
    return svg;
  }

  function objectCenters() {
    const svg = document.getElementById("spDiagram");
    const centers = new Map();
    svg?.querySelectorAll("[data-sp-object],[data-sp-edge]").forEach(node => {
      const id = node.getAttribute("data-sp-object") || node.getAttribute("data-sp-edge");
      try {
        const box = node.getBBox();
        centers.set(id, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      } catch {}
    });
    return centers;
  }

  function findObject(svg, id) {
    return [...svg.querySelectorAll("[data-sp-object],[data-sp-edge]")].find(node => {
      const aliases = (node.getAttribute("data-sp-aliases") || "").split("|").filter(Boolean);
      return node.getAttribute("data-sp-object") === id || node.getAttribute("data-sp-edge") === id || aliases.includes(id);
    });
  }

  function animateMotions(step, previousCenters, runId) {
    const svg = document.getElementById("spDiagram");
    if (!svg || !step?.motions?.length || root?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return Promise.resolve();
    return Promise.all(step.motions.map(motion => {
      const target = findObject(svg, motion.objectId) || findObject(svg, motion.to);
      const from = previousCenters.get(motion.from) || previousCenters.get(motion.objectId);
      let box;
      try { box = target?.getBBox(); } catch { box = null; }
      if (!target || !from || !box) return Promise.resolve();
      const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const clone = target.cloneNode(true);
      clone.removeAttribute("data-sp-object");
      clone.removeAttribute("data-sp-edge");
      clone.querySelectorAll?.("[data-sp-object],[data-sp-edge]").forEach(node => { node.removeAttribute("data-sp-object"); node.removeAttribute("data-sp-edge"); });
      clone.setAttribute("class", `${clone.getAttribute("class") || ""} sp-moving`);
      const animation = svgElement("animateTransform", { attributeName: "transform", type: "translate", from: `${from.x - to.x} ${from.y - to.y}`, to: "0 0", dur: "0.72s", fill: "freeze", begin: "0s" });
      clone.append(animation);
      target.style.visibility = "hidden";
      svg.append(clone);
      return new Promise(resolve => {
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          if (runId !== renderRun) { clone.remove(); resolve(false); return; }
          if (target.isConnected) target.style.visibility = "";
          clone.remove();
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
    return [node.getAttribute("data-sp-object"), node.getAttribute("data-sp-edge"), ...(node.getAttribute("data-sp-aliases") || "").split("|")].filter(Boolean);
  }

  function emphasizeStage(stage) {
    const refs = new Set(flattenRefs(steps[stepIndex]?.action?.[stage]?.refs));
    document.getElementById("spDiagram")?.querySelectorAll("[data-sp-object],[data-sp-edge]").forEach(node => {
      const match = semanticIds(node).some(id => refs.has(id));
      node.classList.toggle("is-emphasized", match);
      node.classList.toggle("is-deemphasized", refs.size > 0 && !match);
    });
  }

  function bindDiagramInteractions(step) {
    const svg = document.getElementById("spDiagram");
    svg?.querySelectorAll("[data-sp-object],[data-sp-edge]").forEach(node => {
      if (node.classList.contains("sp-zone") || node.classList.contains("sp-moving")) return;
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

  function renderPseudocode(mode, atom) {
    const active = mode === "dijkstra"
      ? atom === "initialize" ? 0 : atom === "dijkstra-select-min" ? 1 : atom.startsWith("dijkstra-relax") ? 3 : atom === "complete" ? 4 : -1
      : atom === "initialize" ? 0 : atom === "floyd-open-round" ? 1 : atom.startsWith("floyd-") && atom.includes("cell") ? 3 : atom === "complete" ? 4 : -1;
    document.getElementById("spPseudocode").replaceChildren(...MODE_META[mode].pseudocode.map((text, index) => {
      const item = document.createElement("li");
      item.textContent = text;
      item.classList.toggle("is-active", index === active);
      return item;
    }));
  }

  function renderInvariantStrip(state) {
    const items = state.scene === "dijkstra"
      ? [["完整图", `${state.graph.vertices.length} 点 / ${state.graph.edges.length} 边`], ["已确定集合", `${state.settledIds.length} 个顶点`], ["核心不变量", "S 中距离已是最终值"], ["输入边界", "全部边权 ≥ 0"]]
      : [["完整图", `${state.graph.vertices.length} 点 / ${state.graph.edges.length} 边`], ["中间顶点轮次", `${Math.max(0, state.kIndex + 1)} / ${state.graph.vertices.length}`], ["核心不变量", "D⁽ᵏ⁾仅允许前 k 个中间点"], ["负环", "对角元不得变为负数"]];
    document.getElementById("spInvariantStrip").replaceChildren(...items.map(([label, value]) => {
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
    document.getElementById("spLabTitle").textContent = meta.title;
    document.getElementById("spInputRuleText").textContent = meta.rule;
    document.getElementById("spActionSummary").textContent = step.action.summary;
    ACTION_STAGES.forEach(stage => {
      const button = document.getElementById(`spAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.querySelector("span").textContent = step.action[stage].text;
      button.setAttribute("aria-pressed", String(stage === actionStage));
      button.classList.toggle("is-active", stage === actionStage);
    });
    document.getElementById("spCurrentExplanation").textContent = step.action[actionStage].text;
    document.getElementById("spStepBadge").textContent = `${stepIndex + 1} / ${steps.length} · ${ACTION_STAGES.indexOf(actionStage) + 1}/3`;
    document.getElementById("spStepPhase").textContent = ATOM_LABELS[step.atom] || step.atom;
    document.getElementById("spStepFormula").textContent = state.scene === "dijkstra"
      ? `|S|=${state.settledIds.length}　当前=${state.currentVertexId ? labelOf(state, state.currentVertexId) : "—"}`
      : `k=${state.kIndex < 0 ? "—" : labelOf(state, state.graph.vertices[state.kIndex].id)}　更新=${state.updateCount}`;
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
    document.getElementById("spPrevious").disabled = stepIndex === 0 && actionStage === "look";
    document.getElementById("spNext").disabled = stepIndex === steps.length - 1 && actionStage === "result";
    document.getElementById("spPlay").textContent = autoPlaying ? "暂停" : "自动播放";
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
    return document.getElementById("spMode").value;
  }

  function populatePresets(preferredId) {
    const select = document.getElementById("spPreset");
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
    const preset = model().PRESETS.find(item => item.id === document.getElementById("spPreset").value) || model().PRESETS.find(item => item.modes.includes(currentMode()));
    if (!preset) return;
    document.getElementById("spEdges").value = preset.graph;
    document.getElementById("spStart").value = preset.start;
  }

  function updateStartControl() {
    const disabled = currentMode() === "floyd";
    const input = document.getElementById("spStart");
    input.disabled = disabled;
    input.closest("label").classList.toggle("is-disabled", disabled);
  }

  function rebuild() {
    pause();
    const error = document.getElementById("spInputError");
    try {
      const mode = currentMode();
      steps = model().buildShortestPathSteps(document.getElementById("spEdges").value, document.getElementById("spStart").value.trim(), mode);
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
    document.getElementById("spMode").addEventListener("change", () => {
      pause();
      populatePresets(document.getElementById("spPreset").value);
      applyPreset();
      updateStartControl();
      rebuild();
    });
    document.getElementById("spPreset").addEventListener("change", () => { applyPreset(); rebuild(); });
    document.getElementById("spBuild").addEventListener("click", rebuild);
    document.getElementById("spPrevious").addEventListener("click", () => { pause(); previousStage(); });
    document.getElementById("spNext").addEventListener("click", () => { pause(); nextStage(true); });
    document.getElementById("spReset").addEventListener("click", () => { pause(); stepIndex = 0; actionStage = "look"; render(); });
    document.getElementById("spPlay").addEventListener("click", () => {
      if (autoPlaying) { pause(); render(); return; }
      autoPlaying = true;
      render();
      scheduleAutoAdvance();
    });
    ACTION_STAGES.forEach(stage => {
      const button = document.getElementById(`spAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.addEventListener("click", () => { pause(); actionStage = stage; render({ animate: stage === "result" }); });
      button.addEventListener("mouseenter", () => emphasizeStage(stage));
      button.addEventListener("mouseleave", () => emphasizeStage(actionStage));
      button.addEventListener("focus", () => emphasizeStage(stage));
      button.addEventListener("blur", () => emphasizeStage(actionStage));
    });
  }

  function mount() {
    if (!document.getElementById("spDiagram")) return;
    if (!mounted) {
      mounted = true;
      bind();
      populatePresets();
      applyPreset();
      updateStartControl();
      rebuild();
    } else render();
  }

  return { mount, pause, rebuild, MODE_META, ACTION_STAGES, get steps() { return steps; }, get stepIndex() { return stepIndex; }, get actionStage() { return actionStage; } };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/shortest-path-lab.js");
