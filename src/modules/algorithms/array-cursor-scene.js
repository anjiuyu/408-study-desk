(function attachArrayCursorScene(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ArrayCursorScene = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createArrayCursorScene() {
  "use strict";

  const family = "array-cursor-range";

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") element.setAttribute(key, String(value));
    });
    return element;
  }

  function appendText(parent, x, y, value, className, anchor = "middle") {
    const node = svgElement("text", { x, y, class: className, "text-anchor": anchor });
    node.textContent = String(value);
    parent.append(node);
    return node;
  }

  function createPositionRegistry() {
    const positions = new Map();
    return {
      set(id, x, y) { positions.set(id, { x, y }); },
      get(id) { return positions.get(id); },
      has(id) { return positions.has(id); },
      entries() { return [...positions.entries()]; }
    };
  }

  function rowGeometry(count, options = {}) {
    const cellWidth = options.cellWidth || 58;
    const gap = options.gap ?? 6;
    const width = Math.max(0, count * cellWidth + Math.max(0, count - 1) * gap);
    const x = options.x ?? Math.max(options.xMin || 40, ((options.canvasWidth || width + 80) - width) / 2);
    return { x, y: options.y || 0, width, cellWidth, gap, cellHeight: options.cellHeight || 54 };
  }

  function drawCellRow(svg, options) {
    const items = options.items || [];
    const geometry = rowGeometry(items.length, options);
    const { x, y, cellWidth, cellHeight, gap } = geometry;
    if (options.title) appendText(svg, x, y - 18, options.title, "array-scene-zone-title", "start");
    items.forEach((item, index) => {
      const px = x + index * (cellWidth + gap);
      const objectId = options.objectId(item, index);
      const positionId = options.positionId ? options.positionId(item, index) : `${options.positionPrefix}:${index}`;
      const active = options.refs?.has(objectId) || options.refs?.has(positionId);
      const group = svgElement("g", {
        class: `array-scene-cell${active ? ` is-active is-${options.stage}` : ""}${options.classFor ? ` ${options.classFor(item, index) || ""}` : ""}`,
        "data-array-object": objectId,
        "data-array-position": positionId
      });
      group.append(svgElement("rect", { x: px, y, width: cellWidth, height: cellHeight, rx: options.radius || 8 }));
      appendText(group, px + cellWidth / 2, y + cellHeight / 2 + 7, options.label(item, index), "array-scene-cell-label");
      if (options.indexLabel) appendText(group, px + cellWidth / 2, y + cellHeight + 19, options.indexLabel(item, index), "array-scene-index");
      if (options.subLabel) appendText(group, px + cellWidth / 2, y + cellHeight + 37, options.subLabel(item, index), "array-scene-sub");
      svg.append(group);
      options.registry?.set(positionId, px + cellWidth / 2, y + cellHeight / 2);
    });
    if (options.rowId) options.registry?.set(options.rowId, x + geometry.width / 2, y + cellHeight / 2);
    return geometry;
  }

  function drawPointer(svg, options) {
    const target = options.registry.get(options.targetId);
    if (!target) return null;
    const below = options.side !== "above";
    const tipY = target.y + (below ? options.cellHeight / 2 + 5 : -options.cellHeight / 2 - 5);
    const lane = Math.max(0, Number(options.lane) || 0);
    const distance = 25 + lane * 24;
    const baseY = tipY + (below ? distance : -distance);
    const group = svgElement("g", {
      class: `array-scene-pointer${options.active ? ` is-active is-${options.stage}` : ""}`,
      "data-array-object": options.objectId,
      "data-array-position": options.targetId
    });
    group.append(svgElement("path", { d: below ? `M${target.x - 8} ${baseY} L${target.x} ${tipY} L${target.x + 8} ${baseY}` : `M${target.x - 8} ${baseY} L${target.x} ${tipY} L${target.x + 8} ${baseY}` }));
    appendText(group, target.x, baseY + (below ? 19 : -9), options.label, "array-scene-pointer-label");
    svg.append(group);
    options.registry.set(options.objectId, target.x, baseY);
    return group;
  }

  function drawBadge(svg, options) {
    const group = svgElement("g", {
      class: `array-scene-badge${options.active ? ` is-active is-${options.stage}` : ""}`,
      "data-array-object": options.objectId,
      "data-array-position": options.positionId
    });
    group.append(svgElement("rect", { x: options.x, y: options.y, width: options.width, height: options.height, rx: 10 }));
    appendText(group, options.x + options.width / 2, options.y + options.height / 2 + 6, options.label, "array-scene-badge-label");
    svg.append(group);
    options.registry?.set(options.positionId, options.x + options.width / 2, options.y + options.height / 2);
    return group;
  }

  function animateMotions(svg, motions, registry, runId, currentRun) {
    if (!motions?.length || runId !== currentRun()) return Promise.resolve();
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return Promise.resolve();
    motions.forEach(motion => {
      const targets = [...svg.querySelectorAll(`[data-array-object="${motion.objectId}"]`)];
      const target = targets.find(node => !motion.to || node.getAttribute("data-array-position") === motion.to) || targets[0];
      const from = registry.get(motion.from);
      const to = registry.get(motion.to);
      if (!target || !from || !to) return;
      const animation = svgElement("animateTransform", {
        attributeName: "transform", type: "translate", additive: "sum",
        from: `${from.x - to.x} ${from.y - to.y}`, to: "0 0", dur: "500ms", fill: "freeze", begin: "indefinite"
      });
      target.append(animation);
      try { animation.beginElement(); } catch {}
    });
    return new Promise(resolve => setTimeout(resolve, 540));
  }

  return { family, svgElement, appendText, createPositionRegistry, rowGeometry, drawCellRow, drawPointer, drawBadge, animateMotions };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/array-cursor-scene.js");
