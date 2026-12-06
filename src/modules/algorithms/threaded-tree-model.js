(function attachThreadedTreeModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ThreadedTreeModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createThreadedTreeModel() {
  "use strict";

  const ACTION_STAGES = ["look", "decision", "result"];
  const TREE = {
    rootId: "thread-node:A",
    nodes: [
      { id: "thread-node:A", key: "A", leftId: "thread-node:B", rightId: "thread-node:C" },
      { id: "thread-node:B", key: "B", leftId: "thread-node:D", rightId: "thread-node:E" },
      { id: "thread-node:C", key: "C", leftId: null, rightId: "thread-node:F" },
      { id: "thread-node:D", key: "D", leftId: null, rightId: null },
      { id: "thread-node:E", key: "E", leftId: null, rightId: null },
      { id: "thread-node:F", key: "F", leftId: null, rightId: null }
    ]
  };
  const INORDER = ["thread-node:D", "thread-node:B", "thread-node:E", "thread-node:A", "thread-node:C", "thread-node:F"];

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function nodeKey(id) { return TREE.nodes.find(node => node.id === id)?.key || "∅"; }
  function childEdge(parentId, childId, side) { return `thread-child:${parentId}:${side}:${childId}`; }
  function threadEdge(sourceId, targetId, side) { return `thread-link:${sourceId}:${side}:${targetId || "END"}`; }
  function fieldId(nodeId, field) { return `thread-field:${nodeId}:${field}`; }
  function makeNodes() {
    return TREE.nodes.map(node => ({ ...node, ltag: 0, rtag: 0, leftThreadId: null, rightThreadId: null }));
  }
  function initialState(mode) {
    return {
      mode,
      rootId: TREE.rootId,
      nodes: makeNodes(),
      preId: null,
      currentId: null,
      visited: [],
      output: [],
      complete: false,
      traversalPath: []
    };
  }
  function byId(state, id) { return state.nodes.find(node => node.id === id); }
  function anchor(text, refs) {
    return { text, refs: {
      nodes: refs?.nodes || [], edges: refs?.edges || [], fields: refs?.fields || [], sequences: refs?.sequences || []
    } };
  }
  function action(look, decision, result) { return { look, decision, result }; }
  function pushStep(steps, state, spec, mutate) {
    const beforeState = clone(state);
    if (mutate) mutate(state);
    const afterState = clone(state);
    steps.push({
      id: `thread-step:${steps.length + 1}`,
      atom: spec.atom,
      title: spec.title,
      formula: spec.formula || "",
      codeLine: spec.codeLine || 1,
      beforeState,
      state: afterState,
      action: spec.action,
      motions: spec.motions || []
    });
  }
  function fullyThreadedState() {
    const state = initialState("traverse");
    let preId = null;
    INORDER.forEach(id => {
      const node = byId(state, id);
      if (!node.leftId) { node.ltag = 1; node.leftThreadId = preId; }
      if (preId) {
        const pre = byId(state, preId);
        if (!pre.rightId) { pre.rtag = 1; pre.rightThreadId = id; }
      }
      preId = id;
    });
    const last = byId(state, preId);
    if (!last.rightId) { last.rtag = 1; last.rightThreadId = null; }
    return state;
  }

  function buildThreadingScenario() {
    const state = initialState("thread");
    const steps = [];
    pushStep(steps, state, {
      atom: "initialize", title: "保留原二叉树并准备 pre", formula: "pre = ∅",
      action: action(
        anchor("先看完整二叉树：实线仍表示真实孩子，空孩子域尚未改作线索。", { nodes: TREE.nodes.map(node => node.id) }),
        anchor("中序线索化必须按“左—根—右”访问；pre 始终保存刚访问的前一结点。", { fields: ["thread-state:pre"] }),
        anchor("令 pre 为空，从中序首结点 D 开始。", { nodes: [INORDER[0]], fields: ["thread-state:pre"] })
      )
    });

    let preId = null;
    INORDER.forEach((id, index) => {
      const key = nodeKey(id);
      const node = byId(state, id);
      pushStep(steps, state, {
        atom: "visit-node", title: `中序访问 ${key}`, formula: `p=${key}，pre=${nodeKey(preId)}`, codeLine: 1,
        action: action(
          anchor(`观察当前结点 ${key} 与 pre=${nodeKey(preId)}。`, { nodes: [id, preId].filter(Boolean), fields: ["thread-state:pre"] }),
          anchor("当前结点和 pre 在中序序列中相邻，因此能补“当前的前驱”和“前一结点的后继”。", { nodes: [id, preId].filter(Boolean), sequences: [`thread-seq:${index}`] }),
          anchor(`把 ${key} 设为当前访问结点，准备检查左右空指针域。`, { nodes: [id] })
        )
      }, current => { current.currentId = id; });

      if (!node.leftId) {
        const target = preId;
        pushStep(steps, state, {
          atom: "set-left-thread", title: `建立 ${key} 的前驱线索`, formula: `${key}.ltag=1，lchild→${nodeKey(target)}`, codeLine: 2,
          action: action(
            anchor(`查看 ${key} 的左孩子域和 ltag。`, { nodes: [id], fields: [fieldId(id, "ltag"), fieldId(id, "left")] }),
            anchor(`${key} 没有真实左孩子，空域可以保存中序前驱 ${nodeKey(target)}。`, { nodes: [id, target].filter(Boolean) }),
            anchor(`把 ltag 置 1，并让左指针指向 ${nodeKey(target)}；它不再表示孩子。`, { nodes: [id, target].filter(Boolean), edges: [threadEdge(id, target, "left")], fields: [fieldId(id, "ltag")] })
          ),
          motions: [{ type: "connect-thread", edgeId: threadEdge(id, target, "left"), fromId: id, toId: target }]
        }, current => {
          const targetNode = byId(current, id);
          targetNode.ltag = 1;
          targetNode.leftThreadId = target;
        });
      }

      if (preId) {
        const pre = byId(state, preId);
        if (!pre.rightId) {
          const previousId = preId;
          pushStep(steps, state, {
            atom: "set-right-thread", title: `补 ${nodeKey(previousId)} 的后继线索`, formula: `${nodeKey(previousId)}.rtag=1，rchild→${key}`, codeLine: 3,
            action: action(
              anchor(`查看 pre=${nodeKey(previousId)} 的右孩子域。`, { nodes: [previousId, id], fields: [fieldId(previousId, "rtag"), fieldId(previousId, "right")] }),
              anchor(`${nodeKey(previousId)} 没有真实右孩子，而当前 ${key} 正是它的中序后继。`, { nodes: [previousId, id] }),
              anchor(`把 rtag 置 1，并建立 ${nodeKey(previousId)}→${key} 的后继线索。`, { nodes: [previousId, id], edges: [threadEdge(previousId, id, "right")], fields: [fieldId(previousId, "rtag")] })
            ),
            motions: [{ type: "connect-thread", edgeId: threadEdge(previousId, id, "right"), fromId: previousId, toId: id }]
          }, current => {
            const previous = byId(current, previousId);
            previous.rtag = 1;
            previous.rightThreadId = id;
          });
        }
      }

      pushStep(steps, state, {
        atom: "advance-pre", title: `pre 前移到 ${key}`, formula: `pre=${key}`, codeLine: 4,
        action: action(
          anchor(`核对 ${key} 与前一结点之间已经建立的线索。`, { nodes: [id, preId].filter(Boolean) }),
          anchor("当前结点的邻接关系已经处理完，pre 才能向前推进。", { fields: ["thread-state:pre"] }),
          anchor(`记录 ${key} 已访问，并让 pre 指向 ${key}。`, { nodes: [id], fields: ["thread-state:pre"], sequences: [`thread-seq:${index}`] })
        ),
        motions: [{ type: "move-pre", objectId: "thread-cursor:pre", fromId: preId, toId: id }]
      }, current => {
        current.preId = id;
        current.visited.push(id);
      });
      preId = id;
    });

    pushStep(steps, state, {
      atom: "close-tail", title: "封闭最后结点的后继", formula: `${nodeKey(preId)}.rtag=1，rchild→END`, codeLine: 5,
      action: action(
        anchor(`最后访问的是 ${nodeKey(preId)}，检查它的右孩子域。`, { nodes: [preId], fields: [fieldId(preId, "rtag")] }),
        anchor("遍历已经结束且它没有真实右孩子，因此不存在中序后继。", { nodes: [preId] }),
        anchor("将右域标记为线索并指向 END，线索化完成。", { nodes: [preId], edges: [threadEdge(preId, null, "right")], fields: [fieldId(preId, "rtag")] })
      ),
      motions: [{ type: "connect-thread", edgeId: threadEdge(preId, null, "right"), fromId: preId, toId: null }]
    }, current => {
      const last = byId(current, preId);
      last.rtag = 1;
      last.rightThreadId = null;
      current.complete = true;
      current.currentId = null;
    });

    return { mode: "thread", title: "中序线索化", steps, finalState: clone(state), inorder: [...INORDER], structure: clone(TREE) };
  }

  function successor(state, id) {
    const node = byId(state, id);
    if (!node) return { targetId: null, path: [] };
    if (node.rtag === 1) return { targetId: node.rightThreadId, path: [threadEdge(id, node.rightThreadId, "right")], via: "thread" };
    let cursor = node.rightId;
    const path = [childEdge(id, cursor, "right")];
    while (cursor) {
      const next = byId(state, cursor);
      if (!next.leftId) break;
      path.push(childEdge(cursor, next.leftId, "left"));
      cursor = next.leftId;
    }
    return { targetId: cursor, path, via: "subtree" };
  }

  function buildTraversalScenario() {
    const state = fullyThreadedState();
    const steps = [];
    pushStep(steps, state, {
      atom: "find-first", title: "从根寻找中序首结点", formula: "A→B→D", codeLine: 1,
      action: action(
        anchor("从根 A 开始观察真实左孩子链。", { nodes: ["thread-node:A", "thread-node:B", "thread-node:D"] }),
        anchor("ltag=0 才表示左指针是孩子；连续下降直到 ltag=1。", { fields: [fieldId("thread-node:A", "ltag"), fieldId("thread-node:B", "ltag"), fieldId("thread-node:D", "ltag")] }),
        anchor("到达 D；它没有真实左孩子，因此是中序首结点。", { nodes: ["thread-node:D"], edges: [childEdge("thread-node:A", "thread-node:B", "left"), childEdge("thread-node:B", "thread-node:D", "left")] })
      ),
      motions: [{ type: "move-cursor", objectId: "thread-cursor:p", fromId: "thread-node:A", toId: "thread-node:D" }]
    }, current => { current.currentId = "thread-node:D"; current.traversalPath = ["thread-node:A", "thread-node:B", "thread-node:D"]; });

    INORDER.forEach((id, index) => {
      pushStep(steps, state, {
        atom: "output-node", title: `访问 ${nodeKey(id)}`, formula: `output += ${nodeKey(id)}`, codeLine: 2,
        action: action(
          anchor(`当前游标位于 ${nodeKey(id)}。`, { nodes: [id] }),
          anchor("当前结点就是尚未输出序列中的最左结点，可以安全访问。", { nodes: [id], sequences: [`thread-output:${index}`] }),
          anchor(`把 ${nodeKey(id)} 追加到输出序列。`, { nodes: [id], sequences: [`thread-output:${index}`] })
        )
      }, current => { current.output.push(id); });
      const next = successor(state, id);
      pushStep(steps, state, {
        atom: "find-successor", title: `寻找 ${nodeKey(id)} 的后继`, formula: next.via === "thread" ? `rtag=1：直接到 ${nodeKey(next.targetId)}` : `rtag=0：进入右子树再找最左`, codeLine: 3,
        action: action(
          anchor(`查看 ${nodeKey(id)} 的 rtag 和右指针。`, { nodes: [id], fields: [fieldId(id, "rtag"), fieldId(id, "right")] }),
          anchor(next.via === "thread" ? `rtag=1，右指针是后继线索。` : "rtag=0，右指针是孩子；后继是右子树最左结点。", { nodes: [id, next.targetId].filter(Boolean), edges: next.path }),
          anchor(next.targetId ? `游标沿${next.via === "thread" ? "线索" : "孩子链"}移动到 ${nodeKey(next.targetId)}。` : "线索指向 END，中序遍历结束。", { nodes: [id, next.targetId].filter(Boolean), edges: next.path })
        ),
        motions: [{ type: "move-cursor", objectId: "thread-cursor:p", fromId: id, toId: next.targetId, path: next.path }]
      }, current => { current.currentId = next.targetId; current.traversalPath = next.path; if (!next.targetId) current.complete = true; });
    });
    return { mode: "traverse", title: "沿中序线索遍历", steps, finalState: clone(state), inorder: [...INORDER], structure: clone(TREE) };
  }

  function buildScenario(mode) {
    if (mode === "thread") return buildThreadingScenario();
    if (mode === "traverse") return buildTraversalScenario();
    throw new Error("不支持的线索二叉树模式");
  }

  function validateState(state) {
    const issues = [];
    const ids = new Set(state.nodes.map(node => node.id));
    state.nodes.forEach(node => {
      if (![0, 1].includes(node.ltag) || ![0, 1].includes(node.rtag)) issues.push(`${node.key} 的 tag 非法`);
      if (node.ltag === 0 && node.leftThreadId) issues.push(`${node.key} 的左孩子域同时保存线索`);
      if (node.rtag === 0 && node.rightThreadId) issues.push(`${node.key} 的右孩子域同时保存线索`);
      if (node.ltag === 1 && node.leftId) issues.push(`${node.key} 有左孩子却被标为左线索`);
      if (node.rtag === 1 && node.rightId) issues.push(`${node.key} 有右孩子却被标为右线索`);
      [node.leftId, node.rightId, node.leftThreadId, node.rightThreadId].filter(Boolean).forEach(id => { if (!ids.has(id)) issues.push(`${node.key} 引用不存在结点 ${id}`); });
    });
    return { valid: issues.length === 0, issues };
  }

  return { ACTION_STAGES, TREE, INORDER, buildScenario, validateState, childEdge, threadEdge, fieldId, fullyThreadedState };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/threaded-tree-model.js");
