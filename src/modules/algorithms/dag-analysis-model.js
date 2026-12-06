(function attachDagAnalysisModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DagAnalysisModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createDagAnalysisModel() {
  "use strict";

  const MODES = ["topological", "critical-path"];
  const REF_FIELDS = ["vertexIds", "edgeIds", "queueItemIds", "orderItemIds", "tableRowIds", "activityRowIds", "fieldIds"];
  const FIELD_IDS = new Set(["indegree", "queue", "order", "earliest", "latest", "activity", "duration", "cycle", "result", "current"]);
  const clone = value => JSON.parse(JSON.stringify(value));
  const compareText = (left, right) => String(left).localeCompare(String(right), "zh-CN");
  const vertexId = label => `dag:vertex:${label}`;
  const edgeId = (from, to) => `dag:edge:${from}->${to}`;
  const queueItemId = id => `dag:queue:${id}`;
  const orderItemId = id => `dag:order:${id}`;
  const tableRowId = id => `dag:row:${id}`;
  const activityRowId = id => `dag:activity:${id}`;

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

  function parseActivityGraph(input) {
    const tokens = String(input ?? "").split(/[,;，；\n]+/).map(token => token.trim()).filter(Boolean);
    if (!tokens.length) throw new Error("请至少输入一个顶点或一条活动边，例如 A>B:3, A>C:2。");
    const labels = new Set();
    const pairs = new Map();
    tokens.forEach(token => {
      if (!token.includes(":")) {
        assertLabel(token);
        labels.add(token);
        return;
      }
      const match = token.match(/^\s*([^:>→]+?)\s*(?:>|→)\s*([^:]+?)\s*:\s*(\d+)\s*$/);
      if (!match) throw new Error(`“${token}”不是有效活动边；请写成 A>B:3。`);
      const from = match[1].trim();
      const to = match[2].trim();
      const duration = Number(match[3]);
      assertLabel(from);
      assertLabel(to);
      if (from === to) throw new Error(`当前实验不接受自环“${token}”。`);
      if (!Number.isSafeInteger(duration) || duration < 1 || duration > 99) throw new Error(`活动“${token}”的持续时间须为 1～99 的整数。`);
      labels.add(from);
      labels.add(to);
      const key = `${from}\u0000${to}`;
      if (pairs.has(key)) throw new Error(`活动边 ${from}→${to} 重复出现。`);
      pairs.set(key, { id: edgeId(from, to), from: vertexId(from), to: vertexId(to), labels: [from, to], duration });
    });
    if (labels.size > 8) throw new Error("为保证完整图、入度表和时刻表同屏，顶点数暂限 8 个。");
    if (pairs.size > 18) throw new Error("为保证活动标签可读，当前实验台最多接受 18 条边。");
    const vertices = [...labels].sort(compareText).map((label, index) => ({ id: vertexId(label), label, index }));
    const edges = [...pairs.values()].sort((left, right) => compareText(left.id, right.id));
    const outgoing = Object.fromEntries(vertices.map(vertex => [vertex.id, []]));
    const incoming = Object.fromEntries(vertices.map(vertex => [vertex.id, []]));
    edges.forEach(edge => {
      outgoing[edge.from].push({ edgeId: edge.id, vertexId: edge.to, duration: edge.duration });
      incoming[edge.to].push({ edgeId: edge.id, vertexId: edge.from, duration: edge.duration });
    });
    const labelById = new Map(vertices.map(vertex => [vertex.id, vertex.label]));
    [...Object.values(outgoing), ...Object.values(incoming)].forEach(list => list.sort((left, right) => compareText(labelById.get(left.vertexId), labelById.get(right.vertexId)) || left.duration - right.duration));
    return { directed: true, weighted: true, vertices, edges, outgoing, incoming };
  }

  function topologicalReference(graph) {
    const indegree = Object.fromEntries(graph.vertices.map(vertex => [vertex.id, graph.incoming[vertex.id].length]));
    const queue = graph.vertices.map(vertex => vertex.id).filter(id => indegree[id] === 0).sort(compareText);
    const order = [];
    while (queue.length) {
      const current = queue.shift();
      order.push(current);
      graph.outgoing[current].forEach(item => {
        indegree[item.vertexId] -= 1;
        if (indegree[item.vertexId] === 0) {
          queue.push(item.vertexId);
          queue.sort(compareText);
        }
      });
    }
    return { order, acyclic: order.length === graph.vertices.length, remainingIds: graph.vertices.map(vertex => vertex.id).filter(id => !order.includes(id)) };
  }

  function computeLayout(graph) {
    const reference = topologicalReference(graph);
    const positions = {};
    if (!reference.acyclic) {
      const radiusX = 235;
      const radiusY = 220;
      graph.vertices.forEach((vertex, index) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * index) / graph.vertices.length;
        positions[vertex.id] = { x: Math.round(350 + radiusX * Math.cos(angle)), y: Math.round(355 + radiusY * Math.sin(angle)), layer: 0 };
      });
      return positions;
    }
    const layerByVertex = Object.fromEntries(graph.vertices.map(vertex => [vertex.id, 0]));
    reference.order.forEach(id => graph.outgoing[id].forEach(item => {
      layerByVertex[item.vertexId] = Math.max(layerByVertex[item.vertexId], layerByVertex[id] + 1);
    }));
    const maxLayer = Math.max(0, ...Object.values(layerByVertex));
    const groups = new Map();
    graph.vertices.forEach(vertex => {
      const layer = layerByVertex[vertex.id];
      if (!groups.has(layer)) groups.set(layer, []);
      groups.get(layer).push(vertex);
    });
    groups.forEach(group => group.sort((a, b) => compareText(a.label, b.label)));
    groups.forEach((group, layer) => {
      const x = maxLayer === 0 ? 350 : 80 + (540 * layer) / maxLayer;
      const gap = Math.min(150, 470 / Math.max(1, group.length));
      const startY = 345 - ((group.length - 1) * gap) / 2;
      group.forEach((vertex, index) => {
        positions[vertex.id] = { x: Math.round(x), y: Math.round(startY + index * gap), layer };
      });
    });
    return positions;
  }

  function withLayout(graph) {
    const positions = computeLayout(graph);
    return { ...graph, vertices: graph.vertices.map(vertex => ({ ...vertex, ...positions[vertex.id] })) };
  }

  function assertCriticalPathPreconditions(graph) {
    const reference = topologicalReference(graph);
    if (!reference.acyclic) throw new Error("关键路径只适用于有向无环的 AOE 网；当前输入含有有向环。");
    const sources = graph.vertices.filter(vertex => graph.incoming[vertex.id].length === 0);
    const sinks = graph.vertices.filter(vertex => graph.outgoing[vertex.id].length === 0);
    if (sources.length !== 1 || sinks.length !== 1) throw new Error("当前关键路径实验要求 AOE 网恰有一个源点和一个汇点；可添加虚拟源点或虚拟汇点统一多源、多汇。" );
    return { sourceId: sources[0].id, sinkId: sinks[0].id, order: reference.order };
  }

  function baseState(graph, mode) {
    const indegree = Object.fromEntries(graph.vertices.map(vertex => [vertex.id, graph.incoming[vertex.id].length]));
    return {
      scene: mode,
      graph,
      phase: "created",
      inDegreeByVertex: indegree,
      queueIds: graph.vertices.map(vertex => vertex.id).filter(id => indegree[id] === 0).sort(compareText),
      topologicalOrder: [],
      processedEdgeIds: [],
      earliestByVertex: Object.fromEntries(graph.vertices.map(vertex => [vertex.id, 0])),
      latestByVertex: Object.fromEntries(graph.vertices.map(vertex => [vertex.id, null])),
      criticalEdgeIds: [],
      currentVertexId: null,
      currentEdgeId: null,
      currentActivity: null,
      projectDuration: null,
      cycleDetected: false
    };
  }

  function buildDagAnalysisSteps(input, mode) {
    if (!MODES.includes(mode)) throw new Error(`未知 DAG 算法“${mode}”。`);
    const graph = withLayout(parseActivityGraph(input));
    const criticalMeta = mode === "critical-path" ? assertCriticalPathPreconditions(graph) : null;
    const state = baseState(graph, mode);
    const steps = [];

    function push(atom, before, after, actionData, motions = [], delta = {}) {
      steps.push({
        id: `dag:${mode}:${String(steps.length + 1).padStart(3, "0")}:${atom}`,
        atom,
        beforeState: clone(before),
        state: clone(after),
        action: actionData,
        motions: clone(motions),
        delta: {
          changedVertexIds: [], changedEdgeIds: [], changedQueueItemIds: [], changedOrderItemIds: [],
          changedTableRowIds: [], changedActivityRowIds: [], changedFieldIds: [], ...clone(delta)
        }
      });
    }

    const beforeInitialize = clone(state);
    state.phase = "initialized";
    push(
      "initialize", beforeInitialize, state,
      action(
        "建立完整活动网络，并计算每个顶点的初始入度。",
        "先核对全部顶点、活动方向和持续时间；后续删边只改变状态，完整图仍保留为上下文。",
        { vertexIds: graph.vertices.map(vertex => vertex.id), edgeIds: graph.edges.map(edge => edge.id) },
        "入度为 0 的顶点当前没有尚未完成的前置事件，可以进入零入度队列。",
        { tableRowIds: graph.vertices.map(vertex => tableRowId(vertex.id)), fieldIds: ["indegree", "queue"] },
        `初始零入度队列为：${state.queueIds.map(labelOf).join("、") || "空"}。`,
        { queueItemIds: state.queueIds.map(queueItemId), fieldIds: ["queue"] }
      ), [], { changedFieldIds: ["phase", "indegree", "queue"] }
    );

    if (mode === "topological") buildTopological();
    else buildCriticalPath();
    return steps;

    function selectZero(atom) {
      const chosen = state.queueIds[0];
      const before = clone(state);
      state.phase = mode === "topological" ? "sorting" : "forward";
      state.queueIds.shift();
      state.topologicalOrder.push(chosen);
      state.currentVertexId = chosen;
      push(
        atom, before, state,
        action(
          `从零入度队列取出 ${labelOf(chosen)}。`,
          "观察队头以及当前所有入度为 0 的候选顶点。",
          { vertexIds: [chosen], queueItemIds: before.queueIds.map(queueItemId), tableRowIds: before.queueIds.map(tableRowId), fieldIds: ["queue", "indegree"] },
          `${labelOf(chosen)} 没有尚未处理的前驱，可以安全排在当前拓扑序末尾。`,
          { vertexIds: [chosen], queueItemIds: [queueItemId(chosen)], fieldIds: ["order"] },
          `把 ${labelOf(chosen)} 移入拓扑序第 ${state.topologicalOrder.length} 位，并准备处理其出边。`,
          { vertexIds: [chosen], orderItemIds: [orderItemId(chosen)], fieldIds: ["queue", "order", "current"] }
        ),
        [{ objectId: orderItemId(chosen), from: queueItemId(chosen), to: orderItemId(chosen), label: "零入度顶点进入拓扑序" }],
        { changedVertexIds: [chosen], changedQueueItemIds: [queueItemId(chosen)], changedOrderItemIds: [orderItemId(chosen)], changedFieldIds: ["queue", "order", "current"] }
      );
      return chosen;
    }

    function processOutgoing(chosen, atomPrefix, updateEarliest) {
      graph.outgoing[chosen].forEach(item => {
        const edge = graph.edges.find(candidate => candidate.id === item.edgeId);
        const before = clone(state);
        state.currentEdgeId = edge.id;
        state.processedEdgeIds.push(edge.id);
        state.inDegreeByVertex[edge.to] -= 1;
        const becameZero = state.inDegreeByVertex[edge.to] === 0;
        if (updateEarliest) {
          const candidate = state.earliestByVertex[edge.from] + edge.duration;
          if (candidate > state.earliestByVertex[edge.to]) state.earliestByVertex[edge.to] = candidate;
        }
        if (becameZero) {
          state.queueIds.push(edge.to);
          state.queueIds.sort(compareText);
        }
        const earliestChanged = updateEarliest && state.earliestByVertex[edge.to] !== before.earliestByVertex[edge.to];
        const atom = updateEarliest
          ? `${atomPrefix}-${earliestChanged ? "update" : "keep"}${becameZero ? "-enqueue" : ""}`
          : `${atomPrefix}${becameZero ? "-enqueue" : ""}`;
        const candidateText = updateEarliest ? `；同时比较 ve[${edge.labels[1]}] 与 ve[${edge.labels[0]}]+${edge.duration}` : "";
        push(
          atom, before, state,
          action(
            `处理活动 ${edge.labels[0]}→${edge.labels[1]}，它在完整图中保留但不再贡献剩余入度。`,
            "沿当前顶点的这条出边定位终点及其入度行。",
            { vertexIds: [edge.from, edge.to], edgeIds: [edge.id], tableRowIds: [tableRowId(edge.to)] },
            `剩余入度 ${before.inDegreeByVertex[edge.to]}−1=${state.inDegreeByVertex[edge.to]}${candidateText}。`,
            { edgeIds: [edge.id], tableRowIds: [tableRowId(edge.to)], fieldIds: ["indegree", ...(updateEarliest ? ["earliest"] : [])] },
            `${edge.labels[1]} 的剩余入度变为 ${state.inDegreeByVertex[edge.to]}${becameZero ? "，因此进入零入度队列" : ""}${updateEarliest ? `；ve=${state.earliestByVertex[edge.to]}` : ""}。`,
            { edgeIds: [edge.id], vertexIds: [edge.to], tableRowIds: [tableRowId(edge.to)], queueItemIds: becameZero ? [queueItemId(edge.to)] : [], fieldIds: ["indegree", "queue", ...(updateEarliest ? ["earliest"] : [])] }
          ),
          becameZero
            ? [{ objectId: queueItemId(edge.to), from: edge.id, to: queueItemId(edge.to), label: "入度归零后进入候选队列" }]
            : earliestChanged ? [{ objectId: tableRowId(edge.to), from: edge.id, to: tableRowId(edge.to), label: "最长前缀时间写入 ve" }] : [],
          {
            changedEdgeIds: [edge.id], changedVertexIds: [edge.to],
            changedQueueItemIds: becameZero ? [queueItemId(edge.to)] : [], changedTableRowIds: [tableRowId(edge.to)],
            changedFieldIds: ["indegree", ...(becameZero ? ["queue"] : []), ...(earliestChanged ? ["earliest"] : [])]
          }
        );
      });
      state.currentEdgeId = null;
      state.currentVertexId = null;
    }

    function buildTopological() {
      while (state.queueIds.length) {
        const chosen = selectZero("topo-select-zero");
        processOutgoing(chosen, "topo-remove-edge", false);
      }
      if (state.topologicalOrder.length < graph.vertices.length) {
        const before = clone(state);
        state.phase = "cycle";
        state.cycleDetected = true;
        const remaining = graph.vertices.map(vertex => vertex.id).filter(id => !state.topologicalOrder.includes(id));
        push(
          "topo-cycle-detected", before, state,
          action(
            "零入度队列已空，但图中仍有未输出顶点。",
            "观察所有剩余入度大于 0 的顶点和它们之间尚未处理的边。",
            { vertexIds: remaining, tableRowIds: remaining.map(tableRowId), fieldIds: ["indegree", "queue"] },
            "若仍有顶点却找不到入度为 0 的顶点，这些前驱依赖形成了有向环。",
            { vertexIds: remaining, edgeIds: graph.edges.filter(edge => remaining.includes(edge.from) && remaining.includes(edge.to)).map(edge => edge.id), fieldIds: ["cycle"] },
            "判定该图不是 DAG，因此不存在覆盖全部顶点的拓扑序列。",
            { vertexIds: remaining, fieldIds: ["cycle", "result"] }
          ), [], { changedVertexIds: remaining, changedFieldIds: ["phase", "cycle", "result"] }
        );
      }
      const before = clone(state);
      state.phase = "complete";
      push(
        "complete", before, state,
        action(
          state.cycleDetected ? "拓扑检测结束：图中存在有向环。" : "拓扑排序完成。",
          "核对输出顶点数与原图顶点数，并检查每条边的起点是否位于终点之前。",
          { orderItemIds: state.topologicalOrder.map(orderItemId), edgeIds: graph.edges.map(edge => edge.id), fieldIds: ["order"] },
          state.cycleDetected ? "输出数少于顶点数，不能形成完整拓扑序。" : "每条活动边 u→v 都满足 u 在拓扑序中先于 v。",
          { fieldIds: [state.cycleDetected ? "cycle" : "order", "result"] },
          state.cycleDetected ? "保留已输出前缀并标出环上剩余顶点。" : `得到稳定拓扑序：${state.topologicalOrder.map(labelOf).join(" → ")}。`,
          { orderItemIds: state.topologicalOrder.map(orderItemId), fieldIds: ["result"] }
        ), [], { changedFieldIds: ["phase", "result"] }
      );
    }

    function buildCriticalPath() {
      while (state.queueIds.length) {
        const chosen = selectZero("critical-forward-select");
        processOutgoing(chosen, "critical-forward", true);
      }
      const beforeLatest = clone(state);
      state.phase = "backward";
      state.projectDuration = state.earliestByVertex[criticalMeta.sinkId];
      graph.vertices.forEach(vertex => { state.latestByVertex[vertex.id] = state.projectDuration; });
      state.processedEdgeIds = [];
      push(
        "critical-init-latest", beforeLatest, state,
        action(
          `正向计算完成，汇点最早时刻给出工期 ${state.projectDuration}。`,
          "读取汇点的 ve，并查看完整拓扑序。",
          { vertexIds: [criticalMeta.sinkId], tableRowIds: [tableRowId(criticalMeta.sinkId)], orderItemIds: state.topologicalOrder.map(orderItemId), fieldIds: ["earliest", "duration"] },
          "项目不能晚于工期完成，因此所有事件的 vl 先统一初始化为工期，再逆拓扑序取更小约束。",
          { tableRowIds: graph.vertices.map(vertex => tableRowId(vertex.id)), fieldIds: ["latest", "duration"] },
          `把全部 vl 初始化为 ${state.projectDuration}，准备从汇点向源点反推。`,
          { tableRowIds: graph.vertices.map(vertex => tableRowId(vertex.id)), fieldIds: ["latest"] }
        ), [], { changedTableRowIds: graph.vertices.map(vertex => tableRowId(vertex.id)), changedFieldIds: ["phase", "latest", "duration"] }
      );

      [...state.topologicalOrder].reverse().forEach(vertex => {
        const beforeSelect = clone(state);
        state.currentVertexId = vertex;
        push(
          "critical-backward-select", beforeSelect, state,
          action(
            `按逆拓扑序处理事件 ${labelOf(vertex)}。`,
            "定位该事件的所有出边和已计算的后继 vl。",
            { vertexIds: [vertex], edgeIds: graph.outgoing[vertex].map(item => item.edgeId), tableRowIds: [tableRowId(vertex)], fieldIds: ["latest"] },
            "事件的最迟发生时刻由所有后继约束共同决定，必须取 vl[v]−duration 的最小值。",
            { vertexIds: [vertex], fieldIds: ["latest"] },
            `开始收紧 vl[${labelOf(vertex)}]。`,
            { vertexIds: [vertex], tableRowIds: [tableRowId(vertex)], fieldIds: ["current", "latest"] }
          ), [], { changedVertexIds: [vertex], changedFieldIds: ["current"] }
        );
        graph.outgoing[vertex].forEach(item => {
          const edge = graph.edges.find(candidate => candidate.id === item.edgeId);
          const before = clone(state);
          state.currentEdgeId = edge.id;
          state.processedEdgeIds.push(edge.id);
          const candidate = state.latestByVertex[edge.to] - edge.duration;
          const improves = candidate < state.latestByVertex[edge.from];
          if (improves) state.latestByVertex[edge.from] = candidate;
          push(
            improves ? "critical-backward-update" : "critical-backward-keep", before, state,
            action(
              `用活动 ${edge.labels[0]}→${edge.labels[1]} 反推 ${edge.labels[0]} 的最迟时刻。`,
              "同时读取后继 vl、活动持续时间和起点原 vl。",
              { edgeIds: [edge.id], vertexIds: [edge.from, edge.to], tableRowIds: [tableRowId(edge.from), tableRowId(edge.to)] },
              `候选值 vl[${edge.labels[1]}]−${edge.duration}=${candidate}，与原 vl[${edge.labels[0]}]=${before.latestByVertex[edge.from]} 比较并取较小者。`,
              { edgeIds: [edge.id], tableRowIds: [tableRowId(edge.from), tableRowId(edge.to)], fieldIds: ["latest"] },
              improves ? `把 vl[${edge.labels[0]}] 收紧为 ${candidate}。` : `原约束更紧，vl[${edge.labels[0]}] 保持 ${state.latestByVertex[edge.from]}。`,
              { edgeIds: [edge.id], tableRowIds: [tableRowId(edge.from)], fieldIds: ["latest"] }
            ),
            improves ? [{ objectId: tableRowId(edge.from), from: edge.id, to: tableRowId(edge.from), label: "后继约束反向写入 vl" }] : [],
            { changedEdgeIds: [edge.id], changedTableRowIds: improves ? [tableRowId(edge.from)] : [], changedFieldIds: ["current", ...(improves ? ["latest"] : [])] }
          );
        });
        state.currentEdgeId = null;
        state.currentVertexId = null;
      });

      state.phase = "activities";
      graph.edges.forEach(edge => {
        const before = clone(state);
        const earliest = state.earliestByVertex[edge.from];
        const latest = state.latestByVertex[edge.to] - edge.duration;
        const slack = latest - earliest;
        state.currentEdgeId = edge.id;
        state.currentActivity = { edgeId: edge.id, earliest, latest, slack };
        if (slack === 0) state.criticalEdgeIds.push(edge.id);
        push(
          slack === 0 ? "critical-mark-edge" : "critical-mark-ordinary", before, state,
          action(
            `计算活动 ${edge.labels[0]}→${edge.labels[1]} 的最早开始、最迟开始与时间余量。`,
            "读取活动起点 ve、终点 vl 与活动持续时间。",
            { edgeIds: [edge.id], vertexIds: [edge.from, edge.to], tableRowIds: [tableRowId(edge.from), tableRowId(edge.to)], activityRowIds: [activityRowId(edge.id)] },
            `e=ve[${edge.labels[0]}]=${earliest}；l=vl[${edge.labels[1]}]−${edge.duration}=${latest}；余量 l−e=${slack}。`,
            { edgeIds: [edge.id], activityRowIds: [activityRowId(edge.id)], fieldIds: ["activity"] },
            slack === 0 ? "余量为 0：延误该活动会直接推迟工期，把它标为关键活动。" : `余量为 ${slack}：在不推迟工期的前提下，该活动最多可延迟 ${slack}。`,
            { edgeIds: [edge.id], activityRowIds: [activityRowId(edge.id)], fieldIds: ["activity", "result"] }
          ),
          slack === 0 ? [{ objectId: edge.id, from: activityRowId(edge.id), to: edge.id, label: "零余量标记写回关键活动边" }] : [],
          { changedEdgeIds: [edge.id], changedActivityRowIds: [activityRowId(edge.id)], changedFieldIds: ["activity", ...(slack === 0 ? ["result"] : [])] }
        );
      });

      const beforeComplete = clone(state);
      state.phase = "complete";
      state.currentEdgeId = null;
      state.currentActivity = null;
      push(
        "complete", beforeComplete, state,
        action(
          "关键路径分析完成。",
          "沿全部零余量关键活动检查它们能否从唯一源点连续到唯一汇点。",
          { edgeIds: state.criticalEdgeIds, vertexIds: [criticalMeta.sourceId, criticalMeta.sinkId], fieldIds: ["activity", "duration"] },
          "关键活动组成至少一条源点到汇点的关键路径；任一关键路径长度都等于项目工期。",
          { edgeIds: state.criticalEdgeIds, fieldIds: ["result"] },
          `项目工期为 ${state.projectDuration}，共识别 ${state.criticalEdgeIds.length} 条关键活动。`,
          { edgeIds: state.criticalEdgeIds, fieldIds: ["duration", "result"] }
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
    if (edges.size !== state.graph.edges.length) issues.push("活动边 ID 不唯一。");
    for (const id of state.queueIds) if (!vertices.has(id)) issues.push(`队列引用未知顶点 ${id}。`);
    for (const id of state.topologicalOrder) if (!vertices.has(id)) issues.push(`拓扑序引用未知顶点 ${id}。`);
    if (new Set(state.queueIds).size !== state.queueIds.length) issues.push("零入度队列出现重复顶点。");
    if (new Set(state.topologicalOrder).size !== state.topologicalOrder.length) issues.push("拓扑序出现重复顶点。");
    state.graph.vertices.forEach(vertex => {
      if (!Number.isInteger(state.inDegreeByVertex[vertex.id]) || state.inDegreeByVertex[vertex.id] < 0) issues.push(`${vertex.id} 的剩余入度非法。`);
      if (!Number.isFinite(state.earliestByVertex[vertex.id]) || state.earliestByVertex[vertex.id] < 0) issues.push(`${vertex.id} 的 ve 非法。`);
      const latest = state.latestByVertex[vertex.id];
      if (latest !== null && !Number.isFinite(latest)) issues.push(`${vertex.id} 的 vl 非法。`);
    });
    if (state.currentVertexId !== null && !vertices.has(state.currentVertexId)) issues.push("当前顶点不存在。");
    if (state.currentEdgeId !== null && !edges.has(state.currentEdgeId)) issues.push("当前活动边不存在。");
    state.processedEdgeIds.forEach(id => { if (!edges.has(id)) issues.push(`已处理集合引用未知边 ${id}。`); });
    state.criticalEdgeIds.forEach(id => { if (!edges.has(id)) issues.push(`关键活动集合引用未知边 ${id}。`); });
    return { valid: issues.length === 0, issues };
  }

  function validateSteps(steps, mode) {
    const issues = [];
    if (!Array.isArray(steps) || !steps.length) return { valid: false, issues: ["步骤为空。"] };
    const baseGraph = JSON.stringify(steps[0].state.graph);
    const stepIds = new Set();
    steps.forEach((step, index) => {
      const prefix = `步骤 ${index + 1}`;
      if (stepIds.has(step.id)) issues.push(`${prefix} ID 重复。`);
      stepIds.add(step.id);
      if (JSON.stringify(step.beforeState.graph) !== baseGraph || JSON.stringify(step.state.graph) !== baseGraph) issues.push(`${prefix} 没有保留同一张完整图。`);
      [step.beforeState, step.state].forEach(snapshot => issues.push(...validateSnapshot(snapshot, mode).issues.map(issue => `${prefix}：${issue}`)));
      if (!step.action?.summary) issues.push(`${prefix} 缺少动作摘要。`);
      for (const stage of ["look", "decision", "result"]) {
        const part = step.action?.[stage];
        if (!part?.text) issues.push(`${prefix}/${stage} 缺少讲解。`);
        REF_FIELDS.forEach(field => { if (!Array.isArray(part?.refs?.[field])) issues.push(`${prefix}/${stage} 缺少 ${field} 引用数组。`); });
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
      id: "fork-merge",
      modes: ["topological", "critical-path"],
      label: "分支汇合与非关键活动",
      graph: "A>B:3,A>C:2,B>D:2,C>D:4,B>E:3,D>F:2,E>F:3"
    },
    {
      id: "multiple-critical",
      modes: ["topological", "critical-path"],
      label: "两条等长关键路径",
      graph: "A>B:3,A>C:2,B>D:4,C>D:5,D>E:2"
    },
    {
      id: "cycle-detection",
      modes: ["topological"],
      label: "输出前缀后检测有向环",
      graph: "E>A:1,A>B:1,B>C:1,C>B:1,C>D:1"
    }
  ];

  function validatePresetSuite() {
    const issues = [];
    PRESETS.forEach(preset => preset.modes.forEach(mode => {
      try {
        const first = buildDagAnalysisSteps(preset.graph, mode);
        const second = buildDagAnalysisSteps(preset.graph, mode);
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
    parseActivityGraph,
    topologicalReference,
    computeLayout,
    assertCriticalPathPreconditions,
    buildDagAnalysisSteps,
    validateSnapshot,
    validateSteps,
    validatePresetSuite,
    __test: { vertexId, edgeId, queueItemId, orderItemId, tableRowId, activityRowId }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/dag-analysis-model.js");
