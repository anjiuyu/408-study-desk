(function attachExpressionLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ExpressionLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createExpressionLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const PSEUDOCODE = [
    "初始化运算符栈与后缀输出序列",
    "从左到右读取一个中缀记号",
    "操作数：直接追加到后缀序列",
    "左括号：压入运算符栈",
    "运算符：比较栈顶优先级与结合性",
    "栈顶应先计算：弹出栈顶",
    "把弹出的运算符追加到后缀序列",
    "当前运算符压栈",
    "右括号：反复查看栈顶",
    "弹出括号内运算符到后缀序列",
    "弹出并丢弃左括号；右括号不入栈",
    "继续读取后续中缀记号",
    "输入结束：依次弹出剩余运算符",
    "从左到右扫描后缀序列",
    "读取一个后缀记号",
    "操作数：压入操作数栈",
    "运算符：先弹右操作数，再弹左操作数",
    "计算 left op right，并把结果压栈",
    "继续扫描后缀序列",
    "扫描结束：栈中唯一元素即最终结果"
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

  function model() { return root?.ExpressionModel || (typeof require === "function" ? require("./expression-model.js") : null); }
  function scene() { return root?.StackScene || (typeof require === "function" ? require("./stack-scene.js") : null); }
  function byId(id) { return typeof document === "undefined" ? null : document.getElementById(id); }
  function step() { return timeline[stepIndex] || null; }
  function action() { return step()?.action?.[actionStage] || { text: "", refs: {} }; }
  function refsSet() { return new Set(Object.values(action().refs || {}).flat()); }
  function stateForStage(item) { return actionStage === "result" || !item.beforeState ? item.state : item.beforeState; }
  function rebuildTimeline(reset = true) {
    if (!scenario) { timeline = []; return; }
    const phase = byId("exprPhase")?.value || "all";
    timeline = phase === "convert"
      ? scenario.steps.filter(item => item.state.phase === "convert")
      : phase === "evaluate"
        ? scenario.steps.filter(item => item.state.phase === "evaluate" || item.state.phase === "complete")
        : scenario.steps;
    if (reset) { stepIndex = 0; actionStage = "look"; }
    else stepIndex = Math.min(stepIndex, Math.max(0, timeline.length - 1));
  }

  function renderCode(activeLine) {
    const list = byId("exprPseudocode");
    list.replaceChildren(...PSEUDOCODE.map((line, index) => {
      const item = document.createElement("li");
      item.textContent = line;
      item.classList.toggle("is-active", index + 1 === activeLine);
      return item;
    }));
  }

  function drawDiagram(item, animate, runId) {
    const StackScene = scene();
    const svg = byId("exprDiagram");
    const state = stateForStage(item);
    const refs = refsSet();
    const tokenCount = state.tokens.length;
    const worldWidth = Math.max(1120, 100 + tokenCount * 66);
    const worldHeight = 650;
    const registry = StackScene.createPositionRegistry();
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${worldWidth} ${worldHeight}`);
    svg.setAttribute("width", worldWidth);
    svg.setAttribute("height", worldHeight);
    const title = StackScene.svgElement("title");
    title.textContent = `中缀转后缀与表达式求值：${item.title}`;
    const desc = StackScene.svgElement("desc");
    desc.textContent = action().text;
    svg.append(title, desc);

    StackScene.drawTokenRow(svg, {
      title: "完整中缀输入（未处理项保留为上下文）", items: state.tokens, x: 54, y: 62,
      cellWidth: 56, cellHeight: 48, gap: 8, positionPrefix: "expr:input", registry, refs, stage: actionStage,
      objectId: token => token.id, label: token => token.text, subLabel: (_, index) => index < state.cursor ? "已读" : index === state.cursor ? "游标" : "待读",
      classFor: (_, index) => index < state.cursor ? "is-consumed" : index === state.cursor ? "is-cursor" : "is-context"
    });

    StackScene.drawVerticalStack(svg, {
      title: "运算符栈", stackId: "expr:operator-stack", items: state.operatorStack,
      x: 54, y: 190, width: 150, slotHeight: 38, maxSlots: Math.max(7, Math.min(11, Math.ceil(tokenCount / 2))),
      positionPrefix: "expr:operator", registry, refs, stage: actionStage,
      objectId: token => token.id, label: token => token.text
    });

    StackScene.drawTokenRow(svg, {
      title: "后缀输出序列", items: state.postfix, x: 260, y: 222,
      cellWidth: 54, cellHeight: 48, gap: 8, positionPrefix: "expr:postfix", registry, refs, stage: actionStage,
      objectId: token => token.id, label: token => token.text, subLabel: (_, index) => state.phase === "evaluate" && index === state.evaluationCursor ? "求值游标" : ""
    });

    const valueStackX = worldWidth - 205;
    StackScene.drawVerticalStack(svg, {
      title: "操作数栈", stackId: "expr:value-stack", items: state.valueStack,
      x: valueStackX, y: 190, width: 150, slotHeight: 42, maxSlots: Math.max(7, Math.min(10, Math.ceil(tokenCount / 2))),
      positionPrefix: "expr:value", registry, refs, stage: actionStage,
      objectId: value => value.id, label: value => Number.isInteger(value.value) ? value.value : Number(value.value.toFixed(4)),
      subLabel: value => value.expression.length > 12 ? "中间结果" : value.expression
    });

    const calcX = worldWidth - 515;
    StackScene.appendText(svg, calcX, 423, "二元运算单元", "stack-scene-zone-title", "start");
    const calc = state.calculation;
    if (calc) {
      StackScene.drawMotionTarget(svg, { objectId: calc.left.id, positionId: "expr:calc:left", x: calcX, y: 446, width: 86, height: 52, label: `左 ${calc.left.value}`, registry, active: refs.has(calc.left.id), stage: actionStage });
      StackScene.drawMotionTarget(svg, { objectId: calc.right.id, positionId: "expr:calc:right", x: calcX + 100, y: 446, width: 86, height: 52, label: `右 ${calc.right.value}`, registry, active: refs.has(calc.right.id), stage: actionStage });
      StackScene.drawMotionTarget(svg, { objectId: calc.result.id, positionId: "expr:calc:result", x: calcX + 50, y: 530, width: 86, height: 52, label: `结果 ${Number.isInteger(calc.result.value) ? calc.result.value : Number(calc.result.value.toFixed(4))}`, registry, active: refs.has(calc.result.id), stage: actionStage });
      StackScene.appendText(svg, calcX + 93, 520, calc.operator.text, "expr-calc-operator");
    } else {
      const empty = StackScene.svgElement("rect", { x: calcX, y: 446, width: 186, height: 136, rx: 14, class: "expr-calc-empty" });
      svg.append(empty);
      StackScene.appendText(svg, calcX + 93, 515, "遇到后缀运算符时启用", "expr-calc-empty-text");
      registry.set("expr:calc:left", calcX + 43, 472);
      registry.set("expr:calc:right", calcX + 143, 472);
      registry.set("expr:calc:result", calcX + 93, 556);
    }

    const discardId = state.discardedTokenId;
    if (discardId) StackScene.drawMotionTarget(svg, { objectId: discardId, positionId: "expr:discard", x: 260, y: 520, width: 116, height: 48, label: "括号丢弃区", registry, active: refs.has(discardId), stage: actionStage });
    else {
      registry.set("expr:discard", 318, 544);
      const discard = StackScene.svgElement("g", { class: "expr-discard-zone" });
      discard.append(StackScene.svgElement("rect", { x: 260, y: 520, width: 116, height: 48, rx: 9 }));
      StackScene.appendText(discard, 318, 550, "括号丢弃区", "expr-discard-label");
      svg.append(discard);
    }

    return animate && actionStage === "result"
      ? StackScene.animateMotions(svg, item.motions, registry, runId, () => renderRun)
      : Promise.resolve();
  }

  function render(options = {}) {
    const item = step();
    if (!item) return Promise.resolve();
    const runId = ++renderRun;
    byId("exprStepBadge").textContent = `${stepIndex + 1} / ${timeline.length}`;
    byId("exprStepPhase").textContent = item.title;
    byId("exprStepFormula").textContent = item.formula;
    byId("exprExplanation").textContent = action().text;
    byId("exprActionLookText").textContent = item.action.look.text;
    byId("exprActionDecisionText").textContent = item.action.decision.text;
    byId("exprActionResultText").textContent = item.action.result.text;
    byId("exprActionSummary").textContent = `当前原子动作：${item.atom}`;
    ACTION_STAGES.forEach(stage => {
      const button = byId(`exprAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.classList.toggle("is-active", stage === actionStage);
      button.setAttribute("aria-pressed", String(stage === actionStage));
    });
    byId("exprPrevious").disabled = stepIndex === 0 && actionStage === "look";
    byId("exprNext").disabled = stepIndex === timeline.length - 1 && actionStage === "result";
    byId("exprPlay").textContent = playing ? "暂停播放" : "自动播放";
    byId("exprDepthSummary").textContent = `运算符栈峰值 ${scenario.metrics.maxOperatorDepth} · 操作数栈峰值 ${scenario.metrics.maxValueDepth}`;
    renderCode(item.codeLine);
    renderPromise = Promise.resolve(drawDiagram(item, Boolean(options.animate), runId));
    return renderPromise;
  }

  function stop() { playing = false; if (timer) clearTimeout(timer); timer = null; }
  function setStage(stage, animate = false) { if (!ACTION_STAGES.includes(stage)) return; stop(); actionStage = stage; render({ animate }); }
  function advance(animate = true) {
    const index = ACTION_STAGES.indexOf(actionStage);
    if (index < 2) { actionStage = ACTION_STAGES[index + 1]; render({ animate }); return true; }
    if (stepIndex < timeline.length - 1) { stepIndex += 1; actionStage = "look"; render(); return true; }
    return false;
  }
  function retreat() {
    stop();
    const index = ACTION_STAGES.indexOf(actionStage);
    if (index > 0) actionStage = ACTION_STAGES[index - 1];
    else if (stepIndex > 0) { stepIndex -= 1; actionStage = "result"; }
    render();
  }
  async function tick(runId) {
    if (!playing || runId !== renderRun) return;
    await renderPromise;
    if (!playing || runId !== renderRun) return;
    if (!advance(true)) { stop(); render(); return; }
    timer = setTimeout(() => tick(renderRun), actionStage === "result" ? 650 : 520);
  }
  function togglePlay() {
    if (playing) { stop(); render(); return; }
    playing = true; render(); timer = setTimeout(() => tick(renderRun), 220);
  }

  function applyPreset() {
    const preset = model().PRESETS.find(item => item.id === byId("exprPreset").value) || model().PRESETS[0];
    byId("exprInput").value = preset.expression;
  }
  function rebuild() {
    stop();
    const error = byId("exprInputError");
    try {
      scenario = model().buildSteps(byId("exprInput").value);
      rebuildTimeline(true); error.hidden = true; error.textContent = ""; render();
    } catch (reason) { error.textContent = reason?.message || "无法生成表达式过程。"; error.hidden = false; }
  }
  function mount() {
    if (mounted || typeof document === "undefined" || !byId("expressionAlgorithmPanel")) return;
    mounted = true;
    const select = byId("exprPreset");
    select.replaceChildren(...model().PRESETS.map(preset => {
      const option = document.createElement("option"); option.value = preset.id; option.textContent = preset.label; return option;
    }));
    select.addEventListener("change", applyPreset);
    byId("exprPhase").addEventListener("change", () => { stop(); rebuildTimeline(true); render(); });
    byId("exprBuild").addEventListener("click", rebuild);
    byId("exprPrevious").addEventListener("click", retreat);
    byId("exprNext").addEventListener("click", () => { stop(); advance(true); });
    byId("exprPlay").addEventListener("click", togglePlay);
    byId("exprReset").addEventListener("click", () => { stop(); stepIndex = 0; actionStage = "look"; render(); });
    ACTION_STAGES.forEach(stage => byId(`exprAction${stage[0].toUpperCase()}${stage.slice(1)}`).addEventListener("click", () => setStage(stage, stage === "result")));
    select.value = "precedence"; applyPreset(); rebuild();
  }
  function pause() { stop(); renderRun += 1; if (mounted && scenario) render(); }

  return { mount, pause, rebuild, ACTION_STAGES, visualFamily: scene()?.family, visualEngine: "StackScene", get scenario() { return scenario; } };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/expression-lab.js");
