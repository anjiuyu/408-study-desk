(function attachHashModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HashModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createHashModel() {
  "use strict";

  const PRESETS = [
    { id: "tombstone", label: "线性探测：删除标记不能截断查找", mode: "linear", size: 11, operations: "+22 +1 +12 ?12 -1 ?12 +23 ?23" },
    { id: "quadratic", label: "平方探测：正负平方分散聚集", mode: "quadratic", size: 11, operations: "+5 +16 +27 +38 ?27 -16 ?38" },
    { id: "double", label: "双散列：第二散列决定步长", mode: "double", size: 11, operations: "+10 +21 +32 +43 ?32 -21 +54" },
    { id: "chain", label: "拉链法：同义词进入同一桶链", mode: "chain", size: 7, operations: "+8 +15 +22 +3 +10 ?22 -15 ?15 +29" }
  ];

  const clone = value => JSON.parse(JSON.stringify(value));
  const fail = (condition, message) => { if (!condition) throw new Error(message); };
  const slotId = index => `hash:slot:${index}`;
  const bucketId = index => `hash:bucket:${index}`;
  const probeId = index => `hash:probe:${index}`;
  const operationId = index => `hash:operation:${index}`;

  function positiveMod(value, modulus) { return ((value % modulus) + modulus) % modulus; }
  function isPrime(value) {
    if (value < 2) return false;
    for (let i = 2; i * i <= value; i += 1) if (value % i === 0) return false;
    return true;
  }

  function parseOperations(source) {
    const tokens = String(source || "").trim().split(/[\s,，]+/).filter(Boolean);
    fail(tokens.length >= 1 && tokens.length <= 18, "操作序列应包含 1～18 项。" );
    return tokens.map((token, index) => {
      const match = token.match(/^([+?\-])(-?\d+)$/);
      fail(Boolean(match), `第 ${index + 1} 项“${token}”格式错误；请用 +键、?键 或 -键。` );
      const key = Number(match[2]);
      fail(Number.isSafeInteger(key) && Math.abs(key) <= 999, "关键字必须是绝对值不超过 999 的整数。" );
      return { id: operationId(index), index, type: match[1] === "+" ? "insert" : match[1] === "?" ? "search" : "delete", symbol: match[1], key };
    });
  }

  function normalizeInput(source, mode = "linear", size = 11) {
    const normalizedMode = ["linear", "quadratic", "double", "chain"].includes(mode) ? mode : "linear";
    const normalizedSize = Number(size);
    fail(Number.isInteger(normalizedSize) && normalizedSize >= 5 && normalizedSize <= 17, "表长应为 5～17 的整数。" );
    if (normalizedMode === "double") fail(isPrime(normalizedSize), "双散列演示要求表长取素数，才能让探测步长覆盖整张表。" );
    return { operations: parseOperations(source), mode: normalizedMode, size: normalizedSize };
  }

  function probeSequence(key, size, mode) {
    const h = positiveMod(key, size);
    const result = [];
    const seen = new Set();
    const second = 1 + positiveMod(key, size - 1);
    for (let attempt = 0; attempt < size * 2 && result.length < size; attempt += 1) {
      let offset = attempt;
      if (mode === "quadratic" && attempt > 0) {
        const magnitude = Math.ceil(attempt / 2);
        offset = (attempt % 2 ? 1 : -1) * magnitude * magnitude;
      } else if (mode === "double") offset = attempt * second;
      const index = positiveMod(h + offset, size);
      if (!seen.has(index)) { seen.add(index); result.push(index); }
      if (mode === "quadratic" && attempt >= size * 2 - 1) break;
    }
    return result;
  }

  function action(look, lookRefs, decision, decisionRefs, result, resultRefs) {
    return { look: { text: look, refs: lookRefs }, decision: { text: decision, refs: decisionRefs }, result: { text: result, refs: resultRefs } };
  }

  function baseState(input) {
    return {
      mode: input.mode,
      size: input.size,
      operations: clone(input.operations),
      opCursor: 0,
      currentOperation: null,
      hashIndex: null,
      activeIndex: null,
      probePath: [],
      firstDeleted: null,
      comparisons: 0,
      table: Array.from({ length: input.size }, (_, index) => ({ id: slotId(index), index, status: "empty", key: null, itemId: null })),
      buckets: Array.from({ length: input.size }, (_, index) => ({ id: bucketId(index), index, items: [] })),
      message: "尚未执行操作",
      complete: false
    };
  }

  function writer(steps) {
    return (atom, beforeState, state, actionValue, extra = {}) => {
      steps.push({
        id: `hash:${String(steps.length + 1).padStart(3, "0")}:${atom}`,
        atom, beforeState: clone(beforeState), state: clone(state), action: actionValue,
        title: extra.title || atom, formula: extra.formula || "", codeLine: extra.codeLine || 1,
        motions: clone((extra.motions || []).map((motion, index) => ({ id: motion.id || `hash:motion:${steps.length + 1}:${index + 1}`, label: motion.label || atom, ...motion }))), delta: clone(extra.delta || {})
      });
    };
  }

  function operationName(operation) {
    return operation.type === "insert" ? `插入 ${operation.key}` : operation.type === "search" ? `查找 ${operation.key}` : `删除 ${operation.key}`;
  }

  function buildOpenSteps(state, operation, opIndex, steps, write) {
    const sequence = probeSequence(operation.key, state.size, state.mode);
    const h = positiveMod(operation.key, state.size);
    let before = clone(state);
    state.currentOperation = clone(operation);
    state.hashIndex = h;
    state.activeIndex = h;
    state.probePath = [];
    state.firstDeleted = null;
    state.message = operationName(operation);
    write("hash-address", before, state, action(
      `读取操作 ${operation.symbol}${operation.key} 与表长 ${state.size}。`, { operationIds: [operation.id], fieldIds: ["table-size"] },
      `基本散列地址 h(${operation.key})=${operation.key} mod ${state.size}=${h}。`, { slotIds: [slotId(h)], fieldIds: ["hash-function"] },
      `探测游标先落在槽 ${h}。`, { slotIds: [slotId(h)], pointerIds: ["hash:probe-pointer"] }
    ), { title: `${operationName(operation)}：计算散列地址`, formula: `h=${h}`, codeLine: 1, motions: [{ objectId: "hash:probe-pointer", from: "hash:operation-active", to: slotId(h) }] });

    let resolved = false;
    for (let attempt = 0; attempt < sequence.length && !resolved; attempt += 1) {
      const index = sequence[attempt];
      const slot = state.table[index];
      before = clone(state);
      state.activeIndex = index;
      state.probePath.push(index);
      if (slot.status === "occupied") state.comparisons += 1;
      write("inspect-slot", before, state, action(
        `观察第 ${attempt + 1} 个探测位置 ${index} 及其状态。`, { slotIds: [slotId(index)], probeIds: [probeId(attempt)] },
        slot.status === "empty" ? "空槽说明这条探测链此前从未越过这里；查找可判失败，插入可在此落位。" : slot.status === "deleted" ? "删除标记不是空槽：查找必须继续，插入只把它记为候选位置。" : slot.key === operation.key ? "槽中关键字与目标相等，操作已经定位。" : `槽中是 ${slot.key}，发生冲突，必须按同一探测规则继续。`,
        { slotIds: [slotId(index)], fieldIds: [slot.status] },
        "根据槽状态选择完成、记录删除位置或继续探测。", { pointerIds: ["hash:probe-pointer"], slotIds: [slotId(index)] }
      ), { title: `检查槽 ${index}`, formula: `d${attempt}→${index}`, codeLine: 2, motions: attempt ? [{ objectId: "hash:probe-pointer", from: slotId(sequence[attempt - 1]), to: slotId(index) }] : [] });

      if (slot.status === "deleted") {
        if (operation.type === "insert" && state.firstDeleted === null) {
          before = clone(state);
          state.firstDeleted = index;
          write("remember-tombstone", before, state, action(
            `观察槽 ${index} 的删除标记。`, { slotIds: [slotId(index)] },
            "它可被新关键字复用，但不能立即停止，否则可能在后面漏掉同名关键字。", { fieldIds: ["tombstone"] },
            `记住首个可复用槽 ${index}，继续探测。`, { slotIds: [slotId(index)], fieldIds: ["first-deleted"] }
          ), { title: "记录首个删除槽", formula: `firstDeleted=${index}`, codeLine: 3 });
        }
        continue;
      }

      if (slot.status === "occupied" && slot.key === operation.key) {
        before = clone(state);
        if (operation.type === "delete") {
          slot.status = "deleted";
          slot.key = null;
          state.message = `${operation.key} 已标记删除`;
          write("mark-deleted", before, state, action(
            `锁定槽 ${index} 中的关键字 ${operation.key}。`, { slotIds: [slotId(index)] },
            "开放定址法不能直接改成空槽，否则会截断同一冲突链上的后续查找。", { fieldIds: ["probe-chain"] },
            `槽 ${index} 改为删除标记，探测链仍连续。`, { slotIds: [slotId(index)], fieldIds: ["deleted"] }
          ), { title: "写入删除标记", formula: `slot[${index}]=DELETED`, codeLine: 5 });
        } else {
          state.message = operation.type === "search" ? `${operation.key} 位于槽 ${index}` : `${operation.key} 已存在`;
          write("found", before, state, action(
            `观察槽 ${index} 中的 ${operation.key}。`, { slotIds: [slotId(index)] },
            "关键字相等，查找成功；重复插入无需再占一个槽。", { slotIds: [slotId(index)], fieldIds: ["key-equal"] },
            state.message, { slotIds: [slotId(index)], fieldIds: ["operation-result"] }
          ), { title: operation.type === "search" ? "查找成功" : "关键字已存在", formula: `pos=${index}`, codeLine: 4 });
        }
        resolved = true;
        continue;
      }

      if (slot.status === "empty") {
        before = clone(state);
        if (operation.type === "insert") {
          const targetIndex = state.firstDeleted ?? index;
          const target = state.table[targetIndex];
          target.status = "occupied";
          target.key = operation.key;
          target.itemId = `hash:item:${opIndex}:${operation.key}`;
          state.activeIndex = targetIndex;
          state.message = `${operation.key} 插入槽 ${targetIndex}`;
          write("insert", before, state, action(
            `观察当前可用的空槽 ${index}${state.firstDeleted === null ? "" : ` 和先前记住的删除槽 ${state.firstDeleted}`}。`, { slotIds: [slotId(index), ...(state.firstDeleted === null ? [] : [slotId(state.firstDeleted)])] },
            state.firstDeleted === null ? "未遇到可复用删除槽，使用当前空槽。" : "真正空槽证明目标此前不存在，应优先复用首个删除槽。",
            { fieldIds: ["insert-position"] },
            `${operation.key} 写入槽 ${targetIndex}。`, { slotIds: [slotId(targetIndex)], itemIds: [target.itemId] }
          ), { title: "关键字落位", formula: `slot[${targetIndex}]=${operation.key}`, codeLine: 4, motions: [{ objectId: target.itemId, from: "hash:operation-active", to: slotId(targetIndex) }] });
        } else {
          state.message = `${operation.key} 不在表中`;
          write("not-found", before, state, action(
            `观察探测链遇到的真正空槽 ${index}。`, { slotIds: [slotId(index)] },
            "若目标曾沿此规则插入，就不可能跨过从未占用的空槽。", { fieldIds: ["empty-terminates"] },
            `${operationName(operation)}结束：未找到。`, { fieldIds: ["operation-result"] }
          ), { title: "空槽终止查找", formula: "not found", codeLine: 6 });
        }
        resolved = true;
      }
    }

    if (!resolved) {
      before = clone(state);
      if (operation.type === "insert" && state.firstDeleted !== null) {
        const target = state.table[state.firstDeleted];
        target.status = "occupied";
        target.key = operation.key;
        target.itemId = `hash:item:${opIndex}:${operation.key}`;
        state.activeIndex = state.firstDeleted;
        state.message = `${operation.key} 复用槽 ${state.firstDeleted}`;
        write("reuse-tombstone", before, state, action(
          "检查完整探测序列与记住的首个删除槽。", { probeIds: state.probePath.map((_, index) => probeId(index)), slotIds: [slotId(state.firstDeleted)] },
          "探测范围内没有目标和空槽，但删除槽可以安全复用。", { fieldIds: ["probe-exhausted"] },
          `${operation.key} 写入删除槽 ${state.firstDeleted}。`, { slotIds: [slotId(state.firstDeleted)], itemIds: [target.itemId] }
        ), { title: "探测结束后复用删除槽", formula: `slot[${state.firstDeleted}]=${operation.key}`, codeLine: 7, motions: [{ objectId: target.itemId, from: "hash:operation-active", to: slotId(state.firstDeleted) }] });
      } else {
        state.message = operation.type === "insert" ? "本探测序列无法找到插入位置" : `${operation.key} 不在表中`;
        write("probe-exhausted", before, state, action(
          "观察已经访问的完整探测序列。", { probeIds: state.probePath.map((_, index) => probeId(index)) },
          operation.type === "insert" ? "开放定址的候选位置均不可用；平方探测甚至可能在表未满时覆盖不全。" : "所有可达位置都已检查且没有目标。",
          { fieldIds: ["probe-exhausted"] },
          state.message, { fieldIds: ["operation-result"] }
        ), { title: "探测序列耗尽", formula: "probe exhausted", codeLine: 7 });
      }
    }
  }

  function buildChainSteps(state, operation, opIndex, steps, write) {
    const index = positiveMod(operation.key, state.size);
    let before = clone(state);
    state.currentOperation = clone(operation);
    state.hashIndex = index;
    state.activeIndex = index;
    state.probePath = [index];
    state.message = operationName(operation);
    write("select-bucket", before, state, action(
      `读取操作 ${operation.symbol}${operation.key} 与桶数组。`, { operationIds: [operation.id], fieldIds: ["bucket-array"] },
      `h(${operation.key})=${index}，所有同义词都进入桶 ${index} 的链表。`, { bucketIds: [bucketId(index)], fieldIds: ["hash-function"] },
      `桶指针定位到第 ${index} 桶。`, { bucketIds: [bucketId(index)], pointerIds: ["hash:bucket-pointer"] }
    ), { title: `${operationName(operation)}：定位桶`, formula: `h=${index}`, codeLine: 1, motions: [{ objectId: "hash:bucket-pointer", from: "hash:operation-active", to: bucketId(index) }] });

    const bucket = state.buckets[index];
    let foundAt = -1;
    for (let chainIndex = 0; chainIndex < bucket.items.length; chainIndex += 1) {
      const item = bucket.items[chainIndex];
      before = clone(state);
      state.comparisons += 1;
      write("traverse-chain", before, state, action(
        `沿桶 ${index} 的链指针检查第 ${chainIndex + 1} 个结点 ${item.key}。`, { bucketIds: [bucketId(index)], itemIds: [item.id] },
        item.key === operation.key ? "关键字相等，链内定位成功。" : "关键字不同，沿 next 指针继续，而不是改查其他桶。",
        { itemIds: [item.id], fieldIds: ["chain-link"] },
        item.key === operation.key ? "停止本次桶链内查找。" : "沿链指针移动到下一结点。", { itemIds: [item.id] }
      ), { title: `检查链结点 ${item.key}`, formula: `${item.key} ${item.key === operation.key ? "=" : "≠"} ${operation.key}`, codeLine: 2 });
      if (item.key === operation.key) { foundAt = chainIndex; break; }
    }

    before = clone(state);
    if (foundAt >= 0 && operation.type === "delete") {
      const [removed] = bucket.items.splice(foundAt, 1);
      state.message = `${operation.key} 已从桶 ${index} 删除`;
      write("unlink-chain-node", before, state, action(
        `观察目标结点 ${operation.key} 的前驱、后继和桶头。`, { bucketIds: [bucketId(index)], itemIds: [removed.id], fieldIds: ["chain-link"] },
        "删除链结点必须让前驱或桶头越过它连接后继。", { fieldIds: ["pointer-relink"] },
        `结点 ${operation.key} 离开链，剩余结点重新连成完整链。`, { bucketIds: [bucketId(index)], fieldIds: ["chain-updated"] }
      ), { title: "断开并重连链指针", formula: `remove ${operation.key}`, codeLine: 4, motions: [{ objectId: removed.id, from: `hash:chain:${index}:${foundAt}`, to: "hash:discard" }] });
    } else if (foundAt >= 0) {
      state.message = operation.type === "search" ? `${operation.key} 位于桶 ${index} 的第 ${foundAt + 1} 个结点` : `${operation.key} 已存在`;
      write("chain-found", before, state, action(
        `观察桶 ${index} 中已定位的 ${operation.key}。`, { itemIds: [bucket.items[foundAt].id] },
        "关键字相等，查找成功；重复插入不再创建链结点。", { fieldIds: ["key-equal"] },
        state.message, { itemIds: [bucket.items[foundAt].id], fieldIds: ["operation-result"] }
      ), { title: "链内命中", formula: `bucket=${index}`, codeLine: 3 });
    } else if (operation.type === "insert") {
      const item = { id: `hash:item:${opIndex}:${operation.key}`, key: operation.key };
      bucket.items.push(item);
      state.message = `${operation.key} 追加到桶 ${index}`;
      write("append-chain-node", before, state, action(
        `观察桶 ${index} 的尾结点和待插入关键字 ${operation.key}。`, { bucketIds: [bucketId(index)], operationIds: [operation.id] },
        "整条链中没有重复关键字，可以创建一个新结点。", { fieldIds: ["chain-not-found"] },
        `${operation.key} 作为第 ${bucket.items.length} 个结点接到桶 ${index}。`, { bucketIds: [bucketId(index)], itemIds: [item.id] }
      ), { title: "追加链结点", formula: `bucket[${index}].append(${operation.key})`, codeLine: 3, motions: [{ objectId: item.id, from: "hash:operation-active", to: `hash:chain:${index}:${bucket.items.length - 1}` }] });
    } else {
      state.message = `${operation.key} 不在表中`;
      write("chain-not-found", before, state, action(
        `检查桶 ${index} 的完整链。`, { bucketIds: [bucketId(index)], itemIds: bucket.items.map(item => item.id) },
        "链已经到尾仍无相等关键字。", { fieldIds: ["chain-end"] },
        `${operationName(operation)}结束：未找到。`, { fieldIds: ["operation-result"] }
      ), { title: "到达链尾", formula: "not found", codeLine: 5 });
    }
  }

  function buildScenario(source, mode = "linear", size = 11) {
    const input = normalizeInput(source, mode, size);
    const steps = [];
    const write = writer(steps);
    const state = baseState(input);
    let before = clone(state);
    write("initialize", before, state, action(
      "观察完整操作序列与空散列表。", { operationIds: input.operations.map(item => item.id), fieldIds: [input.mode === "chain" ? "bucket-array" : "hash-table"] },
      "每个关键字先经同一散列函数定位；冲突处理方式由当前模式决定。", { fieldIds: ["collision-strategy"] },
      "操作游标从第 1 项开始，表中所有位置保持可见。", { operationIds: [input.operations[0].id], fieldIds: ["operation-cursor"] }
    ), { title: "建立散列表操作环境", formula: `m=${input.size}`, codeLine: 1 });

    input.operations.forEach((operation, opIndex) => {
      if (input.mode === "chain") buildChainSteps(state, operation, opIndex, steps, write);
      else buildOpenSteps(state, operation, opIndex, steps, write);
      before = clone(state);
      state.opCursor = opIndex + 1;
      state.currentOperation = null;
      state.activeIndex = null;
      state.hashIndex = null;
      state.probePath = [];
      state.firstDeleted = null;
      write("advance-operation", before, state, action(
        `回看刚完成的 ${operation.symbol}${operation.key} 与完整表状态。`, { operationIds: [operation.id], fieldIds: ["operation-result"] },
        "本次操作已经结束，表的当前状态是下一次操作的起点。", { fieldIds: ["table-invariant"] },
        opIndex + 1 < input.operations.length ? `操作游标前进到 ${input.operations[opIndex + 1].symbol}${input.operations[opIndex + 1].key}。` : "全部操作已经执行。",
        { operationIds: opIndex + 1 < input.operations.length ? [input.operations[opIndex + 1].id] : [], fieldIds: ["operation-cursor"] }
      ), { title: "保存结果并推进操作游标", formula: `${opIndex + 1}/${input.operations.length}`, codeLine: 6 });
    });

    before = clone(state);
    state.complete = true;
    state.message = "操作序列执行完成";
    write("complete", before, state, action(
      "检查完整表、全部操作和最终占用状态。", { operationIds: input.operations.map(item => item.id), fieldIds: [input.mode === "chain" ? "bucket-array" : "hash-table"] },
      "每个仍存在的关键字都能按其冲突策略从基本地址到达；开放定址的删除槽仍保持探测链。", { fieldIds: ["reachability-invariant"] },
      `执行完成，共进行 ${state.comparisons} 次关键字比较。`, { fieldIds: ["complete", "comparison-count"] }
    ), { title: "散列表操作完成", formula: `比较 ${state.comparisons} 次`, codeLine: 7 });

    return { ...input, steps, finalState: clone(state), comparisons: state.comparisons };
  }

  return { PRESETS, positiveMod, isPrime, parseOperations, normalizeInput, probeSequence, buildScenario, clone, slotId, bucketId, probeId, operationId };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/hash-model.js");
