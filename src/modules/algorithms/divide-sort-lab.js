(function attachDivideSortLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DivideSortLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createDivideSortLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const MODE_TEXT = {
    quick: {
      title: "快速排序：分区与递归区间",
      rule: "允许重复有限数值，2～12 项；固定采用右端枢轴的 Lomuto 分区，便于稳定追踪 i、j 与枢轴位置。",
      pseudocode: [
        "quickSort(A, low, high)",
        "若 low ≥ high，当前区间结束",
        "pivot ← A[high]，i ← low - 1",
        "令 j 从 low 扫描到 high - 1",
        "比较 A[j] 与 pivot",
        "若 A[j] ≤ pivot，则 i ← i + 1",
        "交换 A[i] 与 A[j]",
        "继续扫描下一个 j",
        "交换 A[i+1] 与 A[high]，枢轴归位",
        "递归处理枢轴左右两个子区间"
      ]
    },
    merge: {
      title: "归并排序：区间拆分、临时数组与写回",
      rule: "允许重复有限数值，2～12 项；相等关键字固定先取左段，因而保留原相对次序。",
      pseudocode: [
        "mergeSort(A, low, high)",
        "若 low = high，单元素区间已有序",
        "mid ← floor((low + high) / 2)",
        "递归排序左半区和右半区",
        "令 i、j 指向两个有序段首项",
        "临时数组 k 从 0 开始",
        "比较 A[i] 与 A[j]",
        "把较小者复制到 temp[k] 并推进来源游标",
        "重复，直到某一段耗尽",
        "把另一段剩余记录依次复制到 temp",
        "按顺序把 temp 写回 A[low..high]",
        "当前区间完成稳定归并",
        "最外层区间完成时排序结束"
      ]
    }
  };

  let mounted = false;
  let scenario = null;
  let stepIndex = 0;
  let actionStage = "look";
  let timer = null;
  let playing = false;
  let renderRun = 0;
  let renderPromise = Promise.resolve();

  function model() {
    return root?.DivideSortModel || (typeof require === "function" ? require("./divide-sort-model.js") : null);
  }

  function byId(id) {
    return typeof document === "undefined" ? null : document.getElementById(id);
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") element.setAttribute(key, String(value));
    });
    return element;
  }

  function text(svg, x, y, value, className, anchor = "middle") {
    const node = svgElement("text", { x, y, class: className, "text-anchor": anchor });
    node.textContent = String(value);
    svg.append(node);
    return node;
  }

  function currentStep() {
    return scenario?.steps?.[stepIndex] || null;
  }

  function currentAction() {
    return currentStep()?.action?.[actionStage] || { text: "", refs: {} };
  }

  function refsSet() {
    const refs = currentAction().refs || {};
    return new Set(Object.values(refs).flat());
  }

  function stateForStage(step) {
    if (!step) return null;
    return actionStage === "result" || !step.beforeState ? step.state : step.beforeState;
  }

  function slotPosition(token, count) {
    const [prefix, indexText] = String(token).split(":").slice(-2);
    const index = Number(indexText);
    const cellWidth = 68;
    const gap = 10;
    const total = count * cellWidth + Math.max(0, count - 1) * gap;
    const startX = Math.max(42, (1120 - total) / 2);
    return {
      x: startX + index * (cellWidth + gap) + cellWidth / 2,
      y: prefix === "temp" ? 338 : 170,
      left: startX + index * (cellWidth + gap),
      width: cellWidth
    };
  }

  function classFor(id, base, refs) {
    return `${base}${refs.has(id) ? ` is-active is-${actionStage}` : ""}`;
  }

  function drawDefinitions(svg) {
    const defs = svgElement("defs");
    const marker = svgElement("marker", { id: "dsPointerArrow", markerWidth: 8, markerHeight: 8, refX: 4, refY: 7, orient: "auto" });
    marker.append(svgElement("path", { d: "M0,0 L8,0 L4,8 Z" }));
    defs.append(marker);
    svg.append(defs);
  }

  function drawRange(svg, low, high, count, label, className, refId, y = 112) {
    if (low == null || high == null || low > high) return;
    const left = slotPosition(`ds:main:${low}`, count).left;
    const right = slotPosition(`ds:main:${high}`, count).left + slotPosition(`ds:main:${high}`, count).width;
    const group = svgElement("g", { class: className, "data-ds-object": refId });
    group.append(svgElement("rect", { x: left - 4, y, width: right - left + 8, height: 82, rx: 12 }));
    const labelNode = svgElement("text", { x: (left + right) / 2, y: y - 8, "text-anchor": "middle", class: "ds-range-label" });
    labelNode.textContent = label;
    group.append(labelNode);
    svg.append(group);
  }

  function drawPointer(svg, index, count, label, fieldId, y, refs) {
    if (index == null || index < 0 || index >= count) return;
    const position = slotPosition(`ds:main:${index}`, count);
    const group = svgElement("g", { class: classFor(fieldId, "ds-pointer", refs), "data-ds-object": fieldId });
    const line = svgElement("line", { x1: position.x, y1: y + 8, x2: position.x, y2: 126, "marker-end": "url(#dsPointerArrow)" });
    group.append(line);
    const labelNode = svgElement("text", { x: position.x, y, "text-anchor": "middle", class: "ds-pointer-label" });
    labelNode.textContent = label;
    group.append(labelNode);
    svg.append(group);
  }

  function drawRecord(svg, record, token, count, refs, options = {}) {
    if (!record) return null;
    const position = slotPosition(token, count);
    const classes = ["ds-record"];
    if (refs.has(record.id) || refs.has(token)) classes.push("is-active", `is-${actionStage}`);
    if (options.pivot) classes.push("is-pivot");
    if (options.settled) classes.push("is-settled");
    const group = svgElement("g", {
      class: classes.join(" "),
      "data-ds-object": record.id,
      "data-ds-position": token,
      transform: `translate(${position.left} ${position.y - 30})`
    });
    group.append(svgElement("rect", { width: position.width, height: 60, rx: 10 }));
    const key = svgElement("text", { x: position.width / 2, y: 29, "text-anchor": "middle", class: "ds-record-key" });
    key.textContent = String(record.key);
    group.append(key);
    const identity = svgElement("text", { x: position.width / 2, y: 49, "text-anchor": "middle", class: "ds-record-origin" });
    identity.textContent = `原#${record.origin + 1}`;
    group.append(identity);
    svg.append(group);
    return group;
  }

  function drawSlots(svg, state, refs) {
    const count = state.array.length;
    const mode = state.mode;
    text(svg, 32, 174, "主数组", "ds-row-label", "start");
    state.array.forEach((record, index) => {
      const token = `ds:main:${index}`;
      const position = slotPosition(token, count);
      const slot = svgElement("g", { class: classFor(token, "ds-slot", refs), "data-ds-object": token });
      slot.append(svgElement("rect", { x: position.left, y: 140, width: position.width, height: 60, rx: 10 }));
      const indexLabel = svgElement("text", { x: position.x, y: 220, "text-anchor": "middle", class: "ds-index-label" });
      indexLabel.textContent = `[${index}]`;
      slot.append(indexLabel);
      svg.append(slot);
      drawRecord(svg, record, token, count, refs, {
        pivot: mode === "quick" && state.pivotId === record.id,
        settled: mode === "quick" && (state.settledIndices || []).includes(index)
      });
    });

    if (mode === "merge") {
      text(svg, 32, 342, "临时数组", "ds-row-label", "start");
      state.temp.forEach((record, index) => {
        const token = `ds:temp:${index}`;
        const position = slotPosition(token, count);
        const slot = svgElement("g", { class: classFor(token, "ds-slot ds-temp-slot", refs), "data-ds-object": token });
        slot.append(svgElement("rect", { x: position.left, y: 308, width: position.width, height: 60, rx: 10 }));
        const indexLabel = svgElement("text", { x: position.x, y: 388, "text-anchor": "middle", class: "ds-index-label" });
        indexLabel.textContent = `[${index}]`;
        slot.append(indexLabel);
        svg.append(slot);
        drawRecord(svg, record, token, count, refs);
      });
    }
  }

  function drawTaskStrip(svg, state, refs) {
    const tasks = state.mode === "quick" ? (state.pendingRanges || []) : (state.callStack || []);
    const titleLabel = state.mode === "quick" ? "待处理递归区间（栈顶在右）" : "当前递归调用链（最深层在右）";
    text(svg, 42, 438, titleLabel, "ds-task-title", "start");
    if (!tasks.length) {
      text(svg, 42, 475, state.complete ? "已清空" : "暂无", "ds-task-empty", "start");
      return;
    }
    tasks.slice(-8).forEach((range, index) => {
      const id = `ds:range:${range.low}-${range.high}`;
      const x = 42 + index * 126;
      const group = svgElement("g", { class: classFor(id, "ds-task-chip", refs), "data-ds-object": id });
      group.append(svgElement("rect", { x, y: 452, width: 112, height: 44, rx: 9 }));
      const label = svgElement("text", { x: x + 56, y: 480, "text-anchor": "middle" });
      label.textContent = `[${range.low}, ${range.high}]`;
      group.append(label);
      svg.append(group);
    });
  }

  function drawStateFields(svg, state, refs) {
    if (state.mode === "quick") {
      drawPointer(svg, state.pivotIndex, state.array.length, state.pivotIndex == null ? "" : `pivot=${state.array[state.pivotIndex]?.key ?? ""}`, "pivot", 36, refs);
      drawPointer(svg, state.scanIndex, state.array.length, state.scanIndex == null ? "" : `j=${state.scanIndex}`, "scan", 62, refs);
      if (state.boundaryIndex != null && state.boundaryIndex >= 0) drawPointer(svg, state.boundaryIndex, state.array.length, `i=${state.boundaryIndex}`, "boundary", 88, refs);
      return;
    }
    drawPointer(svg, state.leftIndex, state.array.length, state.leftIndex == null ? "" : `i=${state.leftIndex}`, "left-pointer", 62, refs);
    drawPointer(svg, state.rightIndex, state.array.length, state.rightIndex == null ? "" : `j=${state.rightIndex}`, "right-pointer", 88, refs);
    if (state.writeIndex != null) drawPointer(svg, state.writeIndex, state.array.length, `写回 ${state.writeIndex}`, "write-pointer", 36, refs);
  }

  function animateMotions(svg, step, count, runId) {
    if (actionStage !== "result" || !step.motions?.length || runId !== renderRun) return Promise.resolve();
    const reduceMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return Promise.resolve();
    step.motions.forEach(motion => {
      const target = [...svg.querySelectorAll(`[data-ds-object="${motion.objectId}"]`)]
        .find(node => node.getAttribute("data-ds-position") === motion.to);
      if (!target) return;
      const from = slotPosition(motion.from, count);
      const to = slotPosition(motion.to, count);
      const animation = svgElement("animateTransform", {
        attributeName: "transform",
        type: "translate",
        additive: "sum",
        from: `${from.x - to.x} ${from.y - to.y}`,
        to: "0 0",
        dur: "480ms",
        fill: "freeze",
        begin: "indefinite"
      });
      target.append(animation);
      try { animation.beginElement(); } catch {}
    });
    return new Promise(resolve => setTimeout(resolve, 520));
  }

  function renderDiagram(step, options, runId) {
    const svg = byId("dsDiagram");
    if (!svg || !step) return Promise.resolve();
    const state = stateForStage(step);
    const refs = refsSet();
    svg.replaceChildren();
    svg.setAttribute("viewBox", "0 0 1120 525");
    svg.setAttribute("width", "1120");
    svg.setAttribute("height", "525");
    const title = svgElement("title");
    title.textContent = `${MODE_TEXT[state.mode].title}：${step.title}`;
    const description = svgElement("desc");
    description.textContent = currentAction().text;
    svg.append(title, description);
    drawDefinitions(svg);
    if (state.activeRange) drawRange(svg, state.activeRange.low, state.activeRange.high, state.array.length, `活动区间 [${state.activeRange.low}, ${state.activeRange.high}]`, classFor(`ds:range:${state.activeRange.low}-${state.activeRange.high}`, "ds-active-range", refs), `ds:range:${state.activeRange.low}-${state.activeRange.high}`);
    if (state.mode === "merge" && state.leftRange && state.rightRange) {
      drawRange(svg, state.leftRange.low, state.leftRange.high, state.array.length, "左有序段", "ds-sub-range is-left", `ds:range:${state.leftRange.low}-${state.leftRange.high}`, 238);
      drawRange(svg, state.rightRange.low, state.rightRange.high, state.array.length, "右有序段", "ds-sub-range is-right", `ds:range:${state.rightRange.low}-${state.rightRange.high}`, 238);
    }
    drawSlots(svg, state, refs);
    drawStateFields(svg, state, refs);
    drawTaskStrip(svg, state, refs);
    return options?.animate ? animateMotions(svg, step, state.array.length, runId) : Promise.resolve();
  }

  function renderPseudocode(mode, activeLine) {
    const list = byId("dsPseudocode");
    if (!list) return;
    list.replaceChildren(...MODE_TEXT[mode].pseudocode.map((line, index) => {
      const item = document.createElement("li");
      item.textContent = line;
      item.classList.toggle("is-active", index + 1 === activeLine);
      return item;
    }));
  }

  function render(options = {}) {
    const step = currentStep();
    if (!step) return Promise.resolve();
    const runId = ++renderRun;
    const action = currentAction();
    byId("dsStepBadge").textContent = `${stepIndex + 1} / ${scenario.steps.length}`;
    byId("dsStepPhase").textContent = step.title;
    byId("dsStepFormula").textContent = step.formula;
    byId("dsExplanation").textContent = action.text;
    byId("dsActionLookText").textContent = step.action.look.text;
    byId("dsActionDecisionText").textContent = step.action.decision.text;
    byId("dsActionResultText").textContent = step.action.result.text;
    byId("dsActionSummary").textContent = `当前原子动作：${step.atom} · ${step.phase}`;
    byId("dsTitle").textContent = MODE_TEXT[scenario.mode].title;
    byId("dsInputRule").innerHTML = `<b>输入约定：</b>${MODE_TEXT[scenario.mode].rule}`;
    ACTION_STAGES.forEach(stage => {
      const button = byId(`dsAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.classList.toggle("is-active", stage === actionStage);
      button.setAttribute("aria-pressed", String(stage === actionStage));
    });
    byId("dsPrevious").disabled = stepIndex === 0 && actionStage === "look";
    byId("dsNext").disabled = stepIndex === scenario.steps.length - 1 && actionStage === "result";
    byId("dsPlay").textContent = playing ? "暂停播放" : "自动播放";
    renderPseudocode(scenario.mode, step.codeLine);
    renderPromise = Promise.resolve(renderDiagram(step, options, runId));
    return renderPromise;
  }

  function setStage(stage, animate = false) {
    if (!ACTION_STAGES.includes(stage)) return;
    stop();
    actionStage = stage;
    render({ animate });
  }

  function advance(animate = true) {
    const stagePosition = ACTION_STAGES.indexOf(actionStage);
    if (stagePosition < ACTION_STAGES.length - 1) {
      actionStage = ACTION_STAGES[stagePosition + 1];
      render({ animate });
      return true;
    }
    if (stepIndex < scenario.steps.length - 1) {
      stepIndex += 1;
      actionStage = "look";
      render();
      return true;
    }
    return false;
  }

  function retreat() {
    stop();
    const stagePosition = ACTION_STAGES.indexOf(actionStage);
    if (stagePosition > 0) actionStage = ACTION_STAGES[stagePosition - 1];
    else if (stepIndex > 0) {
      stepIndex -= 1;
      actionStage = "result";
    }
    render();
  }

  function stop() {
    playing = false;
    if (timer) clearTimeout(timer);
    timer = null;
  }

  async function autoTick(runId) {
    if (!playing || runId !== renderRun) return;
    await renderPromise;
    if (!playing || runId !== renderRun) return;
    const moved = advance(true);
    if (!moved) {
      stop();
      render();
      return;
    }
    timer = setTimeout(() => autoTick(renderRun), actionStage === "result" ? 650 : 520);
  }

  function togglePlay() {
    if (playing) {
      stop();
      render();
      return;
    }
    playing = true;
    render();
    timer = setTimeout(() => autoTick(renderRun), 220);
  }

  function populatePresets(mode, selectedId) {
    const select = byId("dsPreset");
    const presets = model().PRESETS[mode];
    select.replaceChildren(...presets.map(preset => {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.label;
      return option;
    }));
    select.value = presets.some(preset => preset.id === selectedId) ? selectedId : presets[0].id;
    applyPreset();
  }

  function applyPreset() {
    const mode = byId("dsMode").value;
    const preset = model().PRESETS[mode].find(item => item.id === byId("dsPreset").value) || model().PRESETS[mode][0];
    byId("dsValues").value = preset.values.join(", ");
  }

  function rebuild() {
    stop();
    const error = byId("dsInputError");
    try {
      const mode = byId("dsMode").value;
      scenario = model().buildSteps(byId("dsValues").value, mode);
      stepIndex = 0;
      actionStage = "look";
      error.hidden = true;
      error.textContent = "";
      render();
    } catch (reason) {
      error.textContent = reason?.message || "无法生成排序过程。";
      error.hidden = false;
    }
  }

  function mount() {
    if (mounted || typeof document === "undefined") return;
    if (!byId("divideSortAlgorithmPanel")) return;
    mounted = true;
    byId("dsMode").addEventListener("change", () => populatePresets(byId("dsMode").value));
    byId("dsPreset").addEventListener("change", applyPreset);
    byId("dsBuild").addEventListener("click", rebuild);
    byId("dsPrevious").addEventListener("click", retreat);
    byId("dsNext").addEventListener("click", () => { stop(); advance(true); });
    byId("dsPlay").addEventListener("click", togglePlay);
    byId("dsReset").addEventListener("click", () => { stop(); stepIndex = 0; actionStage = "look"; render(); });
    ACTION_STAGES.forEach(stage => byId(`dsAction${stage[0].toUpperCase()}${stage.slice(1)}`).addEventListener("click", () => setStage(stage, stage === "result")));
    populatePresets("quick", "mixed");
    rebuild();
  }

  function pause() {
    stop();
    renderRun += 1;
    if (mounted && scenario) render();
  }

  return {
    mount,
    pause,
    rebuild,
    ACTION_STAGES,
    PRESET_GROUPS: model()?.PRESETS,
    visualFamily: "array-cursor-interval",
    visualEngine: "DivideSortLab",
    get scenario() { return scenario; }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/divide-sort-lab.js");
