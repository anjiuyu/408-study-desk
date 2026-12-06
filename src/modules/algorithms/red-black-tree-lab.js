(function attachRedBlackTreeLab(root, factory) {
  const scene = root && root.BinaryTreeScene || (typeof require === "function" ? require("./binary-tree-scene.js") : null);
  const api = factory(scene);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.RedBlackTreeLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRedBlackTreeLab(BinaryTreeScene) {
  "use strict";

  const RED = "red";
  const BLACK = "black";
  const ACTION_STAGES = ["look", "decision", "result"];
  const MAX_ITEMS = 15;
  const PRESETS = {
    "insert-mixed": { operation: "insert", values: [11, 2, 14, 1, 7, 15, 5, 8], target: 4 },
    "insert-line": { operation: "insert", values: [30, 10], target: 20 },
    "delete-double-black": { operation: "delete", values: [10, 20, 30, 25, 40, 50], target: 10 },
    "delete-near-red": { operation: "delete", values: [11, 2, 14, 1, 7, 15, 5, 8, 4], target: 1 }
  };
  const INSERT_CODE = [
    "按二叉排序树规则查找 NIL 插入位置",
    "插入红结点；若为根则染黑，若父黑则结束",
    "父红且叔红：父、叔染黑，祖父染红，冲突上移",
    "父红、叔黑且为内侧折线：先旋转父结点",
    "转成外侧直线后：父黑、祖父红，旋转祖父",
    "最后保证根结点为黑"
  ];
  const DELETE_CODE = [
    "查找目标；有两个孩子时找到右子树最小后继",
    "按 BST 规则移除或移位，记住实际移除结点的原颜色",
    "移除红结点直接结束；黑结点由替代位置补偿",
    "替代位置也为黑时，标记临时“双黑”并检查兄弟",
    "兄弟红：旋转父结点，转化为兄弟黑的情形",
    "兄弟黑且两侄全黑：兄弟染红，双黑被吸收或向上移",
    "近侄红、远侄黑：旋转兄弟，转化为远侄红",
    "远侄红：重新着色并旋转父结点，局部消除双黑"
  ];

  let mounted = false;
  let steps = [];
  let stepIndex = 0;
  let actionStage = "look";
  let timer = null;
  let autoPlaying = false;
  let renderRun = 0;

  function createTree() {
    const nil = { id: "nil", key: null, color: BLACK, left: null, right: null, parent: null, nil: true };
    nil.left = nil;
    nil.right = nil;
    nil.parent = nil;
    return { root: nil, nil: nil, nextId: 1 };
  }

  function createNode(tree, key) {
    return {
      id: "n" + tree.nextId++,
      key: key,
      color: RED,
      left: tree.nil,
      right: tree.nil,
      parent: tree.nil,
      nil: false
    };
  }

  function colorOf(tree, node) {
    return !node || node === tree.nil ? BLACK : node.color;
  }

  function edgeId(parentId, childId) {
    return parentId && childId ? parentId + "->" + childId : "";
  }

  function leftRotate(tree, x) {
    const y = x.right;
    if (y === tree.nil) throw new Error("左旋要求右孩子为真实结点。");
    x.right = y.left;
    if (y.left !== tree.nil) y.left.parent = x;
    y.parent = x.parent;
    if (x.parent === tree.nil) tree.root = y;
    else if (x === x.parent.left) x.parent.left = y;
    else x.parent.right = y;
    y.left = x;
    x.parent = y;
  }

  function rightRotate(tree, y) {
    const x = y.left;
    if (x === tree.nil) throw new Error("右旋要求左孩子为真实结点。");
    y.left = x.right;
    if (x.right !== tree.nil) x.right.parent = y;
    x.parent = y.parent;
    if (y.parent === tree.nil) tree.root = x;
    else if (y === y.parent.right) y.parent.right = x;
    else y.parent.left = x;
    x.right = y;
    y.parent = x;
  }

  function transplant(tree, u, v) {
    if (u.parent === tree.nil) tree.root = v;
    else if (u === u.parent.left) u.parent.left = v;
    else u.parent.right = v;
    v.parent = u.parent;
  }

  function minimum(tree, node) {
    let current = node;
    while (current.left !== tree.nil) current = current.left;
    return current;
  }

  function findNode(tree, key) {
    let current = tree.root;
    while (current !== tree.nil) {
      if (key === current.key) return current;
      current = key < current.key ? current.left : current.right;
    }
    return tree.nil;
  }

  function insertSilent(tree, key) {
    let parent = tree.nil;
    let current = tree.root;
    while (current !== tree.nil) {
      parent = current;
      if (key === current.key) throw new Error("红黑树示例不接受重复关键字 " + key + "。");
      current = key < current.key ? current.left : current.right;
    }
    let node = createNode(tree, key);
    node.parent = parent;
    if (parent === tree.nil) tree.root = node;
    else if (key < parent.key) parent.left = node;
    else parent.right = node;
    while (node.parent.color === RED) {
      if (node.parent === node.parent.parent.left) {
        let uncle = node.parent.parent.right;
        if (uncle.color === RED) {
          node.parent.color = BLACK;
          uncle.color = BLACK;
          node.parent.parent.color = RED;
          node = node.parent.parent;
        } else {
          if (node === node.parent.right) {
            node = node.parent;
            leftRotate(tree, node);
          }
          node.parent.color = BLACK;
          node.parent.parent.color = RED;
          rightRotate(tree, node.parent.parent);
        }
      } else {
        let uncle = node.parent.parent.left;
        if (uncle.color === RED) {
          node.parent.color = BLACK;
          uncle.color = BLACK;
          node.parent.parent.color = RED;
          node = node.parent.parent;
        } else {
          if (node === node.parent.left) {
            node = node.parent;
            rightRotate(tree, node);
          }
          node.parent.color = BLACK;
          node.parent.parent.color = RED;
          leftRotate(tree, node.parent.parent);
        }
      }
    }
    tree.root.color = BLACK;
    tree.root.parent = tree.nil;
    return node;
  }

  function serializeTree(tree, transient) {
    const nodes = [];
    const visit = function (node) {
      if (node === tree.nil) return;
      nodes.push({
        id: node.id,
        key: node.key,
        color: node.color,
        parentId: node.parent === tree.nil ? null : node.parent.id,
        leftId: node.left === tree.nil ? null : node.left.id,
        rightId: node.right === tree.nil ? null : node.right.id
      });
      visit(node.left);
      visit(node.right);
    };
    visit(tree.root);
    return {
      rootId: tree.root === tree.nil ? null : tree.root.id,
      nodes: nodes,
      transient: transient ? JSON.parse(JSON.stringify(transient)) : null
    };
  }

  function parseKeyList(text, options) {
    const allowEmpty = Boolean(options && options.allowEmpty);
    const source = String(text || "").trim();
    if (!source && allowEmpty) return [];
    const parts = source.split(/[，,\s]+/u).filter(Boolean);
    if (!parts.length) throw new Error("请至少输入一个整数。");
    if (parts.length > MAX_ITEMS) throw new Error("初始树最多显示 " + MAX_ITEMS + " 个关键字。");
    const values = parts.map(Number);
    if (values.some(function (value) { return !Number.isSafeInteger(value); })) throw new Error("关键字必须是安全整数。");
    if (new Set(values).size !== values.length) throw new Error("红黑树示例要求关键字互不相同。");
    return values;
  }

  function stateNodeMap(state) {
    return new Map((state.nodes || []).map(function (node) { return [node.id, node]; }));
  }

  function inorderKeys(state) {
    const map = stateNodeMap(state);
    const keys = [];
    const visit = function (id) {
      if (!id) return;
      const node = map.get(id);
      if (!node) return;
      visit(node.leftId);
      keys.push(node.key);
      visit(node.rightId);
    };
    visit(state.rootId);
    return keys;
  }

  function validateSerializedState(state) {
    const map = stateNodeMap(state);
    const issues = [];
    if (!state.rootId) {
      return { valid: true, bst: true, rootBlack: true, redRule: true, blackHeight: true, parentLinks: true, height: 0, blackHeightValue: 1, issues: [] };
    }
    const root = map.get(state.rootId);
    if (!root) issues.push("根结点不存在");
    const visited = new Set();
    let bst = true;
    let redRule = true;
    let parentLinks = true;
    let height = 0;
    const walk = function (id, lower, upper, expectedParent, depth) {
      if (!id) return 1;
      const node = map.get(id);
      if (!node) {
        issues.push("引用了不存在的结点 " + id);
        parentLinks = false;
        return 1;
      }
      if (visited.has(id)) {
        issues.push("存在环或重复可达结点 " + id);
        parentLinks = false;
        return 1;
      }
      visited.add(id);
      height = Math.max(height, depth);
      if (!(node.key > lower && node.key < upper)) bst = false;
      if (node.parentId !== expectedParent) parentLinks = false;
      if (![RED, BLACK].includes(node.color)) issues.push("非法颜色 " + node.color);
      const left = node.leftId ? map.get(node.leftId) : null;
      const right = node.rightId ? map.get(node.rightId) : null;
      if (node.color === RED && ((left && left.color === RED) || (right && right.color === RED))) redRule = false;
      const leftHeight = walk(node.leftId, lower, node.key, id, depth + 1);
      const rightHeight = walk(node.rightId, node.key, upper, id, depth + 1);
      if (leftHeight !== rightHeight) return Number.NaN;
      return leftHeight + (node.color === BLACK ? 1 : 0);
    };
    const blackHeightValue = walk(state.rootId, -Infinity, Infinity, null, 1);
    if (visited.size !== map.size) issues.push("存在不可达结点");
    const rootBlack = Boolean(root && root.color === BLACK);
    const blackHeight = Number.isFinite(blackHeightValue);
    if (!bst) issues.push("不满足二叉排序树次序");
    if (!rootBlack) issues.push("根结点不是黑色");
    if (!redRule) issues.push("存在连续红结点");
    if (!blackHeight) issues.push("根到 NIL 的黑高不一致");
    if (!parentLinks) issues.push("父子指针不一致");
    return {
      valid: bst && rootBlack && redRule && blackHeight && parentLinks && issues.length === 0,
      bst: bst,
      rootBlack: rootBlack,
      redRule: redRule,
      blackHeight: blackHeight,
      parentLinks: parentLinks,
      height: height,
      blackHeightValue: blackHeight ? blackHeightValue : null,
      issues: issues
    };
  }

  function actionPart(text, nodeIds, edgeIds) {
    return { text: text, nodeIds: (nodeIds || []).filter(Boolean), edgeIds: (edgeIds || []).filter(Boolean) };
  }

  function addStep(stepsOut, tree, options) {
    const state = options.state || serializeTree(tree, options.transient);
    const report = validateSerializedState(state);
    stepsOut.push({
      operation: options.operation,
      phase: options.phase,
      caseId: options.caseId || "",
      formula: options.formula || "",
      message: options.message,
      codeLine: options.codeLine || 1,
      state: state,
      beforeState: options.beforeState || null,
      stable: Boolean(options.stable),
      report: report,
      roles: options.roles || {},
      nilMarkers: options.nilMarkers || [],
      mutation: options.mutation || null,
      entryFromId: options.entryFromId || null,
      action: {
        look: actionPart(options.look, options.lookNodes, options.lookEdges),
        decision: actionPart(options.decision, options.decisionNodes, options.decisionEdges),
        result: actionPart(options.result, options.resultNodes, options.resultEdges)
      }
    });
  }

  function nilMarker(parent, side, label) {
    if (!parent || parent.nil) return null;
    return { id: "nil:" + parent.id + ":" + side, parentId: parent.id, side: side, label: label || "NIL" };
  }

  function transientRedRed(node) {
    return node && !node.nil && node.parent && !node.parent.nil && node.color === RED && node.parent.color === RED
      ? { type: "red-red", nodeId: node.id, parentId: node.parent.id }
      : null;
  }

  function buildInsertSteps(tree, key) {
    const output = [];
    addStep(output, tree, {
      operation: "insert", phase: "确认初始树", codeLine: 1, stable: true,
      formula: "insert(" + key + ")", message: "完整初始红黑树保持可见，先按二叉排序树次序寻找关键字 " + key + " 的 NIL 插入位置。",
      look: "从根结点开始，沿关键字比较结果向左或向右。",
      decision: "每次判断目标关键字小于还是大于当前结点。",
      result: "到达第一个 NIL 时确定新结点的父结点和方向。",
      lookNodes: tree.root === tree.nil ? [] : [tree.root.id]
    });
    let parent = tree.nil;
    let current = tree.root;
    while (current !== tree.nil) {
      const next = key < current.key ? current.left : current.right;
      if (key === current.key) throw new Error("关键字 " + key + " 已存在，不能重复插入。");
      const nextMarker = next === tree.nil ? nilMarker(current, key < current.key ? "left" : "right", "插入位置 NIL") : null;
      const nextId = next === tree.nil ? nextMarker.id : next.id;
      addStep(output, tree, {
        operation: "insert", phase: "沿 BST 路径查找", codeLine: 1,
        formula: key + (key < current.key ? " < " : " > ") + current.key,
        message: "比较 " + key + " 与 " + current.key + "，沿" + (key < current.key ? "左" : "右") + "孩子继续。",
        look: "看当前比较结点 " + current.key + " 与目标 " + key + "。",
        decision: key < current.key ? "目标更小，应进入左子树。" : "目标更大，应进入右子树。",
        result: next === tree.nil ? "下一位置是黑色 NIL，查找结束。" : "沿高亮父子边移动到结点 " + next.key + "。",
        lookNodes: [current.id], decisionNodes: [current.id], resultNodes: [current.id, nextId],
        resultEdges: next === tree.nil ? [] : [edgeId(current.id, next.id)],
        nilMarkers: nextMarker ? [nextMarker] : []
      });
      parent = current;
      current = next;
    }
    const beforeInsert = serializeTree(tree);
    const node = createNode(tree, key);
    node.parent = parent;
    if (parent === tree.nil) tree.root = node;
    else if (key < parent.key) parent.left = node;
    else parent.right = node;
    const attachEdge = parent === tree.nil ? "" : edgeId(parent.id, node.id);
    addStep(output, tree, {
      operation: "insert", phase: "插入红结点", caseId: "insert-red", codeLine: 2,
      formula: key + " → RED", beforeState: beforeInsert, transient: transientRedRed(node),
      mutation: { type: "insert", nodeIds: [node.id], edgeIds: [attachEdge] },
      entryFromId: parent === tree.nil ? null : parent.id,
      message: "把 " + key + " 插到 BST 位置并先染红。红色不增加路径黑高，但可能与红父结点冲突。",
      look: parent === tree.nil ? "初始树为空，观察根位置。" : "观察父结点 " + parent.key + " 的空孩子位置。",
      decision: "若新结点直接染黑，会让该方向黑高增加；因此先染红。",
      result: "结点 " + key + " 已插入为红色，接着检查根颜色与连续红。",
      lookNodes: parent === tree.nil ? [] : [parent.id],
      decisionNodes: parent === tree.nil ? [] : [parent.id],
      resultNodes: [node.id, parent === tree.nil ? null : parent.id],
      resultEdges: [attachEdge],
      roles: Object.assign({}, parent === tree.nil ? {} : { [parent.id]: "父" }, { [node.id]: "新结点" })
    });

    let focus = node;
    while (focus.parent.color === RED) {
      const parentNode = focus.parent;
      const grand = parentNode.parent;
      const parentIsLeft = parentNode === grand.left;
      const uncle = parentIsLeft ? grand.right : grand.left;
      const uncleSide = parentIsLeft ? "right" : "left";
      const uncleMarker = uncle === tree.nil ? nilMarker(grand, uncleSide, "叔 NIL（黑）") : null;
      const uncleRef = uncle === tree.nil ? uncleMarker.id : uncle.id;
      addStep(output, tree, {
        operation: "insert", phase: "检查父、叔与祖父", caseId: "inspect-insert-family", codeLine: 3,
        transient: transientRedRed(focus),
        formula: "父=红，叔=" + (uncle.color === RED ? "红" : "黑"),
        message: "新结点与父结点连续为红；叔结点颜色决定是先变色，还是进入旋转。",
        look: "同时看新结点、红色父结点、叔结点和祖父结点。",
        decision: uncle.color === RED ? "叔为红：局部有两个红孩子，可先变色并把冲突上移。" : "叔为黑（NIL 也按黑处理）：必须用旋转消除连续红。",
        result: uncle.color === RED ? "进入叔红变色情形。" : "继续判断当前结点是内侧折线还是外侧直线。",
        lookNodes: [focus.id, parentNode.id, grand.id, uncleRef],
        decisionNodes: [parentNode.id, uncleRef, grand.id],
        resultNodes: [focus.id, parentNode.id, grand.id, uncleRef],
        nilMarkers: uncleMarker ? [uncleMarker] : [],
        roles: { [focus.id]: "当前", [parentNode.id]: "父", [grand.id]: "祖父", [uncleRef]: "叔" }
      });
      if (uncle.color === RED) {
        const before = serializeTree(tree, transientRedRed(focus));
        parentNode.color = BLACK;
        uncle.color = BLACK;
        grand.color = RED;
        focus = grand;
        addStep(output, tree, {
          operation: "insert", phase: "叔红：变色并上移", caseId: "insert-uncle-red", codeLine: 3,
          beforeState: before, transient: transientRedRed(focus),
          formula: "父、叔→黑；祖父→红",
          mutation: { type: "recolor", nodeIds: [parentNode.id, uncle.id, grand.id], edgeIds: [] },
          message: "父和叔染黑补回下方黑高，祖父染红保持经过祖父的总黑高不变；若祖父又与红父冲突，就继续向上。",
          look: "看父、叔、祖父三者的原颜色。",
          decision: "父、叔同为红，变色可在不改变各路径黑高的前提下消除本层连续红。",
          result: "父、叔已变黑，祖父变红；把祖父作为新的当前结点。",
          lookNodes: [parentNode.id, uncle.id, grand.id],
          decisionNodes: [parentNode.id, uncle.id, grand.id],
          resultNodes: [parentNode.id, uncle.id, grand.id],
          roles: { [parentNode.id]: "父→黑", [uncle.id]: "叔→黑", [grand.id]: "冲突上移" }
        });
        continue;
      }

      const inner = parentIsLeft ? focus === parentNode.right : focus === parentNode.left;
      if (inner) {
        const before = serializeTree(tree, transientRedRed(focus));
        const pivot = parentNode;
        if (parentIsLeft) leftRotate(tree, pivot);
        else rightRotate(tree, pivot);
        focus = pivot;
        const newParent = focus.parent;
        addStep(output, tree, {
          operation: "insert", phase: "内侧折线：先旋转父结点", caseId: "insert-inner", codeLine: 4,
          beforeState: before, transient: transientRedRed(focus),
          formula: parentIsLeft ? "LR：左旋父" : "RL：右旋父",
          mutation: { type: parentIsLeft ? "rotate-left" : "rotate-right", nodeIds: [pivot.id, newParent.id], edgeIds: [] },
          message: "内侧折线不直接旋转祖父；先围绕父结点旋转，把它变成外侧直线。",
          look: "观察当前结点位于父结点的内侧孩子位置。",
          decision: "折线路径需要先拉直，才能在下一步用一次祖父旋转同时恢复颜色和结构。",
          result: "父子位置已经交换，局部转成外侧直线。",
          lookNodes: [pivot.id, newParent.id, grand.id],
          decisionNodes: [pivot.id, newParent.id, grand.id],
          resultNodes: [pivot.id, newParent.id, grand.id],
          roles: { [focus.id]: "外侧子", [newParent.id]: "父", [grand.id]: "祖父" }
        });
      }

      const fixedParent = focus.parent;
      const fixedGrand = fixedParent.parent;
      const beforeOuter = serializeTree(tree, transientRedRed(focus));
      fixedParent.color = BLACK;
      fixedGrand.color = RED;
      const rotateRight = fixedParent === fixedGrand.left;
      if (rotateRight) rightRotate(tree, fixedGrand);
      else leftRotate(tree, fixedGrand);
      addStep(output, tree, {
        operation: "insert", phase: "外侧直线：变色并旋转祖父", caseId: "insert-outer", codeLine: 5,
        beforeState: beforeOuter,
        formula: rotateRight ? "LL：右旋祖父" : "RR：左旋祖父",
        mutation: { type: rotateRight ? "rotate-right" : "rotate-left", nodeIds: [focus.id, fixedParent.id, fixedGrand.id], edgeIds: [] },
        message: "父染黑、祖父染红，再旋转祖父。中序次序不变，而连续红被消除，局部黑高重新一致。",
        look: "看已经形成的外侧三结点直线。",
        decision: "把中间关键字提升为黑色局部根，可以让两侧各经过同样数量的黑结点。",
        result: "旋转完成；原父结点成为黑色局部根，原祖父下沉为红色孩子。",
        lookNodes: [focus.id, fixedParent.id, fixedGrand.id],
        decisionNodes: [fixedParent.id, fixedGrand.id],
        resultNodes: [focus.id, fixedParent.id, fixedGrand.id],
        roles: { [fixedParent.id]: "局部根", [fixedGrand.id]: "下沉" }
      });
      break;
    }
    if (tree.root !== tree.nil && tree.root.color !== BLACK) {
      const beforeRoot = serializeTree(tree, { type: "root-red", nodeId: tree.root.id });
      tree.root.color = BLACK;
      addStep(output, tree, {
        operation: "insert", phase: "根结点归黑", caseId: "insert-root-black", codeLine: 6,
        beforeState: beforeRoot, stable: true,
        formula: "root → BLACK",
        mutation: { type: "recolor", nodeIds: [tree.root.id], edgeIds: [] },
        message: "根结点最终必须为黑。给根补黑不会造成路径间黑高差，因为所有根到 NIL 的路径都同时经过它。",
        look: "观察当前根结点颜色。",
        decision: "根为红只违反根颜色约定；所有路径都共同经过根。",
        result: "根已染黑，五条性质全部恢复。",
        lookNodes: [tree.root.id], decisionNodes: [tree.root.id], resultNodes: [tree.root.id]
      });
    }
    tree.root.parent = tree.nil;
    addStep(output, tree, {
      operation: "insert", phase: "插入完成", caseId: "insert-complete", codeLine: 6, stable: true,
      formula: "性质恢复 · O(log n)",
      message: "插入结束：BST 中序次序、根黑、无连续红和各路径黑高一致。",
      look: "沿完整树复核关键字顺序与颜色。",
      decision: "所有稳定不变量是否同时成立。",
      result: "关键字 " + key + " 已插入，树高仍为 O(log n)。",
      lookNodes: tree.root === tree.nil ? [] : [tree.root.id],
      decisionNodes: tree.root === tree.nil ? [] : [tree.root.id],
      resultNodes: tree.root === tree.nil ? [] : [tree.root.id]
    });
    return output;
  }

  function extraBlack(tree, node, side) {
    if (node !== tree.nil) return { type: "double-black", nodeId: node.id };
    const parent = node.parent;
    return {
      type: "double-black",
      nodeId: null,
      parentId: parent === tree.nil ? null : parent.id,
      side: side || "root"
    };
  }

  function buildDeleteSteps(tree, key) {
    const output = [];
    addStep(output, tree, {
      operation: "delete", phase: "确认初始树", codeLine: 1, stable: true,
      formula: "delete(" + key + ")", message: "先按 BST 次序定位要删除的关键字；完整树和所有未参与结点保持可见。",
      look: "从根开始寻找关键字 " + key + "。",
      decision: "目标更小时走左子树，更大时走右子树。",
      result: "找到目标后，再判断它有几个真实孩子。",
      lookNodes: tree.root === tree.nil ? [] : [tree.root.id]
    });
    let z = tree.root;
    while (z !== tree.nil && z.key !== key) {
      const next = key < z.key ? z.left : z.right;
      addStep(output, tree, {
        operation: "delete", phase: "沿 BST 路径查找", codeLine: 1,
        formula: key + (key < z.key ? " < " : " > ") + z.key,
        message: "比较目标 " + key + " 与结点 " + z.key + "，继续进入" + (key < z.key ? "左" : "右") + "子树。",
        look: "看当前结点 " + z.key + "。",
        decision: key < z.key ? "目标更小，沿左孩子。" : "目标更大，沿右孩子。",
        result: next === tree.nil ? "下一位置是 NIL，目标不存在。" : "移动到结点 " + next.key + "。",
        lookNodes: [z.id], decisionNodes: [z.id], resultNodes: next === tree.nil ? [z.id] : [z.id, next.id],
        resultEdges: next === tree.nil ? [] : [edgeId(z.id, next.id)]
      });
      z = next;
    }
    if (z === tree.nil) throw new Error("初始树中不存在关键字 " + key + "，无法删除。");
    addStep(output, tree, {
      operation: "delete", phase: "确定实际移除位置", codeLine: 1,
      formula: "z = " + z.key,
      message: "已找到目标结点 " + z.key + "。若它有两个真实孩子，要用右子树最小后继接替。",
      look: "观察目标的左、右孩子。",
      decision: z.left !== tree.nil && z.right !== tree.nil ? "目标有两个孩子，需要寻找后继 y。" : "目标至多一个真实孩子，可以直接由该孩子接替。",
      result: z.left !== tree.nil && z.right !== tree.nil ? "沿右子树持续向左找到后继。" : "记录实际移除结点的颜色并准备移植。",
      lookNodes: [z.id, z.left === tree.nil ? null : z.left.id, z.right === tree.nil ? null : z.right.id],
      decisionNodes: [z.id], resultNodes: [z.id],
      roles: { [z.id]: "删除目标 z" }
    });

    let y = z;
    let yOriginalColor = y.color;
    let x = tree.nil;
    let xSide = "root";
    const beforeRemoval = serializeTree(tree);
    if (z.left === tree.nil) {
      x = z.right;
      xSide = z.parent === tree.nil ? "root" : (z === z.parent.left ? "left" : "right");
      transplant(tree, z, z.right);
    } else if (z.right === tree.nil) {
      x = z.left;
      xSide = z.parent === tree.nil ? "root" : (z === z.parent.left ? "left" : "right");
      transplant(tree, z, z.left);
    } else {
      y = minimum(tree, z.right);
      yOriginalColor = y.color;
      x = y.right;
      if (y.parent === z) {
        x.parent = y;
        xSide = "right";
      } else {
        xSide = y === y.parent.left ? "left" : "right";
        transplant(tree, y, y.right);
        y.right = z.right;
        y.right.parent = y;
      }
      transplant(tree, z, y);
      y.left = z.left;
      y.left.parent = y;
      y.color = z.color;
    }
    const afterRemovalTransient = yOriginalColor === BLACK && colorOf(tree, x) === BLACK && x !== tree.root
      ? extraBlack(tree, x, xSide)
      : null;
    addStep(output, tree, {
      operation: "delete", phase: "按 BST 规则移除或移位", caseId: "delete-structural", codeLine: 2,
      beforeState: beforeRemoval, transient: afterRemovalTransient,
      formula: "实际移除 y=" + y.key + "（原色" + (yOriginalColor === RED ? "红" : "黑") + "）",
      mutation: { type: z === y ? "remove" : "successor-transplant", nodeIds: [z.id, y.id, x === tree.nil ? null : x.id], edgeIds: [] },
      message: z === y
        ? "目标至多一个真实孩子，直接由替代位置 x 接上。是否需要颜色修复取决于被移除结点的原颜色。"
        : "后继 " + y.key + " 移到目标位置；真正从原位置拿走的是后继 y，因此修复依据是 y 的原颜色。",
      look: "区分用户要删的 z、实际从原位置移除的 y 与替代位置 x。",
      decision: yOriginalColor === RED ? "实际移除红结点，不减少任何路径黑高。" : "实际移除黑结点，需要检查替代位置能否补回黑色。",
      result: yOriginalColor === RED ? "结构删除完成，无需双黑修复。" : "结构已经接好，继续检查 x 的颜色。",
      lookNodes: [z.id, y.id, x === tree.nil ? null : x.id],
      decisionNodes: [y.id, x === tree.nil ? null : x.id],
      resultNodes: [y.id, x === tree.nil ? null : x.id],
      roles: { [z.id]: "目标 z", [y.id]: "实际移除 y", [x === tree.nil ? "" : x.id]: "替代 x" }
    });

    if (yOriginalColor === RED) {
      addStep(output, tree, {
        operation: "delete", phase: "删除完成", caseId: "delete-red-complete", codeLine: 3, stable: true,
        formula: "移除红结点 → 黑高不变",
        message: "被实际移除的是红结点，所有路径黑结点数不变，直接结束。",
        look: "复核删除位置到各 NIL 的黑结点数。",
        decision: "没有路径损失黑结点。",
        result: "红黑性质保持，删除完成。",
        lookNodes: tree.root === tree.nil ? [] : [tree.root.id],
        decisionNodes: tree.root === tree.nil ? [] : [tree.root.id],
        resultNodes: tree.root === tree.nil ? [] : [tree.root.id]
      });
      return output;
    }

    if (x !== tree.nil && x.color === RED) {
      const beforeRecolor = serializeTree(tree);
      x.color = BLACK;
      addStep(output, tree, {
        operation: "delete", phase: "红色替代结点补黑", caseId: "delete-red-child", codeLine: 3,
        beforeState: beforeRecolor, stable: true,
        formula: x.key + "：RED → BLACK",
        mutation: { type: "recolor", nodeIds: [x.id], edgeIds: [] },
        message: "实际移除一个黑结点，但红色替代结点染黑后，恰好补回缺少的黑色。",
        look: "观察替代结点 x 的红色。",
        decision: "把 x 染黑会让经过该位置的路径重新增加一个黑结点。",
        result: "黑高恢复，删除完成。",
        lookNodes: [x.id], decisionNodes: [x.id], resultNodes: [x.id]
      });
      return output;
    }

    if (x === tree.root) {
      if (x !== tree.nil) x.color = BLACK;
      addStep(output, tree, {
        operation: "delete", phase: "双黑到达根", caseId: "delete-root", codeLine: 3, stable: true,
        formula: "额外黑在根处消除",
        message: "替代位置已经是根；移除额外黑不会造成不同路径间的黑高差。",
        look: "观察根位置。",
        decision: "所有根到 NIL 的路径共同从这里开始。",
        result: "去掉额外黑，删除完成。",
        lookNodes: x === tree.nil ? [] : [x.id],
        decisionNodes: x === tree.nil ? [] : [x.id],
        resultNodes: x === tree.nil ? [] : [x.id]
      });
      return output;
    }

    let extra = extraBlack(tree, x, xSide);
    addStep(output, tree, {
      operation: "delete", phase: "标记临时双黑", caseId: "delete-double-black", codeLine: 4,
      transient: extra,
      formula: "x = BLACK + BLACK",
      message: "实际移除黑结点且替代位置也是黑/NIL，该方向少了一个黑色；用“双黑”暂记黑高亏损。",
      look: "定位替代位置 x；若它是空孩子，就看带“+黑”的 NIL 标记。",
      decision: "原始黑高已不一致，但把额外黑计入 x 后可继续局部推理。",
      result: "接下来围绕 x 的兄弟和两个侄结点选择修复分支。",
      lookNodes: [extra.nodeId || (extra.parentId ? "nil:" + extra.parentId + ":" + extra.side : null)],
      decisionNodes: [extra.nodeId || (extra.parentId ? "nil:" + extra.parentId + ":" + extra.side : null)],
      resultNodes: [extra.nodeId || (extra.parentId ? "nil:" + extra.parentId + ":" + extra.side : null)],
      nilMarkers: !extra.nodeId && extra.parentId ? [{ id: "nil:" + extra.parentId + ":" + extra.side, parentId: extra.parentId, side: extra.side, label: "NIL + 黑" }] : []
    });

    while (x !== tree.root && colorOf(tree, x) === BLACK) {
      const parent = x === tree.nil ? x.parent : x.parent;
      const isLeft = x === tree.nil ? xSide === "left" : x === parent.left;
      let sibling = isLeft ? parent.right : parent.left;
      if (sibling === tree.nil) {
        const beforeMove = serializeTree(tree, extra);
        x = parent;
        xSide = x.parent === tree.nil ? "root" : (x === x.parent.left ? "left" : "right");
        extra = extraBlack(tree, x, xSide);
        addStep(output, tree, {
          operation: "delete", phase: "双黑向上移动", caseId: "delete-empty-sibling", codeLine: 6,
          beforeState: beforeMove, transient: extra,
          formula: "兄弟=NIL，双黑上移",
          mutation: { type: "move-extra-black", nodeIds: [parent.id], edgeIds: [] },
          message: "兄弟为黑色 NIL，没有可借用的红结点，只能把黑高亏损上移到父结点。",
          look: "观察双黑位置、父结点与 NIL 兄弟。",
          decision: "兄弟侧没有额外黑色可借。",
          result: "双黑移到父结点，继续向上检查。",
          lookNodes: [parent.id], decisionNodes: [parent.id], resultNodes: [parent.id]
        });
        continue;
      }

      const near = isLeft ? sibling.left : sibling.right;
      const far = isLeft ? sibling.right : sibling.left;
      addStep(output, tree, {
        operation: "delete", phase: "检查兄弟与近、远侄", caseId: "inspect-delete-family", codeLine: 4,
        transient: extra,
        formula: "兄弟=" + (sibling.color === RED ? "红" : "黑") + "，近侄=" + (colorOf(tree, near) === RED ? "红" : "黑") + "，远侄=" + (colorOf(tree, far) === RED ? "红" : "黑"),
        message: "以双黑 x 为参照：同侧孩子是近侄，外侧孩子是远侄；兄弟及侄结点颜色决定修复方式。",
        look: "同时看 x、父、兄弟、近侄和远侄。",
        decision: sibling.color === RED ? "兄弟红，先旋转父结点转换成兄弟黑。" : (colorOf(tree, near) === BLACK && colorOf(tree, far) === BLACK ? "兄弟和两侄全黑，只能变色并处理父结点。" : (colorOf(tree, far) === BLACK ? "近侄红、远侄黑，先旋转兄弟。" : "远侄红，可在局部一次消除双黑。")),
        result: "进入对应颜色分支。",
        lookNodes: [parent.id, sibling.id, near === tree.nil ? null : near.id, far === tree.nil ? null : far.id, extra.nodeId],
        decisionNodes: [sibling.id, near === tree.nil ? null : near.id, far === tree.nil ? null : far.id],
        resultNodes: [parent.id, sibling.id, near === tree.nil ? null : near.id, far === tree.nil ? null : far.id],
        roles: { [parent.id]: "父", [sibling.id]: "兄弟", [near === tree.nil ? "" : near.id]: "近侄", [far === tree.nil ? "" : far.id]: "远侄" }
      });

      if (sibling.color === RED) {
        const beforeSiblingRed = serializeTree(tree, extra);
        sibling.color = BLACK;
        parent.color = RED;
        if (isLeft) leftRotate(tree, parent);
        else rightRotate(tree, parent);
        sibling = isLeft ? parent.right : parent.left;
        extra = extraBlack(tree, x, xSide);
        addStep(output, tree, {
          operation: "delete", phase: "兄弟红：旋转转换", caseId: "delete-sibling-red", codeLine: 5,
          beforeState: beforeSiblingRed, transient: extra,
          formula: isLeft ? "兄弟黑、父红；左旋父" : "兄弟黑、父红；右旋父",
          mutation: { type: isLeft ? "rotate-left" : "rotate-right", nodeIds: [parent.id, sibling.id], edgeIds: [] },
          message: "红兄弟不能直接提供黑高。先让兄弟变黑、父变红并旋转，把问题转换为黑兄弟情形；双黑位置不变。",
          look: "看红兄弟与父结点。",
          decision: "旋转后会得到一个新的黑兄弟，便于继续套用后续分支。",
          result: "父结点已经旋转下沉，双黑仍留在原位置，重新检查新兄弟。",
          lookNodes: [parent.id, sibling.id], decisionNodes: [parent.id, sibling.id], resultNodes: [parent.id, sibling.id]
        });
      }

      sibling = isLeft ? parent.right : parent.left;
      let nearNow = isLeft ? sibling.left : sibling.right;
      let farNow = isLeft ? sibling.right : sibling.left;
      if (colorOf(tree, nearNow) === BLACK && colorOf(tree, farNow) === BLACK) {
        const beforeAllBlack = serializeTree(tree, extra);
        sibling.color = RED;
        const parentWasRed = parent.color === RED;
        x = parent;
        xSide = x.parent === tree.nil ? "root" : (x === x.parent.left ? "left" : "right");
        extra = parentWasRed ? null : extraBlack(tree, x, xSide);
        if (parentWasRed) x.color = BLACK;
        addStep(output, tree, {
          operation: "delete", phase: parentWasRed ? "两侄全黑：父吸收双黑" : "两侄全黑：双黑向上",
          caseId: parentWasRed ? "delete-parent-red-absorbs" : "delete-push-up", codeLine: 6,
          beforeState: beforeAllBlack, transient: extra,
          formula: parentWasRed ? "兄弟→红，父→黑" : "兄弟→红，双黑移到父",
          mutation: { type: parentWasRed ? "recolor" : "move-extra-black", nodeIds: [parent.id, sibling.id], edgeIds: [] },
          message: parentWasRed
            ? "兄弟染红会让兄弟侧少一个黑；父结点原本为红，染黑即可同时补偿双黑侧，局部结束。"
            : "兄弟与两侄全黑，兄弟染红后两侧同时少一个黑，把原来的亏损上移到父结点。",
          look: "观察黑兄弟及两个黑侄结点。",
          decision: parentWasRed ? "红父可以直接染黑吸收额外黑。" : "父也为黑，局部没有可借颜色，双黑必须上移。",
          result: parentWasRed ? "父染黑、兄弟染红，双黑消除。" : "兄弟染红，父结点成为新的双黑位置。",
          lookNodes: [parent.id, sibling.id], decisionNodes: [parent.id, sibling.id], resultNodes: [parent.id, sibling.id]
        });
        if (parentWasRed) break;
        continue;
      }

      if (colorOf(tree, farNow) === BLACK) {
        const beforeNear = serializeTree(tree, extra);
        if (nearNow !== tree.nil) nearNow.color = BLACK;
        sibling.color = RED;
        if (isLeft) rightRotate(tree, sibling);
        else leftRotate(tree, sibling);
        sibling = isLeft ? parent.right : parent.left;
        extra = extraBlack(tree, x, xSide);
        addStep(output, tree, {
          operation: "delete", phase: "近侄红：旋转兄弟", caseId: "delete-near-red", codeLine: 7,
          beforeState: beforeNear, transient: extra,
          formula: isLeft ? "近侄黑、兄弟红；右旋兄弟" : "近侄黑、兄弟红；左旋兄弟",
          mutation: { type: isLeft ? "rotate-right" : "rotate-left", nodeIds: [sibling.id, nearNow === tree.nil ? null : nearNow.id], edgeIds: [] },
          message: "近侄红而远侄黑时，先围绕兄弟旋转，把红色移动到远侄方向；双黑位置仍不变。",
          look: "看黑兄弟、红近侄和黑远侄。",
          decision: "最终消除双黑需要远侄为红，因此先转换局部形状。",
          result: "旋转兄弟后，问题已转化为远侄红情形。",
          lookNodes: [sibling.id, nearNow === tree.nil ? null : nearNow.id],
          decisionNodes: [sibling.id, nearNow === tree.nil ? null : nearNow.id],
          resultNodes: [sibling.id, nearNow === tree.nil ? null : nearNow.id]
        });
      }

      sibling = isLeft ? parent.right : parent.left;
      farNow = isLeft ? sibling.right : sibling.left;
      const beforeFar = serializeTree(tree, extra);
      sibling.color = parent.color;
      parent.color = BLACK;
      if (farNow !== tree.nil) farNow.color = BLACK;
      if (isLeft) leftRotate(tree, parent);
      else rightRotate(tree, parent);
      x = tree.root;
      extra = null;
      addStep(output, tree, {
        operation: "delete", phase: "远侄红：旋转并消除双黑", caseId: "delete-far-red", codeLine: 8,
        beforeState: beforeFar, stable: true,
        formula: isLeft ? "兄弟继承父色；左旋父" : "兄弟继承父色；右旋父",
        mutation: { type: isLeft ? "rotate-left" : "rotate-right", nodeIds: [parent.id, sibling.id, farNow === tree.nil ? null : farNow.id], edgeIds: [] },
        message: "兄弟继承父色、父与远侄染黑，再旋转父结点。双黑侧和兄弟侧各获得相同黑高，亏损在局部消除。",
        look: "看父、黑兄弟与红远侄。",
        decision: "远侄的红色可以在旋转后染黑，为外侧路径补一个黑结点。",
        result: "旋转和变色完成，双黑消失。",
        lookNodes: [parent.id, sibling.id, farNow === tree.nil ? null : farNow.id],
        decisionNodes: [parent.id, sibling.id, farNow === tree.nil ? null : farNow.id],
        resultNodes: [parent.id, sibling.id, farNow === tree.nil ? null : farNow.id]
      });
      break;
    }

    if (x !== tree.nil) x.color = BLACK;
    if (tree.root !== tree.nil) {
      tree.root.color = BLACK;
      tree.root.parent = tree.nil;
    }
    addStep(output, tree, {
      operation: "delete", phase: "删除完成", caseId: "delete-complete", codeLine: 8, stable: true,
      formula: "性质恢复 · O(log n)",
      message: "删除结束：双黑已消除，BST 次序、根颜色、连续红约束与各路径黑高全部恢复。",
      look: "沿完整树复核结构和颜色。",
      decision: "最终状态必须再次满足所有红黑树性质。",
      result: "关键字 " + key + " 已删除，树高仍为 O(log n)。",
      lookNodes: tree.root === tree.nil ? [] : [tree.root.id],
      decisionNodes: tree.root === tree.nil ? [] : [tree.root.id],
      resultNodes: tree.root === tree.nil ? [] : [tree.root.id]
    });
    return output;
  }

  function buildOperationSteps(initialValues, operation, target) {
    if (!["insert", "delete"].includes(operation)) throw new Error("操作必须是 insert 或 delete。");
    if (!Number.isSafeInteger(target)) throw new Error("操作关键字必须是安全整数。");
    if (initialValues.length > MAX_ITEMS) throw new Error("初始树最多显示 " + MAX_ITEMS + " 个关键字。");
    if (new Set(initialValues).size !== initialValues.length) throw new Error("初始关键字不能重复。");
    const tree = createTree();
    initialValues.forEach(function (value) {
      if (!Number.isSafeInteger(value)) throw new Error("关键字必须是安全整数。");
      insertSilent(tree, value);
    });
    const initialReport = validateSerializedState(serializeTree(tree));
    if (!initialReport.valid) throw new Error("初始红黑树构造失败：" + initialReport.issues.join("；"));
    if (operation === "insert") {
      if (findNode(tree, target) !== tree.nil) throw new Error("关键字 " + target + " 已存在，不能重复插入。");
      return buildInsertSteps(tree, target);
    }
    if (findNode(tree, target) === tree.nil) throw new Error("初始树中不存在关键字 " + target + "，无法删除。");
    return buildDeleteSteps(tree, target);
  }

  function layoutState(state) {
    return BinaryTreeScene.layoutState(state, { xMin: 80, xMax: 920, yStart: 72, yGap: 116, minHeight: 280, bottomPadding: 93, maxSlotGap: 160 });
  }

  function svgElement(name, attributes) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes || {}).forEach(function (entry) { element.setAttribute(entry[0], String(entry[1])); });
    return element;
  }

  function stateForStage(step) {
    return actionStage === "result" ? step.state : (step.beforeState || step.state);
  }

  function stagePart(step) {
    return step.action[actionStage];
  }

  function nilPosition(marker, layout) {
    const parent = layout.positions.get(marker.parentId);
    if (!parent) return { x: 500, y: layout.height - 50 };
    const direction = marker.side === "left" ? -1 : marker.side === "right" ? 1 : 0;
    return { x: parent.x + direction * 58, y: parent.y + 86 };
  }

  function renderTree(step, options) {
    const svg = document.getElementById("rbTree");
    const state = stateForStage(step);
    const layout = layoutState(state);
    const beforeLayout = step.beforeState ? layoutState(step.beforeState) : null;
    const active = stagePart(step);
    const activeNodes = new Set(active.nodeIds);
    const activeEdges = new Set(active.edgeIds);
    const extra = state.transient && state.transient.type === "double-black" ? state.transient : null;
    const height = Math.max(layout.height, 300);
    svg.dataset.renderRun = String(options?.runId || renderRun);
    svg.setAttribute("viewBox", "0 0 1000 " + height);
    svg.replaceChildren();
    const title = svgElement("title");
    title.textContent = "红黑树" + (step.operation === "insert" ? "插入" : "删除") + "，第 " + (stepIndex + 1) + " 步：" + step.phase;
    const desc = svgElement("desc");
    desc.textContent = step.message;
    svg.append(title, desc);

    state.nodes.forEach(function (node) {
      if (!node.parentId) return;
      const parent = layout.positions.get(node.parentId);
      const child = layout.positions.get(node.id);
      const id = edgeId(node.parentId, node.id);
      svg.append(svgElement("line", {
        x1: parent.x, y1: parent.y, x2: child.x, y2: child.y,
        class: "rb-edge " + (activeEdges.has(id) ? "is-" + actionStage : ""),
        "data-rb-edge": id
      }));
    });

    (step.nilMarkers || []).forEach(function (marker) {
      if (layout.positions.has(marker.parentId)) {
        const parent = layout.positions.get(marker.parentId);
        const position = nilPosition(marker, layout);
        svg.append(svgElement("line", {
          x1: parent.x, y1: parent.y, x2: position.x, y2: position.y,
          class: "rb-edge is-nil " + (activeNodes.has(marker.id) ? "is-" + actionStage : "")
        }));
      }
    });

    state.nodes.forEach(function (node) {
      const position = layout.positions.get(node.id);
      const classes = ["rb-node", "is-" + node.color];
      if (activeNodes.has(node.id)) classes.push("is-" + actionStage);
      if (extra && extra.nodeId === node.id) classes.push("is-double-black");
      const group = svgElement("g", {
        class: classes.join(" "),
        transform: "translate(" + position.x + " " + position.y + ")",
        "data-rb-node": node.id,
        "aria-label": "关键字 " + node.key + "，" + (node.color === RED ? "红结点" : "黑结点")
      });
      group.append(svgElement("circle", { r: 34 }));
      const value = svgElement("text", { x: 0, y: 7, "text-anchor": "middle", class: "rb-node-value" });
      value.textContent = String(node.key);
      const color = svgElement("text", { x: 0, y: 55, "text-anchor": "middle", class: "rb-node-color" });
      color.textContent = node.color === RED ? "红 R" : "黑 B";
      group.append(value, color);
      const role = step.roles[node.id];
      if (role) {
        const roleText = svgElement("text", { x: 0, y: -49, "text-anchor": "middle", class: "rb-node-role" });
        roleText.textContent = role;
        group.append(roleText);
      }
      if (options && options.animate && step.beforeState && actionStage === "result" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        let from = beforeLayout.positions.get(node.id);
        if (!from && step.entryFromId) from = beforeLayout.positions.get(step.entryFromId);
        if (from && (from.x !== position.x || from.y !== position.y)) {
          group.append(svgElement("animateTransform", {
            attributeName: "transform", type: "translate",
            from: from.x + " " + from.y, to: position.x + " " + position.y,
            dur: "720ms", fill: "freeze", calcMode: "spline",
            keyTimes: "0;1", keySplines: ".22 .75 .25 1"
          }));
        }
      }
      svg.append(group);
    });

    (step.nilMarkers || []).forEach(function (marker) {
      const position = nilPosition(marker, layout);
      const group = svgElement("g", {
        class: "rb-nil-marker " + (activeNodes.has(marker.id) ? "is-" + actionStage : ""),
        transform: "translate(" + position.x + " " + position.y + ")",
        "data-rb-nil": marker.id
      });
      group.append(svgElement("rect", { x: -30, y: -15, width: 60, height: 30, rx: 8 }));
      const label = svgElement("text", { x: 0, y: 5, "text-anchor": "middle" });
      label.textContent = marker.label || "NIL";
      group.append(label);
      svg.append(group);
    });

    if (extra && !extra.nodeId && extra.parentId) {
      const marker = { id: "nil:" + extra.parentId + ":" + extra.side, parentId: extra.parentId, side: extra.side, label: "NIL + 黑" };
      if (!svg.querySelector('[data-rb-nil="' + marker.id + '"]')) {
        const position = nilPosition(marker, layout);
        const group = svgElement("g", {
          class: "rb-nil-marker is-double-black",
          transform: "translate(" + position.x + " " + position.y + ")",
          "data-rb-nil": marker.id
        });
        group.append(svgElement("rect", { x: -34, y: -17, width: 68, height: 34, rx: 9 }));
        const label = svgElement("text", { x: 0, y: 5, "text-anchor": "middle" });
        label.textContent = "NIL + 黑";
        group.append(label);
        svg.append(group);
      }
    }

    if (options && options.animate && step.beforeState && actionStage === "result" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const currentIds = new Set(state.nodes.map(function (node) { return node.id; }));
      step.beforeState.nodes.filter(function (node) { return !currentIds.has(node.id); }).forEach(function (node) {
        const from = beforeLayout.positions.get(node.id);
        if (!from) return;
        const ghost = svgElement("g", { class: "rb-removed-ghost", transform: "translate(" + from.x + " " + from.y + ")", "data-rb-node": node.id });
        ghost.append(svgElement("circle", { r: 34 }));
        const text = svgElement("text", { x: 0, y: 7, "text-anchor": "middle" });
        text.textContent = String(node.key);
        ghost.append(text);
        svg.append(ghost);
      });
    }
  }

  function renderInvariants(step) {
    const state = stateForStage(step);
    const report = validateSerializedState(state);
    const host = document.getElementById("rbInvariantStrip");
    const checks = [
      ["BST 有序", report.bst],
      ["根为黑", report.rootBlack],
      ["无连续红", report.redRule],
      ["黑高一致", report.blackHeight],
      ["父子指针", report.parentLinks]
    ];
    host.replaceChildren.apply(host, checks.map(function (check) {
      const item = document.createElement("span");
      const transient = !check[1] && state.transient;
      item.className = check[1] ? "is-pass" : transient ? "is-repairing" : "is-fail";
      item.textContent = check[0] + " · " + (check[1] ? "成立" : transient ? "修复中" : "异常");
      return item;
    }));
  }

  function renderPseudocode(step) {
    const host = document.getElementById("rbPseudocode");
    const lines = step.operation === "insert" ? INSERT_CODE : DELETE_CODE;
    if (host.dataset.operation !== step.operation) {
      host.dataset.operation = step.operation;
      host.replaceChildren.apply(host, lines.map(function (text, index) {
        const item = document.createElement("li");
        item.dataset.line = String(index + 1);
        item.textContent = text;
        return item;
      }));
    }
    host.querySelectorAll("li").forEach(function (item) {
      item.classList.toggle("is-current", Number(item.dataset.line) === step.codeLine);
    });
  }

  function setActionButton(buttonId, textId, part) {
    const button = document.getElementById(buttonId);
    document.getElementById(textId).textContent = part.text;
    button.dataset.nodes = part.nodeIds.join(",");
    button.dataset.edges = part.edgeIds.join(",");
  }

  function clearActionEmphasis() {
    document.querySelectorAll("#rbTree .is-explained").forEach(function (item) { item.classList.remove("is-explained"); });
  }

  function emphasizeAction(button) {
    clearActionEmphasis();
    String(button.dataset.nodes || "").split(",").filter(Boolean).forEach(function (id) {
      document.querySelector('#rbTree [data-rb-node="' + id + '"]')?.classList.add("is-explained");
      document.querySelector('#rbTree [data-rb-nil="' + id + '"]')?.classList.add("is-explained");
    });
    String(button.dataset.edges || "").split(",").filter(Boolean).forEach(function (id) {
      document.querySelector('#rbTree [data-rb-edge="' + id + '"]')?.classList.add("is-explained");
    });
  }

  function buttonIdForStage(stage) {
    return "rbAction" + stage.charAt(0).toUpperCase() + stage.slice(1);
  }

  function restoreActionEmphasis() {
    const hovered = document.querySelector("#rbActionLook:hover,#rbActionDecision:hover,#rbActionResult:hover");
    const focused = document.activeElement && document.activeElement.classList.contains("rb-action-item") ? document.activeElement : null;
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
    document.getElementById("rbActionSummary").textContent = step.message;
    setActionButton("rbActionLook", "rbActionLookText", step.action.look);
    setActionButton("rbActionDecision", "rbActionDecisionText", step.action.decision);
    setActionButton("rbActionResult", "rbActionResultText", step.action.result);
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
    document.getElementById("rbStepBadge").textContent = (stepIndex + 1) + " / " + steps.length;
    document.getElementById("rbStepPhase").textContent = step.phase;
    document.getElementById("rbStepFormula").textContent = step.formula;
    document.getElementById("rbPrevious").disabled = stepIndex === 0;
    document.getElementById("rbNext").disabled = stepIndex === steps.length - 1;
    document.getElementById("rbPlay").textContent = autoPlaying ? "暂停" : "自动播放";
  }

  function pause() {
    if (timer) clearTimeout(timer);
    timer = null;
    autoPlaying = false;
    if (mounted) document.getElementById("rbPlay").textContent = "自动播放";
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
        scheduleAutoAdvance(next === "result" && steps[stepIndex].beforeState ? 1350 : 1000);
        return;
      }
      if (stepIndex >= steps.length - 1) {
        pause();
        return;
      }
      stepIndex += 1;
      actionStage = "look";
      render({ animate: false });
      scheduleAutoAdvance(1000);
    }, delay || 1000);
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
    document.getElementById("rbOperation").value = preset.operation;
    document.getElementById("rbInitialValues").value = preset.values.join(", ");
    document.getElementById("rbTargetValue").value = String(preset.target);
    if (rebuildAfter) rebuild();
  }

  function rebuild() {
    pause();
    const error = document.getElementById("rbInputError");
    try {
      const values = parseKeyList(document.getElementById("rbInitialValues").value, { allowEmpty: true });
      const operation = document.getElementById("rbOperation").value;
      const target = Number(document.getElementById("rbTargetValue").value);
      steps = buildOperationSteps(values, operation, target);
      const finalReport = validateSerializedState(steps[steps.length - 1].state);
      if (!finalReport.valid) throw new Error("最终红黑树性质未恢复：" + finalReport.issues.join("；"));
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
    if (!document.getElementById("rbTree")) return;
    mounted = true;
    document.getElementById("rbBuild").addEventListener("click", rebuild);
    document.getElementById("rbPreset").addEventListener("change", function (event) { applyPreset(event.target.value, true); });
    document.getElementById("rbOperation").addEventListener("change", function () { document.getElementById("rbPreset").value = ""; });
    document.getElementById("rbPrevious").addEventListener("click", function () { move(-1); });
    document.getElementById("rbNext").addEventListener("click", function () { move(1); });
    document.getElementById("rbReset").addEventListener("click", function () {
      pause();
      stepIndex = 0;
      actionStage = "look";
      render({ animate: false });
    });
    document.getElementById("rbPlay").addEventListener("click", function () {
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
      scheduleAutoAdvance(1000);
    });
    ACTION_STAGES.forEach(function (stage) {
      const button = document.getElementById(buttonIdForStage(stage));
      button.addEventListener("mouseenter", function () { emphasizeAction(button); });
      button.addEventListener("mouseleave", restoreActionEmphasis);
      button.addEventListener("focus", function () { emphasizeAction(button); });
      button.addEventListener("blur", restoreActionEmphasis);
      button.addEventListener("click", function () {
        pause();
        setActionStage(stage, { animate: stage === "result" });
      });
    });
    applyPreset("insert-mixed", false);
    rebuild();
  }

  return {
    mount: mount,
    pause: pause,
    parseKeyList: parseKeyList,
    buildOperationSteps: buildOperationSteps,
    validateSerializedState: validateSerializedState,
    inorderKeys: inorderKeys,
    PRESETS: PRESETS,
    ACTION_STAGES: ACTION_STAGES,
    visualFamily: BinaryTreeScene.family,
    visualEngine: "BinaryTreeScene"
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/red-black-tree-lab.js");
