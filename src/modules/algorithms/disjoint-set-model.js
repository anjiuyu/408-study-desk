(function attachDisjointSetModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DisjointSetModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createDisjointSetModel() {
  "use strict";

  const VISUAL_FAMILY = "forest-parent-array";
  const PRESETS = [
    { id: "compression", label: "路径压缩：先造长链，再直接挂根", count: 8, strategy: "plain", compression: "full", operations: "U(0,1) U(1,2) U(2,3) U(3,4) U(5,6) U(4,6) F(0)" },
    { id: "by-size", label: "按大小合并：小树始终挂到大树", count: 10, strategy: "size", compression: "none", operations: "U(0,1) U(2,3) U(0,2) U(4,5) U(6,7) U(4,6) U(8,9) U(8,4) U(0,8)" },
    { id: "same-set", label: "重复合并：两元素同根时跳过", count: 6, strategy: "size", compression: "full", operations: "U(0,1) U(2,3) U(0,2) U(1,3) F(3)" },
    { id: "plain-find", label: "朴素操作：沿完整双亲链查根", count: 7, strategy: "plain", compression: "none", operations: "U(0,1) U(1,2) U(2,3) U(4,5) U(3,5) F(0)" }
  ];

  const clone = value => JSON.parse(JSON.stringify(value));
  const elementId = index => `dsu:element:${index}`;
  const parentCellId = index => `dsu:parent-cell:${index}`;
  const operationId = index => `dsu:operation:${index}`;
  const edgeId = (child, parent) => `dsu:edge:${child}->${parent}`;
  const forestPositionId = index => `dsu:forest-position:${index}`;
  const arrayPositionId = index => `dsu:array-position:${index}`;

  function parseOperations(source, count) {
    const text = String(source || "").trim();
    if (!text) throw new Error("请至少输入一个 F(x) 或 U(x,y) 操作。");
    const operations = [];
    const pattern = /([FU])\(\s*(\d+)\s*(?:,\s*(\d+)\s*)?\)/gi;
    let match;
    let end = 0;
    while ((match = pattern.exec(text))) {
      if (text.slice(end, match.index).replace(/[\s;，；]+/g, "")) throw new Error("操作之间只能使用空格或分号分隔。");
      const type = match[1].toUpperCase();
      const a = Number(match[2]);
      const b = match[3] === undefined ? null : Number(match[3]);
      if (type === "F" && b !== null) throw new Error("Find 写作 F(x)，只接收一个元素。");
      if (type === "U" && b === null) throw new Error("Union 写作 U(x,y)，需要两个元素。");
      if (a < 0 || a >= count || (b !== null && (b < 0 || b >= count))) throw new Error(`元素编号必须位于 0～${count - 1}。`);
      operations.push({ id: operationId(operations.length), index: operations.length, type, a, b, label: type === "F" ? `F(${a})` : `U(${a},${b})` });
      end = pattern.lastIndex;
    }
    if (text.slice(end).replace(/[\s;，；]+/g, "")) throw new Error("无法识别操作，请使用 F(x) 或 U(x,y)。");
    if (!operations.length || operations.length > 18) throw new Error("操作数量应为 1～18 个。");
    return operations;
  }

  function normalizeConfig(source, strategy, compression, count) {
    const size = Number(count);
    if (!Number.isInteger(size) || size < 2 || size > 12) throw new Error("元素数量 n 应为 2～12 的整数。");
    if (!['plain', 'size'].includes(strategy)) throw new Error("未知的合并策略。");
    if (!['none', 'full'].includes(compression)) throw new Error("未知的 Find 优化策略。");
    return { count: size, strategy, compression, operations: parseOperations(source, size) };
  }

  function refs({ elements = [], cells = [], edges = [], operations = [], fields = [] } = {}) {
    return {
      elementIds: elements.map(elementId),
      arrayIds: cells.map(parentCellId),
      edgeIds: edges,
      operationIds: operations.map(index => typeof index === "number" ? operationId(index) : index),
      fieldIds: fields
    };
  }

  function action(lookText, lookRefs, decisionText, decisionRefs, resultText, resultRefs) {
    return {
      look: { text: lookText, refs: refs(lookRefs) },
      decision: { text: decisionText, refs: refs(decisionRefs) },
      result: { text: resultText, refs: refs(resultRefs) }
    };
  }

  function rootOf(parent, start) {
    let cursor = start;
    const seen = new Set();
    while (parent[cursor] >= 0) {
      if (seen.has(cursor)) throw new Error("双亲数组形成环。");
      seen.add(cursor);
      cursor = parent[cursor];
    }
    return cursor;
  }

  function membersOf(parent, rootIndex) {
    return parent.map((_, index) => index).filter(index => rootOf(parent, index) === rootIndex);
  }

  function edgesOf(parent) {
    return parent.flatMap((value, index) => value >= 0 ? [{ id: edgeId(index, value), child: index, parent: value }] : []);
  }

  function setsOf(parent) {
    const groups = new Map();
    parent.forEach((_, index) => {
      const rootIndex = rootOf(parent, index);
      if (!groups.has(rootIndex)) groups.set(rootIndex, []);
      groups.get(rootIndex).push(index);
    });
    return [...groups.entries()].map(([rootIndex, members]) => ({ root: rootIndex, members }));
  }

  function decorateState(state) {
    return {
      ...clone(state),
      elements: state.parent.map((_, index) => ({ id: elementId(index), index })),
      forestEdges: edgesOf(state.parent),
      sets: setsOf(state.parent)
    };
  }

  function makeRecorder(config) {
    const state = {
      count: config.count,
      strategy: config.strategy,
      compression: config.compression,
      parent: Array(config.count).fill(-1),
      operations: clone(config.operations),
      opCursor: 0,
      currentOperation: null,
      phase: "initial",
      cursorNode: null,
      findTarget: null,
      findPath: [],
      rootsFound: { a: null, b: null },
      message: "每个元素自成一个集合，根位置用 −1 记录规模。",
      parentWrites: 0,
      parentReads: 0
    };
    const steps = [];

    function record(spec, mutate) {
      const beforeState = decorateState(state);
      if (mutate) mutate(state);
      const afterState = decorateState(state);
      const stepNumber = steps.length;
      steps.push({
        id: `dsu:step:${stepNumber}:${spec.atom}`,
        index: stepNumber,
        atom: spec.atom,
        title: spec.title,
        formula: spec.formula || "",
        codeLine: spec.codeLine || 1,
        action: spec.action,
        beforeState,
        state: afterState,
        motions: (spec.motions || []).map((motion, motionIndex) => ({ id: `dsu:motion:${stepNumber}:${motionIndex}`, ...motion })),
        delta: spec.delta || { changedParentIndices: [], movedElementIds: [], changedFieldIds: [] }
      });
      return afterState;
    }

    record({
      atom: "initialize",
      title: "初始化不相交集合森林",
      formula: `S[0..${config.count - 1}] = −1`,
      codeLine: 1,
      action: action(
        "同时观察完整双亲数组和下方森林。",
        { elements: state.parent.map((_, i) => i), cells: state.parent.map((_, i) => i), fields: ["forest", "parent-array"] },
        "每个数组项均为负数，因此每个元素当前都是一棵单结点树的根。",
        { cells: state.parent.map((_, i) => i), fields: ["root-marker"] },
        "建立 n 个互不相交的单元素集合。",
        { elements: state.parent.map((_, i) => i), fields: ["components"] }
      )
    });

    function runFind(target, slot, opIndex) {
      record({
        atom: "find-start",
        title: `从元素 ${target} 开始 Find`,
        formula: `cursor ← ${target}`,
        codeLine: 2,
        action: action(
          `定位元素 ${target} 及 S[${target}]。`,
          { elements: [target], cells: [target], operations: [opIndex] },
          "若 S[cursor] < 0，cursor 已是根；否则数组值给出下一位双亲。",
          { elements: [target], cells: [target], fields: ["root-test"] },
          `查找游标落到元素 ${target}，准备沿双亲链上行。`,
          { elements: [target], cells: [target], fields: ["find-cursor"] }
        )
      }, current => {
        current.phase = "find";
        current.cursorNode = target;
        current.findTarget = target;
        current.findPath = [target];
        current.message = `Find(${target})：从自身开始读取双亲。`;
      });

      let cursor = target;
      while (state.parent[cursor] >= 0) {
        const child = cursor;
        const parentIndex = state.parent[child];
        record({
          atom: "find-follow-parent",
          title: `沿 S[${child}] 走向双亲 ${parentIndex}`,
          formula: `S[${child}] = ${parentIndex} ≥ 0`,
          codeLine: 3,
          action: action(
            `查看元素 ${child}、数组项 S[${child}] 和通向 ${parentIndex} 的父边。`,
            { elements: [child, parentIndex], cells: [child], edges: [edgeId(child, parentIndex)], operations: [opIndex] },
            `S[${child}] 不是负数，${child} 不是根；下一游标必须是 ${parentIndex}。`,
            { elements: [child, parentIndex], cells: [child], edges: [edgeId(child, parentIndex)] },
            `游标从 ${child} 移到 ${parentIndex}，查找路径增加一条父边。`,
            { elements: [child, parentIndex], edges: [edgeId(child, parentIndex)], fields: ["find-path", "find-cursor"] }
          ),
          motions: [{ objectId: "dsu:find-cursor", from: forestPositionId(child), to: forestPositionId(parentIndex), label: "沿父链上移" }],
          delta: { changedParentIndices: [], movedElementIds: [], changedFieldIds: ["cursorNode", "findPath", "parentReads"] }
        }, current => {
          current.cursorNode = parentIndex;
          current.findPath.push(parentIndex);
          current.parentReads += 1;
          current.message = `${child} 的双亲是 ${parentIndex}，继续上行。`;
        });
        cursor = parentIndex;
      }

      record({
        atom: "find-root",
        title: `找到代表根 ${cursor}`,
        formula: `S[${cursor}] = ${state.parent[cursor]} < 0`,
        codeLine: 4,
        action: action(
          `查看游标所在元素 ${cursor} 和负值 S[${cursor}]。`,
          { elements: [cursor], cells: [cursor], operations: [opIndex], fields: ["find-path"] },
          `负值表明 ${cursor} 是根；其绝对值 ${Math.abs(state.parent[cursor])} 是当前集合规模。`,
          { elements: [cursor], cells: [cursor], fields: ["root-marker", "set-size"] },
          `Find 返回根 ${cursor}，原查找路径仍完整保留。`,
          { elements: state.findPath, cells: [cursor], fields: ["find-result"] }
        ),
        delta: { changedParentIndices: [], movedElementIds: [], changedFieldIds: ["rootsFound", "message"] }
      }, current => {
        current.rootsFound[slot] = cursor;
        current.message = `Find(${target}) = ${cursor}。`;
      });

      if (config.compression === "full") {
        const pathNodes = state.findPath.slice(0, -1);
        pathNodes.forEach(node => {
          const oldParent = state.parent[node];
          if (oldParent === cursor) return;
          record({
            atom: "path-compress",
            title: `把 ${node} 直接改挂到根 ${cursor}`,
            formula: `S[${node}] : ${oldParent} → ${cursor}`,
            codeLine: 5,
            action: action(
              `对照旧父边 ${node}→${oldParent}、根 ${cursor} 和 S[${node}]。`,
              { elements: [node, oldParent, cursor], cells: [node], edges: [edgeId(node, oldParent)], operations: [opIndex] },
              `节点 ${node} 与根 ${cursor} 原本就在同一集合，直接改挂不会改变成员归属。`,
              { elements: [node, cursor], fields: ["same-component", "find-path"] },
              `断开 ${node}→${oldParent}，建立 ${node}→${cursor}，并把 S[${node}] 写为 ${cursor}。`,
              { elements: [node, oldParent, cursor], cells: [node], edges: [edgeId(node, oldParent), edgeId(node, cursor)], fields: ["parent-array", "forest"] }
            ),
            motions: [{ objectId: elementId(node), from: forestPositionId(node), to: forestPositionId(node), label: "路径压缩改挂" }],
            delta: { changedParentIndices: [node], movedElementIds: [elementId(node)], changedFieldIds: ["parent", "parentWrites", "forest"] }
          }, current => {
            current.parent[node] = cursor;
            current.parentWrites += 1;
            current.message = `${node} 已直接连接根 ${cursor}，后续 Find 更短。`;
          });
        });
      }
      return cursor;
    }

    config.operations.forEach((operation, opIndex) => {
      record({
        atom: "operation-start",
        title: `开始操作 ${operation.label}`,
        formula: operation.type === "F" ? `Find(${operation.a})` : `Union(${operation.a}, ${operation.b})`,
        codeLine: operation.type === "F" ? 2 : 6,
        action: action(
          `读取操作序列中的 ${operation.label}。`,
          { operations: [opIndex], elements: operation.type === "F" ? [operation.a] : [operation.a, operation.b] },
          operation.type === "F" ? "Find 只定位代表根；是否改写父指针由路径压缩策略决定。" : "Union 必须先分别 Find 两个普通元素，不能直接把它们当作根。",
          { operations: [opIndex], fields: [operation.type === "F" ? "find-policy" : "union-precondition"] },
          "清空上一操作的临时路径和根记录，建立本次操作上下文。",
          { operations: [opIndex], fields: ["current-operation", "find-path"] }
        ),
        delta: { changedParentIndices: [], movedElementIds: [], changedFieldIds: ["currentOperation", "rootsFound", "findPath"] }
      }, current => {
        current.currentOperation = clone(operation);
        current.rootsFound = { a: null, b: null };
        current.findPath = [];
        current.cursorNode = null;
        current.findTarget = null;
        current.phase = "operation";
        current.message = `正在执行 ${operation.label}。`;
      });

      const rootA = runFind(operation.a, "a", opIndex);
      if (operation.type === "U") {
        const rootB = runFind(operation.b, "b", opIndex);
        if (rootA === rootB) {
          record({
            atom: "union-same-set",
            title: "两个元素已经属于同一集合",
            formula: `root(${operation.a}) = root(${operation.b}) = ${rootA}`,
            codeLine: 7,
            action: action(
              `同时查看两个 Find 结果和根 ${rootA}。`,
              { elements: [operation.a, operation.b, rootA], cells: [rootA], operations: [opIndex], fields: ["rootsFound"] },
              "两根相同，若再次连接根会破坏根标记、规模信息，甚至制造自环。",
              { elements: [rootA], fields: ["same-root", "union-precondition"] },
              "Union 不改写双亲数组，集合划分保持不变。",
              { elements: [rootA], fields: ["parent-array", "components"] }
            )
          }, current => { current.phase = "union-skip"; current.message = "同根：跳过重复合并。"; });
        } else {
          let newRoot;
          let attachedRoot;
          if (config.strategy === "size") {
            const sizeA = Math.abs(state.parent[rootA]);
            const sizeB = Math.abs(state.parent[rootB]);
            newRoot = sizeA >= sizeB ? rootA : rootB;
            attachedRoot = newRoot === rootA ? rootB : rootA;
            record({
              atom: "union-by-size-choice",
              title: "比较两棵树的集合规模",
              formula: `|S[${rootA}]|=${sizeA}，|S[${rootB}]|=${sizeB}`,
              codeLine: 8,
              action: action(
                `查看两个根的负值 S[${rootA}] 与 S[${rootB}]。`,
                { elements: [rootA, rootB], cells: [rootA, rootB], operations: [opIndex] },
                `规模较小的树应挂到较大的根下；规模相同则稳定保留先找到的根 ${rootA}。`,
                { elements: [rootA, rootB], cells: [rootA, rootB], fields: ["set-size", "union-strategy"] },
                `选择 ${newRoot} 为新根，准备把根 ${attachedRoot} 及其整棵子树改挂。`,
                { elements: [newRoot, attachedRoot], fields: ["chosen-root"] }
              )
            }, current => { current.phase = "choose-root"; current.message = `${attachedRoot} 所在树挂到 ${newRoot}。`; });
          } else {
            newRoot = rootB;
            attachedRoot = rootA;
          }

          const movedMembers = membersOf(state.parent, attachedRoot);
          const oldSizeNew = Math.abs(state.parent[newRoot]);
          const oldSizeAttached = Math.abs(state.parent[attachedRoot]);
          record({
            atom: "union-link",
            title: `把根 ${attachedRoot} 挂到根 ${newRoot}`,
            formula: `S[${newRoot}] = −${oldSizeNew + oldSizeAttached}，S[${attachedRoot}] = ${newRoot}`,
            codeLine: config.strategy === "size" ? 9 : 8,
            action: action(
              `查看两个根、待移动子树和对应的根数组项。`,
              { elements: [newRoot, attachedRoot, ...movedMembers], cells: [newRoot, attachedRoot], operations: [opIndex], fields: ["forest"] },
              `两根不同，可以安全合并；新根规模应等于 ${oldSizeNew}+${oldSizeAttached}。`,
              { elements: [newRoot, attachedRoot], cells: [newRoot, attachedRoot], fields: ["different-roots", "set-size"] },
              `根 ${attachedRoot} 改为 ${newRoot} 的孩子，整棵子树随之移动；新根负值同步更新为 −${oldSizeNew + oldSizeAttached}。`,
              { elements: [newRoot, attachedRoot, ...movedMembers], cells: [newRoot, attachedRoot], edges: [edgeId(attachedRoot, newRoot)], fields: ["parent-array", "forest", "components"] }
            ),
            motions: movedMembers.map(index => ({ objectId: elementId(index), from: forestPositionId(index), to: forestPositionId(index), label: "整棵集合树改挂" })),
            delta: { changedParentIndices: [newRoot, attachedRoot].sort((a, b) => a - b), movedElementIds: movedMembers.map(elementId), changedFieldIds: ["parent", "parentWrites", "forest", "components"] }
          }, current => {
            current.parent[newRoot] += current.parent[attachedRoot];
            current.parent[attachedRoot] = newRoot;
            current.parentWrites += 2;
            current.rootsFound = { a: newRoot, b: newRoot };
            current.phase = "union-linked";
            current.message = `集合已合并，新根 ${newRoot} 的规模为 ${oldSizeNew + oldSizeAttached}。`;
          });
        }
      }

      record({
        atom: "operation-complete",
        title: `完成 ${operation.label}`,
        formula: `集合数 = ${setsOf(state.parent).length}`,
        codeLine: 10,
        action: action(
          "复核完整森林、双亲数组和本次操作经过的路径。",
          { elements: state.parent.map((_, i) => i), cells: state.parent.map((_, i) => i), operations: [opIndex], fields: ["forest", "parent-array", "find-path"] },
          "所有非根项必须指向合法双亲；每个根的负值绝对值必须等于该集合成员数。",
          { cells: state.parent.map((_, i) => i), fields: ["root-size-invariant", "acyclic"] },
          "固定当前完整快照，并把操作游标推进到下一项。",
          { operations: [opIndex], fields: ["operation-cursor", "components"] }
        ),
        delta: { changedParentIndices: [], movedElementIds: [], changedFieldIds: ["opCursor", "currentOperation", "phase"] }
      }, current => {
        current.opCursor = opIndex + 1;
        current.currentOperation = null;
        current.cursorNode = null;
        current.findTarget = null;
        current.phase = "between-operations";
        current.message = `${operation.label} 完成。`;
      });
    });

    record({
      atom: "complete",
      title: "全部并查集操作完成",
      formula: `${setsOf(state.parent).length} 个不相交集合`,
      codeLine: 10,
      action: action(
        "观察最终森林、根结点及完整双亲数组。",
        { elements: state.parent.map((_, i) => i), cells: state.parent.map((_, i) => i), fields: ["forest", "parent-array"] },
        "每个元素沿父链必须唯一到达一个负值根，且根记录的规模与成员数一致。",
        { cells: state.parent.map((_, i) => i), fields: ["root-size-invariant", "acyclic"] },
        "得到最终集合划分；后续同集判断只需比较两个 Find 的根。",
        { elements: state.parent.map((_, i) => i), fields: ["components", "find-result"] }
      )
    }, current => { current.phase = "complete"; current.message = "全部操作完成。"; });

    return { steps, finalState: decorateState(state) };
  }

  function validateParent(parent) {
    const issues = [];
    if (!Array.isArray(parent) || !parent.length) return ["双亲数组为空或不存在。"];
    parent.forEach((value, index) => {
      if (!Number.isInteger(value)) issues.push(`S[${index}] 不是整数。`);
      if (value >= parent.length) issues.push(`S[${index}] 指向越界双亲 ${value}。`);
      if (value === index) issues.push(`S[${index}] 形成自环。`);
      try { rootOf(parent, index); } catch (error) { issues.push(error.message); }
    });
    const groups = new Map();
    parent.forEach((_, index) => {
      let rootIndex;
      try { rootIndex = rootOf(parent, index); } catch { return; }
      if (!groups.has(rootIndex)) groups.set(rootIndex, []);
      groups.get(rootIndex).push(index);
    });
    groups.forEach((members, rootIndex) => {
      if (parent[rootIndex] !== -members.length) issues.push(`根 ${rootIndex} 的规模值 ${parent[rootIndex]} 与成员数 ${members.length} 不一致。`);
    });
    return [...new Set(issues)];
  }

  function referenceScenario(config) {
    const parent = Array(config.count).fill(-1);
    function find(x) {
      const path = [];
      let cursor = x;
      while (parent[cursor] >= 0) { path.push(cursor); cursor = parent[cursor]; }
      if (config.compression === "full") path.forEach(index => { parent[index] = cursor; });
      return cursor;
    }
    config.operations.forEach(operation => {
      const a = find(operation.a);
      if (operation.type === "F") return;
      const b = find(operation.b);
      if (a === b) return;
      let newRoot = b;
      let attachedRoot = a;
      if (config.strategy === "size" && Math.abs(parent[a]) >= Math.abs(parent[b])) { newRoot = a; attachedRoot = b; }
      else if (config.strategy === "size") { newRoot = b; attachedRoot = a; }
      parent[newRoot] += parent[attachedRoot];
      parent[attachedRoot] = newRoot;
    });
    return parent;
  }

  function knownRefs(state) {
    return new Set([
      ...state.elements.map(item => item.id),
      ...state.elements.map(item => parentCellId(item.index)),
      ...state.operations.map(item => item.id),
      ...state.forestEdges.map(item => item.id),
      "forest", "parent-array", "root-marker", "components", "root-test", "find-cursor", "find-path", "find-result", "set-size", "current-operation", "find-policy", "union-precondition", "rootsFound", "same-root", "same-component", "union-strategy", "chosen-root", "different-roots", "operation-cursor", "root-size-invariant", "acyclic"
    ]);
  }

  function validateSteps(steps, config) {
    const issues = [];
    if (!Array.isArray(steps) || !steps.length) return ["步骤序列为空。"];
    steps.forEach((step, index) => {
      const prefix = `步骤 ${index + 1}`;
      validateParent(step.beforeState?.parent).forEach(issue => issues.push(`${prefix} 前态：${issue}`));
      validateParent(step.state?.parent).forEach(issue => issues.push(`${prefix} 后态：${issue}`));
      if (step.state.parent.length !== config.count || step.state.elements.length !== config.count) issues.push(`${prefix} 没有保留完整元素与双亲数组。`);
      ["look", "decision", "result"].forEach(stage => {
        const part = step.action?.[stage];
        if (!part?.text) issues.push(`${prefix} 缺少 ${stage} 文本。`);
        const known = new Set([...knownRefs(step.beforeState), ...knownRefs(step.state)]);
        Object.values(part?.refs || {}).flat().forEach(id => { if (!known.has(id)) issues.push(`${prefix}.${stage} 引用未知对象 ${id}。`); });
      });
      const changed = step.state.parent.map((value, i) => value !== step.beforeState.parent[i] ? i : null).filter(i => i !== null);
      const declared = [...(step.delta?.changedParentIndices || [])].sort((a, b) => a - b);
      if (JSON.stringify(changed) !== JSON.stringify(declared)) issues.push(`${prefix} 的双亲数组变化与 delta 不一致。`);
      (step.motions || []).forEach(motion => {
        if (motion.objectId !== "dsu:find-cursor" && !knownRefs(step.state).has(motion.objectId)) issues.push(`${prefix} motion 引用未知对象 ${motion.objectId}。`);
        if (!motion.from || !motion.to) issues.push(`${prefix} motion 缺少稳定起止位置。`);
      });
    });
    const finalParent = steps.at(-1).state.parent;
    const reference = referenceScenario(config);
    if (JSON.stringify(finalParent) !== JSON.stringify(reference)) issues.push("最终双亲数组与独立参考实现不一致。");
    return issues;
  }

  function buildScenario(source, strategy = "size", compression = "full", count = 8) {
    const config = normalizeConfig(source, strategy, compression, count);
    const recorded = makeRecorder(config);
    const issues = validateSteps(recorded.steps, config);
    if (issues.length) throw new Error(issues.join("\n"));
    return { ...config, visualFamily: VISUAL_FAMILY, steps: recorded.steps, finalState: recorded.finalState };
  }

  function validatePresetSuite() {
    const atoms = new Set();
    PRESETS.forEach(preset => {
      const scenario = buildScenario(preset.operations, preset.strategy, preset.compression, preset.count);
      scenario.steps.forEach(step => atoms.add(step.atom));
    });
    ["find-follow-parent", "union-link", "union-by-size-choice", "path-compress", "union-same-set"].forEach(atom => {
      if (!atoms.has(atom)) throw new Error(`预设未覆盖核心分支 ${atom}。`);
    });
    return true;
  }

  return {
    VISUAL_FAMILY,
    PRESETS,
    buildScenario,
    parseOperations,
    validateParent,
    validateSteps,
    referenceScenario,
    rootOf,
    membersOf,
    edgesOf,
    elementId,
    parentCellId,
    operationId,
    edgeId,
    forestPositionId,
    arrayPositionId,
    __test: { validatePresetSuite, normalizeConfig, setsOf }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/disjoint-set-model.js");
