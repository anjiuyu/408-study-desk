(function attachHeapAdjustmentLab(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HeapAdjustmentLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createHeapAdjustmentLab() {
  "use strict";

  const DEFAULT_VALUES = [4, 10, 8, 5, 1, 3, 2];
  const MAX_ITEMS = 15;
  const ACTION_STAGES = ["look", "decision", "result"];
  let mounted = false;
  let steps = [];
  let stepIndex = 0;
  let timer = null;
  let autoPlaying = false;
  let renderRun = 0;
  let actionStage = "look";

  function parseValues(text) {
    const parts = String(text || "").split(/[，,\s]+/u).filter(Boolean);
    if (!parts.length) throw new Error("请至少输入一个整数。");
    if (parts.length > MAX_ITEMS) throw new Error(`示例最多显示 ${MAX_ITEMS} 个元素。`);
    const values = parts.map(item => Number(item));
    if (values.some(value => !Number.isInteger(value))) throw new Error("数组中只能填写整数。");
    return values;
  }

  function snapshot(array, options) {
    return {
      array: array.slice(),
      beforeArray: options.beforeArray ? options.beforeArray.slice() : null,
      active: options.active || [],
      compared: options.compared || [],
      swapped: options.swapped || [],
      settled: options.settled || [],
      links: options.links || [],
      movements: options.movements || [],
      nodeLabels: options.nodeLabels || {},
      codeLine: options.codeLine || 1,
      phase: options.phase || "观察",
      formula: options.formula || "",
      message: options.message || "",
      action: {
        look: options.look || "观察当前高亮位置。",
        decision: options.decision || "判断当前节点是否满足最大堆的父子次序。",
        result: options.result || "根据判断进入下一步。",
        lookIndices: options.lookIndices || options.active || [],
        decisionIndices: options.decisionIndices || options.compared || [],
        resultIndices: options.resultIndices || options.swapped || options.settled || [],
        lookEdges: options.lookEdges || [],
        decisionEdges: options.decisionEdges || [],
        resultEdges: options.resultEdges || []
      }
    };
  }

  function isMaxHeapSubtree(array, rootIndex) {
    if (rootIndex >= array.length) return true;
    const left = rootIndex * 2 + 1;
    const right = rootIndex * 2 + 2;
    if (left < array.length && array[rootIndex] < array[left]) return false;
    if (right < array.length && array[rootIndex] < array[right]) return false;
    return isMaxHeapSubtree(array, left) && isMaxHeapSubtree(array, right);
  }

  function buildSiftDownSteps(input, startIndex = 0) {
    const array = input.slice();
    if (!array.length) throw new Error("堆不能为空。");
    if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex >= array.length) {
      throw new Error("调整起点必须是数组中的有效下标。");
    }
    const leftRoot = startIndex * 2 + 1;
    const rightRoot = startIndex * 2 + 2;
    if (!isMaxHeapSubtree(array, leftRoot) || !isMaxHeapSubtree(array, rightRoot)) {
      throw new Error("向下调整要求起点的左右子树已经分别是最大堆；请先整理子树或更换调整起点。");
    }
    const result = [snapshot(array, {
      active: [startIndex],
      codeLine: 1,
      phase: "确定起点",
      formula: `i = ${startIndex}`,
      nodeLabels: { [startIndex]: "调整起点" },
      look: `找到数组下标 ${startIndex} 对应的树节点。`,
      decision: "确认它的左右子树已经分别满足最大堆。",
      result: "把该节点设为当前父节点 i，准备向下检查。",
      message: `从下标 ${startIndex} 开始向下调整。前提是它的左右子树已经分别满足最大堆。`
    })];
    let current = startIndex;
    while (true) {
      const left = current * 2 + 1;
      const right = current * 2 + 2;
      if (left >= array.length) {
        result.push(snapshot(array, {
          active: [current],
          settled: [current],
          codeLine: 5,
          phase: "调整完成",
          formula: `left(${current}) ≥ n`,
          nodeLabels: { [current]: "叶节点" },
          look: `观察当前下标 ${current}，它已经没有孩子。`,
          decision: "没有下一层父子关系需要检查。",
          result: "停止下移；从起点到这里的路径已经恢复最大堆次序。",
          message: `下标 ${current} 已经没有孩子，沿途局部次序恢复，向下调整结束。`
        }));
        break;
      }
      let larger = left;
      const children = right < array.length ? [left, right] : [left];
      if (right < array.length && array[right] > array[left]) larger = right;
      result.push(snapshot(array, {
        active: [current],
        compared: children,
        codeLine: 2,
        phase: "选择较大孩子",
        formula: children.length === 2
          ? `max(${array[left]}, ${array[right]}) = ${array[larger]}`
          : `child = ${array[left]}`,
        links: children.map(child => ({ from: current, to: child, kind: "probe" })),
        nodeLabels: { [current]: "父节点", [larger]: "较大孩子" },
        look: children.length === 2
          ? `沿两条动态探查线同时查看孩子 ${array[left]} 和 ${array[right]}。`
          : `沿探查线查看唯一的左孩子 ${array[left]}。`,
        decision: children.length === 2
          ? `${array[larger]} 更大，因此只有它可能破坏父子堆序。`
          : `${array[left]} 是唯一候选。`,
        result: `锁定下标 ${larger}，下一步只比较父节点与这个孩子。`,
        lookIndices: [current, ...children],
        decisionIndices: children,
        resultIndices: [larger],
        lookEdges: children.map(child => `${current}-${child}`),
        decisionEdges: [`${current}-${larger}`],
        resultEdges: [`${current}-${larger}`],
        message: children.length === 2
          ? `比较孩子 ${array[left]} 和 ${array[right]}，选择较大的 ${array[larger]} 与父节点比较。`
          : `当前只有左孩子 ${array[left]}，直接把它作为候选。`
      }));
      result.push(snapshot(array, {
        active: [current, larger],
        compared: [current, larger],
        codeLine: 3,
        phase: "检查堆序",
        formula: `${array[current]} ${array[current] >= array[larger] ? "≥" : "<"} ${array[larger]}`,
        links: [{ from: current, to: larger, kind: "choice" }],
        nodeLabels: { [current]: "父节点", [larger]: "较大孩子" },
        look: `只看动态实线两端：父节点 ${array[current]} 与较大孩子 ${array[larger]}。`,
        decision: `最大堆要求父节点 ≥ 较大孩子；当前判断为 ${array[current]} ${array[current] >= array[larger] ? "≥" : "<"} ${array[larger]}。`,
        result: array[current] >= array[larger] ? "关系成立，可以停止。" : "关系不成立，必须交换这两个值。",
        lookIndices: [current, larger],
        decisionIndices: [current, larger],
        resultIndices: [current, larger],
        lookEdges: [`${current}-${larger}`],
        decisionEdges: [`${current}-${larger}`],
        resultEdges: [`${current}-${larger}`],
        message: `比较父节点 ${array[current]} 与较大孩子 ${array[larger]}。最大堆要求父节点不小于孩子。`
      }));
      if (array[current] >= array[larger]) {
        result.push(snapshot(array, {
          active: [current],
          settled: [current],
          codeLine: 3,
          phase: "无需交换",
          formula: `${array[current]} ≥ ${array[larger]}，停止`,
          links: [{ from: current, to: larger, kind: "settled" }],
          nodeLabels: { [current]: "堆序成立" },
          look: `复核父节点 ${array[current]} 与较大孩子 ${array[larger]}。`,
          decision: `${array[current]} ≥ ${array[larger]}，当前父子关系正确。`,
          result: "左右子树原本有序，因此整棵以当前节点为根的子树已经是最大堆。",
          lookIndices: [current, larger],
          decisionIndices: [current, larger],
          resultIndices: [current],
          lookEdges: [`${current}-${larger}`],
          decisionEdges: [`${current}-${larger}`],
          resultEdges: [`${current}-${larger}`],
          message: `${array[current]} ≥ ${array[larger]}，当前节点已经满足最大堆；由于两棵子树原本有序，可以立即停止。`
        }));
        break;
      }
      const parentValue = array[current];
      const childValue = array[larger];
      const beforeArray = array.slice();
      [array[current], array[larger]] = [array[larger], array[current]];
      result.push(snapshot(array, {
        beforeArray,
        active: [larger],
        swapped: [current, larger],
        settled: [current],
        codeLine: 4,
        phase: "交换并下移",
        formula: `${parentValue} ↔ ${childValue}`,
        links: [{ from: current, to: larger, kind: "swap" }],
        movements: [
          { from: current, to: larger, value: parentValue },
          { from: larger, to: current, value: childValue }
        ],
        nodeLabels: { [current]: `${childValue} 上移`, [larger]: `${parentValue} 下移` },
        look: `跟随紫色运动值：${childValue} 向上，${parentValue} 向下。`,
        decision: `因为 ${parentValue} < ${childValue}，交换才能恢复这一层的最大堆次序。`,
        result: `${childValue} 已在上层就位；把下移后的 ${parentValue} 作为新的父节点继续检查。`,
        lookIndices: [current, larger],
        decisionIndices: [current, larger],
        resultIndices: [current, larger],
        lookEdges: [`${current}-${larger}`],
        decisionEdges: [`${current}-${larger}`],
        resultEdges: [`${current}-${larger}`],
        message: `交换 ${parentValue} 与 ${childValue}。较大值上移恢复父子次序，${parentValue} 下移后还要继续检查新的孩子。`
      }));
      current = larger;
    }
    return result;
  }

  function nodePosition(index, count) {
    const level = Math.floor(Math.log2(index + 1));
    const first = 2 ** level - 1;
    const offset = index - first;
    const slots = Math.min(2 ** level, Math.max(1, count - first));
    return {
      x: ((offset + 1) / (slots + 1)) * 1000,
      y: 65 + level * 118
    };
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
    return element;
  }

  function stateClass(step, index) {
    if (step.swapped.includes(index)) return "is-swapped";
    if (step.active.includes(index)) return "is-active";
    if (step.compared.includes(index)) return "is-compared";
    if (step.settled.includes(index)) return "is-settled";
    return "";
  }

  function renderTree(step, { animate = false, runId = 0 } = {}) {
    const svg = document.getElementById("heapTree");
    const count = step.array.length;
    const levels = Math.floor(Math.log2(count)) + 1;
    svg.setAttribute("viewBox", `0 0 1000 ${Math.max(260, 115 + levels * 118)}`);
    svg.replaceChildren();
    const title = svgElement("title");
    title.textContent = `最大堆向下调整，第 ${stepIndex + 1} 步：${step.phase}`;
    svg.append(title);
    for (let index = 1; index < count; index += 1) {
      const child = nodePosition(index, count);
      const parentIndex = Math.floor((index - 1) / 2);
      const parent = nodePosition(parentIndex, count);
      const activeLink = step.links.find(link => link.from === parentIndex && link.to === index);
      svg.append(svgElement("line", {
        x1: parent.x,
        y1: parent.y,
        x2: child.x,
        y2: child.y,
        class: `heap-edge ${activeLink ? `is-${activeLink.kind}` : ""}`,
        "data-heap-edge": `${parentIndex}-${index}`
      }));
    }
    step.array.forEach((value, index) => {
      const position = nodePosition(index, count);
      const group = svgElement("g", {
        class: `heap-node ${stateClass(step, index)}`,
        transform: `translate(${position.x} ${position.y})`,
        "data-heap-index": index
      });
      const circle = svgElement("circle", { r: 34 });
      const valueText = svgElement("text", { x: 0, y: 7, "text-anchor": "middle", class: "heap-node-value" });
      valueText.textContent = String(value);
      const indexText = svgElement("text", { x: 0, y: 55, "text-anchor": "middle", class: "heap-node-index" });
      indexText.textContent = `[${index}]`;
      group.append(circle, valueText, indexText);
      if (step.nodeLabels[index]) {
        const roleText = svgElement("text", { x: 0, y: -47, "text-anchor": "middle", class: "heap-node-role" });
        roleText.textContent = step.nodeLabels[index];
        group.append(roleText);
      }
      svg.append(group);
    });
    if (animate && step.movements.length && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const targetIndices = new Set(step.movements.map(movement => movement.to));
      targetIndices.forEach(index => svg.querySelector(`[data-heap-index="${index}"]`)?.classList.add("is-movement-target"));
      step.movements.forEach(movement => {
        const start = nodePosition(movement.from, count);
        const end = nodePosition(movement.to, count);
        const moving = svgElement("g", {
          class: "heap-moving-value",
          transform: `translate(${start.x} ${start.y})`
        });
        const circle = svgElement("circle", { r: 29 });
        const text = svgElement("text", { x: 0, y: 7, "text-anchor": "middle" });
        text.textContent = String(movement.value);
        const motion = svgElement("animateMotion", {
          path: `M 0 0 L ${end.x - start.x} ${end.y - start.y}`,
          dur: "720ms",
          fill: "freeze",
          calcMode: "spline",
          keyTimes: "0;1",
          keySplines: ".22 .75 .25 1"
        });
        moving.append(circle, text, motion);
        svg.append(moving);
      });
      setTimeout(() => {
        if (runId !== renderRun) return;
        svg.querySelectorAll(".heap-moving-value").forEach(item => item.remove());
        svg.querySelectorAll(".is-movement-target").forEach(item => item.classList.remove("is-movement-target"));
      }, 760);
    }
  }

  function renderArray(step, { animate = false, runId = 0 } = {}) {
    const host = document.getElementById("heapArray");
    host.replaceChildren(...step.array.map((value, index) => {
      const item = document.createElement("span");
      item.className = `heap-array-item ${stateClass(step, index)}`;
      item.dataset.heapIndex = String(index);
      item.innerHTML = `<small>${index}</small><b>${value}</b>`;
      return item;
    }));
    if (animate && step.movements.length && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const hostRect = host.getBoundingClientRect();
      const targets = new Set(step.movements.map(movement => movement.to));
      targets.forEach(index => host.querySelector(`[data-heap-index="${index}"] b`)?.classList.add("is-movement-target"));
      step.movements.forEach(movement => {
        const from = host.querySelector(`[data-heap-index="${movement.from}"]`)?.getBoundingClientRect();
        const to = host.querySelector(`[data-heap-index="${movement.to}"]`)?.getBoundingClientRect();
        if (!from || !to) return;
        const moving = document.createElement("i");
        moving.className = "heap-array-moving";
        moving.textContent = String(movement.value);
        moving.style.left = `${from.left - hostRect.left + from.width / 2}px`;
        moving.style.top = `${from.top - hostRect.top + from.height * 0.68}px`;
        host.append(moving);
        moving.animate([
          { transform: "translate(-50%, -50%)" },
          { transform: `translate(-50%, -50%) translate(${to.left - from.left}px, ${to.top - from.top}px)` }
        ], { duration: 720, easing: "cubic-bezier(.22,.75,.25,1)", fill: "forwards" });
      });
      setTimeout(() => {
        if (runId !== renderRun) return;
        host.querySelectorAll(".heap-array-moving").forEach(item => item.remove());
        host.querySelectorAll("b.is-movement-target").forEach(item => item.classList.remove("is-movement-target"));
      }, 760);
    }
  }

  function renderCode(step) {
    document.querySelectorAll("#heapPseudocode li").forEach(item => {
      item.classList.toggle("is-current", Number(item.dataset.line) === step.codeLine);
    });
  }

  function setActionButton(buttonId, textId, text, indices, edges) {
    const button = document.getElementById(buttonId);
    document.getElementById(textId).textContent = text;
    button.dataset.indices = indices.join(",");
    button.dataset.edges = edges.join(",");
  }

  function renderAction(step) {
    document.getElementById("heapActionSummary").textContent = step.message;
    setActionButton("heapActionLook", "heapActionLookText", step.action.look, step.action.lookIndices, step.action.lookEdges);
    setActionButton("heapActionDecision", "heapActionDecisionText", step.action.decision, step.action.decisionIndices, step.action.decisionEdges);
    setActionButton("heapActionResult", "heapActionResultText", step.action.result, step.action.resultIndices, step.action.resultEdges);
    syncActionStage();
  }

  function clearActionEmphasis() {
    document.querySelectorAll("#heapTree .is-explained,#heapArray .is-explained").forEach(item => item.classList.remove("is-explained"));
  }

  function emphasizeAction(button) {
    clearActionEmphasis();
    const indices = String(button.dataset.indices || "").split(",").filter(Boolean);
    const edges = String(button.dataset.edges || "").split(",").filter(Boolean);
    indices.forEach(index => {
      document.querySelector(`#heapTree [data-heap-index="${index}"]`)?.classList.add("is-explained");
      document.querySelector(`#heapArray [data-heap-index="${index}"]`)?.classList.add("is-explained");
    });
    edges.forEach(edge => {
      document.querySelector(`#heapTree [data-heap-edge="${edge}"]`)?.classList.add("is-explained");
    });
  }

  function actionButtonId(stage) {
    return `heapAction${stage[0].toUpperCase()}${stage.slice(1)}`;
  }

  function syncActionStage() {
    ACTION_STAGES.forEach(stage => {
      const id = actionButtonId(stage);
      const button = document.getElementById(id);
      const current = stage === actionStage;
      button.classList.toggle("is-current-stage", current);
      button.setAttribute("aria-pressed", String(current));
    });
    restoreActionEmphasis();
  }

  function restoreActionEmphasis() {
    const hovered = document.querySelector("#heapActionLook:hover,#heapActionDecision:hover,#heapActionResult:hover");
    const focused = document.activeElement?.classList?.contains("heap-action-item") ? document.activeElement : null;
    emphasizeAction(hovered || focused || document.getElementById(actionButtonId(actionStage)));
  }

  function setActionStage(nextStage, { animate = false } = {}) {
    if (!ACTION_STAGES.includes(nextStage)) return;
    actionStage = nextStage;
    render({ animate: animate && nextStage === "result" });
  }

  function render(options = {}) {
    if (!steps.length) return;
    const step = steps[stepIndex];
    const beforeMovement = step.beforeArray && actionStage !== "result";
    const movementIndices = step.movements.flatMap(movement => [movement.from, movement.to]);
    const visualStep = beforeMovement ? {
      ...step,
      array: step.beforeArray,
      active: [...new Set(movementIndices)],
      compared: [],
      swapped: [],
      settled: []
    } : step;
    const runId = ++renderRun;
    renderTree(visualStep, { ...options, runId });
    renderArray(visualStep, { ...options, runId });
    renderCode(step);
    renderAction(step);
    document.getElementById("heapStepBadge").textContent = `${stepIndex + 1} / ${steps.length}`;
    document.getElementById("heapStepPhase").textContent = step.phase;
    document.getElementById("heapStepFormula").textContent = step.formula;
    document.getElementById("heapPrevious").disabled = stepIndex === 0;
    document.getElementById("heapNext").disabled = stepIndex === steps.length - 1;
    document.getElementById("heapPlay").textContent = autoPlaying ? "暂停" : "自动播放";
  }

  function pause() {
    if (timer) clearTimeout(timer);
    timer = null;
    autoPlaying = false;
    if (mounted) document.getElementById("heapPlay").textContent = "自动播放";
  }

  function scheduleAutoAdvance(delay = 950) {
    if (!autoPlaying) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!autoPlaying) return;
      const stageIndex = ACTION_STAGES.indexOf(actionStage);
      if (stageIndex < ACTION_STAGES.length - 1) {
        const nextStage = ACTION_STAGES[stageIndex + 1];
        setActionStage(nextStage, { animate: nextStage === "result" });
        const movementDelay = nextStage === "result" && steps[stepIndex].movements.length ? 1300 : 950;
        scheduleAutoAdvance(movementDelay);
        return;
      }
      if (stepIndex >= steps.length - 1) {
        pause();
        return;
      }
      stepIndex += 1;
      actionStage = "look";
      render({ animate: false });
      scheduleAutoAdvance(950);
    }, delay);
  }

  function move(delta) {
    pause();
    stepIndex = Math.max(0, Math.min(steps.length - 1, stepIndex + delta));
    actionStage = "look";
    render({ animate: false });
  }

  function rebuild() {
    pause();
    const error = document.getElementById("heapInputError");
    try {
      const values = parseValues(document.getElementById("heapValues").value);
      const start = Number(document.getElementById("heapStartIndex").value);
      steps = buildSiftDownSteps(values, start);
      stepIndex = 0;
      actionStage = "look";
      error.hidden = true;
      error.textContent = "";
      render({ animate: false });
    } catch (exception) {
      error.textContent = exception.message;
      error.hidden = false;
    }
  }

  function mount() {
    if (mounted) return;
    const tree = document.getElementById("heapTree");
    if (!tree) return;
    mounted = true;
    document.getElementById("heapBuild").addEventListener("click", rebuild);
    document.getElementById("heapPrevious").addEventListener("click", () => move(-1));
    document.getElementById("heapNext").addEventListener("click", () => move(1));
    document.getElementById("heapReset").addEventListener("click", () => {
      pause();
      stepIndex = 0;
      actionStage = "look";
      render({ animate: false });
    });
    document.getElementById("heapPlay").addEventListener("click", () => {
      if (autoPlaying) {
        pause();
        return;
      }
      if (stepIndex === steps.length - 1 && actionStage === "result") {
        stepIndex = 0;
        actionStage = "look";
      }
      autoPlaying = true;
      render({ animate: false });
      scheduleAutoAdvance(950);
    });
    ACTION_STAGES.forEach(stage => {
      const id = actionButtonId(stage);
      const button = document.getElementById(id);
      button.addEventListener("mouseenter", () => emphasizeAction(button));
      button.addEventListener("mouseleave", restoreActionEmphasis);
      button.addEventListener("focus", () => emphasizeAction(button));
      button.addEventListener("blur", restoreActionEmphasis);
      button.addEventListener("click", () => {
        pause();
        setActionStage(stage, { animate: stage === "result" });
      });
    });
    document.getElementById("heapValues").value = DEFAULT_VALUES.join(", ");
    steps = buildSiftDownSteps(DEFAULT_VALUES, 0);
    render({ animate: false });
  }

  return { mount, pause, parseValues, isMaxHeapSubtree, buildSiftDownSteps };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/heap-adjustment-lab.js");
