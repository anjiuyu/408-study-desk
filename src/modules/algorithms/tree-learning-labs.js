(function attachTreeLearningLabs(root, factory) {
  const model = root && root.TreeLearningModel || (typeof require === "function" ? require("./tree-learning-model.js") : null);
  const scene = root && root.BinaryTreeScene || (typeof require === "function" ? require("./binary-tree-scene.js") : null);
  const api = factory(model, scene);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) {
    root.TreeTraversalLab = api.TreeTraversalLab;
    root.TreeRebuildLab = api.TreeRebuildLab;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createTreeLearningLabs(Model, BinaryTreeScene) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const PSEUDOCODE = {
    preorder: ["根结点入栈", "弹栈并访问根", "右孩子、左孩子依次入栈"],
    inorder: ["沿左链压栈", "弹栈并访问根", "转入右子树"],
    postorder: ["根结点首次入栈", "压入回访任务，再压右、左孩子", "回访任务出栈时访问根"],
    levelorder: ["根结点入队", "队首出队并访问", "左、右孩子依次入队"]
  };
  const REBUILD_PSEUDOCODE = {
    "pre-in": ["取先序区间首项作为根", "在中序区间定位根并计算左子树规模", "按规模切分先序和中序", "递归重建左、右子树"],
    "post-in": ["取后序区间末项作为根", "在中序区间定位根并计算左右规模", "按规模切分后序和中序", "递归重建左、右子树"],
    "level-in": ["取当前层序子序列首项作为根", "在中序区间定位根", "按中序左右集合过滤层序", "递归重建左、右子树"],
    "pre-post-ambiguous": ["先序首项与后序末项确定根", "用下一先序结点估算第一子树规模", "若只有一棵子树则记录方向歧义", "生成并比较不同合法结构"],
    "pre-post-full": ["先序首项与后序末项确定根", "定位下一先序结点并切分两棵非空子树", "递归重建左子树", "递归重建右子树"],
    "pre-null": ["顺序读取一个标记", "# 返回空；普通标记创建根", "递归读取左孩子", "递归读取右孩子"],
    "post-null": ["从末尾逆向读取一个标记", "# 返回空；普通标记创建根", "逆向递归读取右孩子", "逆向递归读取左孩子"]
  };

  function byId(id) { return typeof document === "undefined" ? null : document.getElementById(id); }
  function clear(element) { while (element && element.firstChild) element.removeChild(element.firstChild); }
  function svgElement(name, attrs) { return BinaryTreeScene.svgElement(name, attrs); }
  function reducedMotion() { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function stageData(step, stage) { return step && (step[stage] || step.look); }
  function refsOf(anchor) { return new Set([].concat(anchor && anchor.nodeIds || [], anchor && anchor.edgeIds || [])); }
  function visibleState(step, stage) { return stage === "result" ? step.state : step.beforeState; }
  function refSelector(id) {
    if (typeof CSS !== "undefined" && CSS.escape) return '[data-ref-id="' + CSS.escape(id) + '"]';
    return '[data-ref-id="' + String(id).replace(/"/g, '\\"') + '"]';
  }
  function activate(panelId, ids) {
    const panel = byId(panelId);
    if (!panel) return;
    panel.querySelectorAll(".is-linked").forEach(function (element) { element.classList.remove("is-linked"); });
    (ids || []).forEach(function (id) {
      panel.querySelectorAll(refSelector(id)).forEach(function (element) { element.classList.add("is-linked"); });
    });
  }
  function bindRefs(panelId, scope, fallback) {
    (scope || document).querySelectorAll("[data-ref-id]").forEach(function (element) {
      element.addEventListener("mouseenter", function () { activate(panelId, [element.dataset.refId]); });
      element.addEventListener("mouseleave", function () { activate(panelId, fallback()); });
    });
  }
  function layout(structure, overrides) {
    return BinaryTreeScene.layoutState(structure, Object.assign({
      layoutMode: "parent-centered",
      spreadToLevelWidth: true,
      width: 1000,
      xMin: 94,
      xMax: 906,
      yStart: 68,
      yGap: 104,
      minHeight: 322,
      bottomPadding: 92,
      horizontalStep: 100,
      singleChildOffset: 58,
      siblingRootGap: 78,
      minNodeGap: 78,
      maxSlotGap: 158
    }, overrides || {}));
  }
  function appendTree(svg, state, layoutState, activeRefs, stage, options) {
    const map = new Map((state.nodes || []).map(function (node) { return [node.id, node]; }));
    (state.edges || []).forEach(function (edge) {
      const source = layoutState.positions.get(edge.sourceId);
      const target = layoutState.positions.get(edge.targetId);
      if (!source || !target) return;
      const endpoints = BinaryTreeScene.circleEdgeEndpoints(source, target, 31, 31);
      svg.appendChild(svgElement("line", {
        x1: endpoints.x1,
        y1: endpoints.y1,
        x2: endpoints.x2,
        y2: endpoints.y2,
        class: "tree-study-edge" + (activeRefs.has(edge.id) ? " is-active is-" + stage : ""),
        "data-ref-id": edge.id
      }));
    });
    (state.nodes || []).forEach(function (node) {
      const point = layoutState.positions.get(node.id);
      if (!point) return;
      const classes = ["tree-study-node"];
      if (activeRefs.has(node.id)) classes.push("is-active", "is-" + stage);
      if (options.currentId === node.id) classes.push("is-current");
      if (options.addedId === node.id && stage === "result") classes.push("is-added");
      const group = svgElement("g", {
        class: classes.join(" "), transform: "translate(" + point.x + " " + point.y + ")",
        "data-ref-id": node.id, role: "img", "aria-label": "结点 " + node.key
      });
      group.appendChild(svgElement("circle", { cx: 0, cy: 0, r: 31, class: "tree-study-node-body" }));
      const text = svgElement("text", { x: 0, y: 7, "text-anchor": "middle", class: "tree-study-node-key" });
      text.textContent = node.key;
      group.appendChild(text);
      if (options.animateAdded && options.addedId === node.id && stage === "result" && !reducedMotion()) {
        const parentPoint = options.parentId && layoutState.positions.get(options.parentId);
        BinaryTreeScene.appendMove(group, parentPoint || { x: point.x, y: 18 }, point, 520);
      }
      svg.appendChild(group);
    });
    if (options.ghostId && !map.has(options.ghostId)) {
      const point = layoutState.positions.get(options.ghostId);
      const finalNode = layoutState.map.get(options.ghostId);
      if (point && finalNode) {
        const ghost = svgElement("g", { class: "tree-study-node is-ghost is-" + stage, transform: "translate(" + point.x + " " + point.y + ")", "data-ref-id": options.ghostId });
        ghost.appendChild(svgElement("circle", { cx: 0, cy: 0, r: 31, class: "tree-study-node-body" }));
        const text = svgElement("text", { x: 0, y: 7, "text-anchor": "middle", class: "tree-study-node-key" });
        text.textContent = finalNode.key;
        ghost.appendChild(text);
        svg.appendChild(ghost);
      }
    }
  }

  function createController(config) {
    let mounted = false;
    let scenario = null;
    let stepIndex = 0;
    let actionStage = "look";
    let playing = false;
    let timer = null;
    let renderPromise = Promise.resolve();
    let renderRun = 0;

    function step() { return scenario && scenario.steps[stepIndex]; }
    function anchor() { return stageData(step(), actionStage); }
    function stageButton(stage) { return byId(config.prefix + "Action" + stage[0].toUpperCase() + stage.slice(1)); }
    function stop() { playing = false; if (timer) clearTimeout(timer); timer = null; }
    function renderActions(item) {
      ACTION_STAGES.forEach(function (stage) {
        const button = stageButton(stage);
        const data = stageData(item, stage);
        button.classList.toggle("is-active", stage === actionStage);
        button.setAttribute("aria-pressed", String(stage === actionStage));
        byId(button.id + "Text").textContent = data.text;
        button.dataset.refs = [].concat(data.nodeIds || [], data.edgeIds || []).join("|");
      });
    }
    function renderPseudocode(item) {
      const list = byId(config.prefix + "Pseudocode");
      clear(list);
      const lines = config.pseudocode(scenario);
      lines.forEach(function (line, index) {
        const li = document.createElement("li");
        li.textContent = line;
        li.classList.toggle("is-active", index === Math.max(0, Math.min(lines.length - 1, item.pseudocodeLine - 1)));
        list.appendChild(li);
      });
    }
    function render(options) {
      const item = step();
      if (!item) return;
      const runId = ++renderRun;
      byId(config.prefix + "StepBadge").textContent = (stepIndex + 1) + " / " + scenario.steps.length;
      byId(config.prefix + "StepPhase").textContent = item.title;
      byId(config.prefix + "StepFormula").textContent = item.formula;
      byId(config.prefix + "Explanation").textContent = item.explanation;
      byId(config.prefix + "ActionSummary").textContent = anchor().text;
      byId(config.prefix + "Invariant").innerHTML = "<b>当前不变量：</b>" + item.invariant;
      byId(config.prefix + "Previous").disabled = stepIndex === 0 && actionStage === "look";
      byId(config.prefix + "Next").disabled = stepIndex === scenario.steps.length - 1 && actionStage === "result";
      byId(config.prefix + "Play").textContent = playing ? "暂停播放" : "自动播放";
      renderActions(item);
      renderPseudocode(item);
      renderPromise = Promise.resolve(config.draw(item, actionStage, scenario, Boolean(options && options.animate), runId));
      activate(config.panelId, Array.from(refsOf(anchor())));
    }
    function setStage(stage, animate) { if (ACTION_STAGES.includes(stage)) { actionStage = stage; render({ animate: animate }); } }
    function next() {
      const position = ACTION_STAGES.indexOf(actionStage);
      if (position < ACTION_STAGES.length - 1) { setStage(ACTION_STAGES[position + 1], true); return true; }
      if (stepIndex < scenario.steps.length - 1) { stepIndex += 1; actionStage = "look"; render(); return true; }
      return false;
    }
    function previous() {
      stop();
      const position = ACTION_STAGES.indexOf(actionStage);
      if (position > 0) actionStage = ACTION_STAGES[position - 1];
      else if (stepIndex > 0) { stepIndex -= 1; actionStage = "result"; }
      render();
    }
    async function tick(runId) {
      if (!playing || runId !== renderRun) return;
      const advanced = next();
      await renderPromise;
      if (!playing || !advanced) { stop(); render(); return; }
      timer = setTimeout(function () { tick(renderRun); }, 720);
    }
    function togglePlay() {
      if (playing) { stop(); render(); return; }
      playing = true; render(); timer = setTimeout(function () { tick(renderRun); }, 240);
    }
    function reset() { stop(); stepIndex = 0; actionStage = "look"; render(); }
    function rebuild() {
      stop();
      const error = byId(config.prefix + "Error");
      try {
        scenario = config.build(); stepIndex = 0; actionStage = "look";
        error.hidden = true; error.textContent = ""; render();
      } catch (caught) { error.textContent = caught.message; error.hidden = false; }
    }
    function bind() {
      byId(config.prefix + "Build").addEventListener("click", rebuild);
      byId(config.prefix + "Previous").addEventListener("click", previous);
      byId(config.prefix + "Next").addEventListener("click", function () { stop(); next(); });
      byId(config.prefix + "Play").addEventListener("click", togglePlay);
      byId(config.prefix + "Reset").addEventListener("click", reset);
      (config.extraBindings || function () {})(rebuild);
      ACTION_STAGES.forEach(function (stage) {
        const button = stageButton(stage);
        button.addEventListener("click", function () { stop(); setStage(stage, stage === "result"); });
        button.addEventListener("mouseenter", function () { activate(config.panelId, (button.dataset.refs || "").split("|").filter(Boolean)); });
        button.addEventListener("focus", function () { activate(config.panelId, (button.dataset.refs || "").split("|").filter(Boolean)); });
        button.addEventListener("mouseleave", function () { activate(config.panelId, Array.from(refsOf(anchor()))); });
      });
    }
    function mount() {
      if (mounted || !Model || !BinaryTreeScene || !byId(config.panelId)) return;
      mounted = true; bind(); rebuild();
    }
    function pause() { stop(); renderRun += 1; if (mounted && scenario) render(); }
    return { mount, pause, rebuild, layoutState: layout, ACTION_STAGES, visualFamily: BinaryTreeScene && BinaryTreeScene.family, visualEngine: "BinaryTreeScene", get scenario() { return scenario; } };
  }

  function drawTraversal(item, stage, scenario, animate) {
    const svg = byId("treeTraversalDiagram");
    const state = visibleState(item, stage);
    const activeRefs = refsOf(stageData(item, stage));
    const treeLayout = layout(scenario.structure);
    clear(svg); svg.setAttribute("viewBox", "0 0 " + treeLayout.width + " " + treeLayout.height);
    const title = svgElement("title"); title.textContent = scenario.title + " 的完整二叉树与当前访问位置";
    const desc = svgElement("desc"); desc.textContent = "树结构始终保留；当前结点、辅助栈或队列以及输出序列同步变化。";
    svg.append(title, desc);
    appendTree(svg, scenario.structure, treeLayout, activeRefs, stage, { currentId: state.currentId });
    renderTraversalBuffers(item, state, stage, animate);
    bindRefs("treeTraversalAlgorithmPanel", svg, function () { return Array.from(refsOf(stageData(item, stage))); });
    return animate && !reducedMotion() ? new Promise(function (resolve) { setTimeout(resolve, 430); }) : Promise.resolve();
  }
  function renderTraversalBuffers(item, state, stage, animate) {
    const mode = byId("treeTraversalMode").value;
    byId("treeTraversalWorkTitle").textContent = mode === "levelorder" ? "辅助队列（左侧为队首）" : "辅助栈（右侧为栈顶）";
    const work = byId("treeTraversalWorklist"); const output = byId("treeTraversalOutput"); clear(work); clear(output);
    const oldWork = item.beforeState.worklist || []; const oldOutput = item.beforeState.output || [];
    (state.worklist || []).forEach(function (task, index) {
      const chip = document.createElement("span");
      const node = state.nodes.find(function (entry) { return entry.id === task.id; });
      chip.textContent = (node ? node.key : "?") + (task.expanded ? " · 回访" : "");
      chip.dataset.refId = task.id;
      if (animate && stage === "result" && index >= oldWork.length) chip.classList.add("is-arriving");
      work.appendChild(chip);
    });
    (state.output || []).forEach(function (key, index) {
      const chip = document.createElement("span"); chip.textContent = key; chip.dataset.refId = Model.nodeId(key);
      if (animate && stage === "result" && index >= oldOutput.length) chip.classList.add("is-arriving");
      output.appendChild(chip);
    });
    byId("treeTraversalBufferNote").textContent = state.note || "";
    bindRefs("treeTraversalAlgorithmPanel", byId("treeTraversalBuffers"), function () { return Array.from(refsOf(stageData(item, stage))); });
  }

  function drawRebuild(item, stage, scenario, animate) {
    const svg = byId("treeRebuildDiagram");
    const state = visibleState(item, stage); const activeRefs = refsOf(stageData(item, stage));
    byId("treeRebuildTitle").textContent = scenario.title;
    const finalLayout = layout(scenario.finalState);
    clear(svg);
    const title = svgElement("title"); title.textContent = "由先序和中序逐步重建的完整二叉树位置";
    const desc = svgElement("desc"); desc.textContent = "已确定结构保持不动，新根沿父子关系移动到最终位置；歧义模式会并列显示两棵合法结果。";
    svg.append(title, desc);
    if (item.compareState && stage === "result") {
      const leftLayout = layout(state, { width: 460, xMin: 48, xMax: 412, yStart: 88, yGap: 88, minHeight: 300, bottomPadding: 70, maxSlotGap: 120 });
      const rightLayout = layout(item.compareState, { width: 460, xMin: 48, xMax: 412, yStart: 88, yGap: 88, minHeight: 300, bottomPadding: 70, maxSlotGap: 120 });
      const height = Math.max(leftLayout.height, rightLayout.height) + 34; svg.setAttribute("viewBox", "0 0 1000 " + height);
      const leftLabel = svgElement("text", { x: 250, y: 28, "text-anchor": "middle", class: "tree-study-compare-label" }); leftLabel.textContent = "合法结果 A：单孩子优先挂左";
      const rightLabel = svgElement("text", { x: 750, y: 28, "text-anchor": "middle", class: "tree-study-compare-label" }); rightLabel.textContent = "合法结果 B：单孩子优先挂右";
      const divider = svgElement("path", { d: "M 500 18 L 500 " + (height - 12), class: "tree-study-divider" });
      const leftGroup = svgElement("g", { transform: "translate(20 28)" }); const rightGroup = svgElement("g", { transform: "translate(520 28)" });
      appendTree(leftGroup, state, leftLayout, activeRefs, stage, { currentId: null });
      appendTree(rightGroup, item.compareState, rightLayout, activeRefs, stage, { currentId: null });
      svg.append(divider, leftLabel, rightLabel, leftGroup, rightGroup);
    } else {
      svg.setAttribute("viewBox", "0 0 " + finalLayout.width + " " + finalLayout.height);
      appendTree(svg, state, finalLayout, activeRefs, stage, { addedId: item.addedNodeId, parentId: item.parentId, ghostId: stage === "result" ? null : item.addedNodeId, animateAdded: animate });
    }
    renderSequence("treeRebuildPreorder", scenario.sequenceA, item.state.marksA);
    renderSequence("treeRebuildInorder", scenario.sequenceB, item.state.marksB);
    bindRefs("treeRebuildAlgorithmPanel", svg, function () { return Array.from(refsOf(stageData(item, stage))); });
    return animate && stage === "result" && !reducedMotion() ? new Promise(function (resolve) { setTimeout(resolve, 560); }) : Promise.resolve();
  }
  function renderSequence(id, values, marks) {
    const host = byId(id); clear(host);
    if (!values || !values.length) return;
    const activeKeys = new Set(marks && marks.activeKeys || []); const leftKeys = new Set(marks && marks.leftKeys || []); const rightKeys = new Set(marks && marks.rightKeys || []);
    values.forEach(function (key, index) {
      const chip = document.createElement("span"); chip.textContent = key; if (key !== "#") chip.dataset.refId = Model.nodeId(key);
      const inRange = marks && marks.activeRange && index >= marks.activeRange[0] && index <= marks.activeRange[1];
      if (inRange || activeKeys.has(key)) chip.classList.add("is-range");
      if (marks && (index === marks.rootIndex || key === marks.rootKey)) chip.classList.add("is-root");
      if (marks && marks.leftRange && index >= marks.leftRange[0] && index <= marks.leftRange[1] || leftKeys.has(key)) chip.classList.add("is-left-part");
      if (marks && marks.rightRange && index >= marks.rightRange[0] && index <= marks.rightRange[1] || rightKeys.has(key)) chip.classList.add("is-right-part");
      host.appendChild(chip);
    });
  }

  function applyRebuildPreset() {
    const mode = byId("treeRebuildMode").value; const preset = Model.REBUILD_PRESETS[mode];
    byId("treeRebuildFirstLabel").textContent = preset.firstLabel;
    byId("treeRebuildSecondLabel").textContent = preset.secondLabel || "第二序列";
    byId("treeRebuildPreorderInput").value = preset.first.join(" ");
    byId("treeRebuildInorderInput").value = preset.second.join(" ");
    byId("treeRebuildSecondField").hidden = !preset.second.length;
    byId("treeRebuildInorderInput").disabled = !preset.second.length;
    byId("treeRebuildSequenceALabel").textContent = preset.firstLabel;
    byId("treeRebuildSequenceBLabel").textContent = preset.secondLabel || "第二序列";
    byId("treeRebuildSequenceBRow").hidden = !preset.second.length;
    byId("treeRebuildInputRule").innerHTML = mode === "pre-post-ambiguous"
      ? "<b>当前结论：</b>普通二叉树的先序与后序一般不能唯一确定单孩子方向；最后一步会并列展示两个合法结果。"
      : mode === "pre-post-full"
        ? "<b>输入约定：</b>先序和后序必须描述同一棵满二叉树；任何非叶结点都必须同时拥有左右孩子。"
        : mode === "pre-null" || mode === "post-null"
          ? "<b>输入约定：</b># 表示一个确定的空孩子。普通结点互异；正确序列必须让所有递归分支恰好闭合。"
          : "<b>输入约定：</b>两个序列必须含有 1～15 个完全相同且互异的结点；当前组合可唯一重建普通二叉树。";
  }

  const TreeTraversalLab = createController({
    prefix: "treeTraversal", panelId: "treeTraversalAlgorithmPanel",
    build: function () { return Model.buildTraversalScenario({ mode: byId("treeTraversalMode").value }); },
    draw: drawTraversal, pseudocode: function (scenario) { return PSEUDOCODE[scenario.mode]; },
    extraBindings: function (rebuild) { byId("treeTraversalMode").addEventListener("change", rebuild); }
  });
  const TreeRebuildLab = createController({
    prefix: "treeRebuild", panelId: "treeRebuildAlgorithmPanel",
    build: function () { return Model.buildReconstructionScenario({ mode: byId("treeRebuildMode").value, first: byId("treeRebuildPreorderInput").value, second: byId("treeRebuildInorderInput").value }); },
    draw: drawRebuild,
    pseudocode: function (scenario) { return REBUILD_PSEUDOCODE[scenario.mode]; },
    extraBindings: function (rebuild) { applyRebuildPreset(); byId("treeRebuildMode").addEventListener("change", function () { applyRebuildPreset(); rebuild(); }); }
  });

  return { TreeTraversalLab, TreeRebuildLab, ACTION_STAGES };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/tree-learning-labs.js");
