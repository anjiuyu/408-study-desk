(function attachBTreeLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.BTreeLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createBTreeLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const PRESETS = {
    "search-hit": { label: "跨层查找：结点内定位再下降", order: 5, operation: "search", values: range(1, 17), target: 14 },
    "insert-direct": { label: "直接插入：未发生分裂", order: 5, operation: "insert", values: [10, 20, 30], target: 25 },
    "insert-cascade": { label: "连锁分裂：一路提升到新根", order: 5, operation: "insert", values: range(1, 16), target: 17 },
    "delete-internal-borrow": { label: "内部删除：前驱替换并向右借位", order: 5, operation: "delete", values: [10, 20, 30, 40, 50, 60], target: 30 },
    "delete-merge-root": { label: "连锁合并：最终根收缩", order: 5, operation: "delete", values: range(1, 17), target: 1 }
  };
  const SEARCH_CODE = [
    "在当前结点内用 lowerBound 定位目标",
    "若关键字相等，查找成功",
    "若当前是终端结点，查找失败",
    "否则沿对应区间的孩子指针下降"
  ];
  const INSERT_CODE = [
    "沿查找路径到达终端结点",
    "按有序位置插入新关键字",
    "若关键字数不超过 m−1，结束",
    "若溢出，提升第 ceil(m/2) 个关键字并分裂",
    "父结点溢出则继续向上；根分裂时新建根"
  ];
  const DELETE_CODE = [
    "查找待删除关键字",
    "内部命中时以前驱替换并转为终端删除",
    "若结点仍不少于 ceil(m/2)−1 个关键字，结束",
    "下溢时先向有富余关键字的兄弟借位",
    "不能借位时连同父分隔关键字合并并向上检查",
    "空根只有一个孩子时收缩根，树高减 1"
  ];

  let mounted = false;
  let steps = [];
  let stepIndex = 0;
  let actionStage = "look";
  let autoPlaying = false;
  let timer = null;
  let renderRun = 0;
  let viewport = { width: 1000, height: 360 };

  function range(start, end) {
    return Array.from({ length: end - start + 1 }, function (_, index) { return start + index; });
  }

  function BNode(tree, leaf) {
    this.id = "n" + tree.nextNodeId++;
    this.keys = [];
    this.children = [];
    this.parent = null;
    this.leaf = leaf !== false;
  }

  function BTree(order) {
    this.order = order;
    this.maxKeys = order - 1;
    this.minKeys = Math.ceil(order / 2) - 1;
    this.nextNodeId = 1;
    this.root = new BNode(this, true);
  }

  function keyId(value) { return "k:" + value; }
  function makeKey(value) { return { id: keyId(value), value: value }; }
  function edgeId(parentId, childId) { return parentId + "->" + childId; }

  function lowerBound(keys, value) {
    let low = 0;
    let high = keys.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (keys[middle].value < value) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  function searchTree(tree, value) {
    const path = [];
    let node = tree.root;
    while (node) {
      const index = lowerBound(node.keys, value);
      const found = index < node.keys.length && node.keys[index].value === value;
      path.push({ node: node, index: index, found: found });
      if (found || node.leaf) return { found: found, node: node, index: index, path: path };
      node = node.children[index];
    }
    return { found: false, node: null, index: -1, path: path };
  }

  function splitNode(tree, node) {
    const medianIndex = Math.ceil(tree.order / 2) - 1;
    const promoted = node.keys[medianIndex];
    const right = new BNode(tree, node.leaf);
    right.keys = node.keys.slice(medianIndex + 1);
    node.keys = node.keys.slice(0, medianIndex);
    if (!node.leaf) {
      right.children = node.children.slice(medianIndex + 1);
      node.children = node.children.slice(0, medianIndex + 1);
      right.children.forEach(function (child) { child.parent = right; });
    }
    let parent = node.parent;
    let rootSplit = false;
    if (!parent) {
      parent = new BNode(tree, false);
      parent.keys = [promoted];
      parent.children = [node, right];
      node.parent = parent;
      right.parent = parent;
      tree.root = parent;
      rootSplit = true;
    } else {
      const childIndex = parent.children.indexOf(node);
      parent.keys.splice(childIndex, 0, promoted);
      parent.children.splice(childIndex + 1, 0, right);
      right.parent = parent;
    }
    return { left: node, right: right, parent: parent, promoted: promoted, rootSplit: rootSplit, medianIndex: medianIndex };
  }

  function insertKey(tree, value) {
    const located = searchTree(tree, value);
    if (located.found) return false;
    const node = located.node;
    node.keys.splice(located.index, 0, makeKey(value));
    let current = node;
    while (current.keys.length > tree.maxKeys) current = splitNode(tree, current).parent;
    return true;
  }

  function borrowFromLeft(node, parent, index, left) {
    node.keys.unshift(parent.keys[index - 1]);
    parent.keys[index - 1] = left.keys.pop();
    if (!left.leaf) {
      const child = left.children.pop();
      node.children.unshift(child);
      child.parent = node;
      node.leaf = false;
    }
  }

  function borrowFromRight(node, parent, index, right) {
    node.keys.push(parent.keys[index]);
    parent.keys[index] = right.keys.shift();
    if (!right.leaf) {
      const child = right.children.shift();
      node.children.push(child);
      child.parent = node;
      node.leaf = false;
    }
  }

  function mergeWithSibling(tree, node, parent, index, left, right) {
    let survivor;
    let removed;
    let separator;
    if (left) {
      survivor = left;
      removed = node;
      separator = parent.keys[index - 1];
      survivor.keys.push(separator, ...node.keys);
      if (!node.leaf) {
        survivor.children.push(...node.children);
        node.children.forEach(function (child) { child.parent = survivor; });
        survivor.leaf = false;
      }
      parent.keys.splice(index - 1, 1);
      parent.children.splice(index, 1);
    } else {
      survivor = node;
      removed = right;
      separator = parent.keys[index];
      survivor.keys.push(separator, ...right.keys);
      if (!right.leaf) {
        survivor.children.push(...right.children);
        right.children.forEach(function (child) { child.parent = survivor; });
        survivor.leaf = false;
      }
      parent.keys.splice(index, 1);
      parent.children.splice(index + 1, 1);
    }
    return { survivor: survivor, removed: removed, separator: separator, parent: parent };
  }

  function repairUnderflow(tree, start) {
    let node = start;
    while (node !== tree.root && node.keys.length < tree.minKeys) {
      const parent = node.parent;
      const index = parent.children.indexOf(node);
      const left = index > 0 ? parent.children[index - 1] : null;
      const right = index + 1 < parent.children.length ? parent.children[index + 1] : null;
      if (left && left.keys.length > tree.minKeys) {
        borrowFromLeft(node, parent, index, left);
        break;
      }
      if (right && right.keys.length > tree.minKeys) {
        borrowFromRight(node, parent, index, right);
        break;
      }
      mergeWithSibling(tree, node, parent, index, left, right);
      node = parent;
    }
    if (tree.root.keys.length === 0 && !tree.root.leaf && tree.root.children.length === 1) {
      tree.root = tree.root.children[0];
      tree.root.parent = null;
    }
  }

  function deleteKey(tree, value) {
    const located = searchTree(tree, value);
    if (!located.found) return false;
    let node = located.node;
    let index = located.index;
    if (!node.leaf) {
      let predecessor = node.children[index];
      while (!predecessor.leaf) predecessor = predecessor.children[predecessor.children.length - 1];
      const replacement = predecessor.keys[predecessor.keys.length - 1];
      node.keys[index] = replacement;
      predecessor.keys.pop();
      node = predecessor;
    } else {
      node.keys.splice(index, 1);
    }
    repairUnderflow(tree, node);
    return true;
  }

  function buildTree(values, order) {
    const tree = new BTree(order);
    values.forEach(function (value) { insertKey(tree, value); });
    return tree;
  }

  function snapshot(tree, transient) {
    const nodes = [];
    const visit = function (node) {
      nodes.push({
        id: node.id,
        keys: node.keys.map(function (key) { return { id: key.id, value: key.value }; }),
        childIds: node.children.map(function (child) { return child.id; }),
        parentId: node.parent ? node.parent.id : null,
        leaf: node.leaf
      });
      node.children.forEach(visit);
    };
    visit(tree.root);
    return {
      order: tree.order,
      maxKeys: tree.maxKeys,
      minKeys: tree.minKeys,
      rootId: tree.root.id,
      nodes: nodes,
      transient: transient ? Object.assign({}, transient) : null
    };
  }

  function validateSnapshot(state, options) {
    const allowTransient = Boolean(options && options.allowTransient);
    const nodeMap = new Map(state.nodes.map(function (node) { return [node.id, node]; }));
    const seenNodes = new Set();
    const seenKeys = new Set();
    const leafDepths = new Set();
    const report = { ordered: true, capacity: true, childCount: true, ranges: true, leafDepth: true, parentLinks: true, unique: true, reachable: true, issues: [] };
    const fail = function (field, message) { report[field] = false; report.issues.push(message); };
    if (!nodeMap.has(state.rootId)) fail("reachable", "根结点不存在");

    const walk = function (id, low, high, depth, expectedParent) {
      const node = nodeMap.get(id);
      if (!node) { fail("reachable", "引用了不存在的结点 " + id); return; }
      if (seenNodes.has(id)) { fail("reachable", "结点重复可达或形成环 " + id); return; }
      seenNodes.add(id);
      if (node.parentId !== expectedParent) fail("parentLinks", "结点 " + id + " 的父指针不一致");
      for (let i = 0; i < node.keys.length; i += 1) {
        const key = node.keys[i];
        if (i && node.keys[i - 1].value >= key.value) fail("ordered", "结点内关键字未严格递增");
        if (!(key.value > low && key.value < high)) fail("ranges", "关键字 " + key.value + " 不在父结点分隔区间内");
        if (seenKeys.has(key.id)) fail("unique", "关键字身份重复 " + key.id);
        seenKeys.add(key.id);
      }
      const isRoot = id === state.rootId;
      const transientNode = allowTransient && state.transient && state.transient.nodeId === id;
      const legalRoot = isRoot && ((node.leaf && node.keys.length >= 0 && node.keys.length <= state.maxKeys) || (!node.leaf && node.keys.length >= 1 && node.keys.length <= state.maxKeys));
      const legalNonRoot = !isRoot && node.keys.length >= state.minKeys && node.keys.length <= state.maxKeys;
      const legalTransient = transientNode && (
        (state.transient.type === "overflow" && node.keys.length === state.maxKeys + 1) ||
        (state.transient.type === "underflow" && node.keys.length === state.minKeys - 1) ||
        (state.transient.type === "root-empty" && isRoot && node.keys.length === 0)
      );
      if (!(legalRoot || legalNonRoot || legalTransient)) fail("capacity", "结点 " + id + " 的关键字数量不合法");
      if (node.leaf) {
        if (node.childIds.length) fail("childCount", "终端结点仍有实际孩子");
        leafDepths.add(depth);
      } else {
        if (node.childIds.length !== node.keys.length + 1) fail("childCount", "内部结点孩子数不等于关键字数加一");
        for (let i = 0; i < node.childIds.length; i += 1) {
          const childLow = i === 0 ? low : node.keys[i - 1].value;
          const childHigh = i === node.keys.length ? high : node.keys[i].value;
          walk(node.childIds[i], childLow, childHigh, depth + 1, id);
        }
      }
    };
    if (nodeMap.has(state.rootId)) walk(state.rootId, -Infinity, Infinity, 0, null);
    if (leafDepths.size > 1) fail("leafDepth", "终端结点不在同一深度");
    if (seenNodes.size !== state.nodes.length) fail("reachable", "存在从根不可达的孤立结点");
    report.valid = report.ordered && report.capacity && report.childCount && report.ranges && report.leafDepth && report.parentLinks && report.unique && report.reachable;
    return report;
  }

  function ref(text, nodeIds, keyIds, edgeIds) {
    return { text: text, nodeIds: nodeIds || [], keyIds: keyIds || [], edgeIds: edgeIds || [] };
  }

  function addStep(list, tree, options) {
    const state = options.state || snapshot(tree, options.transient);
    list.push({
      id: "bt-step-" + (list.length + 1),
      operation: options.operation,
      case: options.case || "inspect",
      phase: options.phase,
      formula: options.formula || "",
      message: options.message,
      state: state,
      beforeState: options.beforeState || null,
      stable: Boolean(options.stable),
      mutation: options.mutation || "",
      roles: options.roles || {},
      pseudoLine: options.pseudoLine || 1,
      action: {
        look: ref(options.look, options.lookNodes, options.lookKeys, options.lookEdges),
        decision: ref(options.decision, options.decisionNodes, options.decisionKeys, options.decisionEdges),
        result: ref(options.result, options.resultNodes, options.resultKeys, options.resultEdges)
      }
    });
  }

  function intervalText(node, index, value) {
    const left = index === 0 ? "−∞" : node.keys[index - 1].value;
    const right = index === node.keys.length ? "+∞" : node.keys[index].value;
    return value + " 落在 (" + left + ", " + right + ")";
  }

  function traceSearchSteps(tree, value, operation, list) {
    const located = searchTree(tree, value);
    located.path.forEach(function (entry, pathIndex) {
      const node = entry.node;
      const chosenChild = !entry.found && !node.leaf ? node.children[entry.index] : null;
      const keys = node.keys.map(function (key) { return key.id; });
      addStep(list, tree, {
        operation: operation,
        case: entry.found ? "search-hit" : node.leaf ? "search-terminal" : "search-descend",
        phase: "第 " + (pathIndex + 1) + " 层：在结点内定位",
        formula: entry.found ? value + " = K" + (entry.index + 1) : intervalText(node, entry.index, value),
        message: "B树查找由“结点内定位”和“跨结点下降”交替组成，当前只读取一个结点中的有序关键字。",
        look: "观察目标 " + value + " 与当前结点的全部有序关键字。",
        lookNodes: [node.id], lookKeys: keys,
        decision: entry.found ? "lowerBound 位置恰好等于目标，当前层已经命中。" : intervalText(node, entry.index, value) + "，据此选择第 " + entry.index + " 号孩子区间。",
        decisionNodes: [node.id], decisionKeys: keys,
        result: entry.found ? "B树可在内部结点直接命中，查找结束。" : node.leaf ? "当前是终端结点且未命中，查找失败。" : "沿真实孩子指针进入结点 " + chosenChild.id + "。",
        resultNodes: chosenChild ? [node.id, chosenChild.id] : [node.id],
        resultEdges: chosenChild ? [edgeId(node.id, chosenChild.id)] : [],
        pseudoLine: entry.found ? 2 : node.leaf ? 3 : 4,
        stable: true
      });
    });
    return located;
  }

  function finalStep(list, tree, operation, phase, message, changedKey) {
    const report = validateSnapshot(snapshot(tree));
    if (!report.valid) throw new Error("B树最终状态无效：" + report.issues.join("；"));
    addStep(list, tree, {
      operation: operation, case: "complete", phase: phase, formula: "结构不变量全部恢复", message: message,
      look: "复核整棵B树的关键字区间、结点容量和终端层深度。",
      lookNodes: [tree.root.id],
      decision: "所有稳定不变量均成立，且本次操作的关键字集合变化正确。",
      decisionNodes: [tree.root.id],
      result: "操作结束；根结点、全部终端结点和父子指针均处于稳定状态。",
      resultNodes: [tree.root.id], resultKeys: changedKey == null ? [] : [keyId(changedKey)],
      pseudoLine: operation === "insert" ? 5 : operation === "delete" ? 6 : 2,
      stable: true
    });
  }

  function buildSearchSteps(tree, value) {
    const list = [];
    addStep(list, tree, {
      operation: "search", case: "initial", phase: "建立完整B树", formula: tree.order + "阶 · 每结点最多 " + tree.maxKeys + " 个关键字",
      message: "完整结构始终保留；每层先在一个结点内部定位，再决定是否读取下一结点。",
      look: "先从根结点开始。", lookNodes: [tree.root.id],
      decision: "目标关键字为 " + value + "。", decisionNodes: [tree.root.id],
      result: "把根结点设为当前结点。", resultNodes: [tree.root.id], pseudoLine: 1, stable: true
    });
    const located = traceSearchSteps(tree, value, "search", list);
    finalStep(list, tree, "search", located.found ? "查找成功" : "查找失败", located.found ? "关键字在当前结点内命中，结构没有改变。" : "到达终端结点仍未命中，结构没有改变。", located.found ? value : null);
    return list;
  }

  function buildInsertSteps(tree, value) {
    const list = [];
    addStep(list, tree, {
      operation: "insert", case: "initial", phase: "建立插入前的完整B树", formula: "maxKeys = m−1 = " + tree.maxKeys,
      message: "插入处理关键字“过多”：先落到终端结点，溢出时分裂并把中间关键字向上提升。",
      look: "从根开始寻找目标关键字的终端插入位置。", lookNodes: [tree.root.id],
      decision: "初始树满足全部B树不变量。", decisionNodes: [tree.root.id],
      result: "开始按区间逐层下降。", resultNodes: [tree.root.id], pseudoLine: 1, stable: true
    });
    const located = traceSearchSteps(tree, value, "insert", list);
    if (located.found) {
      finalStep(list, tree, "insert", "关键字已存在", "本实验台不插入重复关键字，因此结构保持不变。", value);
      return list;
    }
    let node = located.node;
    const beforeInsert = snapshot(tree);
    node.keys.splice(located.index, 0, makeKey(value));
    const overflow = node.keys.length > tree.maxKeys;
    addStep(list, tree, {
      operation: "insert", case: overflow ? "insert-overflow" : "insert-direct", phase: "把关键字插入终端结点", formula: "keyCount = " + node.keys.length + (overflow ? " > " : " ≤ ") + tree.maxKeys,
      message: "先保持结点内严格递增；是否需要调整只取决于插入后的关键字数量。",
      beforeState: beforeInsert, transient: overflow ? { type: "overflow", nodeId: node.id } : null,
      mutation: "insert-key", roles: { [node.id]: overflow ? "溢出结点" : "插入结点" },
      look: "观察终端结点中目标两侧的关键字与空槽。", lookNodes: [node.id], lookKeys: beforeInsert.nodes.find(function (item) { return item.id === node.id; }).keys.map(function (key) { return key.id; }),
      decision: "lowerBound 给出第 " + located.index + " 个槽位，插入后关键字数为 " + node.keys.length + "。", decisionNodes: [node.id],
      result: overflow ? "关键字 " + value + " 滑入有序槽位，但结点暂时拥有 m 个关键字，标记为溢出。" : "关键字 " + value + " 滑入有序槽位，容量仍合法，插入完成。",
      resultNodes: [node.id], resultKeys: [keyId(value)], pseudoLine: 2, stable: !overflow
    });

    while (node.keys.length > tree.maxKeys) {
      const beforeSplit = snapshot(tree, { type: "overflow", nodeId: node.id });
      const oldParent = node.parent;
      const split = splitNode(tree, node);
      const parentOverflow = split.parent.keys.length > tree.maxKeys;
      const afterTransient = parentOverflow ? { type: "overflow", nodeId: split.parent.id } : null;
      const resultEdges = [edgeId(split.parent.id, split.left.id), edgeId(split.parent.id, split.right.id)];
      const roles = {};
      roles[split.left.id] = "分裂左半";
      roles[split.right.id] = "分裂右半";
      roles[split.parent.id] = split.rootSplit ? "新根" : parentOverflow ? "父结点溢出" : "父结点";
      addStep(list, tree, {
        operation: "insert", case: split.rootSplit ? "root-split" : "split-promote", phase: split.rootSplit ? "根分裂并新建根" : "分裂结点并提升中间关键字",
        formula: "提升第 ceil(m/2) = " + (split.medianIndex + 1) + " 个关键字 " + split.promoted.value,
        message: "分裂不改变全局关键字次序：中间关键字成为父分隔，左右两组与孩子区间分别保留在两侧。",
        beforeState: beforeSplit, transient: afterTransient, mutation: split.rootSplit ? "root-split" : "split",
        roles: roles,
        look: "观察拥有 m 个关键字的溢出结点及其固定中间位置。", lookNodes: [split.left.id], lookKeys: beforeSplit.nodes.find(function (item) { return item.id === split.left.id; }).keys.map(function (key) { return key.id; }),
        decision: "按本实验台确定性口径，提升第 ceil(m/2) 个关键字；左右两侧均满足容量下界。", decisionNodes: [split.left.id], decisionKeys: [split.promoted.id],
        result: split.rootSplit ? "关键字 " + split.promoted.value + " 上移到新根，旧根与新右结点成为两个孩子，树高增加 1。" : "关键字 " + split.promoted.value + " 上移到父结点，新建右结点；" + (parentOverflow ? "父结点继续溢出，检查焦点上移。" : "父结点容量合法。"),
        resultNodes: [split.left.id, split.right.id, split.parent.id], resultKeys: [split.promoted.id], resultEdges: resultEdges,
        pseudoLine: split.rootSplit ? 5 : 4, stable: !parentOverflow
      });
      node = split.parent;
      if (split.rootSplit || !parentOverflow) break;
      if (oldParent && node !== oldParent) throw new Error("分裂后的父结点身份异常");
    }
    finalStep(list, tree, "insert", "插入完成", "关键字总数增加 1；只有根分裂时整棵B树高度才会增加。", value);
    return list;
  }

  function buildDeleteSteps(tree, value) {
    const list = [];
    addStep(list, tree, {
      operation: "delete", case: "initial", phase: "建立删除前的完整B树", formula: "minKeys = ceil(m/2)−1 = " + tree.minKeys,
      message: "删除处理关键字“过少”：内部删除先转成终端删除，下溢时先借位，不能借再合并。",
      look: "从根开始查找待删除关键字。", lookNodes: [tree.root.id],
      decision: "稳定树中每个非根结点至少有 " + tree.minKeys + " 个关键字。", decisionNodes: [tree.root.id],
      result: "开始按区间逐层下降。", resultNodes: [tree.root.id], pseudoLine: 1, stable: true
    });
    const located = traceSearchSteps(tree, value, "delete", list);
    if (!located.found) {
      finalStep(list, tree, "delete", "删除目标不存在", "查找到终端层仍未命中，因此结构保持不变。", null);
      return list;
    }

    let node = located.node;
    let index = located.index;
    if (!node.leaf) {
      let predecessor = node.children[index];
      const pathNodes = [node.id, predecessor.id];
      while (!predecessor.leaf) {
        predecessor = predecessor.children[predecessor.children.length - 1];
        pathNodes.push(predecessor.id);
      }
      const replacement = predecessor.keys[predecessor.keys.length - 1];
      const beforeReplace = snapshot(tree);
      const removed = node.keys[index];
      node.keys[index] = replacement;
      predecessor.keys.pop();
      const underflow = predecessor !== tree.root && predecessor.keys.length < tree.minKeys;
      addStep(list, tree, {
        operation: "delete", case: "internal-replace", phase: "用中序前驱转化为终端删除", formula: removed.value + " ← predecessor = " + replacement.value,
        message: "内部关键字负责分隔多个子树，不能直接擦除；前驱替换与来源槽删除作为一个结构事务完成。",
        beforeState: beforeReplace, transient: underflow ? { type: "underflow", nodeId: predecessor.id } : null,
        mutation: "replace-and-remove", roles: { [node.id]: "内部命中结点", [predecessor.id]: underflow ? "下溢来源结点" : "前驱来源结点" },
        look: "观察内部关键字及其左子树最右路径。", lookNodes: pathNodes, lookKeys: [removed.id, replacement.id],
        decision: "左子树最大关键字 " + replacement.value + " 是中序前驱，可保持全部区间次序。", decisionNodes: pathNodes, decisionKeys: [removed.id, replacement.id],
        result: "关键字 " + replacement.value + " 移到内部槽位，原目标 " + removed.value + " 被删除；后续只检查前驱来源终端结点。",
        resultNodes: [node.id, predecessor.id], resultKeys: [replacement.id], pseudoLine: 2, stable: !underflow
      });
      node = predecessor;
    } else {
      const beforeDelete = snapshot(tree);
      const removed = node.keys[index];
      node.keys.splice(index, 1);
      const underflow = node !== tree.root && node.keys.length < tree.minKeys;
      addStep(list, tree, {
        operation: "delete", case: underflow ? "delete-underflow" : "delete-direct", phase: "从终端结点删除关键字", formula: "keyCount = " + node.keys.length + (underflow ? " < " : " ≥ ") + tree.minKeys,
        message: "实际删除发生在终端结点；删除后立即检查根例外与非根容量下界。",
        beforeState: beforeDelete, transient: underflow ? { type: "underflow", nodeId: node.id } : null,
        mutation: "remove-key", roles: { [node.id]: underflow ? "下溢结点" : "删除结点" },
        look: "定位终端结点中的目标关键字 " + value + "。", lookNodes: [node.id], lookKeys: [removed.id],
        decision: "删除后该结点剩余 " + node.keys.length + " 个关键字。", decisionNodes: [node.id],
        result: underflow ? "目标关键字离开槽位，结点少于下界，暂时标记为下溢。" : "目标关键字离开槽位，结点容量仍合法。",
        resultNodes: [node.id], resultKeys: [], pseudoLine: 3, stable: !underflow
      });
    }

    while (node !== tree.root && node.keys.length < tree.minKeys) {
      const parent = node.parent;
      const childIndex = parent.children.indexOf(node);
      const left = childIndex > 0 ? parent.children[childIndex - 1] : null;
      const right = childIndex + 1 < parent.children.length ? parent.children[childIndex + 1] : null;
      const inspectNodes = [node.id, parent.id].concat(left ? [left.id] : [], right ? [right.id] : []);
      addStep(list, tree, {
        operation: "delete", case: "underflow-inspect", phase: "检查兄弟能否借位", formula: "当前 " + node.keys.length + " < minKeys " + tree.minKeys,
        message: "借位必须通过父分隔关键字轮换；只有兄弟关键字数严格大于下界时才有富余。",
        state: snapshot(tree, { type: "underflow", nodeId: node.id }), roles: { [node.id]: "下溢结点", [parent.id]: "父结点" },
        look: "同时观察下溢结点、父分隔关键字和相邻兄弟。", lookNodes: inspectNodes,
        decision: left && left.keys.length > tree.minKeys ? "左兄弟有 " + left.keys.length + " 个关键字，可以优先向左借位。" : right && right.keys.length > tree.minKeys ? "左侧不能借，右兄弟有 " + right.keys.length + " 个关键字，可以向右借位。" : "相邻兄弟都只有最少关键字，不能借位，必须合并。",
        decisionNodes: inspectNodes,
        result: "选定下一项修复事务；此时尚未改动关键字或指针。", resultNodes: inspectNodes,
        pseudoLine: left && left.keys.length > tree.minKeys || right && right.keys.length > tree.minKeys ? 4 : 5,
        stable: false
      });

      if (left && left.keys.length > tree.minKeys) {
        const separator = parent.keys[childIndex - 1];
        const borrowed = left.keys[left.keys.length - 1];
        const beforeBorrow = snapshot(tree, { type: "underflow", nodeId: node.id });
        borrowFromLeft(node, parent, childIndex, left);
        addStep(list, tree, {
          operation: "delete", case: "borrow-left", phase: "经父结点向左兄弟借位", formula: borrowed.value + " ↑ parent，" + separator.value + " ↓ current",
          message: "借位是三方轮换：父分隔关键字下移，兄弟边界关键字上移；内部结点还要同步移动一个边界孩子。",
          beforeState: beforeBorrow, mutation: "borrow-left", roles: { [node.id]: "接收结点", [left.id]: "左供给兄弟", [parent.id]: "分隔父结点" },
          look: "观察左兄弟最大关键字、父分隔关键字与下溢结点最左槽。", lookNodes: [left.id, parent.id, node.id], lookKeys: [borrowed.id, separator.id],
          decision: "左兄弟关键字数大于下界，移出一个后仍合法。", decisionNodes: [left.id, parent.id, node.id],
          result: "关键字 " + borrowed.value + " 上移替换父分隔，" + separator.value + " 下移到当前结点，容量恢复。",
          resultNodes: [left.id, parent.id, node.id], resultKeys: [borrowed.id, separator.id], pseudoLine: 4, stable: true
        });
        break;
      }
      if (right && right.keys.length > tree.minKeys) {
        const separator = parent.keys[childIndex];
        const borrowed = right.keys[0];
        const beforeBorrow = snapshot(tree, { type: "underflow", nodeId: node.id });
        borrowFromRight(node, parent, childIndex, right);
        addStep(list, tree, {
          operation: "delete", case: "borrow-right", phase: "经父结点向右兄弟借位", formula: borrowed.value + " ↑ parent，" + separator.value + " ↓ current",
          message: "借位不把兄弟关键字直接跨过父亲搬来；父分隔关键字必须参与轮换。",
          beforeState: beforeBorrow, mutation: "borrow-right", roles: { [node.id]: "接收结点", [right.id]: "右供给兄弟", [parent.id]: "分隔父结点" },
          look: "观察右兄弟最小关键字、父分隔关键字与下溢结点最右槽。", lookNodes: [node.id, parent.id, right.id], lookKeys: [borrowed.id, separator.id],
          decision: "右兄弟关键字数大于下界，移出一个后仍合法。", decisionNodes: [node.id, parent.id, right.id],
          result: "关键字 " + borrowed.value + " 上移替换父分隔，" + separator.value + " 下移到当前结点，容量恢复。",
          resultNodes: [node.id, parent.id, right.id], resultKeys: [borrowed.id, separator.id], pseudoLine: 4, stable: true
        });
        break;
      }

      const beforeMerge = snapshot(tree, { type: "underflow", nodeId: node.id });
      const merged = mergeWithSibling(tree, node, parent, childIndex, left, right);
      const parentUnderflow = parent !== tree.root && parent.keys.length < tree.minKeys;
      const rootEmpty = parent === tree.root && parent.keys.length === 0 && !parent.leaf;
      const transient = rootEmpty ? { type: "root-empty", nodeId: parent.id } : parentUnderflow ? { type: "underflow", nodeId: parent.id } : null;
      const roles = {};
      roles[merged.survivor.id] = "合并后结点";
      roles[parent.id] = rootEmpty ? "待收缩空根" : parentUnderflow ? "向上继续下溢" : "父结点";
      addStep(list, tree, {
        operation: "delete", case: "merge", phase: "连同父分隔关键字合并", formula: "下溢结点 + separator " + merged.separator.value + " + 最小兄弟",
        message: "两侧都不能借时，把较左结点作为保留者；合并后父结点少一个关键字和一个孩子。",
        beforeState: beforeMerge, transient: transient, mutation: "merge", roles: roles,
        look: "观察下溢结点、最小兄弟和夹在两者之间的父关键字。", lookNodes: [node.id, merged.removed.id, parent.id], lookKeys: [merged.separator.id],
        decision: "当前结点为 minKeys−1，兄弟为 minKeys，连同父关键字后不超过 maxKeys。", decisionNodes: [node.id, merged.removed.id, parent.id],
        result: "父分隔关键字 " + merged.separator.value + " 下落，两个结点与孩子区间汇入结点 " + merged.survivor.id + "；" + (rootEmpty ? "根已空，下一步收缩根。" : parentUnderflow ? "父结点下溢，检查焦点向上移动。" : "父结点仍合法。"),
        resultNodes: [merged.survivor.id, parent.id], resultKeys: [merged.separator.id],
        resultEdges: merged.survivor.parent ? [edgeId(merged.survivor.parent.id, merged.survivor.id)] : [],
        pseudoLine: 5, stable: !transient
      });
      node = parent;
    }

    if (tree.root.keys.length === 0 && !tree.root.leaf && tree.root.children.length === 1) {
      const oldRoot = tree.root;
      const child = oldRoot.children[0];
      const beforeShrink = snapshot(tree, { type: "root-empty", nodeId: oldRoot.id });
      tree.root = child;
      child.parent = null;
      addStep(list, tree, {
        operation: "delete", case: "root-shrink", phase: "空根收缩，唯一孩子成为新根", formula: "height ← height − 1",
        message: "根是容量下界的例外；0关键字根不再保留额外一层。",
        beforeState: beforeShrink, mutation: "root-shrink", roles: { [child.id]: "新根" },
        look: "观察0关键字旧根及其唯一孩子。", lookNodes: [oldRoot.id, child.id], lookEdges: [edgeId(oldRoot.id, child.id)],
        decision: "根为0关键字且恰有一个孩子，满足根收缩条件。", decisionNodes: [oldRoot.id, child.id],
        result: "唯一孩子移动到根位置，旧根移除，整棵B树高度减少 1。", resultNodes: [child.id], pseudoLine: 6, stable: true
      });
    }
    finalStep(list, tree, "delete", "删除完成", "关键字总数减少 1；借位不改变树高，只有空根收缩才会降高。", null);
    return list;
  }

  function buildOperationSteps(values, order, operation, target) {
    if (!Number.isInteger(order) || order < 3 || order > 7) throw new Error("B树阶数必须是 3～7 的整数。");
    const tree = buildTree(values, order);
    const initial = validateSnapshot(snapshot(tree));
    if (!initial.valid) throw new Error("初始B树构造失败：" + initial.issues.join("；"));
    if (operation === "search") return buildSearchSteps(tree, target);
    if (operation === "insert") return buildInsertSteps(tree, target);
    if (operation === "delete") return buildDeleteSteps(tree, target);
    throw new Error("未知操作：" + operation);
  }

  function parseValues(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return [];
    const values = trimmed.split(/[，,\s]+/).filter(Boolean).map(function (part) {
      if (!/^-?\d+$/.test(part)) throw new Error("关键字必须是整数，无法识别“" + part + "”。");
      const value = Number(part);
      if (!Number.isSafeInteger(value) || Math.abs(value) > 999999) throw new Error("关键字超出安全范围。");
      return value;
    });
    if (values.length > 27) throw new Error("为保证结构可读，初始序列最多输入 27 个关键字。");
    if (new Set(values).size !== values.length) throw new Error("构造序列不能包含重复关键字。");
    return values;
  }

  function stateMap(state) { return new Map(state.nodes.map(function (node) { return [node.id, node]; })); }
  function nodeWidth(node) { return Math.max(92, node.keys.length * 54 + 20); }

  function naturalLayoutSize(state) {
    const map = stateMap(state);
    let maxDepth = 0;
    const measure = function (id, depth) {
      const node = map.get(id);
      maxDepth = Math.max(maxDepth, depth);
      const own = nodeWidth(node);
      if (!node.childIds.length) return own;
      const childWidths = node.childIds.map(function (childId) { return measure(childId, depth + 1); });
      return Math.max(own, childWidths.reduce(function (sum, width) { return sum + width; }, 0) + (childWidths.length - 1) * 28);
    };
    const span = measure(state.rootId, 0);
    return { width: Math.max(1000, span + 110), height: Math.max(330, 170 + maxDepth * 132) };
  }

  function layoutState(state, worldWidth) {
    const map = stateMap(state);
    const spans = new Map();
    const measure = function (id) {
      const node = map.get(id);
      const own = nodeWidth(node);
      if (!node.childIds.length) { spans.set(id, own); return own; }
      const childTotal = node.childIds.reduce(function (sum, childId, index) { return sum + measure(childId) + (index ? 28 : 0); }, 0);
      const span = Math.max(own, childTotal);
      spans.set(id, span);
      return span;
    };
    const rootSpan = measure(state.rootId);
    const positions = new Map();
    const keyPositions = new Map();
    const assign = function (id, left, depth) {
      const node = map.get(id);
      const span = spans.get(id);
      const x = left + span / 2;
      const y = 72 + depth * 132;
      positions.set(id, { x: x, y: y, width: nodeWidth(node) });
      const firstKeyX = x - (node.keys.length * 54) / 2 + 27;
      node.keys.forEach(function (key, index) { keyPositions.set(key.id, { x: firstKeyX + index * 54, y: y, nodeId: id }); });
      if (!node.childIds.length) return;
      const totalChildren = node.childIds.reduce(function (sum, childId, index) { return sum + spans.get(childId) + (index ? 28 : 0); }, 0);
      let cursor = left + (span - totalChildren) / 2;
      node.childIds.forEach(function (childId) { assign(childId, cursor, depth + 1); cursor += spans.get(childId) + 28; });
    };
    assign(state.rootId, (worldWidth - rootSpan) / 2, 0);
    return { map: map, positions: positions, keyPositions: keyPositions };
  }

  function computeViewport() {
    let width = 1000;
    let height = 360;
    steps.forEach(function (step) {
      [step.beforeState, step.state].filter(Boolean).forEach(function (state) {
        const size = naturalLayoutSize(state);
        width = Math.max(width, size.width);
        height = Math.max(height, size.height);
      });
    });
    viewport = { width: width, height: height };
  }

  function svgElement(name, attributes) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes || {}).forEach(function (entry) { element.setAttribute(entry[0], String(entry[1])); });
    return element;
  }

  function reducedMotionRequested() {
    return Boolean(root && typeof root.matchMedia === "function" && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function stateForStage(step) { return actionStage === "result" ? step.state : (step.beforeState || step.state); }
  function stagePart(step) { return step.action[actionStage]; }

  function renderTree(step, options) {
    const svg = document.getElementById("btTree");
    const state = stateForStage(step);
    const layout = layoutState(state, viewport.width);
    const beforeLayout = step.beforeState ? layoutState(step.beforeState, viewport.width) : null;
    const active = stagePart(step);
    const activeNodes = new Set(active.nodeIds);
    const activeKeys = new Set(active.keyIds);
    const activeEdges = new Set(active.edgeIds);
    const transient = state.transient;
    svg.dataset.renderRun = String(options?.runId || renderRun);
    svg.setAttribute("viewBox", "0 0 " + viewport.width + " " + viewport.height);
    svg.style.minWidth = Math.max(760, Math.round(viewport.width * 0.82)) + "px";
    svg.replaceChildren();
    const title = svgElement("title");
    title.textContent = "B树" + (step.operation === "insert" ? "插入" : step.operation === "delete" ? "删除" : "查找") + "，第 " + (stepIndex + 1) + " 步：" + step.phase;
    const desc = svgElement("desc");
    desc.textContent = step.message;
    svg.append(title, desc);

    state.nodes.forEach(function (node) {
      if (!node.parentId) return;
      const parent = layout.positions.get(node.parentId);
      const child = layout.positions.get(node.id);
      const parentNode = layout.map.get(node.parentId);
      const childIndex = parentNode.childIds.indexOf(node.id);
      const startX = parent.x - parent.width / 2 + ((childIndex + 0.5) / parentNode.childIds.length) * parent.width;
      const id = edgeId(node.parentId, node.id);
      svg.append(svgElement("line", {
        x1: startX, y1: parent.y + 31, x2: child.x, y2: child.y - 31,
        class: "bt-edge " + (activeEdges.has(id) ? "is-" + actionStage : ""), "data-bt-edge": id
      }));
    });

    state.nodes.forEach(function (node) {
      const position = layout.positions.get(node.id);
      const classes = ["bt-node-shell"];
      if (activeNodes.has(node.id)) classes.push("is-" + actionStage);
      if (transient && transient.nodeId === node.id) classes.push("is-" + transient.type);
      const group = svgElement("g", {
        class: classes.join(" "), transform: "translate(" + position.x + " " + position.y + ")",
        "data-bt-node": node.id, "aria-label": (node.id === state.rootId ? "根结点" : node.leaf ? "终端结点" : "内部结点") + "，含 " + node.keys.length + " 个关键字"
      });
      group.append(svgElement("rect", { x: -position.width / 2, y: -31, width: position.width, height: 62, rx: 12 }));
      const kind = svgElement("text", { x: 0, y: -43, "text-anchor": "middle", class: "bt-node-kind" });
      kind.textContent = node.id === state.rootId ? "根" : node.leaf ? "终端结点" : "内部结点";
      group.append(kind);
      const role = step.roles[node.id];
      if (role) {
        const roleText = svgElement("text", { x: 0, y: 48, "text-anchor": "middle", class: "bt-node-role" });
        roleText.textContent = role;
        group.append(roleText);
      }
      if (options && options.animate && step.beforeState && actionStage === "result" && !reducedMotionRequested()) {
        const from = beforeLayout.positions.get(node.id);
        if (from && (from.x !== position.x || from.y !== position.y)) {
          group.append(svgElement("animateTransform", { attributeName: "transform", type: "translate", from: from.x + " " + from.y, to: position.x + " " + position.y, dur: "760ms", fill: "freeze", calcMode: "spline", keyTimes: "0;1", keySplines: ".22 .75 .25 1" }));
        }
      }
      svg.append(group);
    });

    state.nodes.forEach(function (node) {
      node.keys.forEach(function (key) {
        const position = layout.keyPositions.get(key.id);
        const classes = ["bt-key"];
        if (activeKeys.has(key.id)) classes.push("is-" + actionStage);
        const group = svgElement("g", { class: classes.join(" "), transform: "translate(" + position.x + " " + position.y + ")", "data-bt-key": key.id, "data-bt-key-value": key.value, "aria-label": "关键字 " + key.value });
        group.append(svgElement("rect", { x: -25, y: -22, width: 50, height: 44, rx: 7 }));
        const text = svgElement("text", { x: 0, y: 7, "text-anchor": "middle" });
        text.textContent = String(key.value);
        group.append(text);
        if (options && options.animate && step.beforeState && actionStage === "result" && !reducedMotionRequested()) {
          const from = beforeLayout.keyPositions.get(key.id);
          if (from && (from.x !== position.x || from.y !== position.y)) {
            group.append(svgElement("animateTransform", { attributeName: "transform", type: "translate", from: from.x + " " + from.y, to: position.x + " " + position.y, dur: "760ms", fill: "freeze", calcMode: "spline", keyTimes: "0;1", keySplines: ".22 .75 .25 1" }));
          } else if (!from && step.mutation === "insert-key") {
            group.append(svgElement("animateTransform", { attributeName: "transform", type: "translate", from: position.x + " " + (position.y - 82), to: position.x + " " + position.y, dur: "620ms", fill: "freeze", calcMode: "spline", keyTimes: "0;1", keySplines: ".22 .75 .25 1" }));
          }
        }
        svg.append(group);
      });
    });

    if (transient && layout.positions.has(transient.nodeId)) {
      const position = layout.positions.get(transient.nodeId);
      const badge = svgElement("g", { class: "bt-transient-badge is-" + transient.type, transform: "translate(" + (position.x + position.width / 2 - 2) + " " + (position.y - 37) + ")" });
      badge.append(svgElement("rect", { x: -39, y: -15, width: 78, height: 30, rx: 15 }));
      const label = svgElement("text", { x: 0, y: 5, "text-anchor": "middle" });
      label.textContent = transient.type === "overflow" ? "溢出 +1" : transient.type === "underflow" ? "下溢 −1" : "空根";
      badge.append(label);
      svg.append(badge);
    }

    if (options && options.animate && step.beforeState && actionStage === "result" && !reducedMotionRequested()) {
      const currentKeyIds = new Set(state.nodes.flatMap(function (node) { return node.keys.map(function (key) { return key.id; }); }));
      step.beforeState.nodes.flatMap(function (node) { return node.keys; }).filter(function (key) { return !currentKeyIds.has(key.id); }).forEach(function (key) {
        const from = beforeLayout.keyPositions.get(key.id);
        if (!from) return;
        const ghost = svgElement("g", { class: "bt-removed-key", transform: "translate(" + from.x + " " + from.y + ")", "data-bt-key": key.id });
        const visual = svgElement("g", { class: "bt-removed-key-visual" });
        visual.append(svgElement("rect", { x: -25, y: -22, width: 50, height: 44, rx: 7 }));
        const label = svgElement("text", { x: 0, y: 7, "text-anchor": "middle" });
        label.textContent = String(key.value);
        visual.append(label);
        ghost.append(visual);
        svg.append(ghost);
      });
      const currentNodeIds = new Set(state.nodes.map(function (node) { return node.id; }));
      step.beforeState.nodes.filter(function (node) { return !currentNodeIds.has(node.id); }).forEach(function (node) {
        const from = beforeLayout.positions.get(node.id);
        if (!from) return;
        const ghost = svgElement("g", { class: "bt-removed-node", transform: "translate(" + from.x + " " + from.y + ")", "data-bt-node": node.id });
        const visual = svgElement("g", { class: "bt-removed-node-visual" });
        visual.append(svgElement("rect", { x: -from.width / 2, y: -31, width: from.width, height: 62, rx: 12 }));
        ghost.append(visual);
        svg.append(ghost);
      });
    }
  }

  function renderInvariants(step) {
    const state = stateForStage(step);
    const report = validateSnapshot(state, { allowTransient: true });
    const host = document.getElementById("btInvariantStrip");
    const checks = [
      ["结点内有序", report.ordered && report.unique], ["容量合法", report.capacity], ["孩子数匹配", report.childCount],
      ["区间正确", report.ranges], ["终端同层", report.leafDepth], ["父子指针", report.parentLinks && report.reachable]
    ];
    host.replaceChildren.apply(host, checks.map(function (check) {
      const item = document.createElement("span");
      const repairing = !check[1] && state.transient;
      item.className = check[1] ? "is-pass" : repairing ? "is-repairing" : "is-fail";
      item.textContent = check[0] + " · " + (check[1] ? "成立" : repairing ? "调整中" : "异常");
      return item;
    }));
  }

  function pseudocodeFor(operation) { return operation === "search" ? SEARCH_CODE : operation === "insert" ? INSERT_CODE : DELETE_CODE; }

  function renderPseudocode(step) {
    const host = document.getElementById("btPseudocode");
    if (host.dataset.operation !== step.operation) {
      host.dataset.operation = step.operation;
      host.replaceChildren.apply(host, pseudocodeFor(step.operation).map(function (line, index) {
        const item = document.createElement("li");
        item.dataset.line = String(index + 1);
        item.textContent = line;
        return item;
      }));
    }
    host.querySelectorAll("li").forEach(function (item) { item.classList.toggle("is-current", Number(item.dataset.line) === step.pseudoLine); });
  }

  function buttonIdForStage(stage) { return stage === "look" ? "btActionLook" : stage === "decision" ? "btActionDecision" : "btActionResult"; }

  function setActionButton(buttonId, textId, part) {
    const button = document.getElementById(buttonId);
    document.getElementById(textId).textContent = part.text;
    button.dataset.nodeIds = part.nodeIds.join("|");
    button.dataset.keyIds = part.keyIds.join("|");
    button.dataset.edgeIds = part.edgeIds.join("|");
  }

  function emphasizeAction(button) {
    const nodeIds = new Set((button?.dataset.nodeIds || "").split("|").filter(Boolean));
    const keyIds = new Set((button?.dataset.keyIds || "").split("|").filter(Boolean));
    const edgeIds = new Set((button?.dataset.edgeIds || "").split("|").filter(Boolean));
    document.querySelectorAll("#btTree [data-bt-node]").forEach(function (item) { item.classList.toggle("is-explained", nodeIds.has(item.dataset.btNode)); });
    document.querySelectorAll("#btTree [data-bt-key]").forEach(function (item) { item.classList.toggle("is-explained", keyIds.has(item.dataset.btKey)); });
    document.querySelectorAll("#btTree [data-bt-edge]").forEach(function (item) { item.classList.toggle("is-explained", edgeIds.has(item.dataset.btEdge)); });
  }

  function restoreActionEmphasis() {
    const hovered = document.querySelector("#btActionLook:hover,#btActionDecision:hover,#btActionResult:hover");
    const focused = document.activeElement && document.activeElement.classList.contains("bt-action-item") ? document.activeElement : null;
    emphasizeAction(hovered || focused || document.getElementById(buttonIdForStage(actionStage)));
  }

  function syncActionStage() {
    ACTION_STAGES.forEach(function (stage) {
      const button = document.getElementById(buttonIdForStage(stage));
      const current = stage === actionStage;
      button.classList.toggle("is-current-stage", current);
      button.setAttribute("aria-pressed", String(current));
    });
    restoreActionEmphasis();
  }

  function renderAction(step) {
    document.getElementById("btActionSummary").textContent = step.message;
    setActionButton("btActionLook", "btActionLookText", step.action.look);
    setActionButton("btActionDecision", "btActionDecisionText", step.action.decision);
    setActionButton("btActionResult", "btActionResultText", step.action.result);
    syncActionStage();
  }

  function render(options) {
    if (!steps.length || !mounted) return;
    const step = steps[stepIndex];
    const runId = ++renderRun;
    renderTree(step, { animate: Boolean(options && options.animate), runId: runId });
    renderInvariants(step);
    renderPseudocode(step);
    renderAction(step);
    document.getElementById("btStepBadge").textContent = (stepIndex + 1) + " / " + steps.length;
    document.getElementById("btStepPhase").textContent = step.phase;
    document.getElementById("btStepFormula").textContent = step.formula;
    document.getElementById("btPrevious").disabled = stepIndex === 0;
    document.getElementById("btNext").disabled = stepIndex === steps.length - 1;
    document.getElementById("btPlay").textContent = autoPlaying ? "暂停" : "自动播放";
  }

  function pause() {
    if (timer) clearTimeout(timer);
    timer = null;
    autoPlaying = false;
    if (mounted) document.getElementById("btPlay").textContent = "自动播放";
  }

  function setActionStage(stage, options) {
    if (!ACTION_STAGES.includes(stage)) return;
    actionStage = stage;
    render({ animate: Boolean(options && options.animate && stage === "result") });
  }

  function scheduleAutoAdvance(delay) {
    if (!autoPlaying) return;
    if (timer) clearTimeout(timer);
    const scheduledRun = renderRun;
    timer = setTimeout(function () {
      timer = null;
      if (!autoPlaying || scheduledRun !== renderRun) return;
      const stageIndex = ACTION_STAGES.indexOf(actionStage);
      if (stageIndex < ACTION_STAGES.length - 1) {
        const next = ACTION_STAGES[stageIndex + 1];
        setActionStage(next, { animate: next === "result" });
        scheduleAutoAdvance(next === "result" && steps[stepIndex].beforeState ? 1450 : 1050);
        return;
      }
      if (stepIndex >= steps.length - 1) { pause(); return; }
      stepIndex += 1;
      actionStage = "look";
      render({ animate: false });
      scheduleAutoAdvance(1050);
    }, delay || 1050);
  }

  function move(delta) {
    pause();
    stepIndex = Math.max(0, Math.min(steps.length - 1, stepIndex + delta));
    actionStage = "look";
    render({ animate: false });
  }

  function applyPreset(name, rebuildAfter) {
    const preset = PRESETS[name];
    if (!preset) return;
    document.getElementById("btOrder").value = String(preset.order);
    document.getElementById("btOperation").value = preset.operation;
    document.getElementById("btInitialValues").value = preset.values.join(", ");
    document.getElementById("btTargetValue").value = String(preset.target);
    if (rebuildAfter) rebuild();
  }

  function rebuild() {
    pause();
    const error = document.getElementById("btInputError");
    try {
      const values = parseValues(document.getElementById("btInitialValues").value);
      const order = Number(document.getElementById("btOrder").value);
      const operation = document.getElementById("btOperation").value;
      const target = Number(document.getElementById("btTargetValue").value);
      if (!Number.isSafeInteger(target) || Math.abs(target) > 999999) throw new Error("操作关键字必须是安全整数。");
      steps = buildOperationSteps(values, order, operation, target);
      stepIndex = 0;
      actionStage = "look";
      computeViewport();
      error.hidden = true;
      error.textContent = "";
      render({ animate: false });
    } catch (caught) {
      error.textContent = caught.message || String(caught);
      error.hidden = false;
    }
  }

  function mount() {
    if (mounted) return;
    const host = document.getElementById("bTreeAlgorithmPanel");
    if (!host) return;
    mounted = true;
    document.getElementById("btPreset").addEventListener("change", function (event) { applyPreset(event.target.value, true); });
    document.getElementById("btBuild").addEventListener("click", rebuild);
    document.getElementById("btPrevious").addEventListener("click", function () { move(-1); });
    document.getElementById("btNext").addEventListener("click", function () { move(1); });
    document.getElementById("btReset").addEventListener("click", function () { pause(); stepIndex = 0; actionStage = "look"; render({ animate: false }); });
    document.getElementById("btPlay").addEventListener("click", function () {
      if (autoPlaying) { pause(); return; }
      if (stepIndex >= steps.length - 1 && actionStage === "result") { stepIndex = 0; actionStage = "look"; render({ animate: false }); }
      autoPlaying = true;
      document.getElementById("btPlay").textContent = "暂停";
      scheduleAutoAdvance(800);
    });
    ACTION_STAGES.forEach(function (stage) {
      const button = document.getElementById(buttonIdForStage(stage));
      button.addEventListener("mouseenter", function () { emphasizeAction(button); });
      button.addEventListener("mouseleave", restoreActionEmphasis);
      button.addEventListener("focus", function () { emphasizeAction(button); });
      button.addEventListener("blur", restoreActionEmphasis);
      button.addEventListener("click", function () { pause(); setActionStage(stage, { animate: stage === "result" }); });
    });
    applyPreset("insert-cascade", false);
    rebuild();
  }

  return {
    mount: mount,
    pause: pause,
    __test: {
      PRESETS: PRESETS,
      BTree: BTree,
      buildTree: buildTree,
      insertKey: insertKey,
      deleteKey: deleteKey,
      searchTree: searchTree,
      snapshot: snapshot,
      validateSnapshot: validateSnapshot,
      buildOperationSteps: buildOperationSteps,
      parseValues: parseValues,
      keyId: keyId,
      edgeId: edgeId
    }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/b-tree-lab.js");
