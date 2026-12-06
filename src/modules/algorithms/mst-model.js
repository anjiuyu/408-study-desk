(function attachMstModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MstModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createMstModel() {
  "use strict";

  const MODES = ["prim", "kruskal"];
  const REF_FIELDS = ["vertexIds", "edgeIds", "tableRowIds", "dsuIds", "fieldIds"];
  const FIELD_IDS = new Set([
    "treeVertices", "treeEdges", "totalWeight", "best", "current", "sortedEdges", "components", "edgeCursor"
  ]);
  const clone = value => JSON.parse(JSON.stringify(value));
  const compareText = (left, right) => String(left).localeCompare(String(right), "zh-CN");
  const vertexId = label => `mst:vertex:${label}`;
  const primRowId = id => `prim:row:${id}`;
  const kruskalRowId = id => `kruskal:row:${id}`;
  const dsuId = id => `kruskal:dsu:${id}`;
  const pair = (left, right) => compareText(left, right) <= 0 ? [left, right] : [right, left];
  const edgeId = (left, right) => {
    const [a, b] = pair(left, right);
    return `mst:edge:${a}--${b}`;
  };

  function normalizeRefs(refs = {}) {
    const result = {};
    REF_FIELDS.forEach(field => {
      result[field] = [...new Set(Array.isArray(refs[field]) ? refs[field].filter(Boolean) : [])];
    });
    return result;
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
    if (!/^[A-Za-z0-9_\u4e00-\u9fff]{1,3}$/.test(label)) {
      throw new Error(`顶点“${label}”格式无效；请使用 1～3 位字母、数字、下划线或汉字。`);
    }
  }

  function parseWeightedGraph(input) {
    const tokens = String(input ?? "").split(/[,;，；\n]+/).map(token => token.trim()).filter(Boolean);
    if (!tokens.length) throw new Error("请至少输入一个顶点或一条带权边，例如 A-B:4, A-C:2。" );
    const labels = new Set();
    const edgesByPair = new Map();
    tokens.forEach(token => {
      if (!token.includes(":")) {
        assertLabel(token);
        labels.add(token);
        return;
      }
      const match = token.match(/^\s*([^:\-–—]+?)\s*[-–—]\s*([^:]+?)\s*:\s*(-?\d+)\s*$/);
      if (!match) throw new Error(`“${token}”不是有效带权边；请写成 A-B:4。`);
      const left = match[1].trim();
      const right = match[2].trim();
      const weight = Number(match[3]);
      assertLabel(left);
      assertLabel(right);
      if (left === right) throw new Error(`最小生成树实验暂不接受自环“${token}”。`);
      if (!Number.isSafeInteger(weight) || weight < -99 || weight > 999) throw new Error(`边“${token}”的权值须为 -99～999 的整数。`);
      labels.add(left);
      labels.add(right);
      const [a, b] = pair(left, right);
      const key = `${a}\u0000${b}`;
      const previous = edgesByPair.get(key);
      if (previous) {
        if (previous.weight !== weight) throw new Error(`边 ${a}-${b} 被赋予了两个不同权值。`);
        throw new Error(`无向边 ${a}-${b} 重复出现；简单图中每对顶点只能有一条边。`);
      }
      edgesByPair.set(key, { id: edgeId(a, b), from: vertexId(a), to: vertexId(b), labels: [a, b], weight });
    });
    if (labels.size > 10) throw new Error("为保证完整图、候选表和讲解同屏，顶点数暂限 10 个。" );
    if (edgesByPair.size > 24) throw new Error("为保证边标签可读，当前实验台最多接受 24 条边。" );
    const sortedLabels = [...labels].sort(compareText);
    const vertices = sortedLabels.map((label, index) => ({ id: vertexId(label), label, index }));
    const edges = [...edgesByPair.values()].sort((left, right) => left.weight - right.weight || compareText(left.id, right.id));
    const adjacency = Object.fromEntries(vertices.map(vertex => [vertex.id, []]));
    edges.forEach(edge => {
      adjacency[edge.from].push({ vertexId: edge.to, edgeId: edge.id, weight: edge.weight });
      adjacency[edge.to].push({ vertexId: edge.from, edgeId: edge.id, weight: edge.weight });
    });
    const labelById = new Map(vertices.map(vertex => [vertex.id, vertex.label]));
    Object.values(adjacency).forEach(neighbors => neighbors.sort((left, right) => compareText(labelById.get(left.vertexId), labelById.get(right.vertexId)) || left.weight - right.weight));
    return { directed: false, weighted: true, vertices, edges, adjacency };
  }

  function isConnected(graph) {
    if (!graph.vertices.length) return false;
    const seen = new Set([graph.vertices[0].id]);
    const queue = [graph.vertices[0].id];
    while (queue.length) {
      const id = queue.shift();
      graph.adjacency[id].forEach(neighbor => {
        if (seen.has(neighbor.vertexId)) return;
        seen.add(neighbor.vertexId);
        queue.push(neighbor.vertexId);
      });
    }
    return seen.size === graph.vertices.length;
  }

  function computeLayout(graph) {
    const count = graph.vertices.length;
    const positions = {};
    if (count === 1) {
      positions[graph.vertices[0].id] = { x: 350, y: 315 };
      return positions;
    }
    const radiusX = count <= 6 ? 225 : 255;
    const radiusY = count <= 6 ? 170 : 180;
    graph.vertices.forEach((vertex, index) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
      positions[vertex.id] = {
        x: Math.round(350 + radiusX * Math.cos(angle)),
        y: Math.round(315 + radiusY * Math.sin(angle))
      };
    });
    return positions;
  }

  function initialState(graph, startLabel, mode) {
    if (!MODES.includes(mode)) throw new Error("算法模式必须是 prim 或 kruskal。" );
    if (!isConnected(graph)) throw new Error("Prim 和 Kruskal 的最小生成树演示要求输入连通无向图。" );
    const startId = vertexId(String(startLabel ?? "").trim());
    if (mode === "prim" && !graph.vertices.some(vertex => vertex.id === startId)) throw new Error(`起点“${startLabel}”不在当前图中。`);
    const positions = computeLayout(graph);
    return {
      scene: mode,
      phase: "ready",
      graph: {
        ...clone(graph),
        vertices: graph.vertices.map(vertex => ({ ...vertex, ...positions[vertex.id] }))
      },
      startId: mode === "prim" ? startId : null,
      currentVertexId: null,
      currentEdgeId: null,
      treeVertexIds: [],
      treeEdgeIds: [],
      rejectedEdgeIds: [],
      totalWeight: 0,
      inspectedEdgeIds: [],
      eligibleEdgeIds: [],
      scannedTreeVertexIds: [],
      bestByVertex: {},
      sortedEdgeIds: graph.edges.map(edge => edge.id),
      edgeCursor: 0,
      componentByVertex: Object.fromEntries(graph.vertices.map(vertex => [vertex.id, vertex.id]))
    };
  }

  function stateObjectIds(state) {
    if (!state) return [];
    return [
      ...state.graph.vertices.map(vertex => vertex.id),
      ...state.graph.edges.map(edge => edge.id),
      ...state.graph.vertices.map(vertex => primRowId(vertex.id)),
      ...state.graph.edges.map(edge => kruskalRowId(edge.id)),
      ...state.graph.vertices.map(vertex => dsuId(vertex.id))
    ];
  }

  function buildMstSteps(input, startLabel, mode) {
    const graph = typeof input === "string" ? parseWeightedGraph(input) : clone(input);
    let state = initialState(graph, startLabel, mode);
    const steps = [];
    let serial = 0;

    function push(atom, before, next, actionValue, motions = [], delta = {}) {
      serial += 1;
      steps.push({
        id: `${mode}:step:${String(serial).padStart(3, "0")}`,
        scene: mode,
        atom,
        beforeState: clone(before),
        state: clone(next),
        action: actionValue,
        motions: motions.map((motion, index) => ({ id: `${mode}:motion:${serial}:${index}`, ...motion })),
        delta: {
          addedVertexIds: [],
          addedEdgeIds: [],
          rejectedEdgeIds: [],
          changedTableRowIds: [],
          changedDsuIds: [],
          changedFieldIds: [],
          ...clone(delta)
        }
      });
    }

    const beforeInitialize = clone(state);
    state.phase = "initialized";
    push(
      "initialize",
      beforeInitialize,
      state,
      action(
        "建立完整带权图和算法辅助结构。",
        "先确认所有顶点、带权边以及边权；完整图在后续每一步都保留。",
        { vertexIds: graph.vertices.map(vertex => vertex.id), edgeIds: graph.edges.map(edge => edge.id), fieldIds: ["current"] },
        mode === "prim" ? "Prim 将维护生成树顶点集合和每个外部顶点的最小连接代价。" : "Kruskal 将按边权升序检查边，并用并查集判断两端是否已连通。",
        { fieldIds: [mode === "prim" ? "best" : "sortedEdges", mode === "prim" ? "treeVertices" : "components"] },
        "辅助结构初始化，尚未选择任何生成树边。",
        { fieldIds: ["treeEdges", "totalWeight"] }
      ),
      [],
      { changedFieldIds: ["phase"] }
    );

    if (mode === "prim") buildPrim();
    else buildKruskal();

    function buildPrim() {
      const beforeStart = clone(state);
      state.phase = "scanning";
      state.currentVertexId = state.startId;
      state.treeVertexIds.push(state.startId);
      state.bestByVertex = Object.fromEntries(state.graph.vertices.map(vertex => [vertex.id, {
        weight: vertex.id === state.startId ? 0 : null,
        fromVertexId: null,
        edgeId: null
      }]));
      push(
        "prim-start",
        beforeStart,
        state,
        action(
          "从指定起点建立第一个树顶点。",
          "定位起点以及它与图中其他顶点的连接。",
          { vertexIds: [state.startId], fieldIds: ["treeVertices"] },
          "Prim 可以从任意顶点开始；起点只影响构造顺序，不改变最小总权值。",
          { vertexIds: [state.startId], fieldIds: ["best"] },
          "把起点加入生成树，接下来扫描它的邻接边。",
          { vertexIds: [state.startId], fieldIds: ["treeVertices", "current"] }
        ),
        [],
        { addedVertexIds: [state.startId], changedFieldIds: ["treeVertices", "current", "best"] }
      );

      while (state.treeVertexIds.length < state.graph.vertices.length) {
        scanPrimVertex(state.currentVertexId);
        const outside = state.graph.vertices
          .filter(vertex => !state.treeVertexIds.includes(vertex.id))
          .map(vertex => ({ vertex, best: state.bestByVertex[vertex.id] }))
          .filter(entry => entry.best?.edgeId)
          .sort((left, right) => left.best.weight - right.best.weight || compareText(left.vertex.label, right.vertex.label) || compareText(left.best.edgeId, right.best.edgeId));
        if (!outside.length) throw new Error("当前图不连通，无法继续构造最小生成树。" );
        const chosen = outside[0];
        const beforeSelect = clone(state);
        state.treeVertexIds.push(chosen.vertex.id);
        state.treeEdgeIds.push(chosen.best.edgeId);
        state.totalWeight += chosen.best.weight;
        state.currentVertexId = chosen.vertex.id;
        state.currentEdgeId = chosen.best.edgeId;
        push(
          "prim-select-min",
          beforeSelect,
          state,
          action(
            `选择当前代价最小的外部顶点 ${chosen.vertex.label}。`,
            "比较所有尚未进入树的顶点候选行，定位最小有限代价。",
            { tableRowIds: state.graph.vertices.filter(vertex => !beforeSelect.treeVertexIds.includes(vertex.id)).map(vertex => primRowId(vertex.id)), fieldIds: ["best"] },
            `候选 ${chosen.vertex.label} 的代价 ${chosen.best.weight} 最小；其父边跨越当前树与外部顶点。`,
            { vertexIds: [chosen.vertex.id, chosen.best.fromVertexId], edgeIds: [chosen.best.edgeId], tableRowIds: [primRowId(chosen.vertex.id)] },
            `加入顶点 ${chosen.vertex.label} 和边权 ${chosen.best.weight}，生成树总权值变为 ${state.totalWeight}。`,
            { vertexIds: [chosen.vertex.id], edgeIds: [chosen.best.edgeId], tableRowIds: [primRowId(chosen.vertex.id)], fieldIds: ["treeVertices", "treeEdges", "totalWeight"] }
          ),
          [{ objectId: chosen.vertex.id, from: primRowId(chosen.vertex.id), to: chosen.vertex.id, label: "候选顶点进入生成树" }],
          { addedVertexIds: [chosen.vertex.id], addedEdgeIds: [chosen.best.edgeId], changedFieldIds: ["treeVertices", "treeEdges", "totalWeight", "current"] }
        );
      }
      scanPrimVertex(state.currentVertexId);
      const beforeComplete = clone(state);
      state.phase = "complete";
      state.currentVertexId = null;
      state.currentEdgeId = null;
      push(
        "complete",
        beforeComplete,
        state,
        action(
          "Prim 最小生成树构造完成。",
          "检查生成树是否覆盖全部顶点并恰有 |V|-1 条边。",
          { vertexIds: state.treeVertexIds, edgeIds: state.treeEdgeIds, fieldIds: ["treeVertices", "treeEdges"] },
          "每次都选择跨越当前割的最轻候选边，依据割性质，这些选择可共同属于某棵最小生成树。",
          { edgeIds: state.treeEdgeIds, fieldIds: ["best"] },
          `最终总权值为 ${state.totalWeight}。`,
          { edgeIds: state.treeEdgeIds, fieldIds: ["totalWeight"] }
        ),
        [],
        { changedFieldIds: ["phase", "current"] }
      );
    }

    function scanPrimVertex(vertex) {
      const neighbors = state.graph.adjacency[vertex];
      for (const neighbor of neighbors) {
        const edge = state.graph.edges.find(item => item.id === neighbor.edgeId);
        const before = clone(state);
        state.currentEdgeId = edge.id;
        if (!state.inspectedEdgeIds.includes(edge.id)) state.inspectedEdgeIds.push(edge.id);
        if (!state.eligibleEdgeIds.includes(edge.id)) state.eligibleEdgeIds.push(edge.id);
        const sourceLabel = state.graph.vertices.find(item => item.id === vertex).label;
        const target = state.graph.vertices.find(item => item.id === neighbor.vertexId);
        const targetIsTree = state.treeVertexIds.includes(target.id);
        const currentBest = state.bestByVertex[target.id];
        if (targetIsTree) {
          push(
            "prim-ignore-tree-edge",
            before,
            state,
            action(
              `检查 ${sourceLabel}-${target.label}，两端已经同在生成树中。`,
              "查看当前扫描顶点、邻接顶点和连接边。",
              { vertexIds: [vertex, target.id], edgeIds: [edge.id], fieldIds: ["treeVertices"] },
              "该边没有跨越“树内—树外”割，不能作为新顶点的候选连接。",
              { vertexIds: [vertex, target.id], edgeIds: [edge.id] },
              "保留完整图中的边，但不修改候选表和生成树。",
              { edgeIds: [edge.id], fieldIds: ["best", "treeEdges"] }
            ),
            [],
            { changedFieldIds: ["current"] }
          );
          continue;
        }
        const improves = currentBest.weight === null || edge.weight < currentBest.weight || (edge.weight === currentBest.weight && compareText(edge.id, currentBest.edgeId) < 0);
        if (improves) {
          state.bestByVertex[target.id] = { weight: edge.weight, fromVertexId: vertex, edgeId: edge.id };
          push(
            "prim-update-key",
            before,
            state,
            action(
              `用边 ${sourceLabel}-${target.label} 尝试改善 ${target.label} 的候选代价。`,
              "同时查看当前边权和目标顶点候选行中的旧代价。",
              { vertexIds: [vertex, target.id], edgeIds: [edge.id], tableRowIds: [primRowId(target.id)] },
              currentBest.weight === null ? `目标尚无连接候选，权值 ${edge.weight} 成为首个有限代价。` : `${edge.weight} 小于旧代价 ${currentBest.weight}，应更新父边。`,
              { edgeIds: [edge.id], tableRowIds: [primRowId(target.id)], fieldIds: ["best"] },
              `把 ${target.label} 的最小连接代价改为 ${edge.weight}，父顶点改为 ${sourceLabel}。`,
              { vertexIds: [vertex, target.id], edgeIds: [edge.id], tableRowIds: [primRowId(target.id)], fieldIds: ["best"] }
            ),
            [{ objectId: primRowId(target.id), from: edge.id, to: primRowId(target.id), label: "边权写入候选表" }],
            { changedTableRowIds: [primRowId(target.id)], changedFieldIds: ["best", "current"] }
          );
        } else {
          push(
            "prim-keep-key",
            before,
            state,
            action(
              `检查边 ${sourceLabel}-${target.label}，候选表已有更优连接。`,
              "比较当前边权与目标顶点候选行中的最小代价。",
              { vertexIds: [vertex, target.id], edgeIds: [edge.id], tableRowIds: [primRowId(target.id)] },
              `${edge.weight} 不小于现有代价 ${currentBest.weight}，更换父边不会更优。`,
              { edgeIds: [edge.id], tableRowIds: [primRowId(target.id)], fieldIds: ["best"] },
              "候选表保持不变，继续扫描下一条邻接边。",
              { tableRowIds: [primRowId(target.id)], fieldIds: ["best"] }
            ),
            [],
            { changedFieldIds: ["current"] }
          );
        }
      }
      const beforeFinish = clone(state);
      if (!state.scannedTreeVertexIds.includes(vertex)) state.scannedTreeVertexIds.push(vertex);
      state.currentEdgeId = null;
      push(
        "prim-finish-scan",
        beforeFinish,
        state,
        action(
          "当前树顶点的邻接边扫描完成。",
          "检查当前顶点的所有邻接边是否都已归入候选判断。",
          { vertexIds: [vertex], edgeIds: neighbors.map(neighbor => neighbor.edgeId), fieldIds: ["current"] },
          "候选表现在准确表示已扫描树顶点到每个外部顶点的最小边权。",
          { tableRowIds: state.graph.vertices.filter(item => !state.treeVertexIds.includes(item.id)).map(item => primRowId(item.id)), fieldIds: ["best"] },
          "结束本轮扫描，准备从候选表选择最小项。",
          { vertexIds: [vertex], fieldIds: ["best"] }
        ),
        [],
        { changedFieldIds: ["current"] }
      );
    }

    function buildKruskal() {
      const beforeSorted = clone(state);
      state.phase = "sorting";
      push(
        "kruskal-sort",
        beforeSorted,
        state,
        action(
          "按权值升序建立候选边序列。",
          "查看完整图中全部边的权值。",
          { edgeIds: state.sortedEdgeIds, fieldIds: ["sortedEdges"] },
          "权值相同的边按稳定边 ID 排序，以便相同输入可复现；不同平局顺序也可能得到另一棵合法 MST。",
          { tableRowIds: state.sortedEdgeIds.map(kruskalRowId), fieldIds: ["sortedEdges"] },
          "得到从轻到重的边序列，并让每个顶点先自成一个连通分量。",
          { tableRowIds: state.sortedEdgeIds.map(kruskalRowId), dsuIds: state.graph.vertices.map(vertex => dsuId(vertex.id)), fieldIds: ["components"] }
        ),
        [],
        { changedFieldIds: ["phase", "sortedEdges", "components"] }
      );

      while (state.treeEdgeIds.length < Math.max(0, state.graph.vertices.length - 1) && state.edgeCursor < state.sortedEdgeIds.length) {
        const edge = state.graph.edges.find(item => item.id === state.sortedEdgeIds[state.edgeCursor]);
        const beforeFocus = clone(state);
        state.phase = "considering";
        state.currentEdgeId = edge.id;
        push(
          "kruskal-focus-edge",
          beforeFocus,
          state,
          action(
            `取出当前最轻未处理边 ${edge.labels[0]}-${edge.labels[1]}:${edge.weight}。`,
            "定位有序边序列中的当前游标和完整图中的同一条边。",
            { edgeIds: [edge.id], tableRowIds: [kruskalRowId(edge.id)], fieldIds: ["edgeCursor", "sortedEdges"] },
            "Kruskal 只按全局边权顺序推进，是否采用还要检查两端分量。",
            { edgeIds: [edge.id], fieldIds: ["components"] },
            "把该边设为当前判断对象。",
            { edgeIds: [edge.id], tableRowIds: [kruskalRowId(edge.id)], fieldIds: ["current"] }
          ),
          [],
          { changedFieldIds: ["current"] }
        );

        const beforeDecision = clone(state);
        const leftComponent = state.componentByVertex[edge.from];
        const rightComponent = state.componentByVertex[edge.to];
        const same = leftComponent === rightComponent;
        if (same) {
          state.rejectedEdgeIds.push(edge.id);
          state.inspectedEdgeIds.push(edge.id);
          state.edgeCursor += 1;
          state.currentEdgeId = null;
          push(
            "kruskal-reject-cycle",
            beforeDecision,
            state,
            action(
              `检查 ${edge.labels[0]} 与 ${edge.labels[1]} 是否属于同一分量。`,
              "同时查看边的两个端点和并查集中的分量标识。",
              { vertexIds: [edge.from, edge.to], edgeIds: [edge.id], dsuIds: [dsuId(edge.from), dsuId(edge.to)], fieldIds: ["components"] },
              "两端已经连通；加入该边会在当前森林中形成环。",
              { vertexIds: [edge.from, edge.to], edgeIds: [edge.id], dsuIds: [dsuId(edge.from), dsuId(edge.to)] },
              "拒绝该边但保留在完整图中，游标继续向后移动。",
              { edgeIds: [edge.id], tableRowIds: [kruskalRowId(edge.id)], fieldIds: ["edgeCursor", "treeEdges"] }
            ),
            [],
            { rejectedEdgeIds: [edge.id], changedFieldIds: ["edgeCursor", "current"] }
          );
          continue;
        }

        const leftMembers = state.graph.vertices.filter(vertex => state.componentByVertex[vertex.id] === leftComponent).map(vertex => vertex.id);
        const rightMembers = state.graph.vertices.filter(vertex => state.componentByVertex[vertex.id] === rightComponent).map(vertex => vertex.id);
        const allMembers = [...leftMembers, ...rightMembers];
        const newRoot = [...allMembers].sort((left, right) => compareText(left, right))[0];
        const movedMembers = state.componentByVertex[edge.from] === newRoot ? rightMembers : leftMembers;
        allMembers.forEach(id => { state.componentByVertex[id] = newRoot; });
        state.treeVertexIds = [...new Set([...state.treeVertexIds, edge.from, edge.to])];
        state.treeEdgeIds.push(edge.id);
        state.inspectedEdgeIds.push(edge.id);
        state.totalWeight += edge.weight;
        state.edgeCursor += 1;
        state.currentEdgeId = null;
        push(
          "kruskal-accept-edge",
          beforeDecision,
          state,
          action(
            `检查 ${edge.labels[0]} 与 ${edge.labels[1]} 所在分量。`,
            "同时查看边的两个端点、边权和并查集分量。",
            { vertexIds: [edge.from, edge.to], edgeIds: [edge.id], dsuIds: [dsuId(edge.from), dsuId(edge.to)], fieldIds: ["components"] },
            "两端属于不同分量，加入该边不会成环；它是当前跨越这两个分量的最轻可选边。",
            { vertexIds: [edge.from, edge.to], edgeIds: [edge.id], dsuIds: [dsuId(edge.from), dsuId(edge.to)] },
            `接纳该边并合并两个分量，总权值变为 ${state.totalWeight}。`,
            { edgeIds: [edge.id], dsuIds: allMembers.map(dsuId), fieldIds: ["treeEdges", "components", "totalWeight"] }
          ),
          movedMembers.map(id => ({ objectId: dsuId(id), from: dsuId(id), to: dsuId(id), label: "并查集合并分量" })),
          { addedEdgeIds: [edge.id], changedDsuIds: allMembers.map(dsuId), changedFieldIds: ["treeEdges", "components", "totalWeight", "edgeCursor", "current"] }
        );
      }

      const beforeComplete = clone(state);
      if (state.graph.vertices.length === 1 && !state.treeVertexIds.length) state.treeVertexIds = [state.graph.vertices[0].id];
      else state.treeVertexIds = state.graph.vertices.map(vertex => vertex.id);
      const newlyCoveredVertexIds = state.treeVertexIds.filter(id => !beforeComplete.treeVertexIds.includes(id));
      state.phase = "complete";
      state.currentEdgeId = null;
      push(
        "complete",
        beforeComplete,
        state,
        action(
          "Kruskal 最小生成树构造完成。",
          "检查已接纳边数是否为 |V|-1，所有顶点是否归入同一分量。",
          { vertexIds: state.treeVertexIds, edgeIds: state.treeEdgeIds, dsuIds: state.treeVertexIds.map(dsuId), fieldIds: ["treeEdges", "components"] },
          "每次接纳的是连接不同分量的当前最轻边，依据安全边与环性质，不会错过最优解。",
          { edgeIds: state.treeEdgeIds, fieldIds: ["sortedEdges"] },
          `最终总权值为 ${state.totalWeight}，其余未检查边已无须继续处理。`,
          { edgeIds: state.treeEdgeIds, fieldIds: ["totalWeight"] }
        ),
        [],
        { addedVertexIds: newlyCoveredVertexIds, changedFieldIds: ["phase", "current", "treeVertices"] }
      );
    }

    return steps;
  }

  function edgeMap(state) {
    return new Map(state.graph.edges.map(edge => [edge.id, edge]));
  }

  function validateSnapshot(state, mode) {
    const issues = [];
    if (!state || typeof state !== "object") return ["快照不存在。"];
    if (state.scene !== mode) issues.push("快照场景与算法模式不一致。" );
    const vertices = new Set(state.graph?.vertices?.map(vertex => vertex.id) || []);
    const edges = new Set(state.graph?.edges?.map(edge => edge.id) || []);
    const unique = (items, label) => { if (new Set(items).size !== items.length) issues.push(`${label} 含重复项。`); };
    unique(state.treeVertexIds, "生成树顶点");
    unique(state.treeEdgeIds, "生成树边");
    unique(state.rejectedEdgeIds, "拒绝边");
    state.treeVertexIds.forEach(id => { if (!vertices.has(id)) issues.push(`生成树引用未知顶点 ${id}。`); });
    state.treeEdgeIds.forEach(id => { if (!edges.has(id)) issues.push(`生成树引用未知边 ${id}。`); });
    const map = edgeMap(state);
    const weight = state.treeEdgeIds.reduce((sum, id) => sum + (map.get(id)?.weight || 0), 0);
    if (weight !== state.totalWeight) issues.push("累计权值与生成树边权之和不一致。" );
    if (state.treeEdgeIds.length > Math.max(0, state.graph.vertices.length - 1)) issues.push("生成树边数超过 |V|-1。" );

    const parent = Object.fromEntries(state.graph.vertices.map(vertex => [vertex.id, vertex.id]));
    const find = id => {
      while (parent[id] !== id) id = parent[id];
      return id;
    };
    state.treeEdgeIds.forEach(id => {
      const edge = map.get(id);
      if (!edge) return;
      const a = find(edge.from);
      const b = find(edge.to);
      if (a === b) issues.push("生成树边集合形成了环。" );
      else parent[b] = a;
    });

    if (mode === "prim") {
      if (!state.startId || !vertices.has(state.startId)) issues.push("Prim 缺少有效起点。" );
      if (state.treeVertexIds.length && state.treeEdgeIds.length !== state.treeVertexIds.length - 1) issues.push("Prim 树边数不等于树顶点数减一。" );
      state.treeEdgeIds.forEach(id => {
        const edge = map.get(id);
        if (edge && (!state.treeVertexIds.includes(edge.from) || !state.treeVertexIds.includes(edge.to))) issues.push("Prim 树边端点未全部进入树。" );
      });
      const eligible = new Set(state.eligibleEdgeIds);
      state.graph.vertices.filter(vertex => !state.treeVertexIds.includes(vertex.id)).forEach(vertex => {
        const candidates = state.graph.edges.filter(edge => eligible.has(edge.id) && ((state.treeVertexIds.includes(edge.from) && edge.to === vertex.id) || (state.treeVertexIds.includes(edge.to) && edge.from === vertex.id)))
          .sort((left, right) => left.weight - right.weight || compareText(left.id, right.id));
        const expected = candidates[0] || null;
        const actual = state.bestByVertex[vertex.id];
        if (expected && (!actual || actual.edgeId !== expected.id || actual.weight !== expected.weight)) issues.push(`Prim 候选表中 ${vertex.id} 不是已检查割边的最小项。`);
        if (!expected && actual?.edgeId) issues.push(`Prim 候选表中 ${vertex.id} 引用了尚未检查的边。`);
      });
    } else {
      if (state.startId !== null) issues.push("Kruskal 不应依赖起点。" );
      const expectedSorted = [...state.graph.edges].sort((left, right) => left.weight - right.weight || compareText(left.id, right.id)).map(edge => edge.id);
      if (JSON.stringify(expectedSorted) !== JSON.stringify(state.sortedEdgeIds)) issues.push("Kruskal 边序列没有稳定按权值排序。" );
      const componentParent = Object.fromEntries(state.graph.vertices.map(vertex => [vertex.id, vertex.id]));
      const componentFind = id => {
        while (componentParent[id] !== id) id = componentParent[id];
        return id;
      };
      state.treeEdgeIds.forEach(id => {
        const edge = map.get(id);
        if (!edge) return;
        const a = componentFind(edge.from);
        const b = componentFind(edge.to);
        if (a !== b) componentParent[b] = a;
      });
      const groups = new Map();
      state.graph.vertices.forEach(vertex => {
        const root = componentFind(vertex.id);
        if (!groups.has(root)) groups.set(root, []);
        groups.get(root).push(vertex.id);
      });
      const signature = members => [...members].sort(compareText).join("|");
      const expectedGroups = [...groups.values()].map(signature).sort(compareText);
      const actualGroupMap = new Map();
      state.graph.vertices.forEach(vertex => {
        const key = state.componentByVertex[vertex.id];
        if (!actualGroupMap.has(key)) actualGroupMap.set(key, []);
        actualGroupMap.get(key).push(vertex.id);
      });
      const actualGroups = [...actualGroupMap.values()].map(signature).sort(compareText);
      if (JSON.stringify(expectedGroups) !== JSON.stringify(actualGroups)) issues.push("并查集分量与已接纳边不一致。" );
    }
    if (state.phase === "complete") {
      if (state.treeVertexIds.length !== vertices.size) issues.push("完成态没有覆盖全部顶点。" );
      if (state.treeEdgeIds.length !== Math.max(0, vertices.size - 1)) issues.push("完成态边数不为 |V|-1。" );
    }
    return issues;
  }

  function validateSteps(steps, mode) {
    const issues = [];
    const ids = new Set();
    let previous = null;
    steps.forEach((step, index) => {
      const prefix = `${mode}/${step?.id || index}`;
      if (!step?.id || ids.has(step.id)) issues.push(`${prefix} 步骤 ID 缺失或重复。`);
      ids.add(step.id);
      if (step.scene !== mode) issues.push(`${prefix} scene 不正确。`);
      if (previous && JSON.stringify(step.beforeState) !== JSON.stringify(previous.state)) issues.push(`${prefix} 的前态与上一步后态不一致。`);
      issues.push(...validateSnapshot(step.beforeState, mode).map(issue => `${prefix}/before：${issue}`));
      issues.push(...validateSnapshot(step.state, mode).map(issue => `${prefix}/after：${issue}`));
      const union = new Set([...stateObjectIds(step.beforeState), ...stateObjectIds(step.state)]);
      for (const stage of ["look", "decision", "result"]) {
        const part = step.action?.[stage];
        if (typeof part?.text !== "string" || !part.text.trim()) issues.push(`${prefix}/${stage} 缺少讲解文本。`);
        REF_FIELDS.forEach(field => {
          const values = part?.refs?.[field];
          if (!Array.isArray(values)) issues.push(`${prefix}/${stage}.${field} 不是数组。`);
          (values || []).forEach(id => {
            if (field === "fieldIds") {
              if (!FIELD_IDS.has(id)) issues.push(`${prefix}/${stage} 引用了未知字段 ${id}。`);
            } else if (!union.has(id)) issues.push(`${prefix}/${stage} 引用了不存在的对象 ${id}。`);
          });
        });
      }
      const resultRefs = new Set(REF_FIELDS.flatMap(field => step.action?.result?.refs?.[field] || []));
      (step.motions || []).forEach(motion => {
        if (!union.has(motion.from) || !union.has(motion.to)) issues.push(`${prefix} 的运动端点不存在：${motion.from} → ${motion.to}。`);
        if (!resultRefs.has(motion.objectId)) issues.push(`${prefix} 的运动对象 ${motion.objectId} 未与“发生什么”绑定。`);
      });
      previous = step;
    });
    return { valid: issues.length === 0, issues };
  }

  function referenceKruskal(input) {
    const graph = typeof input === "string" ? parseWeightedGraph(input) : clone(input);
    if (!isConnected(graph)) throw new Error("图不连通。" );
    const parent = Object.fromEntries(graph.vertices.map(vertex => [vertex.id, vertex.id]));
    const find = id => {
      if (parent[id] !== id) parent[id] = find(parent[id]);
      return parent[id];
    };
    const chosen = [];
    let totalWeight = 0;
    for (const edge of [...graph.edges].sort((left, right) => left.weight - right.weight || compareText(left.id, right.id))) {
      const a = find(edge.from);
      const b = find(edge.to);
      if (a === b) continue;
      parent[b] = a;
      chosen.push(edge.id);
      totalWeight += edge.weight;
      if (chosen.length === graph.vertices.length - 1) break;
    }
    return { edgeIds: chosen, totalWeight };
  }

  function referencePrim(input, startLabel) {
    const graph = typeof input === "string" ? parseWeightedGraph(input) : clone(input);
    if (!isConnected(graph)) throw new Error("图不连通。" );
    const start = vertexId(startLabel);
    if (!graph.vertices.some(vertex => vertex.id === start)) throw new Error("起点不存在。" );
    const tree = new Set([start]);
    const chosen = [];
    let totalWeight = 0;
    while (tree.size < graph.vertices.length) {
      const edge = graph.edges
        .filter(item => tree.has(item.from) !== tree.has(item.to))
        .sort((left, right) => left.weight - right.weight || compareText(tree.has(left.from) ? left.to : left.from, tree.has(right.from) ? right.to : right.from) || compareText(left.id, right.id))[0];
      if (!edge) throw new Error("图不连通。" );
      chosen.push(edge.id);
      totalWeight += edge.weight;
      tree.add(tree.has(edge.from) ? edge.to : edge.from);
    }
    return { edgeIds: chosen, totalWeight };
  }

  const PRESETS = [
    {
      id: "weighted-cycle",
      label: "含环加权图：更新候选与拒绝成环边",
      graph: "A-B:2, A-C:3, B-C:1, B-D:4, C-D:5, C-E:6, D-E:2, D-F:3, E-F:4",
      start: "A",
      expectedWeight: 12
    },
    {
      id: "equal-weight-ties",
      label: "等权边：稳定平局与多解边界",
      graph: "A-B:1, A-C:1, B-D:2, C-D:2, B-C:3, C-E:4, D-E:1",
      start: "A",
      expectedWeight: 5
    }
  ];

  function validatePresetSuite() {
    const issues = [];
    PRESETS.forEach(preset => {
      MODES.forEach(mode => {
        const steps = buildMstSteps(preset.graph, preset.start, mode);
        const report = validateSteps(steps, mode);
        if (!report.valid) issues.push(`${mode}/${preset.id}：${report.issues.join("；")}`);
        const finalState = steps.at(-1).state;
        const reference = mode === "prim" ? referencePrim(preset.graph, preset.start) : referenceKruskal(preset.graph);
        if (finalState.totalWeight !== preset.expectedWeight) issues.push(`${mode}/${preset.id} 总权值不符合预设。`);
        if (finalState.totalWeight !== reference.totalWeight) issues.push(`${mode}/${preset.id} 与独立参考实现的总权值不一致。`);
      });
    });
    return { valid: issues.length === 0, issues };
  }

  return {
    MODES,
    PRESETS,
    REF_FIELDS,
    parseWeightedGraph,
    isConnected,
    computeLayout,
    buildMstSteps,
    validateSnapshot,
    validateSteps,
    referencePrim,
    referenceKruskal,
    __test: { validatePresetSuite, vertexId, edgeId, primRowId, kruskalRowId, dsuId }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/mst-model.js");
