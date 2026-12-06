(function attachSearchTreeLab(root, factory) {
  const scene = root && root.BinaryTreeScene || (typeof require === "function" ? require("./binary-tree-scene.js") : null);
  const model = root && root.SearchTreeModel || (typeof require === "function" ? require("./search-tree-model.js") : null);
  const api = factory(model, scene);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SearchTreeLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createSearchTreeLab(Model, BinaryTreeScene) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const PRESET_GROUPS = {
    bst: ["bst-search", "bst-delete-leaf", "bst-delete-one", "bst-delete-two"],
    avl: ["avl-ll", "avl-rr", "avl-lr", "avl-rl", "avl-delete"]
  };
  let mounted = false;
  let scenario = null;
  let stepIndex = 0;
  let actionStage = "look";
  let timer = null;
  let autoPlaying = false;
  let renderRun = 0;
  let renderPromise = Promise.resolve();

  function byId(id) { return document.getElementById(id); }
  function svgElement(name, attrs) { return BinaryTreeScene.svgElement(name, attrs); }
  function clear(element) { while (element && element.firstChild) element.removeChild(element.firstChild); }
  function currentStep() { return scenario && scenario.steps[stepIndex]; }
  function visibleState(step) { return actionStage === "result" ? step.state : step.beforeState; }
  function activeAnchor(step) { return step[actionStage] || step.look; }
  function prefersReducedMotion() { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; }

  function fillPresetSelect(mode, preferred) {
    const select = byId("searchTreePreset");
    clear(select);
    PRESET_GROUPS[mode].forEach(function (key) {
      const option = document.createElement("option");
      option.value = key;
      option.textContent = Model.PRESETS[key].title;
      select.appendChild(option);
    });
    select.value = PRESET_GROUPS[mode].includes(preferred) ? preferred : PRESET_GROUPS[mode][0];
  }

  function applyPreset(key) {
    const preset = Model.PRESETS[key];
    if (!preset) return;
    byId("searchTreeMode").value = preset.mode;
    fillPresetSelect(preset.mode, key);
    byId("searchTreeOperation").value = preset.operation;
    byId("searchTreeValues").value = preset.values.join(", ");
    byId("searchTreeTarget").value = String(preset.target);
  }

  function treeLayout(state) {
    return BinaryTreeScene.layoutState(state, {
      layoutMode: "parent-centered",
      spreadToLevelWidth: true,
      xMin: 88,
      xMax: 912,
      yStart: 72,
      yGap: 116,
      minHeight: 330,
      bottomPadding: 102,
      horizontalStep: 104,
      singleChildOffset: 64,
      siblingRootGap: 80,
      minNodeGap: 80,
      maxSlotGap: 176
    });
  }

  function stateRefs(anchor) {
    return new Set([].concat(anchor.nodeIds || [], anchor.edgeIds || [], anchor.fieldIds || []));
  }

  function drawEdge(svg, edge, layout, activeRefs) {
    const source = layout.positions.get(edge.sourceId);
    const target = layout.positions.get(edge.targetId);
    if (!source || !target) return;
    const endpoints = BinaryTreeScene.circleEdgeEndpoints(source, target, 34, 34);
    const path = svgElement("line", {
      id: edge.id,
      class: "search-tree-edge" + (activeRefs.has(edge.id) ? " is-active is-" + actionStage : ""),
      x1: endpoints.x1,
      y1: endpoints.y1,
      x2: endpoints.x2,
      y2: endpoints.y2,
      "data-ref-id": edge.id
    });
    svg.appendChild(path);
  }

  function nodeClass(node, state, activeRefs) {
    const parts = ["search-tree-node"];
    if (activeRefs.has(node.id) || activeRefs.has(Model.fieldId(node.id, "key"))) parts.push("is-active");
    if (activeRefs.has(node.id) || activeRefs.has(Model.fieldId(node.id, "key")) || activeRefs.has(Model.fieldId(node.id, "height")) || activeRefs.has(Model.fieldId(node.id, "balance"))) parts.push("is-" + actionStage);
    if (activeRefs.has(Model.fieldId(node.id, "height"))) parts.push("is-height-active");
    if (activeRefs.has(Model.fieldId(node.id, "balance"))) parts.push("is-balance-active");
    if (Math.abs(node.balance) > 1) parts.push("is-unbalanced");
    if (state.transient && state.transient.successorId === node.id) parts.push("is-successor");
    return parts.join(" ");
  }

  function drawNode(svg, node, state, layout, previousLayout, activeRefs, animate, runId) {
    const point = layout.positions.get(node.id);
    const showBalance = scenario && scenario.config.mode === "avl";
    const group = svgElement("g", { id: node.id, class: nodeClass(node, state, activeRefs), transform: "translate(" + point.x + " " + point.y + ")", "data-ref-id": node.id, role: "button", tabindex: "0", "aria-label": showBalance ? "关键字 " + node.key + "，高度 " + node.height + "，平衡因子 " + node.balance : "关键字 " + node.key });
    const circle = svgElement("circle", { cx: 0, cy: 0, r: 34, class: "search-tree-node-body" });
    const key = svgElement("text", { x: 0, y: 7, "text-anchor": "middle", class: "search-tree-key" });
    key.textContent = String(node.key);
    group.append(circle, key);
    if (showBalance) {
      const metaX = point.x > 790 ? -110 : 26;
      const meta = svgElement("g", { class: "search-tree-node-meta", transform: "translate(" + metaX + " -50)" });
      const metaBox = svgElement("rect", { x: 0, y: 0, width: 84, height: 27, rx: 8 });
      const metaText = svgElement("text", { x: 42, y: 18, "text-anchor": "middle", "data-ref-id": Model.fieldId(node.id, "balance") });
      metaText.textContent = "h=" + node.height + " · BF=" + (node.balance > 0 ? "+" : "") + node.balance;
      meta.append(metaBox, metaText);
      group.append(meta);
    }
    if (animate && runId === renderRun && !prefersReducedMotion()) {
      const oldPoint = previousLayout && previousLayout.positions.get(node.id);
      if (oldPoint && (oldPoint.x !== point.x || oldPoint.y !== point.y)) {
        group.setAttribute("transform", "translate(" + point.x + " " + point.y + ")");
        BinaryTreeScene.appendMove(group, oldPoint, point, 520);
      } else if (!oldPoint) {
        const parentPoint = node.parentId && previousLayout && previousLayout.positions.get(node.parentId);
        const from = parentPoint || { x: point.x, y: Math.max(24, point.y - 84) };
        BinaryTreeScene.appendMove(group, from, point, 520);
      }
    }
    group.addEventListener("mouseenter", function () { activateReferences([node.id, Model.fieldId(node.id, "key"), Model.fieldId(node.id, "height"), Model.fieldId(node.id, "balance")]); });
    group.addEventListener("mouseleave", function () { activateReferences(Array.from(activeRefs)); });
    group.addEventListener("click", function () {
      byId("searchTreeActionSummary").textContent = "结点 " + node.key + "：高度 " + node.height + "，BF=" + node.balance + "；父结点 " + (node.parentId ? layout.map.get(node.parentId).key : "无（根）") + "。";
      activateReferences([node.id, Model.fieldId(node.id, "height"), Model.fieldId(node.id, "balance")]);
    });
    svg.appendChild(group);
  }

  function drawRemovedNodes(svg, step, beforeLayout, afterLayout, runId) {
    if (actionStage !== "result" || prefersReducedMotion() || runId !== renderRun) return;
    (step.delta.removedNodeIds || []).forEach(function (id) {
      const node = beforeLayout.map.get(id);
      const point = beforeLayout.positions.get(id);
      if (!node || !point) return;
      const targetId = step.motions.find(function (motion) { return motion.type === "remove-node" && motion.nodeId === id; })?.toNodeId;
      const targetPoint = targetId && afterLayout.positions.get(targetId) || point;
      const group = svgElement("g", { class: "search-tree-node is-removing", transform: "translate(" + targetPoint.x + " " + targetPoint.y + ")" });
      group.append(svgElement("circle", { cx: 0, cy: 0, r: 34, class: "search-tree-node-body" }));
      const text = svgElement("text", { x: 0, y: 7, "text-anchor": "middle", class: "search-tree-key" });
      text.textContent = node.key;
      group.append(text);
      group.append(svgElement("animateTransform", { attributeName: "transform", type: "translate", from: point.x + " " + point.y, to: targetPoint.x + " " + targetPoint.y, dur: "420ms", fill: "freeze" }));
      group.append(svgElement("animate", { attributeName: "opacity", from: "1", to: "0", dur: "420ms", fill: "freeze" }));
      svg.appendChild(group);
    });
  }

  function drawTree(step, options) {
    const svg = byId("searchTreeDiagram");
    const state = visibleState(step);
    const activeRefs = stateRefs(activeAnchor(step));
    const layout = treeLayout(state);
    const beforeLayout = treeLayout(step.beforeState);
    clear(svg);
    svg.setAttribute("viewBox", "0 0 " + layout.width + " " + layout.height);
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    const title = svgElement("title");
    title.textContent = (scenario.config.mode === "avl" ? "AVL 树" : "二叉搜索树") + "完整结构与当前操作";
    const desc = svgElement("desc");
    desc.textContent = "所有结点和真实父子连接始终可见；当前步骤只强化参与比较、删除或旋转的对象。";
    svg.append(title, desc);
    state.edges.forEach(function (edge) { drawEdge(svg, edge, layout, activeRefs); });
    state.nodes.forEach(function (node) { drawNode(svg, node, state, layout, beforeLayout, activeRefs, options.animate, options.runId); });
    drawRemovedNodes(svg, step, beforeLayout, layout, options.runId);
    bindReferenceElements(svg);
    return options.animate && !prefersReducedMotion() ? new Promise(function (resolve) { setTimeout(resolve, 560); }) : Promise.resolve();
  }

  function refSelector(id) {
    if (typeof CSS !== "undefined" && CSS.escape) return '[data-ref-id="' + CSS.escape(id) + '"]';
    return '[data-ref-id="' + id.replace(/"/g, '\\"') + '"]';
  }
  function activateReferences(ids) {
    const root = byId("searchTreeAlgorithmPanel");
    if (!root) return;
    root.querySelectorAll(".is-linked").forEach(function (element) { element.classList.remove("is-linked"); });
    (ids || []).forEach(function (id) {
      root.querySelectorAll(refSelector(id)).forEach(function (element) { element.classList.add("is-linked"); });
    });
  }
  function bindReferenceElements(scope) {
    (scope || document).querySelectorAll("[data-ref-id]").forEach(function (element) {
      element.addEventListener("mouseenter", function () { activateReferences([element.dataset.refId]); });
      element.addEventListener("mouseleave", function () { activateReferences(Array.from(stateRefs(activeAnchor(currentStep())))); });
    });
  }

  function renderPseudocode(step) {
    const list = byId("searchTreePseudocode");
    clear(list);
    const lines = Model.getPseudocode(scenario.config.mode, scenario.config.operation);
    const activeLine = Math.max(0, Math.min(lines.length - 1, step.pseudocodeLine - 1));
    lines.forEach(function (line, index) {
      const item = document.createElement("li");
      item.textContent = line;
      item.classList.toggle("is-active", index === activeLine);
      list.appendChild(item);
    });
  }

  function stageButton(stage) { return byId("searchTreeAction" + stage[0].toUpperCase() + stage.slice(1)); }
  function renderActionButtons(step) {
    ACTION_STAGES.forEach(function (stage) {
      const button = stageButton(stage);
      const data = step[stage];
      button.classList.toggle("is-active", stage === actionStage);
      button.setAttribute("aria-pressed", String(stage === actionStage));
      byId(button.id + "Text").textContent = data.text;
      button.dataset.refs = [].concat(data.nodeIds || [], data.edgeIds || [], data.fieldIds || []).join("|");
    });
  }

  function render(options) {
    const step = currentStep();
    if (!step) return;
    const runId = ++renderRun;
    byId("searchTreeStepBadge").textContent = (stepIndex + 1) + " / " + scenario.steps.length;
    byId("searchTreeStepPhase").textContent = step.title;
    byId("searchTreeStepFormula").textContent = step.formula;
    byId("searchTreeCurrentExplanation").textContent = step.explanation;
    byId("searchTreeActionSummary").textContent = activeAnchor(step).text;
    byId("searchTreeMetaLegend").textContent = scenario.config.mode === "avl" ? "AVL：h 为高度，BF=左高−右高" : "BST：先读关键字与比较方向";
    byId("searchTreeInvariantStrip").innerHTML = "<b>当前不变量：</b>" + step.invariant;
    byId("searchTreeLabTitle").textContent = scenario.config.mode === "avl" ? "AVL 树基本操作实验台" : "二叉搜索树基本操作实验台";
    byId("searchTreePrevious").disabled = stepIndex === 0 && actionStage === "look";
    byId("searchTreeNext").disabled = stepIndex === scenario.steps.length - 1 && actionStage === "result";
    byId("searchTreePlay").textContent = autoPlaying ? "暂停播放" : "自动播放";
    renderActionButtons(step);
    renderPseudocode(step);
    renderPromise = drawTree(step, { animate: Boolean(options && options.animate && actionStage === "result"), runId: runId });
    activateReferences(Array.from(stateRefs(activeAnchor(step))));
  }

  function setStage(stage, animate) {
    if (!ACTION_STAGES.includes(stage)) return;
    actionStage = stage;
    render({ animate: animate });
  }

  function nextAtom() {
    const stagePosition = ACTION_STAGES.indexOf(actionStage);
    if (stagePosition < ACTION_STAGES.length - 1) {
      setStage(ACTION_STAGES[stagePosition + 1], true);
      return true;
    }
    if (stepIndex < scenario.steps.length - 1) {
      stepIndex += 1;
      actionStage = "look";
      render({ animate: false });
      return true;
    }
    return false;
  }

  function previousAtom() {
    stopAutoplay();
    const stagePosition = ACTION_STAGES.indexOf(actionStage);
    if (stagePosition > 0) actionStage = ACTION_STAGES[stagePosition - 1];
    else if (stepIndex > 0) { stepIndex -= 1; actionStage = "result"; }
    render({ animate: false });
  }

  async function autoplayTick(runId) {
    if (!autoPlaying || runId !== renderRun) return;
    const advanced = nextAtom();
    await renderPromise;
    if (!autoPlaying || !advanced) { stopAutoplay(); render({ animate: false }); return; }
    timer = setTimeout(function () { autoplayTick(renderRun); }, 760);
  }

  function startAutoplay() {
    if (autoPlaying) { stopAutoplay(); render({ animate: false }); return; }
    autoPlaying = true;
    render({ animate: false });
    timer = setTimeout(function () { autoplayTick(renderRun); }, 260);
  }

  function stopAutoplay() {
    autoPlaying = false;
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function reset() {
    stopAutoplay();
    stepIndex = 0;
    actionStage = "look";
    render({ animate: false });
  }

  function rebuild() {
    stopAutoplay();
    const error = byId("searchTreeInputError");
    try {
      scenario = Model.buildScenario({
        mode: byId("searchTreeMode").value,
        operation: byId("searchTreeOperation").value,
        values: byId("searchTreeValues").value,
        target: byId("searchTreeTarget").value
      });
      error.hidden = true;
      error.textContent = "";
      stepIndex = 0;
      actionStage = "look";
      render({ animate: false });
    } catch (caught) {
      error.textContent = caught.message;
      error.hidden = false;
    }
  }

  function bindControls() {
    byId("searchTreeMode").addEventListener("change", function () {
      fillPresetSelect(this.value);
      applyPreset(byId("searchTreePreset").value);
      rebuild();
    });
    byId("searchTreePreset").addEventListener("change", function () { applyPreset(this.value); rebuild(); });
    byId("searchTreeBuild").addEventListener("click", rebuild);
    byId("searchTreePrevious").addEventListener("click", previousAtom);
    byId("searchTreeNext").addEventListener("click", function () { stopAutoplay(); nextAtom(); });
    byId("searchTreePlay").addEventListener("click", startAutoplay);
    byId("searchTreeReset").addEventListener("click", reset);
    ACTION_STAGES.forEach(function (stage) {
      const button = stageButton(stage);
      button.addEventListener("click", function () { stopAutoplay(); setStage(stage, stage === "result"); });
      button.addEventListener("mouseenter", function () { activateReferences((button.dataset.refs || "").split("|").filter(Boolean)); });
      button.addEventListener("focus", function () { activateReferences((button.dataset.refs || "").split("|").filter(Boolean)); });
      button.addEventListener("mouseleave", function () { activateReferences(Array.from(stateRefs(activeAnchor(currentStep())))); });
    });
  }

  function mount() {
    if (mounted) return;
    if (!Model || !byId("searchTreeAlgorithmPanel")) return;
    mounted = true;
    fillPresetSelect("bst", "bst-search");
    applyPreset("bst-search");
    bindControls();
    rebuild();
  }

  function pause() {
    stopAutoplay();
    renderRun += 1;
    if (mounted && scenario) render({ animate: false });
  }

  return {
    mount: mount,
    pause: pause,
    rebuild: rebuild,
    ACTION_STAGES: ACTION_STAGES,
    PRESET_GROUPS: PRESET_GROUPS,
    treeLayout: treeLayout,
    visualFamily: BinaryTreeScene.family,
    visualEngine: "BinaryTreeScene",
    get scenario() { return scenario; }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/search-tree-lab.js");
