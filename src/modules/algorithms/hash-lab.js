(function attachHashLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HashLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createHashLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const PSEUDOCODE = [
    "计算基本散列地址 h(key)",
    "检查当前槽或链结点",
    "记录首个删除槽 / 继续冲突处理",
    "命中、插入或标记删除",
    "到空槽或链尾时判失败",
    "保存表状态并推进下一操作",
    "探测序列耗尽或全部操作结束"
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

  function model() { return root?.HashModel || (typeof require === "function" ? require("./hash-model.js") : null); }
  function scene() { return root?.ArrayCursorScene || (typeof require === "function" ? require("./array-cursor-scene.js") : null); }
  function byId(id) { return typeof document === "undefined" ? null : document.getElementById(id); }
  function step() { return timeline[stepIndex] || null; }
  function currentAction() { return step()?.action?.[actionStage] || { text: "", refs: {} }; }
  function refsSet() { return new Set(Object.values(currentAction().refs || {}).flat()); }
  function stateForStage(item) { return actionStage === "result" || !item.beforeState ? item.state : item.beforeState; }

  function renderCode(activeLine) {
    const list = byId("hashPseudocode");
    list.replaceChildren(...PSEUDOCODE.map((line, index) => { const item = document.createElement("li"); item.textContent = line; item.classList.toggle("is-active", index + 1 === activeLine); return item; }));
  }

  function drawOperations(Scene, svg, registry, state, worldWidth) {
    Scene.drawCellRow(svg, {
      title: "完整操作序列（+插入　?查找　−删除）", items: state.operations,
      x: 60, y: 62, cellWidth: 62, cellHeight: 46, gap: 7, canvasWidth: worldWidth,
      rowId: "hash:row:operations", positionPrefix: "hash:operation", registry, refs: refsSet(), stage: actionStage,
      positionId: operation => operation.id, objectId: operation => operation.id,
      label: operation => `${operation.symbol}${operation.key}`, indexLabel: operation => operation.index < state.opCursor ? "完成" : operation.index === state.opCursor ? "当前" : "待读",
      classFor: operation => operation.index < state.opCursor ? "is-consumed" : operation.index === state.opCursor ? "is-current" : "is-context"
    });
    const current = state.currentOperation || state.operations[state.opCursor];
    const currentPosition = current?.id || state.operations.at(-1)?.id;
    const position = registry.get(currentPosition);
    registry.set("hash:operation-active", position?.x || 90, position?.y || 85);
  }

  function drawOpenTable(Scene, svg, registry, state, worldWidth) {
    const cellWidth = 72;
    const tableItems = state.table.map(slot => ({ ...slot, objectId: slot.itemId || `hash:slot-object:${slot.index}` }));
    Scene.drawCellRow(svg, {
      title: "开放定址散列表（空槽 ∅　删除槽 ×）", items: tableItems,
      canvasWidth: worldWidth, xMin: 60, y: 205, cellWidth, cellHeight: 70, gap: 8,
      rowId: "hash:row:table", positionPrefix: "hash:slot", registry, refs: refsSet(), stage: actionStage,
      positionId: slot => slot.id, objectId: slot => slot.objectId,
      label: slot => slot.status === "empty" ? "∅" : slot.status === "deleted" ? "×" : slot.key,
      indexLabel: slot => String(slot.index), subLabel: slot => slot.status === "empty" ? "空" : slot.status === "deleted" ? "删除标记" : "占用",
      classFor: slot => `is-${slot.status}${slot.index === state.firstDeleted ? " is-first-deleted" : ""}`
    });
    if (state.activeIndex !== null) Scene.drawPointer(svg, { registry, objectId: "hash:probe-pointer", targetId: model().slotId(state.activeIndex), label: `探测 ${state.activeIndex}`, side: "above", cellHeight: 70, active: true, stage: actionStage });
    const probes = state.probePath.map((index, order) => ({ id: model().probeId(order), index, order: order + 1 }));
    if (probes.length) Scene.drawCellRow(svg, {
      title: "本次探测序列", items: probes, x: 60, y: 390, cellWidth: 62, cellHeight: 46, gap: 7,
      rowId: "hash:row:probes", positionPrefix: "hash:probe", registry, refs: refsSet(), stage: actionStage,
      positionId: probe => probe.id, objectId: probe => probe.id, label: probe => probe.index, indexLabel: probe => `第${probe.order}次`
    });
  }

  function drawChains(Scene, svg, registry, state, worldWidth) {
    const bucketWidth = 92;
    const gap = 46;
    const totalWidth = state.size * bucketWidth + Math.max(0, state.size - 1) * gap;
    const startX = Math.max(60, (worldWidth - totalWidth) / 2);
    Scene.appendText(svg, startX, 188, "桶数组与链结点（同义词只在所属桶内比较）", "array-scene-zone-title", "start");
    const edges = Scene.svgElement("g", { class: "hash-chain-edges" });
    state.buckets.forEach((bucket, bucketIndex) => {
      const cx = startX + bucketIndex * (bucketWidth + gap) + bucketWidth / 2;
      bucket.items.forEach((item, itemIndex) => {
        const y1 = itemIndex === 0 ? 275 : 335 + (itemIndex - 1) * 70;
        const y2 = 335 + itemIndex * 70;
        edges.append(Scene.svgElement("path", { d: `M${cx} ${y1} V${y2 - 27}`, "data-hash-edge": `${bucket.id}:${itemIndex}` }));
      });
    });
    svg.append(edges);
    state.buckets.forEach((bucket, bucketIndex) => {
      const x = startX + bucketIndex * (bucketWidth + gap);
      const group = Scene.svgElement("g", { class: `hash-bucket${refsSet().has(bucket.id) ? ` is-active is-${actionStage}` : ""}`, "data-array-object": bucket.id, "data-array-position": bucket.id });
      group.append(Scene.svgElement("rect", { x, y: 215, width: bucketWidth, height: 60, rx: 10 }));
      Scene.appendText(group, x + bucketWidth / 2, 245, `桶 ${bucket.index}`, "hash-bucket-title");
      Scene.appendText(group, x + bucketWidth / 2, 264, `h=${bucket.index}`, "hash-bucket-sub");
      svg.append(group);
      registry.set(bucket.id, x + bucketWidth / 2, 245);
      bucket.items.forEach((item, itemIndex) => {
        const y = 308 + itemIndex * 70;
        const positionId = `hash:chain:${bucket.index}:${itemIndex}`;
        const node = Scene.svgElement("g", { class: `hash-chain-node${refsSet().has(item.id) ? ` is-active is-${actionStage}` : ""}`, "data-array-object": item.id, "data-array-position": positionId });
        node.append(Scene.svgElement("rect", { x: x + 10, y, width: bucketWidth - 20, height: 52, rx: 24 }));
        Scene.appendText(node, x + bucketWidth / 2, y + 33, item.key, "hash-chain-key");
        svg.append(node);
        registry.set(positionId, x + bucketWidth / 2, y + 26);
      });
    });
    if (state.activeIndex !== null) Scene.drawPointer(svg, { registry, objectId: "hash:bucket-pointer", targetId: model().bucketId(state.activeIndex), label: `桶 ${state.activeIndex}`, side: "above", cellHeight: 60, active: true, stage: actionStage });
    registry.set("hash:discard", worldWidth - 115, 545);
  }

  function drawDiagram(item, animate, runId) {
    const Scene = scene();
    const state = stateForStage(item);
    const worldWidth = Math.max(1240, 130 + Math.max(state.operations.length * 69, state.size * (state.mode === "chain" ? 138 : 80)));
    const maxChain = Math.max(0, ...state.buckets.map(bucket => bucket.items.length));
    const worldHeight = state.mode === "chain" ? Math.max(650, 390 + maxChain * 70) : 610;
    const svg = byId("hashDiagram");
    const registry = Scene.createPositionRegistry();
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${worldWidth} ${worldHeight}`);
    svg.setAttribute("width", worldWidth);
    svg.setAttribute("height", worldHeight);
    const title = Scene.svgElement("title"); title.textContent = `散列表：${item.title}`;
    const desc = Scene.svgElement("desc"); desc.textContent = currentAction().text;
    svg.append(title, desc);
    drawOperations(Scene, svg, registry, state, worldWidth);
    if (state.mode === "chain") drawChains(Scene, svg, registry, state, worldWidth);
    else drawOpenTable(Scene, svg, registry, state, worldWidth);
    if (state.mode === "chain" && actionStage === "result") {
      item.motions.filter(motion => motion.to === "hash:discard").forEach((motion, index) => {
        const match = motion.from.match(/^hash:chain:(\d+):(\d+)$/);
        if (match && !registry.has(motion.from)) {
          const bucketWidth = 92;
          const gap = 46;
          const totalWidth = state.size * bucketWidth + Math.max(0, state.size - 1) * gap;
          const startX = Math.max(60, (worldWidth - totalWidth) / 2);
          registry.set(motion.from, startX + Number(match[1]) * (bucketWidth + gap) + bucketWidth / 2, 334 + Number(match[2]) * 70);
        }
        Scene.drawBadge(svg, { x: worldWidth - 190, y: 470 + index * 58, width: 120, height: 44, label: "移除结点", objectId: motion.objectId, positionId: "hash:discard", registry, active: true, stage: actionStage });
      });
    }
    Scene.drawBadge(svg, { x: worldWidth - 345, y: worldHeight - 80, width: 285, height: 50, label: state.message, objectId: "hash:status", positionId: "hash:status", registry, active: refsSet().has("operation-result") || refsSet().has("complete"), stage: actionStage });
    return animate && actionStage === "result" ? Scene.animateMotions(svg, item.motions, registry, runId, () => renderRun) : Promise.resolve();
  }

  function render(options = {}) {
    const item = step();
    if (!item) return Promise.resolve();
    const runId = ++renderRun;
    byId("hashStepBadge").textContent = `${stepIndex + 1} / ${timeline.length}`;
    byId("hashStepPhase").textContent = item.title;
    byId("hashStepFormula").textContent = item.formula;
    byId("hashExplanation").textContent = currentAction().text;
    byId("hashActionLookText").textContent = item.action.look.text;
    byId("hashActionDecisionText").textContent = item.action.decision.text;
    byId("hashActionResultText").textContent = item.action.result.text;
    byId("hashActionSummary").textContent = `当前原子动作：${item.atom}`;
    ACTION_STAGES.forEach(stage => { const button = byId(`hashAction${stage[0].toUpperCase()}${stage.slice(1)}`); button.classList.toggle("is-active", stage === actionStage); button.setAttribute("aria-pressed", String(stage === actionStage)); });
    byId("hashPrevious").disabled = stepIndex === 0 && actionStage === "look";
    byId("hashNext").disabled = stepIndex === timeline.length - 1 && actionStage === "result";
    byId("hashPlay").textContent = playing ? "暂停播放" : "自动播放";
    renderCode(item.codeLine);
    renderPromise = Promise.resolve(drawDiagram(item, Boolean(options.animate), runId));
    return renderPromise;
  }

  function stop() { playing = false; if (timer) clearTimeout(timer); timer = null; }
  function advance(animate = true) { const index = ACTION_STAGES.indexOf(actionStage); if (index < 2) { actionStage = ACTION_STAGES[index + 1]; render({ animate }); return true; } if (stepIndex < timeline.length - 1) { stepIndex += 1; actionStage = "look"; render(); return true; } return false; }
  function retreat() { stop(); const index = ACTION_STAGES.indexOf(actionStage); if (index > 0) actionStage = ACTION_STAGES[index - 1]; else if (stepIndex > 0) { stepIndex -= 1; actionStage = "result"; } render(); }
  async function tick(runId) { if (!playing || runId !== renderRun) return; await renderPromise; if (!playing || runId !== renderRun) return; if (!advance(true)) { stop(); render(); return; } timer = setTimeout(() => tick(renderRun), actionStage === "result" ? 720 : 560); }
  function togglePlay() { if (playing) { stop(); render(); return; } playing = true; render(); timer = setTimeout(() => tick(renderRun), 240); }
  function setStage(stage) { stop(); actionStage = stage; render({ animate: stage === "result" }); }
  function applyPreset() {
    const preset = model().PRESETS.find(item => item.id === byId("hashPreset").value) || model().PRESETS[0];
    byId("hashMode").value = preset.mode; byId("hashSize").value = preset.size; byId("hashOperations").value = preset.operations;
  }
  function rebuild() {
    stop();
    const error = byId("hashInputError");
    try {
      scenario = model().buildScenario(byId("hashOperations").value, byId("hashMode").value, Number(byId("hashSize").value));
      timeline = scenario.steps; stepIndex = 0; actionStage = "look"; error.hidden = true; error.textContent = ""; render();
    } catch (reason) { error.textContent = reason?.message || "无法生成散列表过程。"; error.hidden = false; }
  }
  function mount() {
    if (mounted || typeof document === "undefined" || !byId("hashAlgorithmPanel")) return;
    mounted = true;
    const select = byId("hashPreset");
    select.replaceChildren(...model().PRESETS.map(preset => { const option = document.createElement("option"); option.value = preset.id; option.textContent = preset.label; return option; }));
    select.addEventListener("change", applyPreset);
    byId("hashBuild").addEventListener("click", rebuild);
    byId("hashPrevious").addEventListener("click", retreat);
    byId("hashNext").addEventListener("click", () => { stop(); advance(true); });
    byId("hashPlay").addEventListener("click", togglePlay);
    byId("hashReset").addEventListener("click", () => { stop(); stepIndex = 0; actionStage = "look"; render(); });
    ACTION_STAGES.forEach(stage => byId(`hashAction${stage[0].toUpperCase()}${stage.slice(1)}`).addEventListener("click", () => setStage(stage)));
    select.value = "tombstone"; applyPreset(); rebuild();
  }
  function pause() { stop(); renderRun += 1; }

  return { mount, pause, rebuild, ACTION_STAGES, visualFamily: scene()?.family, visualEngine: "ArrayCursorScene", get scenario() { return scenario; } };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/hash-lab.js");
