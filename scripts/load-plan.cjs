"use strict";

const assert = require("node:assert/strict");

const labels = {
  core: "页面组件",
  glossary: "名词解释",
  library: "知识与错题",
  map: "知识与易错点导图",
  pitfalls: "易错点",
  hardware: "硬件结构",
  processes: "机制过程",
  algorithms: "算法演示"
};
const phases = [
  ["glossary"], ["library", "map"],
  ["pitfalls", "hardware", "processes", "algorithms"]
];
const statusGroups = [
  { id: "terms", label: "名词解释", sections: ["core", "glossary"] },
  { id: "knowledge", label: "知识与易错点", sections: ["library", "map", "pitfalls"] },
  { id: "structure", label: "硬件结构与机制", sections: ["hardware", "processes"] },
  { id: "algorithms", label: "算法演示", sections: ["algorithms"] }
];

function loadPlan(html, files, versioned) {
  const scripts = {};
  for (const [, url, group] of html.matchAll(/data-lazy-src="([^"]+)" data-resource-group="([^"]+)"/g)) {
    (scripts[group] ||= []).push(url);
  }
  const url = file => versioned(file, files.get(file));
  const matching = pattern => [...files.keys()].filter(file => pattern.test(file)).map(url);
  const styles = Object.fromEntries([...html.matchAll(/data-resource-style="([^"]+)" data-style-href="([^"]+)"/g)]
    .map(([, group, asset]) => [group, asset]));
  const resources = {
    core: ["core"],
    glossary: matching(/^assets\/content\/terms-(?:index|\d+)\.js$/),
    library: matching(/^assets\/content\/cards-(?:index|\d+)\.js$/),
    map: [...scripts.outlines, ...scripts.pitfalls],
    pitfalls: scripts.pitfalls,
    hardware: [styles.hardware, ...scripts.hardware, ...matching(/^assets\/hardware\/scenes\//),
      url("assets/hardware/cache-mechanism.js"), url("assets/hardware/co-mechanism-visuals.js")],
    processes: [styles.processes, ...scripts.processes],
    algorithms: [styles.algorithms, ...scripts.algorithms]
  };
  const all = new Set(Object.values(resources).flat());
  for (const asset of all) if (asset !== "core") {
    const file = asset.split("?")[0];
    assert(files.has(file), `加载计划的文件缺失：${file}`);
    assert.equal(asset, url(file), `加载计划的文件版本不一致：${file}`);
  }
  const sections = Object.fromEntries(["core", ...phases.flat()].map(id => [
    id, { label: labels[id], blocks: resources[id] }
  ]));
  assert.deepEqual(statusGroups.flatMap(group => group.sections).sort(), Object.keys(sections).sort());
  return { total: all.size, sections, phases, statusGroups };
}

function loadPanel({ total, statusGroups }) {
  const groupMarkup = statusGroups.map(({ id, label }) =>
    `<li id="loadGroup-${id}" data-complete="false"><span class="load-mark" aria-hidden="true">✕</span><span>${label}</span><span class="sr-only" data-completion>未完成</span></li>`).join("\n      ");
  return `<section id="loadOverview" class="load-overview" aria-labelledby="loadTitle">
    <h2 id="loadTitle" class="load-title">加载进度</h2>
    <progress id="loadBar" max="${total}" value="0" aria-labelledby="loadTitle" aria-describedby="loadCount"></progress>
    <span id="loadCount" class="sr-only">已加载 0 / ${total} 块</span>
    <ul class="load-groups" aria-label="板块加载状态">
      ${groupMarkup}
    </ul>
    <div class="load-overview-note">
      <span id="startupMessage" role="status">正在初始化页面…</span>
      <button id="startupResume" type="button" hidden>重试未完成部分</button>
      <a id="startupRetry" href="" hidden>重新打开</a>
    </div>
    <noscript><p>请启用 JavaScript 后重新打开学习台。</p></noscript>
  </section>`;
}

module.exports = { loadPanel, loadPlan };
