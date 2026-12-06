(function attachExternalSortingModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ExternalSortingModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createExternalSortingModel() {
  "use strict";

  const REF_FIELDS = ["recordIds", "runIds", "bufferIds", "slotIds", "laneIds", "nodeIds", "edgeIds", "fieldIds"];

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function assertInput(condition, message) {
    if (!condition) throw new TypeError(message);
  }

  function parseNumberList(input, label, { positive = false, allowEmpty = false } = {}) {
    let values;
    if (Array.isArray(input)) values = input.slice();
    else if (typeof input === "string") {
      const trimmed = input.trim();
      values = trimmed ? trimmed.split(/[\s,，、]+/).filter(Boolean).map(Number) : [];
    } else {
      throw new TypeError(`${label}必须是数组或用逗号分隔的数字文本。`);
    }
    assertInput(allowEmpty || values.length > 0, `${label}不能为空。`);
    values.forEach((value, index) => {
      assertInput(Number.isFinite(value), `${label}第 ${index + 1} 项不是有限数值。`);
      if (positive) assertInput(Number.isInteger(value) && value > 0, `${label}第 ${index + 1} 项必须是正整数。`);
    });
    return values;
  }

  function parseValues(input) {
    return parseNumberList(input, "记录序列");
  }

  function parseRunLengths(input) {
    return parseNumberList(input, "初始归并段长度", { positive: true });
  }

  function parseWeights(input) {
    return parseNumberList(input, "归并段权值", { positive: true });
  }

  function parseRuns(input) {
    let runs;
    if (Array.isArray(input)) runs = input.map(run => parseNumberList(run, "归并路", { allowEmpty: true }));
    else if (typeof input === "string") {
      runs = input.split(/[;；|]/).map(part => parseNumberList(part, "归并路", { allowEmpty: true }));
    } else {
      throw new TypeError("多路归并输入必须是二维数组或用分号分隔的文本。");
    }
    assertInput(runs.length >= 2, "败者树至少需要两路输入。" );
    assertInput(runs.some(run => run.length > 0), "多路输入不能全部为空。" );
    runs.forEach((run, lane) => {
      for (let index = 1; index < run.length; index++) {
        assertInput(run[index - 1] <= run[index], `第 ${lane + 1} 路输入不是非降序。`);
      }
    });
    return runs;
  }

  function requireInteger(value, label, minimum) {
    const number = Number(value);
    assertInput(Number.isInteger(number) && number >= minimum, `${label}必须是不小于 ${minimum} 的整数。`);
    return number;
  }

  function recordId(index) {
    return `rec:${String(index).padStart(4, "0")}`;
  }

  function makeRecords(values, laneByIndex) {
    return values.map((key, sourceIndex) => ({
      id: recordId(sourceIndex),
      key,
      sourceIndex,
      lane: laneByIndex ? laneByIndex[sourceIndex] : null
    }));
  }

  function compareRecords(left, right) {
    return left.key - right.key || left.sourceIndex - right.sourceIndex;
  }

  function emptyRefs(overrides) {
    const refs = Object.fromEntries(REF_FIELDS.map(name => [name, []]));
    for (const [name, values] of Object.entries(overrides || {})) {
      refs[name] = [...new Set(values || [])];
    }
    return refs;
  }

  function stage(text, refs) {
    return { text, refs: emptyRefs(refs) };
  }

  function action(lookText, lookRefs, decisionText, decisionRefs, resultText, resultRefs) {
    return {
      look: stage(lookText, lookRefs),
      decision: stage(decisionText, decisionRefs),
      result: stage(resultText, resultRefs)
    };
  }

  function emptyDelta(overrides) {
    return Object.assign({
      movedRecordIds: [],
      createdObjectIds: [],
      removedObjectIds: [],
      changedObjectIds: [],
      counterChanges: {}
    }, overrides || {});
  }

  function createStepWriter(scene, steps) {
    let sequence = 0;
    return function writeStep(atom, beforeState, state, actionValue, motions, delta, stable = true) {
      sequence += 1;
      const id = `${scene}:step:${String(sequence).padStart(4, "0")}`;
      steps.push({
        scene,
        id,
        atom,
        stable: Boolean(stable),
        beforeState: clone(beforeState),
        state: clone(state),
        action: actionValue,
        motions: (motions || []).map((motion, index) => Object.assign({
          id: `${id}:motion:${index}`,
          kind: "move",
          objectId: motion.objectId || motion.from,
          from: motion.from,
          to: motion.to,
          label: motion.label || atom
        }, motion)),
        delta: clone(emptyDelta(delta))
      });
    };
  }

  function computePasses(runCount, k) {
    let count = runCount;
    let passes = 0;
    while (count > 1) {
      count = Math.ceil(count / k);
      passes += 1;
    }
    return passes;
  }

  function workflowRunId(pass, group) {
    return `workflow:run:p${pass}:g${group}`;
  }

  function buildWorkflowSteps(runLengthsInput, kInput) {
    const runLengths = parseRunLengths(runLengthsInput);
    const k = requireInteger(kInput, "归并路数 k", 2);
    const totalLength = runLengths.reduce((sum, value) => sum + value, 0);
    const totalPasses = computePasses(runLengths.length, k);
    const state = {
      scene: "workflow",
      phase: "ready",
      runs: runLengths.map((length, index) => ({
        id: workflowRunId(0, index),
        length,
        pass: 0,
        sourceIds: []
      })),
      nextRuns: [],
      activeRunIds: [],
      passNumber: 0,
      totalPasses,
      readCount: 0,
      writeCount: 0,
      totalLength,
      k,
      groupNumber: 0,
      mergeUnitId: "workflow:merge-unit"
    };
    const steps = [];
    const push = createStepWriter("workflow", steps);
    push(
      "initialize",
      null,
      state,
      action(
        "观察外存中的全部初始归并段。",
        { runIds: state.runs.map(run => run.id) },
        `共有 ${state.runs.length} 段，采用 ${k} 路归并。`,
        { fieldIds: ["k", "totalPasses"] },
        `需要 ${totalPasses} 趟归并才能得到一个有序文件。`,
        { fieldIds: ["totalPasses"] }
      ),
      [],
      { createdObjectIds: state.runs.map(run => run.id) }
    );

    while (state.runs.length > 1 || state.nextRuns.length > 0) {
      if (state.phase !== "merging") {
        const before = clone(state);
        state.phase = "merging";
        state.passNumber += 1;
        state.groupNumber = 0;
        push(
          "begin-pass",
          before,
          state,
          action(
            "查看本趟待合并的归并段。",
            { runIds: state.runs.map(run => run.id) },
            `每组至多选择 ${k} 段。`,
            { fieldIds: ["k", "passNumber"] },
            `开始第 ${state.passNumber} 趟归并。`,
            { fieldIds: ["passNumber"] }
          ),
          [],
          { changedObjectIds: ["passNumber", "phase"] }
        );
      }

      while (state.runs.length > 0) {
        const selected = state.runs.slice(0, k);
        let before = clone(state);
        state.activeRunIds = selected.map(run => run.id);
        push(
          "select-run-group",
          before,
          state,
          action(
            "定位本组参与归并的段。",
            { runIds: state.activeRunIds },
            `当前剩余 ${state.runs.length} 段，本组取 ${selected.length} 段。`,
            { runIds: state.activeRunIds, fieldIds: ["k"] },
            "所选段进入同一个归并单元。",
            { runIds: state.activeRunIds, nodeIds: [state.mergeUnitId] }
          ),
          selected.map(run => ({ from: run.id, to: state.mergeUnitId, label: "进入本组归并" })),
          { changedObjectIds: ["activeRunIds"] }
        );

        before = clone(state);
        const outputLength = selected.reduce((sum, run) => sum + run.length, 0);
        const outputId = workflowRunId(state.passNumber, state.groupNumber);
        const outputRun = {
          id: outputId,
          length: outputLength,
          pass: state.passNumber,
          sourceIds: selected.map(run => run.id)
        };
        state.runs.splice(0, selected.length);
        state.nextRuns.push(outputRun);
        state.activeRunIds = [];
        state.readCount += outputLength;
        state.writeCount += outputLength;
        state.groupNumber += 1;
        push(
          "merge-run-group",
          before,
          state,
          action(
            "跟随各输入段的数据进入归并单元。",
            { runIds: selected.map(run => run.id), nodeIds: [state.mergeUnitId] },
            "反复选择各路当前最小记录，直到本组全部耗尽。",
            { runIds: selected.map(run => run.id) },
            `生成长度为 ${outputLength} 的新归并段，并各累计 ${outputLength} 条读、写记录。`,
            { runIds: [outputId], fieldIds: ["readCount", "writeCount"] }
          ),
          selected.map(run => ({ objectId: run.id, from: state.mergeUnitId, to: outputId, label: `并入 ${outputId}` })),
          {
            createdObjectIds: [outputId],
            removedObjectIds: selected.map(run => run.id),
            counterChanges: { readCount: outputLength, writeCount: outputLength }
          }
        );
      }

      const before = clone(state);
      const completedRunIds = state.nextRuns.map(run => run.id);
      state.runs = state.nextRuns;
      state.nextRuns = [];
      state.phase = state.runs.length === 1 ? "complete" : "pass-complete";
      push(
        "complete-pass",
        before,
        state,
        action(
          "检查本趟产生的全部新段。",
          { runIds: state.runs.map(run => run.id) },
          "若仍多于一个归并段，就继续下一趟。",
          { runIds: state.runs.map(run => run.id) },
          state.runs.length === 1 ? "只剩一个归并段，普通外部归并结束。" : `本趟后剩 ${state.runs.length} 段。`,
          { runIds: state.runs.map(run => run.id), fieldIds: ["passNumber"] }
        ),
        completedRunIds.map(id => ({ objectId: id, from: id, to: id, label: "进入下一趟输入区" })),
        { changedObjectIds: ["runs", "nextRuns", "phase"] }
      );
    }

    if (state.phase !== "complete") {
      const before = clone(state);
      state.phase = "complete";
      push(
        "complete",
        before,
        state,
        action("查看唯一归并段。", { runIds: state.runs.map(run => run.id) }, "归并段数已经为 1。", {}, "外部归并完成。", { runIds: state.runs.map(run => run.id) }),
        [],
        { changedObjectIds: ["phase"] }
      );
    }
    return steps;
  }

  function loserLaneId(index) {
    return `loser-tree:lane:${index}`;
  }

  function loserLeafId(index) {
    return `loser-tree:leaf:${index}`;
  }

  function loserEdgeId(from, to) {
    return `loser-tree:edge:${from}->${to}`;
  }

  function buildLoserTopology(laneCount) {
    const nodes = [];
    const edges = [];
    const matchOrder = [];
    const parentByNode = {};

    function build(lo, hi) {
      if (hi - lo === 1) {
        const id = loserLeafId(lo);
        nodes.push({ id, type: "leaf", laneId: loserLaneId(lo), lo, hi });
        return id;
      }
      const mid = lo + Math.floor((hi - lo) / 2);
      const leftId = build(lo, mid);
      const rightId = build(mid, hi);
      const id = `loser-tree:match:${lo}:${hi}`;
      nodes.push({
        id,
        type: "match",
        lo,
        hi,
        childIds: [leftId, rightId],
        winnerLaneId: null,
        loserLaneId: null,
        dirty: true
      });
      edges.push({ id: loserEdgeId(leftId, id), from: leftId, to: id });
      edges.push({ id: loserEdgeId(rightId, id), from: rightId, to: id });
      parentByNode[leftId] = id;
      parentByNode[rightId] = id;
      matchOrder.push(id);
      return id;
    }

    const rootId = build(0, laneCount);
    const pathByLane = {};
    for (let lane = 0; lane < laneCount; lane++) {
      const path = [];
      let nodeId = loserLeafId(lane);
      while (parentByNode[nodeId]) {
        nodeId = parentByNode[nodeId];
        path.push(nodeId);
      }
      pathByLane[loserLaneId(lane)] = path;
    }
    return { nodes, edges, matchOrder, rootId, pathByLane };
  }

  function loserRecordMap(state) {
    return new Map(state.records.map(record => [record.id, record]));
  }

  function loserHeadForLane(state, laneId) {
    return state.heads.find(head => head.laneId === laneId);
  }

  function chooseLoserWinner(state, leftLaneId, rightLaneId) {
    const records = loserRecordMap(state);
    const leftHead = loserHeadForLane(state, leftLaneId);
    const rightHead = loserHeadForLane(state, rightLaneId);
    const leftRecord = leftHead?.recordId ? records.get(leftHead.recordId) : null;
    const rightRecord = rightHead?.recordId ? records.get(rightHead.recordId) : null;
    if (!leftRecord && !rightRecord) return leftLaneId < rightLaneId ? [leftLaneId, rightLaneId] : [rightLaneId, leftLaneId];
    if (!leftRecord) return [rightLaneId, leftLaneId];
    if (!rightRecord) return [leftLaneId, rightLaneId];
    return compareRecords(leftRecord, rightRecord) <= 0
      ? [leftLaneId, rightLaneId]
      : [rightLaneId, leftLaneId];
  }

  function loserNode(state, nodeId) {
    return state.tree.nodes.find(node => node.id === nodeId);
  }

  function loserChildWinner(state, nodeId) {
    const node = loserNode(state, nodeId);
    return node.type === "leaf" ? node.laneId : node.winnerLaneId;
  }

  function loserMatchEdges(state, node) {
    return node.childIds.map(childId => loserEdgeId(childId, node.id));
  }

  function buildLoserTreeSteps(runsInput) {
    const rawRuns = parseRuns(runsInput);
    const laneByIndex = [];
    const flatValues = [];
    rawRuns.forEach((run, lane) => run.forEach(value => {
      flatValues.push(value);
      laneByIndex.push(lane);
    }));
    const records = makeRecords(flatValues, laneByIndex);
    let recordOffset = 0;
    const runs = rawRuns.map((values, lane) => {
      const runRecords = records.slice(recordOffset, recordOffset + values.length);
      recordOffset += values.length;
      return {
        id: `loser-tree:run:${lane}`,
        laneId: loserLaneId(lane),
        recordIds: runRecords.map(record => record.id),
        values: values.slice()
      };
    });
    const topology = buildLoserTopology(runs.length);
    const state = {
      scene: "loser-tree",
      phase: "loading",
      records,
      runs,
      cursors: runs.map(() => -1),
      heads: runs.map((run, lane) => ({
        id: `loser-tree:head:${lane}`,
        bufferId: `loser-tree:buffer:${lane}`,
        laneId: run.laneId,
        recordId: null,
        key: null,
        exhausted: false
      })),
      buffers: runs.map((run, lane) => ({ id: `loser-tree:buffer:${lane}`, laneId: run.laneId })),
      outputId: "loser-tree:output",
      output: [],
      tree: {
        nodes: topology.nodes,
        edges: topology.edges,
        rootId: topology.rootId,
        championSlotId: "loser-tree:champion-slot",
        champion: null,
        path: [],
        initialized: false
      },
      winnerLane: null,
      pendingLaneId: null,
      dirtyMatchIds: topology.matchOrder.slice(),
      readCount: 0,
      writeCount: 0,
      comparisonCount: 0,
      totalLength: records.length,
      k: runs.length
    };
    const steps = [];
    const push = createStepWriter("loser-tree", steps);
    push(
      "initialize",
      null,
      state,
      action(
        "观察每一路有序归并段及败者树叶位置。",
        { runIds: runs.map(run => run.id), nodeIds: runs.map((_, lane) => loserLeafId(lane)) },
        "每一路只把当前记录送入对应输入缓冲。",
        { bufferIds: state.buffers.map(buffer => buffer.id) },
        "建立空的败者树比赛骨架。",
        { nodeIds: state.tree.nodes.map(node => node.id), edgeIds: state.tree.edges.map(edge => edge.id) }
      ),
      [],
      { createdObjectIds: state.tree.nodes.map(node => node.id) }
    );

    for (let lane = 0; lane < runs.length; lane++) {
      const before = clone(state);
      const run = state.runs[lane];
      const head = state.heads[lane];
      state.cursors[lane] = 0;
      if (run.recordIds.length) {
        const record = state.records.find(item => item.id === run.recordIds[0]);
        head.recordId = record.id;
        head.key = record.key;
        state.readCount += 1;
      } else {
        head.exhausted = true;
      }
      push(
        "load-head",
        before,
        state,
        action(
          `查看第 ${lane} 路的首记录。`,
          { runIds: [run.id], laneIds: [run.laneId] },
          run.recordIds.length ? "该路尚有记录，装入输入缓冲。" : "该路为空，直接使用 +∞ 哨兵。",
          { laneIds: [run.laneId], bufferIds: [head.bufferId] },
          run.recordIds.length ? `记录 ${head.key} 成为该路当前候选。` : "该路标记为已耗尽。",
          { recordIds: head.recordId ? [head.recordId] : [], bufferIds: [head.bufferId] }
        ),
        head.recordId ? [{ objectId: head.recordId, from: run.id, to: head.bufferId, label: "装入本路当前记录" }] : [],
        {
          movedRecordIds: head.recordId ? [head.recordId] : [],
          changedObjectIds: [head.id],
          counterChanges: { readCount: head.recordId ? 1 : 0 }
        }
      );
    }

    for (const matchId of topology.matchOrder) {
      const before = clone(state);
      const match = loserNode(state, matchId);
      const leftLane = loserChildWinner(state, match.childIds[0]);
      const rightLane = loserChildWinner(state, match.childIds[1]);
      const [winner, loser] = chooseLoserWinner(state, leftLane, rightLane);
      match.winnerLaneId = winner;
      match.loserLaneId = loser;
      match.dirty = false;
      state.dirtyMatchIds = state.dirtyMatchIds.filter(id => id !== matchId);
      state.comparisonCount += 1;
      const edgeIds = loserMatchEdges(state, match);
      const winnerSourceId = loserChildWinner(state, match.childIds[0]) === winner ? match.childIds[0] : match.childIds[1];
      push(
        "initialize-match",
        before,
        state,
        action(
          "比较当前比赛结点的两个子树冠军。",
          { laneIds: [leftLane, rightLane], nodeIds: match.childIds, edgeIds },
          "升序归并时较小记录获胜；相等时按原输入次序保持稳定。",
          { laneIds: [leftLane, rightLane] },
          "败者留在内部结点，胜者继续向上。",
          { laneIds: [winner, loser], nodeIds: [match.id] }
        ),
        [{ objectId: winner, from: winnerSourceId, to: match.id, label: "胜者晋级" }],
        { changedObjectIds: [match.id], counterChanges: { comparisonCount: 1 } }
      );
    }

    {
      const before = clone(state);
      const rootMatch = loserNode(state, topology.rootId);
      const championLane = rootMatch.winnerLaneId;
      const championHead = loserHeadForLane(state, championLane);
      state.winnerLane = championHead?.recordId ? championLane : null;
      state.tree.champion = championHead?.recordId ? { laneId: championLane, recordId: championHead.recordId } : null;
      state.tree.initialized = true;
      state.phase = "ready";
      push(
        "publish-champion",
        before,
        state,
        action(
          "查看败者树根部胜出的归并路。",
          { nodeIds: [topology.rootId], laneIds: championLane ? [championLane] : [] },
          "根部胜者就是所有当前记录中的稳定最小者。",
          { laneIds: championLane ? [championLane] : [] },
          "把总冠军发布到额外冠军位置。",
          { recordIds: state.tree.champion ? [state.tree.champion.recordId] : [], nodeIds: [state.tree.championSlotId] }
        ),
        championLane ? [{ objectId: championLane, from: topology.rootId, to: state.tree.championSlotId, label: "发布总冠军" }] : [],
        { changedObjectIds: [state.tree.championSlotId] }
      );
    }

    while (state.output.length < state.totalLength) {
      const champion = state.tree.champion;
      assertInput(champion && champion.recordId, "败者树在仍有记录时丢失冠军。" );
      let before = clone(state);
      state.phase = "selected";
      state.winnerLane = champion.laneId;
      state.tree.path = topology.pathByLane[champion.laneId].slice();
      push(
        "select-champion",
        before,
        state,
        action(
          "查看额外冠军位置及其归并路。",
          { recordIds: [champion.recordId], laneIds: [champion.laneId], nodeIds: [state.tree.championSlotId] },
          "冠军是当前所有输入路头部的稳定最小记录。",
          { recordIds: state.heads.map(head => head.recordId).filter(Boolean) },
          "锁定冠军所属归并路，准备输出。",
          { laneIds: [champion.laneId], nodeIds: state.tree.path }
        ),
        [],
        { changedObjectIds: ["winnerLane", "tree.path", "phase"] }
      );

      before = clone(state);
      const laneIndex = Number(champion.laneId.split(":").at(-1));
      const head = state.heads[laneIndex];
      const record = state.records.find(item => item.id === champion.recordId);
      state.output.push(clone(record));
      head.recordId = null;
      head.key = null;
      state.pendingLaneId = champion.laneId;
      state.winnerLane = null;
      state.tree.champion = null;
      state.tree.path.forEach(id => {
        const match = loserNode(state, id);
        match.dirty = true;
      });
      state.dirtyMatchIds = state.tree.path.slice();
      state.phase = "champion-consumed";
      state.writeCount += 1;
      push(
        "emit-champion",
        before,
        state,
        action(
          "跟随冠军记录离开输入缓冲。",
          { recordIds: [record.id], bufferIds: [head.bufferId] },
          "冠军已经确定，可安全追加到有序输出。",
          { recordIds: [record.id] },
          `输出记录 ${record.key}，只需推进它所属的一路。`,
          { recordIds: [record.id], laneIds: [champion.laneId], fieldIds: ["writeCount"] }
        ),
        [{ objectId: record.id, from: head.bufferId, to: state.outputId, label: "输出冠军" }],
        { movedRecordIds: [record.id], changedObjectIds: [head.id], counterChanges: { writeCount: 1 } },
        false
      );

      before = clone(state);
      state.cursors[laneIndex] += 1;
      const run = state.runs[laneIndex];
      if (state.cursors[laneIndex] < run.recordIds.length) {
        const nextRecord = state.records.find(item => item.id === run.recordIds[state.cursors[laneIndex]]);
        head.recordId = nextRecord.id;
        head.key = nextRecord.key;
        head.exhausted = false;
        state.readCount += 1;
      } else {
        head.exhausted = true;
      }
      const replayPath = topology.pathByLane[champion.laneId].slice();
      replayPath.forEach(id => {
        const match = loserNode(state, id);
        match.dirty = true;
      });
      state.dirtyMatchIds = replayPath.slice();
      state.tree.path = replayPath.slice();
      state.phase = "replaying";
      push(
        head.exhausted ? "mark-lane-exhausted" : "advance-winning-lane",
        before,
        state,
        action(
          "查看刚输出冠军的输入路。",
          { laneIds: [champion.laneId], runIds: [run.id], bufferIds: [head.bufferId] },
          head.exhausted ? "该路已经没有后继记录。" : "该路还有下一条记录。",
          { laneIds: [champion.laneId] },
          head.exhausted ? "用 +∞ 哨兵参加后续比较。" : `补入新记录 ${head.key}，只把这一路到根的路径标为待更新。`,
          {
            recordIds: head.recordId ? [head.recordId] : [],
            runIds: [run.id],
            bufferIds: [head.bufferId],
            laneIds: [champion.laneId],
            nodeIds: [loserLeafId(laneIndex), ...replayPath]
          }
        ),
        head.recordId ? [{ objectId: head.recordId, from: run.id, to: head.bufferId, label: "补入下一记录" }] : [],
        {
          movedRecordIds: head.recordId ? [head.recordId] : [],
          changedObjectIds: [head.id, ...replayPath],
          counterChanges: { readCount: head.recordId ? 1 : 0 }
        },
        false
      );

      for (const matchId of replayPath) {
        before = clone(state);
        const match = loserNode(state, matchId);
        const leftLane = loserChildWinner(state, match.childIds[0]);
        const rightLane = loserChildWinner(state, match.childIds[1]);
        const [winner, loser] = chooseLoserWinner(state, leftLane, rightLane);
        match.winnerLaneId = winner;
        match.loserLaneId = loser;
        match.dirty = false;
        state.dirtyMatchIds = state.dirtyMatchIds.filter(id => id !== matchId);
        state.comparisonCount += 1;
        const edgeIds = loserMatchEdges(state, match);
        const winnerSourceId = loserChildWinner(state, match.childIds[0]) === winner ? match.childIds[0] : match.childIds[1];
        push(
          "replay-match",
          before,
          state,
          action(
            "只比较更新路径上该层的两个子树冠军。",
            { laneIds: [leftLane, rightLane], nodeIds: match.childIds, edgeIds },
            "较小者继续上升，较大者成为本结点败者。",
            { laneIds: [leftLane, rightLane] },
            "本层恢复有效，继续沿固定路径向根更新。",
            { laneIds: [winner, loser], nodeIds: [match.id] }
          ),
          [{ objectId: winner, from: winnerSourceId, to: match.id, label: "沿路径重新比赛" }],
          { changedObjectIds: [match.id], counterChanges: { comparisonCount: 1 } },
          false
        );
      }

      before = clone(state);
      const rootWinner = loserNode(state, topology.rootId).winnerLaneId;
      const rootHead = loserHeadForLane(state, rootWinner);
      state.winnerLane = rootHead?.recordId ? rootWinner : null;
      state.tree.champion = rootHead?.recordId ? { laneId: rootWinner, recordId: rootHead.recordId } : null;
      state.tree.path = [];
      state.pendingLaneId = null;
      state.phase = state.output.length === state.totalLength ? "complete" : "ready";
      const exhaustedHeads = state.tree.champion ? [] : state.heads.filter(head => head.exhausted);
      const exhaustedBufferIds = exhaustedHeads.map(head => head.bufferId);
      const exhaustedLeafIds = exhaustedHeads.map(head => loserLeafId(Number(head.laneId.split(":").at(-1))));
      push(
        "publish-champion",
        before,
        state,
        action(
          "查看更新后的根部胜者。",
          {
            nodeIds: [topology.rootId, ...exhaustedLeafIds],
            bufferIds: exhaustedBufferIds,
            laneIds: state.tree.champion ? [rootWinner] : []
          },
          state.tree.champion ? "仍有有效记录，因此产生下一位冠军。" : "所有输入路都已耗尽。",
          {
            recordIds: state.heads.map(item => item.recordId).filter(Boolean),
            nodeIds: exhaustedLeafIds,
            bufferIds: exhaustedBufferIds
          },
          state.tree.champion ? `下一冠军为 ${loserRecordMap(state).get(state.tree.champion.recordId).key}。` : "多路归并完成。",
          {
            recordIds: state.tree.champion ? [state.tree.champion.recordId] : [],
            nodeIds: [state.tree.championSlotId, ...exhaustedLeafIds],
            bufferIds: exhaustedBufferIds
          }
        ),
        state.tree.champion ? [{ objectId: rootWinner, from: topology.rootId, to: state.tree.championSlotId, label: "发布下一冠军" }] : [],
        { changedObjectIds: [state.tree.championSlotId, "winnerLane", "phase"] }
      );
    }
    return steps;
  }

  function replacementRun(runIndex) {
    return { id: `replacement-selection:run:${runIndex}`, recordIds: [], values: [] };
  }

  function replacementEligibleSlots(state) {
    return state.work.filter(slot => slot.recordId && slot.generation === state.runIndex && !slot.frozen);
  }

  function replacementRecordMap(state) {
    return new Map(state.input.map(record => [record.id, record]));
  }

  function replacementMinimumSlot(state, slots) {
    const records = replacementRecordMap(state);
    return slots.slice().sort((left, right) => compareRecords(records.get(left.recordId), records.get(right.recordId)) || left.index - right.index)[0];
  }

  function buildReplacementSelectionSteps(valuesInput, workspaceSizeInput) {
    const values = parseValues(valuesInput);
    const capacity = requireInteger(workspaceSizeInput, "工作区容量 W", 1);
    const records = makeRecords(values);
    const state = {
      scene: "replacement-selection",
      phase: "loading",
      inputId: "replacement-selection:input",
      input: records,
      inputCursor: 0,
      workId: "replacement-selection:work",
      work: Array.from({ length: capacity }, (_, index) => ({
        id: `replacement-selection:slot:${index}`,
        index,
        recordId: null,
        key: null,
        generation: 0,
        frozen: false
      })),
      currentRun: replacementRun(0),
      completedRuns: [],
      selectedSlotId: null,
      lastOutput: null,
      runIndex: 0,
      capacity,
      outputCount: 0
    };
    const steps = [];
    const push = createStepWriter("replacement-selection", steps);
    push(
      "initialize",
      null,
      state,
      action(
        "观察输入流和固定容量工作区。",
        { recordIds: records.map(record => record.id), slotIds: state.work.map(slot => slot.id) },
        `工作区最多同时保存 ${capacity} 条记录。`,
        { fieldIds: ["capacity"] },
        "先按输入次序填满工作区。",
        { nodeIds: [state.inputId, state.workId] }
      ),
      [],
      { createdObjectIds: [state.inputId, state.workId, state.currentRun.id, ...state.work.map(slot => slot.id)] }
    );

    for (let slotIndex = 0; slotIndex < capacity && state.inputCursor < state.input.length; slotIndex++) {
      const before = clone(state);
      const record = state.input[state.inputCursor++];
      const slot = state.work[slotIndex];
      slot.recordId = record.id;
      slot.key = record.key;
      push(
        "initial-fill",
        before,
        state,
        action(
          "查看输入流的下一条记录和一个空工作区槽。",
          { recordIds: [record.id], slotIds: [slot.id] },
          "工作区尚未填满，可以直接装入。",
          { slotIds: [slot.id] },
          `记录 ${record.key} 进入工作区。`,
          { recordIds: [record.id], slotIds: [slot.id] }
        ),
        [{ objectId: record.id, from: state.inputId, to: slot.id, label: "装入工作区" }],
        { movedRecordIds: [record.id], changedObjectIds: [slot.id, "inputCursor"] }
      );
    }
    {
      const before = clone(state);
      state.phase = "ready";
      push(
        "initial-fill-complete",
        before,
        state,
        action(
          "检查工作区的初始候选记录。",
          { recordIds: state.work.map(slot => slot.recordId).filter(Boolean), slotIds: state.work.map(slot => slot.id) },
          "初始装入的记录全部属于第 0 个归并段。",
          { fieldIds: ["runIndex"] },
          "开始选择当前最小可选记录。",
          { runIds: [state.currentRun.id] }
        ),
        [],
        { changedObjectIds: ["phase"] }
      );
    }

    while (state.work.some(slot => slot.recordId)) {
      const eligible = replacementEligibleSlots(state);
      if (!eligible.length) {
        if (state.currentRun && state.currentRun.recordIds.length) {
          const before = clone(state);
          const closedId = state.currentRun.id;
          state.completedRuns.push(state.currentRun);
          state.currentRun = null;
          state.selectedSlotId = null;
          state.phase = "run-closed";
          push(
            "close-run",
            before,
            state,
            action(
              "检查工作区中是否还有当前段可选记录。",
              { slotIds: state.work.filter(slot => slot.recordId).map(slot => slot.id) },
              "剩余记录全部冻结，因此当前归并段必须结束。",
              { slotIds: state.work.filter(slot => slot.frozen).map(slot => slot.id) },
              `封存 ${closedId}。`,
              { runIds: [closedId] }
            ),
            [],
            { changedObjectIds: [closedId, "completedRuns", "currentRun", "phase"] }
          );
        }

        const before = clone(state);
        state.runIndex += 1;
        state.currentRun = replacementRun(state.runIndex);
        state.lastOutput = null;
        const changedSlots = [];
        state.work.forEach(slot => {
          if (!slot.recordId) return;
          slot.generation = state.runIndex;
          slot.frozen = false;
          changedSlots.push(slot.id);
        });
        state.phase = "ready";
        push(
          "begin-next-run",
          before,
          state,
          action(
            "查看留在工作区的冻结记录。",
            { slotIds: changedSlots },
            "当前段已关闭，这些记录现在可以参与下一段。",
            { slotIds: changedSlots, fieldIds: ["runIndex"] },
            `全部解冻，开始 ${state.currentRun.id}。`,
            { slotIds: changedSlots, runIds: [state.currentRun.id] }
          ),
          changedSlots.map(slotId => ({ objectId: slotId, from: slotId, to: slotId, kind: "status-change", label: "解冻到下一段" })),
          { createdObjectIds: [state.currentRun.id], changedObjectIds: changedSlots.concat(["runIndex", "lastOutput"]) }
        );
        continue;
      }

      let before = clone(state);
      const chosen = replacementMinimumSlot(state, eligible);
      const chosenRecord = replacementRecordMap(state).get(chosen.recordId);
      state.selectedSlotId = chosen.id;
      state.phase = "selected";
      push(
        "select-minimum",
        before,
        state,
        action(
          "只比较当前未冻结的工作区记录。",
          { recordIds: eligible.map(slot => slot.recordId), slotIds: eligible.map(slot => slot.id) },
          "选择其中按关键字及原输入次序最小的记录。",
          { recordIds: [chosenRecord.id], fieldIds: ["lastOutput"] },
          `选中 ${chosenRecord.key}，准备追加到当前归并段。`,
          { recordIds: [chosenRecord.id], slotIds: [chosen.id], runIds: [state.currentRun.id] }
        ),
        [],
        { changedObjectIds: ["selectedSlotId", "phase"] }
      );

      before = clone(state);
      state.currentRun.recordIds.push(chosenRecord.id);
      state.currentRun.values.push(chosenRecord.key);
      state.lastOutput = chosenRecord.key;
      state.outputCount += 1;
      chosen.recordId = null;
      chosen.key = null;
      chosen.frozen = false;
      chosen.generation = state.runIndex;
      state.selectedSlotId = null;
      state.phase = state.inputCursor < state.input.length ? "emitted" : "ready";
      push(
        "emit-record",
        before,
        state,
        action(
          "跟随选中记录离开工作区槽。",
          { recordIds: [chosenRecord.id], slotIds: [chosen.id] },
          "它是不小于本段最后输出值的最小可选记录。",
          { recordIds: [chosenRecord.id], fieldIds: ["lastOutput"] },
          `把 ${chosenRecord.key} 追加到当前归并段，并更新 MINIMAX。`,
          { recordIds: [chosenRecord.id], runIds: [state.currentRun.id], fieldIds: ["lastOutput"] }
        ),
        [{ objectId: chosenRecord.id, from: chosen.id, to: state.currentRun.id, label: "输出到当前归并段" }],
        { movedRecordIds: [chosenRecord.id], changedObjectIds: [chosen.id, state.currentRun.id, "lastOutput"] }
      );

      if (state.inputCursor < state.input.length) {
        before = clone(state);
        const refill = state.input[state.inputCursor++];
        const frozen = refill.key < state.lastOutput;
        chosen.recordId = refill.id;
        chosen.key = refill.key;
        chosen.generation = frozen ? state.runIndex + 1 : state.runIndex;
        chosen.frozen = frozen;
        state.phase = "ready";
        push(
          frozen ? "refill-and-freeze" : "refill-active",
          before,
          state,
          action(
            "查看刚从输入流补入的记录与本段最后输出值。",
            { recordIds: [refill.id], slotIds: [chosen.id], fieldIds: ["lastOutput"] },
            frozen
              ? `${refill.key} < ${state.lastOutput}，若现在输出会破坏本段有序性。`
              : `${refill.key} ≥ ${state.lastOutput}，仍可进入当前段。`,
            { recordIds: [refill.id], fieldIds: ["lastOutput"] },
            frozen ? "把该记录冻结到下一归并段。" : "该记录保持可选状态。",
            { recordIds: [refill.id], slotIds: [chosen.id] }
          ),
          [{ objectId: refill.id, from: state.inputId, to: chosen.id, label: frozen ? "补入并冻结" : "补入当前工作区" }],
          {
            movedRecordIds: [refill.id],
            changedObjectIds: [chosen.id, "inputCursor"],
            counterChanges: {}
          }
        );
      }
    }

    if (state.currentRun && state.currentRun.recordIds.length) {
      const before = clone(state);
      const closedId = state.currentRun.id;
      state.completedRuns.push(state.currentRun);
      state.currentRun = null;
      state.phase = "complete";
      push(
        "close-final-run",
        before,
        state,
        action(
          "检查输入流和工作区。",
          { nodeIds: [state.inputId, state.workId] },
          "输入流已耗尽，工作区也为空。",
          { fieldIds: ["inputCursor", "outputCount"] },
          `封存最后一个归并段 ${closedId}，置换选择结束。`,
          { runIds: [closedId] }
        ),
        [],
        { changedObjectIds: [closedId, "completedRuns", "currentRun", "phase"] }
      );
    } else {
      const before = clone(state);
      state.phase = "complete";
      push(
        "complete",
        before,
        state,
        action("检查输入流和工作区。", { nodeIds: [state.inputId, state.workId] }, "没有剩余记录。", {}, "置换选择结束。", {}),
        [],
        { changedObjectIds: ["phase"] }
      );
    }
    return steps;
  }

  function dummyCountFor(leafCount, k) {
    return ((k - 1) - ((leafCount - 1) % (k - 1))) % (k - 1);
  }

  function optimalNodeOrder(node) {
    if (node.type === "dummy") return 0;
    if (node.type === "run") return 1;
    return 2;
  }

  function compareOptimalNodes(left, right) {
    return left.weight - right.weight || optimalNodeOrder(left) - optimalNodeOrder(right) || left.creationOrder - right.creationOrder || left.id.localeCompare(right.id);
  }

  function computeOptimalLayout(nodes, activeIds) {
    const nodeMap = new Map(nodes.map(node => [node.id, node]));
    const layout = {};
    let cursor = 0;
    function visit(id, depth) {
      const node = nodeMap.get(id);
      if (!node.childrenIds?.length) {
        const x = cursor++;
        layout[id] = { x, y: depth, depth };
        return x;
      }
      const childXs = node.childrenIds.map(childId => visit(childId, depth + 1));
      const x = childXs.reduce((sum, value) => sum + value, 0) / childXs.length;
      layout[id] = { x, y: depth, depth };
      return x;
    }
    activeIds.slice().sort((leftId, rightId) => compareOptimalNodes(nodeMap.get(leftId), nodeMap.get(rightId))).forEach(rootId => {
      visit(rootId, 0);
      cursor += 1;
    });
    return layout;
  }

  function buildOptimalMergeSteps(weightsInput, kInput) {
    const weights = parseWeights(weightsInput);
    const k = requireInteger(kInput, "最佳归并树路数 k", 2);
    const dummyCount = dummyCountFor(weights.length, k);
    const nodes = weights.map((weight, index) => ({
      id: `optimal-merge:run:${index}`,
      type: "run",
      weight,
      childrenIds: [],
      creationOrder: index
    }));
    const state = {
      scene: "optimal-merge",
      phase: "ready",
      nodes,
      edges: [],
      activeIds: nodes.map(node => node.id),
      selectedIds: [],
      rootId: null,
      dummyCount,
      dummyInserted: false,
      mergeCost: 0,
      readWrite: 0,
      k,
      mergeIndex: 0,
      totalWeight: weights.reduce((sum, value) => sum + value, 0),
      dummySourceId: "optimal-merge:dummy-source",
      layout: {}
    };
    state.layout = computeOptimalLayout(state.nodes, state.activeIds);
    const steps = [];
    const push = createStepWriter("optimal-merge", steps);
    push(
      "initialize",
      null,
      state,
      action(
        "观察每个真实初始归并段的长度。",
        { nodeIds: state.activeIds },
        `采用严格 ${k} 叉归并树。`,
        { fieldIds: ["k", "dummyCount"] },
        `先计算需要补 ${dummyCount} 个零长度虚段。`,
        { fieldIds: ["dummyCount"] }
      ),
      [],
      { createdObjectIds: state.activeIds }
    );

    {
      const before = clone(state);
      const dummyIds = [];
      for (let index = 0; index < dummyCount; index++) {
        const id = `optimal-merge:dummy:${index}`;
        state.nodes.push({
          id,
          type: "dummy",
          weight: 0,
          childrenIds: [],
          creationOrder: weights.length + index
        });
        state.activeIds.push(id);
        dummyIds.push(id);
      }
      state.dummyInserted = true;
      state.layout = computeOptimalLayout(state.nodes, state.activeIds);
      push(
        "insert-dummy-runs",
        before,
        state,
        action(
          "检查真实叶数是否满足严格 k 叉树条件。",
          { nodeIds: before.activeIds, fieldIds: ["dummyCount"] },
          dummyCount ? "叶数条件不满足，需要补零权占位。" : "叶数条件已经满足，不需要虚段。",
          { fieldIds: ["dummyCount", "k"] },
          dummyCount ? "加入零长度虚段；它们不含真实记录，也不产生 I/O。" : "保持原有叶集合。",
          { nodeIds: dummyIds, fieldIds: ["dummyCount"] }
        ),
        dummyIds.map(id => ({ objectId: id, from: "optimal-merge:dummy-source", to: id, kind: "create", label: "补入零长度虚段" })),
        { createdObjectIds: dummyIds, changedObjectIds: ["dummyInserted", "layout"] }
      );
    }

    while (state.activeIds.length > 1) {
      let before = clone(state);
      const nodeMap = new Map(state.nodes.map(node => [node.id, node]));
      const selected = state.activeIds.slice().sort((leftId, rightId) => compareOptimalNodes(nodeMap.get(leftId), nodeMap.get(rightId))).slice(0, k);
      state.selectedIds = selected;
      state.phase = "selected";
      push(
        "select-k-minimum",
        before,
        state,
        action(
          "比较当前森林中所有根的权值。",
          { nodeIds: state.activeIds },
          `选择全局最小的 ${k} 个根。`,
          { nodeIds: selected, fieldIds: ["k"] },
          "锁定本次归并的 k 棵子树。",
          { nodeIds: selected }
        ),
        [],
        { changedObjectIds: ["selectedIds", "phase"] }
      );

      before = clone(state);
      const currentMap = new Map(state.nodes.map(node => [node.id, node]));
      const weight = selected.reduce((sum, id) => sum + currentMap.get(id).weight, 0);
      const parentId = `optimal-merge:merge:${state.mergeIndex}`;
      const parent = {
        id: parentId,
        type: "merge",
        weight,
        childrenIds: selected.slice(),
        creationOrder: weights.length + dummyCount + state.mergeIndex
      };
      state.mergeIndex += 1;
      state.nodes.push(parent);
      selected.forEach(childId => state.edges.push({
        id: `optimal-merge:edge:${parentId}->${childId}`,
        from: parentId,
        to: childId
      }));
      state.activeIds = state.activeIds.filter(id => !selected.includes(id));
      state.activeIds.push(parentId);
      state.selectedIds = [];
      state.mergeCost += weight;
      state.readWrite += 2 * weight;
      state.phase = state.activeIds.length === 1 ? "complete" : "ready";
      state.rootId = state.activeIds.length === 1 ? parentId : null;
      state.layout = computeOptimalLayout(state.nodes, state.activeIds);
      const edgeIds = selected.map(childId => `optimal-merge:edge:${parentId}->${childId}`);
      push(
        "merge-k-subtrees",
        before,
        state,
        action(
          "跟随所选 k 棵子树进入同一次归并。",
          { nodeIds: selected },
          `本次处理总长度 ${weight}，是这些权值之和。`,
          { nodeIds: selected, fieldIds: ["mergeCost"] },
          `建立权为 ${weight} 的父结点；累计 WPL 为 ${state.mergeCost}。`,
          { nodeIds: [parentId], edgeIds, fieldIds: ["mergeCost", "readWrite"] }
        ),
        selected.map(childId => ({ objectId: childId, from: childId, to: parentId, label: "并入新的父结点" })),
        {
          createdObjectIds: [parentId, ...edgeIds],
          changedObjectIds: ["activeIds", "mergeCost", "readWrite", "layout"],
          counterChanges: { mergeCost: weight, readWrite: 2 * weight }
        }
      );
    }

    if (!state.rootId) {
      const before = clone(state);
      state.rootId = state.activeIds[0];
      state.phase = "complete";
      push(
        "complete-single-run",
        before,
        state,
        action("查看唯一真实归并段。", { nodeIds: [state.rootId] }, "无需执行归并。", {}, "它直接成为根，WPL 为 0。", { nodeIds: [state.rootId], fieldIds: ["mergeCost"] }),
        [],
        { changedObjectIds: ["rootId", "phase"] }
      );
    }
    return steps;
  }

  function validationReport(issues) {
    return { valid: issues.length === 0, issues };
  }

  function unique(values) {
    return new Set(values).size === values.length;
  }

  function oracleWorkflow(runLengthsInput, kInput) {
    const runLengths = parseRunLengths(runLengthsInput);
    const k = requireInteger(kInput, "归并路数 k", 2);
    let current = runLengths.slice();
    const passes = [];
    while (current.length > 1) {
      const next = [];
      for (let index = 0; index < current.length; index += k) {
        next.push(current.slice(index, index + k).reduce((sum, value) => sum + value, 0));
      }
      passes.push(next);
      current = next;
    }
    const totalLength = runLengths.reduce((sum, value) => sum + value, 0);
    return {
      passes,
      finalLength: totalLength,
      totalPasses: passes.length,
      readCount: totalLength * passes.length,
      writeCount: totalLength * passes.length
    };
  }

  function oracleLoserTreeMerge(runsInput) {
    const runs = parseRuns(runsInput);
    const records = [];
    const byLane = runs.map(() => []);
    let sourceIndex = 0;
    runs.forEach((run, lane) => run.forEach(key => {
      const record = { id: recordId(sourceIndex), key, sourceIndex, lane };
      sourceIndex += 1;
      records.push(record);
      byLane[lane].push(record);
    }));
    const cursors = runs.map(() => 0);
    const output = [];
    const laneSequence = [];
    while (true) {
      let winner = null;
      for (let lane = 0; lane < byLane.length; lane++) {
        const candidate = byLane[lane][cursors[lane]];
        if (!candidate) continue;
        if (!winner || compareRecords(candidate, winner.record) < 0) winner = { lane, record: candidate };
      }
      if (!winner) break;
      output.push(winner.record);
      laneSequence.push(winner.lane);
      cursors[winner.lane] += 1;
    }
    return { output, laneSequence, records };
  }

  function oracleReplacementSelection(valuesInput, workspaceSizeInput) {
    const values = parseValues(valuesInput);
    const capacity = requireInteger(workspaceSizeInput, "工作区容量 W", 1);
    const records = makeRecords(values);
    const work = [];
    let cursor = 0;
    while (work.length < capacity && cursor < records.length) {
      work.push({ record: records[cursor++], generation: 0 });
    }
    const runs = [];
    let generation = 0;
    let current = [];
    let lastOutput = null;
    while (work.length) {
      const eligible = work.filter(item => item.generation === generation);
      if (!eligible.length) {
        runs.push(current);
        current = [];
        generation += 1;
        lastOutput = null;
        continue;
      }
      eligible.sort((left, right) => compareRecords(left.record, right.record));
      const chosen = eligible[0];
      const workIndex = work.indexOf(chosen);
      current.push(chosen.record);
      lastOutput = chosen.record.key;
      if (cursor < records.length) {
        const refill = records[cursor++];
        work[workIndex] = { record: refill, generation: refill.key < lastOutput ? generation + 1 : generation };
      } else {
        work.splice(workIndex, 1);
      }
    }
    if (current.length) runs.push(current);
    return { runs, records };
  }

  function chooseCombinations(length, choose) {
    const result = [];
    function visit(start, selected) {
      if (selected.length === choose) {
        result.push(selected.slice());
        return;
      }
      for (let index = start; index <= length - (choose - selected.length); index++) {
        selected.push(index);
        visit(index + 1, selected);
        selected.pop();
      }
    }
    visit(0, []);
    return result;
  }

  function oracleOptimalMergeCost(weightsInput, kInput) {
    const weights = parseWeights(weightsInput);
    const k = requireInteger(kInput, "最佳归并树路数 k", 2);
    const dummyCount = dummyCountFor(weights.length, k);
    const initial = weights.concat(Array(dummyCount).fill(0)).sort((a, b) => a - b);
    const memo = new Map();
    function solve(current) {
      if (current.length === 1) return 0;
      const key = current.join(",");
      if (memo.has(key)) return memo.get(key);
      let best = Number.POSITIVE_INFINITY;
      for (const indices of chooseCombinations(current.length, k)) {
        const indexSet = new Set(indices);
        const merged = indices.reduce((sum, index) => sum + current[index], 0);
        const next = current.filter((_, index) => !indexSet.has(index)).concat(merged).sort((a, b) => a - b);
        best = Math.min(best, merged + solve(next));
      }
      memo.set(key, best);
      return best;
    }
    return { dummyCount, mergeCost: solve(initial), readWrite: 2 * solve(initial) };
  }

  function validateWorkflowSnapshot(state) {
    const issues = [];
    if (!state || state.scene !== "workflow") return validationReport(["scene 必须为 workflow。"]);
    if (!Number.isInteger(state.k) || state.k < 2) issues.push("k 必须是不小于2的整数。");
    if (!Number.isInteger(state.totalLength) || state.totalLength <= 0) issues.push("totalLength 必须是正整数。");
    if (!Array.isArray(state.runs) || !Array.isArray(state.nextRuns)) issues.push("runs 与 nextRuns 必须是数组。");
    const runs = [...(state.runs || []), ...(state.nextRuns || [])];
    const runIds = runs.map(run => run.id);
    if (!unique(runIds)) issues.push("实时归并段 ID 重复。");
    if (runs.some(run => !Number.isInteger(run.length) || run.length <= 0)) issues.push("归并段长度必须为正整数。");
    if (runs.reduce((sum, run) => sum + run.length, 0) !== state.totalLength) issues.push("当前与下一趟归并段没有无重不漏覆盖全部记录。");
    if (!Array.isArray(state.activeRunIds) || state.activeRunIds.some(id => !(state.runs || []).some(run => run.id === id))) issues.push("activeRunIds 必须是当前 runs 的子集。");
    if ((state.activeRunIds || []).length > state.k) issues.push("活动归并段超过 k 路。");
    if (!Number.isInteger(state.readCount) || !Number.isInteger(state.writeCount) || state.readCount < 0 || state.writeCount < 0) issues.push("读写计数必须是非负整数。");
    if (state.readCount !== state.writeCount) issues.push("本教学模型中每组归并的读、写记录数应相等。");
    if (state.passNumber < 0 || state.passNumber > state.totalPasses) issues.push("passNumber 越界。");
    if (state.phase === "complete") {
      if (state.runs.length !== 1 || state.nextRuns.length !== 0) issues.push("完成态必须只剩一个归并段。");
      if (state.runs[0]?.length !== state.totalLength) issues.push("最终归并段长度错误。");
      if (state.passNumber !== state.totalPasses) issues.push("完成态归并趟数错误。");
      if (state.readCount !== state.totalLength * state.totalPasses) issues.push("完成态读取记录总数错误。");
    }
    return validationReport(issues);
  }

  function validateLoserTreeSnapshot(state) {
    const issues = [];
    if (!state || state.scene !== "loser-tree") return validationReport(["scene 必须为 loser-tree。"]);
    const recordMap = new Map((state.records || []).map(record => [record.id, record]));
    if (recordMap.size !== (state.records || []).length) issues.push("记录 ID 重复。");
    for (const record of state.records || []) {
      if (record.id !== recordId(record.sourceIndex)) issues.push(`记录 ${record.id} 的稳定身份错误。`);
    }
    if (!Array.isArray(state.runs) || state.runs.length < 2) issues.push("败者树至少需要两路输入。");
    for (const run of state.runs || []) {
      const sequence = run.recordIds.map(id => recordMap.get(id));
      if (sequence.some(record => !record)) issues.push(`${run.id} 引用了不存在的记录。`);
      for (let index = 1; index < sequence.length; index++) {
        if (compareRecords(sequence[index - 1], sequence[index]) > 0) issues.push(`${run.id} 不是稳定非降序。`);
      }
    }
    if (!Array.isArray(state.cursors) || state.cursors.length !== state.runs.length) issues.push("cursors 数量与归并路数不一致。");
    if (!Array.isArray(state.heads) || state.heads.length !== state.runs.length) issues.push("heads 数量与归并路数不一致。");
    let expectedReads = 0;
    for (let lane = 0; lane < (state.runs || []).length; lane++) {
      const run = state.runs[lane];
      const cursor = state.cursors[lane];
      const head = state.heads[lane];
      if (!Number.isInteger(cursor) || cursor < -1 || cursor > run.recordIds.length) issues.push(`第 ${lane} 路 cursor 越界。`);
      if (cursor >= 0) expectedReads += Math.min(cursor + 1, run.recordIds.length);
      const consumedPending = state.phase === "champion-consumed" && state.pendingLaneId === run.laneId;
      if (cursor >= 0 && cursor < run.recordIds.length && !consumedPending && head.recordId !== run.recordIds[cursor]) issues.push(`第 ${lane} 路当前记录与 cursor 不一致。`);
      if (cursor >= run.recordIds.length && !head.exhausted) issues.push(`第 ${lane} 路耗尽后未使用哨兵。`);
      if (head.recordId && !recordMap.has(head.recordId)) issues.push(`第 ${lane} 路头部引用不存在的记录。`);
    }
    if (state.readCount !== expectedReads) issues.push("readCount 与实际装入记录数不一致。");
    if (state.writeCount !== (state.output || []).length) issues.push("writeCount 与输出长度不一致。");
    const oracle = oracleLoserTreeMerge((state.runs || []).map(run => run.values));
    const actualOutput = (state.output || []).map(record => record.id);
    const expectedPrefix = oracle.output.slice(0, actualOutput.length).map(record => record.id);
    if (JSON.stringify(actualOutput) !== JSON.stringify(expectedPrefix)) issues.push("输出不是独立线性扫描归并结果的稳定前缀。");
    const nodeMap = new Map((state.tree?.nodes || []).map(node => [node.id, node]));
    if (nodeMap.size !== (state.tree?.nodes || []).length) issues.push("败者树结点 ID 重复。");
    for (const match of (state.tree?.nodes || []).filter(node => node.type === "match" && !node.dirty)) {
      const leftLane = loserChildWinner(state, match.childIds[0]);
      const rightLane = loserChildWinner(state, match.childIds[1]);
      const [winner, loser] = chooseLoserWinner(state, leftLane, rightLane);
      if (match.winnerLaneId !== winner || match.loserLaneId !== loser) issues.push(`${match.id} 保存的胜者/败者错误。`);
    }
    const dirtyFromNodes = (state.tree?.nodes || []).filter(node => node.type === "match" && node.dirty).map(node => node.id).sort();
    if (JSON.stringify(dirtyFromNodes) !== JSON.stringify((state.dirtyMatchIds || []).slice().sort())) issues.push("dirtyMatchIds 与结点 dirty 标记不一致。");
    if (state.tree?.initialized && !(state.dirtyMatchIds || []).length && ["ready", "complete"].includes(state.phase)) {
      const available = state.heads.filter(head => head.recordId).map(head => head.laneId);
      let expectedChampion = null;
      for (const laneId of available) {
        if (!expectedChampion) expectedChampion = laneId;
        else expectedChampion = chooseLoserWinner(state, expectedChampion, laneId)[0];
      }
      if ((state.winnerLane || null) !== expectedChampion) issues.push("稳定态总冠军不是所有路头部的最小者。");
    }
    if (state.phase === "complete" && state.output.length !== state.totalLength) issues.push("完成态没有输出全部记录。");
    return validationReport(issues);
  }

  function validateReplacementSelectionSnapshot(state) {
    const issues = [];
    if (!state || state.scene !== "replacement-selection") return validationReport(["scene 必须为 replacement-selection。"]);
    if (!Number.isInteger(state.capacity) || state.capacity < 1) issues.push("工作区容量必须为正整数。");
    if (!Array.isArray(state.work) || state.work.length !== state.capacity) issues.push("工作区槽数量与 capacity 不一致。");
    const recordMap = new Map((state.input || []).map(record => [record.id, record]));
    if (recordMap.size !== (state.input || []).length) issues.push("输入记录 ID 重复。");
    for (const record of state.input || []) if (record.id !== recordId(record.sourceIndex)) issues.push(`记录 ${record.id} 的稳定身份错误。`);
    if (!Number.isInteger(state.inputCursor) || state.inputCursor < 0 || state.inputCursor > state.input.length) issues.push("inputCursor 越界。");
    if (!unique((state.work || []).map(slot => slot.id))) issues.push("工作区槽 ID 重复。");
    const liveIds = state.input.slice(state.inputCursor).map(record => record.id);
    for (const slot of state.work || []) {
      if (!slot.recordId) continue;
      liveIds.push(slot.recordId);
      const record = recordMap.get(slot.recordId);
      if (!record || record.key !== slot.key) issues.push(`${slot.id} 中的记录或关键字错误。`);
      if (![state.runIndex, state.runIndex + 1].includes(slot.generation)) issues.push(`${slot.id} 的 generation 越界。`);
      if (slot.frozen !== (slot.generation > state.runIndex)) issues.push(`${slot.id} 的冻结标记与 generation 不一致。`);
    }
    const runs = [...(state.completedRuns || []), ...(state.currentRun ? [state.currentRun] : [])];
    for (const run of runs) {
      liveIds.push(...run.recordIds);
      const records = run.recordIds.map(id => recordMap.get(id));
      if (records.some(record => !record)) issues.push(`${run.id} 引用了不存在的记录。`);
      for (let index = 1; index < records.length; index++) if (compareRecords(records[index - 1], records[index]) > 0) issues.push(`${run.id} 不是稳定非降序。`);
    }
    if (liveIds.length !== state.input.length || !unique(liveIds) || liveIds.some(id => !recordMap.has(id))) issues.push("输入、工作区和输出段没有无重不漏地保存全部记录。");
    if (state.selectedSlotId) {
      const eligible = replacementEligibleSlots(state);
      const minimum = replacementMinimumSlot(state, eligible);
      if (!minimum || minimum.id !== state.selectedSlotId) issues.push("selectedSlotId 不是当前可选记录中的稳定最小者。");
    }
    if (state.currentRun?.recordIds.length) {
      const lastId = state.currentRun.recordIds.at(-1);
      if (state.lastOutput !== recordMap.get(lastId).key) issues.push("lastOutput 与当前归并段尾记录不一致。");
    }
    if (state.phase === "complete") {
      const oracle = oracleReplacementSelection(state.input.map(record => record.key), state.capacity);
      const actual = (state.completedRuns || []).map(run => run.recordIds);
      const expected = oracle.runs.map(run => run.map(record => record.id));
      if (JSON.stringify(actual) !== JSON.stringify(expected)) issues.push("完成态归并段与独立置换选择结果不一致。");
      if ((state.work || []).some(slot => slot.recordId) || state.inputCursor !== state.input.length) issues.push("完成态仍有未处理记录。");
    }
    return validationReport(issues);
  }

  function optimalDepths(state) {
    const map = new Map(state.nodes.map(node => [node.id, node]));
    const result = {};
    function visit(id, depth) {
      const node = map.get(id);
      if (!node) return;
      if (!node.childrenIds.length) result[id] = depth;
      else node.childrenIds.forEach(childId => visit(childId, depth + 1));
    }
    if (state.rootId) visit(state.rootId, 0);
    return result;
  }

  function validateOptimalMergeSnapshot(state) {
    const issues = [];
    if (!state || state.scene !== "optimal-merge") return validationReport(["scene 必须为 optimal-merge。"]);
    if (!Number.isInteger(state.k) || state.k < 2) issues.push("k 必须是不小于2的整数。");
    const nodeMap = new Map((state.nodes || []).map(node => [node.id, node]));
    if (nodeMap.size !== (state.nodes || []).length) issues.push("归并树结点 ID 重复。");
    for (const node of state.nodes || []) {
      if (!Number.isFinite(node.weight) || node.weight < 0) issues.push(`${node.id} 权值无效。`);
      if (node.type === "merge") {
        if (node.childrenIds.length !== state.k) issues.push(`${node.id} 不是严格 k 叉内部结点。`);
        const children = node.childrenIds.map(id => nodeMap.get(id));
        if (children.some(child => !child)) issues.push(`${node.id} 引用了不存在的孩子。`);
        else if (children.reduce((sum, child) => sum + child.weight, 0) !== node.weight) issues.push(`${node.id} 权值不等于孩子权值和。`);
      } else if (node.childrenIds.length) issues.push(`${node.id} 叶结点不应有孩子。`);
    }
    if (!unique(state.activeIds || []) || (state.activeIds || []).some(id => !nodeMap.has(id))) issues.push("activeIds 含重复或未知结点。");
    const childIds = new Set((state.nodes || []).flatMap(node => node.childrenIds || []));
    if ((state.activeIds || []).some(id => childIds.has(id))) issues.push("activeIds 中含有已经并入父结点的非根结点。");
    const realCount = (state.nodes || []).filter(node => node.type === "run").length;
    const expectedDummy = dummyCountFor(realCount, state.k);
    if (state.dummyCount !== expectedDummy) issues.push("dummyCount 公式错误。");
    if (state.dummyInserted && (state.nodes || []).filter(node => node.type === "dummy").length !== expectedDummy) issues.push("实际虚段数与 dummyCount 不一致。");
    const mergeNodes = (state.nodes || []).filter(node => node.type === "merge");
    if (mergeNodes.reduce((sum, node) => sum + node.weight, 0) !== state.mergeCost) issues.push("mergeCost 不等于所有已完成合并权值之和。");
    if (state.readWrite !== 2 * state.mergeCost) issues.push("readWrite 不等于 2×WPL 口径。");
    if (state.selectedIds?.length) {
      const expected = state.activeIds.slice().sort((leftId, rightId) => compareOptimalNodes(nodeMap.get(leftId), nodeMap.get(rightId))).slice(0, state.k);
      if (JSON.stringify(state.selectedIds) !== JSON.stringify(expected)) issues.push("selectedIds 不是全局最小的 k 个活动根。");
    }
    if (Object.keys(state.layout || {}).some(id => !nodeMap.has(id)) || (state.nodes || []).some(node => !state.layout?.[node.id])) issues.push("layout 没有一一覆盖当前结点。");
    if (state.phase === "complete") {
      if (state.activeIds.length !== 1 || state.rootId !== state.activeIds[0]) issues.push("完成态必须只有唯一根。");
      if (nodeMap.get(state.rootId)?.weight !== state.totalWeight) issues.push("根权值不等于真实段总长度。");
      const depths = optimalDepths(state);
      const wpl = (state.nodes || []).filter(node => node.type === "run").reduce((sum, node) => sum + node.weight * depths[node.id], 0);
      if (wpl !== state.mergeCost) issues.push("完成态 WPL 与叶权×深度之和不一致。");
      const oracle = oracleOptimalMergeCost((state.nodes || []).filter(node => node.type === "run").sort((a, b) => a.creationOrder - b.creationOrder).map(node => node.weight), state.k);
      if (state.mergeCost !== oracle.mergeCost) issues.push("完成态合并代价不是独立穷举得到的最优值。");
    }
    return validationReport(issues);
  }

  function collectSnapshotReferences(state) {
    const ids = new Set();
    const fields = new Set();
    function visit(value) {
      if (Array.isArray(value)) {
        value.forEach(visit);
        return;
      }
      if (!value || typeof value !== "object") return;
      for (const [key, child] of Object.entries(value)) {
        fields.add(key);
        if (typeof child === "string" && /^(?:rec:|workflow:|loser-tree:|replacement-selection:|optimal-merge:)/.test(child)) ids.add(child);
        else visit(child);
      }
    }
    visit(state);
    return { ids, fields };
  }

  function identityEntries(state) {
    const entries = [];
    for (const record of state.records || state.input || []) {
      if (record?.id?.startsWith("rec:")) entries.push([record.id, `record|${record.key}|${record.sourceIndex}`]);
    }
    if (state.scene === "workflow") {
      for (const run of [...state.runs, ...state.nextRuns]) entries.push([run.id, `run|${run.length}|${run.pass}|${run.sourceIds.join(",")}`]);
    }
    if (state.scene === "loser-tree") {
      for (const node of state.tree.nodes) entries.push([node.id, `tree|${node.type}|${node.lo}|${node.hi}|${node.laneId || ""}`]);
    }
    if (state.scene === "replacement-selection") {
      for (const slot of state.work) entries.push([slot.id, `slot|${slot.index}`]);
    }
    if (state.scene === "optimal-merge") {
      for (const node of state.nodes) entries.push([node.id, `node|${node.type}|${node.weight}|${node.creationOrder}`]);
    }
    return entries;
  }

  function validateSteps(steps, expectedScene) {
    const issues = [];
    if (!Array.isArray(steps) || !steps.length) return validationReport(["步骤序列不能为空。"]);
    const scene = expectedScene || steps[0].scene;
    const validators = {
      workflow: validateWorkflowSnapshot,
      "loser-tree": validateLoserTreeSnapshot,
      "replacement-selection": validateReplacementSelectionSnapshot,
      "optimal-merge": validateOptimalMergeSnapshot
    };
    const snapshotValidator = validators[scene];
    if (!snapshotValidator) return validationReport([`未知场景 ${scene}。`]);
    const stepIds = new Set();
    const identityMap = new Map();
    let previousState = null;

    steps.forEach((stepValue, index) => {
      const prefix = `${scene}/step[${index}]`;
      if (stepValue.scene !== scene) issues.push(`${prefix} scene 漂移。`);
      if (!stepValue.id || stepIds.has(stepValue.id)) issues.push(`${prefix} 步骤 ID 缺失或重复。`);
      stepIds.add(stepValue.id);
      if (typeof stepValue.atom !== "string" || !stepValue.atom) issues.push(`${prefix} 缺少 atom。`);
      if (index === 0 && stepValue.beforeState !== null) issues.push(`${prefix} 首步 beforeState 必须为 null。`);
      if (index > 0 && JSON.stringify(stepValue.beforeState) !== JSON.stringify(previousState)) issues.push(`${prefix} beforeState 不是上一完整快照。`);
      const report = snapshotValidator(stepValue.state);
      report.issues.forEach(message => issues.push(`${prefix}: ${message}`));
      const beforeRefs = collectSnapshotReferences(stepValue.beforeState || {});
      const afterRefs = collectSnapshotReferences(stepValue.state || {});
      const knownIds = new Set([...beforeRefs.ids, ...afterRefs.ids]);
      const knownFields = new Set([...beforeRefs.fields, ...afterRefs.fields]);
      for (const stageName of ["look", "decision", "result"]) {
        const stageValue = stepValue.action?.[stageName];
        if (!stageValue || typeof stageValue.text !== "string" || !stageValue.text.trim()) {
          issues.push(`${prefix}/${stageName} 缺少文字。`);
          continue;
        }
        for (const field of REF_FIELDS) {
          const values = stageValue.refs?.[field];
          if (!Array.isArray(values)) {
            issues.push(`${prefix}/${stageName} 缺少 ${field} 数组。`);
            continue;
          }
          for (const id of values) {
            const exists = field === "fieldIds" ? knownFields.has(id) : knownIds.has(id);
            if (!exists) issues.push(`${prefix}/${stageName}/${field} 引用了未知对象 ${id}。`);
          }
        }
      }
      if (!Array.isArray(stepValue.motions)) issues.push(`${prefix} motions 必须是数组。`);
      for (const motion of stepValue.motions || []) {
        if (!motion.id || !motion.from || !motion.to || !motion.label) issues.push(`${prefix} motion 字段不完整。`);
        if (!knownIds.has(motion.from)) issues.push(`${prefix} motion 起点不存在：${motion.from}。`);
        if (!knownIds.has(motion.to)) issues.push(`${prefix} motion 终点不存在：${motion.to}。`);
        if (motion.objectId && !knownIds.has(motion.objectId)) issues.push(`${prefix} motion 对象不存在：${motion.objectId}。`);
      }
      const delta = stepValue.delta;
      if (!delta || !Array.isArray(delta.createdObjectIds) || !Array.isArray(delta.removedObjectIds) || !Array.isArray(delta.changedObjectIds)) {
        issues.push(`${prefix} delta 结构不完整。`);
      } else {
        for (const id of delta.createdObjectIds) if (!afterRefs.ids.has(id)) issues.push(`${prefix} createdObjectId 不在后态：${id}。`);
        for (const id of delta.removedObjectIds) if (!beforeRefs.ids.has(id)) issues.push(`${prefix} removedObjectId 不在前态：${id}。`);
      }
      if (index > 0 && (stepValue.motions?.length || delta?.createdObjectIds?.length || delta?.removedObjectIds?.length || delta?.changedObjectIds?.length || Object.keys(delta?.counterChanges || {}).length)) {
        if (JSON.stringify(stepValue.beforeState) === JSON.stringify(stepValue.state)) issues.push(`${prefix} 声明了变化但前后快照相同。`);
      }
      for (const [id, signature] of identityEntries(stepValue.state)) {
        if (identityMap.has(id) && identityMap.get(id) !== signature) issues.push(`${prefix} 稳定 ID ${id} 改变了语义身份。`);
        else identityMap.set(id, signature);
      }
      previousState = stepValue.state;
    });
    return validationReport(issues);
  }

  function validatePresetSuite() {
    const issues = [];
    function addReport(name, report) {
      report.issues.forEach(message => issues.push(`${name}: ${message}`));
    }
    for (const [name, preset] of Object.entries(PRESETS.workflow)) {
      const steps = buildWorkflowSteps(preset.runLengths, preset.k);
      addReport(`workflow/${name}`, validateSteps(steps, "workflow"));
      const final = steps.at(-1).state;
      const passes = steps.filter(stepValue => stepValue.atom === "complete-pass").map(stepValue => stepValue.state.runs.map(run => run.length));
      if (JSON.stringify(passes) !== JSON.stringify(preset.expected.passes)) issues.push(`workflow/${name}: 固定预设中间趟结果错误。`);
      for (const field of ["totalPasses", "readCount", "writeCount"]) if (final[field] !== preset.expected[field]) issues.push(`workflow/${name}: ${field} 固定期望错误。`);
      if (JSON.stringify(steps) !== JSON.stringify(buildWorkflowSteps(preset.runLengths, preset.k))) issues.push(`workflow/${name}: 重复构建不确定。`);
    }
    for (const [name, preset] of Object.entries(PRESETS.loserTree)) {
      const steps = buildLoserTreeSteps(preset.runs);
      addReport(`loserTree/${name}`, validateSteps(steps, "loser-tree"));
      const final = steps.at(-1).state;
      if (preset.expected.values && JSON.stringify(final.output.map(record => record.key)) !== JSON.stringify(preset.expected.values)) issues.push(`loserTree/${name}: 固定输出值错误。`);
      if (preset.expected.recordIds && JSON.stringify(final.output.map(record => record.id)) !== JSON.stringify(preset.expected.recordIds)) issues.push(`loserTree/${name}: 固定稳定 ID 次序错误。`);
      if (preset.expected.laneSequence) {
        const lanes = steps.filter(stepValue => stepValue.atom === "select-champion").map(stepValue => Number(stepValue.state.winnerLane.split(":").at(-1)));
        if (JSON.stringify(lanes) !== JSON.stringify(preset.expected.laneSequence)) issues.push(`loserTree/${name}: 冠军归并路序列错误。`);
      }
      if (JSON.stringify(steps) !== JSON.stringify(buildLoserTreeSteps(preset.runs))) issues.push(`loserTree/${name}: 重复构建不确定。`);
    }
    for (const [name, preset] of Object.entries(PRESETS.replacementSelection)) {
      const steps = buildReplacementSelectionSteps(preset.values, preset.W);
      addReport(`replacementSelection/${name}`, validateSteps(steps, "replacement-selection"));
      const final = steps.at(-1).state;
      if (preset.expected.runs && JSON.stringify(final.completedRuns.map(run => run.values)) !== JSON.stringify(preset.expected.runs)) issues.push(`replacementSelection/${name}: 固定归并段错误。`);
      if (preset.expected.recordIds && JSON.stringify(final.completedRuns.map(run => run.recordIds)) !== JSON.stringify(preset.expected.recordIds)) issues.push(`replacementSelection/${name}: 固定稳定 ID 分段错误。`);
      if (JSON.stringify(steps) !== JSON.stringify(buildReplacementSelectionSteps(preset.values, preset.W))) issues.push(`replacementSelection/${name}: 重复构建不确定。`);
    }
    for (const [name, preset] of Object.entries(PRESETS.optimalMerge)) {
      const steps = buildOptimalMergeSteps(preset.weights, preset.k);
      addReport(`optimalMerge/${name}`, validateSteps(steps, "optimal-merge"));
      const final = steps.at(-1).state;
      const mergeWeights = final.nodes.filter(node => node.type === "merge").sort((a, b) => a.creationOrder - b.creationOrder).map(node => node.weight);
      if (JSON.stringify(mergeWeights) !== JSON.stringify(preset.expected.mergeWeights)) issues.push(`optimalMerge/${name}: 固定合并权值序列错误。`);
      for (const field of ["dummyCount", "mergeCost", "readWrite"]) if (final[field] !== preset.expected[field]) issues.push(`optimalMerge/${name}: ${field} 固定期望错误。`);
      if (JSON.stringify(steps) !== JSON.stringify(buildOptimalMergeSteps(preset.weights, preset.k))) issues.push(`optimalMerge/${name}: 重复构建不确定。`);
    }
    return validationReport(issues);
  }

  const PRESETS = {
    workflow: {
      balancedBinary: { runLengths: [3, 3, 3, 3], k: 2, expected: { passes: [[6, 6], [12]], totalPasses: 2, readCount: 24, writeCount: 24 } },
      partialTernary: { runLengths: [2, 2, 2, 2, 2], k: 3, expected: { passes: [[6, 4], [10]], totalPasses: 2, readCount: 20, writeCount: 20 } }
    },
    loserTree: {
      fourWay: {
        runs: [[2, 10, 18], [1, 7, 16], [4, 9, 14], [3, 8, 20]],
        expected: { values: [1, 2, 3, 4, 7, 8, 9, 10, 14, 16, 18, 20], laneSequence: [1, 0, 3, 2, 1, 3, 2, 0, 2, 1, 0, 3] }
      },
      stableDuplicates: { runs: [[1, 4], [1, 3], [1, 5]], expected: { recordIds: ["rec:0000", "rec:0002", "rec:0004", "rec:0003", "rec:0001", "rec:0005"] } },
      exhaustion: { runs: [[1], [2, 3], [4]], expected: { values: [1, 2, 3, 4] } }
    },
    replacementSelection: {
      mixed: { values: [7, 2, 9, 4, 8, 1, 6, 3, 5, 10], W: 3, expected: { runs: [[2, 4, 7, 8, 9], [1, 3, 5, 6, 10]] } },
      increasing: { values: [1, 2, 3, 4, 5, 6, 7, 8], W: 3, expected: { runs: [[1, 2, 3, 4, 5, 6, 7, 8]] } },
      decreasing: { values: [8, 7, 6, 5, 4, 3, 2, 1], W: 3, expected: { runs: [[6, 7, 8], [3, 4, 5], [1, 2]] } },
      stableDuplicates: { values: [2, 1, 2, 1], W: 2, expected: { recordIds: [["rec:0001", "rec:0000", "rec:0002"], ["rec:0003"]] } }
    },
    optimalMerge: {
      binary: { weights: [5, 10, 20, 30], k: 2, expected: { dummyCount: 0, mergeWeights: [15, 35, 65], mergeCost: 115, readWrite: 230 } },
      ternaryDummy: { weights: [6, 10, 20, 30], k: 3, expected: { dummyCount: 1, mergeWeights: [16, 66], mergeCost: 82, readWrite: 164 } },
      quaternaryDummy: { weights: [2, 3, 5, 7, 11, 13], k: 4, expected: { dummyCount: 1, mergeWeights: [10, 41], mergeCost: 51, readWrite: 102 } }
    }
  };

  return {
    parseValues,
    parseRunLengths,
    parseRuns,
    parseWeights,
    buildWorkflowSteps,
    buildLoserTreeSteps,
    buildReplacementSelectionSteps,
    buildOptimalMergeSteps,
    buildExternalMergeSteps: buildWorkflowSteps,
    validateWorkflowSnapshot,
    validateLoserTreeSnapshot,
    validateReplacementSelectionSnapshot,
    validateOptimalMergeSnapshot,
    validateSteps,
    PRESETS,
    __test: {
      recordId,
      compareRecords,
      computePasses,
      dummyCountFor,
      oracleWorkflow,
      oracleLoserTreeMerge,
      oracleReplacementSelection,
      oracleOptimalMergeCost,
      computeOptimalLayout,
      validatePresetSuite
    }
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/external-sorting-model.js");
