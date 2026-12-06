(function attachGraphTraversalModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GraphTraversalModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createGraphTraversalModel() {
  "use strict";

  const REF_FIELDS = ["vertexIds", "edgeIds", "frontierIds", "fieldIds"];
  const MODES = ["dfs", "bfs"];
  const FIELD_IDS = new Set([
    "visited", "processed", "order", "parent", "distance", "stack", "queue", "componentRoots", "current"
  ]);

  const clone = value => JSON.parse(JSON.stringify(value));
  const compareLabels = (left, right) => String(left) < String(right) ? -1 : String(left) > String(right) ? 1 : 0;
  const vertexId = label => `graph:vertex:${label}`;
  const frontierId = (mode, id) => `${mode}:frontier:${id}`;
  const canonicalPair = (left, right) => compareLabels(left, right) <= 0 ? [left, right] : [right, left];
  const edgeId = (left, right) => {
    const [a, b] = canonicalPair(left, right);
    return `graph:edge:${a}--${b}`;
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
    if (!/^[A-Za-z0-9_\u4e00-\u9fff]{1,8}$/.test(label)) {
      throw new Error(`顶点“${label}”格式无效；请使用 1～8 位字母、数字、下划线或汉字。`);
    }
  }

  function parseGraph(input) {
    const tokens = String(input ?? "").split(/[,;，；\n]+/).map(token => token.trim()).filter(Boolean);
    if (!tokens.length) throw new Error("请至少输入一个顶点或一条边。示例：A-B, A-C, B-D");
    const labels = new Set();
    const edgeMap = new Map();
    tokens.forEach(token => {
      const parts = token.split(/\s*[-—–]\s*/).filter(Boolean);
      if (parts.length === 1) {
        assertLabel(parts[0]);
        labels.add(parts[0]);
        return;
      }
      if (parts.length !== 2) throw new Error(`“${token}”不是有效的无向边；请写成 A-B。`);
      const [left, right] = parts;
      assertLabel(left);
      assertLabel(right);
      if (left === right) throw new Error(`暂不接受自环“${token}”；请输入简单无向图。`);
      labels.add(left);
      labels.add(right);
      const [a, b] = canonicalPair(left, right);
      edgeMap.set(`${a}\u0000${b}`, { id: edgeId(a, b), from: vertexId(a), to: vertexId(b), labels: [a, b] });
    });
    if (labels.size > 12) throw new Error("为保证图、栈/队列和讲解同屏，顶点数暂限 12 个。请拆成更小的示例。" );
    const sortedLabels = [...labels].sort(compareLabels);
    const vertices = sortedLabels.map((label, index) => ({ id: vertexId(label), label, index }));
    const edges = [...edgeMap.values()].sort((a, b) => compareLabels(a.id, b.id));
    const adjacency = Object.fromEntries(vertices.map(vertex => [vertex.id, []]));
    edges.forEach(edge => {
      adjacency[edge.from].push({ vertexId: edge.to, edgeId: edge.id });
      adjacency[edge.to].push({ vertexId: edge.from, edgeId: edge.id });
    });
    const labelById = new Map(vertices.map(vertex => [vertex.id, vertex.label]));
    Object.values(adjacency).forEach(neighbors => neighbors.sort((a, b) => compareLabels(labelById.get(a.vertexId), labelById.get(b.vertexId))));
    return { directed: false, vertices, edges, adjacency };
  }

  function componentLayers(graph, rootIds) {
    const seen = new Set();
    const components = [];
    rootIds.forEach(rootId => {
      if (seen.has(rootId)) return;
      const layers = [];
      const queue = [{ id: rootId, level: 0 }];
      seen.add(rootId);
      while (queue.length) {
        const { id, level } = queue.shift();
        if (!layers[level]) layers[level] = [];
        layers[level].push(id);
        graph.adjacency[id].forEach(neighbor => {
          if (seen.has(neighbor.vertexId)) return;
          seen.add(neighbor.vertexId);
          queue.push({ id: neighbor.vertexId, level: level + 1 });
        });
      }
      components.push(layers);
    });
    return components;
  }

  function computeLayout(graph, startId) {
    const roots = [startId, ...graph.vertices.map(vertex => vertex.id).filter(id => id !== startId)];
    const components = componentLayers(graph, roots);
    const rawWidths = components.map(layers => Math.max(150, ...layers.map(layer => 90 + Math.max(0, layer.length - 1) * 115)));
    const gap = 22;
    const totalRaw = rawWidths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, components.length - 1);
    const scale = Math.min(1, 660 / Math.max(1, totalRaw));
    const widths = rawWidths.map(width => width * scale);
    const positions = {};
    let cursorX = 45;
    components.forEach((layers, componentIndex) => {
      const width = widths[componentIndex];
      layers.forEach((layer, level) => {
        const step = width / (layer.length + 1);
        layer.forEach((id, index) => {
          positions[id] = {
            x: cursorX + step * (index + 1),
            y: 125 + level * Math.min(125, 390 / Math.max(1, layers.length - 1)),
            componentIndex,
            level
          };
        });
      });
      cursorX += width + gap;
    });
    return positions;
  }

  function initialState(graph, mode, startLabel) {
    if (!MODES.includes(mode)) throw new Error("遍历方式必须是 dfs 或 bfs。" );
    const startId = vertexId(String(startLabel ?? "").trim());
    if (!graph.vertices.some(vertex => vertex.id === startId)) throw new Error(`起点“${startLabel}”不在当前图中。`);
    const positions = computeLayout(graph, startId);
    return {
      scene: mode,
      phase: "ready",
      graph: {
        ...clone(graph),
        vertices: graph.vertices.map(vertex => ({ ...vertex, ...positions[vertex.id] }))
      },
      startId,
      currentVertexId: null,
      activeEdgeId: null,
      visitedIds: [],
      processedIds: [],
      order: [],
      stack: [],
      queue: [],
      treeEdgeIds: [],
      nonTreeEdgeIds: [],
      parentByVertex: {},
      distanceByVertex: {},
      componentRoots: [],
      componentByVertex: {},
      componentIndex: -1,
      inspectedEdgeCount: 0
    };
  }

  function rootOrder(state) {
    return [state.startId, ...state.graph.vertices.map(vertex => vertex.id).filter(id => id !== state.startId)];
  }

  function buildTraversalSteps(input, startLabel, mode) {
    const graph = typeof input === "string" ? parseGraph(input) : clone(input);
    let state = initialState(graph, mode, startLabel);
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
          removedFrontierIds: [],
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
        "建立完整图和空的遍历辅助结构。",
        "先确认全部顶点、全部边以及指定起点。",
        { vertexIds: state.graph.vertices.map(vertex => vertex.id), edgeIds: state.graph.edges.map(edge => edge.id), fieldIds: ["current"] },
        mode === "dfs" ? "DFS 将用递归栈保存尚未完成的调用。" : "BFS 将用队列保存已经发现但尚未处理的顶点。",
        { fieldIds: [mode === "dfs" ? "stack" : "queue"] },
        "所有顶点保持未访问，等待从起点建立第一棵搜索树。",
        { fieldIds: ["visited", "order", "componentRoots"] }
      ),
      [],
      { changedFieldIds: ["phase"] }
    );

    const visited = () => new Set(state.visitedIds);
    const processed = () => new Set(state.processedIds);
    const roots = rootOrder(state);

    function startComponent(rootId) {
      const before = clone(state);
      state.componentIndex += 1;
      state.componentRoots.push(rootId);
      state.componentByVertex[rootId] = state.componentIndex;
      state.parentByVertex[rootId] = null;
      state.distanceByVertex[rootId] = 0;
      state.visitedIds.push(rootId);
      state.order.push(rootId);
      state.currentVertexId = rootId;
      state.activeEdgeId = null;
      state.phase = "exploring";
      const itemId = frontierId(mode, rootId);
      if (mode === "dfs") state.stack.push({ id: itemId, vertexId: rootId, nextNeighborIndex: 0 });
      else state.queue.push({ id: itemId, vertexId: rootId });
      push(
        "start-component",
        before,
        state,
        action(
          state.componentIndex === 0 ? "从指定起点开始第一棵搜索树。" : "当前连通分量结束，选择下一个未访问顶点建立新树。",
          "查看按“指定起点优先、其余顶点按编号”选出的未访问根。",
          { vertexIds: [rootId], fieldIds: ["componentRoots"] },
          "该顶点尚未访问，因此必须成为当前搜索树的根。",
          { vertexIds: [rootId], fieldIds: ["visited"] },
          mode === "dfs" ? "标记根并压入递归栈。" : "标记根并入队；BFS 在入队时就标记访问。",
          { vertexIds: [rootId], frontierIds: [itemId], fieldIds: ["visited", "order", mode === "dfs" ? "stack" : "queue"] }
        ),
        [],
        { addedVertexIds: [rootId], changedFieldIds: ["visited", "order", "componentRoots", mode === "dfs" ? "stack" : "queue"] }
      );
    }

    if (mode === "dfs") {
      while (state.visitedIds.length < state.graph.vertices.length) {
        const nextRoot = roots.find(id => !visited().has(id));
        startComponent(nextRoot);
        while (state.stack.length) {
          const topIndex = state.stack.length - 1;
          const frame = state.stack[topIndex];
          const neighbors = state.graph.adjacency[frame.vertexId];
          if (frame.nextNeighborIndex < neighbors.length) {
            const neighbor = neighbors[frame.nextNeighborIndex];
            const before = clone(state);
            state.stack[topIndex].nextNeighborIndex += 1;
            state.currentVertexId = frame.vertexId;
            state.activeEdgeId = neighbor.edgeId;
            state.inspectedEdgeCount += 1;
            if (!visited().has(neighbor.vertexId)) {
              state.visitedIds.push(neighbor.vertexId);
              state.order.push(neighbor.vertexId);
              state.treeEdgeIds.push(neighbor.edgeId);
              state.parentByVertex[neighbor.vertexId] = frame.vertexId;
              state.componentByVertex[neighbor.vertexId] = state.componentIndex;
              state.distanceByVertex[neighbor.vertexId] = state.distanceByVertex[frame.vertexId] + 1;
              const childFrameId = frontierId(mode, neighbor.vertexId);
              state.stack.push({ id: childFrameId, vertexId: neighbor.vertexId, nextNeighborIndex: 0 });
              state.currentVertexId = neighbor.vertexId;
              push(
                "dfs-discover",
                before,
                state,
                action(
                  "沿当前边深入一个尚未访问的邻接点。",
                  "查看递归栈顶顶点及其下一个邻接点。",
                  { vertexIds: [frame.vertexId, neighbor.vertexId], edgeIds: [neighbor.edgeId], frontierIds: [frame.id] },
                  "邻接点未访问，因此该边成为 DFS 搜索树边。",
                  { vertexIds: [neighbor.vertexId], edgeIds: [neighbor.edgeId], fieldIds: ["visited", "parent"] },
                  "标记邻接点、记录父结点并压入新的递归栈帧，搜索深度增加 1。",
                  { vertexIds: [neighbor.vertexId], edgeIds: [neighbor.edgeId], frontierIds: [childFrameId], fieldIds: ["visited", "order", "stack"] }
                ),
                [
                  { objectId: neighbor.vertexId, from: frame.vertexId, to: neighbor.vertexId, label: "沿树边深入" },
                  { objectId: childFrameId, from: neighbor.vertexId, to: childFrameId, label: "压入递归栈" }
                ],
                { addedVertexIds: [neighbor.vertexId], addedEdgeIds: [neighbor.edgeId], changedFieldIds: ["visited", "order", "stack", "parent"] }
              );
            } else {
              const isTreeEdge = state.treeEdgeIds.includes(neighbor.edgeId);
              if (!isTreeEdge && !state.nonTreeEdgeIds.includes(neighbor.edgeId)) state.nonTreeEdgeIds.push(neighbor.edgeId);
              push(
                "dfs-skip-visited",
                before,
                state,
                action(
                  "当前邻接点已经访问，不再递归。",
                  "查看栈顶顶点、当前边和边另一端的访问状态。",
                  { vertexIds: [frame.vertexId, neighbor.vertexId], edgeIds: [neighbor.edgeId], frontierIds: [frame.id] },
                  "若邻接点已访问，继续深入会重复访问或沿无向父边返回。",
                  { vertexIds: [neighbor.vertexId], edgeIds: [neighbor.edgeId], fieldIds: ["visited"] },
                  isTreeEdge ? "保留既有树边，只把邻接游标移到下一项。" : "把它识别为非树边，并继续检查下一个邻接点。",
                  { vertexIds: [frame.vertexId], edgeIds: [neighbor.edgeId], frontierIds: [frame.id], fieldIds: ["stack"] }
                ),
                [],
                { addedEdgeIds: isTreeEdge ? [] : [neighbor.edgeId], changedFieldIds: ["stack"] }
              );
            }
          } else {
            const before = clone(state);
            const finished = state.stack.pop();
            if (!processed().has(finished.vertexId)) state.processedIds.push(finished.vertexId);
            const parentFrame = state.stack.at(-1) || null;
            state.currentVertexId = parentFrame?.vertexId || null;
            state.activeEdgeId = null;
            state.phase = parentFrame ? "backtracking" : "component-complete";
            const parentEdge = parentFrame ? edgeId(
              state.graph.vertices.find(vertex => vertex.id === finished.vertexId).label,
              state.graph.vertices.find(vertex => vertex.id === parentFrame.vertexId).label
            ) : null;
            push(
              parentFrame ? "dfs-backtrack" : "finish-component",
              before,
              state,
              action(
                parentFrame ? "当前顶点没有未访问邻接点，递归返回父顶点。" : "递归栈清空，当前连通分量遍历完成。",
                "查看栈顶帧的邻接游标是否已经到达末尾。",
                { vertexIds: [finished.vertexId], frontierIds: [finished.id], fieldIds: ["stack"] },
                "没有剩余邻接点，当前调用已经完成。",
                { vertexIds: [finished.vertexId], fieldIds: ["processed"] },
                parentFrame ? "弹出当前帧并沿搜索树边回到父顶点，继续父顶点的下一邻接项。" : "弹出根帧；若还有未访问顶点，随后建立下一棵搜索树。",
                { vertexIds: [finished.vertexId, parentFrame?.vertexId].filter(Boolean), edgeIds: parentEdge ? [parentEdge] : [], fieldIds: ["processed", "stack"] }
              ),
              parentFrame ? [{ objectId: parentFrame.vertexId, from: finished.vertexId, to: parentFrame.vertexId, label: "递归返回" }] : [],
              { removedFrontierIds: [finished.id], changedFieldIds: ["processed", "stack", "current"] }
            );
          }
        }
      }
    } else {
      while (state.visitedIds.length < state.graph.vertices.length) {
        const nextRoot = roots.find(id => !visited().has(id));
        startComponent(nextRoot);
        while (state.queue.length) {
          let before = clone(state);
          const item = state.queue.shift();
          state.currentVertexId = item.vertexId;
          state.activeEdgeId = null;
          state.phase = "scanning";
          push(
            "bfs-dequeue",
            before,
            state,
            action(
              "取出队头顶点，开始扫描它的邻接点。",
              "查看队头以及队列中其余已发现顶点。",
              { vertexIds: [item.vertexId], frontierIds: [item.id], fieldIds: ["queue"] },
              "BFS 必须按先进先出顺序展开，才能逐层推进。",
              { frontierIds: [item.id], fieldIds: ["queue", "distance"] },
              "队头出队并成为当前顶点；队中其他顶点保持原顺序。",
              { vertexIds: [item.vertexId], fieldIds: ["current", "queue"] }
            ),
            [{ objectId: item.vertexId, from: item.id, to: item.vertexId, label: "队头出队" }],
            { removedFrontierIds: [item.id], changedFieldIds: ["queue", "current"] }
          );

          for (const neighbor of state.graph.adjacency[item.vertexId]) {
            before = clone(state);
            state.activeEdgeId = neighbor.edgeId;
            state.inspectedEdgeCount += 1;
            if (!visited().has(neighbor.vertexId)) {
              state.visitedIds.push(neighbor.vertexId);
              state.order.push(neighbor.vertexId);
              state.treeEdgeIds.push(neighbor.edgeId);
              state.parentByVertex[neighbor.vertexId] = item.vertexId;
              state.componentByVertex[neighbor.vertexId] = state.componentIndex;
              state.distanceByVertex[neighbor.vertexId] = state.distanceByVertex[item.vertexId] + 1;
              const queueItemId = frontierId(mode, neighbor.vertexId);
              state.queue.push({ id: queueItemId, vertexId: neighbor.vertexId });
              push(
                "bfs-discover",
                before,
                state,
                action(
                  "发现当前顶点的一个未访问邻接点。",
                  "查看当前顶点、这条边以及邻接点的访问状态。",
                  { vertexIds: [item.vertexId, neighbor.vertexId], edgeIds: [neighbor.edgeId] },
                  "邻接点尚未访问；其层数应为当前顶点层数加 1。",
                  { vertexIds: [item.vertexId, neighbor.vertexId], edgeIds: [neighbor.edgeId], fieldIds: ["visited", "distance"] },
                  "立即标记邻接点、记录父边和距离，再放到队尾；这能避免它被重复入队。",
                  { vertexIds: [neighbor.vertexId], edgeIds: [neighbor.edgeId], frontierIds: [queueItemId], fieldIds: ["visited", "order", "queue", "parent", "distance"] }
                ),
                [
                  { objectId: neighbor.vertexId, from: item.vertexId, to: neighbor.vertexId, label: "发现邻接点" },
                  { objectId: queueItemId, from: neighbor.vertexId, to: queueItemId, label: "进入队尾" }
                ],
                { addedVertexIds: [neighbor.vertexId], addedEdgeIds: [neighbor.edgeId], changedFieldIds: ["visited", "order", "queue", "parent", "distance"] }
              );
            } else {
              const isTreeEdge = state.treeEdgeIds.includes(neighbor.edgeId);
              if (!isTreeEdge && !state.nonTreeEdgeIds.includes(neighbor.edgeId)) state.nonTreeEdgeIds.push(neighbor.edgeId);
              push(
                "bfs-skip-visited",
                before,
                state,
                action(
                  "邻接点已经被发现，不重复入队。",
                  "查看当前边另一端是否已经在访问序列或队列中。",
                  { vertexIds: [item.vertexId, neighbor.vertexId], edgeIds: [neighbor.edgeId], fieldIds: ["visited"] },
                  "BFS 在入队时标记访问，因此已访问意味着它已有唯一的首次发现路径。",
                  { vertexIds: [neighbor.vertexId], fieldIds: ["visited", "queue"] },
                  isTreeEdge ? "保留既有搜索树边，继续扫描。" : "把它识别为非树边，且不改变队列。",
                  { vertexIds: [item.vertexId], edgeIds: [neighbor.edgeId], fieldIds: ["queue"] }
                ),
                [],
                { addedEdgeIds: isTreeEdge ? [] : [neighbor.edgeId] }
              );
            }
          }

          before = clone(state);
          if (!processed().has(item.vertexId)) state.processedIds.push(item.vertexId);
          state.currentVertexId = null;
          state.activeEdgeId = null;
          state.phase = state.queue.length ? "ready-next" : "component-complete";
          push(
            "bfs-finish-vertex",
            before,
            state,
            action(
              "当前顶点的全部邻接点已经扫描完成。",
              "查看当前顶点的完整邻接表和扫描结果。",
              { vertexIds: [item.vertexId], edgeIds: state.graph.adjacency[item.vertexId].map(entry => entry.edgeId) },
              "每个未访问邻接点都已在扫描时入队，当前顶点不再承担后续发现工作。",
              { vertexIds: [item.vertexId], fieldIds: ["queue", "visited"] },
              state.queue.length ? "标记当前顶点处理完毕，下一步继续取新的队头。" : "标记当前顶点处理完毕；队列为空，本连通分量结束。",
              { vertexIds: [item.vertexId], frontierIds: state.queue.map(entry => entry.id), fieldIds: ["processed", "queue"] }
            ),
            [],
            { changedFieldIds: ["processed", "current"] }
          );
        }
      }
    }

    const beforeComplete = clone(state);
    state.phase = "complete";
    state.currentVertexId = null;
    state.activeEdgeId = null;
    push(
      "complete",
      beforeComplete,
      state,
      action(
        "所有顶点均已访问，搜索森林构造完成。",
        "检查访问序列、分量根和搜索树边。",
        { vertexIds: state.visitedIds, edgeIds: state.treeEdgeIds, fieldIds: ["order", "componentRoots"] },
        "访问顶点数等于图的顶点数，且辅助结构为空。",
        { vertexIds: state.visitedIds, fieldIds: [mode === "dfs" ? "stack" : "queue", "visited"] },
        mode === "dfs" ? "得到 DFS 森林和完成顺序；递归栈为空。" : "得到 BFS 森林与各分量内的最短层数；队列为空。",
        { vertexIds: state.processedIds, edgeIds: state.treeEdgeIds, fieldIds: ["processed", "order", "distance"] }
      ),
      [],
      { changedFieldIds: ["phase"] }
    );
    return steps;
  }

  function stateObjectIds(state) {
    return new Set([
      ...state.graph.vertices.map(vertex => vertex.id),
      ...state.graph.edges.map(edge => edge.id),
      ...state.stack.map(item => item.id),
      ...state.queue.map(item => item.id),
      "graph-zone", "frontier-zone", "order-zone", "forest-zone"
    ]);
  }

  function validateSnapshot(state, mode = state.scene) {
    const issues = [];
    if (!MODES.includes(mode) || state.scene !== mode) issues.push("场景模式无效或发生漂移。" );
    const vertexIds = new Set(state.graph.vertices.map(vertex => vertex.id));
    const edgeIds = new Set(state.graph.edges.map(edge => edge.id));
    const unique = (values, name) => {
      if (new Set(values).size !== values.length) issues.push(`${name} 出现重复对象。`);
    };
    unique(state.visitedIds, "visitedIds");
    unique(state.processedIds, "processedIds");
    unique(state.order, "order");
    unique(state.treeEdgeIds, "treeEdgeIds");
    unique(state.nonTreeEdgeIds, "nonTreeEdgeIds");
    if (state.visitedIds.some(id => !vertexIds.has(id))) issues.push("visitedIds 引用了不存在的顶点。" );
    if (state.processedIds.some(id => !state.visitedIds.includes(id))) issues.push("processedIds 不是 visitedIds 的子集。" );
    if (JSON.stringify(state.order) !== JSON.stringify(state.visitedIds)) issues.push("访问序列与首次标记顺序不一致。" );
    if ([...state.treeEdgeIds, ...state.nonTreeEdgeIds].some(id => !edgeIds.has(id))) issues.push("边分类引用了不存在的边。" );
    if (state.treeEdgeIds.some(id => state.nonTreeEdgeIds.includes(id))) issues.push("同一条边同时被标记为树边和非树边。" );
    if (state.treeEdgeIds.length !== Math.max(0, state.visitedIds.length - state.componentRoots.length)) issues.push("搜索树边数不等于已访问顶点数减分量数。" );
    state.visitedIds.forEach(id => {
      const parent = state.parentByVertex[id];
      if (state.componentRoots.includes(id)) {
        if (parent !== null) issues.push(`${id} 是分量根但 parent 不为 null。`);
      } else if (!parent || !vertexIds.has(parent)) issues.push(`${id} 缺少有效父顶点。`);
    });
    if (mode === "dfs") {
      if (state.queue.length) issues.push("DFS 状态不应使用队列。" );
      unique(state.stack.map(item => item.vertexId), "DFS 栈");
      state.stack.forEach((frame, index) => {
        if (!state.visitedIds.includes(frame.vertexId)) issues.push("DFS 栈包含未访问顶点。" );
        if (frame.nextNeighborIndex < 0 || frame.nextNeighborIndex > state.graph.adjacency[frame.vertexId].length) issues.push("DFS 邻接游标越界。" );
        if (index > 0 && state.parentByVertex[frame.vertexId] !== state.stack[index - 1].vertexId) issues.push("DFS 栈不构成当前递归路径。" );
      });
    } else {
      if (state.stack.length) issues.push("BFS 状态不应使用递归栈。" );
      unique(state.queue.map(item => item.vertexId), "BFS 队列");
      state.queue.forEach(item => {
        if (!state.visitedIds.includes(item.vertexId)) issues.push("BFS 队列包含未访问顶点。" );
        if (state.processedIds.includes(item.vertexId)) issues.push("已经处理完成的顶点仍留在 BFS 队列。" );
      });
      state.visitedIds.forEach(id => {
        if (state.componentRoots.includes(id)) {
          if (state.distanceByVertex[id] !== 0) issues.push("BFS 分量根距离不为 0。" );
          return;
        }
        const parent = state.parentByVertex[id];
        if (parent && state.distanceByVertex[id] !== state.distanceByVertex[parent] + 1) issues.push("BFS 层数不满足父层加 1。" );
      });
    }
    if (state.phase === "complete") {
      if (state.visitedIds.length !== vertexIds.size || state.processedIds.length !== vertexIds.size) issues.push("完成态没有覆盖全部顶点。" );
      if (state.stack.length || state.queue.length) issues.push("完成态辅助结构未清空。" );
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
      REF_FIELDS.forEach(field => {
        ["look", "decision", "result"].forEach(stage => {
          const values = step.action?.[stage]?.refs?.[field];
          if (!Array.isArray(values)) issues.push(`${prefix}/${stage}.${field} 不是数组。`);
          (values || []).forEach(id => {
            if (field === "fieldIds") {
              if (!FIELD_IDS.has(id)) issues.push(`${prefix}/${stage} 引用了未知字段 ${id}。`);
            } else if (!union.has(id)) issues.push(`${prefix}/${stage} 引用了不存在的对象 ${id}。`);
          });
        });
      });
      ["summary", "look", "decision", "result"].forEach(part => {
        const text = part === "summary" ? step.action?.summary : step.action?.[part]?.text;
        if (typeof text !== "string" || !text.trim()) issues.push(`${prefix} 缺少 ${part} 文本。`);
      });
      const resultRefs = new Set(REF_FIELDS.flatMap(field => step.action?.result?.refs?.[field] || []));
      (step.motions || []).forEach(motion => {
        if (!union.has(motion.from) || !union.has(motion.to)) issues.push(`${prefix} 的运动端点不存在：${motion.from} → ${motion.to}。`);
        if (!resultRefs.has(motion.objectId)) issues.push(`${prefix} 的运动 ${motion.objectId} 没有与“发生什么”绑定。`);
      });
      previous = step;
    });
    return { valid: issues.length === 0, issues };
  }

  function labelsFromIds(graph, ids) {
    const labels = new Map(graph.vertices.map(vertex => [vertex.id, vertex.label]));
    return ids.map(id => labels.get(id));
  }

  function referenceOrder(input, startLabel, mode) {
    const graph = typeof input === "string" ? parseGraph(input) : clone(input);
    const startId = vertexId(startLabel);
    const roots = [startId, ...graph.vertices.map(vertex => vertex.id).filter(id => id !== startId)];
    const seen = new Set();
    const order = [];
    if (mode === "dfs") {
      function visit(id) {
        seen.add(id);
        order.push(id);
        graph.adjacency[id].forEach(neighbor => { if (!seen.has(neighbor.vertexId)) visit(neighbor.vertexId); });
      }
      roots.forEach(id => { if (!seen.has(id)) visit(id); });
    } else {
      roots.forEach(rootId => {
        if (seen.has(rootId)) return;
        seen.add(rootId);
        order.push(rootId);
        const queue = [rootId];
        while (queue.length) {
          const id = queue.shift();
          graph.adjacency[id].forEach(neighbor => {
            if (seen.has(neighbor.vertexId)) return;
            seen.add(neighbor.vertexId);
            order.push(neighbor.vertexId);
            queue.push(neighbor.vertexId);
          });
        }
      });
    }
    return labelsFromIds(graph, order);
  }

  const PRESETS = {
    dfs: [
      {
        id: "dfs-cycle-backtrack",
        label: "环与分支：深入、跳过、回溯",
        graph: "A-B, A-C, B-D, B-E, C-F, E-F, D-G",
        start: "A",
        expectedOrder: ["A", "B", "D", "G", "E", "F", "C"]
      },
      {
        id: "dfs-disconnected",
        label: "非连通图：形成 DFS 森林",
        graph: "A-B, B-C, D-E, D-F, G",
        start: "D",
        expectedOrder: ["D", "E", "F", "A", "B", "C", "G"]
      }
    ],
    bfs: [
      {
        id: "bfs-layer-cycle",
        label: "分层推进：重复发现被抑制",
        graph: "A-B, A-C, B-D, B-E, C-F, E-F, D-G",
        start: "A",
        expectedOrder: ["A", "B", "C", "D", "E", "F", "G"]
      },
      {
        id: "bfs-disconnected",
        label: "非连通图：形成 BFS 森林",
        graph: "A-B, B-C, D-E, D-F, G",
        start: "D",
        expectedOrder: ["D", "E", "F", "A", "B", "C", "G"]
      }
    ]
  };

  function validatePresetSuite() {
    const issues = [];
    MODES.forEach(mode => {
      PRESETS[mode].forEach(preset => {
        const steps = buildTraversalSteps(preset.graph, preset.start, mode);
        const report = validateSteps(steps, mode);
        if (!report.valid) issues.push(`${mode}/${preset.id}：${report.issues.join("；")}`);
        const finalState = steps.at(-1).state;
        const actual = labelsFromIds(finalState.graph, finalState.order);
        if (JSON.stringify(actual) !== JSON.stringify(preset.expectedOrder)) issues.push(`${mode}/${preset.id} 的访问序列错误。`);
        const reference = referenceOrder(preset.graph, preset.start, mode);
        if (JSON.stringify(actual) !== JSON.stringify(reference)) issues.push(`${mode}/${preset.id} 与独立遍历实现不一致。`);
      });
    });
    return { valid: issues.length === 0, issues };
  }

  return {
    MODES,
    PRESETS,
    REF_FIELDS,
    parseGraph,
    computeLayout,
    buildTraversalSteps,
    validateSnapshot,
    validateSteps,
    referenceOrder,
    labelsFromIds,
    __test: { validatePresetSuite, vertexId, edgeId, frontierId }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/graph-traversal-model.js");
