(function attachHuffmanModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HuffmanModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createHuffmanModel() {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const PRESETS = [
    { id: "classic", label: "经典频次：5, 9, 12, 13, 16, 45", input: "A:5, B:9, C:12, D:13, E:16, F:45" },
    { id: "ties", label: "相同权值：5, 5, 8, 8, 14", input: "A:5, B:5, C:8, D:8, E:14" },
    { id: "small", label: "四符号：2, 3, 7, 9", input: "A:2, B:3, C:7, D:9" }
  ];

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function parseInput(text) {
    const entries = String(text || "").split(/[,，;；\s]+/).filter(Boolean).map((token, index) => {
      const match = token.match(/^([^:：]+)[:：](\d+)$/);
      if (!match) throw new Error(`第 ${index + 1} 项必须写成“符号:正整数”`);
      return { symbol: match[1].trim(), weight: Number(match[2]) };
    });
    if (entries.length < 2 || entries.length > 8) throw new Error("请输入 2～8 个符号及其权值");
    const symbols = new Set(entries.map(item => item.symbol));
    if (symbols.size !== entries.length) throw new Error("符号不能重复");
    if (entries.some(item => !Number.isSafeInteger(item.weight) || item.weight <= 0 || item.weight > 999)) throw new Error("权值必须是 1～999 的整数");
    return entries;
  }
  function leafId(index, symbol) { return `huff-leaf:${index}:${symbol}`; }
  function edgeId(parentId, childId, bit) { return `huff-edge:${parentId}:${bit}:${childId}`; }
  function codeId(nodeId) { return `huff-code:${nodeId}`; }
  function rootOrder(state) {
    return [...state.roots].sort((leftId, rightId) => {
      const left = state.nodes.find(node => node.id === leftId);
      const right = state.nodes.find(node => node.id === rightId);
      return left.weight - right.weight || left.order - right.order || left.id.localeCompare(right.id);
    });
  }
  function anchor(text, refs) {
    return { text, refs: {
      nodes: refs?.nodes || [], edges: refs?.edges || [], roots: refs?.roots || [], codes: refs?.codes || []
    } };
  }
  function action(look, decision, result) { return { look, decision, result }; }
  function pushStep(steps, state, spec, mutate) {
    const beforeState = clone(state);
    if (mutate) mutate(state);
    state.roots = rootOrder(state);
    const afterState = clone(state);
    steps.push({
      id: `huff-step:${steps.length + 1}`,
      atom: spec.atom,
      title: spec.title,
      formula: spec.formula || "",
      codeLine: spec.codeLine || 1,
      beforeState,
      state: afterState,
      action: spec.action,
      motions: spec.motions || []
    });
  }
  function findNode(state, id) { return state.nodes.find(node => node.id === id); }
  function initialState(entries) {
    const nodes = entries.map((item, index) => ({
      id: leafId(index, item.symbol), symbol: item.symbol, weight: item.weight,
      order: index, leftId: null, rightId: null, parentId: null, leaf: true, createdRound: 0
    }));
    return { nodes, roots: nodes.map(node => node.id), selectedIds: [], codes: {}, mergeCost: 0, round: 0, complete: false, codingId: null };
  }
  function assignCodes(state, rootId) {
    const codes = {};
    function visit(id, prefix) {
      const node = findNode(state, id);
      if (!node) return;
      if (node.leaf) { codes[id] = prefix || "0"; return; }
      visit(node.leftId, `${prefix}0`);
      visit(node.rightId, `${prefix}1`);
    }
    visit(rootId, "");
    return codes;
  }
  function leafDepths(state, rootId) {
    const depths = {};
    function visit(id, depth) {
      const node = findNode(state, id);
      if (!node) return;
      if (node.leaf) { depths[id] = depth; return; }
      visit(node.leftId, depth + 1);
      visit(node.rightId, depth + 1);
    }
    visit(rootId, 0);
    return depths;
  }

  function buildScenario(input) {
    const entries = Array.isArray(input) ? input : parseInput(input);
    const state = initialState(entries);
    state.roots = rootOrder(state);
    const steps = [];
    pushStep(steps, state, {
      atom: "initialize", title: "建立单结点树森林", formula: `森林大小=${entries.length}`, codeLine: 1,
      action: action(
        anchor("观察每个符号及其频次；它们目前都是彼此独立的单结点树。", { nodes: state.nodes.map(node => node.id), roots: state.roots }),
        anchor("哈夫曼构造只比较当前各树根的权值，不比较字符本身。", { roots: state.roots }),
        anchor("按根权值稳定排序森林，准备选择最小两棵。", { roots: state.roots })
      )
    });

    let round = 0;
    while (state.roots.length > 1) {
      round += 1;
      const ordered = rootOrder(state);
      const leftId = ordered[0];
      const rightId = ordered[1];
      const left = findNode(state, leftId);
      const right = findNode(state, rightId);
      pushStep(steps, state, {
        atom: "select-two", title: `第 ${round} 轮选择最小两棵`, formula: `${left.weight} ≤ ${right.weight} ≤ 其余根权`, codeLine: 2,
        action: action(
          anchor("从当前森林根序列的最左侧观察最小两个权值。", { nodes: [leftId, rightId], roots: ordered }),
          anchor(`当前最小两棵根权为 ${left.weight} 和 ${right.weight}；新生成的权值也必须在下一轮重新参与比较。`, { nodes: [leftId, rightId] }),
          anchor(`选中 ${left.weight} 与 ${right.weight}，本轮只合并这两棵树。`, { nodes: [leftId, rightId], roots: [leftId, rightId] })
        )
      }, current => { current.selectedIds = [leftId, rightId]; current.round = round; });

      const parentId = `huff-merge:${round}`;
      const parentWeight = left.weight + right.weight;
      pushStep(steps, state, {
        atom: "merge-two", title: `合并为权值 ${parentWeight} 的新树`, formula: `${left.weight}+${right.weight}=${parentWeight}`, codeLine: 3,
        action: action(
          anchor("同时观察两棵被选树及它们完整的已构造子树。", { nodes: [leftId, rightId] }),
          anchor("新根权值必须等于两根之和；左分支记 0、右分支记 1。", { nodes: [leftId, rightId], edges: [edgeId(parentId, leftId, 0), edgeId(parentId, rightId, 1)] }),
          anchor(`创建新根 ${parentWeight}，把两棵树接为左右子树，并将合并代价累加 ${parentWeight}。`, { nodes: [parentId, leftId, rightId], edges: [edgeId(parentId, leftId, 0), edgeId(parentId, rightId, 1)] })
        ),
        motions: [
          { type: "merge-tree", objectId: leftId, targetId: parentId },
          { type: "merge-tree", objectId: rightId, targetId: parentId }
        ]
      }, current => {
        current.nodes.push({
          id: parentId, symbol: null, weight: parentWeight, order: entries.length + round - 1,
          leftId, rightId, parentId: null, leaf: false, createdRound: round
        });
        findNode(current, leftId).parentId = parentId;
        findNode(current, rightId).parentId = parentId;
        current.roots = current.roots.filter(id => id !== leftId && id !== rightId).concat(parentId);
        current.selectedIds = [parentId];
        current.mergeCost += parentWeight;
      });
    }

    const rootId = state.roots[0];
    const allCodes = assignCodes(state, rootId);
    const leafIds = state.nodes.filter(node => node.leaf).map(node => node.id).sort((a, b) => findNode(state, a).order - findNode(state, b).order);
    leafIds.forEach(id => {
      const node = findNode(state, id);
      const code = allCodes[id];
      const pathEdges = [];
      let cursor = id;
      while (findNode(state, cursor)?.parentId) {
        const parent = findNode(state, findNode(state, cursor).parentId);
        pathEdges.unshift(edgeId(parent.id, cursor, parent.leftId === cursor ? 0 : 1));
        cursor = parent.id;
      }
      pushStep(steps, state, {
        atom: "assign-code", title: `生成 ${node.symbol} 的码字`, formula: `${node.symbol}=${code}`, codeLine: 4,
        action: action(
          anchor(`从根沿路径追踪到叶结点 ${node.symbol}(${node.weight})。`, { nodes: [rootId, id], edges: pathEdges }),
          anchor("左边记 0、右边记 1；只有叶结点对应字符，保证任一码字都不是另一编码的前缀。", { nodes: [id], edges: pathEdges }),
          anchor(`把沿途比特连接为 ${code}，写入 ${node.symbol} 的编码表。`, { nodes: [id], edges: pathEdges, codes: [codeId(id)] })
        ),
        motions: [{ type: "trace-code", objectId: codeId(id), path: pathEdges, targetId: id }]
      }, current => { current.codingId = id; current.codes[id] = code; });
    });

    const depths = leafDepths(state, rootId);
    const wpl = leafIds.reduce((sum, id) => sum + findNode(state, id).weight * depths[id], 0);
    pushStep(steps, state, {
      atom: "complete", title: "核对 WPL 与前缀编码", formula: `WPL=${wpl}=合并值之和`, codeLine: 5,
      action: action(
        anchor("观察所有叶权、深度、码长以及每轮合并值。", { nodes: leafIds, codes: leafIds.map(codeId) }),
        anchor("叶深等于码长；Σ(权值×叶深)应等于所有内部结点权值之和。", { nodes: state.nodes.map(node => node.id) }),
        anchor(`得到完整哈夫曼树与 ${leafIds.length} 个前缀码，WPL=${wpl}。`, { nodes: [rootId], codes: leafIds.map(codeId) })
      )
    }, current => { current.complete = true; current.selectedIds = []; current.codingId = null; });

    return { entries: clone(entries), steps, rootId, finalState: clone(state), codes: allCodes, depths, wpl };
  }

  function validateTree(state) {
    const issues = [];
    const map = new Map(state.nodes.map(node => [node.id, node]));
    if (state.roots.length !== 1) issues.push("最终森林没有收敛为一棵树");
    state.nodes.forEach(node => {
      if (node.leaf) {
        if (node.leftId || node.rightId) issues.push(`${node.symbol} 叶结点含有孩子`);
      } else {
        const left = map.get(node.leftId);
        const right = map.get(node.rightId);
        if (!left || !right) issues.push(`${node.id} 缺少两个孩子`);
        else if (node.weight !== left.weight + right.weight) issues.push(`${node.id} 权值不等于孩子权值之和`);
      }
    });
    return { valid: issues.length === 0, issues };
  }

  return { ACTION_STAGES, PRESETS, parseInput, buildScenario, validateTree, edgeId, codeId, rootOrder, assignCodes, leafDepths };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/huffman-model.js");
