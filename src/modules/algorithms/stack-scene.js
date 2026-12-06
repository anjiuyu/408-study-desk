(function attachStackScene(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.StackScene = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createStackScene() {
  "use strict";

  const family = "stack-queue-call-frame";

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

  function drawTokenRow(svg, options) {
    const items = options.items || [];
    const width = options.cellWidth || 58;
    const height = options.cellHeight || 48;
    const gap = options.gap || 8;
    appendText(svg, options.x, options.y - 15, options.title, "stack-scene-zone-title", "start");
    items.forEach((item, index) => {
      const x = options.x + index * (width + gap);
      const positionId = `${options.positionPrefix}:${index}`;
      const objectId = options.objectId(item, index);
      const active = options.refs?.has(objectId) || options.refs?.has(positionId);
      const group = svgElement("g", {
        class: `stack-scene-token${active ? ` is-active is-${options.stage}` : ""}${options.classFor ? ` ${options.classFor(item, index) || ""}` : ""}`,
        "data-stack-object": objectId,
        "data-stack-position": positionId
      });
      group.append(svgElement("rect", { x, y: options.y, width, height, rx: 9 }));
      appendText(group, x + width / 2, options.y + 29, options.label(item, index), "stack-scene-token-label");
      if (options.subLabel) appendText(group, x + width / 2, options.y + height + 17, options.subLabel(item, index), "stack-scene-token-sub");
      svg.append(group);
      options.registry.set(positionId, x + width / 2, options.y + height / 2);
    });
  }

  function drawVerticalStack(svg, options) {
    const items = options.items || [];
    const slotHeight = options.slotHeight || 48;
    const maxSlots = options.maxSlots || Math.max(4, items.length);
    const bodyHeight = slotHeight * maxSlots;
    const baseY = options.y + bodyHeight;
    appendText(svg, options.x, options.y - 16, options.title, "stack-scene-zone-title", "start");
    const shell = svgElement("g", { class: "stack-scene-stack-shell", "data-stack-object": options.stackId });
    shell.append(svgElement("path", { d: `M${options.x} ${options.y} V${baseY} H${options.x + options.width} V${options.y}` }));
    for (let level = 0; level < maxSlots; level += 1) {
      const y = baseY - (level + 1) * slotHeight;
      const slotId = `${options.positionPrefix}:${level}`;
      const slot = svgElement("g", { class: "stack-scene-slot", "data-stack-object": slotId });
      slot.append(svgElement("rect", { x: options.x + 4, y: y + 3, width: options.width - 8, height: slotHeight - 6, rx: 7 }));
      svg.append(slot);
      options.registry.set(slotId, options.x + options.width / 2, y + slotHeight / 2);
    }
    svg.append(shell);
    items.forEach((item, index) => {
      const y = baseY - (index + 1) * slotHeight;
      const positionId = `${options.positionPrefix}:${index}`;
      const objectId = options.objectId(item, index);
      const active = options.refs?.has(objectId) || options.refs?.has(positionId);
      const group = svgElement("g", {
        class: `stack-scene-item${active ? ` is-active is-${options.stage}` : ""}${options.classFor ? ` ${options.classFor(item, index) || ""}` : ""}`,
        "data-stack-object": objectId,
        "data-stack-position": positionId
      });
      group.append(svgElement("rect", { x: options.x + 5, y: y + 4, width: options.width - 10, height: slotHeight - 8, rx: 7 }));
      appendText(group, options.x + options.width / 2, y + slotHeight / 2 + (options.subLabel ? -1 : 6), options.label(item, index), "stack-scene-item-label");
      if (options.subLabel) appendText(group, options.x + options.width / 2, y + slotHeight / 2 + 15, options.subLabel(item, index), "stack-scene-item-sub");
      svg.append(group);
    });
    const topY = items.length ? baseY - items.length * slotHeight + slotHeight / 2 : baseY - slotHeight / 2;
    const top = svgElement("g", { class: `stack-scene-top${options.refs?.has(`${options.stackId}:top`) ? ` is-active is-${options.stage}` : ""}`, "data-stack-object": `${options.stackId}:top` });
    top.append(svgElement("line", { x1: options.x + options.width + 8, y1: topY, x2: options.x + options.width + 42, y2: topY }));
    appendText(top, options.x + options.width + 48, topY + 5, "栈顶", "stack-scene-top-label", "start");
    svg.append(top);
  }

  function drawMotionTarget(svg, options) {
    const group = svgElement("g", {
      class: `stack-scene-motion-target${options.active ? ` is-active is-${options.stage}` : ""}`,
      "data-stack-object": options.objectId,
      "data-stack-position": options.positionId
    });
    group.append(svgElement("rect", { x: options.x, y: options.y, width: options.width, height: options.height, rx: 10 }));
    appendText(group, options.x + options.width / 2, options.y + options.height / 2 + 6, options.label, "stack-scene-item-label");
    svg.append(group);
    options.registry.set(options.positionId, options.x + options.width / 2, options.y + options.height / 2);
    return group;
  }

  function animateMotions(svg, motions, registry, runId, currentRun) {
    if (!motions?.length || runId !== currentRun()) return Promise.resolve();
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return Promise.resolve();
    motions.forEach(motion => {
      const target = [...svg.querySelectorAll(`[data-stack-object="${motion.objectId}"]`)]
        .find(node => node.getAttribute("data-stack-position") === motion.to);
      const from = registry.get(motion.from);
      const to = registry.get(motion.to);
      if (!target || !from || !to) return;
      const animation = svgElement("animateTransform", {
        attributeName: "transform",
        type: "translate",
        additive: "sum",
        from: `${from.x - to.x} ${from.y - to.y}`,
        to: "0 0",
        dur: "480ms",
        fill: "freeze",
        begin: "indefinite"
      });
      target.append(animation);
      try { animation.beginElement(); } catch {}
    });
    return new Promise(resolve => setTimeout(resolve, 520));
  }

  return { family, svgElement, appendText, createPositionRegistry, drawTokenRow, drawVerticalStack, drawMotionTarget, animateMotions };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/stack-scene.js");
