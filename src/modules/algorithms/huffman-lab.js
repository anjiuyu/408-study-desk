(function attachHuffmanLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HuffmanLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createHuffmanLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const CODE = [
    "把每个字符及其权值建成单结点树",
    "从当前森林中选择根权最小的两棵树",
    "创建权值为两者之和的新根，并把两树接为左右子树",
    "左分支记 0、右分支记 1，根到叶的路径生成码字",
    "核对 WPL = Σ(叶权×深度) = 各轮合并值之和"
  ];
  let mounted = false;
  let scenario = null;
  let stepIndex = 0;
  let actionStage = "look";
  let timer = null;
  let playing = false;
  let renderRun = 0;

  function model() { return root?.HuffmanModel || (typeof require === "function" ? require("./huffman-model.js") : null); }
  function scene() { return root?.BinaryTreeScene || (typeof require === "function" ? require("./binary-tree-scene.js") : null); }
  function byId(id) { return typeof document === "undefined" ? null : document.getElementById(id); }
  function svgElement(name, attrs) {
    if (typeof document === "undefined") return null;
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attrs || {}).forEach(([key, value]) => element.setAttribute(key, String(value)));
    return element;
  }
  function reducedMotion() { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function currentStep() { return scenario?.steps?.[stepIndex]; }
  function stateForStage(item) { return actionStage === "result" ? item.state : item.beforeState; }
  function activeRefs() { return new Set(Object.values(currentStep()?.action?.[actionStage]?.refs || {}).flat()); }
  function findNode(state, id) { return state.nodes.find(node => node.id === id); }

  function subtreeLeafCount(state, id, cache) {
    if (cache.has(id)) return cache.get(id);
    const node = findNode(state, id);
    if (!node) return 1;
    const count = node.leaf ? 1 : subtreeLeafCount(state, node.leftId, cache) + subtreeLeafCount(state, node.rightId, cache);
    cache.set(id, count);
    return count;
  }

  function layoutForest(state) {
    const positions = new Map();
    const width = 1100;
    const margin = 64;
    const roots = model().rootOrder(state);
    const leafCache = new Map();
    const totalLeaves = roots.reduce((sum, id) => sum + subtreeLeafCount(state, id, leafCache), 0);
    const usable = width - margin * 2;
    const maxDepth = Math.max(0, ...state.nodes.map(node => {
      let depth = 0;
      let cursor = node;
      while (cursor?.parentId && findNode(state, cursor.parentId)) { depth += 1; cursor = findNode(state, cursor.parentId); }
      return depth;
    }));
    const yGap = 94;
    const yStart = 84;
    let cursorX = margin;

    function place(id, left, right, depth) {
      const node = findNode(state, id);
      if (!node) return;
      if (node.leaf) {
        positions.set(id, { x: (left + right) / 2, y: yStart + depth * yGap });
        return;
      }
      const leftLeaves = subtreeLeafCount(state, node.leftId, leafCache);
      const rightLeaves = subtreeLeafCount(state, node.rightId, leafCache);
      const split = left + (right - left) * leftLeaves / (leftLeaves + rightLeaves);
      place(node.leftId, left, split, depth + 1);
      place(node.rightId, split, right, depth + 1);
      const a = positions.get(node.leftId);
      const b = positions.get(node.rightId);
      positions.set(id, { x: (a.x + b.x) / 2, y: yStart + depth * yGap });
    }

    roots.forEach(rootId => {
      const segment = usable * subtreeLeafCount(state, rootId, leafCache) / totalLeaves;
      place(rootId, cursorX, cursorX + segment, 0);
      cursorX += segment;
    });
    return { positions, width, height: Math.max(430, yStart + maxDepth * yGap + 116) };
  }

  function text(svg, x, y, value, className, anchor = "middle") {
    const node = svgElement("text", { x, y, class: className, "text-anchor": anchor });
    node.textContent = value;
    svg.append(node);
    return node;
  }

  function renderForest(item, animate) {
    const svg = byId("huffDiagram");
    const state = stateForStage(item);
    const beforeLayout = layoutForest(item.beforeState);
    const layout = layoutForest(state);
    const refs = activeRefs();
    const Scene = scene();
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
    const title = svgElement("title"); title.textContent = `哈夫曼森林：${item.title}`;
    const desc = svgElement("desc"); desc.textContent = item.action[actionStage].text;
    svg.append(title, desc);

    state.nodes.filter(node => node.leftId && node.rightId).forEach(node => {
      [[node.leftId, 0], [node.rightId, 1]].forEach(([childId, bit]) => {
        const from = layout.positions.get(node.id);
        const to = layout.positions.get(childId);
        if (!from || !to) return;
        const endpoints = Scene.circleEdgeEndpoints(from, to, 31, 31);
        const edgeId = model().edgeId(node.id, childId, bit);
        svg.append(svgElement("line", {
          x1: endpoints.x1, y1: endpoints.y1, x2: endpoints.x2, y2: endpoints.y2,
          class: `huff-edge${refs.has(edgeId) ? ` is-active is-${actionStage}` : ""}`,
          "data-ref-id": edgeId
        }));
        text(svg, (endpoints.x1 + endpoints.x2) / 2 + (bit ? 12 : -12), (endpoints.y1 + endpoints.y2) / 2 - 7, String(bit), "huff-bit");
      });
    });

    state.nodes.forEach(node => {
      const point = layout.positions.get(node.id);
      if (!point) return;
      const classes = ["huff-node", node.leaf ? "is-leaf" : "is-merge"];
      if (state.roots.includes(node.id)) classes.push("is-root");
      if (state.selectedIds.includes(node.id)) classes.push("is-selected");
      if (state.codingId === node.id) classes.push("is-coding");
      if (refs.has(node.id)) classes.push("is-active", `is-${actionStage}`);
      const group = svgElement("g", { class: classes.join(" "), transform: `translate(${point.x} ${point.y})`, "data-ref-id": node.id });
      group.append(svgElement("circle", { cx: 0, cy: 0, r: 31, class: "huff-node-body" }));
      const weight = svgElement("text", { x: 0, y: 7, class: "huff-node-weight", "text-anchor": "middle" }); weight.textContent = node.weight; group.append(weight);
      if (node.leaf) {
        const symbol = svgElement("text", { x: 0, y: 52, class: "huff-node-symbol", "text-anchor": "middle" }); symbol.textContent = node.symbol; group.append(symbol);
      }
      if (animate && actionStage === "result" && !reducedMotion()) {
        const before = beforeLayout.positions.get(node.id);
        if (before) Scene.appendMove(group, before, point, 560);
        else if (!node.leaf) {
          const left = beforeLayout.positions.get(node.leftId);
          const right = beforeLayout.positions.get(node.rightId);
          if (left && right) Scene.appendMove(group, { x: (left.x + right.x) / 2, y: Math.min(left.y, right.y) }, point, 560);
        }
      }
      svg.append(group);
    });
    bindRefElements();
  }

  function chip(textValue, refId, classes = []) {
    const span = document.createElement("span"); span.textContent = textValue; span.dataset.refId = refId;
    classes.forEach(className => span.classList.add(className)); return span;
  }
  function renderForestQueue(item) {
    const state = stateForStage(item);
    const refs = activeRefs();
    const ordered = model().rootOrder(state);
    byId("huffForestQueue").replaceChildren(...ordered.map((id, index) => {
      const node = findNode(state, id);
      return chip(`${node.leaf ? node.symbol + ":" : ""}${node.weight}`, id, [
        state.selectedIds.includes(id) ? "is-selected" : "",
        refs.has(id) || refs.has(id) ? "is-linked" : "",
        `order-${index}`
      ].filter(Boolean));
    }));
  }
  function renderCodes(item) {
    const state = stateForStage(item);
    const rows = scenario.entries.map((entry, index) => {
      const id = scenario.finalState.nodes.find(node => node.leaf && node.order === index).id;
      const row = document.createElement("tr"); row.dataset.refId = model().codeId(id);
      if (state.codingId === id) row.classList.add("is-current");
      const code = state.codes[id] || "—";
      row.innerHTML = `<th>${entry.symbol}</th><td>${entry.weight}</td><td>${code}</td><td>${code === "—" ? "—" : code.length}</td>`;
      return row;
    });
    byId("huffCodeTableBody").replaceChildren(...rows);
    byId("huffMetric").textContent = `当前合并代价 ${state.mergeCost}；最终 WPL ${scenario.wpl}`;
  }
  function renderCode(item) {
    byId("huffPseudocode").replaceChildren(...CODE.map((line, index) => {
      const li = document.createElement("li"); li.textContent = line; li.classList.toggle("is-active", index + 1 === item.codeLine); return li;
    }));
  }
  function renderActions(item) {
    ACTION_STAGES.forEach(stage => {
      const name = stage[0].toUpperCase() + stage.slice(1);
      const button = byId(`huffAction${name}`);
      const value = item.action[stage];
      byId(`huffAction${name}Text`).textContent = value.text;
      button.classList.toggle("is-active", actionStage === stage);
      button.setAttribute("aria-pressed", String(actionStage === stage));
      button.dataset.refs = Object.values(value.refs).flat().join(" ");
    });
    byId("huffActionSummary").textContent = `当前原子动作：${item.atom}`;
    activateRefs([...activeRefs()]);
  }
  function activateRefs(ids) {
    const set = new Set(ids);
    byId("huffmanAlgorithmPanel")?.querySelectorAll("[data-ref-id]").forEach(element => element.classList.toggle("is-linked", set.has(element.dataset.refId)));
  }
  function bindRefElements() {
    byId("huffDiagram")?.querySelectorAll("[data-ref-id]").forEach(element => {
      element.addEventListener("mouseenter", () => activateRefs([element.dataset.refId]));
      element.addEventListener("mouseleave", () => activateRefs([...activeRefs()]));
    });
  }
  function render(options = {}) {
    const item = currentStep(); if (!item) return;
    renderRun += 1;
    byId("huffStepBadge").textContent = `${stepIndex + 1} / ${scenario.steps.length}`;
    byId("huffStepPhase").textContent = item.title;
    byId("huffStepFormula").textContent = item.formula;
    byId("huffExplanation").textContent = item.action[actionStage].text;
    renderForest(item, Boolean(options.animate)); renderForestQueue(item); renderCodes(item); renderCode(item); renderActions(item);
    byId("huffPrevious").disabled = stepIndex === 0 && actionStage === "look";
    byId("huffNext").disabled = stepIndex === scenario.steps.length - 1 && actionStage === "result";
  }
  function stop() { if (timer) clearTimeout(timer); timer = null; playing = false; const button = byId("huffPlay"); if (button) button.textContent = "自动播放"; }
  function advance(automatic = false) {
    const index = ACTION_STAGES.indexOf(actionStage);
    if (index < 2) actionStage = ACTION_STAGES[index + 1];
    else if (stepIndex < scenario.steps.length - 1) { stepIndex += 1; actionStage = "look"; }
    else { stop(); return false; }
    render({ animate: true });
    if (automatic) timer = setTimeout(() => advance(true), 900);
    return true;
  }
  function retreat() {
    stop(); const index = ACTION_STAGES.indexOf(actionStage);
    if (index > 0) actionStage = ACTION_STAGES[index - 1];
    else if (stepIndex > 0) { stepIndex -= 1; actionStage = "result"; }
    render();
  }
  function rebuild() {
    stop(); const error = byId("huffError");
    try {
      scenario = model().buildScenario(byId("huffInput").value);
      error.hidden = true; stepIndex = 0; actionStage = "look"; render();
    } catch (problem) { error.textContent = problem.message; error.hidden = false; }
  }
  function applyPreset() {
    const preset = model().PRESETS.find(item => item.id === byId("huffPreset").value) || model().PRESETS[0];
    byId("huffInput").value = preset.input; rebuild();
  }
  function mount() {
    if (mounted) { render(); return; }
    if (!byId("huffmanAlgorithmPanel")) return;
    mounted = true;
    byId("huffPreset").replaceChildren(...model().PRESETS.map(preset => { const option = document.createElement("option"); option.value = preset.id; option.textContent = preset.label; return option; }));
    byId("huffPreset").addEventListener("change", applyPreset); byId("huffBuild").addEventListener("click", rebuild);
    byId("huffPrevious").addEventListener("click", retreat); byId("huffNext").addEventListener("click", () => { stop(); advance(); });
    byId("huffReset").addEventListener("click", () => { stop(); stepIndex = 0; actionStage = "look"; render(); });
    byId("huffPlay").addEventListener("click", () => { if (playing) { stop(); return; } playing = true; byId("huffPlay").textContent = "暂停播放"; advance(true); });
    ACTION_STAGES.forEach(stage => { const name = stage[0].toUpperCase() + stage.slice(1); byId(`huffAction${name}`).addEventListener("click", event => { stop(); actionStage = stage; render(); activateRefs((event.currentTarget.dataset.refs || "").split(/\s+/).filter(Boolean)); }); });
    applyPreset();
  }
  function pause() { stop(); renderRun += 1; }
  return { mount, pause, rebuild, layoutForest, ACTION_STAGES, visualFamily: "huffman-forest", visualEngine: "BinaryTreeScene", get scenario() { return scenario; } };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/huffman-lab.js");
