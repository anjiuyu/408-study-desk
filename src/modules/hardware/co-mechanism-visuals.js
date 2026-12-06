(function attachComputerOrganizationMechanismVisuals(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ComputerOrganizationMechanismVisuals = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildComputerOrganizationMechanismVisuals() {
  "use strict";

  const VIEWPORT = Object.freeze({ width: 1200, height: 650 });
  const viewsByScene = Object.create(null);
  const viewsById = Object.create(null);

  const KIND_LABELS = Object.freeze({
    bit: "位字段",
    register: "寄存器",
    logic: "逻辑部件",
    memory: "存储结构",
    address: "地址",
    data: "数据",
    control: "控制",
    status: "状态",
    timing: "时序",
    device: "设备",
    context: "结构上下文"
  });

  function object(
    visualObjectId,
    label,
    shape,
    x,
    y,
    width,
    height,
    explanation,
    relatedNodeIds,
    knowledgeCardIds,
    options = {}
  ) {
    return {
      visualObjectId,
      label,
      shape,
      x,
      y,
      width,
      height,
      explanation,
      relatedNodeIds: relatedNodeIds || [],
      relatedEdgeIds: options.relatedEdgeIds || [],
      conceptIds: options.conceptIds || [],
      knowledgeCardIds: knowledgeCardIds || [],
      kind: options.kind || "logic",
      secondary: options.secondary || "",
      knowledgeRole: options.knowledgeRole || "core",
      overlapGroup: options.overlapGroup || "",
      rows: options.rows,
      columns: options.columns,
      items: options.items,
      pattern: options.pattern,
      value: options.value
    };
  }

  function edge(
    actionId,
    sourceVisualObjectId,
    targetVisualObjectId,
    label,
    kind,
    explanation,
    options = {}
  ) {
    return {
      actionId,
      sourceVisualObjectId,
      targetVisualObjectId,
      label,
      kind: kind || "data",
      explanation,
      direction: options.direction || "forward",
      sourceSide: options.sourceSide,
      targetSide: options.targetSide,
      labelSide: options.labelSide,
      labelOffset: options.labelOffset || 0,
      labelDistance: options.labelDistance || 24,
      via: options.via || [],
      relatedEdgeIds: options.relatedEdgeIds || [],
      relatedNodeIds: options.relatedNodeIds || [],
      conceptIds: options.conceptIds || [],
      knowledgeCardIds: options.knowledgeCardIds || [],
      decorative: Boolean(options.decorative)
    };
  }

  function addView(sceneId, config) {
    const view = {
      sceneId,
      viewport: VIEWPORT,
      objects: [],
      edges: [],
      steps: [],
      ...config
    };
    if (viewsById[view.id]) throw new Error(`重复的机制视图 ID：${view.id}`);
    viewsById[view.id] = view;
    if (!viewsByScene[sceneId]) viewsByScene[sceneId] = [];
    viewsByScene[sceneId].push(view);
    return view;
  }

  function sequenceLayout(items) {
    const count = items.length;
    if (count <= 4) {
      const width = 220;
      const gap = 55;
      const total = count * width + (count - 1) * gap;
      const startX = (VIEWPORT.width - total) / 2;
      return items.map((item, index) => ({
        ...item,
        x: startX + index * (width + gap),
        y: 235,
        width,
        height: 150
      }));
    }
    const positions = [
      [120, 125], [490, 125], [860, 125],
      [860, 395], [490, 395], [120, 395]
    ];
    return items.map((item, index) => ({
      ...item,
      x: positions[index][0],
      y: positions[index][1],
      width: 220,
      height: 140
    }));
  }

  function addSequenceView(sceneId, config) {
    const laidOut = sequenceLayout(config.items);
    const objects = laidOut.map(item => object(
      item.id,
      item.label,
      item.shape || "register",
      item.x,
      item.y,
      item.width,
      item.height,
      item.explanation,
      item.relatedNodeIds,
      item.knowledgeCardIds || config.knowledgeCardIds,
      {
        kind: item.kind,
        secondary: item.secondary,
        knowledgeRole: item.knowledgeRole,
        rows: item.rows,
        columns: item.columns,
        items: item.items
      }
    ));
    const edges = laidOut.slice(0, -1).map((item, index) => {
      const next = laidOut[index + 1];
      const descending = index === 2 && laidOut.length > 4;
      return edge(
        `${config.id}.step-${index + 1}`,
        item.id,
        next.id,
        config.edgeLabels?.[index] || `${index + 1}`,
        config.edgeKinds?.[index] || "data",
        config.edgeExplanations?.[index] || `${item.label}完成后进入${next.label}。`,
        descending
          ? { sourceSide: "bottom", targetSide: "top" }
          : undefined
      );
    });
    const steps = objects.map((item, index) => ({
      id: `${config.id}.stage-${index + 1}`,
      title: `${index + 1}. ${item.label}`,
      explanation: item.explanation,
      activeObjectIds: [item.visualObjectId],
      activeEdgeIds: index > 0 ? [edges[index - 1]?.actionId].filter(Boolean) : []
    }));
    return addView(sceneId, {
      id: config.id,
      title: config.title,
      kicker: config.kicker,
      hint: config.hint,
      knowledgeCardIds: config.knowledgeCardIds,
      relatedNodeIds: [...new Set(objects.flatMap(item => item.relatedNodeIds))],
      objects,
      edges,
      steps
    });
  }

  function fieldObject(id, label, value, x, width, explanation, nodeIds, cardIds, options = {}) {
    return object(id, label, "bitfield", x, options.y || 240, width, options.height || 150,
      explanation, nodeIds, cardIds, {
        kind: "bit",
        secondary: options.secondary || value,
        value,
        conceptIds: options.conceptIds || []
      });
  }

  function customView(sceneId, id, title, kicker, hint, knowledgeCardIds, objects, edges = [], steps = []) {
    return addView(sceneId, {
      id,
      title,
      kicker,
      hint,
      knowledgeCardIds,
      relatedNodeIds: [...new Set(objects.flatMap(item => item.relatedNodeIds))],
      objects,
      edges,
      steps
    });
  }

  // 数据表示与运算
  customView(
    "register-system",
    "integer-encoding",
    "位模式、补码与数值范围",
    "INTEGER ENCODING",
    "同一组比特保持不变，切换解释规则观察数值和边界怎样变化。",
    ["CO-K042", "CO-K044", "CO-K045", "CO-K047", "CO-K048"],
    [
      fieldObject("encoding.sign", "符号位", "1", 105, 155,
        "最高位在有符号编码中参与符号解释；在无符号数中仍只是普通权值位。",
        ["reg-gpr", "reg-psw"], ["CO-K044", "CO-K047"], { secondary: "bit 7 · 负号/128" }),
      fieldObject("encoding.magnitude", "其余数值位", "011 0101", 260, 570,
        "其余各位的权值由编码规则决定；补码负数不能直接按原码数值位读取。",
        ["reg-gpr"], ["CO-K044", "CO-K045"], { secondary: "bit 6…0" }),
      object("encoding.number-line", "数值范围与零点", "number-line", 140, 455, 920, 95,
        "n 位补码范围为 −2^(n−1) 到 2^(n−1)−1，零只有一种编码。",
        ["reg-gpr"], ["CO-K047", "CO-K048"], { kind: "bit", secondary: "−128  ←  0  →  127" })
    ],
    [
      edge("encoding.interpret", "encoding.sign", "encoding.magnitude", "共同解释", "status",
        "符号位与其余位共同构成完整编码，不能割裂判断。")
    ]
  );

  customView(
    "instruction-format",
    "instruction-format",
    "指令字段与扩展操作码",
    "INSTRUCTION FORMAT",
    "点击字段查看位宽对操作种类、寄存器数量和地址范围的约束。",
    ["CO-K152", "CO-K157", "CO-K158", "CO-K194"],
    [
      fieldObject("instruction.opcode", "操作码", "OP", 90, 260,
        "操作码指出执行哪类操作；扩展操作码用较短格式留下的编码前缀承载更多指令。",
        ["format-opcode", "format-prefix"], ["CO-K157", "CO-K158"], { secondary: "6 位 · 可扩展前缀" }),
      fieldObject("instruction.rs", "源寄存器 rs", "00101", 350, 220,
        "寄存器字段的位数决定可编码的寄存器个数。",
        ["format-register-fields"], ["CO-K152", "CO-K194"], { secondary: "5 位 · 32 个寄存器" }),
      fieldObject("instruction.rt", "目标寄存器 rt", "01010", 570, 220,
        "目标寄存器字段选择写回位置；不同指令格式可以复用该字段表达不同角色。",
        ["format-register-fields"], ["CO-K152", "CO-K194"], { secondary: "5 位" }),
      fieldObject("instruction.imm", "立即数 / 地址码", "0000 0000 1010 01", 790, 320,
        "立即数或地址字段的宽度决定可直接表示的范围，使用时还可能经过符号扩展或拼接。",
        ["format-address-field", "format-mode"], ["CO-K152", "CO-K194"], { secondary: "16 位 · 随格式解释" }),
      object("instruction.prefix-tree", "扩展操作码前缀树", "tree", 280, 450, 640, 120,
        "短操作码不能成为长操作码的前缀；被保留的编码继续向下扩展。",
        ["format-prefix"], ["CO-K157", "CO-K158"], { kind: "bit", secondary: "短码 → 保留前缀 → 长码" })
    ]
  );

  customView(
    "call-stack-frame",
    "call-stack-frame",
    "过程调用与栈帧",
    "CALL STACK FRAME",
    "栈向低地址增长；点击栈项查看由谁建立、何时使用和何时回收。",
    ["CO-K192"],
    [
      object("stack.arguments", "调用参数", "stack", 390, 95, 420, 90,
        "调用者按约定把未能放入寄存器的参数放入栈中。",
        ["stack-arguments"], ["CO-K192"], { kind: "memory", secondary: "高地址" }),
      object("stack.return", "返回地址", "stack", 390, 185, 420, 90,
        "call 保存返回位置，ret 取回该地址恢复调用者控制流。",
        ["stack-return"], ["CO-K192"], { kind: "address" }),
      object("stack.saved", "保存的寄存器 / 旧帧指针", "stack", 390, 275, 420, 100,
        "按调用约定保存需要由被调用者恢复的寄存器和旧帧指针。",
        ["stack-saved-registers", "stack-frame-pointer"], ["CO-K192"], { kind: "register" }),
      object("stack.locals", "局部变量区", "stack", 390, 375, 420, 120,
        "被调用过程调整 SP 为局部变量和临时数据分配空间。",
        ["stack-locals"], ["CO-K192"], { kind: "memory", secondary: "当前栈帧" }),
      object("stack.sp", "SP", "pointer", 870, 440, 150, 60,
        "SP 指向当前栈顶，入栈、出栈和分配局部空间都会改变它。",
        ["stack-sp"], ["CO-K192"], { kind: "address", secondary: "栈顶指针" }),
      object("stack.direction", "低地址方向", "down-arrow", 160, 160, 120, 330,
        "本示例采用常见的向低地址增长方式；具体体系结构以调用约定为准。",
        ["stack-memory-context"], ["CO-K192"], { kind: "context", knowledgeRole: "context" })
    ],
    [
      edge("stack.sp-points", "stack.sp", "stack.locals", "指向栈顶", "address",
        "SP 当前指向局部变量区底部的栈顶位置。", { sourceSide: "left", targetSide: "right" })
    ]
  );

  customView(
    "adder",
    "complement-add-flags",
    "补码加减与条件标志",
    "ADDER AND FLAGS",
    "加法和减法共用加法器；结果、进位和符号共同产生条件标志。",
    ["CO-K055", "CO-K056", "CO-K057", "CO-K058"],
    [
      object("adder.operand-a", "操作数 A", "register", 85, 120, 220, 110,
        "第一个 n 位补码操作数进入加法器。",
        ["adder-input"], ["CO-K055"], { kind: "register", secondary: "n 位" }),
      object("adder.operand-b", "B / 按位取反 B", "register", 85, 330, 220, 120,
        "做减法时 B 按位取反，并把最低位进位输入置 1，从而实现 A + (−B)。",
        ["adder-input"], ["CO-K055"], { kind: "register", secondary: "加/减选择" }),
      object("adder.core", "n 位加法器", "alu", 440, 205, 300, 190,
        "逐位产生和与进位；串行进位或超前进位只改变进位形成方式。",
        ["adder-full", "adder-ripple", "adder-cla"], ["CO-K055", "CO-K058"], { kind: "logic" }),
      object("adder.result", "结果寄存器", "register", 865, 145, 240, 110,
        "保存 n 位运算结果，超出位宽的最高进位不写入结果本身。",
        ["adder-output"], ["CO-K055"], { kind: "data" }),
      object("adder.flags", "CF · OF · SF · ZF", "status-lamps", 850, 345, 270, 130,
        "CF反映无符号进位/借位，OF反映有符号溢出；SF和ZF来自结果符号与是否为零。",
        ["adder-flags"], ["CO-K056", "CO-K057"], { kind: "status", secondary: "条件标志" })
    ],
    [
      edge("adder.a-in", "adder.operand-a", "adder.core", "A", "data", "操作数 A 进入加法器。"),
      edge("adder.b-in", "adder.operand-b", "adder.core", "B / −B", "data", "操作数 B 或其补码相反数进入加法器。"),
      edge("adder.sum-out", "adder.core", "adder.result", "n 位结果", "data", "加法器低 n 位形成结果。"),
      edge("adder.flag-out", "adder.core", "adder.flags", "进位 · 符号 · 零", "status", "运算中间信息与结果共同形成条件标志。")
    ]
  );

  addSequenceView("muldiv-unit", {
    id: "shift-add-multiply",
    title: "移位加法乘法",
    kicker: "SHIFT-ADD MULTIPLICATION",
    hint: "逐轮检查乘数最低位，决定是否累加被乘数，再整体移位。",
    knowledgeCardIds: ["CO-K059", "CO-K061"],
    items: [
      { id: "multiply.multiplier", label: "检查乘数最低位", shape: "register", explanation: "最低位为1时把被乘数加到部分积；为0时不加。", relatedNodeIds: ["muldiv-source", "muldiv-control"] },
      { id: "multiply.add", label: "条件加法", shape: "alu", explanation: "控制器按当前乘数位决定加被乘数或保持部分积。", relatedNodeIds: ["muldiv-adder", "muldiv-control"] },
      { id: "multiply.partial", label: "更新部分积", shape: "register", explanation: "保存本轮累加后的部分积。", relatedNodeIds: ["muldiv-partial"] },
      { id: "multiply.shift", label: "联合移位", shape: "shifter", explanation: "部分积和乘数按算法方向联合移位，为下一位运算做准备。", relatedNodeIds: ["muldiv-shifter", "muldiv-quotient"] },
      { id: "multiply.count", label: "计数并循环", shape: "counter", explanation: "完成 n 轮后得到 2n 位乘积，否则返回检查下一位。", relatedNodeIds: ["muldiv-counter", "muldiv-control"] }
    ],
    edgeLabels: ["乘数位", "累加", "本轮结果", "下一轮"]
  });

  addSequenceView("muldiv-unit", {
    id: "booth-multiply",
    title: "Booth 补码乘法",
    kicker: "BOOTH MULTIPLICATION",
    hint: "比较相邻乘数位，用01、10边界把连续的1压缩为一次加和一次减。",
    knowledgeCardIds: ["CO-K060", "CO-K062"],
    items: [
      { id: "booth.bits", label: "检查 Q₀Q₋₁", shape: "register", explanation: "00或11不操作，01加被乘数，10减被乘数。", relatedNodeIds: ["muldiv-source", "muldiv-control"] },
      { id: "booth.select", label: "选择 +M / −M / 0", shape: "mux", explanation: "相邻位组合选择本轮加法器输入。", relatedNodeIds: ["muldiv-control"] },
      { id: "booth.add", label: "部分积加减", shape: "alu", explanation: "用同一加法器完成加M、减M或保持。", relatedNodeIds: ["muldiv-adder", "muldiv-partial"] },
      { id: "booth.shift", label: "算术右移", shape: "shifter", explanation: "部分积、乘数和附加位联合算术右移，保持补码符号。", relatedNodeIds: ["muldiv-shifter", "muldiv-quotient"] },
      { id: "booth.repeat", label: "重复 n 轮", shape: "counter", explanation: "每轮处理一个乘数位，结束后联合寄存器给出补码乘积。", relatedNodeIds: ["muldiv-counter", "muldiv-control"] }
    ],
    edgeLabels: ["位型", "控制输入", "本轮部分积", "下一轮"]
  });

  addSequenceView("muldiv-unit", {
    id: "restoring-division",
    title: "恢复余数除法",
    kicker: "RESTORING DIVISION",
    hint: "每轮先移位并试减；余数为负时恢复并上商0，否则保留并上商1。",
    knowledgeCardIds: ["CO-K063", "CO-K064", "CO-K065", "CO-K066"],
    items: [
      { id: "division.shift", label: "余数/商联合移位", shape: "shifter", explanation: "把下一位被除数移入余数，为试减除数做准备。", relatedNodeIds: ["muldiv-shifter", "muldiv-quotient"] },
      { id: "division.subtract", label: "余数试减除数", shape: "alu", explanation: "加减器计算当前余数减除数。", relatedNodeIds: ["muldiv-adder", "muldiv-partial"] },
      { id: "division.sign", label: "检查余数符号", shape: "diamond", explanation: "试减结果非负说明本轮够减，负数说明不够减。", relatedNodeIds: ["muldiv-control", "muldiv-partial"] },
      { id: "division.restore", label: "恢复或保留余数", shape: "register", explanation: "负数时加回除数恢复原余数；非负时保留新余数。", relatedNodeIds: ["muldiv-adder", "muldiv-partial"] },
      { id: "division.quotient", label: "形成商位", shape: "register", explanation: "够减上商1，不够减上商0；完成 n 轮后得到商和余数。", relatedNodeIds: ["muldiv-quotient", "muldiv-counter"] }
    ],
    edgeLabels: ["试减", "符号", "恢复/保留", "商位"]
  });

  customView(
    "floating-point-unit",
    "ieee754-fields",
    "IEEE 754 字段与特殊值",
    "IEEE 754",
    "字段宽度按单精度示例绘制；点击字段查看它在真值与特殊值判断中的作用。",
    ["CO-K067", "CO-K068", "CO-K069", "CO-K070", "CO-K071"],
    [
      fieldObject("float.sign", "符号 S", "0", 90, 150,
        "符号位决定正负；对于零、无穷和NaN仍需结合其他字段判断。",
        ["fpu-significand"], ["CO-K067"], { secondary: "1 位" }),
      fieldObject("float.exponent", "阶码 E", "1000 0010", 240, 340,
        "规格化数的实际指数为阶码减偏置；全0和全1保留给特殊情形。",
        ["fpu-exponent", "fpu-exception"], ["CO-K067", "CO-K069", "CO-K070"], { secondary: "8 位 · 偏置127" }),
      fieldObject("float.fraction", "尾数字段 F", "010 0000 …", 580, 530,
        "规格化数隐含最高位1；非规格化数不含隐含1。",
        ["fpu-significand"], ["CO-K067", "CO-K068"], { secondary: "23 位" }),
      object("float.specials", "0 · 非规格化 · 规格化 · ∞ · NaN", "number-line", 170, 475, 860, 95,
        "阶码和尾数字段的组合决定数值类别；不能只看符号位或阶码。",
        ["fpu-exception"], ["CO-K069", "CO-K070", "CO-K071"], { kind: "status" })
    ]
  );

  addSequenceView("floating-point-unit", {
    id: "floating-addition",
    title: "浮点加减数据路径",
    kicker: "FLOATING-POINT ADD / SUB",
    hint: "依次完成比阶、对阶、尾数运算、规格化、舍入和溢出判断。",
    knowledgeCardIds: ["CO-K072", "CO-K073", "CO-K074", "CO-K075", "CO-K076"],
    items: [
      { id: "fadd.compare", label: "比阶", shape: "comparator", explanation: "比较两个操作数的阶码，确定阶差和较大阶。", relatedNodeIds: ["fpu-exponent"] },
      { id: "fadd.align", label: "对阶移位", shape: "shifter", explanation: "小阶尾数右移，直到两个操作数阶码相同。", relatedNodeIds: ["fpu-align"] },
      { id: "fadd.calculate", label: "尾数加减", shape: "alu", explanation: "按符号和操作类型对已对阶尾数执行加法或减法。", relatedNodeIds: ["fpu-significand"] },
      { id: "fadd.normalize", label: "规格化", shape: "shifter", explanation: "调整尾数与阶码，使结果重新满足规格化形式。", relatedNodeIds: ["fpu-normalize"] },
      { id: "fadd.round", label: "舍入", shape: "logic", explanation: "依据保护位、舍入位和粘滞位按指定舍入方式截断。", relatedNodeIds: ["fpu-round"] },
      { id: "fadd.exception", label: "判溢出与特殊值", shape: "diamond", explanation: "检查阶码上溢、下溢以及无穷、NaN等结果。", relatedNodeIds: ["fpu-exception"] }
    ],
    edgeLabels: ["阶差", "同阶尾数", "中间结果", "规格化结果", "最终字段"]
  });

  // 存储系统
  customView(
    "main-memory",
    "main-memory-physical",
    "主存储器内部结构",
    "MAIN MEMORY ORGANIZATION",
    "地址、读写控制和数据分别进入不同端口，最终在选中单元处汇合。",
    ["CO-K088", "CO-K094", "CO-K110"],
    [
      object("memory.address-buffer", "地址缓冲 MAR", "register", 70, 115, 220, 115,
        "保存当前访问地址并把地址稳定送给译码器。",
        ["memory-address-input"], ["CO-K088", "CO-K110"], { kind: "address" }),
      object("memory.decoder", "地址译码器", "decoder", 385, 105, 235, 135,
        "把二进制地址转换成唯一字线或存储单元选择信号。",
        ["memory-decoder"], ["CO-K094"], { kind: "address" }),
      object("memory.array", "存储矩阵", "array", 760, 80, 330, 260,
        "大量存储单元按行列组织；被译码地址选择其中的目标字。",
        ["memory-array"], ["CO-K088", "CO-K094"], { kind: "memory", rows: 6, columns: 10 }),
      object("memory.control", "读写控制电路", "logic", 90, 405, 250, 125,
        "片选和读写信号决定本次执行读操作还是写操作。",
        ["memory-rw-control"], ["CO-K110"], { kind: "control" }),
      object("memory.rw", "读出放大 / 写入驱动", "alu", 455, 400, 280, 135,
        "读时感知并放大选中单元状态，写时驱动位线改变单元内容。",
        ["memory-data-io", "memory-rw-control"], ["CO-K094"], { kind: "data" }),
      object("memory.data-buffer", "数据缓冲 MDR", "register", 855, 420, 240, 110,
        "读操作接收存储器输出，写操作暂存要写入的数据。",
        ["memory-data-io"], ["CO-K088", "CO-K110"], { kind: "data" })
    ],
    [
      edge("memory.address-select", "memory.address-buffer", "memory.decoder", "地址", "address",
        "地址缓冲向译码器提供稳定地址。"),
      edge("memory.word-select", "memory.decoder", "memory.array", "字线选择", "address",
        "译码器只选中目标行或目标单元。"),
      edge("memory.control-rw", "memory.control", "memory.rw", "读 / 写", "control",
        "控制信号决定读出放大器或写入驱动器工作。"),
      edge("memory.array-rw", "memory.array", "memory.rw", "位线", "data",
        "存储矩阵通过位线与读写电路交换单元状态。", { direction: "bidirectional" }),
      edge("memory.rw-buffer", "memory.rw", "memory.data-buffer", "数据", "data",
        "读出的数据进入MDR，写入数据从MDR送往写入驱动。", { direction: "bidirectional" })
    ]
  );

  customView(
    "main-memory",
    "byte-order-alignment",
    "大小端、边界对齐与结构体填充",
    "BYTE LAYOUT",
    "字节地址从左到右递增；同一数值可切换大小端观察落位方式。",
    ["CO-K080", "CO-K081", "CO-K082"],
    [
      object("layout.addresses", "连续字节地址", "byte-grid", 105, 105, 990, 120,
        "每个格子对应一个按字节编址的存储单元，地址依次递增。",
        ["memory-address-input", "memory-array"], ["CO-K080", "CO-K081"], { kind: "address", columns: 8, items: ["+0", "+1", "+2", "+3", "+4", "+5", "+6", "+7"] }),
      object("layout.big-endian", "大端：高字节放低地址", "byte-grid", 105, 275, 465, 120,
        "多字节数的最高有效字节位于最低地址。",
        ["memory-data-io", "memory-array"], ["CO-K080"], { kind: "data", columns: 4, items: ["12", "34", "56", "78"] }),
      object("layout.little-endian", "小端：低字节放低地址", "byte-grid", 630, 275, 465, 120,
        "多字节数的最低有效字节位于最低地址。",
        ["memory-data-io", "memory-array"], ["CO-K080"], { kind: "data", columns: 4, items: ["78", "56", "34", "12"] }),
      object("layout.padding", "结构体成员与填充", "byte-grid", 210, 465, 780, 110,
        "成员按对齐边界放置，中间和末尾可能产生不保存有效字段的填充字节。",
        ["memory-array"], ["CO-K081", "CO-K082"], { kind: "memory", columns: 8, items: ["char", "填充", "填充", "填充", "int", "int", "int", "int"] })
    ]
  );

  customView(
    "sram",
    "sram-cell-array",
    "SRAM 锁存单元与阵列",
    "SRAM CELL",
    "晶体管级细节低强调；重点观察字线怎样选中一行、位线怎样读写一列。",
    ["CO-K091", "CO-K094"],
    [
      object("sram.decoder", "行地址译码器", "decoder", 80, 190, 230, 150,
        "地址译码器激活唯一字线，选中阵列中的一行。",
        ["sram-address", "sram-row-decoder"], ["CO-K091", "CO-K094"], { kind: "address" }),
      object("sram.array", "SRAM 单元阵列", "array", 440, 90, 420, 350,
        "每个单元由双稳态锁存结构保存1位，只要供电存在就无需刷新。",
        ["sram-array"], ["CO-K091"], { kind: "memory", rows: 8, columns: 10, overlapGroup: "sram-core" }),
      object("sram.wordline", "字线", "bus", 355, 155, 590, 40,
        "字线选通一整行单元，使该行与位线相连。",
        ["sram-wordline"], ["CO-K091"], { kind: "control", overlapGroup: "sram-core" }),
      object("sram.bitlines", "位线 / 反位线", "vertical-bus", 565, 60, 170, 440,
        "成对位线传递互补电平，供读出放大或写入驱动使用。",
        ["sram-column", "sram-rw"], ["CO-K091"], { kind: "data", overlapGroup: "sram-core" }),
      object("sram.cell", "六管锁存单元（上下文）", "latch", 470, 505, 300, 90,
        "锁存器保存稳定的0或1；408重点是静态保持、速度快和无需刷新，不要求逐管分析。",
        ["sram-array"], ["CO-K091"], { kind: "context", knowledgeRole: "context" }),
      object("sram.io", "列选择与读写电路", "mux", 900, 210, 230, 150,
        "列选择器从被选行中挑出目标位组，并连接外部数据端口。",
        ["sram-column", "sram-rw"], ["CO-K091", "CO-K094"], { kind: "data" })
    ],
    [
      edge("sram.row-select", "sram.decoder", "sram.array", "选中一行", "address",
        "行译码结果通过字线选中阵列的一行。"),
      edge("sram.array-io", "sram.array", "sram.io", "位线数据", "data",
        "选中单元经位线与列选择和读写电路交换数据。", { direction: "bidirectional" })
    ]
  );

  customView(
    "dram",
    "dram-cell-refresh",
    "DRAM 单元、地址复用与刷新",
    "DRAM CELL · RAS · CAS",
    "行地址与列地址分时复用同一组地址引脚；读出具有破坏性，必须恢复并周期刷新。",
    ["CO-K092", "CO-K095", "CO-K096", "CO-K097", "CO-K098"],
    [
      object("dram.address-pins", "复用地址引脚", "chip", 60, 120, 210, 145,
        "同一组地址引脚先送行地址，再送列地址，减少芯片引脚数量。",
        ["dram-address"], ["CO-K095"], { kind: "address" }),
      object("dram.row-latch", "RAS 行地址锁存", "register", 350, 80, 230, 120,
        "RAS 有效时锁存行地址并打开目标行。",
        ["dram-row-latch"], ["CO-K095"], { kind: "control" }),
      object("dram.column-latch", "CAS 列地址锁存", "register", 350, 300, 230, 120,
        "CAS 有效时锁存列地址，从已打开行中选择目标列。",
        ["dram-column-latch"], ["CO-K095"], { kind: "control" }),
      object("dram.matrix", "1T1C 存储矩阵", "array", 700, 75, 360, 310,
        "每个单元用一个电容保存电荷，电荷会泄漏，因此必须刷新。",
        ["dram-array"], ["CO-K092", "CO-K097"], { kind: "memory", rows: 8, columns: 12 }),
      object("dram.cell", "电容存储单元", "capacitor", 710, 440, 180, 125,
        "选通晶体管把电容接入位线；读取后需要把被破坏的数据写回恢复。",
        ["dram-array", "dram-sense"], ["CO-K092", "CO-K097"], { kind: "memory" }),
      object("dram.refresh", "刷新计数器", "counter", 950, 440, 190, 120,
        "刷新逻辑周期性选择各行并完成读出恢复，防止电荷衰减丢失。",
        ["dram-refresh", "dram-sense"], ["CO-K096", "CO-K098"], { kind: "control" })
    ],
    [
      edge("dram.row-address", "dram.address-pins", "dram.row-latch", "① 行地址", "address",
        "RAS阶段先锁存行地址。"),
      edge("dram.column-address", "dram.address-pins", "dram.column-latch", "② 列地址", "address",
        "CAS阶段再锁存列地址。"),
      edge("dram.row-open", "dram.row-latch", "dram.matrix", "打开目标行", "control",
        "行译码把整行送入感应放大器。"),
      edge("dram.column-select", "dram.column-latch", "dram.matrix", "选择列", "control",
        "列地址从已打开行中选择目标数据。"),
      edge("dram.refresh-row", "dram.refresh", "dram.matrix", "逐行刷新", "control",
        "刷新计数器依次选择需要恢复的行。")
    ],
    [
      { id: "dram.step-row", title: "1. RAS 锁存行地址", explanation: "先把行地址送入地址引脚并由 RAS 锁存。", activeObjectIds: ["dram.address-pins", "dram.row-latch"], activeEdgeIds: ["dram.row-address"] },
      { id: "dram.step-column", title: "2. CAS 锁存列地址", explanation: "随后同一组引脚改送列地址并由 CAS 锁存。", activeObjectIds: ["dram.address-pins", "dram.column-latch"], activeEdgeIds: ["dram.column-address"] },
      { id: "dram.step-read", title: "3. 选中单元并恢复", explanation: "读出选中单元后，感应放大器把数据重新写回。", activeObjectIds: ["dram.matrix", "dram.cell"], activeEdgeIds: ["dram.row-open", "dram.column-select"] },
      { id: "dram.step-refresh", title: "4. 周期刷新", explanation: "刷新计数器不依赖CPU正常访问，周期性恢复各行。", activeObjectIds: ["dram.refresh", "dram.matrix"], activeEdgeIds: ["dram.refresh-row"] }
    ]
  );

  customView(
    "memory-expansion",
    "memory-chip-expansion",
    "存储芯片位扩展与字扩展",
    "MEMORY CHIP WIRING",
    "地址线、数据线、片选线和控制线分别绘制；点击线路查看为什么并联或译码。",
    ["CO-K111", "CO-K112", "CO-K113", "CO-K114", "CO-K115", "CO-K116"],
    [
      object("expansion.cpu-bus", "CPU 地址/数据/控制端", "bus", 80, 80, 1040, 55,
        "CPU 侧提供地址、读写控制并通过数据总线交换一个完整机器字。",
        ["expansion-address", "expansion-data"], ["CO-K110", "CO-K111"], { kind: "context", knowledgeRole: "context" }),
      object("expansion.decoder", "高位地址片选译码器", "decoder", 85, 240, 230, 150,
        "字扩展时用高位地址选择唯一芯片组，低位地址并联到组内所有芯片。",
        ["expansion-word", "expansion-address"], ["CO-K113", "CO-K114", "CO-K115"], { kind: "address" }),
      object("expansion.chip-a", "芯片组 0", "chip", 420, 205, 240, 190,
        "位扩展时多颗芯片共享地址和控制，各自连接不同数据位。",
        ["expansion-chips", "expansion-bit"], ["CO-K111", "CO-K112"], { kind: "memory", secondary: "低地址范围" }),
      object("expansion.chip-b", "芯片组 1", "chip", 790, 205, 240, 190,
        "字扩展增加可寻址字数，由片选译码器选择当前芯片组。",
        ["expansion-chips", "expansion-word"], ["CO-K113", "CO-K114"], { kind: "memory", secondary: "高地址范围" }),
      object("expansion.data-lanes", "并行数据位 D₀…D₇", "byte-grid", 400, 485, 650, 90,
        "位扩展中每颗窄字长芯片负责总数据字的一部分位，合起来形成完整字长。",
        ["expansion-data", "expansion-bit", "expansion-both"], ["CO-K111", "CO-K112", "CO-K116"], { kind: "data", columns: 8, items: ["D7", "D6", "D5", "D4", "D3", "D2", "D1", "D0"] })
    ],
    [
      edge("expansion.select-a", "expansion.decoder", "expansion.chip-a", "CS₀", "control",
        "高位地址译码产生芯片组0片选。"),
      edge("expansion.select-b", "expansion.decoder", "expansion.chip-b", "CS₁", "control",
        "高位地址译码产生芯片组1片选。", {
          sourceSide: "top",
          targetSide: "top",
          via: [{ x: 200, y: 165 }, { x: 910, y: 165 }],
          labelSide: "below",
          labelDistance: 10
        }),
      edge("expansion.chip-a-data", "expansion.chip-a", "expansion.data-lanes", "数据位", "data",
        "窄芯片并联形成完整数据字。"),
      edge("expansion.chip-b-data", "expansion.chip-b", "expansion.data-lanes", "数据位", "data",
        "被选中的另一芯片组使用同一数据总线。")
    ]
  );

  customView(
    "interleaved-memory",
    "interleaved-banks",
    "多模块低位交叉存储器",
    "INTERLEAVED MEMORY",
    "连续地址轮流落入不同模块；点击地址或模块查看分配与并行时序。",
    ["CO-K103", "CO-K104", "CO-K105", "CO-K106", "CO-K107", "CO-K108"],
    [
      fieldObject("interleave.module-bits", "模块号", "A₁A₀", 95, 220,
        "低位交叉编址用低位选择模块，使连续地址依次落入不同模块。",
        ["interleave-address", "interleave-distributor"], ["CO-K104", "CO-K105"], { secondary: "低2位 · 4模块", y: 150, height: 140 }),
      fieldObject("interleave.inner-bits", "模块内地址", "Aₙ…A₂", 315, 420,
        "其余高位在被选模块内部定位存储字。",
        ["interleave-address", "interleave-distributor"], ["CO-K104", "CO-K105"], { secondary: "高位", y: 150, height: 140 }),
      object("interleave.m0", "M0：地址 0,4,8…", "memory-bank", 80, 360, 230, 115,
        "模块0接收模块号00的地址，可与其他模块错开启动。",
        ["interleave-modules", "interleave-low"], ["CO-K104", "CO-K106"], { kind: "memory" }),
      object("interleave.m1", "M1：地址 1,5,9…", "memory-bank", 350, 360, 230, 115,
        "模块1接收模块号01的地址。",
        ["interleave-modules", "interleave-low"], ["CO-K104", "CO-K106"], { kind: "memory" }),
      object("interleave.m2", "M2：地址 2,6,10…", "memory-bank", 620, 360, 230, 115,
        "模块2接收模块号10的地址。",
        ["interleave-modules", "interleave-low"], ["CO-K104", "CO-K106"], { kind: "memory" }),
      object("interleave.m3", "M3：地址 3,7,11…", "memory-bank", 890, 360, 230, 115,
        "模块3接收模块号11的地址。",
        ["interleave-modules", "interleave-low"], ["CO-K104", "CO-K106"], { kind: "memory" }),
      object("interleave.timeline", "M0 → M1 → M2 → M3 流水启动", "timeline", 160, 525, 880, 80,
        "模块启动间隔小于单模块存取周期时，可形成连续数据吞吐。",
        ["interleave-modules", "interleave-data"], ["CO-K106", "CO-K107", "CO-K108"], { kind: "timing" })
    ],
    [
      edge("interleave.decode", "interleave.module-bits", "interleave.m0", "00", "address",
        "模块号00选择M0。", { sourceSide: "bottom", targetSide: "top" }),
      edge("interleave.decode-3", "interleave.module-bits", "interleave.m3", "11", "address",
        "模块号11选择M3。", { sourceSide: "bottom", targetSide: "top", labelSide: "below", labelDistance: 10 })
    ]
  );

  customView(
    "magnetic-disk",
    "disk-geometry-access",
    "磁盘几何与访问过程",
    "MAGNETIC DISK",
    "点击盘面、磁道、扇区、柱面或磁头，查看它们在容量和访问时间中的角色。",
    ["CO-K118", "CO-K119", "CO-K120"],
    [
      object("disk.platter", "盘片与盘面", "disk", 110, 90, 520, 430,
        "盘面上用同心磁道记录数据，磁道再划分为扇区。",
        ["disk-platter", "disk-track", "disk-sector"], ["CO-K118"], { kind: "device", secondary: "同心磁道 · 扇区", overlapGroup: "disk-assembly" }),
      object("disk.arm", "磁臂", "arm", 600, 175, 370, 95,
        "执行机构移动磁臂，使磁头到达目标柱面。",
        ["disk-arm"], ["CO-K119"], { kind: "device", overlapGroup: "disk-assembly" }),
      object("disk.head", "读写磁头", "head", 520, 250, 165, 90,
        "磁头不接触盘面，在目标磁道上读取或写入磁信号。",
        ["disk-head"], ["CO-K118", "CO-K119"], { kind: "device", overlapGroup: "disk-assembly" }),
      object("disk.cylinder", "柱面", "cylinder", 770, 330, 260, 150,
        "多个盘面上半径相同的磁道共同构成柱面，切换磁头不必重新寻道。",
        ["disk-cylinder"], ["CO-K118"], { kind: "address" }),
      object("disk.time", "寻道 → 旋转等待 → 传输", "timeline", 190, 545, 820, 70,
        "一次随机访问时间由寻道、旋转延迟和数据传输三部分组成。",
        ["disk-arm", "disk-head", "disk-sector"], ["CO-K119", "CO-K120"], { kind: "timing" })
    ],
    [
      edge("disk.arm-head", "disk.arm", "disk.head", "定位", "control",
        "磁臂把磁头移动到目标柱面。"),
      edge("disk.head-platter", "disk.head", "disk.platter", "读 / 写", "data",
        "磁头在目标扇区旋转到下方时传输数据。", { direction: "bidirectional" })
    ],
    [
      { id: "disk.seek", title: "1. 寻道", explanation: "磁臂径向移动到目标柱面。", activeObjectIds: ["disk.arm", "disk.head", "disk.cylinder"], activeEdgeIds: ["disk.arm-head"] },
      { id: "disk.rotate", title: "2. 旋转等待", explanation: "等待目标扇区随盘片旋转到磁头下。", activeObjectIds: ["disk.platter", "disk.head"], activeEdgeIds: [] },
      { id: "disk.transfer", title: "3. 数据传输", explanation: "目标扇区经过磁头时完成读写。", activeObjectIds: ["disk.head", "disk.platter"], activeEdgeIds: ["disk.head-platter"] }
    ]
  );

  customView(
    "ssd",
    "ssd-page-block-ftl",
    "SSD 页、块、FTL 与垃圾回收",
    "SSD FLASH MAPPING",
    "逻辑页经过FTL映射到物理页；更新写产生失效页，块擦除前需迁移有效页。",
    ["CO-K102", "CO-K122"],
    [
      object("ssd.logical", "逻辑页 LBA", "page-grid", 65, 115, 240, 330,
        "主机看到连续逻辑块地址，不直接知道NAND内部物理位置。",
        ["ssd-controller"], ["CO-K102", "CO-K122"], { kind: "address", rows: 6, columns: 2 }),
      object("ssd.ftl", "FTL 映射表", "mapping-table", 400, 165, 260, 230,
        "FTL把逻辑页映射到当前有效物理页，并维护更新后的新位置。",
        ["ssd-ftl"], ["CO-K102", "CO-K122"], { kind: "address" }),
      object("ssd.block-a", "物理块 A", "page-grid", 760, 80, 180, 360,
        "NAND以页为单位读写、以整个块为单位擦除；部分页可能已经失效。",
        ["ssd-page", "ssd-block", "ssd-flash-chips"], ["CO-K102", "CO-K122"], { kind: "memory", rows: 8, columns: 1 }),
      object("ssd.block-b", "物理块 B", "page-grid", 970, 80, 180, 360,
        "更新写通常写入新空闲页，旧物理页标记失效而不是原地覆盖。",
        ["ssd-page", "ssd-block", "ssd-flash-chips"], ["CO-K102", "CO-K122"], { kind: "memory", rows: 8, columns: 1 }),
      object("ssd.gc", "有效页迁移 + 块擦除", "recycle", 700, 500, 390, 90,
        "垃圾回收把仍有效的页迁走，再擦除整块以重新获得空闲页。",
        ["ssd-gc", "ssd-block"], ["CO-K102", "CO-K122"], { kind: "control" })
    ],
    [
      edge("ssd.map", "ssd.logical", "ssd.ftl", "逻辑地址", "address",
        "主机逻辑页先查询FTL。"),
      edge("ssd.locate-a", "ssd.ftl", "ssd.block-a", "物理页", "address",
        "FTL给出当前物理页位置。"),
      edge("ssd.relocate", "ssd.block-a", "ssd.block-b", "更新写 / 迁移", "data",
        "新数据和垃圾回收中的有效页写入另一物理位置。"),
      edge("ssd.erase", "ssd.block-b", "ssd.gc", "回收候选", "control",
        "垃圾回收选择块并安排迁移、擦除。", { labelSide: "below" })
    ]
  );

  customView(
    "mmu-tlb",
    "tlb-page-cache-chain",
    "TLB—页表—Cache 联合访问",
    "ADDRESS TRANSLATION PATH",
    "虚页号先查TLB，必要时查页表；得到物理地址后才进入Cache和主存层次。",
    ["CO-K141", "CO-K142", "CO-K143", "CO-K144", "CO-K145", "CO-K148"],
    [
      fieldObject("vm.vpn", "虚页号 VPN", "1010 0110", 60, 280,
        "虚页号用于查询TLB或页表，不能直接作为物理页框号。",
        ["mmu-virtual-address"], ["CO-K141", "CO-K142"], { y: 95, secondary: "虚拟地址高位" }),
      fieldObject("vm.offset", "页内偏移", "0011 0100", 340, 240,
        "页内偏移在地址转换前后保持不变，直接拼接到物理页框号后。",
        ["mmu-virtual-address", "mmu-physical-address"], ["CO-K141"], { y: 95, secondary: "保持不变" }),
      object("vm.tlb", "TLB 相联查找", "mapping-table", 95, 310, 250, 170,
        "TLB缓存近期页表项；命中时直接得到页框号和保护信息。",
        ["mmu-tlb-cache"], ["CO-K142", "CO-K143"], { kind: "memory" }),
      object("vm.page-table", "主存中的页表", "page-table", 470, 310, 250, 170,
        "TLB未命中时用虚页号查页表；有效位为0会触发缺页异常。",
        ["mmu-page-table"], ["CO-K142", "CO-K144", "CO-K145"], { kind: "memory" }),
      object("vm.physical", "物理页框号 + 页内偏移", "bitfield-wide", 825, 95, 310, 145,
        "合法页框号与原页内偏移拼接形成物理地址。",
        ["mmu-physical-address", "mmu-protection"], ["CO-K141", "CO-K148"], { kind: "address" }),
      object("vm.cache", "Cache / 主存访问", "memory-bank", 845, 340, 270, 150,
        "Cache用物理地址的相应字段查找；Cache未命中与缺页是不同层次事件。",
        ["mmu-cache-context"], ["CO-K143", "CO-K145", "CO-K148"], { kind: "memory" }),
      object("vm.storage", "辅存页面（上下文）", "disk", 480, 520, 240, 90,
        "页表项无效时由操作系统把页面从辅存调入主存，再重新执行原指令。",
        ["mmu-page-table"], ["CO-K144", "CO-K145"], { kind: "context", knowledgeRole: "context" })
    ],
    [
      edge("vm.vpn-tlb", "vm.vpn", "vm.tlb", "TLB 查询", "address", "虚页号首先查询TLB。"),
      edge("vm.tlb-page", "vm.tlb", "vm.page-table", "TLB 未命中", "control", "TLB未命中才访问页表。"),
      edge("vm.page-physical", "vm.page-table", "vm.physical", "页框号", "address", "有效页表项给出物理页框号。"),
      edge("vm.physical-cache", "vm.physical", "vm.cache", "物理地址", "address", "形成物理地址后访问Cache和主存。"),
      edge("vm.page-storage", "vm.page-table", "vm.storage", "缺页", "control", "页不在主存时转入缺页处理。")
    ]
  );

  customView(
    "mmu-tlb",
    "segment-page-translation",
    "段式与段页式地址转换",
    "SEGMENTED ADDRESS TRANSLATION",
    "先按段号完成越界和权限检查；段页式再用段内页号查页表。",
    ["CO-K146", "CO-K147", "CO-K150"],
    [
      fieldObject("segment.number", "段号 S", "0011", 85, 230,
        "段号选择段表项，段表项给出段长、权限和页表位置。",
        ["mmu-virtual-address"], ["CO-K146", "CO-K147"], { y: 90, secondary: "逻辑地址高位" }),
      fieldObject("segment.page", "段内页号 P", "010 101", 315, 300,
        "段页式把段内地址继续划分为页号和页内偏移。",
        ["mmu-virtual-address"], ["CO-K147", "CO-K150"], { y: 90, secondary: "段页式" }),
      fieldObject("segment.offset", "页内偏移 W", "0010 1100", 615, 300,
        "页内偏移在最终物理地址中保持不变。",
        ["mmu-virtual-address", "mmu-physical-address"], ["CO-K147"], { y: 90, secondary: "保持不变" }),
      object("segment.table", "段表项：段长 · 权限 · 页表始址", "mapping-table", 110, 330, 350, 180,
        "段号选中段表项，并先完成段内地址越界和访问权限检查。",
        ["mmu-protection", "mmu-page-table"], ["CO-K146", "CO-K147"], { kind: "memory" }),
      object("segment.page-table", "该段的页表", "page-table", 515, 330, 270, 180,
        "段页式中，每段拥有自己的页表，段内页号选择页表项。",
        ["mmu-page-table"], ["CO-K147", "CO-K150"], { kind: "memory" }),
      object("segment.physical", "页框号 + 页内偏移", "bitfield-wide", 855, 350, 280, 150,
        "页表项给出页框号，与原页内偏移拼接得到物理地址。",
        ["mmu-physical-address"], ["CO-K147", "CO-K150"], { kind: "address" })
    ],
    [
      edge("segment.lookup", "segment.number", "segment.table", "段表索引", "address", "段号选择段表项。"),
      edge("segment.page-base", "segment.table", "segment.page-table", "页表始址", "address", "合法段表项给出该段页表位置。"),
      edge("segment.page-index", "segment.page", "segment.page-table", "页号", "address", "段内页号选择页表项。"),
      edge("segment.frame", "segment.page-table", "segment.physical", "页框号", "address", "页框号与偏移组成物理地址。")
    ]
  );

  // 指令系统与 CPU
  addSequenceView("effective-address", {
    id: "effective-address-path",
    title: "寻址方式与有效地址形成",
    kicker: "EFFECTIVE ADDRESS",
    hint: "选择寻址方式后，只沿对应寄存器、加法器和主存路径形成EA或取得操作数。",
    knowledgeCardIds: ["CO-K161", "CO-K162", "CO-K163", "CO-K164", "CO-K165", "CO-K166", "CO-K167", "CO-K168", "CO-K169", "CO-K170", "CO-K171", "CO-K172", "CO-K173", "CO-K174", "CO-K175", "CO-K176", "CO-K195"],
    items: [
      { id: "ea.instruction", label: "指令地址字段 / 立即数", shape: "bitfield-wide", explanation: "指令字段可能直接给出操作数，也可能参与形成有效地址。", relatedNodeIds: ["ea-instruction"] },
      { id: "ea.base", label: "PC / 基址 / 变址寄存器", shape: "register", explanation: "相对、基址和变址寻址分别选择不同寄存器作为地址基准。", relatedNodeIds: ["ea-registers"] },
      { id: "ea.adder", label: "地址加法器", shape: "alu", explanation: "把基准寄存器内容与位移量相加得到有效地址EA。", relatedNodeIds: ["ea-adder"] },
      { id: "ea.memory", label: "主存访问", shape: "memory-bank", explanation: "直接或间接寻址可能按EA继续访存，间接寻址会先取得下一层地址。", relatedNodeIds: ["ea-memory"] },
      { id: "ea.operand", label: "操作数", shape: "register", explanation: "最终操作数来自指令字段、寄存器或主存。", relatedNodeIds: ["ea-result"] }
    ],
    edgeLabels: ["选择基准", "位移相加", "EA", "读出操作数"]
  });

  customView(
    "single-bus-datapath",
    "single-bus-microoperations",
    "单总线数据通路与微操作",
    "SINGLE-BUS DATAPATH",
    "同一时刻只允许一个源驱动内部总线；Y、ALU、Z把需要两拍以上的运算串起来。",
    ["CO-K202", "CO-K207", "CO-K219", "CO-K220", "CO-K221", "CO-K222", "CO-K223", "CO-K224", "CO-K225", "CO-K226", "CO-K227", "CO-K228", "CO-K229", "CO-K230", "CO-K231", "CO-K232", "CO-K233"],
    [
      object("singlebus.registers", "PC · IR · MAR · MDR · GPR", "register-file", 80, 80, 720, 130,
        "各寄存器通过输出门把一个源送上总线，通过输入门从总线接收数据。",
        ["singlebus-pc", "singlebus-gpr"], ["CO-K202", "CO-K207", "CO-K226"], { kind: "register" }),
      object("singlebus.bus", "CPU 内部单总线", "bus", 75, 285, 1030, 55,
        "公共总线一次只能由一个源驱动，但可同时写入多个允许接收的目标。",
        ["singlebus-bus"], ["CO-K219", "CO-K220", "CO-K226", "CO-K233"], { kind: "data" }),
      object("singlebus.y", "Y 暂存器", "register", 270, 400, 190, 105,
        "暂存第一个操作数，因为单总线不能同时向ALU提供两个独立源。",
        ["singlebus-y"], ["CO-K221", "CO-K227"], { kind: "register" }),
      object("singlebus.alu", "ALU", "alu", 520, 385, 240, 145,
        "一个输入来自Y，另一个来自当前总线，按控制信号完成运算。",
        ["singlebus-alu"], ["CO-K221", "CO-K227", "CO-K228"], { kind: "logic" }),
      object("singlebus.z", "Z 暂存器", "register", 830, 400, 190, 105,
        "暂存ALU结果，下一节拍再经总线写回目标寄存器。",
        ["singlebus-z"], ["CO-K221", "CO-K227"], { kind: "register" }),
      object("singlebus.cu", "控制器：门控与ALU操作", "logic", 855, 80, 245, 130,
        "控制器保证每拍只有合法源驱动总线，并选择接收寄存器和ALU功能。",
        ["singlebus-cu"], ["CO-K228", "CO-K229", "CO-K230", "CO-K231", "CO-K232", "CO-K233"], { kind: "control" })
    ],
    [
      edge("singlebus.reg-bus", "singlebus.registers", "singlebus.bus", "源输出 / 目标写入", "data",
        "寄存器与总线双向交换数据。", { direction: "bidirectional" }),
      edge("singlebus.bus-y", "singlebus.bus", "singlebus.y", "第1操作数", "data",
        "第一拍把源操作数从总线锁存到Y。"),
      edge("singlebus.y-alu", "singlebus.y", "singlebus.alu", "A", "data",
        "Y持续向ALU提供第一个操作数。"),
      edge("singlebus.bus-alu", "singlebus.bus", "singlebus.alu", "B", "data",
        "下一拍总线提供第二个操作数。"),
      edge("singlebus.alu-z", "singlebus.alu", "singlebus.z", "结果", "data",
        "ALU结果先锁存到Z。"),
      edge("singlebus.z-bus", "singlebus.z", "singlebus.bus", "写回", "data",
        "Z在后续节拍驱动总线完成写回。"),
      edge("singlebus.control", "singlebus.cu", "singlebus.alu", "运算控制", "control",
        "控制器选择ALU功能并发出各寄存器门控信号。", {
          sourceSide: "right",
          targetSide: "bottom",
          via: [
            { x: 1150, y: 145 },
            { x: 1150, y: 570 },
            { x: 640, y: 570 }
          ],
          labelSide: "left"
        })
    ],
    [
      { id: "singlebus.t1", title: "T1：源1 → Y", explanation: "第一个源寄存器驱动总线，Y锁存。", activeObjectIds: ["singlebus.registers", "singlebus.bus", "singlebus.y"], activeEdgeIds: ["singlebus.reg-bus", "singlebus.bus-y"] },
      { id: "singlebus.t2", title: "T2：Y op 源2 → Z", explanation: "第二个源驱动总线，ALU计算并把结果锁存到Z。", activeObjectIds: ["singlebus.y", "singlebus.bus", "singlebus.alu", "singlebus.z"], activeEdgeIds: ["singlebus.y-alu", "singlebus.bus-alu", "singlebus.alu-z", "singlebus.control"] },
      { id: "singlebus.t3", title: "T3：Z → 目标", explanation: "Z驱动总线，目标寄存器写入结果。", activeObjectIds: ["singlebus.z", "singlebus.bus", "singlebus.registers"], activeEdgeIds: ["singlebus.z-bus", "singlebus.reg-bus"] }
    ]
  );

  customView(
    "single-cycle-datapath",
    "single-cycle-instruction-path",
    "专用单周期数据通路",
    "SINGLE-CYCLE DATAPATH",
    "选择一种指令后观察PC、寄存器堆、ALU、存储器和多路选择器形成的完整通路。",
    ["CO-K195", "CO-K219", "CO-K220", "CO-K221", "CO-K222", "CO-K223", "CO-K224", "CO-K225", "CO-K234", "CO-K235", "CO-K236", "CO-K237", "CO-K238", "CO-K239", "CO-K240", "CO-K241", "CO-K242"],
    [
      object("cycle.pc", "PC", "register", 50, 230, 150, 95,
        "给出当前指令地址，并从顺序地址或分支/跳转目标中选择下一PC。",
        ["cycle-pc"], ["CO-K234", "CO-K235"], { kind: "address" }),
      object("cycle.imem", "指令存储器", "memory-bank", 260, 190, 210, 150,
        "按PC读出当前指令字段。",
        ["cycle-instruction-memory"], ["CO-K234"], { kind: "memory" }),
      object("cycle.regfile", "寄存器堆", "register-file", 535, 130, 245, 190,
        "根据指令字段读出两个操作数，并在周期末写回一个结果。",
        ["cycle-register-file"], ["CO-K234", "CO-K236", "CO-K241"], { kind: "register" }),
      object("cycle.extender", "立即数扩展", "bitfield-wide", 535, 390, 245, 105,
        "把较短立即数字段按指令语义进行符号扩展或零扩展。",
        ["cycle-mux"], ["CO-K195", "CO-K236"], { kind: "data" }),
      object("cycle.alu-mux", "ALU 输入选择器", "mux", 840, 300, 115, 150,
        "在寄存器操作数与扩展立即数之间选择ALU第二输入。",
        ["cycle-mux"], ["CO-K236", "CO-K239"], { kind: "control" }),
      object("cycle.alu", "ALU / 地址形成", "alu", 835, 95, 230, 160,
        "算术逻辑指令计算结果，LOAD/STORE计算有效地址，分支完成比较。",
        ["cycle-alu"], ["CO-K195", "CO-K237", "CO-K238"], { kind: "logic" }),
      object("cycle.dmem", "数据存储器", "memory-bank", 890, 485, 235, 120,
        "LOAD读取数据，STORE把寄存器数据写入由ALU形成的地址。",
        ["cycle-data-memory"], ["CO-K195", "CO-K238", "CO-K240"], { kind: "memory" }),
      object("cycle.control", "控制器", "logic", 300, 420, 190, 120,
        "根据操作码同时产生寄存器、ALU、存储器和多路选择器控制信号。",
        ["cycle-control"], ["CO-K234", "CO-K239", "CO-K242"], { kind: "control" })
    ],
    [
      edge("cycle.fetch", "cycle.pc", "cycle.imem", "指令地址", "address", "PC访问指令存储器。", { labelOffset: -20 }),
      edge("cycle.decode", "cycle.imem", "cycle.regfile", "寄存器号", "address", "指令字段选择寄存器。"),
      edge("cycle.immediate", "cycle.imem", "cycle.extender", "立即数", "data", "立即数字段进入扩展器。"),
      edge("cycle.reg-alu", "cycle.regfile", "cycle.alu", "操作数 A", "data", "寄存器堆第一个读端口连接ALU。"),
      edge("cycle.ext-mux", "cycle.extender", "cycle.alu-mux", "扩展立即数", "data", "立即数作为ALU第二输入候选。"),
      edge("cycle.mux-alu", "cycle.alu-mux", "cycle.alu", "操作数 B", "data", "选择器输出进入ALU。", { labelSide: "left", labelOffset: -25 }),
      edge("cycle.alu-memory", "cycle.alu", "cycle.dmem", "有效地址", "address", "LOAD/STORE由ALU计算有效地址。"),
      edge("cycle.memory-writeback", "cycle.dmem", "cycle.regfile", "LOAD 数据", "data", "LOAD读出的数据写回寄存器堆。", {
        sourceSide: "right",
        targetSide: "top",
        via: [
          { x: 1160, y: 545 },
          { x: 1160, y: 85 },
          { x: 657.5, y: 85 }
        ],
        labelSide: "above"
      })
    ]
  );

  customView(
    "microprogram-control",
    "microprogram-sequencer",
    "微程序控制器与微指令",
    "MICROPROGRAMMED CONTROL",
    "微地址选择控制存储器，微指令一部分发出微命令，另一部分参与形成下地址。",
    ["CO-K248", "CO-K249", "CO-K252", "CO-K256", "CO-K258"],
    [
      object("micro.upc", "μPC / CMAR", "register", 85, 245, 190, 105,
        "保存下一条微指令在控制存储器中的地址。",
        ["micro-upc"], ["CO-K248", "CO-K249"], { kind: "address" }),
      object("micro.store", "控制存储器", "array", 375, 110, 320, 300,
        "保存实现各条机器指令的微程序。",
        ["micro-control-store"], ["CO-K248", "CO-K249"], { kind: "memory", rows: 8, columns: 8 }),
      object("micro.uir", "μIR", "register", 790, 110, 300, 125,
        "锁存当前微指令，使微命令和下地址字段在本微周期保持稳定。",
        ["micro-uir"], ["CO-K248", "CO-K252"], { kind: "register" }),
      object("micro.command", "微命令字段", "bitfield-wide", 790, 300, 300, 100,
        "按水平型或垂直型编码产生数据通路控制信号。",
        ["micro-command"], ["CO-K252", "CO-K256"], { kind: "control" }),
      object("micro.next", "下地址形成逻辑", "mux", 380, 485, 315, 115,
        "综合顺序地址、转移字段、机器指令入口和条件状态形成下一微地址。",
        ["micro-condition", "micro-next-address"], ["CO-K249", "CO-K258"], { kind: "control" }),
      object("micro.condition", "IR 操作码 / 条件状态", "register-file", 70, 475, 230, 115,
        "机器指令入口和状态条件参与微程序入口选择或条件转移。",
        ["micro-condition"], ["CO-K249", "CO-K258"], { kind: "status" })
    ],
    [
      edge("micro.address", "micro.upc", "micro.store", "微地址", "address", "μPC选择控制存储器中的微指令。"),
      edge("micro.read", "micro.store", "micro.uir", "微指令", "data", "读出的微指令进入μIR。"),
      edge("micro.control", "micro.uir", "micro.command", "控制字段", "control", "微命令字段直接或译码后控制数据通路。"),
      edge("micro.next-field", "micro.uir", "micro.next", "下地址字段", "address", "微指令自身提供下地址候选。", {
        sourceSide: "right",
        targetSide: "right",
        via: [
          { x: 1140, y: 172.5 },
          { x: 1140, y: 542.5 }
        ],
        labelSide: "left",
        labelOffset: 100
      }),
      edge("micro.condition-next", "micro.condition", "micro.next", "入口 / 条件", "status", "操作码和状态参与选择下一微地址。"),
      edge("micro.next-upc", "micro.next", "micro.upc", "下一微地址", "address", "下地址逻辑把结果写入μPC。", { labelSide: "left" })
    ],
    [
      { id: "micro.step-1", title: "1. μPC 选择微指令", explanation: "μPC给出控制存储器地址。", activeObjectIds: ["micro.upc", "micro.store"], activeEdgeIds: ["micro.address"] },
      { id: "micro.step-2", title: "2. 微指令进入 μIR", explanation: "控制存储器读出微指令并锁存。", activeObjectIds: ["micro.store", "micro.uir"], activeEdgeIds: ["micro.read"] },
      { id: "micro.step-3", title: "3. 发出微命令", explanation: "微命令字段控制本微周期中的数据通路动作。", activeObjectIds: ["micro.uir", "micro.command"], activeEdgeIds: ["micro.control"] },
      { id: "micro.step-4", title: "4. 形成下地址", explanation: "下地址字段、操作码和条件状态共同选择下一微地址。", activeObjectIds: ["micro.uir", "micro.condition", "micro.next", "micro.upc"], activeEdgeIds: ["micro.next-field", "micro.condition-next", "micro.next-upc"] }
    ]
  );

  customView(
    "pipeline-datapath",
    "pipeline-space-time",
    "五段流水线时空图与冒险",
    "PIPELINE SPACE–TIME",
    "每行是一条指令，每列是一个时钟周期；气泡和转发箭头直接显示冒险代价。",
    ["CO-K269", "CO-K270", "CO-K271", "CO-K272", "CO-K273", "CO-K274", "CO-K275", "CO-K276", "CO-K277", "CO-K278", "CO-K279", "CO-K280", "CO-K281", "CO-K282", "CO-K283", "CO-K284", "CO-K285", "CO-K286", "CO-K287", "CO-K288"],
    [
      object("pipeline.grid", "指令 × 周期时空表", "pipeline", 70, 75, 780, 470,
        "同一周期不同指令占用不同阶段，理想情况下每周期完成一条指令。",
        ["pipe-if", "pipe-id", "pipe-ex", "pipe-mem", "pipe-wb", "pipe-registers"], ["CO-K269", "CO-K270", "CO-K271"], { kind: "timing", rows: 5, columns: 9 }),
      object("pipeline.forward", "EX/MEM → EX 转发", "feedback-loop", 890, 115, 240, 120,
        "结果尚未写回寄存器时，转发通路把后级结果直接送到需要它的EX输入。",
        ["pipe-forwarding", "pipe-ex", "pipe-mem"], ["CO-K277", "CO-K278", "CO-K279", "CO-K280"], { kind: "data" }),
      object("pipeline.stall", "停顿与气泡", "bubble", 900, 295, 220, 105,
        "当转发仍无法解决或资源冲突时，冒险检测单元冻结前级并插入气泡。",
        ["pipe-hazard", "pipe-registers"], ["CO-K275", "CO-K276", "CO-K281", "CO-K282"], { kind: "control" }),
      object("pipeline.flush", "分支清空", "flush", 900, 455, 220, 95,
        "分支方向或目标确定前进入流水线的错误路径指令需要被清除。",
        ["pipe-hazard", "pipe-if", "pipe-id"], ["CO-K283", "CO-K284", "CO-K285", "CO-K286", "CO-K287", "CO-K288"], { kind: "status" })
    ],
    [
      edge("pipeline.forward-path", "pipeline.forward", "pipeline.grid", "数据前递", "data",
        "转发绕过寄存器写回等待。"),
      edge("pipeline.stall-path", "pipeline.stall", "pipeline.grid", "插入气泡", "control",
        "冒险检测控制时空表中的停顿。"),
      edge("pipeline.flush-path", "pipeline.flush", "pipeline.grid", "清空错误路径", "status",
        "控制冒险导致已取入的错误路径指令失效。")
    ]
  );

  customView(
    "interrupt-system",
    "interrupt-exception-entry",
    "异常与中断的硬件入口",
    "INTERRUPT / EXCEPTION ENTRY",
    "区分请求检测、判优屏蔽、保存PC/PSW、向量定位和软件处理五个阶段。",
    ["CO-K260", "CO-K261", "CO-K262", "CO-K263", "CO-K264", "CO-K265", "CO-K266", "CO-K267", "CO-K268"],
    [
      object("interrupt.current", "当前指令与完成边界", "register", 55, 235, 210, 120,
        "异常可能由当前指令内部检测，中断通常在指令边界检查外部请求。",
        ["interrupt-cpu"], ["CO-K260", "CO-K261", "CO-K262"], { kind: "context", knowledgeRole: "context" }),
      object("interrupt.requests", "请求寄存器", "register-file", 330, 90, 230, 130,
        "锁存来自多个中断源的请求，等待CPU在允许时响应。",
        ["interrupt-source", "interrupt-request"], ["CO-K263", "CO-K264"], { kind: "status" }),
      object("interrupt.priority", "屏蔽与判优", "priority", 330, 350, 230, 145,
        "屏蔽字先过滤请求，优先级逻辑从可响应请求中选择一个。",
        ["interrupt-mask", "interrupt-priority"], ["CO-K263", "CO-K264", "CO-K265"], { kind: "control" }),
      object("interrupt.context", "保存 PC / PSW", "stack", 650, 90, 230, 145,
        "硬件或系统软件保存断点和状态，为处理后返回原程序做准备。",
        ["interrupt-cpu"], ["CO-K260", "CO-K266"], { kind: "register" }),
      object("interrupt.vector", "中断向量 / 入口地址", "mapping-table", 650, 350, 230, 145,
        "被选请求通过向量号定位相应处理程序入口。",
        ["interrupt-vector"], ["CO-K264", "CO-K267"], { kind: "address" }),
      object("interrupt.handler", "内核处理程序", "logic", 950, 220, 200, 150,
        "切换到内核态执行处理，完成后恢复现场并返回断点。",
        ["interrupt-cpu"], ["CO-K266", "CO-K267", "CO-K268"], { kind: "control" })
    ],
    [
      edge("interrupt.detect", "interrupt.current", "interrupt.requests", "检测 / 锁存", "status", "硬件记录异常或外部中断请求。"),
      edge("interrupt.arbitrate", "interrupt.requests", "interrupt.priority", "待处理请求", "status", "屏蔽和判优决定本次响应对象。"),
      edge("interrupt.save", "interrupt.priority", "interrupt.context", "响应", "control", "响应后先保存PC和PSW。"),
      edge("interrupt.vector-select", "interrupt.priority", "interrupt.vector", "向量号", "address", "判优结果定位向量表项。"),
      edge("interrupt.enter", "interrupt.vector", "interrupt.handler", "入口地址", "address", "CPU转入相应处理程序。"),
      edge("interrupt.return", "interrupt.handler", "interrupt.context", "恢复并返回", "control", "处理完成后恢复现场。", { direction: "bidirectional" })
    ],
    [
      { id: "interrupt.step-request", title: "1. 检测并锁存请求", explanation: "异常或外部中断请求进入请求寄存器。", activeObjectIds: ["interrupt.current", "interrupt.requests"], activeEdgeIds: ["interrupt.detect"] },
      { id: "interrupt.step-select", title: "2. 屏蔽与判优", explanation: "从未屏蔽请求中选出本次响应源。", activeObjectIds: ["interrupt.requests", "interrupt.priority"], activeEdgeIds: ["interrupt.arbitrate"] },
      { id: "interrupt.step-save", title: "3. 保存断点与状态", explanation: "保存PC和PSW并切换处理状态。", activeObjectIds: ["interrupt.priority", "interrupt.context"], activeEdgeIds: ["interrupt.save"] },
      { id: "interrupt.step-enter", title: "4. 向量转入处理程序", explanation: "向量号定位入口，CPU开始执行内核处理。", activeObjectIds: ["interrupt.vector", "interrupt.handler"], activeEdgeIds: ["interrupt.vector-select", "interrupt.enter"] }
    ]
  );

  customView(
    "interrupt-system",
    "interrupt-priority-mask",
    "中断判优、屏蔽与嵌套",
    "INTERRUPT PRIORITY",
    "响应优先级决定先响应谁，屏蔽字还能在处理过程中改变允许嵌套的顺序。",
    ["CO-K356", "CO-K357", "CO-K358", "CO-K359", "CO-K360", "CO-K361", "CO-K362", "CO-K363", "CO-K364", "CO-K365", "CO-K366", "CO-K367", "CO-K368", "CO-K369", "CO-K370"],
    [
      object("irq.sources", "IR0 · IR1 · IR2 · IR3", "request-lines", 70, 90, 250, 360,
        "多个中断源可以同时提出请求，请求寄存器分别保存各位状态。",
        ["interrupt-source", "interrupt-request"], ["CO-K356", "CO-K357"], { kind: "status" }),
      object("irq.mask", "屏蔽寄存器", "register", 420, 95, 260, 110,
        "屏蔽位决定相应请求当前是否允许参与判优。",
        ["interrupt-mask"], ["CO-K358", "CO-K359", "CO-K360"], { kind: "control" }),
      object("irq.encoder", "优先编码器", "priority", 420, 295, 260, 155,
        "从所有未屏蔽有效请求中选择优先级最高者并产生向量号。",
        ["interrupt-priority", "interrupt-vector"], ["CO-K356", "CO-K361", "CO-K362"], { kind: "logic" }),
      object("irq.nesting", "服务栈与嵌套层级", "stack", 810, 95, 270, 250,
        "处理程序修改屏蔽字后，更高处理优先级的请求可以嵌套进入。",
        ["interrupt-cpu", "interrupt-mask"], ["CO-K363", "CO-K364", "CO-K365", "CO-K366", "CO-K367"], { kind: "status" }),
      object("irq.vector", "向量号与入口", "mapping-table", 810, 420, 270, 120,
        "判优结果形成向量号，定位当前中断源的服务程序入口。",
        ["interrupt-vector"], ["CO-K368", "CO-K369", "CO-K370"], { kind: "address" })
    ],
    [
      edge("irq.filter", "irq.sources", "irq.mask", "请求位", "status", "请求先经过屏蔽条件。"),
      edge("irq.arbitrate", "irq.mask", "irq.encoder", "未屏蔽请求", "control", "优先编码器只比较允许响应的请求。"),
      edge("irq.enter-nesting", "irq.encoder", "irq.nesting", "响应 / 嵌套", "control", "被选中断压入服务层级。"),
      edge("irq.vector-output", "irq.encoder", "irq.vector", "向量号", "address", "编码结果定位处理程序入口。")
    ]
  );

  // 总线与 I/O
  customView(
    "bus-topologies",
    "bus-topology-shapes",
    "单总线、多总线与桥接拓扑",
    "BUS TOPOLOGY",
    "点击主干、桥或端点，查看哪些设备共享同一争用域以及为什么要分层。",
    ["CO-K303", "CO-K304", "CO-K305", "CO-K306", "CO-K307", "CO-K308", "CO-K309", "CO-K310", "CO-K311", "CO-K312", "CO-K313", "CO-K314", "CO-K315", "CO-K316", "CO-K317", "CO-K318", "CO-K319"],
    [
      object("topology.cpu", "CPU / 主设备", "chip", 75, 80, 220, 120,
        "主设备可以发起总线事务并申请总线控制权。",
        ["topology-single", "topology-multi"], ["CO-K303", "CO-K304"], { kind: "device" }),
      object("topology.memory", "主存", "memory-bank", 900, 80, 220, 120,
        "高速存储器通常连接处理器侧高速总线。",
        ["topology-multi", "topology-hierarchy"], ["CO-K305", "CO-K306"], { kind: "memory" }),
      object("topology.high-bus", "处理器—存储器总线", "bus", 185, 245, 825, 55,
        "高速主干连接CPU、主存和桥，减少低速设备对关键通路的影响。",
        ["topology-multi", "topology-hierarchy"], ["CO-K305", "CO-K306", "CO-K309"], { kind: "data" }),
      object("topology.bridge", "总线桥", "bridge", 490, 335, 220, 125,
        "桥在两级总线之间缓冲、转换协议并隔离速度和电气负载。",
        ["topology-bridge", "topology-hierarchy"], ["CO-K307", "CO-K308", "CO-K309"], { kind: "logic" }),
      object("topology.io-bus", "I/O 总线", "bus", 185, 500, 825, 55,
        "多个低速I/O设备共享下级总线，桥只在需要时转发事务。",
        ["topology-single", "topology-hierarchy"], ["CO-K305", "CO-K306"], { kind: "data" }),
      object("topology.devices", "I/O 控制器与点对点链路", "device-chain", 110, 565, 980, 60,
        "共享总线适合多个设备复用线路；点对点链路为一对端点提供专用连接。",
        ["topology-point", "topology-single"], ["CO-K310", "CO-K311", "CO-K312", "CO-K313", "CO-K314", "CO-K315", "CO-K316", "CO-K317", "CO-K318", "CO-K319"], { kind: "device" })
    ],
    [
      edge("topology.cpu-bus", "topology.cpu", "topology.high-bus", "主设备事务", "data", "CPU接入高速主干。"),
      edge("topology.memory-bus", "topology.memory", "topology.high-bus", "存储访问", "data", "主存连接高速主干。"),
      edge("topology.high-bridge", "topology.high-bus", "topology.bridge", "跨层事务", "data", "桥转发需要进入下级总线的访问。"),
      edge("topology.bridge-io", "topology.bridge", "topology.io-bus", "协议转换", "control", "桥连接不同层级总线。"),
      edge("topology.io-devices", "topology.io-bus", "topology.devices", "设备事务", "device", "下级总线连接多个设备控制器。")
    ]
  );

  customView(
    "bus-timing",
    "bus-timing-waveforms",
    "同步、异步与突发总线定时",
    "BUS TIMING",
    "多轨波形共享同一时间轴；点击信号查看建立、采样、应答和撤销条件。",
    ["CO-K320", "CO-K321", "CO-K322", "CO-K323", "CO-K324", "CO-K325", "CO-K326", "CO-K327", "CO-K328", "CO-K329", "CO-K330", "CO-K331", "CO-K332", "CO-K333", "CO-K334", "CO-K335", "CO-K336", "CO-K337"],
    [
      object("timing.clock", "CLK 时钟", "wave", 120, 70, 950, 80,
        "同步总线以统一时钟边沿划分阶段，接收方在规定边沿采样。",
        ["timing-clock"], ["CO-K320", "CO-K321"], { kind: "timing", pattern: "clock" }),
      object("timing.address", "地址有效", "wave", 120, 170, 950, 80,
        "主设备先驱动稳定地址，并保持到从设备完成识别。",
        ["timing-address"], ["CO-K322", "CO-K323"], { kind: "address", pattern: "window" }),
      object("timing.control", "读 / 写与请求", "wave", 120, 270, 950, 80,
        "控制信号说明本次事务类型；异步方式还需要请求变化触发下一动作。",
        ["timing-control"], ["CO-K324", "CO-K325", "CO-K326"], { kind: "control", pattern: "pulse" }),
      object("timing.ack", "应答 ACK", "wave", 120, 370, 950, 80,
        "异步握手由从设备在准备好后给出应答，不要求固定等待周期。",
        ["timing-ack"], ["CO-K327", "CO-K328", "CO-K329", "CO-K330"], { kind: "status", pattern: "delayed" }),
      object("timing.data", "数据有效 / 突发数据 D0…D3", "wave", 120, 470, 950, 95,
        "普通事务传一个数据，突发事务只给一次首地址后连续传送多个数据拍。",
        ["timing-data"], ["CO-K331", "CO-K332", "CO-K333", "CO-K334", "CO-K335", "CO-K336", "CO-K337"], { kind: "data", pattern: "burst" })
    ]
  );

  customView(
    "io-interface",
    "io-interface-ports",
    "I/O 接口内部结构",
    "I/O INTERFACE",
    "地址、数据、控制和状态分别进入明确端口；接口在CPU侧与设备侧之间转换。",
    ["CO-K339", "CO-K340", "CO-K341", "CO-K342", "CO-K343", "CO-K344", "CO-K345", "CO-K346", "CO-K347", "CO-K348", "CO-K349", "CO-K350"],
    [
      object("io.host-bus", "CPU 地址 · 数据 · 控制总线", "triple-bus", 55, 90, 230, 430,
        "CPU通过地址选端口，通过数据总线交换内容，并用控制线指定读写。",
        ["io-bus-context"], ["CO-K339", "CO-K340", "CO-K341"], { kind: "context", knowledgeRole: "context" }),
      object("io.decoder", "端口地址译码器", "decoder", 360, 70, 245, 120,
        "把I/O地址转换为某个接口及其内部端口的选择信号。",
        ["io-address-decoder"], ["CO-K342", "CO-K343", "CO-K344"], { kind: "address" }),
      object("io.data", "数据缓冲寄存器", "register", 360, 240, 245, 105,
        "暂存CPU与设备之间交换的数据，缓解速度和格式差异。",
        ["io-data-register"], ["CO-K345", "CO-K346"], { kind: "data" }),
      object("io.status", "状态寄存器", "register", 360, 390, 245, 105,
        "保存就绪、忙、错误等设备状态，供CPU读取或中断逻辑使用。",
        ["io-status-register"], ["CO-K345", "CO-K347"], { kind: "status" }),
      object("io.control", "控制寄存器", "register", 700, 70, 245, 105,
        "保存CPU写入的启动、工作方式和中断允许等命令。",
        ["io-control-register"], ["CO-K345", "CO-K348"], { kind: "control" }),
      object("io.logic", "I/O 控制逻辑", "logic", 700, 250, 245, 170,
        "协调内部寄存器、设备握手、中断请求和数据传送。",
        ["io-control-logic"], ["CO-K346", "CO-K347", "CO-K348", "CO-K349"], { kind: "control" }),
      object("io.device", "设备连接器 / 控制信号", "device-port", 1010, 215, 150, 210,
        "设备侧端口连接具体外设，信号格式和时序由接口转换。",
        ["io-device-context"], ["CO-K339", "CO-K350"], { kind: "device", knowledgeRole: "context" })
    ],
    [
      edge("io.address-decode", "io.host-bus", "io.decoder", "端口地址", "address", "地址总线选择接口内部端口。"),
      edge("io.host-data", "io.host-bus", "io.data", "数据", "data", "CPU与数据缓冲寄存器双向交换。", { direction: "bidirectional" }),
      edge("io.host-status", "io.status", "io.host-bus", "状态", "status", "CPU读取状态寄存器。"),
      edge("io.host-control", "io.host-bus", "io.control", "命令", "control", "CPU写控制寄存器。", {
        sourceSide: "top",
        targetSide: "top",
        via: [{ x: 170, y: 45 }, { x: 822.5, y: 45 }]
      }),
      edge("io.control-logic", "io.control", "io.logic", "控制字", "control", "控制逻辑解释CPU命令。"),
      edge("io.data-logic", "io.data", "io.logic", "设备数据", "data", "控制逻辑安排数据缓冲与设备交换。", { direction: "bidirectional" }),
      edge("io.logic-status", "io.logic", "io.status", "更新状态", "status", "设备动作改变接口状态。"),
      edge("io.logic-device", "io.logic", "io.device", "设备命令 · 状态 · 数据", "device", "接口与具体设备交换信号。", {
        direction: "bidirectional",
        sourceSide: "bottom",
        targetSide: "bottom",
        via: [{ x: 822.5, y: 500 }, { x: 1085, y: 500 }]
      })
    ]
  );

  customView(
    "dma-system",
    "dma-transfer-bus",
    "DMA 完整传送与总线占用",
    "DMA TRANSFER",
    "CPU只负责预处理与结束处理；块数据在DMA控制器、设备和主存之间传送。",
    ["CO-K371", "CO-K372", "CO-K373", "CO-K374", "CO-K375", "CO-K376", "CO-K377", "CO-K378", "CO-K379", "CO-K380", "CO-K381", "CO-K382", "CO-K383", "CO-K384", "CO-K385", "CO-K386", "CO-K387", "CO-K388"],
    [
      object("dma.cpu", "CPU", "chip", 70, 80, 220, 120,
        "CPU设置DMA参数并启动设备，传送期间通常不逐字搬运数据。",
        ["dma-cpu-context"], ["CO-K371", "CO-K372", "CO-K373"], { kind: "context", knowledgeRole: "context" }),
      object("dma.controller", "DMA 控制器", "logic", 455, 70, 270, 145,
        "DMA控制器产生主存地址、计数、读写控制和总线请求。",
        ["dma-controller"], ["CO-K371", "CO-K374", "CO-K375"], { kind: "control" }),
      object("dma.device", "I/O 设备", "device-port", 85, 350, 220, 140,
        "设备就绪后与DMA控制器握手并提供或接收数据。",
        ["dma-device"], ["CO-K376", "CO-K377"], { kind: "device" }),
      object("dma.bus", "系统总线控制权", "bus", 385, 295, 430, 60,
        "DMA需要成为总线主设备，或在特定主存周期中占用总线。",
        ["dma-bus"], ["CO-K378", "CO-K379", "CO-K380", "CO-K381"], { kind: "data" }),
      object("dma.memory", "主存", "memory-bank", 900, 80, 220, 140,
        "数据经DMA直接进入或离开主存，不必经过CPU通用寄存器。",
        ["dma-memory"], ["CO-K371", "CO-K376"], { kind: "memory" }),
      object("dma.timeline", "预处理 → 块传送 → 后处理", "timeline", 385, 445, 735, 90,
        "预处理由CPU初始化；块传送由DMA控制；结束后DMA用中断通知CPU。",
        ["dma-cpu-context", "dma-controller", "dma-bus", "dma-memory"], ["CO-K382", "CO-K383", "CO-K384", "CO-K385", "CO-K386", "CO-K387", "CO-K388"], { kind: "timing" })
    ],
    [
      edge("dma.setup", "dma.cpu", "dma.controller", "预处理参数", "control", "CPU初始化DMA控制器。"),
      edge("dma.request", "dma.device", "dma.controller", "DMA 请求", "status", "设备就绪后请求DMA服务。", {
        sourceSide: "top",
        targetSide: "left",
        via: [
          { x: 195, y: 250 },
          { x: 430, y: 250 },
          { x: 430, y: 169.75 }
        ]
      }),
      edge("dma.ownership", "dma.controller", "dma.bus", "总线请求 / 响应", "control", "DMA取得传送所需总线周期。"),
      edge("dma.data-device", "dma.device", "dma.bus", "块数据", "data", "设备数据进入系统数据通路。", { direction: "bidirectional" }),
      edge("dma.data-memory", "dma.bus", "dma.memory", "块数据", "data", "数据直接在设备与主存之间传送。", { direction: "bidirectional" }),
      edge("dma.finish", "dma.controller", "dma.cpu", "完成中断", "status", "计数结束后DMA通知CPU处理后续。")
    ],
    [
      { id: "dma.step-setup", title: "1. 预处理", explanation: "CPU设置主存地址、传送方向和字数。", activeObjectIds: ["dma.cpu", "dma.controller"], activeEdgeIds: ["dma.setup"] },
      { id: "dma.step-request", title: "2. 设备请求与总线授权", explanation: "设备请求传送，DMA取得总线周期。", activeObjectIds: ["dma.device", "dma.controller", "dma.bus"], activeEdgeIds: ["dma.request", "dma.ownership"] },
      { id: "dma.step-transfer", title: "3. 块数据传送", explanation: "DMA更新地址和计数，数据直接在设备与主存之间流动。", activeObjectIds: ["dma.device", "dma.bus", "dma.memory", "dma.controller"], activeEdgeIds: ["dma.data-device", "dma.data-memory"] },
      { id: "dma.step-finish", title: "4. 后处理", explanation: "块传送结束后DMA发中断通知CPU。", activeObjectIds: ["dma.controller", "dma.cpu"], activeEdgeIds: ["dma.finish"] }
    ]
  );

  customView(
    "dma-controller",
    "dma-controller-registers",
    "DMA 控制器寄存器结构",
    "DMA CONTROLLER",
    "点击寄存器查看一次传送中由谁初始化、每传一个字怎样变化。",
    ["CO-K371", "CO-K372", "CO-K373", "CO-K374", "CO-K375", "CO-K376", "CO-K377", "CO-K378"],
    [
      object("dmac.address", "主存地址寄存器", "register", 80, 95, 280, 120,
        "保存下一次DMA访存地址，每传一个数据后按方向递增或递减。",
        ["dma-address-register"], ["CO-K371", "CO-K374"], { kind: "address" }),
      object("dmac.count", "传送计数器", "counter", 80, 300, 280, 120,
        "保存剩余传送数量，每完成一个数据传送后递减，归零表示块结束。",
        ["dma-count-register"], ["CO-K371", "CO-K374"], { kind: "status" }),
      object("dmac.buffer", "数据缓冲寄存器", "register", 850, 95, 270, 120,
        "暂存设备与主存之间当前正在交换的数据。",
        ["dma-data-buffer"], ["CO-K371", "CO-K375"], { kind: "data" }),
      object("dmac.device-address", "设备地址寄存器", "register", 850, 320, 270, 120,
        "选择目标设备端口或设备内部位置。",
        ["dma-device-address"], ["CO-K371", "CO-K375"], { kind: "address" }),
      object("dmac.control", "控制 / 状态寄存器", "register-file", 465, 95, 270, 145,
        "保存传送方向、工作方式、中断允许以及完成和错误状态。",
        ["dma-control-status"], ["CO-K372", "CO-K373", "CO-K376"], { kind: "control" }),
      object("dmac.bus-request", "总线请求与时序逻辑", "priority", 465, 320, 270, 145,
        "向CPU或仲裁器申请总线，并产生主存和设备读写控制。",
        ["dma-bus-request"], ["CO-K377", "CO-K378"], { kind: "control" })
    ],
    [
      edge("dmac.address-control", "dmac.control", "dmac.address", "地址更新方式", "control", "控制寄存器决定地址递增、递减或保持。", { sourceSide: "left", targetSide: "right" }),
      edge("dmac.count-control", "dmac.control", "dmac.count", "计数结束", "control", "计数归零触发传送结束。", { sourceSide: "left", targetSide: "right", labelSide: "left" }),
      edge("dmac.buffer-bus", "dmac.buffer", "dmac.bus-request", "数据传送", "data", "数据缓冲连接总线读写时序。", { sourceSide: "left", targetSide: "right" }),
      edge("dmac.device-bus", "dmac.device-address", "dmac.bus-request", "设备选择", "address", "设备地址参与设备侧访问。", { sourceSide: "left", targetSide: "right" }),
      edge("dmac.control-bus", "dmac.control", "dmac.bus-request", "方式与方向", "control", "总线逻辑按控制方式申请周期。", { sourceSide: "bottom", targetSide: "top" })
    ]
  );

  // ---------- rendering ----------

  function escapeMarkup(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function estimatedTextWidth(text, fontSize) {
    return [...String(text || "")].reduce((total, character) => {
      const narrow = /[\u0000-\u00ff]/.test(character);
      return total + fontSize * (narrow ? 0.62 : 1);
    }, 0);
  }

  function balancedLines(text, lineCount) {
    const characters = [...text];
    const chunkSize = Math.ceil(characters.length / lineCount);
    const lines = [];
    for (let index = 0; index < characters.length; index += chunkSize) {
      lines.push(characters.slice(index, index + chunkSize).join(""));
    }
    return lines;
  }

  function textLayoutForObject(item) {
    const text = String(item.label || "");
    const explicitLines = text.includes("\n") ? text.split("\n") : null;
    const availableWidth = Math.max(36, item.width - 28);
    const availableHeight = Math.max(30, item.height - (item.secondary ? 42 : 18));
    for (const fontSize of [25, 23, 21, 19, 17]) {
      const lineHeight = Math.round(fontSize * 1.08);
      const maximumLines = Math.max(1, Math.min(3, Math.floor(availableHeight / lineHeight)));
      const firstLineCount = explicitLines ? explicitLines.length : 1;
      for (let lineCount = firstLineCount; lineCount <= maximumLines; lineCount += 1) {
        const lines = explicitLines || balancedLines(text, lineCount);
        if (lines.length > maximumLines) break;
        const widest = Math.max(...lines.map(line => estimatedTextWidth(line, fontSize)), 0);
        if (widest <= availableWidth) {
          return { lines, fontSize, lineHeight, overflow: false };
        }
        if (explicitLines) break;
      }
    }
    const lines = explicitLines || balancedLines(text, 3);
    return { lines, fontSize: 17, lineHeight: 19, overflow: true };
  }

  function textMarkup(item, centerX, centerY) {
    const layout = textLayoutForObject(item);
    const startY = centerY - (layout.lines.length - 1) * layout.lineHeight / 2;
    const label = layout.lines.map((line, index) =>
      `<tspan x="${centerX}" y="${startY + index * layout.lineHeight}">${escapeMarkup(line)}</tspan>`
    ).join("");
    const secondary = item.secondary
      ? `<text class="co-object-secondary" x="${centerX}" y="${startY + layout.lines.length * layout.lineHeight + 9}" text-anchor="middle">${escapeMarkup(item.secondary)}</text>`
      : "";
    return `<text class="co-object-label" style="font-size:${layout.fontSize}px" text-anchor="middle">${label}</text>${secondary}`;
  }

  function repeatedGrid(item, inset = 18) {
    const rows = Math.max(1, item.rows || 5);
    const columns = Math.max(1, item.columns || 6);
    const cellWidth = (item.width - inset * 2) / columns;
    const cellHeight = (item.height - inset * 2) / rows;
    const cells = [];
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const index = row * columns + column;
        cells.push(`<rect class="co-grid-cell ${index % 3 === 0 ? "is-marked" : ""}"
          x="${item.x + inset + column * cellWidth}" y="${item.y + inset + row * cellHeight}"
          width="${Math.max(4, cellWidth - 4)}" height="${Math.max(4, cellHeight - 4)}" rx="3"></rect>`);
      }
    }
    return cells.join("");
  }

  function shapeMarkup(item) {
    const x = item.x;
    const y = item.y;
    const w = item.width;
    const h = item.height;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const label = textMarkup(item, cx, cy);
    const rect = (radius = 18) => `<rect class="co-object-surface" x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}"></rect>`;

    if (["array", "page-grid", "byte-grid", "pipeline"].includes(item.shape)) {
      const inset = item.shape === "pipeline" ? 36 : 18;
      return `${rect(12)}${repeatedGrid(item, inset)}${label}`;
    }
    if (item.shape === "disk") {
      return `
        <ellipse class="co-object-surface" cx="${cx}" cy="${cy}" rx="${w / 2}" ry="${h / 2.5}"></ellipse>
        <ellipse class="co-disk-ring" cx="${cx}" cy="${cy}" rx="${w / 3}" ry="${h / 3.5}"></ellipse>
        <ellipse class="co-disk-ring" cx="${cx}" cy="${cy}" rx="${w / 6}" ry="${h / 7}"></ellipse>
        <line class="co-disk-sector" x1="${cx}" y1="${cy}" x2="${x + w * 0.92}" y2="${y + h * 0.34}"></line>${label}`;
    }
    if (item.shape === "cylinder") {
      return `
        <ellipse class="co-object-surface" cx="${cx}" cy="${y + 22}" rx="${w / 2}" ry="22"></ellipse>
        <path class="co-object-surface" d="M${x} ${y + 22}V${y + h - 22}A${w / 2} 22 0 0 0 ${x + w} ${y + h - 22}V${y + 22}"></path>
        <ellipse class="co-disk-ring" cx="${cx}" cy="${y + h - 22}" rx="${w / 2}" ry="22"></ellipse>${label}`;
    }
    if (item.shape === "alu") {
      return `<polygon class="co-object-surface" points="${x},${y} ${x + w * 0.78},${y} ${x + w},${cy} ${x + w * 0.78},${y + h} ${x},${y + h} ${x + w * 0.18},${cy}"></polygon>${label}`;
    }
    if (["mux", "decoder"].includes(item.shape)) {
      const points = item.shape === "mux"
        ? `${x},${y} ${x + w * 0.72},${y + h * 0.12} ${x + w},${cy} ${x + w * 0.72},${y + h * 0.88} ${x},${y + h}`
        : `${x},${y + h * 0.18} ${x + w * 0.72},${y} ${x + w},${y + h * 0.15} ${x + w},${y + h * 0.85} ${x + w * 0.72},${y + h} ${x},${y + h * 0.82}`;
      return `<polygon class="co-object-surface" points="${points}"></polygon>${label}`;
    }
    if (["diamond", "comparator", "priority"].includes(item.shape)) {
      return `<polygon class="co-object-surface" points="${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}"></polygon>${label}`;
    }
    if (item.shape === "register" || item.shape === "counter") {
      return `${rect(10)}<path class="co-register-notch" d="M${x + 18} ${y}v12h28V${y}"></path>${label}`;
    }
    if (item.shape === "register-file" || item.shape === "mapping-table" || item.shape === "page-table") {
      const rows = item.rows || 4;
      const rowHeight = (h - 22) / rows;
      return `${rect(12)}${Array.from({ length: rows - 1 }, (_, index) =>
        `<line class="co-table-line" x1="${x + 12}" x2="${x + w - 12}" y1="${y + 12 + (index + 1) * rowHeight}" y2="${y + 12 + (index + 1) * rowHeight}"></line>`
      ).join("")}${label}`;
    }
    if (item.shape === "chip") {
      const pins = Array.from({ length: 5 }, (_, index) => {
        const py = y + 20 + index * (h - 40) / 4;
        return `<line class="co-chip-pin" x1="${x - 15}" x2="${x}" y1="${py}" y2="${py}"></line>
          <line class="co-chip-pin" x1="${x + w}" x2="${x + w + 15}" y1="${py}" y2="${py}"></line>`;
      }).join("");
      return `${pins}${rect(8)}${label}`;
    }
    if (item.shape === "bitfield" || item.shape === "bitfield-wide") {
      const bits = Math.max(4, Math.min(16, Math.round(w / 36)));
      return `${rect(4)}${Array.from({ length: bits - 1 }, (_, index) => {
        const px = x + (index + 1) * w / bits;
        return `<line class="co-bit-divider" x1="${px}" x2="${px}" y1="${y}" y2="${y + h}"></line>`;
      }).join("")}${label}`;
    }
    if (item.shape === "number-line") {
      return `<line class="co-number-line" x1="${x + 30}" x2="${x + w - 30}" y1="${cy}" y2="${cy}"></line>
        <path class="co-number-arrow" d="M${x + 30} ${cy}l12 -8m-12 8l12 8M${x + w - 30} ${cy}l-12 -8m12 8l-12 8"></path>${label}`;
    }
    if (item.shape === "stack") {
      return `${rect(5)}<line class="co-stack-edge" x1="${x}" x2="${x + w}" y1="${y + h}" y2="${y + h}"></line>${label}`;
    }
    if (item.shape === "bus") {
      return `<line class="co-bus-shape" x1="${x}" x2="${x + w}" y1="${cy}" y2="${cy}"></line>${label}`;
    }
    if (item.shape === "vertical-bus") {
      return `<line class="co-bus-shape" x1="${cx}" x2="${cx}" y1="${y}" y2="${y + h}"></line>${label}`;
    }
    if (item.shape === "wave") {
      const segments = 10;
      const points = [];
      for (let index = 0; index <= segments; index += 1) {
        const px = x + index * w / segments;
        const high = ["clock", "pulse", "delayed", "burst"].includes(item.pattern)
          ? ((index + (item.pattern === "delayed" ? 2 : 0)) % 2 === 0)
          : index > 1 && index < 8;
        points.push(`${index ? "L" : "M"}${px} ${high ? y + 18 : y + h - 18}`);
        if (index < segments) points.push(`H${x + (index + 1) * w / segments}`);
      }
      return `<path class="co-wave-path" d="${points.join(" ")}"></path>${label}`;
    }
    if (item.shape === "timeline") {
      const points = [0.08, 0.34, 0.61, 0.88];
      return `<line class="co-timeline-line" x1="${x + 20}" x2="${x + w - 20}" y1="${cy}" y2="${cy}"></line>
        ${points.map((point, index) => `<circle class="co-timeline-point" cx="${x + w * point}" cy="${cy}" r="${index === 1 ? 9 : 7}"></circle>`).join("")}${label}`;
    }
    if (item.shape === "tree") {
      return `${rect(8)}<path class="co-tree-path" d="M${cx} ${y + 25}V${cy}M${cx} ${cy}H${x + w * 0.22}V${y + h - 20}M${cx} ${cy}H${x + w * 0.78}V${y + h - 20}"></path>${label}`;
    }
    if (item.shape === "capacitor") {
      return `${rect(12)}<path class="co-capacitor" d="M${x + 50} ${cy}H${cx - 16}M${cx - 16} ${cy - 30}V${cy + 30}M${cx + 16} ${cy - 30}V${cy + 30}M${cx + 16} ${cy}H${x + w - 50}"></path>${label}`;
    }
    if (item.shape === "pointer" || item.shape === "down-arrow") {
      const d = item.shape === "pointer"
        ? `M${x} ${cy}H${x + w - 25}m0 0l-18 -12m18 12l-18 12`
        : `M${cx} ${y}V${y + h - 25}m0 0l-12 -18m12 18l12 -18`;
      return `<path class="co-pointer-shape" d="${d}"></path>${label}`;
    }
    if (item.shape === "arm") {
      return `<path class="co-arm-shape" d="M${x + 20} ${y + h - 20}L${x + w * 0.45} ${y + 20}L${x + w - 20} ${cy}"></path>
        <circle class="co-arm-joint" cx="${x + w * 0.45}" cy="${y + 20}" r="15"></circle>${label}`;
    }
    if (item.shape === "head") {
      return `<path class="co-head-shape" d="M${x + 20} ${y + h - 10}L${cx} ${y + 10}L${x + w - 20} ${y + h - 10}Z"></path>${label}`;
    }
    if (["bubble", "flush", "recycle"].includes(item.shape)) {
      return `<ellipse class="co-object-surface" cx="${cx}" cy="${cy}" rx="${w / 2}" ry="${h / 2}"></ellipse>${label}`;
    }
    if (item.shape === "status-lamps") {
      const lamps = ["CF", "OF", "SF", "ZF"];
      return `${rect(14)}${lamps.map((lamp, index) =>
        `<circle class="co-status-lamp" cx="${x + 45 + index * (w - 90) / 3}" cy="${y + h - 30}" r="10"></circle>
         <text class="co-lamp-label" x="${x + 45 + index * (w - 90) / 3}" y="${y + h - 10}" text-anchor="middle">${lamp}</text>`
      ).join("")}${label}`;
    }
    if (item.shape === "memory-bank") {
      return `${rect(10)}${Array.from({ length: 4 }, (_, index) =>
        `<line class="co-table-line" x1="${x + 18}" x2="${x + w - 18}" y1="${y + 25 + index * 22}" y2="${y + 25 + index * 22}"></line>`
      ).join("")}${label}`;
    }
    if (item.shape === "triple-bus") {
      return `${["address", "data", "control"].map((kind, index) =>
        `<line class="co-bus-shape co-${kind}" x1="${x + 35 + index * 58}" x2="${x + 35 + index * 58}" y1="${y + 20}" y2="${y + h - 20}"></line>`
      ).join("")}${label}`;
    }
    if (item.shape === "request-lines" || item.shape === "device-chain") {
      return `${rect(12)}${Array.from({ length: 4 }, (_, index) => {
        const py = y + 28 + index * (h - 56) / 3;
        return `<line class="co-request-line" x1="${x + 20}" x2="${x + w - 20}" y1="${py}" y2="${py}"></line>`;
      }).join("")}${label}`;
    }
    if (item.shape === "bridge") {
      return `<path class="co-object-surface" d="M${x} ${y + h * 0.25}H${x + w * 0.35}V${y}H${x + w * 0.65}V${y + h * 0.25}H${x + w}V${y + h * 0.75}H${x + w * 0.65}V${y + h}H${x + w * 0.35}V${y + h * 0.75}H${x}Z"></path>${label}`;
    }
    if (item.shape === "feedback-loop") {
      return `${rect(14)}<path class="co-feedback-loop" d="M${x + 35} ${y + h - 25}H${x + w - 35}V${y + 30}H${x + w * 0.55}"></path>${label}`;
    }
    if (item.shape === "shifter") {
      return `<path class="co-object-surface" d="M${x} ${y + h * 0.25}L${x + w * 0.75} ${y}L${x + w} ${y + h * 0.75}L${x + w * 0.25} ${y + h}Z"></path>${label}`;
    }
    if (item.shape === "latch") {
      return `${rect(12)}<path class="co-latch-path" d="M${x + 35} ${cy}C${x + 80} ${y + 10},${x + w - 80} ${y + 10},${x + w - 35} ${cy}C${x + w - 80} ${y + h - 10},${x + 80} ${y + h - 10},${x + 35} ${cy}"></path>${label}`;
    }
    return `${rect()}${label}`;
  }

  function objectAnchor(item, side, slotIndex = 0, slotCount = 1) {
    const actual = side || "right";
    const padding = 18;
    const horizontalPosition = item.x + padding +
      (slotIndex + 1) * Math.max(1, item.width - padding * 2) / (slotCount + 1);
    const verticalPosition = item.y + padding +
      (slotIndex + 1) * Math.max(1, item.height - padding * 2) / (slotCount + 1);
    if (actual === "left") return { x: item.x, y: verticalPosition };
    if (actual === "right") return { x: item.x + item.width, y: verticalPosition };
    if (actual === "top") return { x: horizontalPosition, y: item.y };
    return { x: horizontalPosition, y: item.y + item.height };
  }

  function defaultSides(source, target) {
    const sx = source.x + source.width / 2;
    const sy = source.y + source.height / 2;
    const tx = target.x + target.width / 2;
    const ty = target.y + target.height / 2;
    if (Math.abs(tx - sx) >= Math.abs(ty - sy)) {
      return tx >= sx ? ["right", "left"] : ["left", "right"];
    }
    return ty >= sy ? ["bottom", "top"] : ["top", "bottom"];
  }

  function routedEdgesForView(view) {
    const objects = Object.fromEntries(
      (view.objects || []).map(item => [item.visualObjectId, item])
    );
    const records = (view.edges || []).map(item => {
      const source = objects[item.sourceVisualObjectId];
      const target = objects[item.targetVisualObjectId];
      if (!source || !target) return { item, source, target, sourceSide: "right", targetSide: "left" };
      const [defaultSource, defaultTarget] = defaultSides(source, target);
      return {
        item,
        source,
        target,
        sourceSide: item.sourceSide || defaultSource,
        targetSide: item.targetSide || defaultTarget,
        sourceSlot: 0,
        sourceSlotCount: 1,
        targetSlot: 0,
        targetSlotCount: 1,
        laneOffset: 0
      };
    });

    const sideBuckets = new Map();
    const addEndpoint = (record, endpoint) => {
      const object = endpoint === "source" ? record.source : record.target;
      const side = endpoint === "source" ? record.sourceSide : record.targetSide;
      if (!object) return;
      const key = `${object.visualObjectId}:${side}`;
      if (!sideBuckets.has(key)) sideBuckets.set(key, []);
      sideBuckets.get(key).push({
        record,
        endpoint,
        other: endpoint === "source" ? record.target : record.source
      });
    };
    records.forEach(record => {
      addEndpoint(record, "source");
      addEndpoint(record, "target");
    });
    for (const entries of sideBuckets.values()) {
      const side = entries[0]?.endpoint === "source"
        ? entries[0].record.sourceSide
        : entries[0].record.targetSide;
      entries.sort((first, second) => {
        const firstCenter = ["left", "right"].includes(side)
          ? (first.other?.y || 0) + (first.other?.height || 0) / 2
          : (first.other?.x || 0) + (first.other?.width || 0) / 2;
        const secondCenter = ["left", "right"].includes(side)
          ? (second.other?.y || 0) + (second.other?.height || 0) / 2
          : (second.other?.x || 0) + (second.other?.width || 0) / 2;
        return firstCenter - secondCenter ||
          first.record.item.actionId.localeCompare(second.record.item.actionId);
      });
      entries.forEach((entry, index) => {
        entry.record[`${entry.endpoint}Slot`] = index;
        entry.record[`${entry.endpoint}SlotCount`] = entries.length;
      });
    }

    const pairBuckets = new Map();
    for (const record of records) {
      const pairKey = [
        record.item.sourceVisualObjectId,
        record.item.targetVisualObjectId
      ].sort().join("::");
      if (!pairBuckets.has(pairKey)) pairBuckets.set(pairKey, []);
      pairBuckets.get(pairKey).push(record);
    }
    for (const entries of pairBuckets.values()) {
      entries.sort((first, second) => first.item.actionId.localeCompare(second.item.actionId));
      entries.forEach((record, index) => {
        record.laneOffset = (index - (entries.length - 1) / 2) * 28;
      });
    }

    return new Map(records.map(record => {
      const { item, source, target } = record;
      if (!source || !target) return [item.actionId, []];
      const sourcePoint = objectAnchor(
        source,
        record.sourceSide,
        record.sourceSlot,
        record.sourceSlotCount
      );
      const targetPoint = objectAnchor(
        target,
        record.targetSide,
        record.targetSlot,
        record.targetSlotCount
      );
      if (item.via?.length) return [item.actionId, [sourcePoint, ...item.via, targetPoint]];
      if (sourcePoint.x === targetPoint.x || sourcePoint.y === targetPoint.y) {
        return [item.actionId, [sourcePoint, targetPoint]];
      }
      const sourceHorizontal = ["left", "right"].includes(record.sourceSide);
      const targetHorizontal = ["left", "right"].includes(record.targetSide);
      if (sourceHorizontal && targetHorizontal) {
        const middleX = (sourcePoint.x + targetPoint.x) / 2 + record.laneOffset;
        return [item.actionId, [
          sourcePoint,
          { x: middleX, y: sourcePoint.y },
          { x: middleX, y: targetPoint.y },
          targetPoint
        ]];
      }
      if (!sourceHorizontal && !targetHorizontal) {
        const middleY = (sourcePoint.y + targetPoint.y) / 2 + record.laneOffset;
        return [item.actionId, [
          sourcePoint,
          { x: sourcePoint.x, y: middleY },
          { x: targetPoint.x, y: middleY },
          targetPoint
        ]];
      }
      if (sourceHorizontal) {
        return [item.actionId, [
          sourcePoint,
          { x: targetPoint.x, y: sourcePoint.y },
          targetPoint
        ]];
      }
      return [item.actionId, [
        sourcePoint,
        { x: sourcePoint.x, y: targetPoint.y },
        targetPoint
      ]];
    }));
  }

  function pathFromPoints(points) {
    return points.map((point, index) => `${index ? "L" : "M"}${point.x} ${point.y}`).join(" ");
  }

  function edgeLabelPoint(points) {
    let best = null;
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1];
      const b = points[index];
      const length = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      if (!best || length > best.length) {
        best = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, length, horizontal: a.y === b.y };
      }
    }
    return best || points[0] || { x: 0, y: 0, horizontal: true };
  }

  function edgeLabelDisplayPoint(item, points) {
    const point = edgeLabelPoint(points);
    if (point.horizontal) {
      return {
        ...point,
        x: point.x + (item.labelOffset || 0),
        y: point.y + (item.labelSide === "below" ? item.labelDistance : -item.labelDistance)
      };
    }
    const width = estimatedTextWidth(item.label, 15) + 32;
    const rightX = point.x + width / 2 + 14;
    const preferLeft = item.labelSide === "left";
    const preferRight = item.labelSide === "right";
    return {
      ...point,
      x: preferLeft
        ? point.x - width / 2 - 14
        : preferRight || rightX + width / 2 <= VIEWPORT.width
          ? rightX
          : point.x - width / 2 - 14,
      y: point.y + (item.labelOffset || 0)
    };
  }

  function geometryForView(viewOrId) {
    const view = typeof viewOrId === "string" ? viewsById[viewOrId] : viewOrId;
    if (!view) return null;
    const routes = routedEdgesForView(view);
    return {
      viewId: view.id,
      sceneId: view.sceneId,
      viewport: view.viewport || VIEWPORT,
      objects: (view.objects || []).map(item => ({ ...item })),
      edges: (view.edges || []).map(item => {
        const points = routes.get(item.actionId) || [];
        return {
          ...item,
          points,
          labelPoint: edgeLabelDisplayPoint(item, points)
        };
      })
    };
  }

  function renderView(view, state) {
    const routes = routedEdgesForView(view);
    const activeStep = view.steps[state.stepIndex] || null;
    const activeObjectIds = new Set(activeStep?.activeObjectIds || []);
    const activeEdgeIds = new Set(activeStep?.activeEdgeIds || []);
    const selectedId = state.selectedVisualObjectId;

    const edges = view.edges.map(item => {
      const points = routes.get(item.actionId) || [];
      if (!points.length) return "";
      const labelPoint = edgeLabelDisplayPoint(item, points);
      const selected = selectedId === item.actionId;
      const related = selectedId && (
        item.sourceVisualObjectId === selectedId ||
        item.targetVisualObjectId === selectedId
      );
      const active = activeEdgeIds.has(item.actionId);
      return `
        <g class="co-mechanism-edge co-kind-${escapeMarkup(item.kind)} ${selected ? "is-selected" : ""} ${related ? "is-related" : ""} ${active ? "is-active" : ""}"
          data-visual-edge-id="${escapeMarkup(item.actionId)}" role="button" tabindex="0"
          aria-label="${escapeMarkup(`${item.label}：${item.explanation}`)}">
          <path class="co-edge-hitbox" d="${pathFromPoints(points)}"></path>
          <path class="co-edge-path" d="${pathFromPoints(points)}"
            marker-end="url(#co-arrow-${escapeMarkup(item.kind)})"
            ${item.direction === "bidirectional" ? `marker-start="url(#co-arrow-${escapeMarkup(item.kind)}-start)"` : ""}></path>
          <text class="co-edge-label" x="${labelPoint.x}" y="${labelPoint.y}"
            text-anchor="middle">${escapeMarkup(item.label)}</text>
        </g>`;
    }).join("");

    const objectMarkup = view.objects.map(item => {
      const selected = selectedId === item.visualObjectId;
      const related = selectedId && view.edges.some(link =>
        (link.sourceVisualObjectId === selectedId && link.targetVisualObjectId === item.visualObjectId) ||
        (link.targetVisualObjectId === selectedId && link.sourceVisualObjectId === item.visualObjectId)
      );
      const active = activeObjectIds.has(item.visualObjectId);
      return `
        <g class="co-mechanism-object co-kind-${escapeMarkup(item.kind)} ${selected ? "is-selected" : ""} ${related ? "is-related" : ""} ${active ? "is-active" : ""}"
          data-visual-object-id="${escapeMarkup(item.visualObjectId)}"
          data-knowledge-role="${escapeMarkup(item.knowledgeRole)}"
          role="button" tabindex="0"
          aria-label="${escapeMarkup(`${item.label}：${item.explanation}`)}">
          <title>${escapeMarkup(`${item.label}：${item.explanation}`)}</title>
          ${shapeMarkup(item)}
        </g>`;
    }).join("");

    return `
      <svg class="co-mechanism-svg" viewBox="0 0 ${view.viewport.width} ${view.viewport.height}"
        role="img" aria-labelledby="coMechanismSvgTitle coMechanismSvgDesc">
        <title id="coMechanismSvgTitle">${escapeMarkup(view.title)}</title>
        <desc id="coMechanismSvgDesc">${escapeMarkup(view.hint)}</desc>
        <defs>
          ${["data", "address", "control", "status", "device", "logic"].map(kind => `
            <marker id="co-arrow-${kind}" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto">
              <path d="M0 0L9 4.5L0 9Z"></path>
            </marker>
            <marker id="co-arrow-${kind}-start" markerWidth="9" markerHeight="9" refX="1" refY="4.5" orient="auto">
              <path d="M9 0L0 4.5L9 9Z"></path>
            </marker>`).join("")}
        </defs>
        <g class="co-mechanism-edges">${edges}</g>
        <g class="co-mechanism-objects">${objectMarkup}</g>
      </svg>`;
  }

  function detailFor(view, visualId) {
    const item = view.objects.find(candidate => candidate.visualObjectId === visualId);
    if (item) {
      const connected = view.edges.filter(link =>
        link.sourceVisualObjectId === item.visualObjectId ||
        link.targetVisualObjectId === item.visualObjectId
      );
      return {
        rendererId: "shapes",
        viewId: view.id,
        visualObjectId: item.visualObjectId,
        title: item.label,
        type: KIND_LABELS[item.kind] || "图形对象",
        explanation: item.explanation,
        position: `位于“${view.title}”机制图中。`,
        connections: connected.map(link => {
          const outbound = link.sourceVisualObjectId === item.visualObjectId;
          const peerId = outbound ? link.targetVisualObjectId : link.sourceVisualObjectId;
          const peer = view.objects.find(candidate => candidate.visualObjectId === peerId);
          return `${outbound ? "输出" : "输入"}｜${link.label}｜${peer?.label || peerId}`;
        }),
        relatedNodeIds: item.relatedNodeIds,
        relatedEdgeIds: item.relatedEdgeIds,
        conceptIds: item.conceptIds,
        knowledgeCardIds: item.knowledgeCardIds
      };
    }
    const link = view.edges.find(candidate => candidate.actionId === visualId);
    if (!link) return null;
    const source = view.objects.find(candidate => candidate.visualObjectId === link.sourceVisualObjectId);
    const target = view.objects.find(candidate => candidate.visualObjectId === link.targetVisualObjectId);
    return {
      rendererId: "shapes",
      viewId: view.id,
      visualObjectId: link.actionId,
      title: link.label,
      type: `${KIND_LABELS[link.kind] || "信息"}通路`,
      explanation: link.explanation,
      position: `从“${source?.label || link.sourceVisualObjectId}”连接到“${target?.label || link.targetVisualObjectId}”。`,
      connections: [`起点｜${source?.label || link.sourceVisualObjectId}`, `终点｜${target?.label || link.targetVisualObjectId}`],
      relatedNodeIds: [...new Set([
        ...link.relatedNodeIds,
        ...(source?.relatedNodeIds || []),
        ...(target?.relatedNodeIds || [])
      ])],
      relatedEdgeIds: link.relatedEdgeIds,
      conceptIds: link.conceptIds,
      knowledgeCardIds: [...new Set([
        ...link.knowledgeCardIds,
        ...(source?.knowledgeCardIds || []),
        ...(target?.knowledgeCardIds || [])
      ])]
    };
  }

  function dispatchSelection(host, view, visualId) {
    const detail = detailFor(view, visualId);
    if (!detail) return;
    host.dispatchEvent(new CustomEvent("hardware-mechanism-select", {
      bubbles: true,
      detail
    }));
  }

  function mount(host, options = {}) {
    if (!host || typeof document === "undefined") return null;
    unmount(host);
    const sceneId = options.scene?.id || options.sceneId;
    const views = viewsByScene[sceneId] || [];
    if (!views.length) return null;
    const state = {
      sceneId,
      activeViewId: options.activeViewId && views.some(view => view.id === options.activeViewId)
        ? options.activeViewId
        : views[0].id,
      selectedVisualObjectId: "",
      stepIndex: 0
    };

    host.innerHTML = `
      <section class="co-mechanism" aria-label="${escapeMarkup(options.scene?.title || "计算机组成原理机制图")}">
        <div class="co-mechanism-toolbar">
          <div class="co-mechanism-tabs" role="tablist" aria-label="选择专用结构可视化">
            ${views.map(view => `<button type="button" role="tab" data-co-view="${escapeMarkup(view.id)}">${escapeMarkup(view.title)}</button>`).join("")}
          </div>
          <div class="co-mechanism-steps" hidden>
            <button type="button" data-co-step="previous" aria-label="上一步">←</button>
            <b id="coMechanismStepLabel"></b>
            <button type="button" data-co-step="next" aria-label="下一步">→</button>
          </div>
        </div>
        <div class="co-mechanism-heading">
          <div><span id="coMechanismKicker"></span><h4 id="coMechanismTitle"></h4></div>
          <p id="coMechanismHint"></p>
        </div>
        <div id="coMechanismCanvas" class="co-mechanism-canvas"></div>
        <p id="coMechanismSelection" class="co-mechanism-selection" aria-live="polite"></p>
      </section>`;

    const canvas = host.querySelector("#coMechanismCanvas");
    const selection = host.querySelector("#coMechanismSelection");
    const stepsHost = host.querySelector(".co-mechanism-steps");
    const stepLabel = host.querySelector("#coMechanismStepLabel");

    const currentView = () => views.find(view => view.id === state.activeViewId) || views[0];
    const render = ({ announce = false } = {}) => {
      const view = currentView();
      const selectedStillExists = view.objects.some(item => item.visualObjectId === state.selectedVisualObjectId) ||
        view.edges.some(item => item.actionId === state.selectedVisualObjectId);
      if (!selectedStillExists) state.selectedVisualObjectId = view.objects[0]?.visualObjectId || "";
      state.stepIndex = Math.max(0, Math.min(state.stepIndex, Math.max(0, view.steps.length - 1)));
      host.querySelectorAll("[data-co-view]").forEach(button => {
        const selected = button.dataset.coView === view.id;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-selected", String(selected));
      });
      host.querySelector("#coMechanismKicker").textContent = view.kicker || "SPECIALIZED STRUCTURE";
      host.querySelector("#coMechanismTitle").textContent = view.title;
      host.querySelector("#coMechanismHint").textContent = view.hint;
      canvas.innerHTML = renderView(view, state);
      const selectedDetail = detailFor(view, state.selectedVisualObjectId);
      selection.textContent = selectedDetail
        ? `${selectedDetail.title}：${selectedDetail.explanation}`
        : "单击图形、字段或线路查看其当前作用。";
      stepsHost.hidden = !view.steps.length;
      if (view.steps.length) {
        const step = view.steps[state.stepIndex];
        stepLabel.textContent = `${state.stepIndex + 1}/${view.steps.length} · ${step.title}`;
      }
      if (announce && state.selectedVisualObjectId) dispatchSelection(host, view, state.selectedVisualObjectId);
    };

    const selectVisual = visualId => {
      state.selectedVisualObjectId = visualId;
      render();
      dispatchSelection(host, currentView(), visualId);
    };

    const handleClick = event => {
      const viewButton = event.target.closest("[data-co-view]");
      if (viewButton) {
        state.activeViewId = viewButton.dataset.coView;
        state.stepIndex = 0;
        state.selectedVisualObjectId = "";
        render({ announce: true });
        return;
      }
      const stepButton = event.target.closest("[data-co-step]");
      if (stepButton) {
        const view = currentView();
        if (!view.steps.length) return;
        const delta = stepButton.dataset.coStep === "next" ? 1 : -1;
        state.stepIndex = (state.stepIndex + delta + view.steps.length) % view.steps.length;
        render();
        return;
      }
      const visualObject = event.target.closest("[data-visual-object-id]");
      if (visualObject) {
        selectVisual(visualObject.dataset.visualObjectId);
        return;
      }
      const visualEdge = event.target.closest("[data-visual-edge-id]");
      if (visualEdge) selectVisual(visualEdge.dataset.visualEdgeId);
    };

    const handleKeyDown = event => {
      if (!["Enter", " "].includes(event.key)) return;
      const visual = event.target.closest("[data-visual-object-id],[data-visual-edge-id]");
      if (!visual) return;
      event.preventDefault();
      selectVisual(visual.dataset.visualObjectId || visual.dataset.visualEdgeId);
    };

    host.addEventListener("click", handleClick);
    host.addEventListener("keydown", handleKeyDown);
    host.__coMechanismState = state;
    host.__coMechanismCleanup = () => {
      host.removeEventListener("click", handleClick);
      host.removeEventListener("keydown", handleKeyDown);
    };
    render({ announce: true });
    return state;
  }

  function unmount(host) {
    if (!host) return;
    host.__coMechanismCleanup?.();
    host.replaceChildren();
    delete host.__coMechanismState;
    delete host.__coMechanismCleanup;
  }

  const sceneMechanisms = Object.fromEntries(
    Object.entries(viewsByScene).map(([sceneId, views]) => [
      sceneId,
      {
        renderer: "shapes",
        views: views.map(view => ({
          id: view.id,
          title: view.title,
          relatedNodeIds: view.relatedNodeIds,
          relatedEdgeIds: [...new Set(view.edges.flatMap(item => item.relatedEdgeIds || []))],
          conceptIds: [...new Set(view.objects.flatMap(item => item.conceptIds || []))],
          knowledgeCardIds: view.knowledgeCardIds
        }))
      }
    ])
  );

  function validateDefinitions() {
    const issues = [];
    for (const view of Object.values(viewsById)) {
      const objectIds = new Set();
      const actionIds = new Set();
      for (const item of view.objects) {
        if (!item.visualObjectId) issues.push(`${view.id} 存在缺少 visualObjectId 的图元`);
        if (objectIds.has(item.visualObjectId)) issues.push(`${view.id} 图元 ID 重复：${item.visualObjectId}`);
        objectIds.add(item.visualObjectId);
        if (!item.explanation) issues.push(`${view.id}/${item.visualObjectId} 缺少点击解释`);
        for (const field of ["relatedNodeIds", "relatedEdgeIds", "conceptIds", "knowledgeCardIds"]) {
          if (!Array.isArray(item[field])) issues.push(`${view.id}/${item.visualObjectId} 的 ${field} 必须是数组`);
        }
      }
      for (const item of view.edges) {
        if (!item.actionId) issues.push(`${view.id} 存在缺少 actionId 的箭头`);
        if (actionIds.has(item.actionId)) issues.push(`${view.id} actionId 重复：${item.actionId}`);
        actionIds.add(item.actionId);
        if (!objectIds.has(item.sourceVisualObjectId)) issues.push(`${view.id}/${item.actionId} 起点不存在`);
        if (!objectIds.has(item.targetVisualObjectId)) issues.push(`${view.id}/${item.actionId} 终点不存在`);
        if (!item.explanation) issues.push(`${view.id}/${item.actionId} 缺少箭头解释`);
      }
      for (const step of view.steps || []) {
        for (const objectId of step.activeObjectIds || []) {
          if (!objectIds.has(objectId)) issues.push(`${view.id}/${step.id} 引用了不存在的图元 ${objectId}`);
        }
        for (const actionId of step.activeEdgeIds || []) {
          if (!actionIds.has(actionId)) issues.push(`${view.id}/${step.id} 引用了不存在的箭头 ${actionId}`);
        }
      }
    }
    return issues;
  }

  return {
    version: 1,
    rendererId: "shapes",
    viewsByScene,
    viewsById,
    sceneMechanisms,
    hasScene(sceneId) {
      return Boolean(viewsByScene[sceneId]?.length);
    },
    getViews(sceneId) {
      return viewsByScene[sceneId] || [];
    },
    textLayoutForObject,
    geometryForView,
    validateDefinitions,
    detailFor,
    mount,
    unmount
  };
});

;window.StudyDeskLoading?.confirmScript("assets/hardware/co-mechanism-visuals.js");
