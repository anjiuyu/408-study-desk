(function attachTreeLearningModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TreeLearningModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createTreeLearningModel() {
  "use strict";

  const TRAVERSAL_PRESETS = {
    preorder: { title: "先序：根 → 左 → 右", mode: "preorder" },
    inorder: { title: "中序：左 → 根 → 右", mode: "inorder" },
    postorder: { title: "后序：左 → 右 → 根", mode: "postorder" },
    levelorder: { title: "层序：按层从左到右", mode: "levelorder" }
  };
  const DEFAULT_PREORDER = ["A", "B", "D", "G", "C", "E", "H", "F"];
  const DEFAULT_INORDER = ["D", "G", "B", "A", "E", "H", "C", "F"];
  const REBUILD_PRESETS = {
    "pre-in": { title: "先序 + 中序", firstLabel: "先序序列", secondLabel: "中序序列", first: DEFAULT_PREORDER, second: DEFAULT_INORDER, unique: true },
    "post-in": { title: "后序 + 中序", firstLabel: "后序序列", secondLabel: "中序序列", first: ["G", "D", "B", "H", "E", "F", "C", "A"], second: DEFAULT_INORDER, unique: true },
    "level-in": { title: "层序 + 中序", firstLabel: "层序序列", secondLabel: "中序序列", first: ["A", "B", "C", "D", "E", "F", "G", "H"], second: DEFAULT_INORDER, unique: true },
    "pre-post-ambiguous": { title: "先序 + 后序：歧义演示", firstLabel: "先序序列", secondLabel: "后序序列", first: ["A", "B", "C"], second: ["C", "B", "A"], unique: false },
    "pre-post-full": { title: "先序 + 后序：满二叉树", firstLabel: "先序序列", secondLabel: "后序序列", first: ["A", "B", "D", "E", "C", "F", "G"], second: ["D", "E", "B", "F", "G", "C", "A"], unique: true },
    "pre-null": { title: "带空标记的先序", firstLabel: "带 # 的先序序列", secondLabel: "", first: ["A", "B", "D", "#", "G", "#", "#", "#", "C", "E", "#", "H", "#", "#", "F", "#", "#"], second: [], unique: true },
    "post-null": { title: "带空标记的后序", firstLabel: "带 # 的后序序列", secondLabel: "", first: ["#", "#", "#", "G", "D", "#", "B", "#", "#", "#", "H", "E", "#", "#", "F", "C", "A"], second: [], unique: true }
  };

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function nodeId(key) { return "tree-study:node:" + key; }
  function edgeId(parentId, childId) { return "tree-study:edge:" + parentId + "->" + childId; }
  function parseTokens(value) {
    if (Array.isArray(value)) return value.map(String);
    const text = String(value || "").trim();
    if (!text) return [];
    const parts = /[，,\s]/u.test(text) ? text.split(/[，,\s]+/u).filter(Boolean) : Array.from(text);
    if (parts.length > 15) throw new Error("本实验最多处理 15 个互异结点。");
    if (parts.some(token => !/^[A-Za-z0-9]+$/.test(token))) throw new Error("结点标记请使用字母或数字。");
    if (new Set(parts).size !== parts.length) throw new Error("重建与遍历实验要求结点标记互异。");
    return parts;
  }
  function parseMarkedTokens(value) {
    if (Array.isArray(value)) value = value.join(" ");
    const text = String(value || "").trim();
    if (!text) return [];
    const parts = /[，,\s]/u.test(text) ? text.split(/[，,\s]+/u).filter(Boolean) : Array.from(text);
    if (parts.length > 31) throw new Error("带空标记的实验最多读取 31 个记号。");
    if (parts.some(token => token !== "#" && !/^[A-Za-z0-9]+$/.test(token))) throw new Error("结点请使用字母或数字，空指针请使用 #。");
    const keys = parts.filter(token => token !== "#");
    if (new Set(keys).size !== keys.length) throw new Error("重建实验要求非空结点标记互异。");
    return parts;
  }

  function makeNode(key) { return { id: nodeId(key), key: key, leftId: null, rightId: null, parentId: null }; }
  function serialize(nodes, rootId) {
    const list = [...nodes.values()].map(clone);
    const edges = [];
    list.forEach(node => {
      if (node.leftId) edges.push({ id: edgeId(node.id, node.leftId), sourceId: node.id, targetId: node.leftId });
      if (node.rightId) edges.push({ id: edgeId(node.id, node.rightId), sourceId: node.id, targetId: node.rightId });
    });
    return { rootId: rootId || null, nodes: list, edges: edges };
  }

  function fixedTree() {
    const nodes = new Map(DEFAULT_PREORDER.map(key => [nodeId(key), makeNode(key)]));
    const link = function (parentKey, side, childKey) {
      const parent = nodes.get(nodeId(parentKey));
      const child = nodes.get(nodeId(childKey));
      parent[side + "Id"] = child.id;
      child.parentId = parent.id;
    };
    link("A", "left", "B"); link("A", "right", "C"); link("B", "left", "D");
    link("D", "right", "G"); link("C", "left", "E"); link("C", "right", "F"); link("E", "right", "H");
    return serialize(nodes, nodeId("A"));
  }

  function traversalOrder(structure, mode) {
    const map = new Map(structure.nodes.map(node => [node.id, node]));
    const output = [];
    const walk = function (id) {
      if (!id) return;
      const node = map.get(id);
      if (mode === "preorder") output.push(node.key);
      walk(node.leftId);
      if (mode === "inorder") output.push(node.key);
      walk(node.rightId);
      if (mode === "postorder") output.push(node.key);
    };
    if (mode === "levelorder") {
      const queue = structure.rootId ? [structure.rootId] : [];
      while (queue.length) {
        const node = map.get(queue.shift()); output.push(node.key);
        if (node.leftId) queue.push(node.leftId); if (node.rightId) queue.push(node.rightId);
      }
    } else walk(structure.rootId);
    return output;
  }

  function anchor(text, nodeIds, edgeIds) { return { text: text, nodeIds: (nodeIds || []).filter(Boolean), edgeIds: (edgeIds || []).filter(Boolean) }; }
  function traversalState(structure, worklist, output, currentId, note) {
    return Object.assign(clone(structure), { worklist: clone(worklist), output: output.slice(), currentId: currentId || null, note: note || "" });
  }
  function parentEdge(structure, id) {
    const node = structure.nodes.find(item => item.id === id);
    return node && node.parentId ? edgeId(node.parentId, id) : null;
  }
  function addTraversalStep(steps, options) {
    steps.push({
      id: "tree-traversal-step:" + (steps.length + 1), atom: options.atom, title: options.title,
      formula: options.formula || "", explanation: options.explanation, invariant: options.invariant,
      beforeState: clone(options.beforeState), state: clone(options.state), look: options.look,
      decision: options.decision, result: options.result, pseudocodeLine: options.pseudocodeLine || 1
    });
  }

  function buildTraversalScenario(input) {
    const mode = input && input.mode || "preorder";
    if (!TRAVERSAL_PRESETS[mode]) throw new Error("请选择先序、中序、后序或层序遍历。");
    const structure = fixedTree();
    const map = new Map(structure.nodes.map(node => [node.id, node]));
    const steps = [];
    let output = [];
    let worklist = [];
    const invariant = mode === "levelorder" ? "队列中的结点都已被发现但尚未访问；输出序列严格按出队顺序增长。" : "完整树不变；辅助栈保存尚未完成的访问任务，输出序列只追加已确定的结点。";
    if (mode === "preorder") {
      worklist = structure.rootId ? [{ id: structure.rootId }] : [];
      while (worklist.length) {
        const before = traversalState(structure, worklist, output, worklist[worklist.length - 1].id, "栈顶是下一访问对象");
        const current = worklist.pop().id; const node = map.get(current);
        output.push(node.key);
        if (node.rightId) worklist.push({ id: node.rightId });
        if (node.leftId) worklist.push({ id: node.leftId });
        const after = traversalState(structure, worklist, output, current, "根先访问，右孩子先入栈以保证左孩子先处理");
        addTraversalStep(steps, { atom: "preorder-visit-" + node.key, title: "访问 " + node.key, formula: "根 → 左 → 右", explanation: "弹出栈顶 " + node.key + " 并立即输出；随后按右、左顺序压入孩子。", invariant, beforeState: before, state: after,
          look: anchor("看栈顶结点 " + node.key + " 及其左右孩子。", [current, node.leftId, node.rightId], [parentEdge(structure, current)]),
          decision: anchor("先序要求根先于两棵子树访问。", [current], []),
          result: anchor("输出 " + node.key + "；右孩子先入栈、左孩子后入栈。", [current, node.leftId, node.rightId], []), pseudocodeLine: 2 });
      }
    } else if (mode === "levelorder") {
      worklist = structure.rootId ? [{ id: structure.rootId }] : [];
      while (worklist.length) {
        const before = traversalState(structure, worklist, output, worklist[0].id, "队首是下一访问对象");
        const current = worklist.shift().id; const node = map.get(current); output.push(node.key);
        if (node.leftId) worklist.push({ id: node.leftId }); if (node.rightId) worklist.push({ id: node.rightId });
        const after = traversalState(structure, worklist, output, current, "访问队首并把下一层孩子加入队尾");
        addTraversalStep(steps, { atom: "level-visit-" + node.key, title: "出队并访问 " + node.key, formula: "队首 → 输出 → 孩子入队", explanation: "结点 " + node.key + " 出队并输出，再按左、右顺序把存在的孩子加入队尾。", invariant, beforeState: before, state: after,
          look: anchor("观察队首 " + node.key + "。", [current], [parentEdge(structure, current)]), decision: anchor("层序总是先处理更早入队的结点。", [current], []),
          result: anchor("输出 " + node.key + "，并将其孩子接到队尾。", [current, node.leftId, node.rightId], []), pseudocodeLine: 2 });
      }
    } else if (mode === "inorder") {
      let currentId = structure.rootId; worklist = [];
      while (currentId || worklist.length) {
        if (currentId) {
          const node = map.get(currentId); const before = traversalState(structure, worklist, output, currentId, "尚未到达最左端");
          worklist.push({ id: currentId }); currentId = node.leftId;
          const after = traversalState(structure, worklist, output, node.id, "当前结点入栈，继续向左");
          addTraversalStep(steps, { atom: "inorder-descend-" + node.key, title: "压栈 " + node.key + "，继续向左", formula: "左子树优先", explanation: "中序不能先输出 " + node.key + "；先把它保存到栈中，再进入左子树。", invariant, beforeState: before, state: after,
            look: anchor("观察 " + node.key + " 是否还有左孩子。", [node.id, node.leftId], [node.leftId ? edgeId(node.id, node.leftId) : null]), decision: anchor("有待完成的左子树，因此根暂缓访问。", [node.id, node.leftId], []),
            result: anchor("把 " + node.key + " 压栈，游标转向左孩子。", [node.id, node.leftId], []), pseudocodeLine: 1 });
        } else {
          const before = traversalState(structure, worklist, output, worklist[worklist.length - 1].id, "左侧已经处理完");
          const node = map.get(worklist.pop().id); output.push(node.key); currentId = node.rightId;
          const after = traversalState(structure, worklist, output, node.id, "访问根后转入右子树");
          addTraversalStep(steps, { atom: "inorder-visit-" + node.key, title: "弹栈并访问 " + node.key, formula: "左 → 根 → 右", explanation: node.key + " 的左子树已经完成，现在输出根，再把游标转到右孩子。", invariant, beforeState: before, state: after,
            look: anchor("观察栈顶 " + node.key + "。", [node.id], [parentEdge(structure, node.id)]), decision: anchor("其左子树已完成，轮到根结点。", [node.id], []),
            result: anchor("输出 " + node.key + "，随后进入右子树。", [node.id, node.rightId], [node.rightId ? edgeId(node.id, node.rightId) : null]), pseudocodeLine: 2 });
        }
      }
    } else {
      worklist = structure.rootId ? [{ id: structure.rootId, expanded: false }] : [];
      while (worklist.length) {
        const top = worklist[worklist.length - 1]; const node = map.get(top.id);
        const before = traversalState(structure, worklist, output, node.id, top.expanded ? "两棵子树任务已安排" : "首次遇到该结点");
        worklist.pop();
        if (top.expanded) {
          output.push(node.key);
          const after = traversalState(structure, worklist, output, node.id, "左右子树都完成后输出根");
          addTraversalStep(steps, { atom: "postorder-visit-" + node.key, title: "回到并访问 " + node.key, formula: "左 → 右 → 根", explanation: "带有“可访问”标记的 " + node.key + " 再次出栈，说明左右子树已完成，现在输出根。", invariant, beforeState: before, state: after,
            look: anchor("观察再次到达的 " + node.key + "。", [node.id], []), decision: anchor("标记表明左右子树任务已完成。", [node.id], []), result: anchor("输出 " + node.key + "。", [node.id], []), pseudocodeLine: 3 });
        } else {
          worklist.push({ id: node.id, expanded: true });
          if (node.rightId) worklist.push({ id: node.rightId, expanded: false });
          if (node.leftId) worklist.push({ id: node.leftId, expanded: false });
          const after = traversalState(structure, worklist, output, node.id, "根任务延期，左子树任务位于栈顶");
          addTraversalStep(steps, { atom: "postorder-expand-" + node.key, title: "展开 " + node.key + " 的子树任务", formula: "根延后访问", explanation: "先把 " + node.key + " 作为“回访任务”压栈，再压右、左孩子，使左子树最先处理。", invariant, beforeState: before, state: after,
            look: anchor("观察首次到达的 " + node.key + " 及其孩子。", [node.id, node.leftId, node.rightId], []), decision: anchor("后序要求根最后访问，当前不能输出。", [node.id], []), result: anchor("压入回访任务、右孩子和左孩子。", [node.id, node.leftId, node.rightId], []), pseudocodeLine: 2 });
        }
      }
    }
    return { mode: mode, title: TRAVERSAL_PRESETS[mode].title, structure: clone(structure), steps: steps, expected: traversalOrder(structure, mode) };
  }

  function sameKeys(first, second) { return first.length === second.length && [...first].sort().join("|") === [...second].sort().join("|"); }
  function rangeMarks(from, to, rootIndex, leftFrom, leftTo, rightFrom, rightTo) {
    return { activeRange: [from, to], rootIndex, leftRange: leftFrom <= leftTo ? [leftFrom, leftTo] : null, rightRange: rightFrom <= rightTo ? [rightFrom, rightTo] : null };
  }
  function keyMarks(activeKeys, rootKey, leftKeys, rightKeys) { return { activeKeys, rootKey, leftKeys: leftKeys || [], rightKeys: rightKeys || [] }; }
  function createBuildRecorder(mode, sequenceA, sequenceB, labels) {
    const nodes = new Map(); let rootId = null; const steps = [];
    function addNode(data) {
      const id = nodeId(data.key); const before = serialize(nodes, rootId);
      const node = makeNode(data.key); node.parentId = data.parentId || null; nodes.set(id, node);
      if (!data.parentId) rootId = id; else nodes.get(data.parentId)[data.side + "Id"] = id;
      const after = serialize(nodes, rootId);
      steps.push({ id: "tree-rebuild-step:" + mode + ":" + (steps.length + 1), atom: "create-" + data.key, title: data.title || "确定子树根 " + data.key,
        formula: data.formula, explanation: data.explanation, invariant: data.invariant,
        beforeState: Object.assign(before, { marksA: clone(data.marksA), marksB: clone(data.marksB || null) }),
        state: Object.assign(after, { marksA: clone(data.marksA), marksB: clone(data.marksB || null) }),
        look: anchor(data.look, [id, data.parentId], []), decision: anchor(data.decision, [id], []),
        result: anchor("建立结点 " + data.key + (data.parentId ? " 并连接到父结点。" : " 作为整棵树的根。"), [id, data.parentId], [data.parentId ? edgeId(data.parentId, id) : null]),
        pseudocodeLine: data.pseudocodeLine || 2, addedNodeId: id, parentId: data.parentId || null });
      return id;
    }
    function addNull(data) {
      const before = serialize(nodes, rootId); const after = serialize(nodes, rootId);
      steps.push({ id: "tree-rebuild-step:" + mode + ":" + (steps.length + 1), atom: "null-" + steps.length, title: "读到空指针 #", formula: "# → 当前孩子为空",
        explanation: "空标记明确占据一个孩子位置，因此这里不再猜测左、右方向，也不创建结点。",
        invariant: "每读一个普通标记就创建一个结点；每读一个 # 就封闭一个确定的空孩子位置。",
        beforeState: Object.assign(before, { marksA: clone(data.marksA), marksB: null }), state: Object.assign(after, { marksA: clone(data.marksA), marksB: null }),
        look: anchor("读取当前位置的 #。", [data.parentId], []), decision: anchor("# 表示这个孩子明确为空。", [data.parentId], []), result: anchor("关闭该递归分支并返回父结点。", [data.parentId], []),
        pseudocodeLine: 2, addedNodeId: null, parentId: data.parentId || null, nullStep: true });
    }
    return { mode, sequenceA, sequenceB, labels, nodes, steps, addNode, addNull, get rootId() { return rootId; }, finalState: function () { return serialize(nodes, rootId); } };
  }

  function buildWithInorder(mode, first, inorder) {
    if (!first.length || !sameKeys(first, inorder)) throw new Error("两个序列必须非空、等长，并包含完全相同的互异结点。");
    const recorder = createBuildRecorder(mode, first, inorder, REBUILD_PRESETS[mode]);
    const inIndex = new Map(inorder.map((key, index) => [key, index]));
    const recurse = function (aL, aR, inL, inR, parentId, side, levelSubset) {
      if (inL > inR) return null;
      const key = mode === "pre-in" ? first[aL] : mode === "post-in" ? first[aR] : levelSubset[0];
      const split = inIndex.get(key);
      if (split < inL || split > inR) throw new Error("给定序列的子树区间互相矛盾，不能构成同一棵树。");
      const leftSize = split - inL; const rightSize = inR - split;
      let marksA; const marksB = rangeMarks(inL, inR, split, inL, split - 1, split + 1, inR);
      if (mode === "level-in") {
        const leftKeys = inorder.slice(inL, split); const rightKeys = inorder.slice(split + 1, inR + 1);
        marksA = keyMarks(levelSubset.slice(), key, leftKeys, rightKeys);
      } else if (mode === "pre-in") marksA = rangeMarks(aL, aR, aL, aL + 1, aL + leftSize, aL + leftSize + 1, aR);
      else marksA = rangeMarks(aL, aR, aR, aL, aL + leftSize - 1, aL + leftSize, aR - 1);
      const sourceName = mode === "post-in" ? "后序末项" : mode === "level-in" ? "当前层序子序列首项" : "先序首项";
      const id = recorder.addNode({ key, parentId, side, marksA, marksB,
        formula: "左子树规模 = " + split + " − " + inL + " = " + leftSize,
        explanation: sourceName + " " + key + " 确定根；中序中根的左、右两侧分别给出两棵子树的成员。",
        invariant: "两个活动序列始终描述同一子树；已建立的父子边与中序左右划分一致。",
        look: "从" + sourceName + "取得 " + key + "，并在中序活动区间定位它。",
        decision: "中序左侧有 " + leftSize + " 个结点，右侧有 " + rightSize + " 个结点。" });
      if (mode === "level-in") {
        const leftSet = new Set(inorder.slice(inL, split)); const rightSet = new Set(inorder.slice(split + 1, inR + 1));
        recurse(0, 0, inL, split - 1, id, "left", levelSubset.filter(token => leftSet.has(token)));
        recurse(0, 0, split + 1, inR, id, "right", levelSubset.filter(token => rightSet.has(token)));
      } else if (mode === "pre-in") {
        recurse(aL + 1, aL + leftSize, inL, split - 1, id, "left"); recurse(aL + leftSize + 1, aR, split + 1, inR, id, "right");
      } else {
        recurse(aL, aL + leftSize - 1, inL, split - 1, id, "left"); recurse(aL + leftSize, aR - 1, split + 1, inR, id, "right");
      }
      return id;
    };
    recurse(0, first.length - 1, 0, inorder.length - 1, null, null, first.slice());
    const finalState = recorder.finalState();
    const expectedMode = mode === "pre-in" ? "preorder" : mode === "post-in" ? "postorder" : "levelorder";
    if (traversalOrder(finalState, expectedMode).join("|") !== first.join("|") || traversalOrder(finalState, "inorder").join("|") !== inorder.join("|")) throw new Error("序列重建结果校验失败。");
    return { mode, title: REBUILD_PRESETS[mode].title, sequenceA: first, sequenceB: inorder, labels: REBUILD_PRESETS[mode], steps: recorder.steps, finalState, unique: true };
  }

  function constructPrePost(preorder, postorder, policy, recordSteps, requireFull) {
    const recorder = createBuildRecorder(requireFull ? "pre-post-full" : "pre-post-ambiguous", preorder, postorder, REBUILD_PRESETS[requireFull ? "pre-post-full" : "pre-post-ambiguous"]);
    const ambiguousNodes = [];
    const recurse = function (preL, preR, postL, postR, parentId, side) {
      if (preL > preR) return null;
      const key = preorder[preL];
      if (key !== postorder[postR]) throw new Error("先序区间的根与后序区间的根不一致。");
      let firstSize = 0; let onlyChild = false;
      if (preL < preR) {
        const split = postorder.indexOf(preorder[preL + 1], postL);
        if (split < postL || split >= postR) throw new Error("先序与后序的子树区间互相矛盾。");
        firstSize = split - postL + 1; onlyChild = firstSize === preR - preL;
        if (requireFull && onlyChild) throw new Error("该序列会产生只有一个孩子的结点，不满足满二叉树条件。");
      }
      const marksA = rangeMarks(preL, preR, preL, preL + 1, preL + firstSize, preL + firstSize + 1, preR);
      const marksB = rangeMarks(postL, postR, postR, postL, postL + firstSize - 1, postL + firstSize, postR - 1);
      const id = recorder.addNode({ key, parentId, side, marksA, marksB,
        formula: preL === preR ? "叶结点：活动区间长度为 1" : onlyChild ? "仅能确定一棵非空子树，无法判断左右" : "第一子树规模 = " + firstSize,
        explanation: "先序首项和后序末项共同确定根 " + key + "。" + (onlyChild ? "剩余结点只构成一棵子树，但两条序列不说明它挂在左侧还是右侧。" : "下一先序结点在后序中的位置确定第一棵子树规模。"),
        invariant: requireFull ? "每个非叶结点必须同时拥有左右孩子；先序首项与后序末项始终是同一根。" : "先序与后序保持根和子树成员一致；遇到单孩子时记录歧义而不伪造唯一方向。",
        look: "比较先序首项 " + key + " 与后序末项，并定位下一先序结点。",
        decision: onlyChild ? "当前只确定一个孩子，左挂和右挂都产生相同的先序、后序。" : "两个非空子区间可以分别对应左右子树。" });
      if (onlyChild) {
        ambiguousNodes.push(id);
        recurse(preL + 1, preR, postL, postR - 1, id, policy);
      } else if (preL < preR) {
        recurse(preL + 1, preL + firstSize, postL, postL + firstSize - 1, id, "left");
        recurse(preL + firstSize + 1, preR, postL + firstSize, postR - 1, id, "right");
      }
      return id;
    };
    recurse(0, preorder.length - 1, 0, postorder.length - 1, null, null);
    return { recorder, finalState: recorder.finalState(), ambiguousNodes };
  }

  function buildPrePost(mode, preorder, postorder) {
    if (!preorder.length || !sameKeys(preorder, postorder)) throw new Error("先序和后序必须非空、等长，并包含完全相同的互异结点。");
    const requireFull = mode === "pre-post-full";
    const primary = constructPrePost(preorder, postorder, "left", true, requireFull);
    const steps = primary.recorder.steps;
    let alternatives = null;
    if (!requireFull && primary.ambiguousNodes.length) {
      const secondary = constructPrePost(preorder, postorder, "right", false, false);
      alternatives = [primary.finalState, secondary.finalState];
      const compareIds = primary.ambiguousNodes;
      steps.push({ id: "tree-rebuild-step:pre-post-compare", atom: "compare-ambiguity", title: "比较两棵合法结果", formula: "相同先序 + 相同后序 ≠ 唯一普通二叉树",
        explanation: "把每个无法定向的单孩子分别挂到左侧或右侧，会得到结构不同但先序、后序完全相同的树。",
        invariant: "两棵候选树都必须精确复现输入的先序与后序；差别只来自单孩子方向无法确定。",
        beforeState: Object.assign(clone(primary.finalState), { marksA: keyMarks(preorder, preorder[0]), marksB: keyMarks(postorder, postorder[postorder.length - 1]) }),
        state: Object.assign(clone(primary.finalState), { marksA: keyMarks(preorder, preorder[0]), marksB: keyMarks(postorder, postorder[postorder.length - 1]) }),
        compareState: clone(secondary.finalState), look: anchor("对照两棵树中被标出的单孩子结点。", compareIds, []),
        decision: anchor("这些孩子放左或放右都不改变先序和后序。", compareIds, []), result: anchor("结论：一般情况下不能唯一重建。", compareIds, []),
        pseudocodeLine: 4, addedNodeId: null, parentId: null, ambiguityStep: true });
    }
    if (requireFull && primary.ambiguousNodes.length) throw new Error("输入不满足满二叉树条件。");
    for (const state of alternatives || [primary.finalState]) {
      if (traversalOrder(state, "preorder").join("|") !== preorder.join("|") || traversalOrder(state, "postorder").join("|") !== postorder.join("|")) throw new Error("先序与后序重建结果校验失败。");
    }
    return { mode, title: REBUILD_PRESETS[mode].title, sequenceA: preorder, sequenceB: postorder, labels: REBUILD_PRESETS[mode], steps, finalState: primary.finalState, alternatives, unique: requireFull || !primary.ambiguousNodes.length };
  }

  function buildMarked(mode, sequence) {
    if (!sequence.length) throw new Error("带空标记的序列不能为空。");
    const recorder = createBuildRecorder(mode, sequence, [], REBUILD_PRESETS[mode]);
    let cursor = mode === "pre-null" ? 0 : sequence.length - 1;
    const recurse = function (parentId, side) {
      if (cursor < 0 || cursor >= sequence.length) throw new Error("空标记数量不足，递归结构没有闭合。");
      const index = cursor; const token = sequence[index]; cursor += mode === "pre-null" ? 1 : -1;
      const marksA = { activeRange: [0, sequence.length - 1], rootIndex: index };
      if (token === "#") { recorder.addNull({ parentId, marksA }); return null; }
      const id = recorder.addNode({ key: token, parentId, side, marksA, marksB: null,
        formula: token + " ≠ # → 创建结点", explanation: "普通标记 " + token + " 表示真实结点；接下来按序列方向继续读取它的两个孩子。",
        invariant: "序列游标单向移动，每个普通标记创建一个结点，每个 # 封闭一个空孩子。",
        look: "读取当前位置的标记 " + token + "。", decision: "它不是 #，因此创建结点并继续解释孩子位置。", pseudocodeLine: 1 });
      if (mode === "pre-null") { recurse(id, "left"); recurse(id, "right"); }
      else { recurse(id, "right"); recurse(id, "left"); }
      return id;
    };
    recurse(null, null);
    if ((mode === "pre-null" && cursor !== sequence.length) || (mode === "post-null" && cursor !== -1)) throw new Error("序列在完整二叉树结构闭合后仍有多余标记。");
    return { mode, title: REBUILD_PRESETS[mode].title, sequenceA: sequence, sequenceB: [], labels: REBUILD_PRESETS[mode], steps: recorder.steps, finalState: recorder.finalState(), alternatives: null, unique: true };
  }

  function buildReconstructionScenario(input) {
    input = input || {};
    const mode = input.mode || "pre-in"; const preset = REBUILD_PRESETS[mode];
    if (!preset) throw new Error("未知的重建模式。");
    if (mode === "pre-null" || mode === "post-null") return buildMarked(mode, parseMarkedTokens(input.first || input.preorder || preset.first));
    const first = parseTokens(input.first || input.preorder || preset.first);
    const second = parseTokens(input.second || input.inorder || preset.second);
    if (mode === "pre-in" || mode === "post-in" || mode === "level-in") return buildWithInorder(mode, first, second);
    return buildPrePost(mode, first, second);
  }

  function validateStructure(state) {
    const map = new Map((state.nodes || []).map(node => [node.id, node])); const issues = []; const visited = new Set();
    const walk = function (id, parentId) {
      if (!id) return; if (visited.has(id)) { issues.push("存在环或重复孩子"); return; }
      const node = map.get(id); if (!node) { issues.push("引用不存在的结点"); return; }
      visited.add(id); if ((node.parentId || null) !== (parentId || null)) issues.push("父指针不一致");
      walk(node.leftId, id); walk(node.rightId, id);
    };
    walk(state.rootId, null); if (visited.size !== map.size) issues.push("存在从根不可达结点");
    for (const edge of state.edges || []) if (!map.has(edge.sourceId) || !map.has(edge.targetId)) issues.push("边端点不存在");
    return { valid: issues.length === 0, issues: issues };
  }

  return { TRAVERSAL_PRESETS, REBUILD_PRESETS, DEFAULT_PREORDER, DEFAULT_INORDER, nodeId, edgeId, parseTokens, parseMarkedTokens, fixedTree, traversalOrder, buildTraversalScenario, buildReconstructionScenario, validateStructure };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/tree-learning-model.js");
