(function attachMstLab(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MstLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createMstLab(root) {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const MODE_META = {
    prim: {
      title: "Prim 最小生成树实验台",
      rule: "输入连通、简单、无向带权图。Prim 从指定起点扩张顶点集合 U；邻接点、候选行和平局均按稳定名称顺序处理。",
      pseudocode: [
        "把起点加入 U",
        "扫描新顶点的邻接边，更新外部顶点最小连接代价",
        "从 V−U 中选择代价最小的顶点",
        "加入对应横切边和外部顶点",
        "重复直到 U=V"
      ]
    },
    kruskal: {
      title: "Kruskal 最小生成树实验台",
      rule: "输入连通、简单、无向带权图。Kruskal 不需要起点；边按“权值—稳定边 ID”排序，并用连通分量判断是否成环。",
      pseudocode: [
        "将全部边按权值非降序排列",
        "取下一条尚未处理的最轻边 (u,v)",
        "若 Find(u)≠Find(v)，接纳边并 Union",
        "若两端同根，拒绝该边以避免成环",
        "接纳 |V|−1 条边后停止"
      ]
    }
  };
  const ATOM_LABELS = {
    initialize: "建立完整带权图",
    "prim-start": "选定 Prim 起点",
    "prim-update-key": "更新最小连接代价",
    "prim-keep-key": "保留更优候选",
    "prim-ignore-tree-edge": "跳过树内边",
    "prim-finish-scan": "结束邻接扫描",
    "prim-select-min": "选择最小横切边",
    "kruskal-sort": "稳定排序全部边",
    "kruskal-focus-edge": "取下一条最轻边",
    "kruskal-accept-edge": "接纳并合并分量",
    "kruskal-reject-cycle": "拒绝成环边",
    complete: "最小生成树完成"
  };

  let mounted = false;
  let steps = [];
  let stepIndex = 0;
  let actionStage = "look";
  let autoPlaying = false;
  let timer = null;
  let renderRun = 0;
  let renderPromise = Promise.resolve();

  function model() {
    return root?.MstModel || (typeof require === "function" ? require("./mst-model.js") : null);
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
    return element;
  }

  function appendText(parent, x, y, value, className, anchor = "middle") {
    const text = svgElement("text", { x, y, class: className, "text-anchor": anchor });
    text.textContent = value;
    parent.append(text);
    return text;
  }

  function addDefinitions(svg) {
    const defs = svgElement("defs");
    const marker = svgElement("marker", { id: "mst-arrow", viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" });
    marker.append(svgElement("path", { d: "M 0 0 L 10 5 L 0 10 z", class: "mst-arrow-head" }));
    defs.append(marker);
    svg.append(defs);
  }

  function drawZone(svg, id, x, y, width, height, title, subtitle = "", aliases = "") {
    const group = svgElement("g", { class: "mst-zone", "data-mst-object": id, "data-mst-aliases": [id.replace("-zone", ""), aliases].filter(Boolean).join("|") });
    group.append(svgElement("rect", { x, y, width, height, rx: 18 }));
    appendText(group, x + 22, y + 32, title, "mst-zone-title", "start");
    if (subtitle) appendText(group, x + 22, y + 55, subtitle, "mst-zone-subtitle", "start");
    svg.append(group);
    return group;
  }

  function vertexLabel(state, id) {
    return state.graph.vertices.find(vertex => vertex.id === id)?.label || id;
  }

  function edgeById(state, id) {
    return state.graph.edges.find(edge => edge.id === id);
  }

  function chooseWeightLabelPosition(state, from, to, placed) {
    const midpointX = (from.x + to.x) / 2;
    const midpointY = (from.y + to.y) / 2;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const normal = { x: -dy / length, y: dx / length };
    const tangent = { x: dx / length, y: dy / length };
    const candidates = [
      [14, 0], [-14, 0], [28, 0], [-28, 0], [14, 18], [14, -18], [-14, 18], [-14, -18]
    ].map(([normalOffset, tangentOffset]) => ({
      x: midpointX + normal.x * normalOffset + tangent.x * tangentOffset,
      y: midpointY + normal.y * normalOffset + tangent.y * tangentOffset,
      offset: Math.abs(normalOffset) + Math.abs(tangentOffset)
    }));
    return candidates.map(candidate => {
      let score = candidate.offset;
      if (candidate.x < 48 || candidate.x > 680 || candidate.y < 88 || candidate.y > 548) score += 2000;
      state.graph.vertices.forEach(vertex => {
        const distance = Math.hypot(candidate.x - vertex.x, candidate.y - vertex.y);
        if (distance < 45) score += (45 - distance) * 120;
      });
      placed.forEach(position => {
        const distance = Math.hypot(candidate.x - position.x, candidate.y - position.y);
        if (distance < 30) score += (30 - distance) * 180;
      });
      return { ...candidate, score };
    }).sort((left, right) => left.score - right.score || left.y - right.y || left.x - right.x)[0];
  }

  function drawGraph(svg, state) {
    const positions = new Map(state.graph.vertices.map(vertex => [vertex.id, vertex]));
    const treeVertices = new Set(state.treeVertexIds);
    const placedWeightLabels = [];
    state.graph.edges.forEach(edge => {
      const from = positions.get(edge.from);
      const to = positions.get(edge.to);
      const classes = ["mst-edge"];
      if (state.treeEdgeIds.includes(edge.id)) classes.push("is-tree");
      if (state.rejectedEdgeIds.includes(edge.id)) classes.push("is-rejected");
      if (state.currentEdgeId === edge.id) classes.push("is-current");
      const crossesPrimCut = state.scene === "prim" && treeVertices.has(edge.from) !== treeVertices.has(edge.to);
      if (crossesPrimCut && !state.treeEdgeIds.includes(edge.id)) classes.push("is-crossing");
      else if (state.scene === "prim" && state.inspectedEdgeIds.includes(edge.id) && !state.treeEdgeIds.includes(edge.id)) classes.push("is-inspected");
      const aliases = [edge.id];
      if (state.treeEdgeIds.includes(edge.id)) aliases.push("treeEdges");
      if (state.currentEdgeId === edge.id) aliases.push("current");
      if (crossesPrimCut) aliases.push("best");
      const path = svgElement("line", { x1: from.x, y1: from.y, x2: to.x, y2: to.y, class: classes.join(" "), "data-mst-edge": edge.id, "data-mst-aliases": aliases.join("|") });
      svg.append(path);
      const labelPosition = chooseWeightLabelPosition(state, from, to, placedWeightLabels);
      placedWeightLabels.push(labelPosition);
      const label = svgElement("g", { class: "mst-weight", "data-mst-object": `weight:${edge.id}`, "data-mst-aliases": edge.id });
      label.append(svgElement("circle", { cx: labelPosition.x, cy: labelPosition.y, r: 13 }));
      appendText(label, labelPosition.x, labelPosition.y + 5, edge.weight, "mst-weight-text");
      svg.append(label);
    });
    state.graph.vertices.forEach(vertex => {
      const classes = ["mst-vertex"];
      if (state.treeVertexIds.includes(vertex.id)) classes.push("is-tree");
      if (state.currentVertexId === vertex.id) classes.push("is-current");
      const group = svgElement("g", { class: classes.join(" "), "data-mst-object": vertex.id, "data-mst-aliases": state.currentVertexId === vertex.id ? "current|treeVertices" : "treeVertices" });
      group.append(svgElement("circle", { cx: vertex.x, cy: vertex.y, r: 29 }));
      if (state.currentVertexId === vertex.id) group.append(svgElement("circle", { cx: vertex.x, cy: vertex.y, r: 36, class: "mst-current-ring" }));
      appendText(group, vertex.x, vertex.y + 7, vertex.label, "mst-vertex-label");
      svg.append(group);
    });
  }

  function chip(group, id, x, y, text, aliases = "", width = 42) {
    const item = svgElement("g", { class: "mst-chip", "data-mst-object": id, "data-mst-aliases": aliases });
    item.append(svgElement("rect", { x, y, width, height: 25, rx: 12 }));
    appendText(item, x + width / 2, y + 17, text, "mst-chip-text");
    group.append(item);
    return item;
  }

  function drawPrimPanel(svg, state) {
    const x = 746;
    appendText(svg, x, 95, "树内集合 U", "mst-panel-heading", "start");
    state.treeVertexIds.forEach((id, index) => chip(svg, `u:${id}`, x + (index % 7) * 46, 108 + Math.floor(index / 7) * 30, vertexLabel(state, id), `${id}|treeVertices`));
    const outside = state.graph.vertices.filter(vertex => !state.treeVertexIds.includes(vertex.id));
    appendText(svg, x, 172, "树外集合 V−U", "mst-panel-heading", "start");
    outside.forEach((vertex, index) => chip(svg, `outside:${vertex.id}`, x + (index % 7) * 46, 185 + Math.floor(index / 7) * 30, vertex.label, vertex.id));

    appendText(svg, x, 250, "外部顶点候选表", "mst-panel-heading", "start");
    appendText(svg, x, 274, "顶点", "mst-table-head", "start");
    appendText(svg, x + 58, 274, "最小代价", "mst-table-head", "start");
    appendText(svg, x + 150, 274, "前驱 / 候选边", "mst-table-head", "start");
    state.graph.vertices.forEach((vertex, index) => {
      const y = 286 + index * 30;
      const rowId = model().__test.primRowId(vertex.id);
      const group = svgElement("g", { class: `mst-table-row${state.treeVertexIds.includes(vertex.id) ? " is-complete" : ""}`, "data-mst-object": rowId, "data-mst-aliases": `${vertex.id}|best` });
      group.append(svgElement("rect", { x, y, width: 332, height: 27, rx: 7 }));
      const best = state.bestByVertex[vertex.id];
      appendText(group, x + 10, y + 19, vertex.label, "mst-table-text", "start");
      appendText(group, x + 75, y + 19, state.treeVertexIds.includes(vertex.id) ? "已入树" : best?.weight ?? "∞", "mst-table-text", "start");
      const parent = best?.fromVertexId ? vertexLabel(state, best.fromVertexId) : "—";
      const edge = best?.edgeId ? edgeById(state, best.edgeId) : null;
      appendText(group, x + 150, y + 19, edge ? `${parent} / ${edge.labels[0]}-${edge.labels[1]}` : "—", "mst-table-text", "start");
      svg.append(group);
    });
  }

  function componentGroups(state) {
    const groups = new Map();
    state.graph.vertices.forEach(vertex => {
      const rootId = state.componentByVertex[vertex.id];
      if (!groups.has(rootId)) groups.set(rootId, []);
      groups.get(rootId).push(vertex.id);
    });
    return [...groups.values()].map(members => members.sort((left, right) => vertexLabel(state, left).localeCompare(vertexLabel(state, right), "zh-CN")))
      .sort((left, right) => vertexLabel(state, left[0]).localeCompare(vertexLabel(state, right[0]), "zh-CN"));
  }

  function drawKruskalPanel(svg, state, step) {
    const x = 746;
    appendText(svg, x, 95, "非降序边序列", "mst-panel-heading", "start");
    state.sortedEdgeIds.forEach((id, index) => {
      const edge = edgeById(state, id);
      const column = Math.floor(index / 12);
      const row = index % 12;
      const rowX = x + column * 168;
      const rowY = 108 + row * 27;
      const classes = ["mst-edge-row"];
      if (state.treeEdgeIds.includes(id)) classes.push("is-accepted");
      if (state.rejectedEdgeIds.includes(id)) classes.push("is-rejected");
      if (state.currentEdgeId === id) classes.push("is-current");
      const group = svgElement("g", { class: classes.join(" "), "data-mst-object": model().__test.kruskalRowId(id), "data-mst-aliases": `${id}|sortedEdges|edgeCursor` });
      group.append(svgElement("rect", { x: rowX, y: rowY, width: 160, height: 23, rx: 6 }));
      appendText(group, rowX + 8, rowY + 16, `${index + 1}. ${edge.labels[0]}-${edge.labels[1]}  w=${edge.weight}`, "mst-edge-row-text", "start");
      appendText(group, rowX + 150, rowY + 16, state.treeEdgeIds.includes(id) ? "✓" : state.rejectedEdgeIds.includes(id) ? "×" : state.currentEdgeId === id ? "?" : "", "mst-edge-row-status", "end");
      svg.append(group);
    });

    const referencedEdgeId = state.currentEdgeId || step?.action?.decision?.refs?.edgeIds?.[0] || null;
    const referencedEdge = referencedEdgeId ? edgeById(state, referencedEdgeId) : null;
    if (referencedEdge) {
      const leftRoot = state.componentByVertex[referencedEdge.from];
      const rightRoot = state.componentByVertex[referencedEdge.to];
      const relation = leftRoot === rightRoot ? "同根：拒绝或已完成合并" : "异根：可以接纳并合并";
      const findGroup = svgElement("g", { class: "mst-find-result", "data-mst-object": "find-result", "data-mst-aliases": `${referencedEdge.id}|current|components` });
      appendText(findGroup, x, 454, `Find(${referencedEdge.labels[0]})=${vertexLabel(state, leftRoot)}　Find(${referencedEdge.labels[1]})=${vertexLabel(state, rightRoot)}`, "mst-find-formula", "start");
      appendText(findGroup, x + 330, 454, relation, "mst-find-relation", "end");
      svg.append(findGroup);
    }

    appendText(svg, x, 482, "当前连通分量（★为代表元）", "mst-panel-heading", "start");
    let cursorX = x;
    let cursorY = 497;
    let rowHeight = 0;
    componentGroups(state).forEach(members => {
      const memberData = members.map(id => {
        const label = vertexLabel(state, id);
        const rootId = state.componentByVertex[id];
        const shownLabel = id === rootId ? `${label}★` : label;
        const width = Math.min(86, Math.max(38, [...shownLabel].length * 12 + 18));
        return { id, label: shownLabel, width };
      });
      const compactInnerWidth = memberData.reduce((sum, item) => sum + item.width, 0) + Math.max(0, memberData.length - 1) * 6;
      const groupWidth = Math.min(332, Math.max(72, compactInnerWidth + 36));
      if (cursorX !== x && cursorX + groupWidth > x + 332) {
        cursorX = x;
        cursorY += rowHeight + 4;
        rowHeight = 0;
      }
      const groupX = cursorX;
      const groupY = cursorY;
      const rightLimit = groupX + groupWidth - 16;
      let chipX = groupX + 22;
      let chipY = groupY + 2;
      let memberRows = 1;
      const placements = memberData.map(item => {
        if (chipX + item.width > rightLimit) {
          chipX = groupX + 22;
          chipY += 27;
          memberRows += 1;
        }
        const placement = { ...item, x: chipX, y: chipY };
        chipX += item.width + 6;
        return placement;
      });
      const groupHeight = 4 + memberRows * 27;
      const wrapper = svgElement("g", { class: "mst-component" });
      wrapper.append(svgElement("rect", { x: groupX, y: groupY, width: groupWidth, height: groupHeight, rx: 9 }));
      appendText(wrapper, groupX + 8, groupY + 21, `{`, "mst-component-brace", "start");
      placements.forEach(item => chip(wrapper, model().__test.dsuId(item.id), item.x, item.y, item.label, `${item.id}|components`, item.width));
      appendText(wrapper, groupX + groupWidth - 8, groupY + 21, `}`, "mst-component-brace", "end");
      svg.append(wrapper);
      cursorX += groupWidth + 8;
      rowHeight = Math.max(rowHeight, groupHeight);
    });
  }

  function drawSummary(svg, state) {
    const edges = state.treeEdgeIds.map(id => {
      const edge = edgeById(state, id);
      return `${edge.labels[0]}-${edge.labels[1]}:${edge.weight}`;
    });
    const tokens = edges.length ? edges : ["尚未选边"];
    const lines = [];
    let line = "";
    tokens.forEach(token => {
      const candidate = line ? `${line}，${token}` : token;
      if ([...candidate].length > 28 && line) {
        lines.push(line);
        line = token;
      } else line = candidate;
    });
    if (line) lines.push(line);
    const edgeGroup = svgElement("g", { class: "mst-summary-group", "data-mst-object": "treeEdges" });
    appendText(edgeGroup, 42, 584, "当前 MST 边", "mst-summary-label", "start");
    lines.slice(0, 3).forEach((value, index) => appendText(edgeGroup, 42, 608 + index * 19, value, "mst-summary-value", "start"));
    svg.append(edgeGroup);
    const totalGroup = svgElement("g", { class: "mst-summary-group", "data-mst-object": "totalWeight" });
    appendText(totalGroup, 510, 584, "累计权值", "mst-summary-label", "start");
    appendText(totalGroup, 510, 619, state.totalWeight, "mst-summary-number", "start");
    svg.append(totalGroup);
    const progressGroup = svgElement("g", { class: "mst-summary-group", "data-mst-object": state.scene === "prim" ? "treeVertices" : "edgeCursor" });
    appendText(progressGroup, 605, 584, "进度", "mst-summary-label", "start");
    appendText(progressGroup, 605, 619, `${state.treeEdgeIds.length} / ${Math.max(0, state.graph.vertices.length - 1)}`, "mst-summary-number", "start");
    svg.append(progressGroup);
  }

  function renderDiagram(step, state) {
    const svg = document.getElementById("mstDiagram");
    svg.replaceChildren();
    svg.setAttribute("viewBox", "0 0 1120 680");
    addDefinitions(svg);
    drawZone(svg, "graph-zone", 18, 18, 696, 644, "完整带权图", "全部顶点、边和权值始终保留；主线只强化当前安全边判断", "current");
    drawZone(svg, "state-zone", 728, 18, 374, 644, state.scene === "prim" ? "Prim 割与候选代价" : "Kruskal 边序列与分量", state.scene === "prim" ? "U 向 V−U 扩张" : "从轻到重，只有异分量边可接纳", state.scene === "prim" ? "best|treeVertices" : "sortedEdges|components|edgeCursor");
    drawGraph(svg, state);
    if (state.scene === "prim") drawPrimPanel(svg, state);
    else drawKruskalPanel(svg, state, step);
    drawSummary(svg, state);
    return svg;
  }

  function objectCenters() {
    const svg = document.getElementById("mstDiagram");
    const centers = new Map();
    if (!svg) return centers;
    svg.querySelectorAll("[data-mst-object],[data-mst-edge]").forEach(node => {
      const id = node.getAttribute("data-mst-object") || node.getAttribute("data-mst-edge");
      try {
        const box = node.getBBox();
        centers.set(id, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      } catch {}
    });
    return centers;
  }

  function findObject(svg, id) {
    return [...svg.querySelectorAll("[data-mst-object],[data-mst-edge]")].find(node => {
      const exact = node.getAttribute("data-mst-object") === id || node.getAttribute("data-mst-edge") === id;
      const aliases = (node.getAttribute("data-mst-aliases") || "").split("|").filter(Boolean);
      return exact || aliases.includes(id);
    });
  }

  function animateMotions(step, previousCenters, runId) {
    const svg = document.getElementById("mstDiagram");
    if (!svg || !step?.motions?.length || root?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return Promise.resolve();
    const animations = step.motions.map(motion => {
      const target = findObject(svg, motion.objectId) || findObject(svg, motion.to);
      const from = previousCenters.get(motion.from) || previousCenters.get(motion.objectId);
      let targetBox;
      try { targetBox = target?.getBBox(); } catch { targetBox = null; }
      if (!target || !from || !targetBox) return Promise.resolve();
      const to = { x: targetBox.x + targetBox.width / 2, y: targetBox.y + targetBox.height / 2 };
      const clone = target.cloneNode(true);
      clone.removeAttribute("data-mst-object");
      clone.removeAttribute("data-mst-edge");
      clone.querySelectorAll?.("[data-mst-object],[data-mst-edge]").forEach(node => {
        node.removeAttribute("data-mst-object");
        node.removeAttribute("data-mst-edge");
      });
      clone.setAttribute("class", `${clone.getAttribute("class") || ""} mst-moving`);
      const animation = svgElement("animateTransform", {
        attributeName: "transform",
        type: "translate",
        from: `${from.x - to.x} ${from.y - to.y}`,
        to: "0 0",
        dur: "0.72s",
        fill: "freeze",
        begin: "0s"
      });
      clone.append(animation);
      target.style.visibility = "hidden";
      svg.append(clone);
      return new Promise(resolve => {
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          if (runId !== renderRun) {
            clone.remove();
            resolve(false);
            return;
          }
          if (target.isConnected) target.style.visibility = "";
          clone.remove();
          resolve(runId === renderRun);
        };
        animation.addEventListener("endEvent", finish, { once: true });
        setTimeout(finish, 900);
      });
    });
    return Promise.all(animations);
  }

  function flattenRefs(refs) {
    return Object.values(refs || {}).flat().filter(Boolean);
  }

  function emphasizeStage(stage) {
    const step = steps[stepIndex];
    const refs = new Set(flattenRefs(step?.action?.[stage]?.refs));
    const svg = document.getElementById("mstDiagram");
    svg?.querySelectorAll("[data-mst-object],[data-mst-edge]").forEach(node => {
      const id = node.getAttribute("data-mst-object") || node.getAttribute("data-mst-edge");
      const aliases = (node.getAttribute("data-mst-aliases") || "").split("|").filter(Boolean);
      node.classList.toggle("is-emphasized", refs.has(id) || aliases.some(alias => refs.has(alias)));
      node.classList.toggle("is-deemphasized", refs.size > 0 && !(refs.has(id) || aliases.some(alias => refs.has(alias))));
    });
  }

  function semanticIds(node) {
    return [
      node.getAttribute("data-mst-object"),
      node.getAttribute("data-mst-edge"),
      ...(node.getAttribute("data-mst-aliases") || "").split("|")
    ].filter(Boolean);
  }

  function stagesForNode(step, node) {
    const ids = new Set(semanticIds(node));
    return ACTION_STAGES.filter(stage => flattenRefs(step?.action?.[stage]?.refs).some(id => ids.has(id)));
  }

  function bindDiagramInteractions(step) {
    const svg = document.getElementById("mstDiagram");
    svg?.querySelectorAll("[data-mst-object],[data-mst-edge]").forEach(node => {
      if (node.classList.contains("mst-zone") || node.classList.contains("mst-moving")) return;
      const linkedStages = stagesForNode(step, node);
      if (!linkedStages.length) return;
      node.classList.add("is-linked");
      node.addEventListener("mouseenter", () => emphasizeStage(linkedStages.includes(actionStage) ? actionStage : linkedStages[0]));
      node.addEventListener("mouseleave", () => emphasizeStage(actionStage));
      node.addEventListener("click", event => {
        event.stopPropagation();
        pause();
        actionStage = linkedStages.includes(actionStage)
          ? actionStage
          : ["result", "decision", "look"].find(stage => linkedStages.includes(stage)) || linkedStages[0];
        render({ animate: actionStage === "result" });
      });
    });
  }

  function renderPseudocode(mode, atom) {
    const list = document.getElementById("mstPseudocode");
    const lines = MODE_META[mode].pseudocode;
    const activeIndex = mode === "prim"
      ? atom === "prim-start" ? 0 : atom.startsWith("prim-") && atom !== "prim-select-min" ? 1 : atom === "prim-select-min" ? 2 : atom === "complete" ? 4 : -1
      : atom === "kruskal-sort" ? 0 : atom === "kruskal-focus-edge" ? 1 : atom === "kruskal-accept-edge" ? 2 : atom === "kruskal-reject-cycle" ? 3 : atom === "complete" ? 4 : -1;
    list.replaceChildren(...lines.map((line, index) => {
      const item = document.createElement("li");
      item.textContent = line;
      item.classList.toggle("is-active", index === activeIndex);
      return item;
    }));
  }

  function renderInvariantStrip(state) {
    const strip = document.getElementById("mstInvariantStrip");
    const componentCount = new Set(Object.values(state.componentByVertex)).size;
    const items = state.scene === "prim"
      ? [
          ["完整图", `${state.graph.vertices.length} 点 / ${state.graph.edges.length} 边`],
          ["当前树 U", `${state.treeVertexIds.length} / ${state.graph.vertices.length} 个顶点`],
          ["安全性", "每次只取当前割的最轻候选"],
          ["无环", `${state.treeEdgeIds.length}=|U|−1`]
        ]
      : [
          ["完整图", `${state.graph.vertices.length} 点 / ${state.graph.edges.length} 边`],
          ["当前分量", `${componentCount} 个`],
          ["处理顺序", `游标 ${state.edgeCursor} / ${state.sortedEdgeIds.length}`],
          ["无环", "仅接纳不同分量之间的边"]
        ];
    strip.replaceChildren(...items.map(([label, value]) => {
      const item = document.createElement("div");
      item.innerHTML = `<small>${label}</small><b>${value}</b>`;
      return item;
    }));
  }

  function updateExplanation(step, state) {
    const meta = MODE_META[state.scene];
    document.getElementById("mstLabTitle").textContent = meta.title;
    document.getElementById("mstInputRuleText").textContent = meta.rule;
    document.getElementById("mstActionSummary").textContent = step.action.summary;
    ACTION_STAGES.forEach(stage => {
      const button = document.getElementById(`mstAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.querySelector("span").textContent = step.action[stage].text;
      button.setAttribute("aria-pressed", String(stage === actionStage));
      button.classList.toggle("is-active", stage === actionStage);
    });
    document.getElementById("mstCurrentExplanation").textContent = step.action[actionStage].text;
    document.getElementById("mstStepBadge").textContent = `${stepIndex + 1} / ${steps.length} · ${ACTION_STAGES.indexOf(actionStage) + 1}/3`;
    document.getElementById("mstStepPhase").textContent = ATOM_LABELS[step.atom] || step.atom;
    document.getElementById("mstStepFormula").textContent = state.scene === "prim"
      ? `|U|=${state.treeVertexIds.length}　已选边=${state.treeEdgeIds.length}　权值=${state.totalWeight}`
      : `分量=${new Set(Object.values(state.componentByVertex)).size}　已选边=${state.treeEdgeIds.length}　权值=${state.totalWeight}`;
    renderPseudocode(state.scene, step.atom);
    renderInvariantStrip(state);
  }

  function render(options = {}) {
    if (!steps.length) return Promise.resolve();
    const step = steps[stepIndex];
    const previousCenters = objectCenters();
    const runId = ++renderRun;
    const state = actionStage === "result" ? step.state : step.beforeState;
    renderDiagram(step, state);
    updateExplanation(step, state);
    emphasizeStage(actionStage);
    bindDiagramInteractions(step);
    const animation = options.animate && actionStage === "result" ? animateMotions(step, previousCenters, runId) : Promise.resolve();
    document.getElementById("mstPrevious").disabled = stepIndex === 0 && actionStage === "look";
    document.getElementById("mstNext").disabled = stepIndex === steps.length - 1 && actionStage === "result";
    document.getElementById("mstPlay").textContent = autoPlaying ? "暂停" : "自动播放";
    renderPromise = animation;
    return animation;
  }

  function pause() {
    if (timer) clearTimeout(timer);
    timer = null;
    autoPlaying = false;
    renderRun += 1;
  }

  async function scheduleAutoAdvance() {
    if (!autoPlaying) return;
    await renderPromise;
    if (!autoPlaying) return;
    const delay = actionStage === "result" ? 350 : 850;
    timer = setTimeout(() => {
      timer = null;
      if (!autoPlaying) return;
      const advanced = nextStage(true);
      if (!advanced) {
        pause();
        render();
        return;
      }
      scheduleAutoAdvance();
    }, delay);
  }

  function nextStage(animate = true) {
    const stageIndex = ACTION_STAGES.indexOf(actionStage);
    if (stageIndex < ACTION_STAGES.length - 1) actionStage = ACTION_STAGES[stageIndex + 1];
    else if (stepIndex < steps.length - 1) {
      stepIndex += 1;
      actionStage = "look";
    } else return false;
    render({ animate });
    return true;
  }

  function previousStage() {
    const stageIndex = ACTION_STAGES.indexOf(actionStage);
    if (stageIndex > 0) actionStage = ACTION_STAGES[stageIndex - 1];
    else if (stepIndex > 0) {
      stepIndex -= 1;
      actionStage = "result";
    } else return false;
    render();
    return true;
  }

  function currentMode() {
    return document.getElementById("mstMode").value;
  }

  function populatePresets() {
    const select = document.getElementById("mstPreset");
    select.replaceChildren(...model().PRESETS.map(preset => {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.label;
      return option;
    }));
  }

  function applyPreset() {
    const preset = model().PRESETS.find(item => item.id === document.getElementById("mstPreset").value) || model().PRESETS[0];
    if (!preset) return;
    document.getElementById("mstEdges").value = preset.graph;
    document.getElementById("mstStart").value = preset.start;
  }

  function updateStartControl() {
    const kruskal = currentMode() === "kruskal";
    const input = document.getElementById("mstStart");
    input.disabled = kruskal;
    input.closest("label").classList.toggle("is-disabled", kruskal);
  }

  function rebuild() {
    pause();
    const error = document.getElementById("mstInputError");
    try {
      const mode = currentMode();
      steps = model().buildMstSteps(document.getElementById("mstEdges").value, document.getElementById("mstStart").value.trim(), mode);
      const report = model().validateSteps(steps, mode);
      if (!report.valid) throw new Error(report.issues[0]);
      error.hidden = true;
      error.textContent = "";
      stepIndex = 0;
      actionStage = "look";
      render();
    } catch (problem) {
      error.textContent = problem?.message || String(problem);
      error.hidden = false;
    }
  }

  function bind() {
    document.getElementById("mstMode").addEventListener("change", () => { pause(); updateStartControl(); rebuild(); });
    document.getElementById("mstPreset").addEventListener("change", () => { applyPreset(); rebuild(); });
    document.getElementById("mstBuild").addEventListener("click", rebuild);
    document.getElementById("mstPrevious").addEventListener("click", () => { pause(); previousStage(); });
    document.getElementById("mstNext").addEventListener("click", () => { pause(); nextStage(true); });
    document.getElementById("mstReset").addEventListener("click", () => { pause(); stepIndex = 0; actionStage = "look"; render(); });
    document.getElementById("mstPlay").addEventListener("click", () => {
      if (autoPlaying) {
        pause();
        render();
        return;
      }
      autoPlaying = true;
      render();
      scheduleAutoAdvance();
    });
    ACTION_STAGES.forEach(stage => {
      const button = document.getElementById(`mstAction${stage[0].toUpperCase()}${stage.slice(1)}`);
      button.addEventListener("click", () => {
        pause();
        actionStage = stage;
        render({ animate: stage === "result" });
      });
      button.addEventListener("mouseenter", () => emphasizeStage(stage));
      button.addEventListener("mouseleave", () => emphasizeStage(actionStage));
      button.addEventListener("focus", () => emphasizeStage(stage));
      button.addEventListener("blur", () => emphasizeStage(actionStage));
    });
  }

  function mount() {
    if (!document.getElementById("mstDiagram")) return;
    if (!mounted) {
      mounted = true;
      bind();
      populatePresets();
      applyPreset();
      updateStartControl();
      rebuild();
    } else render();
  }

  return {
    mount,
    pause,
    rebuild,
    MODE_META,
    ACTION_STAGES,
    get steps() { return steps; },
    get stepIndex() { return stepIndex; },
    get actionStage() { return actionStage; }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/mst-lab.js");
