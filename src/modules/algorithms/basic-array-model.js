(function attachBasicArrayModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.BasicArrayModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createBasicArrayModel() {
  "use strict";

  const VISUAL_FAMILY = "array-cursor-range";
  const MAX_VALUES = 12;
  const clone = value => JSON.parse(JSON.stringify(value));
  const recordId = originalIndex => `basic-array:record:${originalIndex}`;
  const positionId = index => `basic-array:position:${index}`;
  const pointerId = name => `basic-array:pointer:${name}`;
  const fieldId = name => `basic-array:field:${name}`;

  const PRESETS = {
    binary: [
      { id: "binary-hit", label: "命中：两次收缩后找到目标", values: "3, 8, 12, 17, 23, 31, 42, 56, 68", target: 56 },
      { id: "binary-miss", label: "失败：区间最终变空", values: "2, 6, 11, 19, 27, 35, 48, 63", target: 30 },
      { id: "binary-duplicate", label: "重复值：普通折半只保证找到一个", values: "1, 4, 4, 4, 9, 13, 18", target: 4 }
    ],
    insertion: [
      { id: "direct-mixed", label: "直接插入：连续后移", mode: "direct", values: "49, 38, 65, 97, 76, 13, 27" },
      { id: "binary-mixed", label: "折半插入：先定位再后移", mode: "binary", values: "49, 38, 65, 97, 76, 13, 27" },
      { id: "insertion-stable", label: "重复值：检验稳定性", mode: "binary", values: "5, 3, 5, 2, 5, 4" }
    ],
    elementary: [
      { id: "bubble-mixed", label: "冒泡：交换并提前结束", mode: "bubble", values: "49, 38, 65, 97, 76, 13, 27" },
      { id: "bubble-sorted", label: "冒泡：已有序时一趟结束", mode: "bubble", values: "1, 2, 3, 4, 5, 6" },
      { id: "selection-mixed", label: "简单选择：每趟只交换一次", mode: "selection", values: "49, 38, 65, 97, 76, 13, 27" },
      { id: "selection-unstable", label: "简单选择：观察不稳定情形", mode: "selection", values: "5, 5, 3" }
    ]
  };

  function parseValues(input, options = {}) {
    const tokens = String(input ?? "").trim().split(/[\s,，;；]+/).filter(Boolean);
    if (tokens.length < 2 || tokens.length > (options.max || MAX_VALUES)) throw new Error(`请输入 2～${options.max || MAX_VALUES} 个整数。`);
    const values = tokens.map(token => Number(token));
    if (values.some(value => !Number.isInteger(value) || value < -999 || value > 999)) throw new Error("数组只接受 −999～999 的整数。 ");
    if (options.sorted && values.some((value, index) => index > 0 && values[index - 1] > value)) throw new Error("折半查找的输入必须按非递减顺序排列。 ");
    return values;
  }

  function makeRecords(values) {
    return values.map((key, originalIndex) => ({ id: recordId(originalIndex), key, originalIndex }));
  }

  function refs(value = {}) {
    return {
      records: value.records || [],
      positions: value.positions || [],
      pointers: value.pointers || [],
      fields: value.fields || []
    };
  }

  function action(lookText, lookRefs, decisionText, decisionRefs, resultText, resultRefs) {
    return {
      look: { text: lookText, refs: refs(lookRefs) },
      decision: { text: decisionText, refs: refs(decisionRefs) },
      result: { text: resultText, refs: refs(resultRefs) }
    };
  }

  function signature(array) {
    return array.map(item => item ? item.id : null);
  }

  function createRecorder(state, algorithm) {
    const steps = [];
    function write(spec, mutate) {
      const beforeState = clone(state);
      if (mutate) mutate(state);
      const afterState = clone(state);
      const beforeSignature = signature(beforeState.array);
      const afterSignature = signature(afterState.array);
      const changedIndices = afterSignature.map((id, index) => id !== beforeSignature[index] ? index : null).filter(index => index !== null);
      const stepIndex = steps.length;
      steps.push({
        id: `basic-array:${algorithm}:step:${stepIndex}:${spec.atom}`,
        index: stepIndex,
        atom: spec.atom,
        title: spec.title,
        formula: spec.formula || "",
        codeLine: spec.codeLine || 1,
        action: spec.action,
        beforeState,
        state: afterState,
        motions: (spec.motions || []).map((motion, motionIndex) => ({ id: `basic-array:${algorithm}:motion:${stepIndex}:${motionIndex}`, ...motion })),
        delta: {
          changedIndices,
          movedRecordIds: spec.movedRecordIds || [],
          changedFieldIds: spec.changedFieldIds || []
        }
      });
    }
    return { steps, write };
  }

  function baseState(values, algorithm, mode) {
    return {
      algorithm,
      mode,
      array: makeRecords(values),
      original: makeRecords(values),
      pointers: {},
      activeRange: null,
      settledRange: null,
      held: null,
      comparison: null,
      target: null,
      foundIndex: null,
      result: null,
      pass: 0,
      comparisons: 0,
      moves: 0,
      swaps: 0,
      message: ""
    };
  }

  function pointerMotion(name, fromIndex, toIndex, label) {
    if (fromIndex == null || toIndex == null || fromIndex === toIndex) return [];
    return [{ objectId: pointerId(name), from: positionId(fromIndex), to: positionId(toIndex), label }];
  }

  function buildBinary(valuesInput, targetInput) {
    const values = Array.isArray(valuesInput) ? parseValues(valuesInput.join(","), { sorted: true }) : parseValues(valuesInput, { sorted: true });
    const target = Number(targetInput);
    if (!Number.isInteger(target) || target < -999 || target > 999) throw new Error("目标值必须是 −999～999 的整数。 ");
    const state = baseState(values, "binary", "binary");
    state.target = target;
    state.pointers = { low: 0, high: values.length - 1, mid: null };
    state.activeRange = [0, values.length - 1];
    const { steps, write } = createRecorder(state, "binary");

    write({
      atom: "initialize", title: "确认有序数组与初始查找区间", formula: `low=0，high=${values.length - 1}`, codeLine: 1,
      action: action(
        "同时查看完整有序数组、目标值以及 low 与 high。",
        { positions: values.map((_, i) => positionId(i)), pointers: [pointerId("low"), pointerId("high")], fields: [fieldId("target"), fieldId("active-range")] },
        "折半查找要求数组非递减；当前所有可能位置都在闭区间 [low, high] 中。",
        { positions: values.map((_, i) => positionId(i)), fields: [fieldId("sorted-precondition"), fieldId("active-range")] },
        "建立第一个候选区间，尚未排除任何元素。",
        { positions: values.map((_, i) => positionId(i)), pointers: [pointerId("low"), pointerId("high")], fields: [fieldId("active-range")] }
      )
    });

    let low = 0;
    let high = values.length - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const oldMid = state.pointers.mid;
      write({
        atom: "binary-mid", title: "计算当前区间的中点", formula: `mid=⌊(${low}+${high})/2⌋=${mid}`, codeLine: 3,
        action: action(
          "观察 low、high 及两者包围的完整候选区间。",
          { pointers: [pointerId("low"), pointerId("high")], positions: Array.from({ length: high - low + 1 }, (_, k) => positionId(low + k)), fields: [fieldId("active-range")] },
          "中点使用下取整；下一次比较只读取 A[mid]。",
          { pointers: [pointerId("low"), pointerId("high")], positions: [positionId(mid)], fields: [fieldId("mid-formula")] },
          `mid 指向下标 ${mid}，值为 ${values[mid]}。`,
          { pointers: [pointerId("mid")], records: [state.array[mid].id], positions: [positionId(mid)] }
        ),
        motions: pointerMotion("mid", oldMid, mid, "中点指针移动"), changedFieldIds: ["pointers.mid"]
      }, current => { current.pointers.mid = mid; current.comparison = null; current.message = `准备比较 ${target} 与 A[${mid}]=${values[mid]}。`; });

      const relation = target === values[mid] ? "=" : target < values[mid] ? "<" : ">";
      write({
        atom: "binary-compare", title: "比较目标值与中间元素", formula: `${target} ${relation} ${values[mid]}`, codeLine: 4,
        action: action(
          `只读取目标值 ${target} 与 A[${mid}]=${values[mid]}。`,
          { records: [state.array[mid].id], positions: [positionId(mid)], pointers: [pointerId("mid")], fields: [fieldId("target")] },
          relation === "=" ? "两值相等，当前下标就是一个合法命中位置。" : relation === "<" ? "目标更小；由于数组有序，mid 及其右侧都不可能包含目标。" : "目标更大；由于数组有序，mid 及其左侧都不可能包含目标。",
          { records: [state.array[mid].id], fields: [fieldId("comparison"), fieldId("sorted-precondition")] },
          relation === "=" ? `记录命中下标 ${mid}，查找结束。` : relation === "<" ? `下一候选区间只能是 [${low}, ${mid - 1}]。` : `下一候选区间只能是 [${mid + 1}, ${high}]。`,
          { positions: [positionId(mid)], fields: [fieldId(relation === "=" ? "found" : "discard-half"), fieldId("active-range")] }
        ), changedFieldIds: ["comparison", "comparisons"]
      }, current => { current.comparison = { left: target, right: values[mid], relation, index: mid }; current.comparisons += 1; });

      if (relation === "=") {
        write({
          atom: "binary-found", title: "返回命中的数组下标", formula: `return ${mid}`, codeLine: 5,
          action: action(
            "确认 mid 指向的记录和目标值相等。",
            { records: [state.array[mid].id], positions: [positionId(mid)], pointers: [pointerId("mid")], fields: [fieldId("target")] },
            "普通折半查找只要求返回一个相等位置；存在重复值时不保证最左或最右。",
            { positions: [positionId(mid)], fields: [fieldId("duplicate-boundary")] },
            `保存 foundIndex=${mid}，停止继续收缩区间。`,
            { positions: [positionId(mid)], fields: [fieldId("found"), fieldId("result")] }
          ), changedFieldIds: ["foundIndex", "result"]
        }, current => { current.foundIndex = mid; current.result = mid; current.message = `找到目标 ${target}，下标为 ${mid}。`; });
        break;
      }

      const oldLow = low;
      const oldHigh = high;
      if (relation === "<") high = mid - 1;
      else low = mid + 1;
      write({
        atom: "binary-shrink", title: "排除不可能的一半", formula: relation === "<" ? `high←${mid - 1}` : `low←${mid + 1}`, codeLine: relation === "<" ? 6 : 7,
        action: action(
          "回看刚才的中间元素、比较方向和原候选区间。",
          { positions: [positionId(mid)], pointers: [pointerId("mid")], fields: [fieldId("comparison"), fieldId("active-range")] },
          relation === "<" ? "目标更小，因此只保留中点左侧；被删去半区中的值都不小于 A[mid]。" : "目标更大，因此只保留中点右侧；被删去半区中的值都不大于 A[mid]。",
          { positions: Array.from({ length: oldHigh - oldLow + 1 }, (_, k) => positionId(oldLow + k)), fields: [fieldId("sorted-precondition"), fieldId("discard-half")] },
          low <= high ? `low/high 移到新区间 [${low}, ${high}]。` : "low 已越过 high，候选区间变空。",
          { pointers: [pointerId("low"), pointerId("high")], fields: [fieldId("active-range")] }
        ),
        motions: [...pointerMotion("low", oldLow, low, "low 向右收缩"), ...pointerMotion("high", oldHigh, high, "high 向左收缩")], changedFieldIds: ["pointers", "activeRange"]
      }, current => { current.pointers.low = low; current.pointers.high = high; current.activeRange = low <= high ? [low, high] : null; current.message = low <= high ? `候选区间缩为 [${low}, ${high}]。` : "候选区间已经为空。"; });
    }

    if (state.result == null) {
      write({
        atom: "binary-not-found", title: "候选区间为空，判定查找失败", formula: `low=${low}>high=${high}`, codeLine: 8,
        action: action(
          "观察已经交错的 low/high，以及完整数组仍然保留的上下文。",
          { pointers: [pointerId("low"), pointerId("high")], positions: values.map((_, i) => positionId(i)), fields: [fieldId("active-range")] },
          "不变量保证所有可能位置原本都在 [low, high]；区间为空意味着没有遗漏候选。",
          { fields: [fieldId("binary-invariant"), fieldId("empty-range")] },
          "返回 −1 表示目标值不存在。",
          { fields: [fieldId("not-found"), fieldId("result")] }
        ), changedFieldIds: ["foundIndex", "result"]
      }, current => { current.foundIndex = -1; current.result = -1; current.message = `数组中不存在 ${target}。`; });
    }

    return { visualFamily: VISUAL_FAMILY, algorithm: "binary", input: values, target, steps, finalState: clone(state) };
  }

  function buildInsertion(valuesInput, mode = "direct") {
    if (!["direct", "binary"].includes(mode)) throw new Error("插入排序模式只能是 direct 或 binary。 ");
    const values = Array.isArray(valuesInput) ? parseValues(valuesInput.join(","), { max: 10 }) : parseValues(valuesInput, { max: 10 });
    const state = baseState(values, "insertion", mode);
    state.settledRange = [0, 0];
    const { steps, write } = createRecorder(state, `insertion-${mode}`);

    write({ atom: "initialize", title: "把首元素视为初始有序区", formula: "有序区=[0,0]", codeLine: 1,
      action: action(
        "观察完整数组，首元素属于有序区，其余元素仍在待插区。",
        { positions: values.map((_, i) => positionId(i)), fields: [fieldId("sorted-prefix"), fieldId("unsorted-suffix")] },
        "单个元素天然有序；之后每趟把待插元素放进已有有序前缀。",
        { positions: [positionId(0)], fields: [fieldId("insertion-invariant")] },
        "建立长度为 1 的有序前缀。",
        { positions: [positionId(0)], fields: [fieldId("sorted-prefix")] }
      )
    });

    for (let i = 1; i < state.array.length; i += 1) {
      const held = state.array[i];
      write({ atom: "take-key", title: "取出本趟待插记录", formula: `key←A[${i}]=${held.key}`, codeLine: 2,
        action: action(
          `观察有序区 [0,${i - 1}] 和待插位置 ${i}。`,
          { positions: Array.from({ length: i + 1 }, (_, k) => positionId(k)), records: [held.id], fields: [fieldId("sorted-prefix")] },
          "先把整条记录暂存，后移时才能保持其关键字与原始身份不丢失。",
          { records: [held.id], fields: [fieldId("stable-record"), fieldId("holding")] },
          `记录 ${held.key} 离开 A[${i}]，进入暂存位。`,
          { records: [held.id], positions: [positionId(i)], fields: [fieldId("holding")] }
        ), motions: [{ objectId: held.id, from: positionId(i), to: fieldId("holding"), label: "取出待插记录" }], movedRecordIds: [held.id], changedFieldIds: ["held", "array"]
      }, current => { current.held = clone(held); current.array[i] = null; current.pointers = { i, j: i - 1, low: 0, high: i - 1, mid: null }; current.activeRange = [0, i - 1]; current.message = `暂存 ${held.key}，准备在前 ${i} 项中定位。`; });

      let insertAt = i;
      if (mode === "direct") {
        let j = i - 1;
        while (j >= 0) {
          const compared = state.array[j];
          write({ atom: "direct-compare", title: "从有序区右端向左比较", formula: `${compared.key} ${compared.key > held.key ? ">" : "≤"} ${held.key}`, codeLine: 3,
            action: action(
              `比较 A[${j}]=${compared.key} 与暂存关键字 ${held.key}。`,
              { records: [compared.id, held.id], positions: [positionId(j)], pointers: [pointerId("j")], fields: [fieldId("holding")] },
              compared.key > held.key ? "前一记录更大，必须右移一格，为待插记录继续让位。" : "前一记录不大于待插记录；插在它后面可保持有序，并让相等记录维持原先次序。",
              { records: [compared.id, held.id], fields: [fieldId("comparison"), fieldId("stability-rule")] },
              compared.key > held.key ? `把 ${compared.key} 从 A[${j}] 移到 A[${j + 1}]。` : `确定插入位置为 ${j + 1}。`,
              { records: [compared.id, held.id], positions: [positionId(j), positionId(j + 1)], fields: [fieldId(compared.key > held.key ? "shift" : "insert-position")] }
            ), changedFieldIds: ["comparison", "comparisons"]
          }, current => { current.comparison = { left: compared.key, right: held.key, relation: compared.key > held.key ? ">" : "≤", index: j }; current.comparisons += 1; });
          if (compared.key <= held.key) { insertAt = j + 1; break; }
          write({ atom: "shift-right", title: "较大记录右移一格", formula: `A[${j + 1}]←A[${j}]`, codeLine: 4,
            action: action(
              `锁定记录 ${compared.key} 的原位置 ${j} 和右侧空位 ${j + 1}。`,
              { records: [compared.id], positions: [positionId(j), positionId(j + 1)], fields: [fieldId("holding")] },
              "该记录大于 key，右移后仍不会破坏它与右侧已移动记录的相对大小。",
              { records: [compared.id, held.id], fields: [fieldId("insertion-invariant")] },
              `记录 ${compared.key} 真实移动到下标 ${j + 1}，空位向左移动。`,
              { records: [compared.id], positions: [positionId(j + 1)], fields: [fieldId("shift")] }
            ), motions: [{ objectId: compared.id, from: positionId(j), to: positionId(j + 1), label: "较大记录右移" }], movedRecordIds: [compared.id], changedFieldIds: ["array", "pointers.j", "moves"]
          }, current => { current.array[j + 1] = current.array[j]; current.array[j] = null; current.pointers.j = j - 1; current.moves += 1; });
          j -= 1;
          insertAt = j + 1;
        }
      } else {
        let low = 0;
        let high = i - 1;
        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          const compared = state.array[mid];
          const oldMid = state.pointers.mid;
          write({ atom: "binary-insert-compare", title: "在有序区内折半定位", formula: `${held.key} ${held.key < compared.key ? "<" : "≥"} A[${mid}]=${compared.key}`, codeLine: 3,
            action: action(
              `观察查找区间 [${low},${high}]、中点 ${mid} 和暂存记录 ${held.key}。`,
              { positions: Array.from({ length: high - low + 1 }, (_, k) => positionId(low + k)), records: [compared.id, held.id], pointers: [pointerId("low"), pointerId("high"), pointerId("mid")], fields: [fieldId("holding")] },
              held.key < compared.key ? "key 更小，插入位置只可能在 mid 或其左侧。" : "key 不小于中间记录，为保持稳定性，应继续到 mid 右侧寻找相等记录之后的位置。",
              { records: [compared.id, held.id], fields: [fieldId("comparison"), fieldId("stability-rule")] },
              held.key < compared.key ? `high 移到 ${mid - 1}。` : `low 移到 ${mid + 1}。`,
              { pointers: [pointerId("low"), pointerId("high")], fields: [fieldId("active-range")] }
            ), motions: pointerMotion("mid", oldMid, mid, "折半中点移动"), changedFieldIds: ["pointers", "activeRange", "comparisons"]
          }, current => {
            current.pointers.mid = mid;
            current.comparisons += 1;
            if (held.key < compared.key) high = mid - 1; else low = mid + 1;
            current.pointers.low = low; current.pointers.high = high;
            current.activeRange = low <= high ? [low, high] : null;
          });
        }
        insertAt = low;
        write({ atom: "binary-insert-position", title: "折半定位结束", formula: `insertAt=${insertAt}`, codeLine: 4,
          action: action(
            "观察已经交错的 low/high 和暂存记录。",
            { pointers: [pointerId("low"), pointerId("high")], records: [held.id], fields: [fieldId("empty-range")] },
            "low 是第一个严格大于 key 的位置；相等记录全部留在它左侧，因此插入仍然稳定。",
            { records: [held.id], positions: [positionId(insertAt)], fields: [fieldId("stability-rule"), fieldId("insert-position")] },
            `固定插入位置 ${insertAt}，接下来只做整体后移。`,
            { positions: [positionId(insertAt)], fields: [fieldId("insert-position")] }
          ), changedFieldIds: ["insertAt"]
        }, current => { current.pointers.insertAt = insertAt; });
        for (let j = i - 1; j >= insertAt; j -= 1) {
          const moved = state.array[j];
          write({ atom: "shift-right", title: "为插入位置整体后移", formula: `A[${j + 1}]←A[${j}]`, codeLine: 5,
            action: action(
              `观察记录 ${moved.key}、当前位置 ${j} 和右侧空位 ${j + 1}。`,
              { records: [moved.id], positions: [positionId(j), positionId(j + 1)], fields: [fieldId("insert-position")] },
              "折半查找只减少比较次数，数组存储仍要求逐项搬移腾出空位。",
              { fields: [fieldId("binary-vs-move"), fieldId("insertion-invariant")] },
              `记录 ${moved.key} 从 ${j} 移到 ${j + 1}。`,
              { records: [moved.id], positions: [positionId(j + 1)], fields: [fieldId("shift")] }
            ), motions: [{ objectId: moved.id, from: positionId(j), to: positionId(j + 1), label: "记录右移" }], movedRecordIds: [moved.id], changedFieldIds: ["array", "moves"]
          }, current => { current.array[j + 1] = current.array[j]; current.array[j] = null; current.moves += 1; });
        }
      }

      write({ atom: "insert-key", title: "把暂存记录写入空位", formula: `A[${insertAt}]←key`, codeLine: mode === "direct" ? 5 : 6,
        action: action(
          `同时观察暂存记录 ${held.key}、空位 ${insertAt} 和已右移区间。`,
          { records: [held.id], positions: [positionId(insertAt)], fields: [fieldId("holding"), fieldId("insert-position")] },
          `空位左侧均 ≤ ${held.key}，右侧均 > ${held.key}；写入后前 ${i + 1} 项有序。`,
          { positions: Array.from({ length: i + 1 }, (_, k) => positionId(k)), fields: [fieldId("insertion-invariant")] },
          `记录 ${held.key} 从暂存位移动到 A[${insertAt}]，有序区扩展到 [0,${i}]。`,
          { records: [held.id], positions: [positionId(insertAt)], fields: [fieldId("sorted-prefix")] }
        ), motions: [{ objectId: held.id, from: fieldId("holding"), to: positionId(insertAt), label: "写入插入位置" }], movedRecordIds: [held.id], changedFieldIds: ["array", "held", "settledRange", "moves"]
      }, current => { current.array[insertAt] = current.held; current.held = null; current.settledRange = [0, i]; current.activeRange = null; current.moves += 1; current.pass = i; current.message = `前 ${i + 1} 项已经有序。`; });
    }

    write({ atom: "complete", title: "全部记录插入完毕", formula: "有序区覆盖整个数组", codeLine: 7,
      action: action(
        "观察最终完整数组及每条记录保留的原始身份。",
        { positions: state.array.map((_, i) => positionId(i)), records: state.array.map(item => item.id), fields: [fieldId("sorted-prefix")] },
        "相邻关键字均非递减；相等关键字的 originalIndex 仍递增，因此排序稳定。",
        { records: state.array.map(item => item.id), fields: [fieldId("sorted-invariant"), fieldId("stability-rule")] },
        "得到稳定的非递减序列。",
        { positions: state.array.map((_, i) => positionId(i)), fields: [fieldId("result")] }
      ), changedFieldIds: ["result"]
    }, current => { current.result = current.array.map(item => item.key); current.message = "插入排序完成。"; });

    return { visualFamily: VISUAL_FAMILY, algorithm: "insertion", mode, input: values, steps, finalState: clone(state) };
  }

  function buildElementary(valuesInput, mode = "bubble") {
    if (!["bubble", "selection"].includes(mode)) throw new Error("基础排序模式只能是 bubble 或 selection。 ");
    const values = Array.isArray(valuesInput) ? parseValues(valuesInput.join(","), { max: 10 }) : parseValues(valuesInput, { max: 10 });
    const state = baseState(values, "elementary", mode);
    const { steps, write } = createRecorder(state, mode);
    write({ atom: "initialize", title: mode === "bubble" ? "准备从左到右进行第一趟冒泡" : "准备从未排序区选择最小记录", formula: mode === "bubble" ? `未确定区=[0,${values.length - 1}]` : `未排序区=[0,${values.length - 1}]`, codeLine: 1,
      action: action(
        "观察完整数组和当前尚未确定最终位置的区间。",
        { positions: values.map((_, i) => positionId(i)), fields: [fieldId("active-range")] },
        mode === "bubble" ? "每趟让未确定区的最大记录经相邻交换移动到右端。" : "每趟扫描未排序区，只记录最小位置，末尾至多交换一次。",
        { fields: [fieldId("sort-invariant"), fieldId("mode")] },
        "建立第一趟的完整未确定区。",
        { positions: values.map((_, i) => positionId(i)), fields: [fieldId("active-range")] }
      )
    });

    if (mode === "bubble") {
      let end = state.array.length - 1;
      for (let pass = 0; end > 0; pass += 1) {
        let swapped = false;
        write({ atom: "bubble-pass-start", title: `开始第 ${pass + 1} 趟冒泡`, formula: `扫描 [0,${end}]`, codeLine: 2,
          action: action(
            "观察本趟未确定区与右侧已经就位的后缀。",
            { positions: state.array.map((_, i) => positionId(i)), fields: [fieldId("active-range"), fieldId("settled-suffix")] },
            "本趟只需要比较到 end；更右侧记录已经处于最终位置。",
            { positions: Array.from({ length: end + 1 }, (_, i) => positionId(i)), fields: [fieldId("bubble-invariant")] },
            "比较游标从数组左端开始。",
            { pointers: [pointerId("j"), pointerId("next")], positions: [positionId(0), positionId(1)] }
          ), changedFieldIds: ["activeRange", "pointers", "pass"]
        }, current => { current.pass = pass + 1; current.activeRange = [0, end]; current.settledRange = end + 1 < current.array.length ? [end + 1, current.array.length - 1] : null; current.pointers = { j: 0, next: 1 }; current.message = `第 ${pass + 1} 趟开始。`; });
        for (let j = 0; j < end; j += 1) {
          const left = state.array[j];
          const right = state.array[j + 1];
          const shouldSwap = left.key > right.key;
          write({ atom: "bubble-compare", title: "比较相邻记录", formula: `${left.key} ${shouldSwap ? ">" : "≤"} ${right.key}`, codeLine: 3,
            action: action(
              `只观察相邻位置 ${j}、${j + 1} 的两条完整记录。`,
              { records: [left.id, right.id], positions: [positionId(j), positionId(j + 1)], pointers: [pointerId("j"), pointerId("next")] },
              shouldSwap ? "左值更大，二者逆序，必须交换才能让较大值继续向右冒泡。" : "二者已有序，不交换可保持相等记录的先后次序。",
              { records: [left.id, right.id], fields: [fieldId("comparison"), fieldId("stability-rule")] },
              shouldSwap ? "两条记录交换实际位置。" : "数组不变，比较游标继续右移。",
              { records: [left.id, right.id], positions: [positionId(j), positionId(j + 1)], fields: [fieldId(shouldSwap ? "swap" : "no-swap")] }
            ), changedFieldIds: ["comparison", "comparisons"]
          }, current => { current.comparison = { left: left.key, right: right.key, relation: shouldSwap ? ">" : "≤", indices: [j, j + 1] }; current.comparisons += 1; });
          if (shouldSwap) {
            write({ atom: "bubble-swap", title: "交换逆序的相邻记录", formula: `swap(A[${j}],A[${j + 1}])`, codeLine: 4,
              action: action(
                "锁定刚才比较的两条记录及其两个位置。",
                { records: [left.id, right.id], positions: [positionId(j), positionId(j + 1)] },
                "交换消除这一对相邻逆序；较大记录向本趟右端推进一格。",
                { records: [left.id, right.id], fields: [fieldId("bubble-invariant")] },
                `${left.key} 向右、${right.key} 向左，交换计数增加。`,
                { records: [left.id, right.id], positions: [positionId(j), positionId(j + 1)], fields: [fieldId("swap")] }
              ), motions: [
                { objectId: left.id, from: positionId(j), to: positionId(j + 1), label: "较大记录右移" },
                { objectId: right.id, from: positionId(j + 1), to: positionId(j), label: "较小记录左移" }
              ], movedRecordIds: [left.id, right.id], changedFieldIds: ["array", "swaps", "moves"]
            }, current => { [current.array[j], current.array[j + 1]] = [current.array[j + 1], current.array[j]]; current.swaps += 1; current.moves += 2; });
            swapped = true;
          }
          const nextJ = j + 1;
          write({ atom: "bubble-advance", title: "相邻比较窗口右移", formula: nextJ < end ? `j←${nextJ}` : "本趟扫描结束", codeLine: 3,
            action: action(
              "观察刚处理的位置和本趟仍未扫描的右侧部分。",
              { positions: [positionId(j), positionId(j + 1)], fields: [fieldId("active-range")] },
              "左侧相邻关系已经处理；若未到 end，就继续比较下一对。",
              { fields: [fieldId("bubble-invariant")] },
              nextJ < end ? `窗口移动到 ${nextJ}、${nextJ + 1}。` : `下标 ${end} 已成为本趟最大记录的位置。`,
              { pointers: [pointerId("j"), pointerId("next")], positions: nextJ < end ? [positionId(nextJ), positionId(nextJ + 1)] : [positionId(end)] }
            ), motions: nextJ < end ? [...pointerMotion("j", j, nextJ, "左比较指针右移"), ...pointerMotion("next", j + 1, nextJ + 1, "右比较指针右移")] : [], changedFieldIds: ["pointers"]
          }, current => { current.pointers = nextJ < end ? { j: nextJ, next: nextJ + 1 } : { j: end, next: null }; });
        }
        write({ atom: "bubble-pass-complete", title: swapped ? "本趟最大记录已经就位" : "本趟没有发生交换，数组已有序", formula: swapped ? `A[${end}] 已确定` : "swapped=false", codeLine: 5,
          action: action(
            "观察本趟扫描结果、右端记录与交换标志。",
            { positions: Array.from({ length: end + 1 }, (_, i) => positionId(i)), fields: [fieldId("swap-flag")] },
            swapped ? "相邻交换把本趟最大值推到了 end，该位置以后无需再比较。" : "完整一趟没有相邻逆序，整个未确定区已经非递减，可提前终止。",
            { positions: [positionId(end)], fields: [fieldId("bubble-invariant"), fieldId("early-stop")] },
            swapped ? `确定下标 ${end}，下一趟右边界左移。` : "直接结束剩余趟数。",
            { positions: [positionId(end)], fields: [fieldId("settled-suffix"), fieldId("early-stop")] }
          ), changedFieldIds: ["settledRange", "activeRange", "earlyStop"]
        }, current => { current.settledRange = [end, current.array.length - 1]; current.activeRange = end > 0 ? [0, end - 1] : null; current.earlyStop = !swapped; });
        end -= 1;
        if (!swapped) break;
      }
    } else {
      const n = state.array.length;
      for (let i = 0; i < n - 1; i += 1) {
        let min = i;
        write({ atom: "selection-pass-start", title: `开始第 ${i + 1} 趟选择`, formula: `min←${i}`, codeLine: 2,
          action: action(
            `观察已确定前缀 [0,${i - 1}] 和未排序区 [${i},${n - 1}]。`,
            { positions: state.array.map((_, k) => positionId(k)), fields: [fieldId("settled-prefix"), fieldId("active-range")] },
            "本趟只记录最小位置，不在扫描中反复交换。",
            { positions: Array.from({ length: n - i }, (_, k) => positionId(i + k)), fields: [fieldId("selection-invariant")] },
            `暂定 A[${i}]=${state.array[i].key} 为最小记录。`,
            { records: [state.array[i].id], positions: [positionId(i)], pointers: [pointerId("min")] }
          ), changedFieldIds: ["pointers", "activeRange", "settledRange", "pass"]
        }, current => { current.pass = i + 1; current.activeRange = [i, n - 1]; current.settledRange = i > 0 ? [0, i - 1] : null; current.pointers = { i, min, j: i + 1 }; });
        for (let j = i + 1; j < n; j += 1) {
          const candidate = state.array[j];
          const currentMin = state.array[min];
          const smaller = candidate.key < currentMin.key;
          write({ atom: "selection-compare", title: "比较候选记录与当前最小记录", formula: `${candidate.key} ${smaller ? "<" : "≥"} ${currentMin.key}`, codeLine: 3,
            action: action(
              `比较扫描位置 ${j} 与 min=${min} 指向的两条记录。`,
              { records: [candidate.id, currentMin.id], positions: [positionId(j), positionId(min)], pointers: [pointerId("j"), pointerId("min")] },
              smaller ? "候选关键字更小，应更新最小位置。" : "候选不更小，保留原 min；相等时也不更新。",
              { records: [candidate.id, currentMin.id], fields: [fieldId("comparison"), fieldId("selection-invariant")] },
              smaller ? `min 从 ${min} 移到 ${j}。` : `min 仍为 ${min}，扫描继续。`,
              { pointers: [pointerId("min"), pointerId("j")], positions: [positionId(smaller ? j : min)] }
            ), motions: smaller ? pointerMotion("min", min, j, "最小值指针移动") : [], changedFieldIds: ["pointers.min", "pointers.j", "comparisons"]
          }, current => { current.comparisons += 1; if (smaller) current.pointers.min = j; current.pointers.j = j + 1 < n ? j + 1 : null; });
          if (smaller) min = j;
        }
        if (min !== i) {
          const first = state.array[i];
          const smallest = state.array[min];
          write({ atom: "selection-swap", title: "把本趟最小记录换到区间首位", formula: `swap(A[${i}],A[${min}])`, codeLine: 4,
            action: action(
              `同时观察未排序区首位 ${i} 与最终最小位置 ${min}。`,
              { records: [first.id, smallest.id], positions: [positionId(i), positionId(min)], pointers: [pointerId("i"), pointerId("min")] },
              "扫描已经证明 min 指向整个未排序区的最小记录，因此它应成为下一项最终结果。",
              { records: [smallest.id], fields: [fieldId("selection-invariant")] },
              `最小记录 ${smallest.key} 移到 ${i}；原首记录 ${first.key} 移到 ${min}。`,
              { records: [first.id, smallest.id], positions: [positionId(i), positionId(min)], fields: [fieldId("swap"), fieldId("settled-prefix")] }
            ), motions: [
              { objectId: first.id, from: positionId(i), to: positionId(min), label: "原首记录移到最小位置" },
              { objectId: smallest.id, from: positionId(min), to: positionId(i), label: "最小记录归位" }
            ], movedRecordIds: [first.id, smallest.id], changedFieldIds: ["array", "swaps", "moves"]
          }, current => { [current.array[i], current.array[min]] = [current.array[min], current.array[i]]; current.swaps += 1; current.moves += 2; });
        } else {
          write({ atom: "selection-no-swap", title: "区间首位已经是最小记录", formula: `min=${i}`, codeLine: 4,
            action: action(
              `观察 min 与未排序区首位都指向 ${i}。`,
              { positions: [positionId(i)], pointers: [pointerId("i"), pointerId("min")] },
              "首记录已经不大于其余候选，无需进行自交换。",
              { records: [state.array[i].id], fields: [fieldId("selection-invariant"), fieldId("no-swap")] },
              `下标 ${i} 直接进入已确定前缀。`,
              { positions: [positionId(i)], fields: [fieldId("settled-prefix")] }
            ), changedFieldIds: ["settledRange"]
          });
        }
        write({ atom: "selection-pass-complete", title: "本趟最小记录已经就位", formula: `有序前缀=[0,${i}]`, codeLine: 5,
          action: action(
            "复核已确定前缀和仍待处理的右侧区间。",
            { positions: state.array.map((_, k) => positionId(k)), fields: [fieldId("settled-prefix"), fieldId("active-range")] },
            "新加入前缀的记录是此前未排序区的最小值，因此前缀中的每项都不大于右侧未排序区。",
            { positions: Array.from({ length: i + 1 }, (_, k) => positionId(k)), fields: [fieldId("selection-invariant")] },
            `已确定前缀扩展到 [0,${i}]。`,
            { positions: Array.from({ length: i + 1 }, (_, k) => positionId(k)), fields: [fieldId("settled-prefix")] }
          ), changedFieldIds: ["settledRange", "activeRange"]
        }, current => { current.settledRange = [0, i]; current.activeRange = i + 1 < n ? [i + 1, n - 1] : null; });
      }
    }

    write({ atom: "complete", title: "排序完成", formula: "数组按关键字非递减", codeLine: 6,
      action: action(
        "观察最终完整数组、原始身份和比较/交换计数。",
        { positions: state.array.map((_, i) => positionId(i)), records: state.array.map(item => item.id), fields: [fieldId("metrics")] },
        mode === "bubble" ? "所有相邻逆序均已消除；冒泡只在严格逆序时交换，因此稳定。" : "每趟都固定剩余最小值；但远距离交换可能越过相等记录，所以简单选择排序不稳定。",
        { records: state.array.map(item => item.id), fields: [fieldId("sorted-invariant"), fieldId("stability-rule")] },
        "得到非递减结果，完整数组保持可见。",
        { positions: state.array.map((_, i) => positionId(i)), fields: [fieldId("result")] }
      ), changedFieldIds: ["result", "settledRange", "activeRange"]
    }, current => { current.result = current.array.map(item => item.key); current.settledRange = [0, current.array.length - 1]; current.activeRange = null; current.message = "排序完成。"; });

    return { visualFamily: VISUAL_FAMILY, algorithm: "elementary", mode, input: values, steps, finalState: clone(state) };
  }

  function stableByKey(records) {
    for (let i = 1; i < records.length; i += 1) {
      if (records[i - 1].key > records[i].key) return false;
      if (records[i - 1].key === records[i].key && records[i - 1].originalIndex > records[i].originalIndex) return false;
    }
    return true;
  }

  function sortedKeys(records) {
    return records.map(item => item.key).every((value, index, values) => index === 0 || values[index - 1] <= value);
  }

  function referenceBinary(values, target) {
    let low = 0, high = values.length - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (values[mid] === target) return mid;
      if (target < values[mid]) high = mid - 1; else low = mid + 1;
    }
    return -1;
  }

  return {
    VISUAL_FAMILY, PRESETS, MAX_VALUES,
    parseValues, makeRecords, buildBinary, buildInsertion, buildElementary,
    referenceBinary, stableByKey, sortedKeys,
    recordId, positionId, pointerId, fieldId
  };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/basic-array-model.js");
