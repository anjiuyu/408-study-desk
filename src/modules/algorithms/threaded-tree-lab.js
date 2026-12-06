(function attachThreadedTreeLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ThreadedTreeLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createThreadedTreeLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const CODE = {
    thread: [
      "inorder(p.left)",
      "if p.left == ∅: p.left=pre; p.ltag=1",
      "if pre≠∅ and pre.right==∅: pre.right=p; pre.rtag=1",
      "pre=p",
      "inorder(p.right); close last successor"
    ],
    traverse: [
      "p = first(root): 沿真实左孩子到最左",
      "visit(p)",
      "p = next(p): 线索直达或进入右子树找最左"
    ]
  };
  let mounted = false;
  let scenario = null;
  let stepIndex = 0;
  let actionStage = "look";
  let timer = null;
  let playing = false;
  let renderRun = 0;

  function model() { return root?.ThreadedTreeModel || (typeof require === "function" ? require("./threaded-tree-model.js") : null); }
  function scene() { return root?.BinaryTreeScene || (typeof require === "function" ? require("./binary-tree-scene.js") : null); }
  function byId(id) { return typeof document === "undefined" ? null : document.getElementById(id); }
  function svgElement(name, attrs) {
    if (typeof document === "undefined") return null;
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attrs || {}).forEach(([key, value]) => element.setAttribute(key, String(value)));
    return element;
  }
  function reducedMotion() { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function step() { return scenario?.steps?.[stepIndex]; }
  function stateForStage(item) { return actionStage === "result" ? item.state : item.beforeState; }
  function refs() { return new Set(Object.values(step()?.action?.[actionStage]?.refs || {}).flat()); }
  function text(svg, x, y, value, className, anchor = "middle") {
    const node = svgElement("text", { x, y, class: className, "text-anchor": anchor });
    node.textContent = value;
    svg.append(node);
    return node;
  }
  function layout(state) {
    return scene().layoutState({ rootId: state.rootId, nodes: state.nodes.map(node => ({ id: node.id, key: node.key, leftId: node.leftId, rightId: node.rightId })) }, {
      layoutMode: "parent-centered", width: 1000, xMin: 110, xMax: 890, yStart: 100, yGap: 128,
      minHeight: 500, bottomPadding: 112, minNodeGap: 92, siblingRootGap: 98, singleChildOffset: 76
    });
  }
  function appendMarker(svg) {
    const defs = svgElement("defs");
    const marker = svgElement("marker", { id: "threadArrow", markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: "auto", markerUnits: "strokeWidth" });
    marker.append(svgElement("path", { d: "M0,0 L8,4 L0,8 Z", class: "thread-arrow-head" }));
    defs.append(marker);
    svg.append(defs);
  }
  function renderTree(item, animate) {
    const svg = byId("threadDiagram");
    const state = stateForStage(item);
    const active = refs();
    const currentLayout = layout(state);
    const beforeLayout = layout(item.beforeState);
    const Scene = scene();
    const nodeMap = new Map(state.nodes.map(node => [node.id, node]));
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 1000 ${currentLayout.height}`);
    appendMarker(svg);
    const title = svgElement("title"); title.textContent = `线索二叉树：${item.title}`;
    const desc = svgElement("desc"); desc.textContent = item.action[actionStage].text;
    svg.append(title, desc);

    state.nodes.forEach(node => {
      [["left", node.leftId], ["right", node.rightId]].forEach(([side, childId]) => {
        if (!childId) return;
        const from = currentLayout.positions.get(node.id);
        const to = currentLayout.positions.get(childId);
        const endpoints = Scene.circleEdgeEndpoints(from, to, 34, 34);
        const id = model().childEdge(node.id, childId, side);
        svg.append(svgElement("line", {
          x1: endpoints.x1, y1: endpoints.y1, x2: endpoints.x2, y2: endpoints.y2,
          class: `thread-child-edge${active.has(id) ? ` is-active is-${actionStage}` : ""}`,
          "data-ref-id": id
        }));
      });
    });

    const boundary = { START: { x: 48, y: currentLayout.height - 72 }, END: { x: 952, y: currentLayout.height - 72 } };
    text(svg, boundary.START.x, boundary.START.y + 6, "START", "thread-boundary-label");
    text(svg, boundary.END.x, boundary.END.y + 6, "END", "thread-boundary-label");
    state.nodes.forEach(node => {
      [["left", node.ltag, node.leftThreadId], ["right", node.rtag, node.rightThreadId]].forEach(([side, tag, targetId]) => {
        if (tag !== 1) return;
        const from = currentLayout.positions.get(node.id);
        const to = targetId ? currentLayout.positions.get(targetId) : boundary[side === "left" ? "START" : "END"];
        if (!from || !to) return;
        const sourceX = from.x + (side === "left" ? -29 : 29);
        const sourceY = from.y + 18;
        const targetX = targetId ? to.x + (side === "left" ? 25 : -25) : to.x;
        const targetY = targetId ? to.y + 18 : to.y;
        const bendY = Math.max(sourceY, targetY) + 58 + Math.abs(sourceX - targetX) * .04;
        const id = model().threadEdge(node.id, targetId, side);
        const path = svgElement("path", {
          d: `M${sourceX} ${sourceY} Q${(sourceX + targetX) / 2} ${bendY} ${targetX} ${targetY}`,
          class: `thread-link is-${side}${active.has(id) ? ` is-active is-${actionStage}` : ""}`,
          "data-ref-id": id, "marker-end": "url(#threadArrow)"
        });
        if (animate && actionStage === "result" && item.motions.some(motion => motion.edgeId === id) && !reducedMotion()) {
          path.setAttribute("pathLength", "1");
          path.classList.add("is-drawing");
        }
        svg.append(path);
      });
    });

    state.nodes.forEach(node => {
      const point = currentLayout.positions.get(node.id);
      const classes = ["thread-node"];
      if (active.has(node.id)) classes.push("is-active", `is-${actionStage}`);
      if (state.currentId === node.id) classes.push("is-current");
      if (state.preId === node.id) classes.push("is-pre");
      const group = svgElement("g", { class: classes.join(" "), transform: `translate(${point.x} ${point.y})`, "data-ref-id": node.id });
      group.append(svgElement("circle", { cx: 0, cy: 0, r: 34, class: "thread-node-body" }));
      const key = svgElement("text", { x: 0, y: 8, class: "thread-node-key", "text-anchor": "middle" }); key.textContent = node.key; group.append(key);
      [[-28, "L", node.ltag, model().fieldId(node.id, "ltag")], [28, "R", node.rtag, model().fieldId(node.id, "rtag")]].forEach(([x, label, tag, id]) => {
        const badge = svgElement("g", { class: `thread-tag is-${tag}${active.has(id) ? " is-linked" : ""}`, transform: `translate(${x} 44)`, "data-ref-id": id });
        badge.append(svgElement("rect", { x: -20, y: -12, width: 40, height: 24, rx: 8 }));
        const tagText = svgElement("text", { x: 0, y: 5, "text-anchor": "middle" }); tagText.textContent = `${label}${tag}`; badge.append(tagText); group.append(badge);
      });
      svg.append(group);
    });

    const cursorSpecs = [
      { id: "thread-cursor:p", nodeId: state.currentId, beforeId: item.beforeState.currentId, label: "p", dy: -53 },
      { id: "thread-cursor:pre", nodeId: state.preId, beforeId: item.beforeState.preId, label: "pre", dy: -77 }
    ];
    cursorSpecs.forEach(spec => {
      if (!spec.nodeId) return;
      const point = currentLayout.positions.get(spec.nodeId);
      const group = svgElement("g", { class: `thread-cursor ${active.has(spec.id) || active.has("thread-state:pre") ? `is-active is-${actionStage}` : ""}`, transform: `translate(${point.x} ${point.y + spec.dy})`, "data-ref-id": spec.id });
      group.append(svgElement("rect", { x: -28, y: -14, width: 56, height: 28, rx: 12 }));
      const label = svgElement("text", { x: 0, y: 5, "text-anchor": "middle" }); label.textContent = spec.label; group.append(label);
      if (animate && actionStage === "result" && spec.beforeId && spec.beforeId !== spec.nodeId && !reducedMotion()) {
        const before = beforeLayout.positions.get(spec.beforeId);
        Scene.appendMove(group, { x: before.x, y: before.y + spec.dy }, { x: point.x, y: point.y + spec.dy }, 560);
      }
      svg.append(group);
    });
    bindRefElements();
  }
  function bindRefElements() {
    byId("threadDiagram")?.querySelectorAll("[data-ref-id]").forEach(element => {
      element.addEventListener("mouseenter", () => activateRefs([element.dataset.refId]));
      element.addEventListener("mouseleave", () => activateRefs([...refs()]));
    });
  }
  function activateRefs(ids) {
    const set = new Set(ids);
    const panel = byId("threadedTreeAlgorithmPanel");
    panel?.querySelectorAll("[data-ref-id]").forEach(element => element.classList.toggle("is-linked", set.has(element.dataset.refId)));
  }
  function renderSequence(item) {
    const state = stateForStage(item);
    const modelApi = model();
    const inorder = byId("threadInorder");
    const output = byId("threadOutput");
    inorder.replaceChildren(...scenario.inorder.map((id, index) => {
      const chip = document.createElement("span"); chip.textContent = modelApi.TREE.nodes.find(node => node.id === id).key; chip.dataset.refId = `thread-seq:${index}`;
      chip.classList.toggle("is-visited", state.visited.includes(id)); chip.classList.toggle("is-current", state.currentId === id); return chip;
    }));
    output.replaceChildren(...state.output.map((id, index) => {
      const chip = document.createElement("span"); chip.textContent = modelApi.TREE.nodes.find(node => node.id === id).key; chip.dataset.refId = `thread-output:${index}`; return chip;
    }));
  }
  function renderCode(item) {
    byId("threadPseudocode").replaceChildren(...CODE[scenario.mode].map((line, index) => {
      const li = document.createElement("li"); li.textContent = line; li.classList.toggle("is-active", index + 1 === item.codeLine); return li;
    }));
  }
  function renderActions(item) {
    ACTION_STAGES.forEach(stage => {
      const button = byId(`threadAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      const value = item.action[stage];
      byId(`${button.id}Text`).textContent = value.text;
      button.classList.toggle("is-active", stage === actionStage);
      button.setAttribute("aria-pressed", String(stage === actionStage));
      button.dataset.refs = Object.values(value.refs).flat().join(" ");
    });
    byId("threadActionSummary").textContent = `当前原子动作：${item.atom}`;
    activateRefs([...refs()]);
  }
  function render(options = {}) {
    const item = step(); if (!item) return;
    renderRun += 1;
    byId("threadStepBadge").textContent = `${stepIndex + 1} / ${scenario.steps.length}`;
    byId("threadStepPhase").textContent = item.title;
    byId("threadStepFormula").textContent = item.formula;
    byId("threadExplanation").textContent = item.action[actionStage].text;
    byId("threadModeTitle").textContent = scenario.title;
    renderTree(item, Boolean(options.animate)); renderSequence(item); renderCode(item); renderActions(item);
    byId("threadPrevious").disabled = stepIndex === 0 && actionStage === "look";
    byId("threadNext").disabled = stepIndex === scenario.steps.length - 1 && actionStage === "result";
  }
  function stop() { if (timer) clearTimeout(timer); timer = null; playing = false; const button = byId("threadPlay"); if (button) button.textContent = "自动播放"; }
  function advance(automatic = false) {
    const stageIndex = ACTION_STAGES.indexOf(actionStage);
    if (stageIndex < 2) actionStage = ACTION_STAGES[stageIndex + 1];
    else if (stepIndex < scenario.steps.length - 1) { stepIndex += 1; actionStage = "look"; }
    else { stop(); return false; }
    render({ animate: true });
    if (automatic) timer = setTimeout(() => advance(true), 900);
    return true;
  }
  function retreat() {
    stop(); const stageIndex = ACTION_STAGES.indexOf(actionStage);
    if (stageIndex > 0) actionStage = ACTION_STAGES[stageIndex - 1];
    else if (stepIndex > 0) { stepIndex -= 1; actionStage = "result"; }
    render();
  }
  function rebuild() {
    stop(); scenario = model().buildScenario(byId("threadMode").value); stepIndex = 0; actionStage = "look"; render();
  }
  function mount() {
    if (mounted) { render(); return; }
    if (!byId("threadedTreeAlgorithmPanel")) return;
    mounted = true;
    byId("threadBuild").addEventListener("click", rebuild);
    byId("threadPrevious").addEventListener("click", retreat);
    byId("threadNext").addEventListener("click", () => { stop(); advance(); });
    byId("threadReset").addEventListener("click", () => { stop(); stepIndex = 0; actionStage = "look"; render(); });
    byId("threadPlay").addEventListener("click", () => { if (playing) { stop(); return; } playing = true; byId("threadPlay").textContent = "暂停播放"; advance(true); });
    ACTION_STAGES.forEach(stage => byId(`threadAction${stage[0].toUpperCase()}${stage.slice(1)}`).addEventListener("click", event => { stop(); actionStage = stage; render(); activateRefs((event.currentTarget.dataset.refs || "").split(/\s+/).filter(Boolean)); }));
    rebuild();
  }
  function pause() { stop(); renderRun += 1; }
  return { mount, pause, rebuild, layoutState: layout, ACTION_STAGES, visualFamily: scene()?.family, visualEngine: "BinaryTreeScene", get scenario() { return scenario; } };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/threaded-tree-lab.js");
