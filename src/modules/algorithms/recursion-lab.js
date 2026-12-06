(function attachRecursionLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.RecursionLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRecursionLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const CODE = {
    factorial: [
      "fact(n)：创建本次调用的栈帧",
      "if n ≤ 1：检查递归出口",
      "return 1",
      "child = fact(n − 1)",
      "return n × child",
      "主调程序接收最终结果"
    ],
    fibonacci: [
      "fib(n)：创建本次调用的栈帧",
      "if n ≤ 1：检查递归出口",
      "return n",
      "left = fib(n − 1)",
      "把 left 保存到父栈帧",
      "right = fib(n − 2)",
      "return left + right",
      "沿返回地址恢复调用者",
      "主调程序接收最终结果"
    ]
  };
  let mounted = false;
  let scenario = null;
  let stepIndex = 0;
  let actionStage = "look";
  let playing = false;
  let timer = null;
  let renderRun = 0;
  let renderPromise = Promise.resolve();

  function model() { return root?.RecursionModel || (typeof require === "function" ? require("./recursion-model.js") : null); }
  function scene() { return root?.StackScene || (typeof require === "function" ? require("./stack-scene.js") : null); }
  function byId(id) { return typeof document === "undefined" ? null : document.getElementById(id); }
  function step() { return scenario?.steps?.[stepIndex] || null; }
  function action() { return step()?.action?.[actionStage] || { text: "", refs: {} }; }
  function refsSet() { return new Set(Object.values(action().refs || {}).flat()); }
  function stateForStage(item) { return actionStage === "result" ? item.state : item.beforeState; }

  function treeLayout(nodes, mode) {
    const byParent = new Map();
    nodes.forEach(node => {
      const key = node.parentId || "root";
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key).push(node);
    });
    byParent.forEach(children => children.sort((a, b) => a.order - b.order));
    const rootNode = nodes.find(node => !node.parentId);
    const positions = new Map();
    const baseX = mode === "factorial" ? 420 : 320;
    let leaf = 0;
    function place(node) {
      const children = byParent.get(node.id) || [];
      let unit;
      if (!children.length) { unit = leaf; leaf += 1; }
      else {
        const values = children.map(place);
        unit = values.reduce((sum, value) => sum + value, 0) / values.length;
      }
      positions.set(node.id, { x: baseX + unit * 92, y: 190 + node.depth * 96 });
      return unit;
    }
    if (rootNode) place(rootNode);
    return { positions, width: Math.max(610, leaf * 92), baseX };
  }

  function layoutMetrics(mode, nodes) {
    const tree = treeLayout(nodes, mode);
    const treeRight = Math.max(...[...tree.positions.values()].map(point => point.x), tree.baseX) + 32;
    const compact = mode === "factorial";
    const stackX = compact ? 620 : Math.max(1120, treeRight + 76);
    return {
      tree,
      stackX,
      worldWidth: compact ? 930 : stackX + 330,
      contentRight: stackX + 270,
      displayMode: compact ? "fit" : "scroll"
    };
  }

  function drawSource(svg, StackScene, mode, activeLine, refs) {
    const lines = CODE[mode];
    StackScene.appendText(svg, 34, 160, "同一函数源码（当前行同步高亮）", "stack-scene-zone-title", "start");
    lines.forEach((line, index) => {
      const y = 183 + index * 43;
      const active = index + 1 === activeLine;
      const group = StackScene.svgElement("g", { class: `rec-source-line${active ? " is-active" : ""}`, "data-stack-object": `source-line:${index + 1}` });
      group.append(StackScene.svgElement("rect", { x: 34, y, width: 244, height: 34, rx: 7 }));
      StackScene.appendText(group, 47, y + 23, `${index + 1}. ${line}`, "rec-source-text", "start");
      svg.append(group);
    });
  }

  function drawCallTree(svg, StackScene, state, registry, refs, stageValue, fullLayout) {
    const visibleIds = new Set(state.callNodes.map(node => node.id));
    const currentNodes = scenario.nodes.filter(node => visibleIds.has(node.id));
    StackScene.appendText(svg, fullLayout.baseX - 20, 160, "调用树（保留已完成调用）", "stack-scene-zone-title", "start");
    currentNodes.forEach(node => {
      if (!node.parentId || !visibleIds.has(node.parentId)) return;
      const from = fullLayout.positions.get(node.parentId);
      const to = fullLayout.positions.get(node.id);
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const ux = (to.x - from.x) / length;
      const uy = (to.y - from.y) / length;
      svg.append(StackScene.svgElement("line", {
        x1: from.x + ux * 31, y1: from.y + uy * 31, x2: to.x - ux * 31, y2: to.y - uy * 31,
        class: `rec-tree-edge${node.branch === "right" ? " is-right" : ""}`
      }));
    });
    currentNodes.forEach(finalNode => {
      const node = state.callNodes.find(item => item.id === finalNode.id);
      const point = fullLayout.positions.get(node.id);
      const active = refs.has(node.id) || state.activeNodeId === node.id;
      const group = StackScene.svgElement("g", {
        class: `rec-call-node is-${node.status}${active ? ` is-active is-${stageValue}` : ""}`,
        "data-stack-object": node.id, "data-stack-position": model().nodePosition(node.id)
      });
      group.append(StackScene.svgElement("circle", { cx: point.x, cy: point.y, r: 30 }));
      StackScene.appendText(group, point.x, point.y + 5, node.label, "rec-call-node-label");
      StackScene.appendText(group, point.x, point.y + 48, node.status === "complete" ? `完成=${node.result}` : node.status === "active" ? "活动" : "等待", "rec-call-node-status");
      svg.append(group);
      registry.set(model().nodePosition(node.id), point.x, point.y);
    });
    return fullLayout.width;
  }

  function drawFrameStack(svg, StackScene, state, registry, refs, stageValue, x) {
    const maxSlots = scenario.mode === "fibonacci" ? scenario.input + 1 : Math.max(3, scenario.input);
    const slotHeight = 88;
    const bodyHeight = maxSlots * slotHeight;
    const y = 180;
    const baseY = y + bodyHeight;
    StackScene.appendText(svg, x, 160, "调用栈（当前活动链）", "stack-scene-zone-title", "start");
    const shell = StackScene.svgElement("path", { d: `M${x} ${y} V${baseY} H${x + 270} V${y}`, class: "rec-frame-shell" });
    svg.append(shell);
    for (let index = 0; index < maxSlots; index += 1) {
      const slotY = baseY - (index + 1) * slotHeight;
      svg.append(StackScene.svgElement("rect", { x: x + 4, y: slotY + 4, width: 262, height: slotHeight - 8, rx: 9, class: "rec-frame-slot" }));
      registry.set(model().frameSlot(index), x + 135, slotY + slotHeight / 2);
    }
    state.frames.forEach((frame, index) => {
      const slotY = baseY - (index + 1) * slotHeight;
      const active = refs.has(frame.id) || frame.id === state.activeFrameId;
      const group = StackScene.svgElement("g", {
        class: `rec-frame${active ? ` is-active is-${stageValue}` : ""}`,
        "data-stack-object": frame.id, "data-stack-position": model().frameSlot(index)
      });
      group.append(StackScene.svgElement("rect", { x: x + 5, y: slotY + 5, width: 260, height: slotHeight - 10, rx: 9 }));
      StackScene.appendText(group, x + 18, slotY + 28, frame.label, "rec-frame-label", "start");
      StackScene.appendText(group, x + 150, slotY + 28, `n=${frame.n}`, "rec-frame-field", "start");
      StackScene.appendText(group, x + 18, slotY + 53, frame.stage, "rec-frame-stage", "start");
      StackScene.appendText(group, x + 18, slotY + 72, `返回：${frame.returnAddress}`, "rec-frame-return", "start");
      if (index === state.frames.length - 1) StackScene.appendText(group, x + 246, slotY + 27, "栈顶", "rec-stack-top-label", "end");
      svg.append(group);
      const locals = Object.entries(frame.locals || {});
      locals.forEach(([name, local], localIndex) => {
        const lx = x + 178 + localIndex * 42;
        const ly = slotY + 49;
        const localGroup = StackScene.svgElement("g", {
          class: `rec-local${refs.has(local.id) ? ` is-active is-${stageValue}` : ""}`,
          "data-stack-object": local.id, "data-stack-position": model().localSlot(frame.id, name)
        });
        localGroup.append(StackScene.svgElement("rect", { x: lx, y: ly - 15, width: 38, height: 25, rx: 5 }));
        StackScene.appendText(localGroup, lx + 19, ly + 3, `${name[0]}=${local.value}`, "rec-local-label");
        svg.append(localGroup);
        registry.set(model().localSlot(frame.id, name), lx + 19, ly - 2);
      });
    });
  }

  function drawDiagram(item, animate, runId) {
    const StackScene = scene();
    const svg = byId("recDiagram");
    const state = stateForStage(item);
    const refs = refsSet();
    const layout = layoutMetrics(scenario.mode, scenario.nodes);
    const worldWidth = layout.worldWidth;
    const worldHeight = Math.max(790, 240 + (scenario.mode === "fibonacci" ? scenario.input : Math.max(4, scenario.input)) * 96);
    const stackX = layout.stackX;
    const returnX = stackX - 40;
    const registry = StackScene.createPositionRegistry();
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${worldWidth} ${worldHeight}`);
    svg.setAttribute("width", worldWidth);
    svg.setAttribute("height", worldHeight);
    svg.dataset.layout = layout.displayMode;
    const title = StackScene.svgElement("title"); title.textContent = `递归调用与返回：${item.title}`;
    const desc = StackScene.svgElement("desc"); desc.textContent = action().text;
    svg.append(title, desc);

    const callLabel = item.atom === "call-push" ? item.state.frames.at(-1)?.label || state.callSite.label : state.callSite.label;
    StackScene.drawMotionTarget(svg, {
      objectId: state.callSite.id, positionId: "rec:callsite", x: 34, y: 68, width: 244, height: 58,
      label: `当前调用点：${callLabel}`, registry, active: refs.has("call-site"), stage: actionStage
    });
    registry.set("rec:return", returnX + 130, 98);
    if (state.returnChannel) {
      StackScene.drawMotionTarget(svg, {
        objectId: state.returnChannel.id, positionId: "rec:return", x: returnX, y: 68, width: 260, height: 58,
        label: `返回通道：${state.returnChannel.value}`, registry, active: refs.has(state.returnChannel.id) || refs.has("return-channel"), stage: actionStage
      });
    } else {
      const emptyReturn = StackScene.svgElement("g", { class: "rec-return-empty" });
      emptyReturn.append(StackScene.svgElement("rect", { x: returnX, y: 68, width: 260, height: 58, rx: 10 }));
      StackScene.appendText(emptyReturn, returnX + 130, 103, "返回通道（等待返回值）", "rec-return-empty-label");
      svg.append(emptyReturn);
    }

    drawSource(svg, StackScene, state.mode, item.codeLine, refs);
    drawCallTree(svg, StackScene, state, registry, refs, actionStage, layout.tree);
    drawFrameStack(svg, StackScene, state, registry, refs, actionStage, stackX);
    return animate && actionStage === "result"
      ? StackScene.animateMotions(svg, item.motions, registry, runId, () => renderRun)
      : Promise.resolve();
  }

  function renderCode(activeLine) {
    const list = byId("recPseudocode");
    list.replaceChildren(...CODE[scenario.mode].map((line, index) => {
      const item = document.createElement("li");
      item.textContent = line;
      item.classList.toggle("is-active", index + 1 === activeLine);
      return item;
    }));
  }
  function render(options = {}) {
    const item = step();
    if (!item) return Promise.resolve();
    const runId = ++renderRun;
    byId("recStepBadge").textContent = `${stepIndex + 1} / ${scenario.steps.length}`;
    byId("recStepPhase").textContent = item.title;
    byId("recStepFormula").textContent = item.formula;
    byId("recExplanation").textContent = action().text;
    byId("recActionLookText").textContent = item.action.look.text;
    byId("recActionDecisionText").textContent = item.action.decision.text;
    byId("recActionResultText").textContent = item.action.result.text;
    byId("recActionSummary").textContent = `当前原子动作：${item.atom}`;
    ACTION_STAGES.forEach(stage => {
      const button = byId(`recAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.classList.toggle("is-active", stage === actionStage);
      button.setAttribute("aria-pressed", String(stage === actionStage));
    });
    byId("recPrevious").disabled = stepIndex === 0 && actionStage === "look";
    byId("recNext").disabled = stepIndex === scenario.steps.length - 1 && actionStage === "result";
    byId("recPlay").textContent = playing ? "暂停播放" : "自动播放";
    renderCode(item.codeLine);
    renderPromise = Promise.resolve(drawDiagram(item, Boolean(options.animate), runId));
    return renderPromise;
  }
  function stop() { playing = false; if (timer) clearTimeout(timer); timer = null; }
  function setStage(stage, animate = false) { if (!ACTION_STAGES.includes(stage)) return; stop(); actionStage = stage; render({ animate }); }
  function advance(animate = true) {
    const index = ACTION_STAGES.indexOf(actionStage);
    if (index < 2) { actionStage = ACTION_STAGES[index + 1]; render({ animate }); return true; }
    if (stepIndex < scenario.steps.length - 1) { stepIndex += 1; actionStage = "look"; render(); return true; }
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
    timer = setTimeout(() => tick(renderRun), actionStage === "result" ? 680 : 520);
  }
  function togglePlay() {
    if (playing) { stop(); render(); return; }
    playing = true; render(); timer = setTimeout(() => tick(renderRun), 220);
  }
  function applyPreset() {
    const preset = model().PRESETS.find(item => item.id === byId("recPreset").value) || model().PRESETS[0];
    byId("recMode").value = preset.mode;
    byId("recN").value = preset.n;
  }
  function rebuild() {
    stop();
    const error = byId("recInputError");
    try {
      scenario = model().buildSteps(byId("recMode").value, Number(byId("recN").value));
      stepIndex = 0; actionStage = "look"; error.hidden = true; error.textContent = ""; render();
    } catch (reason) { error.textContent = reason?.message || "无法生成递归过程。"; error.hidden = false; }
  }
  function mount() {
    if (mounted || typeof document === "undefined" || !byId("recursionAlgorithmPanel")) return;
    mounted = true;
    const select = byId("recPreset");
    select.replaceChildren(...model().PRESETS.map(preset => {
      const option = document.createElement("option"); option.value = preset.id; option.textContent = preset.label; return option;
    }));
    select.addEventListener("change", () => { applyPreset(); rebuild(); });
    byId("recBuild").addEventListener("click", rebuild);
    byId("recPrevious").addEventListener("click", retreat);
    byId("recNext").addEventListener("click", () => { stop(); advance(true); });
    byId("recPlay").addEventListener("click", togglePlay);
    byId("recReset").addEventListener("click", () => { stop(); stepIndex = 0; actionStage = "look"; render(); });
    ACTION_STAGES.forEach(stage => byId(`recAction${stage[0].toUpperCase()}${stage.slice(1)}`).addEventListener("click", () => setStage(stage, stage === "result")));
    select.value = "factorial"; applyPreset(); rebuild();
  }
  function pause() { stop(); renderRun += 1; if (mounted && scenario) render(); }

  return { mount, pause, rebuild, layoutMetrics, ACTION_STAGES, visualFamily: scene()?.family, visualEngine: "StackScene", get scenario() { return scenario; } };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/recursion-lab.js");
