(function attachSearchTreeModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SearchTreeModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createSearchTreeModel() {
  "use strict";

  const MODES = ["bst", "avl"];
  const OPERATIONS = ["search", "insert", "delete"];
  const MAX_ITEMS = 15;
  const PRESETS = {
    "bst-search": { mode: "bst", operation: "search", values: [50, 30, 70, 20, 40, 60, 80], target: 60, title: "BST：沿有序路径查找" },
    "bst-delete-leaf": { mode: "bst", operation: "delete", values: [50, 30, 70, 20, 40, 60, 80], target: 20, title: "BST：删除叶结点" },
    "bst-delete-one": { mode: "bst", operation: "delete", values: [50, 30, 70, 20, 40, 60, 80, 65], target: 60, title: "BST：删除单孩子结点" },
    "bst-delete-two": { mode: "bst", operation: "delete", values: [50, 30, 70, 20, 40, 60, 80, 55, 65], target: 50, title: "BST：用后继删除双孩子结点" },
    "avl-ll": { mode: "avl", operation: "insert", values: [30, 20], target: 10, title: "AVL：LL 失衡与右旋" },
    "avl-rr": { mode: "avl", operation: "insert", values: [10, 20], target: 30, title: "AVL：RR 失衡与左旋" },
    "avl-lr": { mode: "avl", operation: "insert", values: [30, 10], target: 20, title: "AVL：LR 双旋" },
    "avl-rl": { mode: "avl", operation: "insert", values: [10, 30], target: 20, title: "AVL：RL 双旋" },
    "avl-delete": { mode: "avl", operation: "delete", values: [9, 5, 10, 0, 6, 11, -1, 1, 2], target: 10, title: "AVL：删除后向上恢复平衡" }
  };

  function nodeId(key) { return "tree:node:" + key; }
  function edgeId(parentId, childId) { return "tree:edge:" + parentId + "->" + childId; }
  function fieldId(id, field) { return "tree:field:" + id + ":" + field; }

  function createNode(key) {
    return { id: nodeId(key), key: key, left: null, right: null, parent: null, height: 1 };
  }

  function height(node) { return node ? node.height : 0; }
  function update(node) {
    if (node) node.height = Math.max(height(node.left), height(node.right)) + 1;
    return node;
  }
  function balance(node) { return node ? height(node.left) - height(node.right) : 0; }

  function createTree() { return { root: null, nodes: new Map() }; }

  function find(tree, key) {
    let current = tree.root;
    while (current) {
      if (key === current.key) return current;
      current = key < current.key ? current.left : current.right;
    }
    return null;
  }

  function minimum(node) {
    let current = node;
    while (current && current.left) current = current.left;
    return current;
  }

  function recompute(node) {
    if (!node) return 0;
    node.height = Math.max(recompute(node.left), recompute(node.right)) + 1;
    return node.height;
  }

  function replaceAtParent(tree, oldNode, newNode) {
    if (!oldNode.parent) tree.root = newNode;
    else if (oldNode.parent.left === oldNode) oldNode.parent.left = newNode;
    else oldNode.parent.right = newNode;
    if (newNode) newNode.parent = oldNode.parent;
  }

  function rotateLeft(tree, x) {
    const y = x && x.right;
    if (!y) throw new Error("左旋要求失衡结点存在右孩子。");
    const oldParent = x.parent;
    x.right = y.left;
    if (y.left) y.left.parent = x;
    y.left = x;
    x.parent = y;
    y.parent = oldParent;
    if (!oldParent) tree.root = y;
    else if (oldParent.left === x) oldParent.left = y;
    else oldParent.right = y;
    update(x);
    update(y);
    recompute(tree.root);
    return y;
  }

  function rotateRight(tree, y) {
    const x = y && y.left;
    if (!x) throw new Error("右旋要求失衡结点存在左孩子。");
    const oldParent = y.parent;
    y.left = x.right;
    if (x.right) x.right.parent = y;
    x.right = y;
    y.parent = x;
    x.parent = oldParent;
    if (!oldParent) tree.root = x;
    else if (oldParent.left === y) oldParent.left = x;
    else oldParent.right = x;
    update(y);
    update(x);
    recompute(tree.root);
    return x;
  }

  function insertRaw(tree, key) {
    if (tree.nodes.has(nodeId(key))) throw new Error("关键字 " + key + " 已存在；本实验不插入重复关键字。");
    const node = createNode(key);
    let parent = null;
    let current = tree.root;
    while (current) {
      parent = current;
      current = key < current.key ? current.left : current.right;
    }
    node.parent = parent;
    if (!parent) tree.root = node;
    else if (key < parent.key) parent.left = node;
    else parent.right = node;
    tree.nodes.set(node.id, node);
    recompute(tree.root);
    return node;
  }

  function deepestUnbalanced(node) {
    if (!node) return null;
    return deepestUnbalanced(node.left) || deepestUnbalanced(node.right) || (Math.abs(balance(node)) > 1 ? node : null);
  }

  function rebalanceSilent(tree) {
    let guard = 0;
    while (guard++ < 64) {
      recompute(tree.root);
      const z = deepestUnbalanced(tree.root);
      if (!z) break;
      if (balance(z) > 1) {
        if (balance(z.left) < 0) rotateLeft(tree, z.left);
        rotateRight(tree, z);
      } else {
        if (balance(z.right) > 0) rotateRight(tree, z.right);
        rotateLeft(tree, z);
      }
    }
    if (guard >= 64) throw new Error("AVL 静默建树未能收敛。");
  }

  function buildInitial(values, mode) {
    const tree = createTree();
    values.forEach(function (key) {
      insertRaw(tree, key);
      if (mode === "avl") rebalanceSilent(tree);
    });
    recompute(tree.root);
    return tree;
  }

  function transplant(tree, u, v) {
    replaceAtParent(tree, u, v);
  }

  function deleteRaw(tree, node) {
    if (!node) return { removed: null, replacement: null, successor: null, rebalanceStart: null, kind: "missing" };
    let replacement = null;
    let successor = null;
    let rebalanceStart = node.parent;
    let kind = "leaf";
    if (!node.left) {
      replacement = node.right;
      kind = node.right ? "one-child" : "leaf";
      transplant(tree, node, node.right);
      rebalanceStart = replacement ? replacement.parent : rebalanceStart;
    } else if (!node.right) {
      replacement = node.left;
      kind = "one-child";
      transplant(tree, node, node.left);
      rebalanceStart = replacement.parent;
    } else {
      kind = "two-children";
      successor = minimum(node.right);
      replacement = successor;
      if (successor.parent !== node) {
        const successorOldParent = successor.parent;
        transplant(tree, successor, successor.right);
        successor.right = node.right;
        successor.right.parent = successor;
        rebalanceStart = successorOldParent;
      } else {
        rebalanceStart = successor;
      }
      transplant(tree, node, successor);
      successor.left = node.left;
      successor.left.parent = successor;
    }
    tree.nodes.delete(node.id);
    node.left = null;
    node.right = null;
    node.parent = null;
    recompute(tree.root);
    return { removed: node, replacement: replacement, successor: successor, rebalanceStart: rebalanceStart, kind: kind };
  }

  function serialize(tree, transient) {
    recompute(tree.root);
    const nodes = [];
    function visit(node) {
      if (!node) return;
      nodes.push({
        id: node.id,
        key: node.key,
        parentId: node.parent ? node.parent.id : null,
        leftId: node.left ? node.left.id : null,
        rightId: node.right ? node.right.id : null,
        height: node.height,
        balance: balance(node)
      });
      visit(node.left);
      visit(node.right);
    }
    visit(tree.root);
    return {
      rootId: tree.root ? tree.root.id : null,
      nodes: nodes,
      edges: nodes.flatMap(function (node) {
        return [node.leftId, node.rightId].filter(Boolean).map(function (childId) {
          return { id: edgeId(node.id, childId), sourceId: node.id, targetId: childId };
        });
      }),
      transient: transient ? JSON.parse(JSON.stringify(transient)) : null
    };
  }

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function anchor(text, nodeIds, edgeIds, fieldIds) {
    return {
      text: text,
      nodeIds: Array.from(new Set((nodeIds || []).filter(Boolean))),
      edgeIds: Array.from(new Set((edgeIds || []).filter(Boolean))),
      fieldIds: Array.from(new Set((fieldIds || []).filter(Boolean)))
    };
  }

  function diffStates(before, after) {
    const oldMap = new Map(before.nodes.map(function (node) { return [node.id, node]; }));
    const newMap = new Map(after.nodes.map(function (node) { return [node.id, node]; }));
    const addedNodeIds = after.nodes.filter(function (node) { return !oldMap.has(node.id); }).map(function (node) { return node.id; });
    const removedNodeIds = before.nodes.filter(function (node) { return !newMap.has(node.id); }).map(function (node) { return node.id; });
    const movedNodeIds = after.nodes.filter(function (node) {
      const old = oldMap.get(node.id);
      return old && (old.parentId !== node.parentId || old.leftId !== node.leftId || old.rightId !== node.rightId);
    }).map(function (node) { return node.id; });
    const heightChangedNodeIds = after.nodes.filter(function (node) {
      const old = oldMap.get(node.id);
      return old && (old.height !== node.height || old.balance !== node.balance);
    }).map(function (node) { return node.id; });
    const oldEdges = new Set(before.edges.map(function (edge) { return edge.id; }));
    const newEdges = new Set(after.edges.map(function (edge) { return edge.id; }));
    return {
      addedNodeIds: addedNodeIds,
      removedNodeIds: removedNodeIds,
      movedNodeIds: movedNodeIds,
      heightChangedNodeIds: heightChangedNodeIds,
      addedEdgeIds: after.edges.filter(function (edge) { return !oldEdges.has(edge.id); }).map(function (edge) { return edge.id; }),
      removedEdgeIds: before.edges.filter(function (edge) { return !newEdges.has(edge.id); }).map(function (edge) { return edge.id; })
    };
  }

  function addStep(out, tree, options) {
    const before = options.beforeState ? clone(options.beforeState) : serialize(tree, options.beforeTransient);
    const after = options.state ? clone(options.state) : serialize(tree, options.transient);
    const delta = diffStates(before, after);
    const motions = [];
    delta.addedNodeIds.forEach(function (id) { motions.push({ type: "insert-node", nodeId: id, fromNodeId: options.fromNodeId || null }); });
    delta.removedNodeIds.forEach(function (id) { motions.push({ type: "remove-node", nodeId: id, toNodeId: options.toNodeId || null }); });
    delta.movedNodeIds.forEach(function (id) { motions.push({ type: "move-node", nodeId: id }); });
    out.push({
      id: "tree-step:" + (out.length + 1),
      atom: options.atom,
      phase: options.phase,
      title: options.title,
      explanation: options.explanation,
      formula: options.formula || "",
      invariant: options.invariant,
      look: options.look,
      decision: options.decision,
      result: options.result,
      beforeState: before,
      state: after,
      delta: delta,
      motions: motions,
      pseudocodeLine: options.pseudocodeLine || 0
    });
  }

  function compareText(target, node) {
    if (target === node.key) return target + " = " + node.key;
    return target < node.key ? target + " < " + node.key : target + " > " + node.key;
  }

  function searchWithSteps(tree, target, out, phase, stopOnMissing) {
    let current = tree.root;
    let parent = null;
    while (current) {
      const next = target === current.key ? null : (target < current.key ? current.left : current.right);
      const direction = target < current.key ? "左" : "右";
      const currentEdge = next ? edgeId(current.id, next.id) : null;
      addStep(out, tree, {
        atom: phase + "-compare-" + current.key,
        phase: phase,
        title: "在结点 " + current.key + " 比较",
        explanation: target === current.key ? "关键字相等，查找命中当前结点。" : "利用左子树更小、右子树更大的有序性，只沿 " + direction + " 子树继续。",
        formula: compareText(target, current),
        invariant: "每次比较都排除不可能包含目标的整棵子树，未参与的结构仍完整保留。",
        look: anchor("读取当前结点 " + current.key + " 与目标 " + target + "。", [current.id], [], [fieldId(current.id, "key")]),
        decision: anchor("比较：" + compareText(target, current) + "。", [current.id], [], [fieldId(current.id, "key")]),
        result: anchor(target === current.key ? "找到目标结点。" : "沿 " + direction + " 孩子连接继续。", [current.id, next && next.id], [currentEdge], []),
        transient: { currentId: current.id, target: target, pathEdgeId: currentEdge },
        pseudocodeLine: 1
      });
      if (target === current.key) return { node: current, parent: current.parent, found: true };
      parent = current;
      current = next;
    }
    if (stopOnMissing) {
      addStep(out, tree, {
        atom: phase + "-miss",
        phase: phase,
        title: "到达空指针",
        explanation: "搜索路径已经结束；目标不在树中。",
        formula: "目标 " + target + " 不存在",
        invariant: "BST 的有序性保证无需回到另一侧子树继续搜索。",
        look: anchor("观察最后一个比较结点的空孩子位置。", [parent && parent.id], [], []),
        decision: anchor("沿目标方向已无真实结点。", [parent && parent.id], [], []),
        result: anchor("报告查找失败，树结构保持不变。", [parent && parent.id], [], []),
        transient: { currentId: null, target: target, missingParentId: parent && parent.id },
        pseudocodeLine: 2
      });
    }
    return { node: null, parent: parent, found: false };
  }

  function insertionStep(tree, target, parent, out, mode) {
    const before = serialize(tree, { target: target, missingParentId: parent && parent.id });
    const node = insertRaw(tree, target);
    const after = serialize(tree, { currentId: node.id, target: target });
    const parentEdge = parent ? edgeId(parent.id, node.id) : null;
    addStep(out, tree, {
      atom: mode + "-insert-node",
      phase: "insert",
      title: "把新关键字接到空位置",
      explanation: parent ? "新结点成为 " + parent.key + " 的" + (target < parent.key ? "左" : "右") + "孩子。" : "空树直接以新结点作为根。",
      formula: parent ? (target < parent.key ? target + " < " + parent.key : target + " > " + parent.key) : "root ← " + target,
      invariant: "新结点接到搜索失败的唯一空位置后，中序序列仍严格递增。",
      look: anchor("定位搜索结束的空孩子位置。", [parent && parent.id], [], []),
      decision: anchor(parent ? "由最后一次比较决定接入左侧还是右侧。" : "当前为空树。", [parent && parent.id], [], []),
      result: anchor("新结点真实接入树，并更新祖先高度。", [node.id, parent && parent.id], [parentEdge], [fieldId(node.id, "height")]),
      beforeState: before,
      state: after,
      fromNodeId: parent && parent.id,
      pseudocodeLine: 3
    });
    return node;
  }

  function addDeleteStructureStep(tree, targetNode, out, mode) {
    const before = serialize(tree, { currentId: targetNode.id, target: targetNode.key });
    const left = targetNode.left;
    const right = targetNode.right;
    const successorPreview = left && right ? minimum(right) : null;
    if (successorPreview) {
      let current = right;
      while (current) {
        addStep(out, tree, {
          atom: mode + "-successor-scan-" + current.key,
          phase: "delete",
          title: "在右子树寻找中序后继",
          explanation: current.left ? "后继一定是右子树中最小的关键字，继续沿左孩子下降。" : "当前结点没有左孩子，因此它是右子树最小值。",
          formula: "successor = min(right subtree)",
          invariant: "双孩子删除不能任取替代者；直接后继能保持左右子树的有序边界。",
          look: anchor("观察候选后继 " + current.key + "。", [current.id, targetNode.id], [], []),
          decision: anchor(current.left ? "仍有更小的左孩子。" : "左孩子为空，后继确定。", [current.id, current.left && current.left.id], [current.left && edgeId(current.id, current.left.id)], []),
          result: anchor(current.left ? "沿左边继续寻找。" : "选定后继 " + current.key + "。", [current.id], [], []),
          transient: { currentId: current.id, target: targetNode.key, successorId: current.left ? null : current.id },
          pseudocodeLine: 4
        });
        if (!current.left) break;
        current = current.left;
      }
    }
    const result = deleteRaw(tree, targetNode);
    const after = serialize(tree, { target: targetNode.key, successorId: result.successor && result.successor.id });
    const kindText = result.kind === "leaf" ? "叶结点直接断开" : result.kind === "one-child" ? "唯一孩子顶替被删位置" : "中序后继移动到被删位置";
    addStep(out, tree, {
      atom: mode + "-delete-" + result.kind,
      phase: "delete",
      title: "执行 " + (result.kind === "leaf" ? "叶结点" : result.kind === "one-child" ? "单孩子" : "双孩子") + "删除",
      explanation: kindText + "；所有保留下来的结点仍按原有关键字关系连接。",
      formula: result.kind === "two-children" ? "replace by successor " + result.successor.key : "replace by " + (result.replacement ? result.replacement.key : "null"),
      invariant: "删除完成后，中序序列仍严格递增；AVL 模式随后还要检查高度平衡。",
      look: anchor("确认目标的孩子数量与替代结点。", [targetNode.id, result.replacement && result.replacement.id], [], []),
      decision: anchor("按 0、1、2 个孩子选择对应删除规则。", [targetNode.id, result.successor && result.successor.id], [], []),
      result: anchor(kindText + "，重新连接父子指针。", [result.replacement && result.replacement.id, result.successor && result.successor.id], [], []),
      beforeState: before,
      state: after,
      toNodeId: result.replacement && result.replacement.id,
      pseudocodeLine: 5
    });
    return result;
  }

  function rotationKind(z) {
    const bf = balance(z);
    if (bf > 1) return balance(z.left) >= 0 ? "LL" : "LR";
    if (bf < -1) return balance(z.right) <= 0 ? "RR" : "RL";
    return "balanced";
  }

  function addBalanceCheck(tree, z, out) {
    const kind = rotationKind(z);
    addStep(out, tree, {
      atom: "avl-balance-check-" + z.key + "-" + kind.toLowerCase(),
      phase: "rebalance",
      title: "检查结点 " + z.key + " 的平衡因子",
      explanation: kind === "balanced" ? "左右子树高度差不超过 1，不需要旋转。" : "|BF|>1，失衡类型为 " + kind + "，需要通过旋转恢复平衡。",
      formula: "BF(" + z.key + ") = " + height(z.left) + " − " + height(z.right) + " = " + balance(z),
      invariant: "AVL 要求每个结点的平衡因子只能是 −1、0 或 1。",
      look: anchor("读取结点及左右孩子高度。", [z.id, z.left && z.left.id, z.right && z.right.id], [], [fieldId(z.id, "height"), fieldId(z.id, "balance")]),
      decision: anchor("先看 BF 正负确定偏左或偏右，再看较高孩子的 BF 区分直线与折线。", [z.id, z.left && z.left.id, z.right && z.right.id], [], [fieldId(z.id, "balance")]),
      result: anchor(kind === "balanced" ? "该结点保持不动，继续向祖先检查。" : "确定执行 " + kind + " 调整。", [z.id], [], [fieldId(z.id, "balance")]),
      transient: { currentId: z.id, imbalanceKind: kind },
      pseudocodeLine: 6
    });
    return kind;
  }

  function addRotationStep(tree, z, direction, out, label) {
    const before = serialize(tree, { currentId: z.id, imbalanceKind: label });
    const pivot = direction === "left" ? z.right : z.left;
    if (direction === "left") rotateLeft(tree, z);
    else rotateRight(tree, z);
    const after = serialize(tree, { currentId: pivot.id, imbalanceKind: label });
    addStep(out, tree, {
      atom: "avl-rotate-" + direction + "-" + z.key,
      phase: "rebalance",
      title: (direction === "left" ? "左旋 " : "右旋 ") + z.key,
      explanation: "支点 " + pivot.key + " 上升，" + z.key + " 下沉；中间子树按关键字范围重新挂接。",
      formula: label + "：rotate" + (direction === "left" ? "Left" : "Right") + "(" + z.key + ")",
      invariant: "旋转改变高度关系，但保持中序序列不变，因此不会破坏 BST 有序性。",
      look: anchor("同时观察失衡结点、支点和中间子树。", [z.id, pivot.id, direction === "left" ? pivot.left && pivot.left.id : pivot.right && pivot.right.id], [], []),
      decision: anchor("旋转方向由失衡形状决定。", [z.id, pivot.id], [edgeId(z.id, pivot.id)], [fieldId(z.id, "balance")]),
      result: anchor("结点沿真实父子位置移动，旧连接断开并建立新连接。", [z.id, pivot.id], [], [fieldId(z.id, "height"), fieldId(pivot.id, "height")]),
      beforeState: before,
      state: after,
      pseudocodeLine: 7
    });
  }

  function rebalanceWithSteps(tree, out) {
    let guard = 0;
    while (guard++ < 64) {
      recompute(tree.root);
      const z = deepestUnbalanced(tree.root);
      if (!z) break;
      const kind = addBalanceCheck(tree, z, out);
      if (kind === "LL") addRotationStep(tree, z, "right", out, kind);
      else if (kind === "RR") addRotationStep(tree, z, "left", out, kind);
      else if (kind === "LR") {
        addRotationStep(tree, z.left, "left", out, kind + " 第一步");
        addRotationStep(tree, z, "right", out, kind + " 第二步");
      } else if (kind === "RL") {
        addRotationStep(tree, z.right, "right", out, kind + " 第一步");
        addRotationStep(tree, z, "left", out, kind + " 第二步");
      }
    }
    if (guard >= 64) throw new Error("AVL 调整未能收敛。");
  }

  function ancestorIds(node) {
    const ids = [];
    let current = node;
    while (current) { ids.push(current.id); current = current.parent; }
    return ids;
  }

  function addFinalStep(tree, out, mode, operation, target, found) {
    const state = serialize(tree, { target: target, completed: true });
    const validation = validateState(state, mode === "avl");
    addStep(out, tree, {
      atom: mode + "-complete",
      phase: "complete",
      title: operation === "search" ? (found ? "查找成功" : "查找失败") : "操作完成",
      explanation: operation === "search" ? (found ? "目标关键字位于高亮结点，树未改变。" : "搜索到空指针，目标不存在。") : (mode === "avl" ? "BST 有序性和 AVL 高度平衡均已恢复。" : "BST 中序有序性成立。"),
      formula: operation === "search" ? (found ? "found(" + target + ")" : "not found(" + target + ")") : "inorder = " + inorderKeys(state).join(", "),
      invariant: mode === "avl" ? "所有结点满足左小右大，且 |BF|≤1。" : "所有结点满足左子树关键字 < 根 < 右子树关键字。",
      look: anchor("复核完整树和最终中序序列。", state.nodes.map(function (node) { return node.id; }), state.edges.map(function (edge) { return edge.id; }), []),
      decision: anchor(mode === "avl" ? "逐结点检查有序性、父子链接、高度和 BF。" : "逐结点检查有序性和父子链接。", state.nodes.map(function (node) { return node.id; }), [], []),
      result: anchor(validation.valid ? "全部结构断言成立。" : "结构断言失败：" + validation.issues.join("；"), state.nodes.map(function (node) { return node.id; }), [], []),
      state: state,
      pseudocodeLine: 8
    });
  }

  function buildSteps(config) {
    const mode = config.mode;
    const operation = config.operation;
    const values = config.values.slice();
    const target = config.target;
    if (!MODES.includes(mode)) throw new Error("未知搜索树模式。");
    if (!OPERATIONS.includes(operation)) throw new Error("未知操作类型。");
    if (operation === "insert" && values.includes(target)) throw new Error("待插入关键字已存在。");
    const tree = buildInitial(values, mode);
    const out = [];
    addStep(out, tree, {
      atom: mode + "-initialize",
      phase: "initialize",
      title: mode === "avl" ? "建立初始 AVL 树" : "建立初始二叉搜索树",
      explanation: "完整树在每一步都保留；当前操作为" + ({ search: "查找", insert: "插入", delete: "删除" })[operation] + "关键字 " + target + "。",
      formula: "target = " + target,
      invariant: mode === "avl" ? "初始结构同时满足 BST 有序性与 AVL 平衡。" : "初始结构满足 BST 有序性。",
      look: anchor("先确认根、左右子树与目标关键字。", tree.root ? [tree.root.id] : [], [], []),
      decision: anchor("后续所有路径选择都由关键字比较决定。", tree.root ? [tree.root.id] : [], [], []),
      result: anchor("从根开始执行操作。", tree.root ? [tree.root.id] : [], [], []),
      transient: { currentId: tree.root && tree.root.id, target: target },
      pseudocodeLine: 0
    });
    const search = searchWithSteps(tree, target, out, operation, operation === "search" || operation === "delete");
    if (operation === "search") {
      addFinalStep(tree, out, mode, operation, target, search.found);
      return out;
    }
    if (operation === "insert") {
      const inserted = insertionStep(tree, target, search.parent, out, mode);
      if (mode === "avl") {
        ancestorIds(inserted.parent).forEach(function (id) {
          const node = tree.nodes.get(id);
          if (node && Math.abs(balance(node)) <= 1) addBalanceCheck(tree, node, out);
        });
        rebalanceWithSteps(tree, out);
      }
      addFinalStep(tree, out, mode, operation, target, true);
      return out;
    }
    if (!search.found) {
      addFinalStep(tree, out, mode, operation, target, false);
      return out;
    }
    addDeleteStructureStep(tree, search.node, out, mode);
    if (mode === "avl") {
      const allByDepth = serialize(tree).nodes.slice().sort(function (a, b) { return a.height - b.height || a.key - b.key; });
      allByDepth.forEach(function (item) {
        const node = tree.nodes.get(item.id);
        if (node && Math.abs(balance(node)) <= 1) addBalanceCheck(tree, node, out);
      });
      rebalanceWithSteps(tree, out);
    }
    addFinalStep(tree, out, mode, operation, target, true);
    return out;
  }

  function stateMap(state) { return new Map((state.nodes || []).map(function (node) { return [node.id, node]; })); }

  function inorderKeys(state) {
    const map = stateMap(state);
    const result = [];
    const visited = new Set();
    function visit(id) {
      if (!id || visited.has(id)) return;
      visited.add(id);
      const node = map.get(id);
      if (!node) return;
      visit(node.leftId);
      result.push(node.key);
      visit(node.rightId);
    }
    visit(state.rootId);
    return result;
  }

  function validateState(state, requireAvl) {
    const issues = [];
    const map = stateMap(state);
    if (!state.rootId) return { valid: state.nodes.length === 0, bst: true, parentLinks: true, heights: true, avl: true, issues: state.nodes.length ? ["空根仍有结点"] : [] };
    const root = map.get(state.rootId);
    if (!root) issues.push("根结点不存在");
    if (root && root.parentId !== null) issues.push("根结点仍有父结点");
    const visited = new Set();
    let parentLinks = true;
    let heights = true;
    let avl = true;
    function walk(id, min, max, parentId) {
      if (!id) return 0;
      const node = map.get(id);
      if (!node) { issues.push("引用了不存在的结点 " + id); return 0; }
      if (visited.has(id)) { issues.push("检测到环或重复孩子 " + id); return 0; }
      visited.add(id);
      if (!(node.key > min && node.key < max)) issues.push("关键字 " + node.key + " 违反 BST 范围");
      if (node.parentId !== parentId) { parentLinks = false; issues.push("结点 " + node.key + " 的父链接不一致"); }
      const lh = walk(node.leftId, min, node.key, id);
      const rh = walk(node.rightId, node.key, max, id);
      const expected = Math.max(lh, rh) + 1;
      if (node.height !== expected || node.balance !== lh - rh) { heights = false; issues.push("结点 " + node.key + " 的高度或 BF 错误"); }
      if (Math.abs(lh - rh) > 1) avl = false;
      return expected;
    }
    walk(state.rootId, -Infinity, Infinity, null);
    if (visited.size !== state.nodes.length) issues.push("存在从根不可达的结点");
    const sorted = inorderKeys(state);
    if (sorted.some(function (key, index) { return index > 0 && key <= sorted[index - 1]; })) issues.push("中序序列不严格递增");
    if (requireAvl && !avl) issues.push("存在 |BF|>1 的结点");
    return { valid: issues.length === 0, bst: !issues.some(function (issue) { return issue.includes("BST") || issue.includes("中序"); }), parentLinks: parentLinks, heights: heights, avl: avl, issues: issues };
  }

  function parseValues(text) {
    const parts = String(text || "").trim().split(/[，,\s]+/u).filter(Boolean);
    if (!parts.length) return [];
    if (parts.length > MAX_ITEMS) throw new Error("初始树最多包含 " + MAX_ITEMS + " 个关键字。");
    const values = parts.map(Number);
    if (values.some(function (value) { return !Number.isSafeInteger(value) || value < -999 || value > 999; })) throw new Error("关键字必须是 −999～999 的整数。");
    if (new Set(values).size !== values.length) throw new Error("搜索树实验不接受重复关键字。");
    return values;
  }

  function parseTarget(value) {
    const target = Number(String(value).trim());
    if (!Number.isSafeInteger(target) || target < -999 || target > 999) throw new Error("目标必须是 −999～999 的整数。");
    return target;
  }

  function normalizeConfig(input) {
    const config = {
      mode: input.mode,
      operation: input.operation,
      values: Array.isArray(input.values) ? input.values.slice() : parseValues(input.values),
      target: typeof input.target === "number" ? input.target : parseTarget(input.target)
    };
    if (!MODES.includes(config.mode)) throw new Error("请选择 BST 或 AVL 模式。");
    if (!OPERATIONS.includes(config.operation)) throw new Error("请选择查找、插入或删除。");
    if (config.values.length > MAX_ITEMS) throw new Error("初始树最多包含 " + MAX_ITEMS + " 个关键字。");
    if (new Set(config.values).size !== config.values.length) throw new Error("搜索树实验不接受重复关键字。");
    config.values.forEach(function (value) {
      if (!Number.isSafeInteger(value) || value < -999 || value > 999) throw new Error("关键字必须是 −999～999 的整数。");
    });
    if (!Number.isSafeInteger(config.target) || config.target < -999 || config.target > 999) throw new Error("目标必须是 −999～999 的整数。");
    return config;
  }

  function buildScenario(input) {
    const config = normalizeConfig(input);
    const steps = buildSteps(config);
    return { config: config, steps: steps, finalState: clone(steps[steps.length - 1].state) };
  }

  function getPseudocode(mode, operation) {
    const common = [
      "从根开始比较目标与当前关键字",
      "小于则走左孩子，大于则走右孩子，相等则命中"
    ];
    if (operation === "search") return common.concat(["到达目标则成功，到达空指针则失败"]);
    if (operation === "insert") return common.concat(["把新结点接到唯一空位置", mode === "avl" ? "沿祖先向上更新高度并在首个失衡处旋转" : "保持中序序列严格递增"]);
    return common.concat(["叶结点直接删；单孩子由孩子顶替；双孩子选择中序后继", mode === "avl" ? "继续向根检查并恢复每个结点的高度平衡" : "重新连接后保持中序序列严格递增"]);
  }

  function selfTest() {
    const issues = [];
    Object.entries(PRESETS).forEach(function (entry) {
      try {
        const scenario = buildScenario(entry[1]);
        const validation = validateState(scenario.finalState, entry[1].mode === "avl");
        if (!validation.valid) issues.push(entry[0] + "：" + validation.issues.join("；"));
      } catch (error) { issues.push(entry[0] + "：" + error.message); }
    });
    return { valid: issues.length === 0, issues: issues };
  }

  return {
    MODES: MODES,
    OPERATIONS: OPERATIONS,
    MAX_ITEMS: MAX_ITEMS,
    PRESETS: PRESETS,
    nodeId: nodeId,
    edgeId: edgeId,
    fieldId: fieldId,
    parseValues: parseValues,
    parseTarget: parseTarget,
    normalizeConfig: normalizeConfig,
    buildScenario: buildScenario,
    validateState: validateState,
    inorderKeys: inorderKeys,
    getPseudocode: getPseudocode,
    selfTest: selfTest
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/search-tree-model.js");
