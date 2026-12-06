(function attachHardwareGraphContracts(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HardwareGraphContracts = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildHardwareGraphContracts() {
  "use strict";

  const COMMON_PRESENTATION = {
    nodeAlignment: "center",
    typeLabelPosition: "above-title",
    titleEmphasis: "primary",
    summaryMaxLines: 2,
    typeLabelFontSize: 14,
    titleFontSize: 32,
    summaryFontSize: 17,
    edgeLabelFontSize: 14,
    detailPanel: "side-column"
  };

  const COMMON_THRESHOLDS = {
    normalMaxBends: 2,
    feedbackMaxBends: 3,
    warningBends: 3,
    dataDetourWarning: 1.3,
    dataDetourFailure: 1.55,
    controlDetourWarning: 1.4,
    controlDetourFailure: 1.7,
    feedbackDetourWarning: 1.65,
    feedbackDetourFailure: 2,
    overlapWarning: 8,
    overlapFailure: 20,
    minimumParallelSpacing: 12,
    minimumDenseRun: 24,
    labelMinimumDistance: 6,
    labelMaximumDistance: 22,
    labelDensityBox: 90,
    labelDensityLimit: 3,
    borderWarningDistance: 24,
    borderFailureRunRatio: 0.2,
    relatedEdgeMaximumViewportRatio: 0.58,
    visualGroupLengthDifference: 0.22,
    visualGroupBendDifference: 1,
    minimumZoneOccupancy: 0.48
  };

  const graphNode = (id, kind, title, typeLabel, summary, layout, ports, childSceneId = "") => ({
    id,
    kind,
    title,
    typeLabel,
    summary,
    childSceneId: childSceneId || undefined,
    layout,
    ports
  });

  const graphEdge = (
    id,
    source,
    target,
    kind,
    shortLabel,
    description,
    options = {}
  ) => ({
    id,
    source,
    target,
    kind,
    direction: options.direction || "forward",
    routingRole: options.routingRole || kind,
    visualGroup: options.visualGroup,
    visualPriority: options.visualPriority || 2,
    labelOffset: options.labelOffset || 0,
    shortLabel,
    description,
    routing: options.routing
  });

  const COMPUTER_SCENE = {
    id: "computer-interconnect",
    title: "计算机硬件结构与互连",
    viewport: { width: 1750, height: 900 },
    presentation: { ...COMMON_PRESENTATION, defaultVisualOrder: ["interconnect", "device"] },
    routingLint: {
      mainFlow: "top-to-bottom",
      thresholds: { ...COMMON_THRESHOLDS }
    },
    zones: [
      {
        id: "host",
        title: "主机核心",
        nodeIds: ["cpu", "memory", "io-interface", "system-bus"],
        layout: { x: 45, y: 55, width: 1410, height: 565 }
      },
      {
        id: "external-devices",
        title: "外部设备",
        nodeIds: ["peripheral", "external-storage"],
        layout: { x: 1120, y: 635, width: 585, height: 230 }
      }
    ],
    requiredNodes: ["cpu", "memory", "io-interface", "system-bus", "peripheral", "external-storage"],
    nodes: [
      graphNode("cpu", "compute", "CPU", "CENTRAL PROCESSING UNIT", "执行指令并控制整机", { x: 90, y: 115, width: 310, height: 190 }, [
        { id: "system-link", side: "bottom", offset: 0.5, kind: "interconnect", direction: "bidirectional" }
      ], "cpu"),
      graphNode("memory", "storage", "主存储器", "MAIN MEMORY", "按地址保存当前程序与数据", { x: 595, y: 115, width: 310, height: 190 }, [
        { id: "system-link", side: "bottom", offset: 0.5, kind: "interconnect", direction: "bidirectional" }
      ], "memory"),
      graphNode("io-interface", "interface", "I/O 接口", "INPUT / OUTPUT INTERFACE", "协调主机与外部设备", { x: 1100, y: 115, width: 310, height: 190 }, [
        { id: "system-link", side: "left", offset: 0.75, kind: "interconnect", direction: "bidirectional" },
        { id: "peripheral-link", side: "bottom", offset: 0.3, kind: "device", direction: "bidirectional" },
        { id: "storage-link", side: "bottom", offset: 0.72, kind: "device", direction: "bidirectional" }
      ], "io-interface"),
      graphNode("system-bus", "interconnect", "系统总线", "ADDRESS · DATA · CONTROL", "共享地址、数据与控制通路", { x: 525, y: 410, width: 450, height: 165 }, [
        { id: "cpu-link", side: "top", offset: 0.2, kind: "interconnect", direction: "bidirectional" },
        { id: "memory-link", side: "top", offset: 0.5, kind: "interconnect", direction: "bidirectional" },
        { id: "io-link", side: "right", offset: 0.5, kind: "interconnect", direction: "bidirectional" }
      ]),
      graphNode("peripheral", "external", "输入 / 输出设备", "PERIPHERAL", "键盘、显示器等设备", { x: 1150, y: 655, width: 265, height: 185 }, [
        { id: "interface-link", side: "top", offset: 0.5, kind: "device", direction: "bidirectional" }
      ]),
      graphNode("external-storage", "external", "外存设备", "DISK / SSD", "非易失性保存程序与数据", { x: 1435, y: 665, width: 235, height: 175 }, [
        { id: "interface-link", side: "top", offset: 0.5, kind: "device", direction: "bidirectional" }
      ])
    ],
    edges: [
      graphEdge("cpu-to-system-bus", { nodeId: "cpu", portId: "system-link" }, { nodeId: "system-bus", portId: "cpu-link" }, "interconnect", "地址 · 数据 · 控制", "CPU 通过系统总线与主存和 I/O 接口交换信息。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: -15,
        routing: { waypoints: [{ x: 245, y: 360 }, { x: 615, y: 360 }] }
      }),
      graphEdge("memory-to-system-bus", { nodeId: "memory", portId: "system-link" }, { nodeId: "system-bus", portId: "memory-link" }, "interconnect", "主存读写", "主存经地址、数据和控制通路完成读写。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: 16
      }),
      graphEdge("io-to-system-bus", { nodeId: "io-interface", portId: "system-link" }, { nodeId: "system-bus", portId: "io-link" }, "interconnect", "I/O 命令与数据", "I/O 接口经系统总线接收命令并交换数据和状态。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: 16,
        routing: { waypoints: [{ x: 1030, y: 257.5 }, { x: 1030, y: 492.5 }] }
      }),
      graphEdge("io-to-peripheral", { nodeId: "io-interface", portId: "peripheral-link" }, { nodeId: "peripheral", portId: "interface-link" }, "device", "设备数据 · 状态 · 命令", "I/O 接口把主机信号转换成外设可处理的形式。", {
        direction: "bidirectional",
        labelOffset: -14,
        routing: { waypoints: [{ x: 1282.5, y: 305 }, { x: 1282.5, y: 625 }] }
      }),
      graphEdge("io-to-external-storage", { nodeId: "io-interface", portId: "storage-link" }, { nodeId: "external-storage", portId: "interface-link" }, "device", "块数据 · 控制 · 状态", "外存作为 I/O 设备通过接口或控制器与主机交换块数据。", {
        direction: "bidirectional",
        labelOffset: 15,
        routing: { waypoints: [{ x: 1552.5, y: 305 }, { x: 1552.5, y: 625 }] }
      })
    ],
    boundaries: [],
    assertions: [
      { id: "computer-cpu-bus", type: "required-edge", source: "cpu.system-link", target: "system-bus.cpu-link", kind: "interconnect" },
      { id: "computer-memory-bus", type: "required-edge", source: "memory.system-link", target: "system-bus.memory-link", kind: "interconnect" },
      { id: "computer-io-bus", type: "required-edge", source: "io-interface.system-link", target: "system-bus.io-link", kind: "interconnect" }
    ]
  };

  const CPU_SCENE = {
    id: "cpu-datapath",
    title: "CPU 内部结构与数据通路",
    viewport: { width: 1280, height: 780 },
    presentation: {
      nodeAlignment: "center",
      typeLabelPosition: "above-title",
      titleEmphasis: "primary",
      summaryMaxLines: 2,
      typeLabelFontSize: 14,
      titleFontSize: 32,
      summaryFontSize: 17,
      edgeLabelFontSize: 14,
      detailPanel: "side-column",
      defaultVisualOrder: ["main-data", "control", "status"]
    },
    routingLint: {
      mainFlow: "top-to-bottom",
      thresholds: {
        normalMaxBends: 2,
        feedbackMaxBends: 3,
        warningBends: 3,
        dataDetourWarning: 1.25,
        dataDetourFailure: 1.45,
        controlDetourWarning: 1.35,
        controlDetourFailure: 1.55,
        feedbackDetourWarning: 1.55,
        feedbackDetourFailure: 1.9,
        overlapWarning: 8,
        overlapFailure: 20,
        minimumParallelSpacing: 12,
        minimumDenseRun: 24,
        labelMinimumDistance: 6,
        labelMaximumDistance: 20,
        labelDensityBox: 80,
        labelDensityLimit: 3,
        borderWarningDistance: 24,
        borderFailureRunRatio: 0.2,
        relatedEdgeMaximumViewportRatio: 0.5,
        visualGroupLengthDifference: 0.15,
        visualGroupBendDifference: 0,
        minimumZoneOccupancy: 0.55
      }
    },
    zones: [
      {
        id: "control-instruction",
        title: "控制与指令区",
        nodeIds: ["instruction-register", "control-unit"],
        layout: { x: 55, y: 75, width: 710, height: 255 }
      },
      {
        id: "registers",
        title: "寄存器区",
        nodeIds: ["register-file"],
        layout: { x: 735, y: 75, width: 525, height: 255 }
      },
      {
        id: "feedback",
        title: "状态与反馈区",
        nodeIds: ["cpu-status-register"],
        layout: { x: 415, y: 465, width: 330, height: 210 }
      },
      {
        id: "execute",
        title: "执行区",
        nodeIds: ["alu"],
        layout: { x: 735, y: 375, width: 525, height: 315 }
      }
    ],
    requiredNodes: [
      "control-unit",
      "instruction-register",
      "register-file",
      "alu",
      "cpu-status-register"
    ],
    nodes: [
      {
        id: "control-unit",
        kind: "control",
        title: "控制器",
        typeLabel: "CONTROL UNIT / CU",
        summary: "译码、时序与控制信号",
        layout: { x: 430, y: 120, width: 300, height: 180 },
        ports: [
          { id: "opcode-in", side: "left", offset: 0.55, kind: "control", direction: "in" },
          { id: "status-in", side: "bottom", offset: 0.47, kind: "status", direction: "in" },
          { id: "register-control-out", side: "right", offset: 0.5, kind: "control", direction: "out" },
          { id: "alu-control-out", side: "right", offset: 0.78, kind: "control", direction: "out" }
        ]
      },
      {
        id: "instruction-register",
        kind: "storage",
        title: "指令寄存器",
        typeLabel: "INSTRUCTION REGISTER / IR",
        summary: "保存当前正在执行的指令",
        layout: { x: 90, y: 135, width: 250, height: 150 },
        ports: [
          { id: "opcode-out", side: "right", offset: 0.56, kind: "control", direction: "out" }
        ]
      },
      {
        id: "register-file",
        kind: "storage",
        title: "寄存器组",
        typeLabel: "REGISTER FILE",
        summary: "保存地址、指令、操作数和结果",
        layout: { x: 770, y: 110, width: 470, height: 190 },
        ports: [
          { id: "control-in", side: "left", offset: 0.5263157894736842, kind: "control", direction: "in" },
          { id: "operand-a-out", side: "bottom", offset: 0.3, kind: "data", direction: "out" },
          { id: "operand-b-out", side: "bottom", offset: 0.5, kind: "data", direction: "out" },
          { id: "write-data-in", side: "bottom", offset: 0.75, kind: "data", direction: "in" }
        ]
      },
      {
        id: "alu",
        kind: "compute",
        title: "运算器",
        typeLabel: "ALU",
        summary: "算术、逻辑与移位处理",
        childSceneId: "alu",
        layout: { x: 770, y: 410, width: 470, height: 230 },
        ports: [
          { id: "operand-a-in", side: "top", offset: 0.3, kind: "data", direction: "in" },
          { id: "operand-b-in", side: "top", offset: 0.5, kind: "data", direction: "in" },
          { id: "result-out", side: "top", offset: 0.75, kind: "data", direction: "out" },
          { id: "control-in", side: "left", offset: 0.38, kind: "control", direction: "in" },
          { id: "flags-out", side: "left", offset: 0.72, kind: "status", direction: "out" }
        ]
      },
      {
        id: "cpu-status-register",
        kind: "storage",
        title: "状态寄存器",
        typeLabel: "PSW / FLAGS",
        summary: "保存运算产生的条件状态",
        layout: { x: 440, y: 500, width: 280, height: 150 },
        ports: [
          { id: "status-in", side: "right", offset: 0.504, kind: "status", direction: "in" },
          { id: "status-out", side: "top", offset: 0.468, kind: "status", direction: "out" }
        ]
      }
    ],
    edges: [
      {
        id: "register-file-to-alu-a",
        source: { nodeId: "register-file", portId: "operand-a-out" },
        target: { nodeId: "alu", portId: "operand-a-in" },
        kind: "data",
        direction: "forward",
        routingRole: "main-data",
        visualGroup: "alu-operands",
        visualPriority: 3,
        labelOffset: 14,
        shortLabel: "操作数 A",
        description: "寄存器组向 ALU 的 A 输入端提供第一个操作数。"
      },
      {
        id: "register-file-to-alu-b",
        source: { nodeId: "register-file", portId: "operand-b-out" },
        target: { nodeId: "alu", portId: "operand-b-in" },
        kind: "data",
        direction: "forward",
        routingRole: "main-data",
        visualGroup: "alu-operands",
        visualPriority: 3,
        labelOffset: 14,
        shortLabel: "操作数 B",
        description: "寄存器组向 ALU 的 B 输入端提供第二个操作数。"
      },
      {
        id: "control-unit-to-register-file",
        source: { nodeId: "control-unit", portId: "register-control-out" },
        target: { nodeId: "register-file", portId: "control-in" },
        kind: "control",
        direction: "forward",
        routingRole: "control",
        visualPriority: 2,
        labelOffset: -14,
        shortLabel: "寄存器读写控制",
        description: "控制器选择寄存器并控制寄存器组的读写动作。"
      },
      {
        id: "control-unit-to-alu",
        source: { nodeId: "control-unit", portId: "alu-control-out" },
        target: { nodeId: "alu", portId: "control-in" },
        kind: "control",
        direction: "forward",
        routingRole: "control",
        visualPriority: 2,
        labelOffset: 16,
        shortLabel: "运算控制",
        description: "控制器向 ALU 指定本次执行的运算类型。"
      },
      {
        id: "alu-result-writeback",
        source: { nodeId: "alu", portId: "result-out" },
        target: { nodeId: "register-file", portId: "write-data-in" },
        kind: "data",
        direction: "forward",
        routingRole: "main-data",
        visualPriority: 3,
        labelOffset: -14,
        shortLabel: "结果回写",
        description: "ALU 将运算结果送回寄存器组的写数据入口。"
      },
      {
        id: "instruction-register-to-control-unit",
        source: { nodeId: "instruction-register", portId: "opcode-out" },
        target: { nodeId: "control-unit", portId: "opcode-in" },
        kind: "control",
        direction: "forward",
        routingRole: "control",
        visualPriority: 2,
        labelOffset: -14,
        shortLabel: "操作码",
        description: "指令寄存器把操作码字段送给控制器译码。"
      },
      {
        id: "alu-to-status-register",
        source: { nodeId: "alu", portId: "flags-out" },
        target: { nodeId: "cpu-status-register", portId: "status-in" },
        kind: "status",
        direction: "forward",
        routingRole: "status-production",
        visualPriority: 1,
        labelOffset: -14,
        shortLabel: "运算状态",
        description: "ALU 根据运算结果产生零、进位和溢出等状态并写入状态寄存器。"
      },
      {
        id: "status-register-to-control-unit",
        source: { nodeId: "cpu-status-register", portId: "status-out" },
        target: { nodeId: "control-unit", portId: "status-in" },
        kind: "status",
        direction: "forward",
        routingRole: "feedback",
        visualPriority: 1,
        labelOffset: 16,
        shortLabel: "状态信息",
        description: "状态寄存器向控制器提供零、进位和溢出等条件状态。"
      }
    ],
    boundaries: [],
    assertions: [
      {
        id: "cpu-writeback-required",
        type: "required-edge",
        source: "alu.result-out",
        target: "register-file.write-data-in",
        kind: "data"
      },
      {
        id: "cpu-opcode-required",
        type: "required-edge",
        source: "instruction-register.opcode-out",
        target: "control-unit.opcode-in",
        kind: "control"
      },
      {
        id: "cpu-status-required",
        type: "required-edge",
        source: "cpu-status-register.status-out",
        target: "control-unit.status-in",
        kind: "status"
      },
      {
        id: "cpu-status-production-required",
        type: "required-edge",
        source: "alu.flags-out",
        target: "cpu-status-register.status-in",
        kind: "status"
      },
      {
        id: "cpu-writeback-must-not-leave-scene",
        type: "forbidden-boundary-edge",
        edgeId: "alu-result-writeback"
      },
      {
        id: "cpu-control-path-reachable",
        type: "required-reachable",
        sourceNodeId: "instruction-register",
        targetNodeId: "register-file",
        allowedKinds: ["control"]
      },
      {
        id: "cpu-result-must-not-enter-control-unit",
        type: "forbidden-edge",
        source: "alu.result-out",
        targetNodeId: "control-unit"
      }
    ]
  };

  const ALU_SCENE = {
    id: "alu-internal",
    title: "运算器内部功能单元",
    viewport: { width: 1400, height: 850 },
    presentation: { ...COMMON_PRESENTATION, defaultVisualOrder: ["status"] },
    routingLint: {
      mainFlow: "top-to-bottom",
      thresholds: { ...COMMON_THRESHOLDS }
    },
    zones: [
      {
        id: "function-units",
        title: "可选择的运算功能",
        nodeIds: ["adder", "logic-unit", "shifter"],
        layout: { x: 45, y: 65, width: 1310, height: 315 }
      },
      {
        id: "result-status",
        title: "结果状态",
        nodeIds: ["flags"],
        layout: { x: 480, y: 460, width: 440, height: 255 }
      }
    ],
    requiredNodes: ["adder", "logic-unit", "shifter", "flags"],
    nodes: [
      graphNode("adder", "compute", "加法器", "ARITHMETIC UNIT", "完成加减与地址计算", { x: 90, y: 120, width: 310, height: 190 }, [
        { id: "status-out", side: "bottom", offset: 0.5, kind: "status", direction: "out" }
      ]),
      graphNode("logic-unit", "compute", "逻辑单元", "LOGIC UNIT", "完成与、或、异或等位操作", { x: 545, y: 120, width: 310, height: 190 }, [
        { id: "status-out", side: "bottom", offset: 0.5, kind: "status", direction: "out" }
      ]),
      graphNode("shifter", "compute", "移位器", "SHIFT UNIT", "完成逻辑移位与算术移位", { x: 1000, y: 120, width: 310, height: 190 }, [
        { id: "status-out", side: "bottom", offset: 0.5, kind: "status", direction: "out" }
      ]),
      graphNode("flags", "storage", "状态标志", "FLAGS", "记录所选运算的零、进位与溢出等状态", { x: 520, y: 505, width: 360, height: 170 }, [
        { id: "adder-in", side: "top", offset: 0.25, kind: "status", direction: "in" },
        { id: "logic-in", side: "top", offset: 0.5, kind: "status", direction: "in" },
        { id: "shift-in", side: "top", offset: 0.75, kind: "status", direction: "in" }
      ])
    ],
    edges: [
      graphEdge("adder-to-flags", { nodeId: "adder", portId: "status-out" }, { nodeId: "flags", portId: "adder-in" }, "status", "算术结果特征", "选择算术运算时，加法器产生的结果特征更新状态标志。", {
        labelOffset: -14,
        routing: { waypoints: [{ x: 245, y: 415 }, { x: 610, y: 415 }] }
      }),
      graphEdge("logic-to-flags", { nodeId: "logic-unit", portId: "status-out" }, { nodeId: "flags", portId: "logic-in" }, "status", "逻辑结果特征", "选择逻辑运算时，逻辑单元产生的结果特征更新状态标志。", {
        labelOffset: 16,
        visualPriority: 2
      }),
      graphEdge("shifter-to-flags", { nodeId: "shifter", portId: "status-out" }, { nodeId: "flags", portId: "shift-in" }, "status", "移位结果特征", "选择移位运算时，移位器产生的结果特征更新状态标志。", {
        labelOffset: -14,
        routing: { waypoints: [{ x: 1155, y: 415 }, { x: 790, y: 415 }] }
      })
    ],
    boundaries: [],
    assertions: [
      { id: "alu-adder-status", type: "required-edge", source: "adder.status-out", target: "flags.adder-in", kind: "status" },
      { id: "alu-logic-status", type: "required-edge", source: "logic-unit.status-out", target: "flags.logic-in", kind: "status" },
      { id: "alu-shift-status", type: "required-edge", source: "shifter.status-out", target: "flags.shift-in", kind: "status" }
    ]
  };

  const MEMORY_SCENE = {
    id: "main-memory-internal",
    title: "主存储器内部逻辑结构",
    viewport: { width: 1400, height: 850 },
    presentation: { ...COMMON_PRESENTATION, defaultVisualOrder: ["address", "data", "control"] },
    routingLint: {
      mainFlow: "left-to-right",
      thresholds: { ...COMMON_THRESHOLDS, feedbackMaxBends: 4 }
    },
    zones: [
      {
        id: "address-selection",
        title: "地址选择",
        nodeIds: ["memory-address-buffer", "memory-decoder"],
        layout: { x: 45, y: 65, width: 780, height: 275 }
      },
      {
        id: "storage-core",
        title: "存储核心",
        nodeIds: ["memory-array"],
        layout: { x: 850, y: 45, width: 500, height: 330 }
      },
      {
        id: "read-write-path",
        title: "读写与数据通路",
        nodeIds: ["memory-control", "memory-data-buffer", "memory-rw"],
        layout: { x: 45, y: 465, width: 1305, height: 290 }
      }
    ],
    requiredNodes: [
      "memory-address-buffer",
      "memory-decoder",
      "memory-array",
      "memory-control",
      "memory-data-buffer",
      "memory-rw"
    ],
    nodes: [
      graphNode("memory-address-buffer", "storage", "地址缓冲", "ADDRESS BUFFER", "接收并保持本次访问地址", { x: 90, y: 115, width: 300, height: 170 }, [
        { id: "address-out", side: "right", offset: 0.5, kind: "address", direction: "out" }
      ]),
      graphNode("memory-decoder", "control", "地址译码器", "ADDRESS DECODER", "把地址转换为存储单元选择信号", { x: 475, y: 115, width: 310, height: 170 }, [
        { id: "address-in", side: "left", offset: 0.5, kind: "address", direction: "in" },
        { id: "select-out", side: "right", offset: 0.5, kind: "address", direction: "out" },
        { id: "enable-in", side: "bottom", offset: 0.5, kind: "control", direction: "in" }
      ]),
      graphNode("memory-array", "storage", "存储矩阵", "STORAGE ARRAY", "大量存储单元按行列组织", { x: 905, y: 90, width: 390, height: 240 }, [
        { id: "select-in", side: "left", offset: 0.5, kind: "address", direction: "in" },
        { id: "data-link", side: "bottom", offset: 0.5, kind: "data", direction: "bidirectional" }
      ]),
      graphNode("memory-control", "control", "控制电路", "CONTROL CIRCUIT", "处理片选、读写等控制信号", { x: 90, y: 520, width: 300, height: 175 }, [
        { id: "decoder-enable", side: "top", offset: 0.5, kind: "control", direction: "out" },
        { id: "rw-control", side: "right", offset: 0.5, kind: "control", direction: "out" }
      ]),
      graphNode("memory-data-buffer", "storage", "数据缓冲", "DATA BUFFER", "连接内部数据通路与系统数据总线", { x: 475, y: 520, width: 310, height: 175 }, [
        { id: "rw-link", side: "right", offset: 0.5, kind: "data", direction: "bidirectional" }
      ]),
      graphNode("memory-rw", "compute", "读写电路", "READ / WRITE CIRCUIT", "完成读出放大或写入驱动", { x: 905, y: 520, width: 390, height: 175 }, [
        { id: "array-link", side: "top", offset: 0.5, kind: "data", direction: "bidirectional" },
        { id: "buffer-link", side: "left", offset: 0.5, kind: "data", direction: "bidirectional" },
        { id: "control-in", side: "bottom", offset: 0.45, kind: "control", direction: "in" }
      ])
    ],
    edges: [
      graphEdge("memory-address-to-decoder", { nodeId: "memory-address-buffer", portId: "address-out" }, { nodeId: "memory-decoder", portId: "address-in" }, "address", "地址", "地址缓冲把稳定的访问地址送入地址译码器。", { visualPriority: 3, labelOffset: -15 }),
      graphEdge("memory-decoder-to-array", { nodeId: "memory-decoder", portId: "select-out" }, { nodeId: "memory-array", portId: "select-in" }, "address", "选中单元", "地址译码器产生存储单元选择信号。", { visualPriority: 3, labelOffset: -15 }),
      graphEdge("memory-control-to-decoder", { nodeId: "memory-control", portId: "decoder-enable" }, { nodeId: "memory-decoder", portId: "enable-in" }, "control", "译码使能", "控制电路使能本次地址译码。", {
        labelOffset: 16,
        routing: { waypoints: [{ x: 240, y: 425 }, { x: 630, y: 425 }] }
      }),
      graphEdge("memory-control-to-rw", { nodeId: "memory-control", portId: "rw-control" }, { nodeId: "memory-rw", portId: "control-in" }, "control", "读 / 写控制", "控制电路指定读出或写入动作。", {
        labelOffset: 16,
        routingRole: "feedback",
        routing: { waypoints: [{ x: 430, y: 607.5 }, { x: 430, y: 760 }, { x: 1080.5, y: 760 }] }
      }),
      graphEdge("memory-array-to-rw", { nodeId: "memory-array", portId: "data-link" }, { nodeId: "memory-rw", portId: "array-link" }, "data", "读出 / 写入", "存储矩阵与读写电路之间双向交换存储位数据。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: 16
      }),
      graphEdge("memory-rw-to-buffer", { nodeId: "memory-rw", portId: "buffer-link" }, { nodeId: "memory-data-buffer", portId: "rw-link" }, "data", "内部数据", "读写电路通过数据缓冲与系统数据总线交换数据。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: -15
      })
    ],
    boundaries: [],
    assertions: [
      { id: "memory-address-path", type: "required-reachable", sourceNodeId: "memory-address-buffer", targetNodeId: "memory-array", allowedKinds: ["address"] },
      { id: "memory-data-path", type: "required-reachable", sourceNodeId: "memory-array", targetNodeId: "memory-data-buffer", allowedKinds: ["data"] }
    ]
  };

  const IO_SCENE = {
    id: "io-interface-internal",
    title: "I/O 接口内部逻辑结构",
    viewport: { width: 1650, height: 900 },
    presentation: { ...COMMON_PRESENTATION, defaultVisualOrder: ["control", "status", "data", "device"] },
    routingLint: {
      mainFlow: "left-to-right",
      thresholds: { ...COMMON_THRESHOLDS, feedbackMaxBends: 4 }
    },
    zones: [
      {
        id: "host-facing",
        title: "主机侧寄存器与译码",
        nodeIds: ["io-address-decoder", "control-register", "status-register", "data-register"],
        layout: { x: 45, y: 45, width: 870, height: 805 }
      },
      {
        id: "device-facing",
        title: "设备侧控制",
        nodeIds: ["io-control-logic", "device-port"],
        layout: { x: 940, y: 150, width: 665, height: 570 }
      }
    ],
    requiredNodes: ["io-address-decoder", "control-register", "status-register", "data-register", "io-control-logic", "device-port"],
    nodes: [
      graphNode("io-address-decoder", "control", "端口地址译码", "PORT ADDRESS DECODER", "选择当前访问的接口寄存器", { x: 90, y: 115, width: 320, height: 175 }, [
        { id: "control-select", side: "right", offset: 0.25, kind: "control", direction: "out" },
        { id: "status-select", side: "right", offset: 0.5, kind: "control", direction: "out" },
        { id: "data-select", side: "right", offset: 0.75, kind: "control", direction: "out" }
      ]),
      graphNode("control-register", "storage", "控制寄存器", "CPU → INTERFACE", "保存 CPU 写入的控制命令", { x: 535, y: 75, width: 330, height: 175 }, [
        { id: "select-in", side: "left", offset: 0.5, kind: "control", direction: "in" },
        { id: "command-out", side: "right", offset: 0.5, kind: "control", direction: "out" }
      ]),
      graphNode("status-register", "storage", "状态寄存器", "INTERFACE → CPU", "保存设备和接口当前状态", { x: 535, y: 335, width: 330, height: 175 }, [
        { id: "select-in", side: "left", offset: 0.5, kind: "control", direction: "in" },
        { id: "status-in", side: "right", offset: 0.5, kind: "status", direction: "in" }
      ]),
      graphNode("data-register", "storage", "数据缓冲寄存器", "BIDIRECTIONAL DATA BUFFER", "暂存主机与设备交换的数据", { x: 535, y: 595, width: 330, height: 175 }, [
        { id: "select-in", side: "left", offset: 0.5, kind: "control", direction: "in" },
        { id: "data-link", side: "right", offset: 0.5, kind: "data", direction: "bidirectional" }
      ]),
      graphNode("io-control-logic", "control", "I/O 控制逻辑", "CONTROL LOGIC", "协调寄存器、设备信号与中断", { x: 990, y: 250, width: 330, height: 330 }, [
        { id: "command-in", side: "left", offset: 0.22, kind: "control", direction: "in" },
        { id: "status-out", side: "left", offset: 0.5, kind: "status", direction: "out" },
        { id: "data-link", side: "left", offset: 0.78, kind: "data", direction: "bidirectional" },
        { id: "device-link", side: "right", offset: 0.5, kind: "device", direction: "bidirectional" }
      ]),
      graphNode("device-port", "interface", "设备侧接口", "DEVICE PORT", "连接具体外部设备", { x: 1420, y: 300, width: 170, height: 230 }, [
        { id: "logic-link", side: "left", offset: 0.5, kind: "device", direction: "bidirectional" }
      ])
    ],
    edges: [
      graphEdge("io-select-control", { nodeId: "io-address-decoder", portId: "control-select" }, { nodeId: "control-register", portId: "select-in" }, "control", "选择控制寄存器", "端口地址译码器选中控制寄存器。", {
        labelOffset: -14,
        routing: { waypoints: [{ x: 465, y: 158.75 }, { x: 465, y: 162.5 }] }
      }),
      graphEdge("io-select-status", { nodeId: "io-address-decoder", portId: "status-select" }, { nodeId: "status-register", portId: "select-in" }, "control", "选择状态寄存器", "端口地址译码器选中状态寄存器。", {
        labelOffset: 15,
        routing: { waypoints: [{ x: 470, y: 202.5 }, { x: 470, y: 422.5 }] }
      }),
      graphEdge("io-select-data", { nodeId: "io-address-decoder", portId: "data-select" }, { nodeId: "data-register", portId: "select-in" }, "control", "选择数据寄存器", "端口地址译码器选中数据缓冲寄存器。", {
        labelOffset: 15,
        routing: { waypoints: [{ x: 450, y: 246.25 }, { x: 450, y: 682.5 }] }
      }),
      graphEdge("io-command", { nodeId: "control-register", portId: "command-out" }, { nodeId: "io-control-logic", portId: "command-in" }, "control", "控制命令", "控制寄存器把 CPU 写入的命令交给 I/O 控制逻辑。", { labelOffset: -15 }),
      graphEdge("io-status", { nodeId: "io-control-logic", portId: "status-out" }, { nodeId: "status-register", portId: "status-in" }, "status", "设备与接口状态", "I/O 控制逻辑更新状态寄存器供 CPU 读取。", { labelOffset: -15 }),
      graphEdge("io-data", { nodeId: "data-register", portId: "data-link" }, { nodeId: "io-control-logic", portId: "data-link" }, "data", "设备数据", "数据缓冲寄存器与设备侧控制逻辑双向交换数据。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: 15
      }),
      graphEdge("io-device", { nodeId: "io-control-logic", portId: "device-link" }, { nodeId: "device-port", portId: "logic-link" }, "device", "设备侧信号", "设备侧接口承载设备数据、状态与控制命令。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: -15
      })
    ],
    boundaries: [],
    assertions: [
      { id: "io-command-path", type: "required-edge", source: "control-register.command-out", target: "io-control-logic.command-in", kind: "control" },
      { id: "io-status-path", type: "required-edge", source: "io-control-logic.status-out", target: "status-register.status-in", kind: "status" },
      { id: "io-device-path", type: "required-edge", source: "io-control-logic.device-link", target: "device-port.logic-link", kind: "device" }
    ]
  };

  const STORAGE_ACCESS_SCENE = {
    id: "storage-access",
    title: "虚拟地址、Cache、主存与外存",
    viewport: { width: 1680, height: 950 },
    presentation: { ...COMMON_PRESENTATION, defaultVisualOrder: ["translation", "data", "page"] },
    routingLint: {
      mainFlow: "left-to-right",
      thresholds: { ...COMMON_THRESHOLDS, feedbackMaxBends: 4, relatedEdgeMaximumViewportRatio: 0.72 }
    },
    zones: [
      {
        id: "translation-zone",
        title: "① 地址转换",
        nodeIds: ["tlb", "physical-address"],
        layout: { x: 390, y: 45, width: 800, height: 260 }
      },
      {
        id: "normal-access-zone",
        title: "② 正常数据访问",
        nodeIds: ["cpu", "cache", "memory"],
        layout: { x: 45, y: 300, width: 1600, height: 350 }
      },
      {
        id: "page-zone",
        title: "③ 缺页调页",
        nodeIds: ["os-io", "external-storage"],
        layout: { x: 650, y: 670, width: 995, height: 235 }
      }
    ],
    requiredNodes: ["cpu", "tlb", "physical-address", "cache", "memory", "os-io", "external-storage"],
    nodes: [
      graphNode("cpu", "compute", "CPU", "PROCESSOR", "发出虚拟地址并接收目标数据", { x: 90, y: 390, width: 290, height: 180 }, [
        { id: "virtual-out", side: "top", offset: 0.52, kind: "translation", direction: "out" },
        { id: "cache-link", side: "right", offset: 0.5, kind: "data", direction: "bidirectional" }
      ]),
      graphNode("tlb", "storage", "快表 TLB", "TRANSLATION LOOKASIDE BUFFER", "缓存页表项：VPN → PPN", { x: 440, y: 90, width: 310, height: 170 }, [
        { id: "virtual-in", side: "left", offset: 0.5, kind: "translation", direction: "in" },
        { id: "physical-out", side: "right", offset: 0.5, kind: "translation", direction: "out" },
        { id: "page-table-link", side: "top", offset: 0.5, kind: "translation", direction: "bidirectional" }
      ]),
      graphNode("physical-address", "translation", "物理地址 PA", "PPN + PAGE OFFSET", "页框号与原页内偏移拼接", { x: 850, y: 90, width: 300, height: 170 }, [
        { id: "ppn-in", side: "left", offset: 0.5, kind: "translation", direction: "in" },
        { id: "cache-out", side: "bottom", offset: 0.5, kind: "address", direction: "out" }
      ]),
      graphNode("cache", "storage", "Cache", "CACHE MEMORY", "缓存主存中的指令块与数据块", { x: 850, y: 390, width: 300, height: 180 }, [
        { id: "address-in", side: "top", offset: 0.5, kind: "address", direction: "in" },
        { id: "cpu-link", side: "left", offset: 0.5, kind: "data", direction: "bidirectional" },
        { id: "memory-link", side: "right", offset: 0.5, kind: "data", direction: "bidirectional" }
      ]),
      graphNode("memory", "storage", "主存储器", "MAIN MEMORY", "保存页表、驻留页框及程序数据", { x: 1320, y: 320, width: 310, height: 300 }, [
        { id: "page-table-link", side: "top", offset: 0.55, kind: "translation", direction: "bidirectional" },
        { id: "cache-link", side: "left", offset: 0.5, kind: "data", direction: "bidirectional" },
        { id: "page-link", side: "bottom", offset: 0.45, kind: "page", direction: "bidirectional" }
      ], "memory"),
      graphNode("os-io", "control", "操作系统与 I/O 系统", "PAGE FAULT HANDLING", "处理缺页并组织页面调入与必要写回", { x: 710, y: 715, width: 390, height: 150 }, [
        { id: "memory-link", side: "top", offset: 0.75, kind: "page", direction: "bidirectional" },
        { id: "storage-link", side: "right", offset: 0.5, kind: "page", direction: "bidirectional" }
      ]),
      graphNode("external-storage", "external", "外存", "DISK / SSD", "保存当前未驻留在主存中的页面", { x: 1320, y: 705, width: 285, height: 175 }, [
        { id: "os-link", side: "left", offset: 0.5, kind: "page", direction: "bidirectional" }
      ])
    ],
    edges: [
      graphEdge("storage-cpu-to-tlb", { nodeId: "cpu", portId: "virtual-out" }, { nodeId: "tlb", portId: "virtual-in" }, "translation", "虚拟页号 VPN", "CPU 产生虚拟地址，虚拟页号送入 TLB 查询。", {
        visualPriority: 3,
        labelOffset: -15,
        routing: { waypoints: [{ x: 240.8, y: 175 }] }
      }),
      graphEdge("storage-tlb-to-pa", { nodeId: "tlb", portId: "physical-out" }, { nodeId: "physical-address", portId: "ppn-in" }, "translation", "TLB 命中：页框号 PPN", "TLB 命中时输出页框号。", { visualPriority: 3, labelOffset: -15 }),
      graphEdge("storage-tlb-page-table", { nodeId: "tlb", portId: "page-table-link" }, { nodeId: "memory", portId: "page-table-link" }, "translation", "TLB 未命中：查询页表并回填", "TLB 未命中时访问主存中的页表项，得到结果后可回填 TLB。", {
        direction: "bidirectional",
        routingRole: "feedback",
        labelOffset: -15,
        routing: { waypoints: [{ x: 595, y: 35 }, { x: 1490.5, y: 35 }] }
      }),
      graphEdge("storage-pa-to-cache", { nodeId: "physical-address", portId: "cache-out" }, { nodeId: "cache", portId: "address-in" }, "address", "物理地址", "地址转换完成后使用物理地址访问 Cache。", { visualPriority: 3, labelOffset: 16 }),
      graphEdge("storage-cache-to-cpu", { nodeId: "cache", portId: "cpu-link" }, { nodeId: "cpu", portId: "cache-link" }, "data", "Cache 命中：返回数据", "Cache 命中时直接向 CPU 返回指令或数据。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: -15
      }),
      graphEdge("storage-cache-to-memory", { nodeId: "cache", portId: "memory-link" }, { nodeId: "memory", portId: "cache-link" }, "data", "主存块回填", "Cache 未命中时从主存取块；替换脏块时按策略写回主存。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: -15
      }),
      graphEdge("storage-memory-to-os", { nodeId: "memory", portId: "page-link" }, { nodeId: "os-io", portId: "memory-link" }, "page", "缺页处理 / 页面装入", "页面不在主存时由操作系统处理缺页并安排页面装入。", {
        direction: "bidirectional",
        routingRole: "feedback",
        labelOffset: 16,
        routing: { waypoints: [{ x: 1459.5, y: 665 }, { x: 1002.5, y: 665 }] }
      }),
      graphEdge("storage-os-to-external", { nodeId: "os-io", portId: "storage-link" }, { nodeId: "external-storage", portId: "os-link" }, "page", "页面调入 / 必要写回", "操作系统通过 I/O 系统在主存和外存之间调入页面，必要时写回修改页。", {
        direction: "bidirectional",
        visualPriority: 3,
        labelOffset: -15
      })
    ],
    boundaries: [],
    assertions: [
      { id: "storage-translation", type: "required-reachable", sourceNodeId: "cpu", targetNodeId: "cache", allowedKinds: ["translation", "address"] },
      { id: "storage-normal-access", type: "required-edge", source: "cache.memory-link", target: "memory.cache-link", kind: "data" },
      { id: "storage-page-path", type: "required-reachable", sourceNodeId: "memory", targetNodeId: "external-storage", allowedKinds: ["page"] }
    ]
  };

  function nodeById(scene, nodeId) {
    return (scene.nodes || []).find(node => node.id === nodeId) || null;
  }

  function portById(scene, endpoint) {
    const node = nodeById(scene, endpoint?.nodeId);
    const port = node?.ports?.find(candidate => candidate.id === endpoint.portId) || null;
    return { node, port };
  }

  function portPoint(scene, endpoint) {
    const { node, port } = portById(scene, endpoint);
    if (!node || !port || !node.layout) return null;
    const { x, y, width, height } = node.layout;
    if (port.side === "top") return { x: x + width * port.offset, y, side: port.side };
    if (port.side === "right") return { x: x + width, y: y + height * port.offset, side: port.side };
    if (port.side === "bottom") return { x: x + width * port.offset, y: y + height, side: port.side };
    if (port.side === "left") return { x, y: y + height * port.offset, side: port.side };
    return null;
  }

  function outwardPoint(point, distance = 28) {
    if (point.side === "top") return { x: point.x, y: point.y - distance };
    if (point.side === "right") return { x: point.x + distance, y: point.y };
    if (point.side === "bottom") return { x: point.x, y: point.y + distance };
    return { x: point.x - distance, y: point.y };
  }

  function compactPoints(points) {
    return points.filter((point, index) => {
      const previous = points[index - 1];
      return !previous || point.x !== previous.x || point.y !== previous.y;
    });
  }

  function routeEdge(scene, edge) {
    const source = portPoint(scene, edge.source);
    const target = portPoint(scene, edge.target);
    if (!source || !target) return null;
    if (edge.routing?.waypoints?.length) {
      return compactPoints([source, ...edge.routing.waypoints, target]);
    }
    const sourceHorizontalSide = source.side === "left" || source.side === "right";
    const targetHorizontalSide = target.side === "left" || target.side === "right";
    const directlyFacingHorizontally =
      sourceHorizontalSide &&
      targetHorizontalSide &&
      source.side !== target.side &&
      source.y === target.y;
    const directlyFacingVertically =
      !sourceHorizontalSide &&
      !targetHorizontalSide &&
      source.side !== target.side &&
      source.x === target.x;
    if (directlyFacingHorizontally || directlyFacingVertically) {
      return [source, target];
    }
    const sourceStub = outwardPoint(source);
    const targetStub = outwardPoint(target);
    const sourceHorizontal = sourceHorizontalSide;
    const targetHorizontal = targetHorizontalSide;
    let middle;

    if (sourceHorizontal && targetHorizontal) {
      if (source.side === target.side) {
        const detourX = source.side === "right"
          ? Math.max(sourceStub.x, targetStub.x) + 36
          : Math.min(sourceStub.x, targetStub.x) - 36;
        middle = [
          { x: detourX, y: sourceStub.y },
          { x: detourX, y: targetStub.y }
        ];
      } else if (sourceStub.y === targetStub.y) {
        middle = [];
      } else {
        const midX = (sourceStub.x + targetStub.x) / 2;
        middle = [
          { x: midX, y: sourceStub.y },
          { x: midX, y: targetStub.y }
        ];
      }
    } else if (!sourceHorizontal && !targetHorizontal) {
      if (Number.isFinite(edge.routing?.laneY)) {
        middle = [
          { x: sourceStub.x, y: edge.routing.laneY },
          { x: targetStub.x, y: edge.routing.laneY }
        ];
      } else if (source.side === target.side) {
        const detourY = source.side === "bottom"
          ? Math.max(sourceStub.y, targetStub.y) + 36
          : Math.min(sourceStub.y, targetStub.y) - 36;
        middle = [
          { x: sourceStub.x, y: detourY },
          { x: targetStub.x, y: detourY }
        ];
      } else {
        const midY = (sourceStub.y + targetStub.y) / 2;
        middle = [
          { x: sourceStub.x, y: midY },
          { x: targetStub.x, y: midY }
        ];
      }
    } else if (sourceHorizontal) {
      middle = [{ x: sourceStub.x, y: targetStub.y }];
    } else {
      middle = [{ x: targetStub.x, y: sourceStub.y }];
    }

    return compactPoints([source, sourceStub, ...middle, targetStub, target]);
  }

  function labelPoint(points, offset = 0) {
    if (!points?.length) return null;
    let longest = { length: -1, start: points[0], end: points[1] || points[0] };
    for (let index = 1; index < points.length; index += 1) {
      const start = points[index - 1];
      const end = points[index];
      const length = Math.abs(end.x - start.x) + Math.abs(end.y - start.y);
      if (length > longest.length) longest = { length, start, end };
    }
    const horizontal = longest.start.y === longest.end.y;
    return {
      x: (longest.start.x + longest.end.x) / 2 + (horizontal ? 0 : offset),
      y: (longest.start.y + longest.end.y) / 2 + (horizontal ? offset : 0)
    };
  }

  return {
    version: 3,
    scenes: {
      [COMPUTER_SCENE.id]: COMPUTER_SCENE,
      [CPU_SCENE.id]: CPU_SCENE,
      [ALU_SCENE.id]: ALU_SCENE,
      [MEMORY_SCENE.id]: MEMORY_SCENE,
      [IO_SCENE.id]: IO_SCENE,
      [STORAGE_ACCESS_SCENE.id]: STORAGE_ACCESS_SCENE
    },
    nodeById,
    portById,
    portPoint,
    routeEdge,
    labelPoint
  };
});

;window.StudyDeskLoading?.confirmScript("assets/hardware/hardware-graph-contracts.js");
