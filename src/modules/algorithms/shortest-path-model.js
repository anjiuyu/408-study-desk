(function attachShortestPathModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ShortestPathModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createShortestPathModel() {
  "use strict";

  const MODES = ["dijkstra", "floyd"];
  const REF_FIELDS = ["vertexIds", "edgeIds", "tableRowIds", "matrixCellIds", "fieldIds"];
  const FIELD_IDS = new Set(["distances", "predecessors", "settled", "current", "matrix", "via", "round", "result"]);
  const clone = value => JSON.parse(JSON.stringify(value));
  const compareText = (left, right) => String(left).localeCompare(String(right), "zh-CN");
  const vertexId = label => `sp:vertex:${label}`;
  const edgeId = (left, right) => `sp:edge:${left}->${right}`;
  const rowId = id => `sp:row:${id}`;
  const cellId = (from, to) => `sp:cell:${from}->${to}`;
  const pairKey = (from, to) => `${from}\u0000${to}`;
  const formatDistance = value => value === null ? "∞" : String(value);

  function normalizeRefs(refs = {}) {
    return Object.fromEntries(REF_FIELDS.map(field => [field, [...new Set(Array.isArray(refs[field]) ? refs[field].filter(Boolean) : [])]]));
  }

  function action(summary, lookText, lookRefs, decisionText, decisionRefs, resultText, resultRefs) {
    return {
      summary,
      look: { text: lookText, refs: normalizeRefs(lookRefs) },
      decision: { text: decisionText, refs: normalizeRefs(decisionRefs) },
      result: { text: resultText, refs: normalizeRefs(resultRefs) }
    };
  }

  function assertLabel(label) {
    if (!/^[A-Za-z0-9_\u4e00-\u9fff]{1,3}$/.test(label)) throw new Error(`顶点“${label}”格式无效；请使用 1～3 位字母、数字、下划线或汉字。`);
  }

  function parseDirectedGraph(input, options = {}) {
    const allowNegative = Boolean(options.allowNegative);
    const tokens = String(input ?? "").split(/[,;，；\n]+/).map(token => token.trim()).filter(Boolean);
    if (!tokens.length) throw new Error("请至少输入一个顶点或一条有向带权边，例如 A>B:4, A>C:2。");
    const labels = new Set();
    const byPair = new Map();
    tokens.forEach(token => {
      if (!token.includes(":")) {
        assertLabel(token);
        labels.add(token);
        return;
      }
      const match = token.match(/^\s*([^:>→]+?)\s*(?:>|→)\s*([^:]+?)\s*:\s*(-?\d+)\s*$/);
      if (!match) throw new Error(`“${token}”不是有效有向边；请写成 A>B:4。`);
      const left = match[1].trim();
      const right = match[2].trim();
      const weight = Number(match[3]);
      assertLabel(left);
      assertLabel(right);
      if (left === right) throw new Error(`当前实验不接受自环“${token}”。`);
      if (!Number.isSafeInteger(weight) || weight < -99 || weight > 999) throw new Error(`边“${token}”的权值须为 -99～999 的整数。`);
      if (!allowNegative && weight < 0) throw new Error("Dijkstra 要求所有边权非负；若要观察负边，请切换到 Floyd。");
      labels.add(left);
      labels.add(right);
      const key = pairKey(left, right);
      if (byPair.has(key)) throw new Error(`有向边 ${left}→${right} 重复出现。`);
      byPair.set(key, { id: edgeId(left, right), from: vertexId(left), to: vertexId(right), labels: [left, right], weight });
    });
    if (labels.size > 6) throw new Error("为保证完整图、距离表和 Floyd 矩阵同屏，顶点数暂限 6 个。");
    if (byPair.size > 20) throw new Error("为保证边权标签可读，当前实验台最多接受 20 条边。");
    const sortedLabels = [...labels].sort(compareText);
    const vertices = sortedLabels.map((label, index) => ({ id: vertexId(label), label, index }));
    const edges = [...byPair.values()].sort((left, right) => compareText(left.id, right.id));
    const outgoing = Object.fromEntries(vertices.map(vertex => [vertex.id, []]));
    edges.forEach(edge => outgoing[edge.from].push({ vertexId: edge.to, edgeId: edge.id, weight: edge.weight }));
    const labelById = new Map(vertices.map(vertex => [vertex.id, vertex.label]));
    Object.values(outgoing).forEach(list => list.sort((left, right) => compareText(labelById.get(left.vertexId), labelById.get(right.vertexId)) || left.weight - right.weight));
    return { directed: true, weighted: true, vertices, edges, outgoing };
  }

  function computeLayout(graph) {
    const positions = {};
    const count = graph.vertices.length;
    if (count === 1) {
      positions[graph.vertices[0].id] = { x: 315, y: 320 };
      return positions;
    }
    const radiusX = count <= 4 ? 205 : 230;
    const radiusY = count <= 4 ? 165 : 185;
    graph.vertices.forEach((vertex, index) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
      positions[vertex.id] = { x: Math.round(315 + radiusX * Math.cos(angle)), y: Math.round(320 + radiusY * Math.sin(angle)) };
    });
    return positions;
  }

  function withLayout(graph) {
    const positions = computeLayout(graph);
    return { ...graph, vertices: graph.vertices.map(vertex => ({ ...vertex, ...positions[vertex.id] })) };
  }

  function edgeBetween(graph, from, to) {
    return graph.edges.find(edge => edge.from === from && edge.to === to) || null;
  }

  function initialMatrix(graph) {
    const matrix = {};
    const next = {};
    graph.vertices.forEach(from => graph.vertices.forEach(to => {
      const key = pairKey(from.id, to.id);
      if (from.id === to.id) {
        matrix[key] = 0;
        next[key] = from.id;
      } else {
        const edge = edgeBetween(graph, from.id, to.id);
        matrix[key] = edge ? edge.weight : null;
        next[key] = edge ? to.id : null;
      }
    }));
    return { matrix, next };
  }

  function hasNegativeCycle(graph) {
    const { matrix } = initialMatrix(graph);
    const ids = graph.vertices.map(vertex => vertex.id);
    ids.forEach(k => ids.forEach(i => ids.forEach(j => {
      const ik = matrix[pairKey(i, k)];
      const kj = matrix[pairKey(k, j)];
      if (ik === null || kj === null) return;
      const key = pairKey(i, j);
      const candidate = ik + kj;
      if (matrix[key] === null || candidate < matrix[key]) matrix[key] = candidate;
    })));
    return ids.some(id => matrix[pairKey(id, id)] < 0);
  }

  function baseState(graph, mode, startId) {
    const matrixState = initialMatrix(graph);
    return {
      scene: mode,
      graph,
      startId,
      phase: "created",
      distanceByVertex: Object.fromEntries(graph.vertices.map(vertex => [vertex.id, vertex.id === startId ? 0 : null])),
      predecessorByVertex: Object.fromEntries(graph.vertices.map(vertex => [vertex.id, null])),
      settledIds: [],
      currentVertexId: null,
      currentEdgeId: null,
      matrix: matrixState.matrix,
      nextByPair: matrixState.next,
      kIndex: -1,
      currentTriple: null,
      updateCount: 0
    };
  }

  function buildShortestPathSteps(input, startLabel, mode) {
    if (!MODES.includes(mode)) throw new Error(`未知最短路算法“${mode}”。`);
    const graph = withLayout(parseDirectedGraph(input, { allowNegative: mode === "floyd" }));
    if (mode === "floyd" && hasNegativeCycle(graph)) throw new Error("图中存在负权环，最短路没有有限定义，Floyd 不能给出稳定结果。");
    const start = String(startLabel || "").trim();
    if (mode === "dijkstra") {
      assertLabel(start);
      if (!graph.vertices.some(vertex => vertex.label === start)) throw new Error(`起点“${start}”不在图中。`);
    }
    const startId = mode === "dijkstra" ? vertexId(start) : graph.vertices[0].id;
    const state = baseState(graph, mode, startId);
    const steps = [];

    function push(atom, before, after, actionData, motions = [], delta = {}) {
      steps.push({
        id: `sp:${mode}:${String(steps.length + 1).padStart(3, "0")}:${atom}`,
        atom,
        beforeState: clone(before),
        state: clone(after),
        action: actionData,
        motions: clone(motions),
        delta: { changedVertexIds: [], changedEdgeIds: [], changedTableRowIds: [], changedMatrixCellIds: [], changedFieldIds: [], ...clone(delta) }
      });
    }

    const beforeInitialize = clone(state);
    state.phase = "initialized";
    push(
      "initialize", beforeInitialize, state,
      action(
        "建立完整有向带权图和算法辅助结构。",
        "先核对全部顶点、边方向和边权；后续每一步都保留这张完整图。",
        { vertexIds: graph.vertices.map(vertex => vertex.id), edgeIds: graph.edges.map(edge => edge.id), fieldIds: ["current"] },
        mode === "dijkstra" ? "距离表记录从起点出发的当前上界，尚未确定的顶点保持 ∞。" : "矩阵 D 的直接边权是初值；没有直接边的位置先记为 ∞，主对角线为 0。",
        { fieldIds: [mode === "dijkstra" ? "distances" : "matrix"] },
        "初始化完成，尚未执行选点或中间顶点更新。",
        { fieldIds: ["result"] }
      ), [], { changedFieldIds: ["phase"] }
    );

    if (mode === "dijkstra") buildDijkstra();
    else buildFloyd();
    return steps;

    function buildDijkstra() {
      const ids = graph.vertices.map(vertex => vertex.id);
      while (true) {
        const candidates = ids.filter(id => !state.settledIds.includes(id) && state.distanceByVertex[id] !== null)
          .sort((left, right) => state.distanceByVertex[left] - state.distanceByVertex[right] || compareText(left, right));
        if (!candidates.length) break;
        const chosen = candidates[0];
        const beforeSelect = clone(state);
        state.phase = "settling";
        state.currentVertexId = chosen;
        state.settledIds.push(chosen);
        push(
          "dijkstra-select-min", beforeSelect, state,
          action(
            `从未确定顶点中选择距离最小的 ${labelOf(chosen)}。`,
            "比较所有未确定顶点的当前距离上界。",
            { tableRowIds: candidates.map(rowId), fieldIds: ["distances"] },
            `${labelOf(chosen)} 的当前距离 ${state.distanceByVertex[chosen]} 最小；非负边权保证以后绕行不会再降低它。`,
            { vertexIds: [chosen], tableRowIds: [rowId(chosen)], fieldIds: ["settled"] },
            `把 ${labelOf(chosen)} 加入已确定集合 S，并准备检查其出边。`,
            { vertexIds: [chosen], tableRowIds: [rowId(chosen)], fieldIds: ["settled", "current"] }
          ),
          [{ objectId: chosen, from: rowId(chosen), to: chosen, label: "最小距离顶点进入已确定集合" }],
          { changedVertexIds: [chosen], changedTableRowIds: [rowId(chosen)], changedFieldIds: ["settled", "current"] }
        );

        for (const neighbor of graph.outgoing[chosen]) {
          const edge = graph.edges.find(item => item.id === neighbor.edgeId);
          const beforeRelax = clone(state);
          state.phase = "relaxing";
          state.currentEdgeId = edge.id;
          const oldDistance = state.distanceByVertex[neighbor.vertexId];
          const candidate = state.distanceByVertex[chosen] + edge.weight;
          const improves = oldDistance === null || candidate < oldDistance;
          if (improves) {
            state.distanceByVertex[neighbor.vertexId] = candidate;
            state.predecessorByVertex[neighbor.vertexId] = chosen;
          }
          push(
            improves ? "dijkstra-relax-update" : "dijkstra-relax-keep", beforeRelax, state,
            action(
              `检查出边 ${edge.labels[0]}→${edge.labels[1]}，计算经过 ${edge.labels[0]} 的新路径。`,
              "同时读取当前顶点距离、边权和终点原距离。",
              { vertexIds: [edge.from, edge.to], edgeIds: [edge.id], tableRowIds: [rowId(edge.from), rowId(edge.to)] },
              `${state.distanceByVertex[chosen]} + ${edge.weight} = ${candidate}，与原距离 ${formatDistance(oldDistance)} 比较。`,
              { edgeIds: [edge.id], tableRowIds: [rowId(neighbor.vertexId)], fieldIds: ["distances"] },
              improves ? `新路径更短，把 ${edge.labels[1]} 的距离改为 ${candidate}，前驱改为 ${edge.labels[0]}。` : `新路径不更短，${edge.labels[1]} 的距离和前驱保持不变。`,
              { vertexIds: [edge.to], edgeIds: [edge.id], tableRowIds: [rowId(edge.to)], fieldIds: ["distances", "predecessors"] }
            ),
            improves ? [{ objectId: rowId(edge.to), from: edge.id, to: rowId(edge.to), label: "松弛结果写入距离表" }] : [],
            { changedEdgeIds: [edge.id], changedTableRowIds: improves ? [rowId(edge.to)] : [], changedFieldIds: ["current", ...(improves ? ["distances", "predecessors"] : [])] }
          );
        }
        state.currentEdgeId = null;
        state.currentVertexId = null;
      }
      const beforeComplete = clone(state);
      state.phase = "complete";
      push(
        "complete", beforeComplete, state,
        action(
          "Dijkstra 单源最短路计算完成。",
          "检查每个可达顶点是否已经确定，以及不可达顶点是否仍为 ∞。",
          { vertexIds: state.settledIds, tableRowIds: ids.map(rowId), fieldIds: ["settled", "distances"] },
          "前驱链必须从每个可达顶点最终回到起点，其边权和等于距离表。",
          { fieldIds: ["predecessors", "result"] },
          "最终距离与前驱树固定；不可达顶点没有前驱。",
          { fieldIds: ["result", "distances", "predecessors"] }
        ), [], { changedFieldIds: ["phase", "current"] }
      );
    }

    function buildFloyd() {
      const ids = graph.vertices.map(vertex => vertex.id);
      ids.forEach((k, kIndex) => {
        const beforeRound = clone(state);
        state.phase = "round";
        state.kIndex = kIndex;
        state.currentTriple = { i: null, k, j: null };
        push(
          "floyd-open-round", beforeRound, state,
          action(
            `允许顶点 ${labelOf(k)} 成为新的中间顶点。`,
            `定位矩阵中 ${labelOf(k)} 对应的行和列。`,
            { vertexIds: [k], matrixCellIds: ids.flatMap(id => [cellId(id, k), cellId(k, id)]), fieldIds: ["round"] },
            "本轮只允许在上一轮路径基础上新增 k 作为最高编号中间顶点。",
            { fieldIds: ["via", "matrix"] },
            `开始第 ${kIndex + 1} 轮，逐格比较 D[i][j] 与 D[i][k]+D[k][j]。`,
            { fieldIds: ["round", "current"] }
          ), [], { changedFieldIds: ["round", "current"] }
        );

        ids.forEach(i => ids.forEach(j => {
          if (i === j) return;
          const ik = state.matrix[pairKey(i, k)];
          const kj = state.matrix[pairKey(k, j)];
          if (ik === null || kj === null) return;
          const key = pairKey(i, j);
          const oldDistance = state.matrix[key];
          const candidate = ik + kj;
          const improves = oldDistance === null || candidate < oldDistance;
          const beforeCompare = clone(state);
          state.currentTriple = { i, k, j };
          if (improves) {
            state.matrix[key] = candidate;
            state.nextByPair[key] = state.nextByPair[pairKey(i, k)];
            state.updateCount += 1;
          }
          push(
            improves ? "floyd-update-cell" : "floyd-keep-cell", beforeCompare, state,
            action(
              `检查 ${labelOf(i)}→${labelOf(j)} 是否应改走 ${labelOf(k)}。`,
              "同时读取 D[i][j]、D[i][k] 和 D[k][j] 三个矩阵单元。",
              { vertexIds: [i, k, j], matrixCellIds: [cellId(i, j), cellId(i, k), cellId(k, j)] },
              `${formatDistance(oldDistance)} 与 ${ik}+${kj}=${candidate} 比较。`,
              { matrixCellIds: [cellId(i, j), cellId(i, k), cellId(k, j)], fieldIds: ["via"] },
              improves ? `经 ${labelOf(k)} 更短，把 D[${labelOf(i)}][${labelOf(j)}] 改为 ${candidate}，并更新下一跳。` : `经 ${labelOf(k)} 不更短，D[${labelOf(i)}][${labelOf(j)}] 保持 ${formatDistance(oldDistance)}。`,
              { matrixCellIds: [cellId(i, j)], fieldIds: ["matrix", "result"] }
            ),
            improves ? [{ objectId: cellId(i, j), from: cellId(i, k), to: cellId(i, j), label: "经中间顶点得到的新距离写入目标格" }] : [],
            { changedMatrixCellIds: improves ? [cellId(i, j)] : [], changedFieldIds: ["current", ...(improves ? ["matrix", "result"] : [])] }
          );
        }));

        const beforeFinish = clone(state);
        state.currentTriple = null;
        push(
          "floyd-finish-round", beforeFinish, state,
          action(
            `顶点 ${labelOf(k)} 作为中间点的整轮检查完成。`,
            "回看本轮对应的矩阵行、列和已更新单元。",
            { vertexIds: [k], matrixCellIds: ids.flatMap(id => [cellId(id, k), cellId(k, id)]), fieldIds: ["round"] },
            `此时矩阵已允许使用前 ${kIndex + 1} 个顶点作为中间顶点。`,
            { fieldIds: ["matrix", "via"] },
            "固定本轮结果，再开放下一个中间顶点。",
            { fieldIds: ["matrix", "round"] }
          ), [], { changedFieldIds: ["current"] }
        );
      });
      const beforeComplete = clone(state);
      state.phase = "complete";
      state.currentTriple = null;
      push(
        "complete", beforeComplete, state,
        action(
          "Floyd 全源最短路矩阵完成。",
          "检查全部有序顶点对的最终距离；不可达位置保持 ∞。",
          { matrixCellIds: ids.flatMap(i => ids.map(j => cellId(i, j))), fieldIds: ["matrix"] },
          "每轮递推只使用上一轮已允许的中间顶点，因此不会漏掉任何简单最短路径。",
          { fieldIds: ["round", "via"] },
          `共完成 ${state.updateCount} 次严格缩短；next 矩阵可据此还原路径。`,
          { fieldIds: ["result", "matrix"] }
        ), [], { changedFieldIds: ["phase", "current", "result"] }
      );
    }

    function labelOf(id) {
      return graph.vertices.find(vertex => vertex.id === id)?.label || id;
    }
  }

  function validateSnapshot(state, mode) {
    const issues = [];
    if (!state || state.scene !== mode || !state.graph) return { valid: false, issues: ["状态模式或完整图缺失。"] };
    const vertices = new Set(state.graph.vertices.map(vertex => vertex.id));
    const edges = new Set(state.graph.edges.map(edge => edge.id));
    if (vertices.size !== state.graph.vertices.length) issues.push("顶点 ID 不唯一。");
    if (edges.size !== state.graph.edges.length) issues.push("边 ID 不唯一。");
    if (mode === "dijkstra") {
      if (new Set(state.settledIds).size !== state.settledIds.length) issues.push("已确定集合出现重复顶点。");
      state.settledIds.forEach(id => { if (!vertices.has(id)) issues.push(`已确定集合引用未知顶点 ${id}。`); });
      state.graph.vertices.forEach(vertex => {
        const distance = state.distanceByVertex[vertex.id];
        if (distance !== null && (!Number.isFinite(distance) || distance < 0)) issues.push(`${vertex.id} 的距离非法。`);
        const predecessor = state.predecessorByVertex[vertex.id];
        if (predecessor !== null && !vertices.has(predecessor)) issues.push(`${vertex.id} 的前驱非法。`);
      });
    } else {
      state.graph.vertices.forEach(i => state.graph.vertices.forEach(j => {
        const value = state.matrix[pairKey(i.id, j.id)];
        if (value !== null && !Number.isFinite(value)) issues.push(`矩阵 ${i.id},${j.id} 非法。`);
      }));
    }
    if (state.currentVertexId !== null && !vertices.has(state.currentVertexId)) issues.push("当前顶点不存在。");
    if (state.currentEdgeId !== null && !edges.has(state.currentEdgeId)) issues.push("当前边不存在。");
    return { valid: issues.length === 0, issues };
  }

  function validateSteps(steps, mode) {
    const issues = [];
    if (!Array.isArray(steps) || !steps.length) return { valid: false, issues: ["步骤为空。"] };
    const baseGraph = JSON.stringify(steps[0].state.graph);
    const ids = new Set();
    steps.forEach((step, index) => {
      const prefix = `步骤 ${index + 1}`;
      if (ids.has(step.id)) issues.push(`${prefix} ID 重复。`);
      ids.add(step.id);
      if (JSON.stringify(step.beforeState.graph) !== baseGraph || JSON.stringify(step.state.graph) !== baseGraph) issues.push(`${prefix} 没有保留同一张完整图。`);
      [step.beforeState, step.state].forEach(snapshot => issues.push(...validateSnapshot(snapshot, mode).issues.map(issue => `${prefix}：${issue}`)));
      if (!step.action?.summary) issues.push(`${prefix} 缺少动作摘要。`);
      for (const stage of ["look", "decision", "result"]) {
        const part = step.action?.[stage];
        if (!part?.text) issues.push(`${prefix}/${stage} 缺少讲解。`);
        REF_FIELDS.forEach(field => {
          if (!Array.isArray(part?.refs?.[field])) issues.push(`${prefix}/${stage} 缺少 ${field} 引用数组。`);
        });
        (part?.refs?.fieldIds || []).forEach(id => { if (!FIELD_IDS.has(id)) issues.push(`${prefix}/${stage} 引用未知字段 ${id}。`); });
      }
      (step.motions || []).forEach(motion => {
        if (!motion.objectId || !motion.from || !motion.to || !motion.label) issues.push(`${prefix} 存在不完整运动。`);
      });
    });
    if (steps.at(-1)?.state?.phase !== "complete") issues.push("最终步骤未进入 complete。" );
    return { valid: issues.length === 0, issues };
  }

  const PRESETS = [
    {
      id: "directed-shortcuts",
      modes: ["dijkstra", "floyd"],
      label: "捷径与多次松弛",
      graph: "A>B:10,A>C:3,C>B:1,B>D:2,C>D:8,C>E:2,E>D:2,D>E:7",
      start: "A"
    },
    {
      id: "unreachable-tie",
      modes: ["dijkstra", "floyd"],
      label: "同权备选与单源不可达",
      graph: "A>B:2,A>C:2,B>D:3,C>D:3,E>A:1",
      start: "A"
    },
    {
      id: "negative-no-cycle",
      modes: ["floyd"],
      label: "Floyd：负边但无负环",
      graph: "A>B:4,A>C:11,B>C:-2,C>D:3,D>B:1",
      start: "A"
    }
  ];

  function validatePresetSuite() {
    const issues = [];
    PRESETS.forEach(preset => preset.modes.forEach(mode => {
      try {
        const first = buildShortestPathSteps(preset.graph, preset.start, mode);
        const second = buildShortestPathSteps(preset.graph, preset.start, mode);
        const report = validateSteps(first, mode);
        if (!report.valid) issues.push(`${preset.id}/${mode}：${report.issues.join("；")}`);
        if (JSON.stringify(first) !== JSON.stringify(second)) issues.push(`${preset.id}/${mode} 相同输入未稳定复现。`);
      } catch (error) {
        issues.push(`${preset.id}/${mode}：${error.message}`);
      }
    }));
    return { valid: issues.length === 0, issues };
  }

  return {
    MODES,
    PRESETS,
    parseDirectedGraph,
    buildShortestPathSteps,
    validateSnapshot,
    validateSteps,
    validatePresetSuite,
    __test: { vertexId, edgeId, rowId, cellId, pairKey, formatDistance, initialMatrix, hasNegativeCycle }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/shortest-path-model.js");
