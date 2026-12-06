"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function check(root) {
  const read = file => fs.readFileSync(path.join(root, file.split("?")[0]), "utf8");
  const html = read("index.html");
  const plan = JSON.parse(html.match(/window\.studyDeskLoadPlan = (\{[^\n]+\});/)[1]);
  assert.deepEqual(plan.phases, [
    ["glossary"], ["library", "map"], ["pitfalls", "hardware", "processes", "algorithms"]
  ]);
  assert.equal(plan.statusGroups.length, 4);
  assert.equal((html.match(/<link rel="stylesheet"/g) || []).length, 1);
  assert(plan.sections.algorithms.blocks.length < 15);
  const counters = new Map();
  const requested = [];
  const elements = new Map();
  const status = id => {
    if (!elements.has(id)) {
      const element = { dataset: {}, setAttribute() {}, querySelector: key => status(id + key) };
      elements.set(id, element);
    }
    return elements.get(id);
  };
  const context = vm.createContext({
    setTimeout, clearTimeout, console,
    window: { studyDeskLoadPlan: plan },
    document: {
      getElementById: status,
      createElement: () => ({}),
      body: {
        append(script) {
          requested.push(script.src);
          counters.set(script.src, (counters.get(script.src) || 0) + 1);
          setImmediate(() => {
            run(script.src);
            script.onload();
          });
        }
      }
    }
  });
  const run = file => vm.runInContext(read(file), context, { filename: file });
  const value = script => vm.runInContext(script, context);
  run("assets/content/first-page.js");
  run("assets/core/resources.js");
  run("assets/core/load-progress.js");
  const cards = value("SEED_ENTRIES.length"), terms = value("GLOSSARY_TERMS.length");
  assert(cards > 0 && cards < value("Object.keys(STUDY_DESK_CONTENT.cardTypes).length"));
  assert(terms > 0 && terms < value("STUDY_DESK_CONTENT.termCount"));
  assert.equal(value("StudyDeskRelease.cardDetail(SEED_ENTRIES[0])"), null);
  assert.equal(value("StudyDeskRelease.termDetail(GLOSSARY_TERMS[0])"), null);
  assert(value("SEED_ENTRIES[0].answer && GLOSSARY_TERMS[0].detail"));
  const initialCard = value("SEED_ENTRIES[0]"), initialTerm = value("GLOSSARY_TERMS[0]");
  const completion = [];
  context.onReady = id => completion.push(id);
  // Simulate registration of the independent visualization modules without a browser.
  context.completeVisualization = id => {
    for (const asset of plan.sections[id].blocks) {
      context.window.StudyDeskLoading.confirmScript(asset.split("?")[0]);
      context.window.StudyDeskLoading.scriptReady(asset);
    }
  };
  await value(`window.StudyDeskLoading.start({
    glossary: async () => {
      await StudyDeskRelease.loadCatalogue("terms");
      await StudyDeskRelease.loadAllTerms();
    },
    library: async () => {
      await StudyDeskRelease.loadCatalogue("cards");
      const card = SEED_ENTRIES.at(-1);
      await Promise.all([StudyDeskRelease.loadAllCards(), StudyDeskRelease.cardDetail(card)]);
    },
    map: async () => {
      await StudyDeskRelease.loadCatalogue("cards");
      completeVisualization("map");
    },
    pitfalls: () => completeVisualization("pitfalls"),
    hardware: () => completeVisualization("hardware"),
    processes: () => completeVisualization("processes"),
    algorithms: () => completeVisualization("algorithms")
  }, onReady)`);
  assert(requested[0].includes("terms-index.js"));
  assert(completion.indexOf("glossary") < completion.indexOf("library"));
  assert(completion.indexOf("map") < completion.indexOf("hardware"));
  assert.equal([...counters.values()].some(count => count !== 1), false);
  assert.equal(value("SEED_ENTRIES[0]"), initialCard);
  assert.equal(value("GLOSSARY_TERMS[0]"), initialTerm);
  assert.equal(value("SEED_ENTRIES.length"), value("Object.keys(STUDY_DESK_CONTENT.cardTypes).length"));
  assert.equal(value("GLOSSARY_TERMS.length"), value("STUDY_DESK_CONTENT.termCount"));
  assert.equal(status("loadBar").value, plan.total);
  for (const group of plan.statusGroups) assert.equal(status(`loadGroup-${group.id}`).dataset.complete, "true");
  console.log(`Loading checks passed: ${cards} preview cards, ${terms} preview terms, ${plan.total} blocks`);
}

check(path.resolve(process.argv[2] || path.join(__dirname, "..", "dist"))).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
