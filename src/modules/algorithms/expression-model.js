(function attachExpressionModel(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ExpressionModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createExpressionModel() {
  "use strict";

  const PRESETS = [
    { id: "precedence", label: "优先级、括号与幂", expression: "3 + 4 * 2 / (1 - 5) ^ 2" },
    { id: "parentheses", label: "两组括号", expression: "(8 + 2) * (7 - 3)" },
    { id: "right-associative", label: "幂运算右结合", expression: "2 ^ 3 ^ 2" }
  ];
  const PRECEDENCE = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 3 };
  const RIGHT_ASSOCIATIVE = new Set(["^"]);
  const REF_FIELDS = ["tokenIds", "itemIds", "slotIds", "fieldIds"];

  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function fail(condition, message) { if (!condition) throw new TypeError(message); }
  function isOperator(value) { return Object.prototype.hasOwnProperty.call(PRECEDENCE, value); }
  function tokenId(index) { return `expr:token:${String(index).padStart(2, "0")}`; }
  function inputSlot(index) { return `expr:input:${index}`; }
  function operatorSlot(index) { return `expr:operator:${index}`; }
  function postfixSlot(index) { return `expr:postfix:${index}`; }
  function valueSlot(index) { return `expr:value:${index}`; }

  function tokenize(input) {
    fail(typeof input === "string", "表达式必须是文本。" );
    fail(!/\d\s+\d/.test(input), "一个数的数字之间不能用空格分隔。" );
    const compact = input.replace(/\s+/g, "");
    fail(compact.length > 0, "表达式不能为空。" );
    const raw = compact.match(/(?:\d+(?:\.\d+)?)|[()+\-*/^]/g) || [];
    fail(raw.join("") === compact, "表达式只能包含非负数、括号和 + - * / ^ 运算符；暂不处理一元负号。" );
    fail(raw.length <= 24, "一次最多演示 24 个记号，避免步骤过密。" );
    let depth = 0;
    let expectOperand = true;
    raw.forEach((text, index) => {
      if (/^\d/.test(text)) {
        fail(expectOperand, `第 ${index + 1} 个记号 ${text} 前缺少运算符。`);
        expectOperand = false;
      } else if (text === "(") {
        fail(expectOperand, `第 ${index + 1} 个左括号前缺少运算符。`);
        depth += 1;
      } else if (text === ")") {
        fail(!expectOperand && depth > 0, `第 ${index + 1} 个右括号没有可闭合的完整子表达式。`);
        depth -= 1;
        expectOperand = false;
      } else {
        fail(!expectOperand, `运算符 ${text} 左侧缺少操作数。`);
        expectOperand = true;
      }
    });
    fail(depth === 0, "左右括号数量不匹配。" );
    fail(!expectOperand, "表达式不能以运算符或左括号结束。" );
    return raw.map((text, index) => ({
      id: tokenId(index),
      text,
      type: /^\d/.test(text) ? "operand" : isOperator(text) ? "operator" : text === "(" ? "left-paren" : "right-paren",
      value: /^\d/.test(text) ? Number(text) : null,
      sourceIndex: index
    }));
  }

  function emptyRefs(overrides = {}) {
    const refs = Object.fromEntries(REF_FIELDS.map(name => [name, []]));
    Object.entries(overrides).forEach(([name, values]) => { refs[name] = [...new Set(values || [])]; });
    return refs;
  }
  function stage(text, refs) { return { text, refs: emptyRefs(refs) }; }
  function action(lookText, lookRefs, decisionText, decisionRefs, resultText, resultRefs) {
    return { look: stage(lookText, lookRefs), decision: stage(decisionText, decisionRefs), result: stage(resultText, resultRefs) };
  }

  function writer(steps) {
    let number = 0;
    return function write(atom, beforeState, state, actionValue, options = {}) {
      number += 1;
      const id = `expression:step:${String(number).padStart(3, "0")}`;
      steps.push({
        id, atom, title: options.title || atom, formula: options.formula || "", codeLine: options.codeLine || 0,
        beforeState: clone(beforeState), state: clone(state), action: actionValue,
        motions: (options.motions || []).map((motion, index) => ({ id: `${id}:motion:${index}`, ...motion })),
        delta: clone(options.delta || { movedItemIds: [], changedSlotIds: [], changedFieldIds: [] })
      });
    };
  }

  function shouldPop(top, incoming) {
    if (!top || top.text === "(") return false;
    return PRECEDENCE[top.text] > PRECEDENCE[incoming.text]
      || (PRECEDENCE[top.text] === PRECEDENCE[incoming.text] && !RIGHT_ASSOCIATIVE.has(incoming.text));
  }

  function applyOperator(symbol, left, right) {
    if (symbol === "+") return left + right;
    if (symbol === "-") return left - right;
    if (symbol === "*") return left * right;
    if (symbol === "/") {
      fail(right !== 0, "求值过程中出现除以 0。" );
      return left / right;
    }
    if (symbol === "^") return left ** right;
    throw new TypeError(`未知运算符：${symbol}`);
  }

  function buildSteps(input) {
    const tokens = tokenize(input);
    const state = {
      phase: "convert",
      tokens,
      cursor: 0,
      activeTokenId: null,
      operatorStack: [],
      postfix: [],
      evaluationCursor: null,
      valueStack: [],
      comparison: null,
      calculation: null,
      discardedTokenId: null,
      result: null,
      complete: false
    };
    const steps = [];
    const write = writer(steps);
    write("initialize", state, state, action(
      "观察完整中缀表达式、空运算符栈和空后缀序列。",
      { tokenIds: tokens.map(token => token.id), fieldIds: ["input-cursor"] },
      "扫描过程不能改变尚未读取的输入；运算符栈负责暂存尚不能输出的运算符。",
      { fieldIds: ["operator-stack", "postfix"] },
      "游标从第一个记号开始，后缀序列将按最终求值顺序增长。",
      { fieldIds: ["input-cursor", "postfix"] }
    ), { title: "准备扫描中缀表达式", formula: tokens.map(token => token.text).join(" "), codeLine: 1 });

    tokens.forEach((token, index) => {
      let before = clone(state);
      state.cursor = index;
      state.activeTokenId = token.id;
      state.discardedTokenId = null;
      state.calculation = null;
      write("read-token", before, state, action(
        `读取输入第 ${index + 1} 个记号 ${token.text}。`,
        { tokenIds: [token.id], slotIds: [inputSlot(index)], fieldIds: ["input-cursor"] },
        `它是${token.type === "operand" ? "操作数" : token.type === "operator" ? "运算符" : token.type === "left-paren" ? "左括号" : "右括号"}，选择对应处理分支。`,
        { tokenIds: [token.id], fieldIds: [token.type] },
        "保持完整输入可见，只移动当前记号或栈顶记号。",
        { tokenIds: [token.id] }
      ), { title: `读取 ${token.text}`, formula: `cursor = ${index}`, codeLine: 2 });

      if (token.type === "operand") {
        before = clone(state);
        state.postfix.push(token);
        state.cursor = index + 1;
        write("emit-operand", before, state, action(
          `定位操作数 ${token.text} 与后缀序列下一个空位。`,
          { tokenIds: [token.id], slotIds: [inputSlot(index), postfixSlot(state.postfix.length - 1)] },
          "操作数在后缀表达式中的相对位置立即确定，不需要进入运算符栈。",
          { tokenIds: [token.id], fieldIds: ["postfix"] },
          `${token.text} 直接追加到后缀序列。`,
          { tokenIds: [token.id], slotIds: [postfixSlot(state.postfix.length - 1)] }
        ), {
          title: "操作数直接输出", formula: `postfix ← ${token.text}`, codeLine: 3,
          motions: [{ kind: "move", objectId: token.id, from: inputSlot(index), to: postfixSlot(state.postfix.length - 1), label: "追加到后缀序列" }],
          delta: { movedItemIds: [token.id], changedSlotIds: [postfixSlot(state.postfix.length - 1)], changedFieldIds: ["postfix"] }
        });
        return;
      }

      if (token.type === "left-paren") {
        before = clone(state);
        state.operatorStack.push(token);
        state.cursor = index + 1;
        write("push-left-paren", before, state, action(
          "观察左括号与当前运算符栈顶。",
          { tokenIds: [token.id], fieldIds: ["operator-stack:top"] },
          "左括号建立新的优先级边界，在遇到配对右括号前不能输出。",
          { tokenIds: [token.id], fieldIds: ["parenthesis-boundary"] },
          "左括号压入运算符栈。",
          { tokenIds: [token.id], slotIds: [operatorSlot(state.operatorStack.length - 1)] }
        ), {
          title: "左括号入栈", formula: "push (", codeLine: 4,
          motions: [{ kind: "push", objectId: token.id, from: inputSlot(index), to: operatorSlot(state.operatorStack.length - 1), label: "左括号入栈" }],
          delta: { movedItemIds: [token.id], changedSlotIds: [operatorSlot(state.operatorStack.length - 1)], changedFieldIds: ["operator-stack"] }
        });
        return;
      }

      if (token.type === "operator") {
        while (shouldPop(state.operatorStack.at(-1), token)) {
          const top = state.operatorStack.at(-1);
          before = clone(state);
          state.comparison = { incomingId: token.id, topId: top.id, relation: "pop" };
          write("compare-precedence", before, state, action(
            `同时观察入栈运算符 ${token.text} 与栈顶 ${top.text}。`,
            { tokenIds: [token.id, top.id], fieldIds: ["precedence"] },
            `${top.text} 的优先级${PRECEDENCE[top.text] > PRECEDENCE[token.text] ? "更高" : "相同且来项为左结合"}，必须先输出栈顶。`,
            { tokenIds: [token.id, top.id], fieldIds: ["associativity"] },
            `先弹出 ${top.text}，再重新比较新的栈顶。`,
            { tokenIds: [top.id], fieldIds: ["operator-stack:top"] }
          ), { title: "比较运算符优先级", formula: `${top.text} ≽ ${token.text}`, codeLine: 6 });

          before = clone(state);
          const fromIndex = state.operatorStack.length - 1;
          state.operatorStack.pop();
          state.postfix.push(top);
          write("pop-operator", before, state, action(
            `定位栈顶 ${top.text} 与后缀序列空位。`,
            { tokenIds: [top.id], slotIds: [operatorSlot(fromIndex), postfixSlot(state.postfix.length - 1)] },
            "这个运算符的两个操作数已经或将先于它输出，当前可以确定其后缀位置。",
            { tokenIds: [top.id], fieldIds: ["postfix"] },
            `${top.text} 从运算符栈弹出并追加到后缀序列。`,
            { tokenIds: [top.id], slotIds: [postfixSlot(state.postfix.length - 1)] }
          ), {
            title: "弹出高优先级运算符", formula: `postfix ← ${top.text}`, codeLine: 7,
            motions: [{ kind: "pop", objectId: top.id, from: operatorSlot(fromIndex), to: postfixSlot(state.postfix.length - 1), label: "弹出到后缀序列" }],
            delta: { movedItemIds: [top.id], changedSlotIds: [operatorSlot(fromIndex), postfixSlot(state.postfix.length - 1)], changedFieldIds: ["operator-stack", "postfix"] }
          });
        }
        before = clone(state);
        state.operatorStack.push(token);
        state.cursor = index + 1;
        state.comparison = null;
        write("push-operator", before, state, action(
          `观察运算符 ${token.text} 和当前栈顶。`,
          { tokenIds: [token.id], fieldIds: ["operator-stack:top"] },
          "没有尚未输出的高优先级运算符需要先处理。",
          { tokenIds: [token.id], fieldIds: ["precedence"] },
          `${token.text} 压入运算符栈，等待后续记号决定何时输出。`,
          { tokenIds: [token.id], slotIds: [operatorSlot(state.operatorStack.length - 1)] }
        ), {
          title: "当前运算符入栈", formula: `push ${token.text}`, codeLine: 8,
          motions: [{ kind: "push", objectId: token.id, from: inputSlot(index), to: operatorSlot(state.operatorStack.length - 1), label: "运算符入栈" }],
          delta: { movedItemIds: [token.id], changedSlotIds: [operatorSlot(state.operatorStack.length - 1)], changedFieldIds: ["operator-stack"] }
        });
        return;
      }

      while (state.operatorStack.length && state.operatorStack.at(-1).text !== "(") {
        const top = state.operatorStack.at(-1);
        before = clone(state);
        const fromIndex = state.operatorStack.length - 1;
        state.operatorStack.pop();
        state.postfix.push(top);
        write("close-paren-pop", before, state, action(
          `观察右括号与栈顶运算符 ${top.text}。`,
          { tokenIds: [token.id, top.id], slotIds: [operatorSlot(fromIndex)] },
          "尚未遇到配对左括号，括号内运算符必须依次输出。",
          { tokenIds: [token.id, top.id], fieldIds: ["parenthesis-boundary"] },
          `${top.text} 弹出到后缀序列，右括号继续向栈内匹配。`,
          { tokenIds: [top.id], slotIds: [postfixSlot(state.postfix.length - 1)] }
        ), {
          title: "输出括号内运算符", formula: `postfix ← ${top.text}`, codeLine: 10,
          motions: [{ kind: "pop", objectId: top.id, from: operatorSlot(fromIndex), to: postfixSlot(state.postfix.length - 1), label: "括号内运算符出栈" }],
          delta: { movedItemIds: [top.id], changedSlotIds: [operatorSlot(fromIndex), postfixSlot(state.postfix.length - 1)], changedFieldIds: ["operator-stack", "postfix"] }
        });
      }
      fail(state.operatorStack.length > 0, "右括号没有匹配的左括号。" );
      before = clone(state);
      const leftParen = state.operatorStack.pop();
      const fromIndex = state.operatorStack.length;
      state.cursor = index + 1;
      state.discardedTokenId = leftParen.id;
      write("discard-parentheses", before, state, action(
        "同时观察当前右括号和栈顶配对左括号。",
        { tokenIds: [token.id, leftParen.id], slotIds: [operatorSlot(fromIndex), inputSlot(index)] },
        "括号只控制优先级，不属于后缀表达式。",
        { tokenIds: [token.id, leftParen.id], fieldIds: ["parenthesis-boundary"] },
        "弹出左括号并与右括号一起丢弃。",
        { tokenIds: [leftParen.id, token.id], fieldIds: ["discard"] }
      ), {
        title: "消去配对括号", formula: "discard ( )", codeLine: 11,
        motions: [{ kind: "discard", objectId: leftParen.id, from: operatorSlot(fromIndex), to: "expr:discard", label: "移除左括号" }],
        delta: { movedItemIds: [leftParen.id], changedSlotIds: [operatorSlot(fromIndex)], changedFieldIds: ["operator-stack", "discard"] }
      });
    });

    while (state.operatorStack.length) {
      const top = state.operatorStack.at(-1);
      fail(top.text !== "(", "存在未闭合的左括号。" );
      const before = clone(state);
      const fromIndex = state.operatorStack.length - 1;
      state.operatorStack.pop();
      state.postfix.push(top);
      write("drain-operator", before, state, action(
        `输入已经读完，观察运算符栈顶 ${top.text}。`,
        { tokenIds: [top.id], slotIds: [operatorSlot(fromIndex)] },
        "没有后续记号会改变它的输出次序，且栈中已无括号边界。",
        { fieldIds: ["input-finished", "operator-stack:top"] },
        `${top.text} 弹出并追加到后缀序列。`,
        { tokenIds: [top.id], slotIds: [postfixSlot(state.postfix.length - 1)] }
      ), {
        title: "清空运算符栈", formula: `postfix ← ${top.text}`, codeLine: 13,
        motions: [{ kind: "pop", objectId: top.id, from: operatorSlot(fromIndex), to: postfixSlot(state.postfix.length - 1), label: "清栈输出" }],
        delta: { movedItemIds: [top.id], changedSlotIds: [operatorSlot(fromIndex), postfixSlot(state.postfix.length - 1)], changedFieldIds: ["operator-stack", "postfix"] }
      });
    }

    let before = clone(state);
    state.phase = "evaluate";
    state.activeTokenId = null;
    state.evaluationCursor = 0;
    state.calculation = null;
    write("begin-evaluation", before, state, action(
      "观察已经完成的后缀序列和空操作数栈。",
      { tokenIds: state.postfix.map(token => token.id), fieldIds: ["postfix", "value-stack"] },
      "后缀序列已经消除优先级和括号；从左到右扫描即可求值。",
      { fieldIds: ["postfix-ready"] },
      "求值游标从第一个后缀记号开始。",
      { fieldIds: ["evaluation-cursor"] }
    ), { title: "切换到后缀求值", formula: state.postfix.map(token => token.text).join(" "), codeLine: 14 });

    state.postfix.forEach((token, index) => {
      before = clone(state);
      state.evaluationCursor = index;
      state.activeTokenId = token.id;
      write("read-postfix", before, state, action(
        `读取后缀序列第 ${index + 1} 项 ${token.text}。`,
        { tokenIds: [token.id], slotIds: [postfixSlot(index)], fieldIds: ["evaluation-cursor"] },
        token.type === "operand" ? "操作数直接压栈，等待成为某个运算符的参数。" : "二元运算符需要从栈顶依次弹出右、左操作数。",
        { tokenIds: [token.id], fieldIds: [token.type === "operand" ? "operand" : "operator"] },
        "只处理当前记号，已经扫描的后缀序列保持不变。",
        { tokenIds: [token.id] }
      ), { title: `求值读取 ${token.text}`, formula: `k = ${index}`, codeLine: 15 });

      if (token.type === "operand") {
        before = clone(state);
        const item = { id: `expr:value:${token.id}`, value: token.value, sourceTokenId: token.id, expression: token.text };
        state.valueStack.push(item);
        state.evaluationCursor = index + 1;
        write("push-value", before, state, action(
          `定位操作数 ${token.text} 和操作数栈顶空位。`,
          { tokenIds: [token.id], slotIds: [postfixSlot(index), valueSlot(state.valueStack.length - 1)] },
          "操作数无需立即计算，必须保留到遇到运算符。",
          { tokenIds: [token.id], fieldIds: ["value-stack:top"] },
          `${token.text} 压入操作数栈。`,
          { itemIds: [item.id], slotIds: [valueSlot(state.valueStack.length - 1)] }
        ), {
          title: "操作数入栈", formula: `push ${token.text}`, codeLine: 16,
          motions: [{ kind: "push", objectId: item.id, from: postfixSlot(index), to: valueSlot(state.valueStack.length - 1), label: "操作数入栈" }],
          delta: { movedItemIds: [item.id], changedSlotIds: [valueSlot(state.valueStack.length - 1)], changedFieldIds: ["value-stack"] }
        });
        return;
      }

      fail(state.valueStack.length >= 2, `运算符 ${token.text} 缺少两个操作数。` );
      before = clone(state);
      const rightIndex = state.valueStack.length - 1;
      const leftIndex = state.valueStack.length - 2;
      const right = state.valueStack.pop();
      const left = state.valueStack.pop();
      const resultValue = applyOperator(token.text, left.value, right.value);
      const result = {
        id: `expr:result:${String(index).padStart(2, "0")}`,
        value: resultValue,
        sourceTokenId: token.id,
        expression: `(${left.expression}${token.text}${right.expression})`
      };
      state.valueStack.push(result);
      state.calculation = { left, right, operator: token, result };
      state.evaluationCursor = index + 1;
      write("apply-operator", before, state, action(
        `观察栈顶两个值：先弹出的 ${right.value} 是右操作数，后弹出的 ${left.value} 是左操作数。`,
        { itemIds: [left.id, right.id], slotIds: [valueSlot(leftIndex), valueSlot(rightIndex)], tokenIds: [token.id] },
        `按 left ${token.text} right 计算，即 ${left.value} ${token.text} ${right.value} = ${resultValue}；减法和除法不能颠倒。`,
        { itemIds: [left.id, right.id], tokenIds: [token.id], fieldIds: ["operand-order"] },
        `两个操作数出栈，结果 ${resultValue} 压回操作数栈。`,
        { itemIds: [result.id], slotIds: [valueSlot(state.valueStack.length - 1)], fieldIds: ["calculator"] }
      ), {
        title: "弹出两个操作数并计算", formula: `${left.value} ${token.text} ${right.value} = ${resultValue}`, codeLine: 18,
        motions: [
          { kind: "pop", objectId: left.id, from: valueSlot(leftIndex), to: "expr:calc:left", label: "左操作数进入运算单元" },
          { kind: "pop", objectId: right.id, from: valueSlot(rightIndex), to: "expr:calc:right", label: "右操作数进入运算单元" },
          { kind: "push", objectId: result.id, from: "expr:calc:result", to: valueSlot(state.valueStack.length - 1), label: "结果压栈" }
        ],
        delta: { movedItemIds: [left.id, right.id, result.id], changedSlotIds: [valueSlot(leftIndex), valueSlot(rightIndex), valueSlot(state.valueStack.length - 1)], changedFieldIds: ["value-stack", "calculator"] }
      });
    });

    fail(state.valueStack.length === 1, "后缀表达式求值结束时操作数栈不只一个值。" );
    before = clone(state);
    state.phase = "complete";
    state.activeTokenId = null;
    state.evaluationCursor = null;
    state.result = state.valueStack[0].value;
    state.complete = true;
    write("complete", before, state, action(
      "检查输入游标、空运算符栈和只剩一个值的操作数栈。",
      { itemIds: [state.valueStack[0].id], fieldIds: ["operator-stack", "value-stack"] },
      "所有输入和后缀记号均已处理，操作数栈恰好剩一个值。",
      { fieldIds: ["input-finished", "postfix-finished"] },
      `表达式最终结果为 ${state.result}。`,
      { itemIds: [state.valueStack[0].id], fieldIds: ["complete"] }
    ), { title: "转换与求值完成", formula: `result = ${state.result}`, codeLine: 20 });

    const metrics = {
      maxOperatorDepth: Math.max(...steps.map(step => step.state.operatorStack.length)),
      maxValueDepth: Math.max(...steps.map(step => step.state.valueStack.length))
    };
    return { input, tokens: clone(tokens), postfix: state.postfix.map(token => token.text), result: state.result, metrics, steps };
  }

  return { PRESETS, PRECEDENCE, RIGHT_ASSOCIATIVE, tokenize, shouldPop, applyOperator, buildSteps, inputSlot, operatorSlot, postfixSlot, valueSlot, clone };
});

;window.StudyDeskLoading?.confirmScript("assets/algorithms/expression-model.js");
