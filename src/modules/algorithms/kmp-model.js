(function attachKmpModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KmpModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createKmpModel() {
  "use strict";

  const PRESETS = [
    { id: "fallback", label: "连续失配：观察模式串整体右移", text: "ababababca", pattern: "ababca" },
    { id: "nextval", label: "重复前缀：比较 next 与 nextval", text: "aabaaaab", pattern: "aaaab" },
    { id: "not-found", label: "匹配失败：主串扫描到末尾", text: "abcabcabx", pattern: "abcaby" }
  ];

  const clone = value => JSON.parse(JSON.stringify(value));
  const fail = (condition, message) => { if (!condition) throw new Error(message); };
  const cell = (row, index) => `kmp:${row}:${index}`;
  const pointer = name => `kmp:pointer:${name}`;
  const alignment = start => `kmp:alignment:${start}`;

  function normalizeInput(text, pattern) {
    const t = String(text || "").trim();
    const p = String(pattern || "").trim();
    fail(!/\s/.test(t) && !/\s/.test(p), "主串和模式串不能含空白字符。" );
    fail(p.length >= 2 && p.length <= 12, "模式串长度应为 2～12 个字符。" );
    fail(t.length >= p.length && t.length <= 24, "主串长度应不小于模式串，且最多 24 个字符。" );
    return { text: [...t], pattern: [...p] };
  }

  function computeTables(pattern) {
    const p = [null, ...pattern];
    const next = Array(p.length).fill(null);
    next[1] = 0;
    let i = 1;
    let j = 0;
    while (i < pattern.length) {
      if (j === 0 || p[i] === p[j]) {
        i += 1;
        j += 1;
        next[i] = j;
      } else j = next[j];
    }
    const nextval = Array(p.length).fill(null);
    nextval[1] = 0;
    for (let index = 2; index <= pattern.length; index += 1) {
      const fallback = next[index];
      nextval[index] = fallback > 0 && p[index] === p[fallback] ? nextval[fallback] : fallback;
    }
    return { next, nextval };
  }

  function action(look, lookRefs, decision, decisionRefs, result, resultRefs) {
    return {
      look: { text: look, refs: lookRefs },
      decision: { text: decision, refs: decisionRefs },
      result: { text: result, refs: resultRefs }
    };
  }

  function baseState(input, mode) {
    const tables = computeTables(input.pattern);
    return {
      mode,
      phase: mode === "build" ? "build" : "match",
      text: input.text.map((value, index) => ({ id: cell("text", index + 1), value, index: index + 1 })),
      pattern: input.pattern.map((value, index) => ({ id: cell("pattern", index + 1), value, index: index + 1 })),
      next: mode === "build" ? Array(input.pattern.length + 1).fill(null) : tables.next,
      nextval: mode === "build" ? Array(input.pattern.length + 1).fill(null) : tables.nextval,
      buildI: mode === "build" ? 1 : null,
      buildJ: mode === "build" ? 0 : null,
      i: mode === "build" ? null : 1,
      j: mode === "build" ? null : 1,
      alignmentStart: 1,
      comparisons: 0,
      result: null,
      complete: false
    };
  }

  function stepWriter(steps) {
    return (atom, beforeState, state, actionValue, extra = {}) => {
      steps.push({
        id: `kmp:${String(steps.length + 1).padStart(3, "0")}:${atom}`,
        atom, beforeState: clone(beforeState), state: clone(state), action: actionValue,
        title: extra.title || atom, formula: extra.formula || "", codeLine: extra.codeLine || 1,
        motions: clone((extra.motions || []).map((motion, index) => ({ id: motion.id || `kmp:motion:${steps.length + 1}:${index + 1}`, label: motion.label || atom, ...motion }))), delta: clone(extra.delta || {})
      });
    };
  }

  function buildTableSteps(input) {
    const steps = [];
    const write = stepWriter(steps);
    const state = baseState(input, "build");
    state.next[1] = 0;
    let before = clone(state);
    write("initialize", before, state, action(
      "观察完整模式串和 next[1]。", { cellIds: state.pattern.map(item => item.id), fieldIds: ["next-table"] },
      "第 1 个字符之前不存在非空真前缀与真后缀，所以 next[1]=0。", { cellIds: [cell("next", 1)] },
      "把 i 放在第 1 位，j 置 0，准备逐项构造。", { pointerIds: [pointer("build-i"), pointer("build-j")], cellIds: [cell("next", 1)] }
    ), { title: "初始化 next 表", formula: "next[1] = 0", codeLine: 1 });

    const p = [null, ...input.pattern];
    let i = 1;
    let j = 0;
    while (i < input.pattern.length) {
      before = clone(state);
      state.buildI = i;
      state.buildJ = j;
      if (j === 0) {
        write("restart-prefix", before, state, action(
          `观察 i=${i} 与回退到边界的 j=0。`, { cellIds: [cell("pattern", i)], pointerIds: [pointer("build-i"), pointer("build-j")] },
          "j=0 表示当前没有可继续复用的相等前后缀，应从长度 1 重新开始。", { fieldIds: ["prefix-boundary"] },
          "i、j 同时前进一步，并为新位置写入候选前缀长度。", { pointerIds: [pointer("build-i"), pointer("build-j")] }
        ), { title: "回到前缀起点", formula: "j = 0", codeLine: 3 });
      } else {
        state.comparisons += 1;
        write("compare-prefix-suffix", before, state, action(
          `比较模式串 P[${i}]=${p[i]} 与 P[${j}]=${p[j]}。`, { cellIds: [cell("pattern", i), cell("pattern", j)], pointerIds: [pointer("build-i"), pointer("build-j")] },
          p[i] === p[j] ? "两字符相等，现有相等前后缀可以再延长 1 位。" : "两字符不等，较长候选失败，但其更短边界仍可能成立。",
          { cellIds: [cell("pattern", i), cell("pattern", j)] },
          p[i] === p[j] ? "准备同时推进 i、j。" : `令 j←next[${j}]=${state.next[j]}，i 不回退。`,
          { pointerIds: [pointer("build-j")], cellIds: [cell("next", j)] }
        ), { title: "比较前缀与后缀末字符", formula: `${p[i]} ${p[i] === p[j] ? "=" : "≠"} ${p[j]}`, codeLine: 2 });
        if (p[i] !== p[j]) {
          const oldJ = j;
          j = state.next[j];
          before = clone(state);
          state.buildJ = j;
          write("fallback-prefix", before, state, action(
            `观察 next[${oldJ}] 和仍固定在 P[${i}] 的 i。`, { cellIds: [cell("next", oldJ), cell("pattern", i)] },
            `next[${oldJ}]=${j} 给出下一个仍可能成立的前缀位置。`, { cellIds: [cell("next", oldJ)] },
            `j 从 ${oldJ} 移到 ${j}，主构造游标 i 保持不动。`, { pointerIds: [pointer("build-j")] }
          ), { title: "沿 next 链缩短候选", formula: `j ← next[${oldJ}] = ${j}`, codeLine: 4, motions: [{ objectId: pointer("build-j"), from: cell("pattern", oldJ), to: j ? cell("pattern", j) : "kmp:prefix-zero" }] });
          continue;
        }
      }
      const oldI = i;
      const oldJ = j;
      i += 1;
      j += 1;
      before = clone(state);
      state.buildI = i;
      state.buildJ = j;
      state.next[i] = j;
      write("write-next", before, state, action(
        `观察刚确认的边界和待写位置 next[${i}]。`, { cellIds: [cell("pattern", oldI), cell("next", i)] },
        `P[1..${j - 1}] 与 P[${i - j + 1}..${i - 1}] 相等，失配后可从 P[${j}] 继续。`, { fieldIds: ["prefix-suffix"], cellIds: [cell("next", i)] },
        `写入 next[${i}]=${j}，i、j 同步推进。`, { cellIds: [cell("next", i)], pointerIds: [pointer("build-i"), pointer("build-j")] }
      ), { title: "写入下一项 next", formula: `next[${i}] = ${j}`, codeLine: 5, motions: [{ objectId: pointer("build-i"), from: cell("pattern", oldI), to: cell("pattern", i) }, ...(oldJ ? [{ objectId: pointer("build-j"), from: cell("pattern", oldJ), to: cell("pattern", j) }] : [])] });
    }

    const tables = computeTables(input.pattern);
    for (let index = 1; index <= input.pattern.length; index += 1) {
      before = clone(state);
      state.nextval[index] = tables.nextval[index];
      write("derive-nextval", before, state, action(
        `比较 P[${index}] 与 next[${index}] 指向的字符。`, { cellIds: [cell("pattern", index), cell("next", index)] },
        tables.next[index] > 0 && p[index] === p[tables.next[index]] ? "回退后仍会比较相同字符，会发生必然重复失配。" : "回退位置不会立即重复同一次字符比较。",
        { cellIds: [cell("pattern", index), cell("next", index)] },
        `写入 nextval[${index}]=${tables.nextval[index]}。`, { cellIds: [cell("nextval", index)] }
      ), { title: "由 next 推出 nextval", formula: `nextval[${index}] = ${tables.nextval[index]}`, codeLine: 6 });
    }
    before = clone(state);
    state.complete = true;
    write("complete", before, state, action(
      "检查完整模式串、next 与 nextval 两行。", { rowIds: ["kmp:row:pattern", "kmp:row:next", "kmp:row:nextval"] },
      "每一项都只依赖已经完成的更短前缀边界。", { fieldIds: ["table-invariant"] },
      "两张失配表构造完成，可直接用于匹配而不回退主串指针。", { fieldIds: ["complete"] }
    ), { title: "失配表构造完成", formula: `比较 ${state.comparisons} 次`, codeLine: 7 });
    return { ...input, mode: "build", tables, steps, result: tables };
  }

  function buildMatchSteps(input, mode) {
    const steps = [];
    const write = stepWriter(steps);
    const state = baseState(input, mode);
    const table = mode === "nextval" ? state.nextval : state.next;
    let i = 1;
    let j = 1;
    let before = clone(state);
    write("initialize", before, state, action(
      "观察完整主串、完整模式串及两指针的初始位置。", { rowIds: ["kmp:row:text", "kmp:row:pattern"], pointerIds: [pointer("i"), pointer("j")] },
      "从 T[1] 与 P[1] 开始；模式串左端与当前候选起点对齐。", { fieldIds: ["alignment"] },
      "建立第一个候选匹配窗口。", { fieldIds: ["candidate-window"] }
    ), { title: "建立匹配窗口", formula: `${mode === "nextval" ? "nextval" : "next"} 模式`, codeLine: 1 });

    let guard = 0;
    while (i <= input.text.length && j <= input.pattern.length && guard < 200) {
      guard += 1;
      if (j === 0) {
        const oldI = i;
        before = clone(state);
        i += 1;
        j = 1;
        state.i = i;
        state.j = j;
        state.alignmentStart = i;
        write("advance-after-zero", before, state, action(
          `观察已无可复用前缀的 T[${oldI}]。`, { cellIds: [cell("text", oldI)], pointerIds: [pointer("i")] },
          "j=0 表示所有非空前缀候选均失败，只能让主串前进一位。", { fieldIds: ["no-prefix"] },
          `i 移到 ${i}，j 回到 1，模式串整体与新候选起点对齐。`, { pointerIds: [pointer("i"), pointer("j")], fieldIds: ["alignment"] }
        ), { title: "主串前进一步", formula: `i←${i}, j←1`, codeLine: 5, motions: [{ objectId: pointer("i"), from: cell("text", oldI), to: cell("text", i) }, { objectId: "kmp:pattern-row", from: alignment(state.alignmentStart - 1), to: alignment(state.alignmentStart) }] });
        continue;
      }
      before = clone(state);
      state.comparisons += 1;
      write("compare", before, state, action(
        `比较 T[${i}]=${input.text[i - 1]} 与 P[${j}]=${input.pattern[j - 1]}。`, { cellIds: [cell("text", i), cell("pattern", j)], pointerIds: [pointer("i"), pointer("j")] },
        input.text[i - 1] === input.pattern[j - 1] ? "字符相等，当前候选窗口继续成立。" : "字符失配；主串 i 不回退，只缩短模式串的已匹配前缀。",
        { cellIds: [cell("text", i), cell("pattern", j)] },
        input.text[i - 1] === input.pattern[j - 1] ? "准备同步推进 i、j。" : `查 ${mode}[${j}]=${table[j]}，确定新的 j。`,
        { cellIds: [cell(mode, j)], pointerIds: [pointer("j")] }
      ), { title: "比较当前字符", formula: `${input.text[i - 1]} ${input.text[i - 1] === input.pattern[j - 1] ? "=" : "≠"} ${input.pattern[j - 1]}`, codeLine: 2 });

      if (input.text[i - 1] === input.pattern[j - 1]) {
        const oldI = i;
        const oldJ = j;
        before = clone(state);
        i += 1;
        j += 1;
        state.i = i;
        state.j = j;
        write("advance-both", before, state, action(
          `观察已经匹配的 T[${oldI}] 与 P[${oldJ}]。`, { cellIds: [cell("text", oldI), cell("pattern", oldJ)] },
          "相等字符已经纳入当前匹配前缀，不需要改变候选起点。", { fieldIds: ["matched-prefix"] },
          `i、j 同步移到 ${i}、${j}。`, { pointerIds: [pointer("i"), pointer("j")] }
        ), { title: "扩大已匹配前缀", formula: `i←${i}, j←${j}`, codeLine: 3, motions: [{ objectId: pointer("i"), from: cell("text", oldI), to: cell("text", i) }, { objectId: pointer("j"), from: cell("pattern", oldJ), to: cell("pattern", j) }] });
      } else {
        const oldJ = j;
        const oldStart = state.alignmentStart;
        before = clone(state);
        j = table[j];
        state.j = j;
        state.alignmentStart = i - j + 1;
        write("fallback", before, state, action(
          `观察 ${mode}[${oldJ}]=${j} 和保持不动的主串指针 i=${i}。`, { cellIds: [cell(mode, oldJ), cell("text", i)], pointerIds: [pointer("i")] },
          "失配表保留仍可能相等的最长边界，因此不必把 i 移回候选起点。", { fieldIds: ["no-text-backtrack"] },
          `j 从 ${oldJ} 回退到 ${j}；模式串从起点 ${oldStart} 平移到 ${state.alignmentStart}。`, { pointerIds: [pointer("j")], fieldIds: ["alignment"] }
        ), { title: "沿失配表移动模式串", formula: `j←${mode}[${oldJ}]=${j}`, codeLine: 4, motions: [{ objectId: pointer("j"), from: cell("pattern", oldJ), to: j ? cell("pattern", j) : "kmp:prefix-zero" }, { objectId: "kmp:pattern-row", from: alignment(oldStart), to: alignment(state.alignmentStart) }] });
      }
    }
    fail(guard < 200, "KMP 匹配没有在预期步数内终止。" );
    before = clone(state);
    state.i = i;
    state.j = j;
    state.complete = true;
    state.result = j > input.pattern.length ? i - input.pattern.length : -1;
    write("complete", before, state, action(
      "检查模式串指针是否越过末位，以及主串是否耗尽。", { pointerIds: [pointer("i"), pointer("j")], rowIds: ["kmp:row:text", "kmp:row:pattern"] },
      state.result > 0 ? "j=m+1，说明模式串全部字符已连续匹配。" : "i=n+1 且模式串未完成，主串中不存在该模式。",
      { fieldIds: ["termination"] },
      state.result > 0 ? `匹配成功，起始位置为 ${state.result}。` : "匹配失败，返回 -1。",
      { fieldIds: ["complete", "match-result"] }
    ), { title: state.result > 0 ? "匹配成功" : "匹配失败", formula: state.result > 0 ? `pos=${state.result}` : "pos=-1", codeLine: 6 });
    return { ...input, mode, table: clone(table), tables: computeTables(input.pattern), steps, result: state.result, comparisons: state.comparisons };
  }

  function buildScenario(text, pattern, mode = "next") {
    const input = normalizeInput(text, pattern);
    return mode === "build" ? buildTableSteps(input) : buildMatchSteps(input, mode === "nextval" ? "nextval" : "next");
  }

  return { PRESETS, normalizeInput, computeTables, buildScenario, clone, cell, pointer, alignment };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/kmp-model.js");
