(function attachRecursionModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.RecursionModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRecursionModel() {
  "use strict";

  const PRESETS = [
    { id: "factorial", label: "阶乘 fact(5)：线性调用与逐层返回", mode: "factorial", n: 5 },
    { id: "fibonacci", label: "斐波那契 fib(5)：左右分支与结果汇合", mode: "fibonacci", n: 5 },
    { id: "base", label: "阶乘 fact(1)：立即命中递归出口", mode: "factorial", n: 1 }
  ];
  const REF_FIELDS = ["nodeIds", "frameIds", "itemIds", "slotIds", "fieldIds"];

  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function fail(condition, message) { if (!condition) throw new TypeError(message); }
  function frameSlot(index) { return `rec:frame:${index}`; }
  function localSlot(frameId, name) { return `rec:local:${frameId}:${name}`; }
  function nodePosition(nodeId) { return `rec:node-position:${nodeId}`; }
  function emptyRefs(overrides = {}) {
    const result = Object.fromEntries(REF_FIELDS.map(name => [name, []]));
    Object.entries(overrides).forEach(([name, values]) => { result[name] = [...new Set(values || [])]; });
    return result;
  }
  function stage(text, refs) { return { text, refs: emptyRefs(refs) }; }
  function action(lookText, lookRefs, decisionText, decisionRefs, resultText, resultRefs) {
    return { look: stage(lookText, lookRefs), decision: stage(decisionText, decisionRefs), result: stage(resultText, resultRefs) };
  }

  function buildSteps(mode, inputN) {
    fail(mode === "factorial" || mode === "fibonacci", "递归模式必须是 factorial 或 fibonacci。" );
    const n = Number(inputN);
    fail(Number.isInteger(n), "n 必须是整数。" );
    fail(n >= 0, "n 不能为负数。" );
    fail(n <= (mode === "fibonacci" ? 6 : 8), `${mode === "fibonacci" ? "斐波那契" : "阶乘"}演示的 n 过大，会产生过密步骤。` );
    const state = {
      mode, input: n, frames: [], callNodes: [], activeFrameId: null, activeNodeId: null,
      sourceLine: 1, callSite: { id: "rec:callsite", label: mode === "factorial" ? `fact(${n})` : `fib(${n})` },
      returnChannel: null, finalResult: null, complete: false
    };
    const steps = [];
    let stepNumber = 0;
    let nodeNumber = 0;
    let frameNumber = 0;
    let valueNumber = 0;

    function write(atom, beforeState, actionValue, options = {}) {
      stepNumber += 1;
      const id = `recursion:step:${String(stepNumber).padStart(3, "0")}`;
      steps.push({
        id, atom, title: options.title || atom, formula: options.formula || "", codeLine: options.codeLine || state.sourceLine,
        beforeState: clone(beforeState), state: clone(state), action: actionValue,
        motions: (options.motions || []).map((motion, index) => ({ id: `${id}:motion:${index}`, ...motion })),
        delta: clone(options.delta || { movedItemIds: [], changedFrameIds: [], changedFieldIds: [] })
      });
    }
    function nextNodeId() { nodeNumber += 1; return `rec:node:${String(nodeNumber).padStart(3, "0")}`; }
    function nextFrameId() { frameNumber += 1; return `rec:frame-object:${String(frameNumber).padStart(3, "0")}`; }
    function nextValueId(nodeId, role) { valueNumber += 1; return `rec:value:${nodeId}:${role}:${String(valueNumber).padStart(3, "0")}`; }
    function findFrame(frameId) { return state.frames.find(frame => frame.id === frameId); }
    function findNode(nodeId) { return state.callNodes.find(node => node.id === nodeId); }
    function setActive(frame, node, line) {
      state.activeFrameId = frame?.id || null;
      state.activeNodeId = node?.id || null;
      state.sourceLine = line;
      state.callNodes.forEach(item => { if (item.status === "active") item.status = "waiting"; });
      if (node && node.status !== "complete") node.status = "active";
    }
    function returnFrom(frame, node, value) {
      const frameIndex = state.frames.findIndex(item => item.id === frame.id);
      const valueItem = { id: nextValueId(node.id, "return"), value, label: `返回 ${value}`, sourceNodeId: node.id };
      const before = clone(state);
      state.frames.splice(frameIndex, 1);
      node.status = "complete";
      node.result = value;
      state.returnChannel = valueItem;
      const parentNode = node.parentId ? findNode(node.parentId) : null;
      const parentFrame = parentNode ? state.frames.find(item => item.nodeId === parentNode.id) : null;
      setActive(parentFrame, parentNode, mode === "factorial" ? 5 : 8);
      if (!parentNode) state.finalResult = value;
      write("return-pop", before, action(
        `观察活动栈帧 ${frame.label} 的返回值和栈顶位置。`,
        { frameIds: [frame.id], nodeIds: [node.id], fieldIds: ["frame:result"] },
        "函数已经完成当前调用；必须弹出这一帧，调用者才重新成为活动栈顶。",
        { frameIds: [frame.id], fieldIds: ["return-address", "stack-top"] },
        `${value} 沿返回通道离开 ${frame.label}，该栈帧出栈。`,
        { itemIds: [valueItem.id], nodeIds: [node.id], fieldIds: ["return-channel"] }
      ), {
        title: "返回并弹出活动栈帧", formula: `${frame.label} → ${value}`, codeLine: mode === "factorial" ? 4 : 7,
        motions: [{ kind: "return", objectId: valueItem.id, from: frameSlot(frameIndex), to: "rec:return", label: "返回值离开栈帧" }],
        delta: { movedItemIds: [valueItem.id], changedFrameIds: [frame.id], changedFieldIds: ["return-channel", "stack-top"] }
      });
      return value;
    }
    function resumeParent(parentFrame, parentNode, role, value) {
      const before = clone(state);
      const returned = state.returnChannel;
      const local = { ...returned, role, label: `${role}=${value}` };
      parentFrame.locals[role] = local;
      parentFrame.stage = role === "child" ? "得到递归子结果" : role === "left" ? "得到左分支" : "得到右分支";
      state.returnChannel = null;
      setActive(parentFrame, parentNode, mode === "factorial" ? 5 : role === "left" ? 5 : 6);
      const frameIndex = state.frames.findIndex(item => item.id === parentFrame.id);
      write("resume-parent", before, action(
        `观察返回通道中的 ${value} 与重新成为栈顶的 ${parentFrame.label}。`,
        { itemIds: [local.id], frameIds: [parentFrame.id], fieldIds: ["return-channel", "return-address"] },
        `返回地址决定从递归调用之后继续；结果要写入父帧的 ${role} 局部字段。`,
        { frameIds: [parentFrame.id], fieldIds: [`local:${role}`] },
        `${value} 写入 ${parentFrame.label} 的 ${role} 字段，父调用恢复执行。`,
        { itemIds: [local.id], frameIds: [parentFrame.id], slotIds: [localSlot(parentFrame.id, role)] }
      ), {
        title: "父调用恢复并接收子结果", formula: `${role} ← ${value}`, codeLine: state.sourceLine,
        motions: [{ kind: "resume", objectId: local.id, from: "rec:return", to: localSlot(parentFrame.id, role), label: "返回值写入父帧" }],
        delta: { movedItemIds: [local.id], changedFrameIds: [parentFrame.id], changedFieldIds: [`local:${role}`, "stack-top"] }
      });
      return frameIndex;
    }

    write("initialize", state, action(
      "观察初始调用点、空调用栈和尚未展开的调用树。",
      { fieldIds: ["call-site", "call-stack", "call-tree"] },
      "递归不是跳到另一套程序；每次调用同一函数，但会创建保存本次参数、局部状态和返回位置的新栈帧。",
      { fieldIds: ["frame-fields", "return-address"] },
      `准备调用 ${state.callSite.label}。`,
      { fieldIds: ["call-site"] }
    ), { title: "建立递归调用上下文", formula: state.callSite.label, codeLine: 1 });

    function enterCall(value, parentId, branch, depth) {
      const node = {
        id: nextNodeId(), parentId, branch, n: value, depth, order: nodeNumber,
        label: `${mode === "factorial" ? "fact" : "fib"}(${value})`, status: "active", result: null
      };
      const frame = {
        id: nextFrameId(), nodeId: node.id, label: node.label, n: value, depth,
        returnAddress: parentId ? (mode === "factorial" ? "递归调用后的乘法" : branch === "left" ? "保存左分支后调用右分支" : "左右结果相加") : "返回主调程序",
        stage: "进入函数", locals: {}, result: null
      };
      const before = clone(state);
      state.callNodes.push(node);
      state.frames.push(frame);
      state.returnChannel = null;
      setActive(frame, node, 1);
      const index = state.frames.length - 1;
      write("call-push", before, action(
        `观察调用点 ${node.label} 与当前栈顶空位。`,
        { nodeIds: [node.id], slotIds: [frameSlot(index)], fieldIds: ["call-site"] },
        "这次调用需要独立保存参数 n、局部结果和返回地址，不能复用调用者的活动帧。",
        { frameIds: [frame.id], fieldIds: ["frame-fields", "return-address"] },
        `${node.label} 创建栈帧并压栈，同时加入完整调用树。`,
        { frameIds: [frame.id], nodeIds: [node.id], slotIds: [frameSlot(index)] }
      ), {
        title: "递归调用：新栈帧入栈", formula: `push ${node.label}`, codeLine: 1,
        motions: [{ kind: "call", objectId: frame.id, from: "rec:callsite", to: frameSlot(index), label: "创建并压入栈帧" }],
        delta: { movedItemIds: [frame.id], changedFrameIds: [frame.id], changedFieldIds: ["call-tree", "stack-top"] }
      });

      let testBefore = clone(state);
      frame.stage = "检查递归出口";
      state.sourceLine = 2;
      write("test-base", testBefore, action(
        `读取活动帧参数 n=${value}。`,
        { frameIds: [frame.id], nodeIds: [node.id], fieldIds: ["parameter:n"] },
        mode === "factorial" ? "判断 n≤1；成立就直接返回 1，否则递归求 fact(n−1)。" : "判断 n≤1；成立就直接返回 n，否则必须分别求 fib(n−1) 和 fib(n−2)。",
        { frameIds: [frame.id], fieldIds: ["base-condition"] },
        value <= 1 ? "命中递归出口，不再创建子栈帧。" : "未命中出口，当前帧保留并等待子调用。",
        { frameIds: [frame.id], nodeIds: [node.id], fieldIds: [value <= 1 ? "base-hit" : "recursive-case"] }
      ), { title: "检查递归出口", formula: `n=${value} ${value <= 1 ? "≤" : ">"} 1`, codeLine: 2 });

      if (value <= 1) {
        const baseValue = mode === "factorial" ? 1 : value;
        const beforeBase = clone(state);
        frame.stage = "基本情况完成";
        frame.result = { id: nextValueId(node.id, "base"), value: baseValue, label: `result=${baseValue}` };
        state.sourceLine = 3;
        write("base-case", beforeBase, action(
          `观察基本情况 n=${value}。`,
          { frameIds: [frame.id], fieldIds: ["base-condition"] },
          "基本情况给出可直接确定的结果，是递归停止继续下钻的出口。",
          { frameIds: [frame.id], fieldIds: ["termination"] },
          `${node.label} 得到结果 ${baseValue}，准备返回。`,
          { itemIds: [frame.result.id], frameIds: [frame.id], fieldIds: ["frame:result"] }
        ), { title: "命中基本情况", formula: `${node.label}=${baseValue}`, codeLine: 3 });
        return returnFrom(frame, node, baseValue);
      }

      if (mode === "factorial") {
        const beforeCall = clone(state);
        frame.stage = "等待 fact(n−1)";
        node.status = "waiting";
        state.sourceLine = 4;
        write("prepare-child", beforeCall, action(
          `观察 ${frame.label} 的参数 n=${value}。`,
          { frameIds: [frame.id], fieldIds: ["parameter:n"] },
          `n>1，当前结果依赖 fact(${value - 1})；本帧不能弹出，只能保留乘数 ${value} 和返回地址。`,
          { frameIds: [frame.id], fieldIds: ["return-address", "pending-operation"] },
          `发起子调用 fact(${value - 1})，${frame.label} 转为等待。`,
          { frameIds: [frame.id], fieldIds: ["recursive-call"] }
        ), { title: "保留父帧并发起子调用", formula: `${value} × fact(${value - 1})`, codeLine: 4 });
        const child = enterCall(value - 1, node.id, "child", depth + 1);
        resumeParent(frame, node, "child", child);
        const beforeCompute = clone(state);
        const result = value * child;
        frame.result = { id: nextValueId(node.id, "product"), value: result, label: `${value}×${child}=${result}` };
        frame.stage = "完成乘法";
        state.sourceLine = 5;
        write("combine-result", beforeCompute, action(
          `观察本帧保存的 n=${value} 和子结果 ${child}。`,
          { frameIds: [frame.id], itemIds: [frame.locals.child.id], fieldIds: ["parameter:n", "local:child"] },
          "当前层只负责把自己的 n 与下一层结果相乘；每层恰好完成一次局部组合。",
          { frameIds: [frame.id], fieldIds: ["pending-operation"] },
          `${value}×${child}=${result} 写入本帧结果字段。`,
          { frameIds: [frame.id], itemIds: [frame.result.id], fieldIds: ["frame:result"] }
        ), { title: "组合子结果", formula: `${value} × ${child} = ${result}`, codeLine: 5 });
        return returnFrom(frame, node, result);
      }

      const beforeLeft = clone(state);
      frame.stage = "等待 fib(n−1)";
      node.status = "waiting";
      state.sourceLine = 4;
      write("prepare-left", beforeLeft, action(
        `观察 ${frame.label} 的第一个递归分支。`,
        { frameIds: [frame.id], fieldIds: ["parameter:n", "left-branch"] },
        `必须先得到 fib(${value - 1})；父帧保存 n 和返回位置，等待左分支。`,
        { frameIds: [frame.id], fieldIds: ["return-address"] },
        `发起左分支 fib(${value - 1})。`,
        { frameIds: [frame.id], fieldIds: ["recursive-call"] }
      ), { title: "发起左递归分支", formula: `left=fib(${value - 1})`, codeLine: 4 });
      const left = enterCall(value - 1, node.id, "left", depth + 1);
      resumeParent(frame, node, "left", left);

      const beforeRight = clone(state);
      frame.stage = "等待 fib(n−2)";
      node.status = "waiting";
      state.sourceLine = 6;
      write("prepare-right", beforeRight, action(
        `观察父帧已保存的 left=${left}，以及尚未求出的右分支。`,
        { frameIds: [frame.id], itemIds: [frame.locals.left.id], fieldIds: ["right-branch"] },
        `左分支结果必须留在父帧中，再调用 fib(${value - 2})；否则返回后无法完成相加。`,
        { frameIds: [frame.id], fieldIds: ["local:left", "return-address"] },
        `发起右分支 fib(${value - 2})，父帧再次等待。`,
        { frameIds: [frame.id], fieldIds: ["recursive-call"] }
      ), { title: "保存左结果并发起右分支", formula: `right=fib(${value - 2})`, codeLine: 6 });
      const right = enterCall(value - 2, node.id, "right", depth + 1);
      resumeParent(frame, node, "right", right);

      const beforeSum = clone(state);
      const result = left + right;
      frame.result = { id: nextValueId(node.id, "sum"), value: result, label: `${left}+${right}=${result}` };
      frame.stage = "左右结果相加";
      state.sourceLine = 7;
      write("combine-result", beforeSum, action(
        `观察父帧中的 left=${left} 与 right=${right}。`,
        { frameIds: [frame.id], itemIds: [frame.locals.left.id, frame.locals.right.id], fieldIds: ["local:left", "local:right"] },
        "两个分支都已完成，当前调用才具备相加并返回的全部信息。",
        { frameIds: [frame.id], fieldIds: ["branch-join"] },
        `${left}+${right}=${result} 写入本帧结果字段。`,
        { frameIds: [frame.id], itemIds: [frame.result.id], fieldIds: ["frame:result"] }
      ), { title: "汇合左右分支结果", formula: `${left}+${right}=${result}`, codeLine: 7 });
      return returnFrom(frame, node, result);
    }

    const result = enterCall(n, null, "root", 0);
    const beforeComplete = clone(state);
    state.complete = true;
    state.activeFrameId = null;
    state.activeNodeId = null;
    state.sourceLine = mode === "factorial" ? 6 : 9;
    write("complete", beforeComplete, action(
      "检查空调用栈、完整调用树和主调程序收到的最终返回值。",
      { itemIds: state.returnChannel ? [state.returnChannel.id] : [], fieldIds: ["call-stack", "call-tree", "return-channel"] },
      "所有被创建的栈帧都已按后进先出次序弹出，根调用得到唯一结果。",
      { fieldIds: ["lifo", "termination"] },
      `${mode === "factorial" ? "fact" : "fib"}(${n})=${result}，递归过程结束。`,
      { itemIds: state.returnChannel ? [state.returnChannel.id] : [], fieldIds: ["complete"] }
    ), { title: "递归调用链全部返回", formula: `result=${result}`, codeLine: state.sourceLine });

    return { mode, input: n, result, steps, nodes: clone(state.callNodes) };
  }

  return { PRESETS, buildSteps, frameSlot, localSlot, nodePosition, clone };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/recursion-model.js");
