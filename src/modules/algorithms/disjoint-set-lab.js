(function attachDisjointSetLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DisjointSetLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createDisjointSetLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const PSEUDOCODE = [
    "Initial：令所有 S[i] = −1",
    "Find(x)：cursor ← x",
    "当 S[cursor] ≥ 0 时沿双亲上行",
    "返回负值数组项所在的根",
    "可选：把 Find 路径结点直接改挂到根",
    "Union(x,y)：分别求两个代表根",
    "若两根相同则不再合并",
    "选择待保留根与待挂接根",
    "改父指针并合并两个负规模值",
    "保存完整森林与双亲数组"
  ];
  let mounted = false;
  let scenario = null;
  let timeline = [];
  let stepIndex = 0;
  let actionStage = "look";
  let playing = false;
  let timer = null;
  let renderRun = 0;
  let renderPromise = Promise.resolve();

  function model() { return root?.DisjointSetModel || (typeof require === "function" ? require("./disjoint-set-model.js") : null); }
  function arrayScene() { return root?.ArrayCursorScene || (typeof require === "function" ? require("./array-cursor-scene.js") : null); }
  function forestScene() { return root?.DisjointSetScene || (typeof require === "function" ? require("./disjoint-set-scene.js") : null); }
  function byId(id) { return typeof document === "undefined" ? null : document.getElementById(id); }
  function step() { return timeline[stepIndex] || null; }
  function currentAction() { return step()?.action?.[actionStage] || { text: "", refs: {} }; }
  function activeRefs() { return new Set(Object.values(currentAction().refs || {}).flat()); }
  function stateForStage(item) { return actionStage === "result" || !item.beforeState ? item.state : item.beforeState; }
  function reducedMotion() { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; }

  function renderCode(activeLine) {
    const list = byId("dsuPseudocode");
    list.replaceChildren(...PSEUDOCODE.map((line, index) => {
      const item = document.createElement("li");
      item.textContent = line;
      item.classList.toggle("is-active", index + 1 === activeLine);
      return item;
    }));
  }

  function drawOperationRow(Scene, svg, registry, state, worldWidth) {
    Scene.drawCellRow(svg, {
      title: "完整操作序列（F=查根，U=合并）",
      items: state.operations,
      x: 62,
      y: 58,
      cellWidth: 72,
      cellHeight: 46,
      gap: 8,
      canvasWidth: worldWidth,
      rowId: "dsu:row:operations",
      registry,
      refs: activeRefs(),
      stage: actionStage,
      positionId: operation => operation.id,
      objectId: operation => operation.id,
      label: operation => operation.label,
      indexLabel: operation => operation.index < state.opCursor ? "完成" : operation.index === state.opCursor ? "当前" : "待读",
      classFor: operation => operation.index < state.opCursor ? "is-consumed" : operation.index === state.opCursor ? "is-current" : "is-context"
    });
  }

  function drawParentArray(Scene, svg, registry, state, worldWidth) {
    const items = state.parent.map((value, index) => ({ index, value, id: model().parentCellId(index) }));
    Scene.drawCellRow(svg, {
      title: "双亲数组 S（负数=根及集合规模；非负数=双亲下标）",
      items,
      canvasWidth: worldWidth,
      xMin: 62,
      y: 182,
      cellWidth: 72,
      cellHeight: 64,
      gap: 9,
      rowId: "dsu:row:parent-array",
      registry,
      refs: activeRefs(),
      stage: actionStage,
      positionId: item => model().arrayPositionId(item.index),
      objectId: item => item.id,
      label: item => item.value,
      indexLabel: item => `S[${item.index}]`,
      subLabel: item => item.value < 0 ? `根 · ${Math.abs(item.value)}个` : `父=${item.value}`,
      classFor: item => item.value < 0 ? "is-dsu-root" : "is-dsu-child"
    });
    if (state.cursorNode !== null) {
      Scene.drawPointer(svg, {
        registry,
        objectId: "dsu:array-cursor",
        targetId: model().arrayPositionId(state.cursorNode),
        label: `读 S[${state.cursorNode}]`,
        side: "above",
        cellHeight: 64,
        active: true,
        stage: actionStage
      });
    }
  }

  function drawDiagram(item, animate, runId) {
    const ArrayScene = arrayScene();
    const ForestScene = forestScene();
    const state = stateForStage(item);
    const baseWidth = Math.max(1160, 150 + Math.max(state.count * 81, state.operations.length * 80));
    const layout = ForestScene.layoutForest(state.parent, { minWidth: baseWidth, yStart: 390, yGap: 118 });
    const worldWidth = layout.width;
    const worldHeight = Math.max(650, layout.height + 65);
    const svg = byId("dsuDiagram");
    const registry = ArrayScene.createPositionRegistry();
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${worldWidth} ${worldHeight}`);
    svg.setAttribute("width", worldWidth);
    svg.setAttribute("height", worldHeight);
    const title = ForestScene.svgElement("title");
    title.textContent = `并查集：${item.title}`;
    const desc = ForestScene.svgElement("desc");
    desc.textContent = currentAction().text;
    svg.append(title, desc);
    drawOperationRow(ArrayScene, svg, registry, state, worldWidth);
    drawParentArray(ArrayScene, svg, registry, state, worldWidth);
    ForestScene.drawForest(svg, {
      state,
      beforeState: item.beforeState,
      activeRefs: activeRefs(),
      stage: actionStage,
      animate: animate && runId === renderRun,
      reducedMotion,
      registry,
      layout: { minWidth: worldWidth, yStart: 390, yGap: 118 },
      elementId: model().elementId,
      parentCellId: model().parentCellId,
      edgeId: model().edgeId,
      forestPositionId: model().forestPositionId
    });
    ArrayScene.drawBadge(svg, {
      x: worldWidth - 390,
      y: worldHeight - 62,
      width: 330,
      height: 44,
      label: `集合 ${state.sets.length} · 读 ${state.parentReads} · 写 ${state.parentWrites}`,
      objectId: "dsu:metrics",
      positionId: "dsu:metrics",
      registry,
      active: activeRefs().has("components") || activeRefs().has("parent-array"),
      stage: actionStage
    });
    return ForestScene.animationPromise(animate && actionStage === "result", reducedMotion);
  }

  function render(options = {}) {
    const item = step();
    if (!item) return Promise.resolve();
    const runId = ++renderRun;
    byId("dsuStepBadge").textContent = `${stepIndex + 1} / ${timeline.length}`;
    byId("dsuStepPhase").textContent = item.title;
    byId("dsuStepFormula").textContent = item.formula;
    byId("dsuExplanation").textContent = currentAction().text;
    byId("dsuActionLookText").textContent = item.action.look.text;
    byId("dsuActionDecisionText").textContent = item.action.decision.text;
    byId("dsuActionResultText").textContent = item.action.result.text;
    byId("dsuActionSummary").textContent = `当前原子动作：${item.atom}；${stateForStage(item).message}`;
    ACTION_STAGES.forEach(stage => {
      const button = byId(`dsuAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.classList.toggle("is-active", stage === actionStage);
      button.setAttribute("aria-pressed", String(stage === actionStage));
      button.dataset.refs = Object.values(item.action[stage].refs || {}).flat().join("|");
    });
    byId("dsuPrevious").disabled = stepIndex === 0 && actionStage === "look";
    byId("dsuNext").disabled = stepIndex === timeline.length - 1 && actionStage === "result";
    byId("dsuPlay").textContent = playing ? "暂停播放" : "自动播放";
    renderCode(item.codeLine);
    renderPromise = Promise.resolve(drawDiagram(item, Boolean(options.animate), runId));
    return renderPromise;
  }

  function stop() {
    playing = false;
    if (timer) clearTimeout(timer);
    timer = null;
    renderRun += 1;
  }

  function advance(animate = true) {
    const stageIndex = ACTION_STAGES.indexOf(actionStage);
    if (stageIndex < ACTION_STAGES.length - 1) {
      actionStage = ACTION_STAGES[stageIndex + 1];
      render({ animate });
      return true;
    }
    if (stepIndex < timeline.length - 1) {
      stepIndex += 1;
      actionStage = "look";
      render();
      return true;
    }
    return false;
  }

  function retreat() {
    stop();
    const stageIndex = ACTION_STAGES.indexOf(actionStage);
    if (stageIndex > 0) actionStage = ACTION_STAGES[stageIndex - 1];
    else if (stepIndex > 0) { stepIndex -= 1; actionStage = "result"; }
    render();
  }

  async function tick(runId) {
    if (!playing || runId !== renderRun) return;
    await renderPromise;
    if (!playing || runId !== renderRun) return;
    if (!advance(true)) { stop(); render(); return; }
    timer = setTimeout(() => tick(renderRun), actionStage === "result" ? 760 : 570);
  }

  function togglePlay() {
    if (playing) { stop(); render(); return; }
    playing = true;
    render();
    timer = setTimeout(() => tick(renderRun), 250);
  }

  function setStage(stage) {
    stop();
    actionStage = stage;
    render({ animate: stage === "result" });
  }

  function applyPreset() {
    const preset = model().PRESETS.find(item => item.id === byId("dsuPreset").value) || model().PRESETS[0];
    byId("dsuCount").value = preset.count;
    byId("dsuStrategy").value = preset.strategy;
    byId("dsuCompression").value = preset.compression;
    byId("dsuOperations").value = preset.operations;
  }

  function rebuild() {
    stop();
    const error = byId("dsuInputError");
    try {
      scenario = model().buildScenario(byId("dsuOperations").value, byId("dsuStrategy").value, byId("dsuCompression").value, Number(byId("dsuCount").value));
      timeline = scenario.steps;
      stepIndex = 0;
      actionStage = "look";
      error.hidden = true;
      error.textContent = "";
      render();
    } catch (reason) {
      error.textContent = reason?.message || "无法生成并查集过程。";
      error.hidden = false;
    }
  }

  function mount() {
    if (mounted || typeof document === "undefined" || !byId("disjointSetAlgorithmPanel")) return;
    mounted = true;
    const preset = byId("dsuPreset");
    preset.replaceChildren(...model().PRESETS.map(item => {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.label;
      return option;
    }));
    preset.addEventListener("change", () => { applyPreset(); rebuild(); });
    byId("dsuBuild").addEventListener("click", rebuild);
    byId("dsuPrevious").addEventListener("click", retreat);
    byId("dsuNext").addEventListener("click", () => { stop(); advance(true); });
    byId("dsuPlay").addEventListener("click", togglePlay);
    byId("dsuReset").addEventListener("click", () => { stop(); stepIndex = 0; actionStage = "look"; render(); });
    ACTION_STAGES.forEach(stage => {
      const button = byId(`dsuAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.addEventListener("click", () => setStage(stage));
      button.addEventListener("focus", () => { if (actionStage !== stage) setStage(stage); });
      button.addEventListener("mouseenter", () => { if (!playing && actionStage !== stage) setStage(stage); });
    });
    applyPreset();
    rebuild();
  }

  return {
    mount,
    pause: stop,
    rebuild,
    ACTION_STAGES,
    visualFamily: model()?.VISUAL_FAMILY,
    visualEngine: "DisjointSetScene+ArrayCursorScene",
    get scenario() { return scenario; }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/disjoint-set-lab.js");
