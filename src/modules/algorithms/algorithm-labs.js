(function attachAlgorithmLabs(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.AlgorithmLabs = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createAlgorithmLabs(root) {
  "use strict";

  const LABS = {
    "red-black": { tabId: "algorithmRedBlackTab", panelId: "redBlackAlgorithmPanel", moduleName: "RedBlackTreeLab" },
    "b-tree": { tabId: "algorithmBTreeTab", panelId: "bTreeAlgorithmPanel", moduleName: "BTreeLab" },
    heap: { tabId: "algorithmHeapTab", panelId: "heapAlgorithmPanel", moduleName: "HeapAdjustmentLab" },
    "external-sort": { tabId: "algorithmExternalSortTab", panelId: "externalSortAlgorithmPanel", moduleName: "ExternalSortLab" },
    "graph-traversal": { tabId: "algorithmGraphTraversalTab", panelId: "graphTraversalAlgorithmPanel", moduleName: "GraphTraversalLab" },
    mst: { tabId: "algorithmMstTab", panelId: "mstAlgorithmPanel", moduleName: "MstLab" },
    "shortest-path": { tabId: "algorithmShortestPathTab", panelId: "shortestPathAlgorithmPanel", moduleName: "ShortestPathLab" },
    "dag-analysis": { tabId: "algorithmDagTab", panelId: "dagAlgorithmPanel", moduleName: "DagAnalysisLab" },
    "search-tree": { tabId: "algorithmSearchTreeTab", panelId: "searchTreeAlgorithmPanel", moduleName: "SearchTreeLab" },
    "tree-traversal": { tabId: "algorithmTreeTraversalTab", panelId: "treeTraversalAlgorithmPanel", moduleName: "TreeTraversalLab" },
    "tree-rebuild": { tabId: "algorithmTreeRebuildTab", panelId: "treeRebuildAlgorithmPanel", moduleName: "TreeRebuildLab" },
    "threaded-tree": { tabId: "algorithmThreadedTreeTab", panelId: "threadedTreeAlgorithmPanel", moduleName: "ThreadedTreeLab" },
    huffman: { tabId: "algorithmHuffmanTab", panelId: "huffmanAlgorithmPanel", moduleName: "HuffmanLab" },
    "divide-sort": { tabId: "algorithmDivideSortTab", panelId: "divideSortAlgorithmPanel", moduleName: "DivideSortLab" },
    expression: { tabId: "algorithmExpressionTab", panelId: "expressionAlgorithmPanel", moduleName: "ExpressionLab" },
    recursion: { tabId: "algorithmRecursionTab", panelId: "recursionAlgorithmPanel", moduleName: "RecursionLab" },
    kmp: { tabId: "algorithmKmpTab", panelId: "kmpAlgorithmPanel", moduleName: "KmpLab" },
    hash: { tabId: "algorithmHashTab", panelId: "hashAlgorithmPanel", moduleName: "HashLab" },
    "disjoint-set": { tabId: "algorithmDisjointSetTab", panelId: "disjointSetAlgorithmPanel", moduleName: "DisjointSetLab" },
    "binary-search": { tabId: "algorithmBinarySearchTab", panelId: "binarySearchAlgorithmPanel", moduleName: "BasicArrayLabs" },
    "insertion-sort": { tabId: "algorithmInsertionSortTab", panelId: "insertionSortAlgorithmPanel", moduleName: "BasicArrayLabs" },
    "elementary-sort": { tabId: "algorithmElementarySortTab", panelId: "elementarySortAlgorithmPanel", moduleName: "BasicArrayLabs" }
  };
  let mounted = false;
  let active = "red-black";

  function moduleFor(name) {
    return root?.[LABS[name]?.moduleName];
  }

  function activate(name, { updateUrl = true } = {}) {
    if (!LABS[name]) name = "red-black";
    if (active !== name) moduleFor(active)?.pause?.();
    active = name;
    Object.entries(LABS).forEach(([key, config]) => {
      const selected = key === name;
      const tab = document.getElementById(config.tabId);
      const panel = document.getElementById(config.panelId);
      if (tab) {
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        tab.classList.toggle("is-active", selected);
      }
      if (panel) panel.hidden = !selected;
    });
    const currentLabel = document.getElementById("algorithmCurrentLabel");
    if (currentLabel) currentLabel.textContent = document.getElementById(LABS[name].tabId)?.textContent || name;
    moduleFor(name)?.mount?.();
    if (updateUrl && typeof location !== "undefined" && location.protocol !== "file:") {
      const url = new URL(location.href);
      url.searchParams.set("algorithm", name);
      history.replaceState(null, "", url);
    }
  }

  function mount() {
    if (mounted) return;
    const host = document.getElementById("algorithmLabHost");
    if (!host) return;
    mounted = true;
    const tabs = Array.from(host.querySelectorAll("[data-algorithm]"));
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => {
        activate(tab.dataset.algorithm);
        const directory = document.getElementById("algorithmDirectory");
        if (directory) {
          directory.open = false;
          document.getElementById("algorithmDirectorySummary")?.focus({ preventScroll: true });
        }
      });
      tab.addEventListener("keydown", event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const offset = event.key === "ArrowRight" ? 1 : -1;
        const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[tabs.length - 1] : tabs[(index + offset + tabs.length) % tabs.length];
        activate(next.dataset.algorithm);
        next.focus();
      });
    });
    let requested = "red-black";
    try { requested = new URL(location.href).searchParams.get("algorithm") || requested; } catch {}
    activate(LABS[requested] ? requested : "red-black", { updateUrl: false });
  }

  function pause() {
    moduleFor(active)?.pause?.();
  }

  return { mount, pause, activate, get active() { return active; } };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/algorithm-labs.js");
