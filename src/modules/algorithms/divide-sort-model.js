(function attachDivideSortModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DivideSortModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createDivideSortModel() {
  "use strict";

  const MODES = ["quick", "merge"];
  const REF_FIELDS = ["recordIds", "slotIds", "rangeIds", "fieldIds"];
  const MAX_VALUES = 12;
  const PRESETS = {
    quick: [
      { id: "mixed", label: "重复值与两侧交换", values: [7, 2, 9, 2, 5, 1, 8, 4] },
      { id: "ordered", label: "近乎有序：右端枢轴退化", values: [1, 2, 3, 4, 5, 6, 8, 7] },
      { id: "duplicates", label: "大量重复关键字", values: [5, 3, 5, 2, 5, 1, 4, 5] }
    ],
    merge: [
      { id: "stable", label: "重复值与稳定归并", values: [8, 3, 6, 3, 1, 7, 2, 5] },
      { id: "uneven", label: "非 2 的幂：不等长区间", values: [9, 4, 7, 1, 6, 2, 8] },
      { id: "reverse", label: "逆序输入", values: [9, 8, 7, 6, 5, 4, 3, 2] }
    ]
  };

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function assertInput(condition, message) {
    if (!condition) throw new TypeError(message);
  }

  function parseValues(input) {
    let values;
    if (Array.isArray(input)) values = input.map(Number);
    else if (typeof input === "string") {
      const text = input.trim();
      values = text ? text.split(/[\s,，、]+/).filter(Boolean).map(Number) : [];
    } else throw new TypeError("排序输入必须是数组或用逗号分隔的数字文本。");
    assertInput(values.length >= 2, "至少输入 2 个数，才能观察区间划分或归并。" );
    assertInput(values.length <= MAX_VALUES, `一次最多演示 ${MAX_VALUES} 个数，避免步骤过密。`);
    values.forEach((value, index) => assertInput(Number.isFinite(value), `第 ${index + 1} 项不是有限数值。`));
    return values;
  }

  function recordId(index) {
    return `ds:record:${String(index).padStart(2, "0")}`;
  }

  function makeRecords(values) {
    return values.map((key, origin) => ({ id: recordId(origin), key, origin }));
  }

  function mainSlot(index) {
    return `ds:main:${index}`;
  }

  function tempSlot(index) {
    return `ds:temp:${index}`;
  }

  function rangeId(low, high) {
    return `ds:range:${low}-${high}`;
  }

  function emptyRefs(overrides) {
    const refs = Object.fromEntries(REF_FIELDS.map(name => [name, []]));
    Object.entries(overrides || {}).forEach(([name, values]) => {
      refs[name] = [...new Set(values || [])];
    });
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

  function writeFactory(mode, steps) {
    let sequence = 0;
    return function write(atom, beforeState, state, actionValue, options = {}) {
      sequence += 1;
      const id = `${mode}:step:${String(sequence).padStart(3, "0")}`;
      steps.push({
        id,
        mode,
        atom,
        phase: options.phase || state.phase,
        title: options.title || atom,
        formula: options.formula || "",
        codeLine: options.codeLine || 0,
        beforeState: clone(beforeState),
        state: clone(state),
        action: actionValue,
        motions: (options.motions || []).map((motion, index) => ({
          id: `${id}:motion:${index}`,
          kind: motion.kind || "move",
          objectId: motion.objectId,
          from: motion.from,
          to: motion.to,
          label: motion.label || options.title || atom
        })),
        delta: clone(options.delta || { movedRecordIds: [], changedSlotIds: [], changedFieldIds: [] })
      });
    };
  }

  function recordRefs(array, indices) {
    return indices.filter(index => index >= 0 && index < array.length).map(index => array[index].id);
  }

  function slotRefs(indices, kind = "main") {
    return indices.filter(index => index >= 0).map(index => kind === "temp" ? tempSlot(index) : mainSlot(index));
  }

  function rangeIndices(low, high) {
    return Array.from({ length: Math.max(0, high - low + 1) }, (_, offset) => low + offset);
  }

  function buildQuickSteps(input) {
    const values = parseValues(input);
    const state = {
      mode: "quick",
      phase: "ready",
      array: makeRecords(values),
      temp: [],
      activeRange: null,
      pendingRanges: [{ low: 0, high: values.length - 1, depth: 0 }],
      settledIndices: [],
      pivotIndex: null,
      pivotId: null,
      boundaryIndex: null,
      scanIndex: null,
      comparison: null,
      lastSwap: [],
      complete: false
    };
    const steps = [];
    const write = writeFactory("quick", steps);
    write("initialize", null, state, action(
      "观察完整数组与唯一待处理区间。",
      { recordIds: state.array.map(record => record.id), rangeIds: [rangeId(0, values.length - 1)] },
      "快速排序只会在当前区间内部划分；区间外已经确定的位置保持不动。",
      { rangeIds: [rangeId(0, values.length - 1)], fieldIds: ["pending-ranges"] },
      "从整个数组开始，准备选取右端元素作为枢轴。",
      { rangeIds: [rangeId(0, values.length - 1)] }
    ), { title: "建立分区任务", formula: `[0, ${values.length - 1}]`, codeLine: 1 });

    const stack = [{ low: 0, high: values.length - 1, depth: 0 }];
    while (stack.length) {
      const range = stack.pop();
      state.pendingRanges = clone(stack);
      const { low, high, depth } = range;
      if (low >= high) {
        const before = clone(state);
        if (!state.settledIndices.includes(low)) state.settledIndices.push(low);
        state.activeRange = { low, high, depth };
        state.phase = "settle-single";
        write("settle-single", before, state, action(
          `观察单元素区间 A[${low}..${high}]。`,
          { recordIds: recordRefs(state.array, [low]), slotIds: [mainSlot(low)], rangeIds: [rangeId(low, high)] },
          "区间长度不超过 1，不需要比较或交换。",
          { rangeIds: [rangeId(low, high)] },
          `下标 ${low} 的元素位置已经确定。`,
          { recordIds: recordRefs(state.array, [low]), fieldIds: ["settled"] }
        ), { title: "单元素区间直接结束", formula: `low = high = ${low}`, codeLine: 2 });
        continue;
      }

      let before = clone(state);
      state.activeRange = { low, high, depth };
      state.phase = "select-pivot";
      state.pivotIndex = high;
      state.pivotId = state.array[high].id;
      state.boundaryIndex = low - 1;
      state.scanIndex = low;
      state.comparison = null;
      state.lastSwap = [];
      write("select-pivot", before, state, action(
        `定位活动区间 A[${low}..${high}] 和最右端记录。`,
        { rangeIds: [rangeId(low, high)], recordIds: [state.pivotId], slotIds: [mainSlot(high)] },
        `本实验固定使用 A[${high}] = ${state.array[high].key} 作枢轴，边界 i 从 ${low - 1} 开始。`,
        { recordIds: [state.pivotId], fieldIds: ["pivot", "boundary"] },
        "枢轴暂留右端；j 将从左到右扫描其余记录。",
        { rangeIds: [rangeId(low, high)], fieldIds: ["scan", "boundary"] }
      ), { title: "选择右端枢轴", formula: `pivot = ${state.array[high].key}, i = ${low - 1}`, codeLine: 3 });

      let boundary = low - 1;
      for (let scan = low; scan < high; scan += 1) {
        before = clone(state);
        state.phase = "compare";
        state.scanIndex = scan;
        state.boundaryIndex = boundary;
        const pivot = state.array[high];
        const current = state.array[scan];
        const takeLeft = current.key <= pivot.key;
        state.comparison = { leftId: current.id, rightId: pivot.id, relation: takeLeft ? "<=" : ">", takeLeft };
        write("quick-compare", before, state, action(
          `同时观察扫描记录 ${current.key}、枢轴 ${pivot.key} 和左区边界 i=${boundary}。`,
          { recordIds: [current.id, pivot.id], slotIds: [mainSlot(scan), mainSlot(high)], fieldIds: ["boundary", "scan"] },
          `${current.key} ${takeLeft ? "≤" : ">"} ${pivot.key}，因此它${takeLeft ? "应进入不大于枢轴的左区" : "暂时留在右区"}。`,
          { recordIds: [current.id, pivot.id], fieldIds: ["comparison"] },
          takeLeft ? "边界先右移一格，再把当前记录放入左区末尾。" : "边界不动，只把扫描指针继续右移。",
          { recordIds: [current.id], fieldIds: [takeLeft ? "boundary" : "scan"] }
        ), { title: "扫描并比较", formula: `${current.key} ${takeLeft ? "≤" : ">"} pivot ${pivot.key}`, codeLine: 5 });

        before = clone(state);
        if (takeLeft) {
          boundary += 1;
          const leftRecord = state.array[boundary];
          const rightRecord = state.array[scan];
          state.boundaryIndex = boundary;
          state.lastSwap = [boundary, scan];
          const motions = [];
          if (boundary !== scan) {
            state.array[boundary] = rightRecord;
            state.array[scan] = leftRecord;
            motions.push(
              { kind: "swap", objectId: rightRecord.id, from: mainSlot(scan), to: mainSlot(boundary), label: "进入左区" },
              { kind: "swap", objectId: leftRecord.id, from: mainSlot(boundary), to: mainSlot(scan), label: "交换到扫描位" }
            );
          }
          state.phase = "place-left";
          write("quick-place-left", before, state, action(
            `观察 i=${boundary} 与 j=${scan} 对应的两个数组格。`,
            { slotIds: slotRefs([boundary, scan]), recordIds: [leftRecord.id, rightRecord.id] },
            boundary === scan ? "边界正好追上扫描位置，不需要真实交换。" : "当前记录属于左区，但位于边界之外，需要与 A[i] 交换。",
            { fieldIds: ["boundary", "scan"], recordIds: [rightRecord.id] },
            boundary === scan ? `${rightRecord.key} 已处在左区末尾，保持原位。` : `${rightRecord.key} 与 ${leftRecord.key} 沿数组格交换，左区扩大一格。`,
            { slotIds: slotRefs([boundary, scan]), recordIds: [leftRecord.id, rightRecord.id], rangeIds: [rangeId(low, boundary)] }
          ), {
            title: boundary === scan ? "扩大左区" : "交换进左区",
            formula: `i = ${boundary}, j = ${scan}`,
            codeLine: 7,
            motions,
            delta: { movedRecordIds: motions.map(motion => motion.objectId), changedSlotIds: slotRefs([boundary, scan]), changedFieldIds: ["boundary"] }
          });
        } else {
          state.phase = "keep-right";
          state.lastSwap = [];
          write("quick-keep-right", before, state, action(
            `确认 A[${scan}] = ${state.array[scan].key} 位于扫描位置。`,
            { recordIds: [state.array[scan].id], slotIds: [mainSlot(scan)] },
            "它大于枢轴，不属于当前左区。",
            { recordIds: [state.array[scan].id, state.pivotId] },
            "数组不变，j 继续向右；不大于枢轴的区间仍保持完整。",
            { fieldIds: ["scan", "boundary"], rangeIds: boundary >= low ? [rangeId(low, boundary)] : [] }
          ), { title: "保留在右区", formula: `i 仍为 ${boundary}`, codeLine: 5 });
        }
      }

      const pivotTarget = boundary + 1;
      before = clone(state);
      const pivotRecord = state.array[high];
      const displaced = state.array[pivotTarget];
      const motions = [];
      if (pivotTarget !== high) {
        state.array[pivotTarget] = pivotRecord;
        state.array[high] = displaced;
        motions.push(
          { kind: "swap", objectId: pivotRecord.id, from: mainSlot(high), to: mainSlot(pivotTarget), label: "枢轴归位" },
          { kind: "swap", objectId: displaced.id, from: mainSlot(pivotTarget), to: mainSlot(high), label: "让出枢轴位" }
        );
      }
      state.phase = "place-pivot";
      state.pivotIndex = pivotTarget;
      state.pivotId = pivotRecord.id;
      state.scanIndex = null;
      state.boundaryIndex = boundary;
      state.lastSwap = [pivotTarget, high];
      if (!state.settledIndices.includes(pivotTarget)) state.settledIndices.push(pivotTarget);
      const classifiedRangeIds = [];
      if (boundary >= low) classifiedRangeIds.push(rangeId(low, boundary));
      if (boundary + 1 <= high - 1) classifiedRangeIds.push(rangeId(boundary + 1, high - 1));
      write("quick-place-pivot", before, state, action(
        `观察枢轴 ${pivotRecord.key} 和左区后的第一个位置 ${pivotTarget}。`,
        { recordIds: [pivotRecord.id, displaced.id], slotIds: slotRefs([pivotTarget, high]) },
        "扫描结束后，左区元素都不大于枢轴，右侧已扫描元素都大于枢轴。",
        { rangeIds: classifiedRangeIds },
        pivotTarget === high ? "枢轴已在正确位置，不移动。" : `枢轴从 ${high} 号格移动到 ${pivotTarget} 号格，最终位置确定。`,
        { recordIds: [pivotRecord.id], slotIds: [mainSlot(pivotTarget)], fieldIds: ["settled"] }
      ), {
        title: "枢轴归位",
        formula: `p = i + 1 = ${pivotTarget}`,
        codeLine: 9,
        motions,
        delta: { movedRecordIds: motions.map(motion => motion.objectId), changedSlotIds: slotRefs([pivotTarget, high]), changedFieldIds: ["settled"] }
      });

      const right = { low: pivotTarget + 1, high, depth: depth + 1 };
      const left = { low, high: pivotTarget - 1, depth: depth + 1 };
      if (right.low <= right.high) stack.push(right);
      if (left.low <= left.high) stack.push(left);
      state.pendingRanges = clone(stack);
    }

    const before = clone(state);
    state.phase = "complete";
    state.activeRange = null;
    state.pendingRanges = [];
    state.pivotIndex = null;
    state.pivotId = null;
    state.boundaryIndex = null;
    state.scanIndex = null;
    state.settledIndices = state.array.map((_, index) => index);
    state.complete = true;
    write("complete", before, state, action(
      "从左到右检查全部记录。",
      { recordIds: state.array.map(record => record.id), slotIds: state.array.map((_, index) => mainSlot(index)) },
      "所有递归区间都已缩小到空区间或单元素区间。",
      { fieldIds: ["pending-ranges", "settled"] },
      `得到非降序列：${state.array.map(record => record.key).join("，")}。`,
      { recordIds: state.array.map(record => record.id), fieldIds: ["complete"] }
    ), { title: "快速排序完成", formula: "所有枢轴位置确定", codeLine: 10 });
    return { mode: "quick", input: values, records: makeRecords(values), steps };
  }

  function buildMergeSteps(input) {
    const values = parseValues(input);
    const state = {
      mode: "merge",
      phase: "ready",
      array: makeRecords(values),
      temp: Array(values.length).fill(null),
      activeRange: null,
      callStack: [],
      sortedRanges: [],
      leftRange: null,
      rightRange: null,
      leftIndex: null,
      rightIndex: null,
      tempIndex: null,
      writeIndex: null,
      comparison: null,
      complete: false
    };
    const steps = [];
    const write = writeFactory("merge", steps);
    write("initialize", null, state, action(
      "观察完整主数组，临时数组目前为空。",
      { recordIds: state.array.map(record => record.id), slotIds: state.array.map((_, index) => mainSlot(index)) },
      "归并排序先递归拆分区间，再按从小到大的顺序合并相邻有序段。",
      { rangeIds: [rangeId(0, values.length - 1)], fieldIds: ["call-stack"] },
      "从整个区间开始建立分治任务。",
      { rangeIds: [rangeId(0, values.length - 1)] }
    ), { title: "建立分治任务", formula: `[0, ${values.length - 1}]`, codeLine: 1 });

    function sort(low, high, depth) {
      state.callStack.push({ low, high, depth });
      state.activeRange = { low, high, depth };
      if (low === high) {
        const before = clone(state);
        state.phase = "settle-single";
        state.sortedRanges.push({ low, high });
        write("merge-single", before, state, action(
          `观察单元素区间 A[${low}..${high}]。`,
          { recordIds: recordRefs(state.array, [low]), slotIds: [mainSlot(low)], rangeIds: [rangeId(low, high)] },
          "单个记录天然有序，是递归拆分的终点。",
          { rangeIds: [rangeId(low, high)] },
          "返回上一层，等待与相邻有序段归并。",
          { fieldIds: ["call-stack"], rangeIds: [rangeId(low, high)] }
        ), { title: "单元素区间有序", formula: `low = high = ${low}`, codeLine: 2 });
        state.callStack.pop();
        return;
      }

      const mid = Math.floor((low + high) / 2);
      let before = clone(state);
      state.phase = "split";
      state.leftRange = { low, high: mid };
      state.rightRange = { low: mid + 1, high };
      write("merge-split", before, state, action(
        `定位活动区间 A[${low}..${high}] 的中点 ${mid}。`,
        { rangeIds: [rangeId(low, high)], slotIds: [mainSlot(mid), mainSlot(mid + 1)] },
        `按 mid=floor((${low}+${high})/2) 分为两个不重叠子区间。`,
        { fieldIds: ["mid"], rangeIds: [rangeId(low, mid), rangeId(mid + 1, high)] },
        `先递归处理 [${low},${mid}]，再处理 [${mid + 1},${high}]。`,
        { rangeIds: [rangeId(low, mid), rangeId(mid + 1, high)], fieldIds: ["call-stack"] }
      ), { title: "拆分活动区间", formula: `[${low},${mid}] + [${mid + 1},${high}]`, codeLine: 3 });

      sort(low, mid, depth + 1);
      sort(mid + 1, high, depth + 1);

      before = clone(state);
      state.phase = "merge-ready";
      state.activeRange = { low, high, depth };
      state.leftRange = { low, high: mid };
      state.rightRange = { low: mid + 1, high };
      state.leftIndex = low;
      state.rightIndex = mid + 1;
      state.tempIndex = 0;
      state.writeIndex = null;
      state.temp = Array(values.length).fill(null);
      state.comparison = null;
      write("merge-ready", before, state, action(
        `观察相邻有序段 [${low},${mid}] 与 [${mid + 1},${high}]。`,
        { rangeIds: [rangeId(low, mid), rangeId(mid + 1, high)], recordIds: recordRefs(state.array, rangeIndices(low, high)) },
        "只有两个子区间都已分别有序，才可以用双指针线性归并。",
        { fieldIds: ["left-pointer", "right-pointer"] },
        "左右游标指向各自首项，临时数组从 0 号格开始接收较小记录。",
        { slotIds: [mainSlot(low), mainSlot(mid + 1), tempSlot(0)], fieldIds: ["temp-pointer"] }
      ), { title: "准备归并相邻有序段", formula: `L=[${low},${mid}], R=[${mid + 1},${high}]`, codeLine: 5 });

      const merged = [];
      let left = low;
      let right = mid + 1;
      while (left <= mid && right <= high) {
        before = clone(state);
        state.phase = "merge-compare";
        state.leftIndex = left;
        state.rightIndex = right;
        state.tempIndex = merged.length;
        const leftRecord = state.array[left];
        const rightRecord = state.array[right];
        const chooseLeft = leftRecord.key <= rightRecord.key;
        state.comparison = { leftId: leftRecord.id, rightId: rightRecord.id, chooseLeft };
        write("merge-compare", before, state, action(
          `同时观察左段首项 ${leftRecord.key} 与右段首项 ${rightRecord.key}。`,
          { recordIds: [leftRecord.id, rightRecord.id], slotIds: [mainSlot(left), mainSlot(right)] },
          `${leftRecord.key} ${chooseLeft ? "≤" : ">"} ${rightRecord.key}，选择${chooseLeft ? "左段" : "右段"}记录。`,
          { recordIds: [leftRecord.id, rightRecord.id], fieldIds: ["comparison"] },
          `把 ${chooseLeft ? leftRecord.key : rightRecord.key} 复制到临时数组第 ${merged.length} 格。`,
          { recordIds: [chooseLeft ? leftRecord.id : rightRecord.id], slotIds: [tempSlot(merged.length)] }
        ), { title: "比较两个段首", formula: `${leftRecord.key} ${chooseLeft ? "≤" : ">"} ${rightRecord.key}`, codeLine: 7 });

        before = clone(state);
        const chosenIndex = chooseLeft ? left : right;
        const chosen = state.array[chosenIndex];
        merged.push(chosen);
        state.temp[merged.length - 1] = chosen;
        if (chooseLeft) left += 1; else right += 1;
        state.leftIndex = left <= mid ? left : null;
        state.rightIndex = right <= high ? right : null;
        state.tempIndex = merged.length;
        state.phase = "merge-copy";
        write("merge-copy", before, state, action(
          `定位被选中的记录 ${chosen.key} 与临时数组空位 ${merged.length - 1}。`,
          { recordIds: [chosen.id], slotIds: [mainSlot(chosenIndex), tempSlot(merged.length - 1)] },
          "临时数组只追加当前两段中最小的未处理记录，因此已写前缀保持有序。",
          { rangeIds: [rangeId(0, merged.length - 1)], fieldIds: ["temp-pointer"] },
          `${chosen.key} 从主数组复制到临时数组；对应来源游标前进一步。`,
          { recordIds: [chosen.id], slotIds: [tempSlot(merged.length - 1)], fieldIds: [chooseLeft ? "left-pointer" : "right-pointer"] }
        ), {
          title: "复制较小记录",
          formula: `temp[${merged.length - 1}] = ${chosen.key}`,
          codeLine: 8,
          motions: [{ kind: "copy", objectId: chosen.id, from: mainSlot(chosenIndex), to: tempSlot(merged.length - 1), label: "复制到临时数组" }],
          delta: { movedRecordIds: [chosen.id], changedSlotIds: [tempSlot(merged.length - 1)], changedFieldIds: [chooseLeft ? "left-pointer" : "right-pointer"] }
        });
      }

      while (left <= mid || right <= high) {
        before = clone(state);
        const fromLeft = left <= mid;
        const chosenIndex = fromLeft ? left : right;
        const chosen = state.array[chosenIndex];
        merged.push(chosen);
        state.temp[merged.length - 1] = chosen;
        if (fromLeft) left += 1; else right += 1;
        state.leftIndex = left <= mid ? left : null;
        state.rightIndex = right <= high ? right : null;
        state.tempIndex = merged.length;
        state.phase = "merge-drain";
        write("merge-drain", before, state, action(
          `观察${fromLeft ? "左" : "右"}段尚未处理的首项 ${chosen.key}。`,
          { recordIds: [chosen.id], slotIds: [mainSlot(chosenIndex)] },
          `另一段已经耗尽，剩余段本身有序，不再需要跨段比较。`,
          { fieldIds: [fromLeft ? "right-pointer" : "left-pointer"] },
          `${chosen.key} 直接追加到临时数组第 ${merged.length - 1} 格。`,
          { recordIds: [chosen.id], slotIds: [tempSlot(merged.length - 1)] }
        ), {
          title: "收集剩余记录",
          formula: `temp[${merged.length - 1}] = ${chosen.key}`,
          codeLine: 10,
          motions: [{ kind: "copy", objectId: chosen.id, from: mainSlot(chosenIndex), to: tempSlot(merged.length - 1), label: "收集剩余项" }],
          delta: { movedRecordIds: [chosen.id], changedSlotIds: [tempSlot(merged.length - 1)], changedFieldIds: [fromLeft ? "left-pointer" : "right-pointer"] }
        });
      }

      for (let offset = 0; offset < merged.length; offset += 1) {
        before = clone(state);
        const target = low + offset;
        const chosen = merged[offset];
        state.array[target] = chosen;
        state.temp[offset] = null;
        state.phase = "merge-writeback";
        state.writeIndex = target;
        state.tempIndex = offset;
        write("merge-writeback", before, state, action(
          `定位临时数组第 ${offset} 格与主数组 A[${target}]。`,
          { recordIds: [chosen.id], slotIds: [tempSlot(offset), mainSlot(target)] },
          "临时数组已按非降序排列，应从区间左端依次覆盖原位置。",
          { rangeIds: [rangeId(low, high)], fieldIds: ["write-pointer"] },
          `${chosen.key} 写回 A[${target}]；已写回前缀的位置和相对次序确定。`,
          { recordIds: [chosen.id], slotIds: [mainSlot(target)], rangeIds: [rangeId(low, target)] }
        ), {
          title: "写回主数组",
          formula: `A[${target}] = temp[${offset}] = ${chosen.key}`,
          codeLine: 11,
          motions: [{ kind: "writeback", objectId: chosen.id, from: tempSlot(offset), to: mainSlot(target), label: "写回主数组" }],
          delta: { movedRecordIds: [chosen.id], changedSlotIds: [mainSlot(target), tempSlot(offset)], changedFieldIds: ["write-pointer"] }
        });
      }

      before = clone(state);
      state.phase = "merge-complete";
      state.sortedRanges = state.sortedRanges.filter(item => item.high < low || item.low > high);
      state.sortedRanges.push({ low, high });
      state.leftIndex = null;
      state.rightIndex = null;
      state.tempIndex = null;
      state.writeIndex = null;
      state.comparison = null;
      write("merge-complete", before, state, action(
        `检查写回后的区间 A[${low}..${high}]。`,
        { recordIds: recordRefs(state.array, rangeIndices(low, high)), rangeIds: [rangeId(low, high)] },
        "每次取两段未处理首项的较小者，且相等时先取左段，因此区间非降且稳定。",
        { fieldIds: ["stable"], rangeIds: [rangeId(low, high)] },
        `区间 [${low},${high}] 归并完成，返回上一层。`,
        { rangeIds: [rangeId(low, high)], fieldIds: ["call-stack"] }
      ), { title: "当前区间归并完成", formula: `[${low},${high}] 已有序`, codeLine: 12 });
      state.callStack.pop();
    }

    sort(0, values.length - 1, 0);
    const before = clone(state);
    state.phase = "complete";
    state.activeRange = null;
    state.callStack = [];
    state.leftRange = null;
    state.rightRange = null;
    state.sortedRanges = [{ low: 0, high: values.length - 1 }];
    state.complete = true;
    write("complete", before, state, action(
      "从左到右检查完整主数组。",
      { recordIds: state.array.map(record => record.id), slotIds: state.array.map((_, index) => mainSlot(index)) },
      "最外层左右子区间已经有序并完成最后一次稳定归并。",
      { rangeIds: [rangeId(0, values.length - 1)], fieldIds: ["stable"] },
      `得到非降序列：${state.array.map(record => record.key).join("，")}。`,
      { recordIds: state.array.map(record => record.id), fieldIds: ["complete"] }
    ), { title: "归并排序完成", formula: "完整区间有序", codeLine: 13 });
    return { mode: "merge", input: values, records: makeRecords(values), steps };
  }

  function buildSteps(input, mode) {
    assertInput(MODES.includes(mode), `未知排序模式：${mode}`);
    return mode === "quick" ? buildQuickSteps(input) : buildMergeSteps(input);
  }

  return {
    MODES,
    PRESETS,
    MAX_VALUES,
    parseValues,
    buildSteps,
    buildQuickSteps,
    buildMergeSteps,
    mainSlot,
    tempSlot,
    rangeId,
    clone
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/divide-sort-model.js");
