(function attachExternalSortLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ExternalSortLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createExternalSortLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const SCENES = {
    workflow: {
      title: "外部归并总流程与 I/O",
      dataLabel: "初始归并段长度",
      placeholder: "例如：3, 3, 3, 3, 3, 3, 3, 3",
      rule: "归并段长度均为正整数；基础 k 路模型使用 k 个输入缓冲区和 1 个输出缓冲区。",
      showK: true,
      showCapacity: false,
      pseudocode: [
        "把外存文件分批读入内存，内部排序后写成初始归并段",
        "为本趟选择至多 k 个有序归并段",
        "把各路当前块装入输入缓冲区",
        "反复选择最小记录，经输出缓冲区写成新归并段",
        "本趟结束后，用新归并段进入下一趟",
        "只剩一个归并段时得到最终有序文件"
      ]
    },
    "loser-tree": {
      title: "k 路归并与败者树",
      dataLabel: "各路有序记录（用 | 分路）",
      placeholder: "2,10,18 | 1,7,16 | 4,8,13 | 3,6,15",
      rule: "每一路必须非降有序；相等关键字按原归并段编号和原位置稳定决胜，耗尽路以 +∞ 参加比较。",
      showK: false,
      showCapacity: false,
      pseudocode: [
        "从每个输入归并段装入当前头记录",
        "让各路头记录逐级比赛，内部结点保存败者",
        "把总冠军所属路号写入额外冠军位",
        "输出冠军记录，只推进冠军所属的一路",
        "该路补入下一记录；耗尽时改为 +∞",
        "沿冠军叶到根重新比赛，直到所有真实记录输出"
      ]
    },
    "replacement-selection": {
      title: "置换选择生成初始归并段",
      dataLabel: "外存输入记录",
      placeholder: "17,4,11,20,6,25,8,30,2,35,9,40",
      rule: "工作区最多保存 W 个记录；补入值小于本段 lastOutput 才冻结，相等值仍可进入当前段。",
      showK: false,
      showCapacity: true,
      pseudocode: [
        "从输入流装满容量为 W 的工作区",
        "在未冻结记录中选择最小者",
        "把它输出到当前初始归并段，并更新 lastOutput",
        "从输入流补入同一空槽",
        "新值 < lastOutput 时冻结，否则仍可参加本段",
        "没有可选记录时封闭本段，统一解冻并开始下一段"
      ]
    },
    "optimal-merge": {
      title: "最佳归并树与虚段",
      dataLabel: "初始归并段长度（叶权）",
      placeholder: "2, 3, 6, 7, 9, 12",
      rule: "权值必须为正整数；先补零长度虚段使叶数满足严格 k 叉条件，再按 k 叉 Huffman 规则合并。",
      showK: true,
      showCapacity: false,
      pseudocode: [
        "计算严格 k 叉树所需的零长度虚段数 d",
        "把真实归并段和虚段放入活动森林",
        "从活动森林选择权值最小的 k 棵子树",
        "建立父结点，权值等于 k 个孩子权值之和",
        "把新子树放回森林，并把父权加入 WPL",
        "森林只剩一棵树时得到最佳归并树"
      ]
    }
  };

  const PRESETS = {
    workflow: [
      { id: "eight-three-way", label: "8 段 · 3 路 · 两趟", data: "3,3,3,3,3,3,3,3", k: 3 },
      { id: "tail-group", label: "10 段 · 3 路 · 尾组不足 k", data: "2,2,2,2,2,2,2,2,2,2", k: 3 }
    ],
    "loser-tree": [
      { id: "four-runs", label: "4 路完整归并", data: "2,10,18 | 1,7,16 | 4,8,13 | 3,6,15" },
      { id: "early-exhaust", label: "短路先耗尽并置 +∞", data: "1 | 2,5 | 3,4" }
    ],
    "replacement-selection": [
      { id: "freeze", label: "冻结并形成不等长段", data: "17,4,11,20,6,25,8,30,2,35,9,40", capacity: 4 },
      { id: "ascending", label: "递增流延伸为一个长段", data: "1,2,3,4,5,6,7,8,9", capacity: 3 },
      { id: "descending", label: "递减流触发连续换段", data: "9,8,7,6,5,4,3,2,1", capacity: 3 }
    ],
    "optimal-merge": [
      { id: "ternary-dummy", label: "3 路 · 需要 1 个虚段", data: "2,3,6,7,9,12", k: 3 },
      { id: "ternary-full", label: "3 路 · 无需虚段", data: "1,2,3,4,5", k: 3 },
      { id: "four-way", label: "4 路 · 补零后合并", data: "4,6,7,9,12", k: 4 }
    ]
  };

  let mounted = false;
  let steps = [];
  let stepIndex = 0;
  let actionStage = "look";
  let timer = null;
  let autoPlaying = false;
  let renderRun = 0;

  function model() {
    return root?.ExternalSortingModel || (typeof require === "function" ? require("./external-sorting-model.js") : null);
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") element.setAttribute(key, String(value));
    });
    return element;
  }

  function appendText(parent, x, y, text, className, anchor = "middle") {
    const node = svgElement("text", { x, y, class: className, "text-anchor": anchor });
    node.textContent = String(text);
    parent.append(node);
    return node;
  }

  function addDefinitions(svg) {
    const defs = svgElement("defs");
    const marker = svgElement("marker", {
      id: "esArrow",
      markerWidth: 9,
      markerHeight: 9,
      refX: 8,
      refY: 4.5,
      orient: "auto",
      markerUnits: "strokeWidth"
    });
    marker.append(svgElement("path", { d: "M0,0 L9,4.5 L0,9 Z", fill: "currentColor" }));
    defs.append(marker);
    svg.append(defs);
  }

  function drawZone(svg, id, x, y, width, height, title, aliases = []) {
    const group = svgElement("g", { class: "es-zone", "data-es-object": id, "data-es-aliases": aliases.join("|") });
    group.append(svgElement("rect", { x, y, width, height, rx: 18 }));
    appendText(group, x + 16, y + 26, title, "es-zone-title", "start");
    svg.append(group);
    return group;
  }

  function drawCard(svg, options) {
    const classes = ["es-card", ...(options.classes || [])].filter(Boolean).join(" ");
    const group = svgElement("g", { class: classes, "data-es-object": options.id, "data-es-aliases": (options.aliases || []).join("|") });
    group.append(svgElement("rect", {
      x: options.x,
      y: options.y,
      width: options.width,
      height: options.height,
      rx: options.radius || 13
    }));
    appendText(group, options.x + options.width / 2, options.y + (options.titleY || 28), options.title, "es-card-title");
    if (options.sub) appendText(group, options.x + options.width / 2, options.y + (options.subY || 50), options.sub, "es-card-sub");
    svg.append(group);
    return group;
  }

  function drawRecord(svg, options) {
    const classes = ["es-record", ...(options.classes || [])].filter(Boolean).join(" ");
    const group = svgElement("g", { class: classes, "data-es-object": options.id, "data-es-aliases": (options.aliases || []).join("|") });
    group.append(svgElement("rect", { x: options.x, y: options.y, width: options.width, height: options.height, rx: 8 }));
    appendText(group, options.x + options.width / 2, options.y + options.height / 2 + 6, options.text, "es-record-text");
    if (options.badge) appendText(group, options.x + options.width - 5, options.y + 13, options.badge, "es-card-sub", "end");
    svg.append(group);
    return group;
  }

  function drawEdge(svg, options) {
    const className = ["es-edge", ...(options.classes || [])].filter(Boolean).join(" ");
    const path = svgElement("path", {
      d: options.d,
      class: className,
      "data-es-edge": options.id,
      "marker-end": options.arrow === false ? undefined : "url(#esArrow)"
    });
    svg.append(path);
    if (options.label) appendText(svg, options.labelX, options.labelY, options.label, "es-edge-label", options.anchor || "middle");
    return path;
  }

  function valueOf(record) {
    if (record === null || record === undefined) return null;
    if (typeof record === "number") return record;
    return record.key ?? record.value ?? record.weight ?? null;
  }

  function idOf(record, fallback) {
    return record?.id || fallback;
  }

  function normalizeRun(run, index, prefix = "run") {
    if (typeof run === "number") return { id: `${prefix}-${index}`, length: run, records: [] };
    const records = Array.isArray(run?.records) ? run.records : Array.isArray(run?.items) ? run.items : [];
    return {
      ...run,
      id: run?.id || `${prefix}-${index}`,
      length: run?.length ?? run?.weight ?? records.length,
      records
    };
  }

  function drawWorkflowRunList(svg, runs, options) {
    const positions = new Map();
    if (runs.length <= 8) {
      const gap = Math.min(options.fullGap || 55, options.height / Math.max(1, runs.length));
      runs.forEach((run, index) => {
        const y = options.y + index * gap;
        const height = options.fullHeight || 42;
        drawCard(svg, {
          id: run.id,
          x: options.x,
          y,
          width: options.width,
          height,
          title: `${run.label || `R${index + 1}`} · ${run.length} 块`,
          titleY: 27,
          classes: options.classesForRun(run)
        });
        positions.set(run.id, { x: options.x, y, width: options.width, height, centerY: y + height / 2 });
      });
      return positions;
    }

    const columns = Math.min(options.maxColumns || 3, Math.max(1, Math.ceil(runs.length / 10)));
    const rows = Math.ceil(runs.length / columns);
    const gapX = 6;
    const gapY = 6;
    const cardWidth = (options.width - gapX * (columns - 1)) / columns;
    const cardHeight = Math.max(30, Math.min(38, (options.height - gapY * (rows - 1)) / rows));
    runs.forEach((run, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = options.x + column * (cardWidth + gapX);
      const y = options.y + row * (cardHeight + gapY);
      drawRecord(svg, {
        id: run.id,
        x,
        y,
        width: cardWidth,
        height: cardHeight,
        text: `R${index + 1} · ${run.length}`,
        classes: options.classesForRun(run)
      });
      positions.set(run.id, { x, y, width: cardWidth, height: cardHeight, centerY: y + cardHeight / 2 });
    });
    return positions;
  }

  function activeSet(state) {
    return new Set(state.activeRunIds || state.activeIds || state.selectedIds || []);
  }

  function classesFor(id, state, extras = []) {
    const result = [...extras];
    const active = activeSet(state);
    if (active.has(id)) result.push("is-active");
    if (new Set(state.selectedIds || []).has(id)) result.push("is-selected");
    if (state.winnerId === id || state.winnerLane === id || state.championId === id) result.push("is-winner");
    return result;
  }

  function renderWorkflow(svg, state) {
    drawZone(svg, "source-zone", 20, 60, 300, 540, "外存：当前归并段");
    drawZone(svg, "memory-zone", 340, 60, 520, 540, "内存：k 个输入缓冲 + 选择 + 输出缓冲");
    drawZone(svg, "target-zone", 880, 60, 300, 540, "外存：下一趟归并段");
    const runs = (state.runs || state.currentRuns || []).map((run, index) => normalizeRun(run, index, `run-p${state.passNumber || 0}`));
    const nextRuns = (state.nextRuns || state.outputRuns || []).map((run, index) => normalizeRun(run, index, `run-next`));
    const active = activeSet(state);
    const hasExplicitActiveRuns = Array.isArray(state.activeRunIds);
    const activeRuns = hasExplicitActiveRuns
      ? runs.filter(run => active.has(run.id))
      : active.size
        ? runs.filter(run => active.has(run.id))
        : runs.slice(0, Math.min(state.k || 3, runs.length));
    const sourcePositions = drawWorkflowRunList(svg, runs, {
      x: 45,
      y: 112,
      width: 245,
      height: 410,
      maxColumns: 3,
      classesForRun: run => active.size && !active.has(run.id) ? ["is-context"] : classesFor(run.id, state)
    });

    const slots = Math.max(2, Math.min(6, state.k || activeRuns.length || 3));
    for (let lane = 0; lane < slots; lane += 1) {
      const y = 110 + lane * 67;
      const run = activeRuns[lane];
      drawCard(svg, {
        id: `input-buffer-${lane}`,
        x: 370,
        y,
        width: 175,
        height: 48,
        title: `输入缓冲 ${lane + 1}`,
        sub: run ? `${run.label || run.id} · ${run.length}` : "本组未占用",
        classes: run ? ["is-active"] : ["is-context"]
      });
      if (run) {
        const sourcePosition = sourcePositions.get(run.id);
        if (sourcePosition) {
          const sourceX = sourcePosition.x + sourcePosition.width;
          const sourceY = sourcePosition.centerY;
          drawEdge(svg, {
            id: `edge-${run.id}-buffer-${lane}`,
            d: `M${sourceX} ${sourceY} H330 V${y + 24} H370`,
            label: lane === 0 ? "读块" : "",
            labelX: 330,
            labelY: y + 15,
            classes: ["is-active"]
          });
        }
      }
    }
    drawCard(svg, { id: state.mergeUnitId || "workflow:merge-unit", aliases: ["k", "totalPasses", "passNumber"], x: 600, y: 188, width: 220, height: 82, title: "k 路选择 / 归并", sub: "当前组保持段内有序", classes: activeRuns.length ? ["is-active"] : ["is-context"] });
    drawCard(svg, { id: "output-buffer", aliases: ["readCount", "writeCount"], x: 610, y: 354, width: 200, height: 68, title: "输出缓冲", sub: "满后成块写回" });
    activeRuns.forEach((run, lane) => {
      const y = 110 + lane * 67 + 24;
      drawEdge(svg, { id: `edge-buffer-${lane}-select`, d: `M545 ${y} H575 V${229 + lane * 3} H600`, arrow: true, classes: ["is-active"] });
    });
    drawEdge(svg, { id: "edge-select-output", d: "M710 270 V354", label: "归并输出", labelX: 760, labelY: 318, classes: activeRuns.length ? ["is-active"] : ["is-context"] });

    const nextPositions = drawWorkflowRunList(svg, nextRuns, {
      x: 915,
      y: 120,
      width: 230,
      height: 410,
      maxColumns: 2,
      fullGap: 58,
      fullHeight: 44,
      classesForRun: run => classesFor(run.id, state)
    });
    if (nextRuns.length) {
      const firstTarget = nextPositions.get(nextRuns[0].id);
      drawEdge(svg, {
        id: "edge-output-target",
        d: `M810 388 H875 V${firstTarget.centerY} H${firstTarget.x}`,
        label: "写块",
        labelX: 862,
        labelY: 375,
        classes: ["is-active"]
      });
    }
    if (state.finished || (runs.length === 1 && !nextRuns.length)) {
      drawCard(svg, { id: "final-file", x: 915, y: 480, width: 230, height: 68, title: "最终有序文件", sub: `总长度 ${state.totalLength ?? runs[0]?.length ?? 0}`, classes: ["is-winner"] });
    }
    appendText(svg, 600, 625, `第 ${state.passNumber || 0}/${state.totalPasses || 0} 趟 · 当前 ${runs.length} 段 → 已生成 ${nextRuns.length} 段`, "es-card-sub");
  }

  function deriveTournament(heads) {
    const count = Math.max(2, heads.length);
    let leafCount = 1;
    while (leafCount < count) leafCount *= 2;
    const numeric = Array.from({ length: leafCount }, (_, index) => ({
      lane: index < heads.length ? index : null,
      value: index < heads.length && valueOf(heads[index]) !== null ? valueOf(heads[index]) : Infinity,
      lo: index,
      hi: index,
      id: `lt:leaf:${index}`,
      depth: 0
    }));
    const nodes = [];
    let layer = numeric;
    let depth = 1;
    while (layer.length > 1) {
      const next = [];
      for (let index = 0; index < layer.length; index += 2) {
        const left = layer[index];
        const right = layer[index + 1];
        const leftWins = left.value < right.value || (left.value === right.value && (left.lane ?? Infinity) <= (right.lane ?? Infinity));
        const winner = leftWins ? left : right;
        const loser = leftWins ? right : left;
        const node = {
          id: `lt:match:${left.lo}:${right.hi}`,
          lo: left.lo,
          hi: right.hi,
          value: winner.value,
          lane: winner.lane,
          loserLane: loser.lane,
          loserValue: loser.value,
          left,
          right,
          depth
        };
        nodes.push(node);
        next.push(node);
      }
      layer = next;
      depth += 1;
    }
    return { nodes, root: layer[0], leafCount };
  }

  function renderLoserTree(svg, state) {
    drawZone(svg, "source-zone", 20, 60, 265, 540, "外存：k 个有序归并段");
    drawZone(svg, "memory-zone", 305, 60, 620, 540, "内存：输入缓冲 + 败者树 + 输出缓冲");
    drawZone(svg, "target-zone", 945, 60, 235, 540, "外存：输出归并段");
    const records = new Map((state.records || []).map(record => [record.id, record]));
    const runs = (state.runs || []).map((run, index) => normalizeRun({
      ...run,
      records: (run.recordIds || []).map(id => records.get(id)).filter(Boolean)
    }, index, "run"));
    const cursors = state.cursors || runs.map(() => 0);
    const heads = state.heads || runs.map((run, index) => run.records[cursors[index]] ?? null);
    const derived = deriveTournament(heads);
    const laneIndexOf = laneId => Number(String(laneId ?? "").split(":").at(-1));
    const championLaneId = state.tree
      ? (typeof state.tree.champion?.laneId === "string"
          ? state.tree.champion.laneId
          : typeof state.winnerLane === "string" ? state.winnerLane : null)
      : (typeof state.winnerLane === "string"
          ? state.winnerLane
          : derived.root.lane === null ? null : `loser-tree:lane:${derived.root.lane}`);
    const championLane = championLaneId === null ? null : laneIndexOf(championLaneId);
    const laneGap = Math.min(112, 430 / Math.max(1, runs.length));
    runs.forEach((run, lane) => {
      const y = 105 + lane * laneGap;
      const cursor = Math.max(0, cursors[lane] ?? 0);
      const remaining = run.records.slice(cursor, cursor + 3).map(valueOf).join(", ");
      const head = heads[lane] || {};
      const headValue = head.recordId ? records.get(head.recordId)?.key ?? head.key : valueOf(head);
      const laneId = run.laneId || head.laneId || `loser-tree:lane:${lane}`;
      const bufferId = head.bufferId || state.buffers?.[lane]?.id || `loser-tree:buffer:${lane}`;
      drawCard(svg, { id: run.id, aliases: [laneId], x: 45, y, width: 215, height: 68, title: `R${lane}`, sub: remaining || "已耗尽 · +∞", classes: lane === championLane ? ["is-winner"] : [] });
      drawCard(svg, { id: bufferId, aliases: [laneId, head.recordId].filter(Boolean), x: 330, y: y + 5, width: 140, height: 58, title: `缓冲 ${lane}`, sub: headValue === null || headValue === undefined ? "+∞" : `头记录 ${headValue}`, classes: lane === championLane ? ["is-winner"] : [] });
      drawEdge(svg, { id: `edge-run-${lane}-buffer`, d: `M260 ${y + 34} H330`, label: lane === 0 ? "补入" : "", labelX: 295, labelY: y + 25, classes: lane === championLane ? ["is-active"] : ["is-context"] });
    });

    const topologyNodes = state.tree?.nodes || [];
    const leafNodes = topologyNodes.filter(node => node.type === "leaf").sort((a, b) => a.lo - b.lo);
    const matchNodes = topologyNodes.filter(node => node.type === "match");
    const leafCount = Math.max(2, leafNodes.length || runs.length);
    const leafX = lane => 520 + ((lane + .5) / leafCount) * 330;
    const leafY = 500;
    for (let lane = 0; lane < leafCount; lane += 1) {
      const x = leafX(lane);
      const head = lane < heads.length ? heads[lane] : null;
      const headValue = head?.recordId ? records.get(head.recordId)?.key ?? head.key : valueOf(head);
      const laneId = head?.laneId || runs[lane]?.laneId || `loser-tree:lane:${lane}`;
      const leafId = leafNodes.find(node => node.lo === lane)?.id || `loser-tree:leaf:${lane}`;
      drawRecord(svg, {
        id: leafId,
        aliases: [laneId, head?.recordId].filter(Boolean),
        x: x - 27,
        y: leafY - 20,
        width: 54,
        height: 40,
        text: lane < heads.length && headValue !== null && headValue !== undefined ? headValue : "+∞",
        classes: lane === championLane ? ["is-winner"] : lane >= heads.length || head?.exhausted ? ["is-dummy", "is-context"] : []
      });
      if (lane < runs.length) {
        const bufferY = 105 + lane * laneGap + 34;
        drawEdge(svg, { id: `edge-buffer-${lane}-leaf`, d: `M470 ${bufferY} H495 V${leafY} H${x - 27}`, arrow: true, classes: lane === championLane ? ["is-active"] : ["is-context"] });
      }
    }
    const nodeMap = new Map(topologyNodes.map(node => [node.id, node]));
    const heightMemo = new Map();
    const heightOf = node => {
      if (!node || node.type === "leaf") return 0;
      if (heightMemo.has(node.id)) return heightMemo.get(node.id);
      const height = 1 + Math.max(...(node.childIds || []).map(id => heightOf(nodeMap.get(id))));
      heightMemo.set(node.id, height);
      return height;
    };
    const maxDepth = Math.max(1, ...matchNodes.map(heightOf));
    const nodePos = node => node.type === "leaf"
      ? { x: leafX(node.lo), y: leafY - 20 }
      : { x: (leafX(node.lo) + leafX(node.hi - 1)) / 2, y: leafY - heightOf(node) * (270 / maxDepth) };
    const pathSet = new Set(state.tree?.path || []);
    matchNodes.forEach(node => {
      const position = nodePos(node);
      (node.childIds || []).forEach(childId => {
        const child = nodeMap.get(childId);
        const childPosition = nodePos(child);
        const edgeId = state.tree?.edges?.find(edge => edge.from === childId && edge.to === node.id)?.id || `loser-tree:edge:${childId}->${node.id}`;
        drawEdge(svg, { id: edgeId, d: `M${childPosition.x} ${childPosition.y} L${position.x} ${position.y + 16}`, arrow: false, classes: pathSet.has(node.id) ? ["is-active"] : ["is-context"] });
      });
      const loserIndex = node.loserLaneId ? laneIndexOf(node.loserLaneId) : null;
      drawRecord(svg, {
        id: node.id,
        aliases: [node.winnerLaneId, node.loserLaneId].filter(Boolean),
        x: position.x - 38,
        y: position.y - 18,
        width: 76,
        height: 36,
        text: node.dirty ? "待更新" : loserIndex === null ? "败者 —" : `败 R${loserIndex}`,
        classes: pathSet.has(node.id) ? ["is-active"] : node.dirty ? ["is-context"] : []
      });
    });
    const rootNode = nodeMap.get(state.tree?.rootId) || matchNodes.at(-1);
    const rootPos = rootNode ? nodePos(rootNode) : { x: 685, y: 250 };
    const championRecord = state.tree?.champion?.recordId ? records.get(state.tree.champion.recordId) : null;
    drawCard(svg, { id: state.tree?.championSlotId || "loser-tree:champion-slot", aliases: [championLaneId, state.tree?.champion?.recordId].filter(Boolean), x: rootPos.x - 78, y: 92, width: 156, height: 60, title: "额外冠军位", sub: championLane === null || !Number.isFinite(championLane) ? "全部耗尽" : `R${championLane} · ${championRecord?.key ?? "待发布"}`, classes: championLane === null ? ["is-context"] : ["is-winner"] });
    drawEdge(svg, { id: "edge-root-champion", d: `M${rootPos.x} ${rootPos.y - 18} V152`, arrow: true, classes: championLane === null ? ["is-context"] : ["is-active"] });
    drawCard(svg, { id: state.outputId || "loser-tree:output", aliases: ["writeCount", ...(state.output || []).map(record => record.id)], x: 758, y: 246, width: 142, height: 62, title: "输出缓冲", sub: `已输出 ${state.output?.length || 0} 条` });
    drawEdge(svg, { id: "edge-champion-output", d: `M${rootPos.x + 78} 122 H830 V246`, label: "冠军记录", labelX: 822, labelY: 195, classes: championLane === null ? ["is-context"] : ["is-active"] });
    const output = state.output || [];
    drawCard(svg, { id: "output-file", x: 970, y: 188, width: 185, height: 250, title: "当前有序输出", sub: output.length ? output.slice(-8).map(valueOf).join(" · ") : "等待冠军" });
    drawEdge(svg, { id: "edge-output-file", d: "M900 277 H970", label: "写出", labelX: 935, labelY: 266, classes: output.length ? ["is-active"] : ["is-context"] });
    appendText(svg, 1060, 480, output.length ? `前缀：${output.slice(0, 10).map(valueOf).join(", ")}${output.length > 10 ? " …" : ""}` : "输出保持非降序", "es-card-sub");
  }

  function renderReplacement(svg, state) {
    drawZone(svg, "source-zone", 20, 60, 275, 540, "外存：尚未读入的记录", [state.inputId || "replacement-selection:input", "inputCursor"]);
    drawZone(svg, "memory-zone", 315, 60, 565, 540, "内存：固定容量工作区 W", [state.workId || "replacement-selection:work", "capacity", "outputCount"]);
    drawZone(svg, "target-zone", 900, 60, 280, 540, "外存：初始归并段");
    const input = state.input || state.records || [];
    const recordMap = new Map(input.map(record => [record.id, record]));
    const cursor = state.inputCursor ?? state.cursor ?? 0;
    const remaining = input.slice(cursor, cursor + 9);
    remaining.forEach((record, index) => {
      drawRecord(svg, { id: idOf(record, `input-${cursor + index}`), x: 48 + (index % 3) * 76, y: 125 + Math.floor(index / 3) * 58, width: 62, height: 40, text: valueOf(record) });
    });
    if (input.length - cursor > remaining.length) appendText(svg, 158, 330, `其余 ${input.length - cursor - remaining.length} 条`, "es-card-sub");
    drawEdge(svg, { id: "edge-input-work", d: "M260 235 H335", label: "补入空槽", labelX: 298, labelY: 222, classes: cursor < input.length ? ["is-active"] : ["is-context"] });

    const work = state.work || state.workspace || [];
    const capacity = state.capacity || Math.max(1, work.length);
    const columns = capacity <= 4 ? 2 : 3;
    for (let slot = 0; slot < capacity; slot += 1) {
      const workspaceSlot = work.find(item => (item.index ?? item.slot ?? item.slotIndex) === slot) || work[slot] || null;
      const record = workspaceSlot?.recordId ? recordMap.get(workspaceSlot.recordId) : null;
      const x = 360 + (slot % columns) * 118;
      const y = 128 + Math.floor(slot / columns) * 86;
      const frozen = Boolean(workspaceSlot?.frozen || workspaceSlot?.generation > (state.runIndex ?? state.generation ?? 0));
      drawRecord(svg, {
        id: workspaceSlot?.id || `replacement-selection:slot:${slot}`,
        aliases: record?.id ? [record.id] : [],
        x,
        y,
        width: 96,
        height: 58,
        text: record ? valueOf(record) : "空槽",
        badge: frozen ? "冻结" : record ? "可选" : "",
        classes: [
          record ? (frozen ? "is-frozen" : "is-active") : "is-context",
          state.selectedSlotId === workspaceSlot?.id ? "is-selected" : ""
        ]
      });
    }
    drawCard(svg, { id: "selection-core", aliases: ["lastOutput", "runIndex"], x: 600, y: 182, width: 235, height: 92, title: "选择最小可选记录", sub: `lastOutput = ${state.lastOutput === null || state.lastOutput === undefined || state.lastOutput === -Infinity ? "−∞" : state.lastOutput}` });
    work.filter(slot => slot.recordId && !slot.frozen && slot.generation === (state.runIndex ?? 0)).forEach(workspaceSlot => {
      const slot = workspaceSlot.index ?? workspaceSlot.slot ?? workspaceSlot.slotIndex ?? work.indexOf(workspaceSlot);
      const x = 360 + (slot % columns) * 118 + 96;
      const y = 128 + Math.floor(slot / columns) * 86 + 29;
      drawEdge(svg, { id: `edge-${workspaceSlot.id}-select`, d: `M${x} ${y} H570 V228 H600`, arrow: true, classes: ["is-active"] });
    });
    drawCard(svg, { id: "output-buffer", x: 615, y: 356, width: 205, height: 68, title: "输出缓冲", sub: "追加到当前顺串" });
    drawEdge(svg, { id: "edge-select-output", d: "M718 274 V356", label: "输出最小值", labelX: 770, labelY: 320, classes: work.length ? ["is-active"] : ["is-context"] });

    const current = state.currentRun;
    const currentValues = current?.values || [];
    drawCard(svg, {
      id: current?.id || `replacement-selection:run:${state.runIndex ?? 0}`,
      aliases: current?.recordIds || [],
      x: 925,
      y: 112,
      width: 230,
      height: 112,
      title: current ? `当前段 R${(state.runIndex ?? 0) + 1}` : "当前段已封存",
      sub: currentValues.length ? currentValues.join(", ") : "等待记录",
      classes: current ? [] : ["is-context"]
    });
    drawEdge(svg, { id: "edge-output-current", d: "M820 390 H890 V168 H925", label: "写回", labelX: 878, labelY: 376, classes: currentValues.length ? ["is-active"] : ["is-context"] });
    const completed = state.completedRuns || [];
    completed.slice(0, 5).forEach((run, index) => {
      drawCard(svg, { id: run.id || `completed-run-${index}`, aliases: run.recordIds || [], x: 925, y: 260 + index * 58, width: 230, height: 44, title: `已完成 R${index + 1}`, sub: (run.values || []).join(", "), titleY: 24, subY: 40 });
    });
    const occupied = work.filter(slot => slot.recordId).length;
    const frozenCount = work.filter(slot => slot.recordId && slot.frozen).length;
    appendText(svg, 596, 548, `工作区 ${occupied}/${capacity} · 可选 ${occupied - frozenCount} · 冻结 ${frozenCount}`, "es-card-sub");
  }

  function normalizeNodes(state) {
    const source = state.nodes || [];
    if (Array.isArray(source)) return source;
    return Object.entries(source).map(([id, node]) => ({ id, ...node }));
  }

  function calculateForestLayout(nodes, activeIds) {
    const byId = new Map(nodes.map(node => [node.id, node]));
    const childrenOf = node => node.children || node.childrenIds || node.childIds || [];
    const allLeaves = nodes
      .filter(node => !childrenOf(node).length)
      .sort((left, right) => (left.creationOrder ?? 0) - (right.creationOrder ?? 0) || left.id.localeCompare(right.id));
    const leafX = new Map(allLeaves.map((node, index) => [node.id, 370 + ((index + .5) / Math.max(1, allLeaves.length)) * 760]));
    const positions = new Map();
    function position(node) {
      if (positions.has(node.id)) return positions.get(node.id);
      const children = childrenOf(node).map(id => byId.get(typeof id === "string" ? id : id.id)).filter(Boolean);
      if (!children.length) {
        const result = { x: leafX.get(node.id) || 750, y: 548, depth: 0 };
        positions.set(node.id, result);
        return result;
      }
      const childPositions = children.map(position);
      const result = {
        x: childPositions.reduce((sum, item) => sum + item.x, 0) / childPositions.length,
        y: Math.min(...childPositions.map(item => item.y)) - 100,
        depth: Math.max(...childPositions.map(item => item.depth)) + 1
      };
      positions.set(node.id, result);
      return result;
    }
    nodes.forEach(position);
    return positions;
  }

  function renderOptimal(svg, state) {
    drawZone(svg, "source-zone", 20, 60, 285, 540, "外存：初始归并段权值池");
    drawZone(svg, "memory-zone", 325, 60, 855, 540, "内存：k 叉最佳归并树构造");
    const nodes = normalizeNodes(state);
    const byId = new Map(nodes.map(node => [node.id, node]));
    const activeIds = state.activeIds || state.forestRoots || [];
    const selected = new Set(state.selectedIds || state.currentSelection || []);
    const childrenOf = node => node.children || node.childrenIds || node.childIds || [];
    const isDummy = node => node.type === "dummy" || node.dummy === true;
    const realLeaves = nodes.filter(node => !childrenOf(node).length && !isDummy(node));
    const dummyLeaves = nodes.filter(node => !childrenOf(node).length && isDummy(node));
    drawCard(svg, { id: state.dummySourceId || "optimal-merge:dummy-source", x: 48, y: 518, width: 225, height: 66, title: "零长度虚段来源", sub: "只补足树形，不产生真实 I/O", classes: ["is-dummy", "is-context"] });
    [...realLeaves, ...dummyLeaves].slice(0, 10).forEach((node, index) => {
      const y = 112 + index * 46;
      drawCard(svg, {
        id: `pool-${node.id}`,
        x: 48,
        y,
        width: 225,
        height: 38,
        title: isDummy(node) ? `虚段 D${index + 1} · 权 0` : `初始段 R${index + 1} · 权 ${node.weight}`,
        titleY: 25,
        classes: [isDummy(node) ? "is-dummy" : "", selected.has(node.id) ? "is-selected" : "", activeIds.includes(node.id) ? "is-active" : "is-context"]
      });
    });
    const latestParent = nodes.filter(node => node.type === "merge").sort((a, b) => (a.creationOrder ?? 0) - (b.creationOrder ?? 0)).at(-1);
    drawCard(svg, { id: "selection-core", aliases: ["k", "dummyCount"], x: 365, y: 100, width: 270, height: 76, title: `选择最小的 ${state.k || 2} 棵子树`, sub: selected.size ? [...selected].map(id => byId.get(id)?.weight ?? 0).join(" + ") : "等待下一轮" });
    drawCard(svg, { id: "merge-parent", aliases: latestParent ? [latestParent.id] : [], x: 710, y: 100, width: 220, height: 76, title: "建立父结点", sub: latestParent ? `父权 ${latestParent.weight}` : "父权 = 子权之和", classes: latestParent ? ["is-winner"] : ["is-context"] });
    drawCard(svg, { id: "wpl-counter", aliases: ["mergeCost", "readWrite"], x: 965, y: 100, width: 180, height: 76, title: `WPL = ${state.mergeCost ?? state.wpl ?? 0}`, sub: `读写合计 ${state.readWrite ?? 2 * (state.mergeCost ?? state.wpl ?? 0)}` });
    drawEdge(svg, { id: "edge-select-parent", d: "M635 138 H710", label: "合并", labelX: 673, labelY: 127, classes: selected.size ? ["is-active"] : ["is-context"] });
    drawEdge(svg, { id: "edge-parent-wpl", d: "M930 138 H965", label: "+父权", labelX: 948, labelY: 127, classes: latestParent ? ["is-active"] : ["is-context"] });

    const positions = calculateForestLayout(nodes, activeIds);
    nodes.filter(node => childrenOf(node).length).forEach(parent => {
      const parentPos = positions.get(parent.id);
      childrenOf(parent).forEach(childRef => {
        const childId = typeof childRef === "string" ? childRef : childRef.id;
        const childPos = positions.get(childId);
        if (!parentPos || !childPos) return;
        const edgeId = (state.edges || []).find(edge => edge.from === parent.id && edge.to === childId)?.id || `optimal-merge:edge:${parent.id}->${childId}`;
        drawEdge(svg, { id: edgeId, d: `M${parentPos.x} ${parentPos.y + 20} L${childPos.x} ${childPos.y - 20}`, arrow: false, classes: selected.has(childId) ? ["is-selected"] : [] });
      });
    });
    nodes.forEach(node => {
      const position = positions.get(node.id);
      if (!position) return;
      const isLeaf = !childrenOf(node).length;
      drawRecord(svg, {
        id: node.id,
        x: position.x - 34,
        y: position.y - 21,
        width: 68,
        height: 42,
        text: node.weight,
        badge: isDummy(node) ? "虚" : isLeaf ? "段" : "合",
        classes: [isDummy(node) ? "is-dummy" : "", selected.has(node.id) ? "is-selected" : "", activeIds.includes(node.id) ? "is-active" : ""]
      });
    });
    appendText(svg, 744, 620, `活动森林 ${activeIds.length} 棵 · 已补 ${state.dummyCount || 0} 个零长度虚段`, "es-card-sub");
  }

  function currentScene(step, state) {
    return step.scene || state.scene || document.getElementById("esScene")?.value || "workflow";
  }

  const ATOM_LABELS = {
    initialize: "建立完整初态",
    "begin-pass": "开始一趟归并",
    "select-run-group": "选择本组归并段",
    "merge-run-group": "读入、归并并写回",
    "complete-pass": "完成一趟归并",
    complete: "算法完成",
    "complete-single-run": "单段直接完成",
    "load-head": "装入各路头记录",
    "initialize-match": "建立败者树比较结点",
    "publish-champion": "发布当前冠军",
    "select-champion": "选中全局最小记录",
    "emit-champion": "输出冠军记录",
    "advance-winning-lane": "只推进冠军所属路",
    "mark-lane-exhausted": "耗尽路改用 +∞",
    "replay-match": "沿胜者路径向根重赛",
    "initial-fill": "填充固定工作区",
    "initial-fill-complete": "初始候选就绪",
    "select-minimum": "选择最小未冻结记录",
    "emit-record": "输出到当前初始归并段",
    "refill-active": "补入并留在当前段",
    "refill-and-freeze": "补入并冻结到下一段",
    "close-run": "封闭当前归并段",
    "begin-next-run": "解冻并开始下一段",
    "close-final-run": "封存最后归并段",
    "insert-dummy-runs": "补入零长度虚段",
    "select-k-minimum": "选择最小的 k 棵子树",
    "merge-k-subtrees": "合并并累计 WPL"
  };

  const ATOM_CODE_LINES = {
    initialize: 1,
    "begin-pass": 2,
    "select-run-group": 2,
    "merge-run-group": 4,
    "complete-pass": 5,
    complete: 6,
    "complete-single-run": 6,
    "load-head": 1,
    "initialize-match": 2,
    "publish-champion": 3,
    "select-champion": 3,
    "emit-champion": 4,
    "advance-winning-lane": 5,
    "mark-lane-exhausted": 5,
    "replay-match": 6,
    "initial-fill": 1,
    "initial-fill-complete": 1,
    "select-minimum": 2,
    "emit-record": 3,
    "refill-active": 4,
    "refill-and-freeze": 5,
    "close-run": 6,
    "begin-next-run": 6,
    "close-final-run": 6,
    "insert-dummy-runs": 2,
    "select-k-minimum": 3,
    "merge-k-subtrees": 4
  };

  function phaseForStep(step) {
    return ATOM_LABELS[step.atom] || step.phase || step.title || step.state?.phase || "外部排序状态";
  }

  function formulaForStep(step, state, scene) {
    if (step.formula) return step.formula;
    if (scene === "workflow") return `下一趟段数 = ⌈${state.runs?.length || 1} / ${state.k || 2}⌉；每趟读、写各 N`;
    if (scene === "loser-tree") return "每输出 1 条记录，只更新冠军叶到根的 O(log k) 条比较";
    if (scene === "replacement-selection") return "新值 ≥ lastOutput：留在当前段；新值 < lastOutput：冻结到下一段";
    return `d = (k−1−(n−1) mod (k−1)) mod (k−1)；读写量 = 2 × WPL`;
  }

  function summaryForStep(step) {
    return step.message || step.summary || step.action?.result?.text || "沿图中高亮对象完成本步。";
  }

  function renderDiagram(step, state) {
    const svg = document.getElementById("esDiagram");
    svg.setAttribute("viewBox", "0 0 1200 650");
    svg.replaceChildren();
    const title = svgElement("title");
    title.textContent = `${SCENES[currentScene(step, state)]?.title || "外部排序"}，第 ${stepIndex + 1} 步：${phaseForStep(step)}`;
    svg.append(title);
    addDefinitions(svg);
    const scene = currentScene(step, state);
    if (scene === "workflow") renderWorkflow(svg, state);
    else if (scene === "loser-tree") renderLoserTree(svg, state);
    else if (scene === "replacement-selection") renderReplacement(svg, state);
    else renderOptimal(svg, state);
  }

  function objectCenters() {
    const svg = document.getElementById("esDiagram");
    const centers = new Map();
    svg.querySelectorAll("[data-es-object]").forEach(node => {
      try {
        const box = node.getBBox();
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        centers.set(node.dataset.esObject, center);
        String(node.dataset.esAliases || "").split("|").filter(Boolean).forEach(alias => {
          if (!centers.has(alias)) centers.set(alias, center);
        });
      } catch {}
    });
    return centers;
  }

  function findObject(svg, id) {
    const objects = [...svg.querySelectorAll("[data-es-object]")];
    return objects.find(node => node.dataset.esObject === id)
      || objects.find(node => String(node.dataset.esAliases || "").split("|").includes(id))
      || null;
  }

  function animateMotions(step, previousCenters, runId) {
    const svg = document.getElementById("esDiagram");
    const motions = step.motions || step.movements || [];
    motions.forEach((motion, index) => {
      const from = previousCenters.get(motion.from);
      const target = findObject(svg, motion.to);
      if (!from || !target) return;
      let box;
      try { box = target.getBBox(); } catch { return; }
      const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const group = svgElement("g", { class: "es-moving" });
      group.append(svgElement("rect", { x: to.x - 28, y: to.y - 18, width: 56, height: 36, rx: 9 }));
      appendText(group, to.x, to.y + 6, motion.label ?? motion.value ?? "移动", "es-record-text");
      const movement = svgElement("animateTransform", {
        attributeName: "transform",
        type: "translate",
        from: `${from.x - to.x} ${from.y - to.y}`,
        to: "0 0",
        dur: `${700 + index * 70}ms`,
        fill: "freeze"
      });
      group.prepend(movement);
      svg.append(group);
      setTimeout(() => {
        if (runId !== renderRun) return;
        group.remove();
      }, 850 + index * 70);
    });
  }

  function normalizeAction(step, stage) {
    const part = step.action?.[stage];
    const flattenRefs = refs => Array.isArray(refs)
      ? refs
      : refs && typeof refs === "object"
        ? Object.values(refs).flat().filter(Boolean)
        : [];
    if (typeof part === "string") {
      return { text: part, refs: flattenRefs(step.action?.[`${stage}Refs`]) };
    }
    return {
      text: part?.text || part?.description || `观察本步的${stage === "look" ? "输入对象" : stage === "decision" ? "判断条件" : "状态变化"}。`,
      refs: flattenRefs(part?.refs || part?.objectRefs)
    };
  }

  function setActionButton(stage, step) {
    const suffix = `${stage[0].toUpperCase()}${stage.slice(1)}`;
    const part = normalizeAction(step, stage);
    document.getElementById(`esAction${suffix}Text`).textContent = part.text;
    const button = document.getElementById(`esAction${suffix}`);
    button.dataset.refs = part.refs.join("|");
  }

  function actionButtonId(stage) {
    return `esAction${stage[0].toUpperCase()}${stage.slice(1)}`;
  }

  function clearActionEmphasis() {
    document.querySelectorAll("#esDiagram .is-explained").forEach(node => node.classList.remove("is-explained"));
  }

  function emphasizeAction(button) {
    clearActionEmphasis();
    String(button?.dataset.refs || "").split("|").filter(Boolean).forEach(ref => {
      document.querySelectorAll("#esDiagram [data-es-object],#esDiagram [data-es-edge]").forEach(node => {
        const aliases = String(node.dataset.esAliases || "").split("|");
        if (node.dataset.esObject === ref || node.dataset.esEdge === ref || aliases.includes(ref)) node.classList.add("is-explained");
      });
    });
  }

  function restoreActionEmphasis() {
    const hovered = document.querySelector("#esActionLook:hover,#esActionDecision:hover,#esActionResult:hover");
    const focused = document.activeElement?.classList?.contains("es-action-item") ? document.activeElement : null;
    emphasizeAction(hovered || focused || document.getElementById(actionButtonId(actionStage)));
  }

  function syncActionStage() {
    ACTION_STAGES.forEach(stage => {
      const button = document.getElementById(actionButtonId(stage));
      const selected = stage === actionStage;
      button.classList.toggle("is-current-stage", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    restoreActionEmphasis();
  }

  function renderPseudocode(step) {
    const scene = currentScene(step, step.state || {});
    const lines = step.pseudocode || SCENES[scene].pseudocode;
    const activeLine = step.codeLine || step.pseudoLine || ATOM_CODE_LINES[step.atom] || 1;
    const host = document.getElementById("esPseudocode");
    host.replaceChildren(...lines.map((line, index) => {
      const item = document.createElement("li");
      item.textContent = line;
      item.dataset.line = String(index + 1);
      item.classList.toggle("is-current", index + 1 === activeLine);
      return item;
    }));
  }

  function renderInvariantStrip(state, scene) {
    const values = [];
    if (scene === "workflow") {
      values.push("段内有序", `总长度守恒 N=${state.totalLength ?? 0}`, `当前 ${state.runs?.length ?? 0} 段`, `读 ${state.readCount ?? 0} / 写 ${state.writeCount ?? 0}`);
    } else if (scene === "loser-tree") {
      const laneId = state.winnerLane || state.tree?.champion?.laneId;
      const winner = typeof laneId === "string" ? `R${laneId.split(":").at(-1)}` : Number.isInteger(laneId) ? `R${laneId}` : "—";
      values.push("各路段内有序", `冠军 ${winner}`, `输出 ${state.output?.length || 0} 条且非降`, "耗尽路 = +∞");
    } else if (scene === "replacement-selection") {
      const work = state.work || state.workspace || [];
      values.push(`工作区 ${work.filter(item => item.recordId).length}/${state.capacity || 0}`, `lastOutput=${state.lastOutput ?? "−∞"}`, `冻结 ${work.filter(item => item.recordId && item.frozen).length}`, `已完成 ${state.completedRuns?.length || 0} 段`);
    } else {
      values.push(`严格 ${state.k || 2} 叉`, `虚段 ${state.dummyCount || 0}`, `活动子树 ${(state.activeIds || []).length}`, `WPL=${state.mergeCost ?? state.wpl ?? 0}`, `读写=${state.readWrite ?? 0}`);
    }
    const host = document.getElementById("esInvariantStrip");
    host.replaceChildren(...values.map(value => {
      const item = document.createElement("span");
      item.textContent = value;
      return item;
    }));
  }

  function render(options = {}) {
    if (!steps.length) return;
    const step = steps[stepIndex];
    const before = step.beforeState && actionStage !== "result";
    const state = before ? step.beforeState : step.state;
    const previousCenters = options.animate && actionStage === "result" ? objectCenters() : new Map();
    const runId = ++renderRun;
    renderDiagram(step, state);
    if (options.animate && actionStage === "result") animateMotions(step, previousCenters, runId);
    const scene = currentScene(step, state);
    document.getElementById("esStepBadge").textContent = `${stepIndex + 1} / ${steps.length}`;
    document.getElementById("esStepPhase").textContent = phaseForStep(step);
    document.getElementById("esStepFormula").textContent = formulaForStep(step, state, scene);
    document.getElementById("esActionSummary").textContent = summaryForStep(step);
    ACTION_STAGES.forEach(stage => setActionButton(stage, step));
    syncActionStage();
    renderPseudocode(step);
    renderInvariantStrip(state, scene);
    document.getElementById("esPrevious").disabled = stepIndex === 0;
    document.getElementById("esNext").disabled = stepIndex === steps.length - 1;
    document.getElementById("esPlay").textContent = autoPlaying ? "暂停" : "自动播放";
  }

  function setActionStage(stage, { animate = false } = {}) {
    if (!ACTION_STAGES.includes(stage)) return;
    actionStage = stage;
    render({ animate: animate && stage === "result" });
  }

  function pause() {
    if (timer) clearTimeout(timer);
    timer = null;
    autoPlaying = false;
    renderRun += 1;
    document.getElementById("esDiagram")?.querySelectorAll(".es-moving").forEach(node => node.remove());
    if (mounted) document.getElementById("esPlay").textContent = "自动播放";
  }

  function scheduleAutoAdvance(delay = 900) {
    if (!autoPlaying) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!autoPlaying) return;
      const stageIndex = ACTION_STAGES.indexOf(actionStage);
      if (stageIndex < ACTION_STAGES.length - 1) {
        const next = ACTION_STAGES[stageIndex + 1];
        setActionStage(next, { animate: next === "result" });
        scheduleAutoAdvance(next === "result" && (steps[stepIndex].motions || steps[stepIndex].movements || []).length ? 1350 : 900);
        return;
      }
      if (stepIndex >= steps.length - 1) {
        pause();
        return;
      }
      stepIndex += 1;
      actionStage = "look";
      render();
      scheduleAutoAdvance(900);
    }, delay);
  }

  function move(delta) {
    pause();
    stepIndex = Math.max(0, Math.min(steps.length - 1, stepIndex + delta));
    actionStage = "look";
    render();
  }

  function parseList(text) {
    const parts = String(text || "").split(/[，,\s]+/u).filter(Boolean);
    if (!parts.length) throw new Error("请至少输入一个整数。");
    if (parts.length > 30) throw new Error("单个示例最多显示 30 个数值。");
    const values = parts.map(Number);
    if (values.some(value => !Number.isInteger(value))) throw new Error("只能填写整数，并用逗号分隔。");
    return values;
  }

  function parseRuns(text) {
    const groups = String(text || "").split(/[|｜]/u).map(item => item.trim()).filter(Boolean);
    if (groups.length < 2) throw new Error("请用 | 分隔至少两个有序归并段。");
    if (groups.length > 6) throw new Error("为保持图中文字可读，单次最多展示 6 路。");
    return groups.map((group, index) => {
      const values = parseList(group);
      if (values.some((value, itemIndex) => itemIndex > 0 && value < values[itemIndex - 1])) throw new Error(`第 ${index + 1} 路必须按非降顺序填写。`);
      return values;
    });
  }

  function callBuilder(scene, data, k, capacity) {
    const api = model();
    if (!api) throw new Error("外部排序模型尚未加载，请刷新后重试。");
    if (typeof api.buildScenario === "function") return api.buildScenario(scene, { data, k, capacity });
    if (scene === "workflow") return api.buildWorkflowSteps(data, k);
    if (scene === "loser-tree") return api.buildLoserTreeSteps(data);
    if (scene === "replacement-selection") return api.buildReplacementSelectionSteps(data, capacity);
    return api.buildOptimalMergeSteps(data, k);
  }

  function rebuild() {
    pause();
    const error = document.getElementById("esInputError");
    try {
      const scene = document.getElementById("esScene").value;
      const text = document.getElementById("esData").value;
      const k = Number(document.getElementById("esK").value);
      const capacity = Number(document.getElementById("esCapacity").value);
      let data = scene === "loser-tree" ? parseRuns(text) : parseList(text);
      if (["workflow", "optimal-merge"].includes(scene) && data.some(value => value <= 0)) throw new Error("归并段长度必须是正整数。");
      if (scene === "replacement-selection" && (!Number.isInteger(capacity) || capacity < 2 || capacity > 8 || capacity > data.length)) throw new Error("工作区容量 W 必须是 2～8，且不能超过输入记录数。");
      if (["workflow", "optimal-merge"].includes(scene) && (!Number.isInteger(k) || k < 2 || k > 6)) throw new Error("归并路数 k 必须是 2～6。");
      steps = callBuilder(scene, data, k, capacity);
      if (!Array.isArray(steps) || !steps.length) throw new Error("当前输入没有生成可播放步骤。");
      stepIndex = 0;
      actionStage = "look";
      error.hidden = true;
      error.textContent = "";
      render();
    } catch (exception) {
      error.textContent = exception.message;
      error.hidden = false;
    }
  }

  function updatePresetOptions(scene) {
    const select = document.getElementById("esPreset");
    select.replaceChildren(...PRESETS[scene].map(preset => {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.label;
      return option;
    }));
  }

  function applyPreset({ rebuildNow = true } = {}) {
    const scene = document.getElementById("esScene").value;
    const preset = PRESETS[scene].find(item => item.id === document.getElementById("esPreset").value) || PRESETS[scene][0];
    document.getElementById("esData").value = preset.data;
    if (preset.k) document.getElementById("esK").value = preset.k;
    if (preset.capacity) document.getElementById("esCapacity").value = preset.capacity;
    if (rebuildNow) rebuild();
  }

  function changeScene() {
    pause();
    const scene = document.getElementById("esScene").value;
    const meta = SCENES[scene];
    document.getElementById("esDataLabel").textContent = meta.dataLabel;
    document.getElementById("esData").placeholder = meta.placeholder;
    document.getElementById("esKField").hidden = !meta.showK;
    document.getElementById("esCapacityField").hidden = !meta.showCapacity;
    document.getElementById("esInputRuleText").textContent = meta.rule;
    updatePresetOptions(scene);
    document.getElementById("esPreset").value = PRESETS[scene][0].id;
    applyPreset();
  }

  function mount() {
    if (mounted) return;
    if (!document.getElementById("esDiagram")) return;
    mounted = true;
    document.getElementById("esScene").addEventListener("change", changeScene);
    document.getElementById("esPreset").addEventListener("change", () => applyPreset());
    document.getElementById("esBuild").addEventListener("click", rebuild);
    document.getElementById("esPrevious").addEventListener("click", () => move(-1));
    document.getElementById("esNext").addEventListener("click", () => move(1));
    document.getElementById("esReset").addEventListener("click", () => {
      pause();
      stepIndex = 0;
      actionStage = "look";
      render();
    });
    document.getElementById("esPlay").addEventListener("click", () => {
      if (autoPlaying) {
        pause();
        return;
      }
      if (stepIndex === steps.length - 1 && actionStage === "result") {
        stepIndex = 0;
        actionStage = "look";
      }
      autoPlaying = true;
      render();
      scheduleAutoAdvance();
    });
    ACTION_STAGES.forEach(stage => {
      const button = document.getElementById(actionButtonId(stage));
      button.addEventListener("mouseenter", () => emphasizeAction(button));
      button.addEventListener("mouseleave", restoreActionEmphasis);
      button.addEventListener("focus", () => emphasizeAction(button));
      button.addEventListener("blur", restoreActionEmphasis);
      button.addEventListener("click", () => {
        pause();
        setActionStage(stage, { animate: stage === "result" });
      });
    });
    updatePresetOptions("workflow");
    document.getElementById("esPreset").value = PRESETS.workflow[0].id;
    applyPreset({ rebuildNow: false });
    rebuild();
  }

  return {
    mount,
    pause,
    rebuild,
    parseList,
    parseRuns,
    PRESETS,
    SCENES
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/external-sort-lab.js");
