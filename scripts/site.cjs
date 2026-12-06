"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const vm = require("node:vm");
const { loadPanel, loadPlan } = require("./load-plan.cjs");

const versioned = (file, source) => `${file}?v=${createHash("sha256").update(source).digest("hex").slice(0, 16)}`;
const stylesheet = /<link rel="stylesheet" href="(assets\/styles\/[^"?]+)\?v=[\da-f]+">/g;
const algorithmTag = /<script data-lazy-src="(assets\/algorithms\/[^"?]+)\?v=[\da-f]+" data-resource-group="algorithms"><\/script>/g;
const assetReference = /\b(assets\/[\w./-]+\.(?:js|css))\?v=[\da-f]+/g;
const missingVersion = "0000000000000000";
const citeAsset = file => `${file}?v=${missingVersion}`;

function bundleStyles(html, files) {
  const groups = { core: [], hardware: [], processes: [], algorithms: [] };
  for (const [, file] of html.matchAll(stylesheet)) {
    const name = file.split("/").at(-1);
    const group = ["style.css", "layout.css", "load-progress.css"].includes(name) ? "core"
      : ["hardware-map.css", "cache-mechanism.css", "co-mechanism-visuals.css"].includes(name) ? "hardware"
      : name === "mechanism-processes.css" ? "processes" : "algorithms";
    groups[group].push(files.get(file));
    files.delete(file);
  }
  // These shared layout overrides originally followed the feature stylesheets.
  const layout = groups.core[1];
  groups.hardware.push(layout.match(/@media\(min-width:1181px\)\{\.hardware-detail[^\n]+/)?.[0] || "");
  groups.algorithms.push(layout.match(/#algorithmsView \.algorithm-lab-panel aside[^\n]+,\n[^\n]+/)?.[0] || "");
  const tags = Object.entries(groups).map(([group, sources]) => {
    assert(sources.length, `缺少样式分组：${group}`);
    const file = `assets/styles/${group}.css`;
    files.set(file, sources.join("\n"));
    return group === "core" ? `<link rel="stylesheet" href="${citeAsset(file)}">`
      : `<meta data-resource-style="${group}" data-style-href="${citeAsset(file)}">`;
  });
  let inserted = false;
  return html.replace(stylesheet, () => {
    if (inserted) return "";
    inserted = true;
    return tags.join("\n  ");
  });
}

function bundleAlgorithms(html, files) {
  const bundles = [];
  let parts = [], bytes = 0;
  function finishBundle() {
    if (!parts.length) return;
    const file = `assets/algorithms/labs-${bundles.length + 1}.js`;
    const code = parts.join("\n;\n") + `\n;window.StudyDeskLoading?.confirmScript(${JSON.stringify(file)});\n`;
    files.set(file, code);
    bundles.push(`<script data-lazy-src="${citeAsset(file)}" data-resource-group="algorithms"></script>`);
    parts = [];
    bytes = 0;
  }
  for (const [, file] of html.matchAll(algorithmTag)) {
    const source = files.get(file);
    const body = source.replace(/\n;window\.StudyDeskLoading\?\.confirmScript\("[^"]+"\);\n$/, "");
    const size = Buffer.byteLength(body);
    if (bytes + size > 140 * 1024) finishBundle();
    parts.push(body);
    bytes += size;
    files.delete(file);
  }
  finishBundle();
  assert(bundles.length, "缺少算法脚本");
  let inserted = false;
  return html.replace(algorithmTag, () => {
    if (inserted) return "";
    inserted = true;
    return bundles.join("\n  ");
  });
}

function refreshVersions(files) {
  const finalized = new Map();
  const visiting = new Set();
  function resolve(file) {
    if (finalized.has(file)) return finalized.get(file);
    assert(files.has(file), `引用了不存在的资源：${file}`);
    assert(!visiting.has(file), `资源循环引用：${file}`);
    visiting.add(file);
    const source = files.get(file).replace(assetReference, (_, asset) => versioned(asset, resolve(asset)));
    visiting.delete(file);
    finalized.set(file, source);
    return source;
  }
  for (const file of files.keys()) resolve(file);
  return finalized;
}

function prepareSite(sourceFiles) {
  let files = new Map(sourceFiles);
  let html = bundleStyles(files.get("index.html"), files);
  html = bundleAlgorithms(html, files);
  files.set("index.html", html);
  files = refreshVersions(files);
  html = files.get("index.html");
  const plan = loadPlan(html, files, versioned);
  assert(html.includes("/* build:load-plan */ null") && html.includes("<!-- load overview -->"));
  files.set("index.html", html.replace("/* build:load-plan */ null", JSON.stringify(plan).replace(/</g, "\\u003c"))
    .replace("<!-- load overview -->", loadPanel(plan)).replace(/^[ \t]*\n(?:[ \t]*\n)+/gm, "\n"));
  for (const [file, source] of files) if (file.endsWith(".js")) new vm.Script(source, { filename: file });
  return files;
}

module.exports = { prepareSite, versioned };
