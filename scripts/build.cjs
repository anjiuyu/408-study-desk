"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { prepareSite } = require("./site.cjs");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "site-files.json"), "utf8"));
const under = (dir, file) => {
  const target = path.resolve(dir, file);
  const relative = path.relative(dir, target);
  assert(relative && !relative.startsWith("..") && !path.isAbsolute(relative), `无法使用路径：${file}`);
  return target;
};
const sources = new Map(Object.entries(manifest).map(([file, source]) =>
  [file, fs.readFileSync(under(root, source), "utf8").replace(/\r\n/g, "\n")]));
const files = prepareSite(sources);
const output = path.join(root, "dist");
const staging = fs.mkdtempSync(path.join(root, ".dist-"));
try {
  for (const [file, content] of files) {
    const target = under(staging, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, "utf8");
  }
  const previous = path.join(staging, "..", `${path.basename(staging)}-previous`);
  const exists = fs.existsSync(output);
  if (exists) fs.renameSync(output, previous);
  try {
    fs.renameSync(staging, output);
  } catch (error) {
    if (exists) fs.renameSync(previous, output);
    throw error;
  }
  if (exists) fs.rmSync(under(root, path.basename(previous)), { recursive: true, force: true });
} finally {
  fs.rmSync(under(root, path.basename(staging)), { recursive: true, force: true });
}
console.log(`Built ${files.size} files in dist/`);
