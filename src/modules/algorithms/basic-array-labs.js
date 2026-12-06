(function attachBasicArrayLabs(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.BasicArrayLabs = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createBasicArrayLabs(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const byId = id => typeof document === "undefined" ? null : document.getElementById(id);
  const model = () => root?.BasicArrayModel || (typeof require === "function" ? require("./basic-array-model.js") : null);
  const scene = () => root?.ArrayCursorScene || (typeof require === "function" ? require("./array-cursor-scene.js") : null);

  const CODE = {
    binary: ["low ← 0, high ← n − 1", "while low ≤ high", "mid ← ⌊(low + high) / 2⌋", "比较 key 与 A[mid]", "相等：返回 mid", "更小：high ← mid − 1", "更大：low ← mid + 1", "区间为空：返回 −1"],
    "insertion-direct": ["有序区先取 A[0]", "key ← A[i]，暂存完整记录", "从 i−1 向左比较 A[j] 与 key", "较大记录 A[j] 右移一格", "把 key 写入最终空位", "有序区扩展一项", "全部记录插入完成"],
    "insertion-binary": ["有序区先取 A[0]", "key ← A[i]，暂存完整记录", "在有序区折半寻找第一个 > key 的位置", "固定 insertAt", "区间 [insertAt,i−1] 整体右移", "把 key 写入 insertAt", "全部记录插入完成"],
    bubble: ["end ← n − 1", "开始一趟，swapped ← false", "比较相邻 A[j] 与 A[j+1]", "逆序时交换两条记录", "本趟最大值落到 end；无交换则结束", "数组有序"],
    selection: ["i ← 0", "min ← i", "扫描 j 并更新 min", "交换 A[i] 与 A[min]（若不同）", "已确定前缀增加一项", "数组有序"]
  };

  const CONFIGS = [
    {
      key: "binary", prefix: "bs", panelId: "binarySearchAlgorithmPanel", presets: "binary",
      build() { return model().buildBinary(byId("bsValues").value, byId("bsTarget").value); },
      applyPreset(preset) { byId("bsValues").value = preset.values; byId("bsTarget").value = preset.target; },
      codeKey() { return "binary"; }
    },
    {
      key: "insertion", prefix: "ins", panelId: "insertionSortAlgorithmPanel", presets: "insertion",
      build() { return model().buildInsertion(byId("insValues").value, byId("insMode").value); },
      applyPreset(preset) { byId("insMode").value = preset.mode; byId("insValues").value = preset.values; },
      codeKey(scenario) { return `insertion-${scenario.mode}`; }
    },
    {
      key: "elementary", prefix: "els", panelId: "elementarySortAlgorithmPanel", presets: "elementary",
      build() { return model().buildElementary(byId("elsValues").value, byId("elsMode").value); },
      applyPreset(preset) { byId("elsMode").value = preset.mode; byId("elsValues").value = preset.values; },
      codeKey(scenario) { return scenario.mode; }
    }
  ];

  function refsSet(action) {
    return new Set(Object.values(action?.refs || {}).flat());
  }

  function appendRange(svg, registry, state, options) {
    const range = options.range;
    if (!range || range[0] > range[1]) return;
    const start = registry.get(model().positionId(range[0]));
    const end = registry.get(model().positionId(range[1]));
    if (!start || !end) return;
    const x1 = start.x - options.cellWidth / 2;
    const x2 = end.x + options.cellWidth / 2;
    const y = options.y;
    const active = options.refs.has(options.objectId);
    const group = scene().svgElement("g", {
      class: `basic-array-range ${options.kind}${active ? ` is-active is-${options.stage}` : ""}`,
      "data-array-object": options.objectId,
      "data-array-position": options.objectId
    });
    group.append(scene().svgElement("path", { d: `M${x1} ${y + 12} V${y} H${x2} V${y + 12}` }));
    scene().appendText(group, (x1 + x2) / 2, y - 10, options.label, "basic-array-range-label");
    svg.append(group);
    registry.set(options.objectId, (x1 + x2) / 2, y);
  }

  function cellClass(state, index) {
    const classes = [];
    if (state.array[index] == null) classes.push("is-empty-slot");
    if (state.settledRange && index >= state.settledRange[0] && index <= state.settledRange[1]) classes.push("is-settled");
    if (state.activeRange && (index < state.activeRange[0] || index > state.activeRange[1])) classes.push("is-context");
    return classes.join(" ");
  }

  function drawPointer(svg, registry, state, name, options, refs, stage) {
    const index = state.pointers?.[name];
    if (!Number.isInteger(index) || index < 0 || index >= state.array.length) return;
    scene().drawPointer(svg, {
      registry,
      objectId: model().pointerId(name),
      targetId: model().positionId(index),
      label: options.label(index),
      side: options.side,
      lane: options.lane || 0,
      cellHeight: 72,
      active: refs.has(model().pointerId(name)) || refs.has(model().positionId(index)),
      stage
    });
  }

  function renderScene(controller, options = {}) {
    const item = controller.currentStep();
    const state = controller.stateForStage(item);
    const action = controller.currentAction();
    const refs = refsSet(action);
    const svg = byId(`${controller.prefix}Diagram`);
    if (!svg || !item) return Promise.resolve();
    while (svg.firstChild) svg.firstChild.remove();
    const width = Math.max(1120, state.array.length * 92 + 180);
    const height = 590;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    const registry = scene().createPositionRegistry();
    const cellWidth = 74;

    if (state.target != null) {
      scene().drawBadge(svg, { x: 72, y: 58, width: 175, height: 52, label: `目标 key = ${state.target}`, objectId: model().fieldId("target"), positionId: model().fieldId("target"), registry, active: refs.has(model().fieldId("target")), stage: controller.actionStage });
    }
    if (state.held) {
      scene().drawBadge(svg, { x: width - 250, y: 58, width: 178, height: 52, label: `暂存 key = ${state.held.key}`, objectId: state.held.id, positionId: model().fieldId("holding"), registry, active: refs.has(state.held.id) || refs.has(model().fieldId("holding")), stage: controller.actionStage });
    } else {
      registry.set(model().fieldId("holding"), width - 161, 84);
    }

    const row = scene().drawCellRow(svg, {
      items: state.array,
      x: undefined,
      xMin: 70,
      canvasWidth: width,
      y: 235,
      cellWidth,
      cellHeight: 72,
      gap: 12,
      radius: 10,
      title: "",
      rowId: model().fieldId("array"),
      positionPrefix: "basic-array:position",
      positionId: (_, index) => model().positionId(index),
      objectId: (itemValue, index) => itemValue?.id || `basic-array:empty:${index}`,
      label: itemValue => itemValue?.key ?? "□",
      indexLabel: (_, index) => `[${index}]`,
      subLabel: itemValue => itemValue ? `原序 ${itemValue.originalIndex}` : "空位",
      classFor: (_, index) => cellClass(state, index),
      registry,
      refs,
      stage: controller.actionStage
    });

    appendRange(svg, registry, state, { range: state.activeRange, y: 145, cellWidth, label: "当前候选 / 未确定区", objectId: model().fieldId("active-range"), kind: "is-active-range", refs, stage: controller.actionStage });
    appendRange(svg, registry, state, { range: state.settledRange, y: 410, cellWidth, label: state.mode === "bubble" ? "已确定后缀" : "已确定 / 有序前缀", objectId: model().fieldId(state.mode === "bubble" ? "settled-suffix" : "settled-prefix"), kind: "is-settled-range", refs, stage: controller.actionStage });

    const pointerOptions = {
      low: { label: i => `low=${i}`, side: "above", lane: 0 },
      high: { label: i => `high=${i}`, side: "above", lane: 1 },
      mid: { label: i => `mid=${i}`, side: "below", lane: 0 },
      i: { label: i => `i=${i}`, side: "above", lane: 0 },
      j: { label: i => `j=${i}`, side: "below", lane: 0 },
      next: { label: i => `j+1=${i}`, side: "below", lane: 1 },
      min: { label: i => `min=${i}`, side: "above", lane: 1 },
      insertAt: { label: i => `插入位=${i}`, side: "below", lane: 1 }
    };
    Object.entries(pointerOptions).forEach(([name, pointer]) => drawPointer(svg, registry, state, name, pointer, refs, controller.actionStage));

    const comparisonLabel = state.comparison ? `${state.comparison.left} ${state.comparison.relation} ${state.comparison.right}` : "尚未比较";
    scene().drawBadge(svg, { x: row.x, y: 470, width: 210, height: 50, label: `比较：${comparisonLabel}`, objectId: model().fieldId("comparison"), positionId: model().fieldId("comparison"), registry, active: refs.has(model().fieldId("comparison")), stage: controller.actionStage });
    scene().drawBadge(svg, { x: width - 380, y: 470, width: 310, height: 50, label: `比较 ${state.comparisons} · 交换 ${state.swaps} · 搬移 ${state.moves}`, objectId: model().fieldId("metrics"), positionId: model().fieldId("metrics"), registry, active: refs.has(model().fieldId("metrics")), stage: controller.actionStage });
    scene().appendText(svg, width / 2, 560, state.message || "完整结构在每一步保持可见。", "basic-array-message");
    registry.set(model().fieldId("result"), width / 2, 545);
    return options.animate && controller.actionStage === "result"
      ? scene().animateMotions(svg, item.motions, registry, options.runId, () => controller.renderRun)
      : Promise.resolve();
  }

  function createController(config) {
    const controller = {
      ...config,
      scenario: null,
      stepIndex: 0,
      actionStage: "look",
      playing: false,
      timer: null,
      renderRun: 0,
      renderPromise: Promise.resolve(),
      mounted: false,
      currentStep() { return this.scenario?.steps[this.stepIndex]; },
      currentAction() { return this.currentStep()?.action?.[this.actionStage] || { text: "", refs: {} }; },
      stateForStage(item) { return this.actionStage === "result" || !item.beforeState ? item.state : item.beforeState; }
    };

    controller.stop = function stop() {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.playing = false;
      this.renderRun += 1;
    };

    controller.renderCode = function renderCode() {
      const list = byId(`${this.prefix}Pseudocode`);
      const active = this.currentStep()?.codeLine || 1;
      const lines = CODE[this.codeKey(this.scenario)] || [];
      list.innerHTML = lines.map((line, index) => `<li class="${index + 1 === active ? "is-active" : ""}">${line}</li>`).join("");
    };

    controller.render = function render(options = {}) {
      const item = this.currentStep();
      if (!item) return;
      const runId = ++this.renderRun;
      byId(`${this.prefix}StepBadge`).textContent = `${this.stepIndex + 1} / ${this.scenario.steps.length}`;
      byId(`${this.prefix}StepPhase`).textContent = item.title;
      byId(`${this.prefix}StepFormula`).textContent = item.formula;
      byId(`${this.prefix}Explanation`).textContent = this.currentAction().text;
      byId(`${this.prefix}ActionLookText`).textContent = item.action.look.text;
      byId(`${this.prefix}ActionDecisionText`).textContent = item.action.decision.text;
      byId(`${this.prefix}ActionResultText`).textContent = item.action.result.text;
      byId(`${this.prefix}ActionSummary`).textContent = `当前原子动作：${item.atom}`;
      ACTION_STAGES.forEach(stage => {
        const suffix = stage[0].toUpperCase() + stage.slice(1);
        const button = byId(`${this.prefix}Action${suffix}`);
        button.classList.toggle("is-active", stage === this.actionStage);
        button.setAttribute("aria-pressed", String(stage === this.actionStage));
      });
      byId(`${this.prefix}Previous`).disabled = this.stepIndex === 0 && this.actionStage === "look";
      byId(`${this.prefix}Next`).disabled = this.stepIndex === this.scenario.steps.length - 1 && this.actionStage === "result";
      byId(`${this.prefix}Play`).textContent = this.playing ? "暂停播放" : "自动播放";
      this.renderCode();
      this.renderPromise = renderScene(this, { animate: options.animate, runId });
      return this.renderPromise;
    };

    controller.advance = function advance(animate = true) {
      const stageIndex = ACTION_STAGES.indexOf(this.actionStage);
      if (stageIndex < ACTION_STAGES.length - 1) {
        this.actionStage = ACTION_STAGES[stageIndex + 1];
        this.render({ animate });
        return true;
      }
      if (this.stepIndex < this.scenario.steps.length - 1) {
        this.stepIndex += 1;
        this.actionStage = "look";
        this.render();
        return true;
      }
      return false;
    };

    controller.retreat = function retreat() {
      this.stop();
      const stageIndex = ACTION_STAGES.indexOf(this.actionStage);
      if (stageIndex > 0) this.actionStage = ACTION_STAGES[stageIndex - 1];
      else if (this.stepIndex > 0) { this.stepIndex -= 1; this.actionStage = "result"; }
      this.render();
    };

    controller.tick = async function tick(runId) {
      if (!this.playing || runId !== this.renderRun) return;
      await this.renderPromise;
      if (!this.playing || runId !== this.renderRun) return;
      if (!this.advance(true)) { this.stop(); this.render(); return; }
      this.timer = setTimeout(() => this.tick(this.renderRun), this.actionStage === "result" ? 720 : 560);
    };

    controller.togglePlay = function togglePlay() {
      if (this.playing) { this.stop(); this.render(); return; }
      this.playing = true;
      this.render();
      this.timer = setTimeout(() => this.tick(this.renderRun), 220);
    };

    controller.setStage = function setStage(stage) {
      this.stop();
      this.actionStage = stage;
      this.render({ animate: stage === "result" });
    };

    controller.rebuild = function rebuild() {
      this.stop();
      const error = byId(`${this.prefix}InputError`);
      try {
        this.scenario = this.build();
        this.stepIndex = 0;
        this.actionStage = "look";
        error.hidden = true;
        error.textContent = "";
        this.render();
      } catch (buildError) {
        error.textContent = buildError.message;
        error.hidden = false;
      }
    };

    controller.mount = function mount() {
      if (this.mounted || typeof document === "undefined" || !byId(this.panelId)) return;
      this.mounted = true;
      const select = byId(`${this.prefix}Preset`);
      model().PRESETS[this.presets].forEach(preset => select.add(new Option(preset.label, preset.id)));
      select.addEventListener("change", () => {
        const preset = model().PRESETS[this.presets].find(item => item.id === select.value);
        if (preset) { this.applyPreset(preset); this.rebuild(); }
      });
      byId(`${this.prefix}Build`).addEventListener("click", () => this.rebuild());
      byId(`${this.prefix}Previous`).addEventListener("click", () => this.retreat());
      byId(`${this.prefix}Next`).addEventListener("click", () => { this.stop(); this.advance(true); });
      byId(`${this.prefix}Play`).addEventListener("click", () => this.togglePlay());
      byId(`${this.prefix}Reset`).addEventListener("click", () => { this.stop(); this.stepIndex = 0; this.actionStage = "look"; this.render(); });
      ACTION_STAGES.forEach(stage => {
        const suffix = stage[0].toUpperCase() + stage.slice(1);
        const button = byId(`${this.prefix}Action${suffix}`);
        button.addEventListener("click", () => this.setStage(stage));
        button.addEventListener("focus", () => { if (this.actionStage !== stage) this.setStage(stage); });
        button.addEventListener("pointerenter", () => { if (!this.playing && this.actionStage !== stage) this.setStage(stage); });
      });
      const preset = model().PRESETS[this.presets][0];
      select.value = preset.id;
      this.applyPreset(preset);
      this.rebuild();
    };

    return controller;
  }

  const controllers = CONFIGS.map(createController);
  function mount() { controllers.forEach(controller => controller.mount()); }
  function pause() { controllers.forEach(controller => controller.stop()); }

  return {
    mount,
    pause,
    ACTION_STAGES,
    visualFamily: "array-cursor-range",
    visualEngine: "ArrayCursorScene",
    get controllers() { return controllers; }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/basic-array-labs.js");
