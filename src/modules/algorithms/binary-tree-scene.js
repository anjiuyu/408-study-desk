(function attachBinaryTreeScene(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.BinaryTreeScene = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createBinaryTreeScene() {
  "use strict";

  function mapNodes(state) {
    return new Map((state && state.nodes || []).map(function (node) { return [node.id, node]; }));
  }

  function parentCenteredLayout(state, config, map) {
    const available = Math.max(1, config.xMax - config.xMin);
    const minNodeGap = config.minNodeGap || 92;
    const siblingRootGap = config.siblingRootGap || minNodeGap;
    const singleChildOffset = config.singleChildOffset || Math.min(config.maxSlotGap, config.yGap * 0.55);
    const minBranchSlope = config.minBranchSlope || 0.5;
    const minBranchSeparation = Math.max(siblingRootGap, config.yGap * minBranchSlope * 2);
    const crownWidthRatio = Math.min(0.5, Math.max(0.36, config.crownWidthRatio || 0.48));

    function separationAtDepth(depth) {
      return Math.max(minBranchSeparation, available * crownWidthRatio / Math.pow(2, depth));
    }

    function shiftLayout(layout, delta) {
      layout.positions.forEach(function (point) { point.x += delta; });
      layout.levels.forEach(function (range) {
        range.min += delta;
        range.max += delta;
      });
    }

    function mergeLevel(target, depth, range) {
      const current = target.get(depth);
      if (!current) {
        target.set(depth, { min: range.min, max: range.max });
        return;
      }
      current.min = Math.min(current.min, range.min);
      current.max = Math.max(current.max, range.max);
    }

    function build(id, depth, visiting) {
      const node = id && map.get(id);
      if (!node || visiting.has(id)) return null;
      const nextVisiting = new Set(visiting);
      nextVisiting.add(id);
      const left = build(node.leftId, depth + 1, nextVisiting);
      const right = build(node.rightId, depth + 1, nextVisiting);

      if (left && right) {
        let rootSeparation = separationAtDepth(depth);
        const overlapDepth = Math.min(left.levels.size, right.levels.size);
        for (let level = 0; level < overlapDepth; level += 1) {
          const leftRange = left.levels.get(level);
          const rightRange = right.levels.get(level);
          if (!leftRange || !rightRange) continue;
          rootSeparation = Math.max(rootSeparation, leftRange.max - rightRange.min + minNodeGap);
        }
        shiftLayout(left, -rootSeparation / 2);
        shiftLayout(right, rootSeparation / 2);
      } else if (left) {
        shiftLayout(left, -Math.max(singleChildOffset, separationAtDepth(depth) / 2));
      } else if (right) {
        shiftLayout(right, Math.max(singleChildOffset, separationAtDepth(depth) / 2));
      }

      const positions = new Map([[id, { x: 0, depth: depth }]]);
      const levels = new Map([[0, { min: 0, max: 0 }]]);
      [left, right].forEach(function (child) {
        if (!child) return;
        child.positions.forEach(function (point, childId) { positions.set(childId, point); });
        child.levels.forEach(function (range, childDepth) { mergeLevel(levels, childDepth + 1, range); });
      });
      return { positions: positions, levels: levels };
    }

    const relative = build(state && state.rootId, 0, new Set());
    const positions = new Map();
    if (!relative) return { positions: positions, maxDepth: 0 };

    const points = Array.from(relative.positions.values());
    const relativeMin = Math.min.apply(null, points.map(function (point) { return point.x; }));
    const relativeMax = Math.max.apply(null, points.map(function (point) { return point.x; }));
    const rootX = (config.xMin + config.xMax) / 2;
    const leftExtent = Math.max(0, -relativeMin);
    const rightExtent = Math.max(0, relativeMax);
    const leftCapacity = rootX - config.xMin;
    const rightCapacity = config.xMax - rootX;
    const scale = Math.min(
      1,
      leftExtent ? leftCapacity / leftExtent : 1,
      rightExtent ? rightCapacity / rightExtent : 1
    );

    let maxDepth = 0;
    relative.positions.forEach(function (point, id) {
      maxDepth = Math.max(maxDepth, point.depth);
      positions.set(id, {
        x: point.x * scale + rootX,
        y: config.yStart + point.depth * config.yGap
      });
    });
    return { positions: positions, maxDepth: maxDepth };
  }

  function layoutState(state, options) {
    const config = Object.assign({ width: 1000, xMin: 84, xMax: 916, yStart: 74, yGap: 112, minHeight: 300, bottomPadding: 92, maxSlotGap: 170 }, options || {});
    const map = mapNodes(state);
    if (config.layoutMode === "parent-centered") {
      const centered = parentCenteredLayout(state, config, map);
      return {
        map: map,
        positions: centered.positions,
        width: config.width,
        height: Math.max(config.minHeight, config.yStart + centered.maxDepth * config.yGap + config.bottomPadding),
        maxDepth: centered.maxDepth
      };
    }
    const order = [];
    const depths = new Map();
    const visit = function (id, depth) {
      if (!id) return;
      const node = map.get(id);
      if (!node) return;
      visit(node.leftId, depth + 1);
      order.push(id);
      depths.set(id, depth);
      visit(node.rightId, depth + 1);
    };
    visit(state && state.rootId, 0);
    const positions = new Map();
    const fullSpan = config.xMax - config.xMin;
    const usedSpan = order.length > 1 ? Math.min(fullSpan, (order.length - 1) * config.maxSlotGap) : 0;
    const startX = config.width / 2 - usedSpan / 2;
    const span = order.length > 1 ? usedSpan / (order.length - 1) : 0;
    order.forEach(function (id, index) {
      positions.set(id, {
        x: order.length === 1 ? config.width / 2 : startX + index * span,
        y: config.yStart + (depths.get(id) || 0) * config.yGap
      });
    });
    const maxDepth = depths.size ? Math.max.apply(null, Array.from(depths.values())) : 0;
    return {
      map: map,
      positions: positions,
      width: config.width,
      height: Math.max(config.minHeight, config.yStart + maxDepth * config.yGap + config.bottomPadding),
      maxDepth: maxDepth
    };
  }

  function svgElement(name, attributes) {
    if (typeof document === "undefined") return null;
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes || {}).forEach(function (entry) {
      if (entry[1] !== null && entry[1] !== undefined) element.setAttribute(entry[0], String(entry[1]));
    });
    return element;
  }

  function circleEdgeEndpoints(source, target, sourceRadius, targetRadius) {
    const deltaX = target.x - source.x;
    const deltaY = target.y - source.y;
    const distance = Math.hypot(deltaX, deltaY);
    if (!distance) return { x1: source.x, y1: source.y, x2: target.x, y2: target.y };
    const unitX = deltaX / distance;
    const unitY = deltaY / distance;
    return {
      x1: source.x + unitX * (sourceRadius || 0),
      y1: source.y + unitY * (sourceRadius || 0),
      x2: target.x - unitX * (targetRadius || 0),
      y2: target.y - unitY * (targetRadius || 0)
    };
  }

  function appendMove(group, from, to, duration) {
    if (!group || !from || !to || (from.x === to.x && from.y === to.y)) return null;
    const animation = svgElement("animateTransform", {
      attributeName: "transform",
      type: "translate",
      from: from.x + " " + from.y,
      to: to.x + " " + to.y,
      dur: (duration || 520) + "ms",
      fill: "freeze"
    });
    group.appendChild(animation);
    return animation;
  }

  return {
    family: "binary-tree",
    layoutState: layoutState,
    circleEdgeEndpoints: circleEdgeEndpoints,
    svgElement: svgElement,
    appendMove: appendMove
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/binary-tree-scene.js");
