(function attachKmpLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KmpLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createKmpLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const PSEUDOCODE = [
    "初始化指针与失配表",
    "比较当前两个字符",
    "相等：i、j 同时前进",
    "失配：j 沿 next / nextval 回退，i 不回退",
    "j=0：i 前进，j 回到 1",
    "j 越过模式串则匹配成功",
    "逐项得到 nextval 或结束构造"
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

  function model() { return root?.KmpModel || (typeof require === "function" ? require("./kmp-model.js") : null); }
  function scene() { return root?.ArrayCursorScene || (typeof require === "function" ? require("./array-cursor-scene.js") : null); }
  function byId(id) { return typeof document === "undefined" ? null : document.getElementById(id); }
  function step() { return timeline[stepIndex] || null; }
  function currentAction() { return step()?.action?.[actionStage] || { text: "", refs: {} }; }
  function refsSet() { return new Set(Object.values(currentAction().refs || {}).flat()); }
  function stateForStage(item) { return actionStage === "result" || !item.beforeState ? item.state : item.beforeState; }

  function renderCode(activeLine) {
    const list = byId("kmpPseudocode");
    list.replaceChildren(...PSEUDOCODE.map((line, index) => {
      const item = document.createElement("li");
      item.textContent = line;
      item.classList.toggle("is-active", index + 1 === activeLine);
      return item;
    }));
  }

  function addRow(Scene, parent, registry, options) {
    return Scene.drawCellRow(parent, { ...options, registry, refs: refsSet(), stage: actionStage });
  }

  function drawDiagram(item, animate, runId) {
    const Scene = scene();
    const state = stateForStage(item);
    const refs = refsSet();
    const svg = byId("kmpDiagram");
    const cellWidth = 56;
    const gap = 7;
    const stepWidth = cellWidth + gap;
    const worldWidth = Math.max(1180, 140 + Math.max(state.text.length, state.pattern.length + Math.max(0, state.alignmentStart - 1)) * stepWidth);
    const worldHeight = state.mode === "build" ? 600 : 650;
    const baseX = 70;
    const registry = Scene.createPositionRegistry();
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${worldWidth} ${worldHeight}`);
    svg.setAttribute("width", worldWidth);
    svg.setAttribute("height", worldHeight);
    const title = Scene.svgElement("title"); title.textContent = `KMP：${item.title}`;
    const desc = Scene.svgElement("desc"); desc.textContent = currentAction().text;
    svg.append(title, desc);

    const textGeometry = addRow(Scene, svg, registry, {
      title: state.mode === "build" ? "模式串 P（构造边界）" : "主串 T（i 始终只向右）",
      items: state.mode === "build" ? state.pattern : state.text,
      x: baseX, y: 76, cellWidth, gap, cellHeight: 56,
      rowId: state.mode === "build" ? "kmp:row:pattern" : "kmp:row:text",
      positionPrefix: state.mode === "build" ? "kmp:pattern" : "kmp:text",
      positionId: item => item.id, objectId: item => item.id, label: item => item.value, indexLabel: item => String(item.index)
    });

    const primaryLength = state.mode === "build" ? state.pattern.length : state.text.length;
    registry.set(state.mode === "build" ? model().cell("pattern", primaryLength + 1) : model().cell("text", primaryLength + 1), baseX + primaryLength * stepWidth + cellWidth / 2, 104);
    registry.set("kmp:prefix-zero", baseX - 35, state.mode === "build" ? 104 : 218);

    if (state.mode === "build") {
      if (state.buildI) Scene.drawPointer(svg, { registry, objectId: model().pointer("build-i"), targetId: model().cell("pattern", state.buildI), label: `i=${state.buildI}`, side: "below", cellHeight: 56, active: refs.has(model().pointer("build-i")), stage: actionStage });
      const jTarget = state.buildJ ? model().cell("pattern", state.buildJ) : "kmp:prefix-zero";
      Scene.drawPointer(svg, { registry, objectId: model().pointer("build-j"), targetId: jTarget, label: `j=${state.buildJ}`, side: "above", cellHeight: 56, active: refs.has(model().pointer("build-j")), stage: actionStage });
    } else {
      const patternX = baseX + Math.max(0, state.alignmentStart - 1) * stepWidth;
      const patternGroup = Scene.svgElement("g", { "data-array-object": "kmp:pattern-row", "data-array-position": model().alignment(state.alignmentStart) });
      addRow(Scene, patternGroup, registry, {
        title: `模式串 P（候选起点 ${state.alignmentStart}）`, items: state.pattern,
        x: patternX, y: 190, cellWidth, gap, cellHeight: 56, rowId: "kmp:row:pattern",
        positionPrefix: "kmp:pattern", positionId: pattern => pattern.id, objectId: pattern => pattern.id,
        label: pattern => pattern.value, indexLabel: pattern => String(pattern.index)
      });
      svg.append(patternGroup);
      const patternWidth = state.pattern.length * cellWidth + Math.max(0, state.pattern.length - 1) * gap;
      for (let start = 1; start <= state.text.length + 1; start += 1) registry.set(model().alignment(start), baseX + (start - 1) * stepWidth + patternWidth / 2, 218);
      registry.set(model().cell("pattern", state.pattern.length + 1), patternX + state.pattern.length * stepWidth + cellWidth / 2, 218);
      if (state.i) Scene.drawPointer(svg, { registry, objectId: model().pointer("i"), targetId: model().cell("text", state.i), label: `i=${state.i}`, side: "above", cellHeight: 56, active: refs.has(model().pointer("i")), stage: actionStage });
      const jTarget = state.j ? model().cell("pattern", state.j) : "kmp:prefix-zero";
      Scene.drawPointer(svg, { registry, objectId: model().pointer("j"), targetId: jTarget, label: `j=${state.j}`, side: "below", cellHeight: 56, active: refs.has(model().pointer("j")), stage: actionStage });
    }

    const tableY = state.mode === "build" ? 260 : 360;
    const values = state.pattern.map((patternItem, index) => ({ index: index + 1, value: state.next[index + 1], id: model().cell("next", index + 1) }));
    addRow(Scene, svg, registry, {
      title: "next：失配后可继续比较的模式位置", items: values, x: baseX, y: tableY,
      cellWidth, gap, cellHeight: 48, rowId: "kmp:row:next", positionPrefix: "kmp:next",
      positionId: value => value.id, objectId: value => value.id, label: value => value.value ?? "·", indexLabel: value => String(value.index),
      classFor: value => state.mode === "next" ? "is-primary-table" : ""
    });
    const nextvalValues = state.pattern.map((patternItem, index) => ({ index: index + 1, value: state.nextval[index + 1], id: model().cell("nextval", index + 1) }));
    addRow(Scene, svg, registry, {
      title: "nextval：跳过必然重复的失配", items: nextvalValues, x: baseX, y: tableY + 112,
      cellWidth, gap, cellHeight: 48, rowId: "kmp:row:nextval", positionPrefix: "kmp:nextval",
      positionId: value => value.id, objectId: value => value.id, label: value => value.value ?? "·", indexLabel: value => String(value.index),
      classFor: value => state.mode === "nextval" ? "is-primary-table" : ""
    });
    Scene.drawBadge(svg, {
      x: worldWidth - 315, y: worldHeight - 104, width: 245, height: 54,
      label: state.complete ? (state.mode === "build" ? "失配表已完成" : state.result > 0 ? `匹配位置 ${state.result}` : "未找到") : `字符比较 ${state.comparisons} 次`,
      objectId: "kmp:result", positionId: "kmp:result", registry, active: refs.has("complete") || refs.has("match-result"), stage: actionStage
    });
    registry.set("kmp:row:pattern", baseX + textGeometry.width / 2, state.mode === "build" ? 104 : 218);
    return animate && actionStage === "result" ? Scene.animateMotions(svg, item.motions, registry, runId, () => renderRun) : Promise.resolve();
  }

  function render(options = {}) {
    const item = step();
    if (!item) return Promise.resolve();
    const runId = ++renderRun;
    byId("kmpStepBadge").textContent = `${stepIndex + 1} / ${timeline.length}`;
    byId("kmpStepPhase").textContent = item.title;
    byId("kmpStepFormula").textContent = item.formula;
    byId("kmpExplanation").textContent = currentAction().text;
    byId("kmpActionLookText").textContent = item.action.look.text;
    byId("kmpActionDecisionText").textContent = item.action.decision.text;
    byId("kmpActionResultText").textContent = item.action.result.text;
    byId("kmpActionSummary").textContent = `当前原子动作：${item.atom}`;
    ACTION_STAGES.forEach(stage => {
      const button = byId(`kmpAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.classList.toggle("is-active", stage === actionStage);
      button.setAttribute("aria-pressed", String(stage === actionStage));
    });
    byId("kmpPrevious").disabled = stepIndex === 0 && actionStage === "look";
    byId("kmpNext").disabled = stepIndex === timeline.length - 1 && actionStage === "result";
    byId("kmpPlay").textContent = playing ? "暂停播放" : "自动播放";
    renderCode(item.codeLine);
    renderPromise = Promise.resolve(drawDiagram(item, Boolean(options.animate), runId));
    return renderPromise;
  }

  function stop() { playing = false; if (timer) clearTimeout(timer); timer = null; }
  function advance(animate = true) {
    const stageIndex = ACTION_STAGES.indexOf(actionStage);
    if (stageIndex < 2) { actionStage = ACTION_STAGES[stageIndex + 1]; render({ animate }); return true; }
    if (stepIndex < timeline.length - 1) { stepIndex += 1; actionStage = "look"; render(); return true; }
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
    timer = setTimeout(() => tick(renderRun), actionStage === "result" ? 720 : 560);
  }
  function togglePlay() {
    if (playing) { stop(); render(); return; }
    playing = true; render(); timer = setTimeout(() => tick(renderRun), 240);
  }
  function setStage(stage) { stop(); actionStage = stage; render({ animate: stage === "result" }); }
  function applyPreset() {
    const preset = model().PRESETS.find(item => item.id === byId("kmpPreset").value) || model().PRESETS[0];
    byId("kmpText").value = preset.text;
    byId("kmpPattern").value = preset.pattern;
  }
  function rebuild() {
    stop();
    const error = byId("kmpInputError");
    try {
      scenario = model().buildScenario(byId("kmpText").value, byId("kmpPattern").value, byId("kmpMode").value);
      timeline = scenario.steps;
      stepIndex = 0; actionStage = "look";
      error.hidden = true; error.textContent = ""; render();
    } catch (reason) { error.textContent = reason?.message || "无法生成 KMP 过程。"; error.hidden = false; }
  }
  function mount() {
    if (mounted || typeof document === "undefined" || !byId("kmpAlgorithmPanel")) return;
    mounted = true;
    const select = byId("kmpPreset");
    select.replaceChildren(...model().PRESETS.map(preset => { const option = document.createElement("option"); option.value = preset.id; option.textContent = preset.label; return option; }));
    select.addEventListener("change", applyPreset);
    byId("kmpBuild").addEventListener("click", rebuild);
    byId("kmpMode").addEventListener("change", rebuild);
    byId("kmpPrevious").addEventListener("click", retreat);
    byId("kmpNext").addEventListener("click", () => { stop(); advance(true); });
    byId("kmpPlay").addEventListener("click", togglePlay);
    byId("kmpReset").addEventListener("click", () => { stop(); stepIndex = 0; actionStage = "look"; render(); });
    ACTION_STAGES.forEach(stage => byId(`kmpAction${stage[0].toUpperCase()}${stage.slice(1)}`).addEventListener("click", () => setStage(stage)));
    select.value = "fallback"; applyPreset(); rebuild();
  }
  function pause() { stop(); renderRun += 1; }

  return { mount, pause, rebuild, ACTION_STAGES, visualFamily: scene()?.family, visualEngine: "ArrayCursorScene", get scenario() { return scenario; } };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/kmp-lab.js");
