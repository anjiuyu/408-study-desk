(function attachDisjointSetScene(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DisjointSetScene = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createDisjointSetScene() {
  "use strict";

  const family = "forest-parent-array";
  const SVG_NS = "http://www.w3.org/2000/svg";

  function svgElement(name, attributes = {}) {
    const node = document.createElementNS(SVG_NS, name);
    Object.entries(attributes).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") node.setAttribute(key, String(value));
    });
    return node;
  }

  function appendText(parent, x, y, value, className, anchor = "middle") {
    const node = svgElement("text", { x, y, class: className, "text-anchor": anchor });
    node.textContent = String(value);
    parent.append(node);
    return node;
  }

  function structure(parent) {
    const roots = [];
    const children = new Map(parent.map((_, index) => [index, []]));
    parent.forEach((value, index) => {
      if (value < 0) roots.push(index);
      else children.get(value).push(index);
    });
    children.forEach(list => list.sort((a, b) => a - b));
    roots.sort((a, b) => a - b);
    return { roots, children };
  }

  function layoutForest(parent, options = {}) {
    const { roots, children } = structure(parent);
    const unit = options.unit || 96;
    const rootGap = options.rootGap || 86;
    const xPadding = options.xPadding || 72;
    const yStart = options.yStart || 330;
    const yGap = options.yGap || 118;
    const subtreeLeaves = new Map();
    const depth = new Map();

    function countLeaves(id, level) {
      depth.set(id, level);
      const list = children.get(id) || [];
      const value = list.length ? list.reduce((sum, child) => sum + countLeaves(child, level + 1), 0) : 1;
      subtreeLeaves.set(id, value);
      return value;
    }
    roots.forEach(root => countLeaves(root, 0));
    const widths = roots.map(root => Math.max(unit, subtreeLeaves.get(root) * unit));
    const contentWidth = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, roots.length - 1) * rootGap;
    const worldWidth = Math.max(options.minWidth || 1160, contentWidth + xPadding * 2);
    const shift = (worldWidth - contentWidth) / 2;
    const positions = new Map();
    let rootLeft = shift;

    function place(id, left, width) {
      const list = children.get(id) || [];
      if (!list.length) {
        positions.set(id, { x: left + width / 2, y: yStart + depth.get(id) * yGap });
        return;
      }
      let childLeft = left;
      const childPositions = [];
      list.forEach(child => {
        const childWidth = width * subtreeLeaves.get(child) / subtreeLeaves.get(id);
        place(child, childLeft, childWidth);
        childPositions.push(positions.get(child));
        childLeft += childWidth;
      });
      const first = childPositions[0];
      const last = childPositions.at(-1);
      positions.set(id, { x: (first.x + last.x) / 2, y: yStart + depth.get(id) * yGap });
    }

    roots.forEach((root, index) => {
      place(root, rootLeft, widths[index]);
      rootLeft += widths[index] + rootGap;
    });
    const maxDepth = Math.max(0, ...depth.values());
    return { positions, roots, children, width: worldWidth, height: yStart + maxDepth * yGap + 118, maxDepth };
  }

  function clippedLine(from, to, radius = 36) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    return {
      x1: from.x + ux * radius,
      y1: from.y + uy * radius,
      x2: to.x - ux * (radius + 7),
      y2: to.y - uy * (radius + 7)
    };
  }

  function edgeMap(parent) {
    return new Map(parent.flatMap((value, child) => value >= 0 ? [[child, value]] : []));
  }

  function ensureDefs(svg) {
    const defs = svgElement("defs");
    const marker = svgElement("marker", { id: "dsu-parent-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    marker.append(svgElement("path", { d: "M0 0 L10 5 L0 10 Z", class: "dsu-arrow-head" }));
    defs.append(marker);
    svg.append(defs);
  }

  function drawEdge(layer, child, parent, layout, className, id) {
    const from = layout.positions.get(child);
    const to = layout.positions.get(parent);
    if (!from || !to) return null;
    const line = clippedLine(from, to);
    const path = svgElement("path", {
      d: `M${line.x1} ${line.y1} L${line.x2} ${line.y2}`,
      class: className,
      "marker-end": className.includes("is-retired") ? null : "url(#dsu-parent-arrow)",
      "data-dsu-edge": id,
      "data-array-object": id
    });
    layer.append(path);
    return path;
  }

  function drawForest(svg, options) {
    const state = options.state;
    const beforeState = options.beforeState || state;
    const active = options.activeRefs || new Set();
    const currentLayout = layoutForest(state.parent, options.layout);
    const beforeLayout = layoutForest(beforeState.parent, { ...options.layout, minWidth: currentLayout.width });
    ensureDefs(svg);
    appendText(svg, 72, (options.layout?.yStart || 330) - 54, "不相交集合森林（箭头从孩子指向双亲）", "dsu-zone-title", "start");

    const retiredLayer = svgElement("g", { class: "dsu-retired-edges" });
    const edgeLayer = svgElement("g", { class: "dsu-edges" });
    const beforeEdges = edgeMap(beforeState.parent);
    const afterEdges = edgeMap(state.parent);
    if (options.stage === "result") {
      beforeEdges.forEach((parent, child) => {
        if (afterEdges.get(child) !== parent) drawEdge(retiredLayer, child, parent, beforeLayout, "dsu-edge is-retired", options.edgeId(child, parent));
      });
    }
    afterEdges.forEach((parent, child) => {
      const id = options.edgeId(child, parent);
      drawEdge(edgeLayer, child, parent, currentLayout, `dsu-edge${active.has(id) ? ` is-active is-${options.stage}` : ""}`, id);
    });
    svg.append(retiredLayer, edgeLayer);

    const nodes = svgElement("g", { class: "dsu-nodes" });
    state.parent.forEach((parent, index) => {
      const point = currentLayout.positions.get(index);
      const objectId = options.elementId(index);
      const activeNode = active.has(objectId) || active.has(options.parentCellId(index));
      const root = parent < 0;
      const group = svgElement("g", {
        class: `dsu-node${root ? " is-root" : ""}${activeNode ? ` is-active is-${options.stage}` : ""}`,
        transform: `translate(${point.x} ${point.y})`,
        "data-array-object": objectId,
        "data-dsu-node": objectId,
        "data-array-position": options.forestPositionId(index)
      });
      group.append(svgElement("circle", { r: 36 }));
      if (root) group.append(svgElement("circle", { r: 29, class: "dsu-root-ring" }));
      appendText(group, 0, 8, index, "dsu-node-key");
      appendText(group, 0, 57, root ? `根 · 规模 ${Math.abs(parent)}` : `S[${index}]=${parent}`, "dsu-node-sub");
      const previousPoint = beforeLayout.positions.get(index);
      if (options.animate && options.stage === "result" && previousPoint && (previousPoint.x !== point.x || previousPoint.y !== point.y) && !options.reducedMotion()) {
        const animation = svgElement("animateTransform", {
          attributeName: "transform",
          type: "translate",
          additive: "sum",
          from: `${previousPoint.x - point.x} ${previousPoint.y - point.y}`,
          to: "0 0",
          dur: "560ms",
          fill: "freeze",
          begin: "indefinite"
        });
        group.append(animation);
        try { animation.beginElement(); } catch {}
      }
      nodes.append(group);
      options.registry?.set(options.forestPositionId(index), point.x, point.y);
    });
    svg.append(nodes);

    if (state.cursorNode !== null) {
      const point = currentLayout.positions.get(state.cursorNode);
      const cursor = svgElement("g", { class: `dsu-find-cursor is-${options.stage}`, transform: `translate(${point.x} ${point.y - 58})`, "data-array-object": "dsu:find-cursor" });
      cursor.append(svgElement("path", { d: "M-10 -16 L10 -16 L0 0 Z" }));
      appendText(cursor, 0, -24, "Find 游标", "dsu-cursor-label");
      const oldPoint = beforeState.cursorNode === null ? null : beforeLayout.positions.get(beforeState.cursorNode);
      if (options.animate && oldPoint && beforeState.cursorNode !== state.cursorNode && !options.reducedMotion()) {
        const animation = svgElement("animateTransform", {
          attributeName: "transform", type: "translate", additive: "sum",
          from: `${oldPoint.x - point.x} ${oldPoint.y - point.y}`, to: "0 0", dur: "520ms", fill: "freeze", begin: "indefinite"
        });
        cursor.append(animation);
        try { animation.beginElement(); } catch {}
      }
      svg.append(cursor);
    }
    return currentLayout;
  }

  function animationPromise(animate, reducedMotion) {
    if (!animate || reducedMotion()) return Promise.resolve();
    return new Promise(resolve => setTimeout(resolve, 600));
  }

  return { family, svgElement, appendText, layoutForest, clippedLine, drawForest, animationPromise };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/disjoint-set-scene.js");
