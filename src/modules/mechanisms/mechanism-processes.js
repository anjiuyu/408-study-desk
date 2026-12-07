(function (global) {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const VIEWBOX = Object.freeze({ width: 1120, height: 610 });
  const KIND_LABELS = Object.freeze({
    data: "数据",
    address: "地址",
    control: "控制",
    status: "状态",
    state: "状态转换",
    lookup: "查找",
    block: "阻塞/唤醒",
    io: "I/O",
    feedback: "反馈"
  });
  const CONTEXT_VISUAL_POLICY = Object.freeze({
    actorOpacity: 0.64,
    edgeOpacity: 0.24,
    relatedEdgeOpacity: 0.72,
    activeOpacity: 1,
    contextEdgeWidth: 2,
    activeEdgeWidth: 4.25
  });

  const actor = (id, label, role, shape, x, y, w = 180, h = 92, context = false) =>
    ({ id, label, role, shape, x, y, w, h, context });
  const action = (
    id,
    order,
    source,
    target,
    label,
    kind,
    result,
    parallelGroup = "",
    routePoints = null
  ) => ({
    id,
    order,
    source,
    target,
    label,
    kind,
    result,
    parallelGroup,
    ...(Array.isArray(routePoints) && routePoints.length >= 2 ? { routePoints } : {})
  });
  const step = (id, title, summary, actions, outcome, state = {}) =>
    ({ id, title, summary, actions, outcome, state });
  const link = (source, target, label, kind = "data") => ({ source, target, label, kind });

  const SCENES = [
    {
      id: "co-cache-access",
      subject: "计算机组成原理",
      priority: "P0 核心",
      family: "存储层次",
      kicker: "CACHE ACCESS",
      title: "Cache 映射、访问、替换与写策略",
      subtitle: "同一静态骨架上追踪地址拆分、命中判断、缺失取块、替换与写回。",
      question: "一次访存怎样在 Cache 中完成命中或缺失处理？",
      knowledgeCardIds: ["CO-K127", "CO-K129", "CO-K130", "CO-K132", "CO-K133", "CO-K135", "CO-K136", "CO-K140"],
      actors: [
        actor("cpu", "CPU 请求", "给出主存地址和读写意图", "card", 34, 238, 160, 96),
        actor("address", "地址字段", "拆成标记、组索引和块内偏移", "table", 238, 68, 230, 112),
        actor("tag", "标记阵列", "保存有效位、标记和替换状态", "memory", 510, 54, 190, 126),
        actor("compare", "命中 / 替换控制", "比较标记；缺失时选择目标行", "decision", 820, 44, 160, 150),
        actor("data", "数据阵列", "保存各 Cache 行的数据块", "memory", 494, 264, 210, 132),
        actor("select", "块内选择", "按偏移选择目标字或字节", "decision", 760, 264, 160, 136),
        actor("memory", "主存 / 下级 Cache", "缺失时提供整块，必要时接收脏块写回", "memory", 884, 458, 202, 112, true)
      ],
      links: [
        link("cpu", "address", "主存地址", "address"),
        link("address", "tag", "组索引 + 标记", "lookup"),
        link("tag", "compare", "候选标记", "lookup"),
        link("address", "compare", "地址标记", "lookup"),
        link("data", "select", "候选数据块", "data"),
        link("address", "select", "块内偏移", "address"),
        link("select", "cpu", "目标数据", "data"),
        link("memory", "data", "整块填充", "data"),
        link("data", "memory", "脏块数据写回", "feedback"),
        link("compare", "tag", "替换选择 / 元数据更新", "control")
      ],
      steps: [
        step("split", "拆分地址并定位候选组", "CPU 给出地址；组索引先定位标记阵列和数据阵列中的候选组。", [
          action("cache-a1", "①", "cpu", "address", "送出主存地址", "address", "地址字段可被解释"),
          action("cache-a2", "②", "address", "tag", "组索引定位候选组", "lookup", "候选行集合确定")
        ], "已确定需要比较的 Cache 组；块内偏移暂不参与命中判断。"),
        step("compare", "比较标记与有效位", "候选行的标记与地址标记并行送入比较逻辑，同时检查有效位。", [
          action("cache-b1", "②a", "tag", "compare", "候选标记 + 有效位", "lookup", "提供 Cache 内标记", "cache-compare"),
          action("cache-b2", "②b", "address", "compare", "地址标记", "lookup", "提供请求标记", "cache-compare")
        ], "有效位为 1 且标记相等才算命中；只比较组号不能判定命中。"),
        step("hit", "读命中：选择并返回数据", "命中路被选中，块内偏移从数据块中选择所需字节或字。", [
          action("cache-c1", "③a", "data", "select", "命中行数据块", "data", "候选块进入选择器", "cache-hit"),
          action("cache-c2", "③b", "address", "select", "块内偏移", "address", "确定块内位置", "cache-hit"),
          action("cache-c3", "④", "select", "cpu", "目标数据", "data", "CPU 获得数据")
        ], "读命中可直接完成；写命中应切换到全写或回写情形，不能沿用读返回路径。"),
        step("write-through-hit", "写命中：全写法同时更新下层", "命中行中的目标字被修改，同时把本次写入继续送到主存或下级 Cache。", [
          action("cache-ch1", "③a", "cpu", "data", "更新命中行", "data", "Cache 中的新值生效", "cache-write-through"),
          action("cache-ch2", "③b", "cpu", "memory", "同步写下层", "feedback", "Cache 与下层保持一致", "cache-write-through")
        ], "全写法的每次写命中都继续写下层，通常配合写缓冲降低 CPU 等待。"),
        step("write-back-hit", "写命中：回写法只置脏位", "命中行先在 Cache 内更新，并把该行标为脏；下层暂不立即修改。", [
          action("cache-cw1", "③a", "cpu", "data", "更新命中行", "data", "Cache 中的新值生效", "cache-write-back"),
          action("cache-cw2", "③b", "compare", "tag", "设置脏位", "status", "记录下层副本已过期", "cache-write-back")
        ], "回写法把写下层推迟到脏行被替换时，因此替换前必须先检查脏位。"),
        step("write-miss-bypass", "写缺失：不写分配直接写下层", "不写分配策略不把缺失块调入 Cache，而是把本次写请求直接送往下层。", [
          action("cache-nwa1", "④", "cpu", "memory", "写地址与写入数据", "feedback", "下层完成本次写入")
        ], "写缺失是否取块由写分配策略决定；不写分配不能再无条件进入填充步骤。"),
        step("miss", "缺失：选择空行或牺牲行", "没有合法匹配行时，替换控制只在目标组内选择空行或牺牲行，并读取其有效位和脏位。", [
          action("cache-d1", "③", "compare", "tag", "选择目标行并检查脏位", "control", "替换目标与是否写回已经确定")
        ], "空行或干净牺牲行可以直接填充；只有有效且脏的牺牲行才先写回。"),
        step("writeback", "脏牺牲行：先写回下层", "把旧标记与组号形成的块地址和数据阵列中的整块数据同时送往下层，完成后才能复用该行。", [
          action("cache-w1", "④a", "tag", "memory", "旧块地址 + 写命令", "address", "下层定位写回块", "cache-writeback"),
          action("cache-w2", "④b", "data", "memory", "脏块数据", "feedback", "旧数据得到保存", "cache-writeback")
        ], "写回的是整个脏块，不是只写本次 CPU 请求的一个字；干净缺失路径跳过本步。"),
        step("refill-block", "从下层填充整块并更新元数据", "下层返回整块，Cache 同时更新数据、标记、有效位和替换状态。", [
          action("cache-e0", "⑤", "cpu", "memory", "请求缺失块地址", "address", "下层开始取块"),
          action("cache-e1", "⑥a", "memory", "data", "整块填充", "data", "新块进入数据阵列", "cache-refill"),
          action("cache-e2", "⑥b", "compare", "tag", "写入标记 / 有效位", "status", "新行变为有效", "cache-refill")
        ], "填充单位是整个 Cache 块；完成本步后还要重试原访问。"),
        step("refill-retry", "重试原访问并返回目标数据", "新行有效后，按原块内偏移选择所需字节或字并交给 CPU。", [
          action("cache-e3", "⑦", "data", "select", "按原偏移重试", "data", "选出目标数据"),
          action("cache-e4", "⑧", "select", "cpu", "返回目标数据", "data", "原请求完成")
        ], "一次缺失最终仍以原访存请求完成为终点；取回的是块，交给 CPU 的通常只是所需字或字节。")
      ]
    },
    {
      id: "co-instruction-cycle",
      subject: "计算机组成原理",
      priority: "P0 核心",
      family: "CPU",
      kicker: "INSTRUCTION CYCLE",
      title: "指令格式—寻址—指令周期—数据通路",
      subtitle: "沿 PC、MAR、存储层次、MDR、IR、控制器与 ALU 追踪一条指令。",
      question: "一条指令怎样从取指走到译码、执行与写回？",
      knowledgeCardIds: ["CO-K022", "CO-K210", "CO-K218", "CO-K245"],
      actors: [
        actor("pc", "PC", "保存下一条要取指令的地址", "state", 38, 78, 148, 88),
        actor("mar", "MAR", "保存本次主存访问地址", "state", 260, 70, 150, 88),
        actor("memory", "Cache / 主存", "按地址提供指令或数据", "memory", 474, 54, 198, 116),
        actor("mdr", "MDR", "缓存主存读写的数据", "state", 744, 70, 150, 88),
        actor("ir", "IR", "保存当前正在执行的指令", "state", 928, 70, 150, 88),
        actor("cu", "控制器 CU", "译码并按时序产生控制信号", "card", 474, 292, 222, 112),
        actor("registers", "寄存器组", "提供操作数并接收结果", "memory", 744, 300, 220, 126),
        actor("alu", "ALU", "执行运算或形成有效地址", "diamond", 110, 314, 190, 122)
      ],
      links: [
        link("pc", "mar", "指令地址", "address"),
        link("mar", "memory", "访存地址", "address"),
        link("memory", "mdr", "指令字 / 数据", "data"),
        link("mdr", "ir", "装入当前指令", "data"),
        link("ir", "cu", "操作码", "control"),
        link("cu", "registers", "寄存器读写控制", "control"),
        link("cu", "alu", "运算控制", "control"),
        link("registers", "alu", "操作数", "data"),
        link("alu", "registers", "结果写回", "feedback"),
        link("alu", "mar", "有效地址", "address"),
        link("mdr", "registers", "读数据写回", "data"),
        link("registers", "mdr", "待写数据", "data"),
        link("mdr", "memory", "存数数据", "data"),
        link("alu", "pc", "转移目标", "feedback")
      ],
      steps: [
        step("fetch-address", "形成取指地址", "PC 的内容送入 MAR；对顺序执行还可并行形成下一条地址。", [
          action("ic-a1", "①a", "pc", "mar", "PC → MAR", "address", "MAR 保存指令地址", "fetch-parallel"),
          action("ic-a2", "①b", "pc", "alu", "PC + 指令字长", "data", "形成顺序下一地址", "fetch-parallel"),
          action("ic-a3", "②", "alu", "pc", "更新 PC", "feedback", "PC 指向下一条顺序指令")
        ], "PC 已推进并不代表当前指令已经执行；它只是为后续取指准备默认顺序地址。"),
        step("memory-read", "发起取指访存", "MAR 给出地址，控制器给存储层次发出读命令。", [
          action("ic-b1", "②a", "mar", "memory", "指令地址", "address", "存储层次定位目标", "fetch-read"),
          action("ic-b2", "②b", "cu", "memory", "读命令", "control", "开始读取指令", "fetch-read")
        ], "地址说明“读哪里”，控制信号说明“做什么”；二者缺一不可。"),
        step("load-ir", "指令字装入 IR", "存储层次返回的指令字先进入 MDR，再装入 IR。", [
          action("ic-c1", "③", "memory", "mdr", "读出指令字", "data", "MDR 获得指令"),
          action("ic-c2", "④", "mdr", "ir", "装入 IR", "data", "当前指令稳定保存")
        ], "MAR 保存地址，MDR 保存交换内容，IR 保存当前指令，三者职责不能混淆。"),
        step("decode", "译码并读取操作数", "IR 的操作码送控制器；寄存器编号和立即数字段参与操作数准备。", [
          action("ic-d1", "⑤a", "ir", "cu", "操作码 / 寻址字段", "control", "控制器确定动作序列"),
          action("ic-d2", "⑤b", "cu", "registers", "读端口选择", "control", "寄存器读出被允许"),
          action("ic-d3", "⑥", "registers", "alu", "源操作数", "data", "ALU 输入就绪")
        ], "寻址方式决定操作数来自寄存器、立即数还是需要继续访存。"),
        step("execute-alu", "算术逻辑类：运算并写回寄存器", "控制器选择 ALU 操作；ALU 完成运算后把结果写入目的寄存器。", [
          action("ic-e1", "⑦", "cu", "alu", "运算控制", "control", "ALU 选择正确运算"),
          action("ic-e2", "⑧", "alu", "registers", "运算结果", "feedback", "结果写入目的寄存器")
        ], "算术逻辑类不需要再访问数据存储器；异常另行转入异常处理路径。"),
        step("execute-load", "取数类：形成地址、读存储器并写回", "ALU 形成有效地址送入 MAR，存储层次返回的数据经 MDR 写回目的寄存器。", [
          action("ic-l1", "⑦", "alu", "mar", "有效地址", "address", "MAR 保存数据地址"),
          action("ic-l2", "⑧a", "cu", "memory", "读命令", "control", "发起数据读取", "load-read"),
          action("ic-l3", "⑧b", "mar", "memory", "数据地址", "address", "存储层次定位操作数", "load-read"),
          action("ic-l4", "⑨", "memory", "mdr", "读出数据", "data", "MDR 获得操作数"),
          action("ic-l5", "⑩", "mdr", "registers", "写回目的寄存器", "data", "取数指令完成")
        ], "取数路径必须经过 MDR 或等价存储数据缓冲；有效地址不是最终读出的数据。"),
        step("execute-store", "存数类：形成地址并把寄存器数据写入存储器", "ALU 形成有效地址；源寄存器数据进入 MDR，并与地址、写命令共同完成存储。", [
          action("ic-s1", "⑦a", "alu", "mar", "有效地址", "address", "MAR 保存数据地址", "store-prepare"),
          action("ic-s2", "⑦b", "registers", "mdr", "待写数据", "data", "MDR 保存写入内容", "store-prepare"),
          action("ic-s3", "⑧a", "cu", "memory", "写命令", "control", "发起数据写入", "store-write"),
          action("ic-s4", "⑧b", "mar", "memory", "数据地址", "address", "定位目标单元", "store-write"),
          action("ic-s5", "⑧c", "mdr", "memory", "写入数据", "data", "目标单元被更新", "store-write")
        ], "存数类通常不把数据结果写回通用寄存器；地址、控制和数据三类信号必须配合。"),
        step("execute-branch", "转移成立：判断条件并改写 PC", "ALU 检查条件并形成转移目标；条件成立时用目标地址覆盖顺序 PC。", [
          action("ic-br1", "⑦", "cu", "alu", "条件判断控制", "control", "开始判断转移条件"),
          action("ic-br2", "⑧", "alu", "pc", "成立时写入转移目标", "feedback", "PC 改为目标地址")
        ], "本情形只表达条件成立；不成立时不能同时画出 PC 被目标地址覆盖。"),
        step("execute-branch-not-taken", "转移不成立：保留顺序 PC", "ALU 完成条件判断但结果不成立，控制器不发出目标地址写 PC 的使能。", [
          action("ic-brn1", "⑦", "cu", "alu", "条件判断控制", "control", "判断结果为不成立")
        ], "不转移时保留取指阶段已经形成的顺序 PC，不存在一条虚构的“写回原 PC”数据通路。")
      ]
    },
    {
      id: "cross-address-translation",
      subject: "跨科公共",
      priority: "P0 核心",
      family: "虚拟存储",
      kicker: "ADDRESS TRANSLATION",
      title: "TLB—多级页表—Cache—缺页",
      subtitle: "把虚拟地址翻译、权限检查、Cache 访问和缺页分支放在同一条可追踪路径上。",
      question: "CPU 给出虚拟地址后，硬件与操作系统分别在何时介入？",
      knowledgeCardIds: ["OS-K128", "OS-K129", "OS-K136", "OS-K145", "CO-K143", "CO-K144", "CO-K145"],
      actors: [
        actor("va", "CPU / 虚拟地址", "发出虚拟地址并接收目标数据", "table", 34, 74, 190, 104),
        actor("tlb", "TLB / 快表", "缓存近期页表项", "memory", 280, 58, 184, 120),
        actor("pt", "多级页表", "逐级把虚页号映射到页框号", "table", 520, 48, 210, 138),
        actor("pa", "物理地址", "页框号与原页内偏移拼接", "table", 790, 70, 192, 104),
        actor("cache", "Cache", "按物理地址或题设方式查询数据", "memory", 850, 294, 194, 126),
        actor("memory", "主存页框", "保存当前驻留页面和页表", "memory", 520, 300, 214, 132),
        actor("fault", "OS 缺页处理", "选择页框、调页并修复页表状态", "decision", 246, 300, 180, 148),
        actor("disk", "外存交换区 / 文件", "保存未驻留页面", "memory", 30, 454, 206, 112, true)
      ],
      links: [
        link("va", "tlb", "虚页号", "lookup"),
        link("tlb", "pa", "页框号", "lookup"),
        link("va", "pt", "各级索引", "address"),
        link("pt", "memory", "读取页表项", "data"),
        link("pt", "pa", "有效页框号", "lookup"),
        link("pa", "cache", "物理地址", "address"),
        link("cache", "memory", "缺失时访问主存", "data"),
        link("cache", "va", "目标数据返回 CPU", "data"),
        link("pt", "fault", "有效位 = 0", "status"),
        link("fault", "memory", "选择页框", "control"),
        link("fault", "disk", "发出调页请求", "io"),
        link("fault", "pt", "更新页表项", "feedback"),
        link("fault", "tlb", "失效或回填 TLB", "feedback")
      ],
      steps: [
        step("tlb-lookup", "先查 TLB", "虚页号与地址空间标识查询 TLB，本步只负责比较，不预设命中结果。", [
          action("vm-a1", "①", "va", "tlb", "虚页号 + 进程标识", "lookup", "开始快表匹配")
        ], "TLB 未命中只表示需要查内存中的页表，通常不等于页面缺失。"),
        step("tlb-hit", "TLB 命中：直接形成物理地址", "匹配项给出有效页框号，与原页内偏移拼接成物理地址。", [
          action("vm-a2", "②", "tlb", "pa", "命中的页框号", "lookup", "形成物理地址")
        ], "TLB 命中意味着跳过页表遍历，但不保证后续 Cache 命中。"),
        step("walk", "TLB 未命中：逐级查页表", "硬件或系统按题设逐级使用页目录号和页表索引读取页表项。", [
          action("vm-b1", "②a", "va", "pt", "各级页表索引", "address", "定位每一级页表项"),
          action("vm-b2", "②b", "pt", "memory", "读取页表项", "data", "获得下一级基址或最终页框"),
          action("vm-b3", "②c", "memory", "pt", "页表项内容", "feedback", "页表遍历继续")
        ], "多级页表的每一级都可能增加一次主存访问；TLB 未命中本身通常不是缺页。"),
        step("valid", "检查有效位与权限", "最终页表项有效且权限允许时形成物理地址，并可回填 TLB。", [
          action("vm-c1", "③a", "pt", "pa", "页框号 + 权限通过", "lookup", "物理地址形成", "translation-ok"),
          action("vm-c2", "③b", "pt", "tlb", "回填页表项", "feedback", "后续翻译可命中", "translation-ok")
        ], "权限错误与页面不在内存是不同异常；页内偏移在翻译前后不变。"),
        step("cache-access", "用物理地址访问 Cache", "形成物理地址后再按照题设的 Cache 组织查询数据；Cache 缺失是另一层独立分支。", [
          action("vm-d1", "④", "pa", "cache", "物理地址", "address", "开始 Cache 访问")
        ], "地址翻译和 Cache 命中是两个层次：页表解决地址映射，Cache 解决访问速度。"),
        step("cache-return", "Cache 命中并返回目标数据", "本情形按命中路径把目标数据返回 CPU；若 Cache 缺失，应进入 Cache 场景的取块与替换分支。", [
          action("vm-d3", "⑤", "cache", "va", "命中数据返回 CPU", "data", "本次访存完成")
        ], "这里不再无条件画主存填充，以免把 TLB 命中错误等同于 Cache 缺失。"),
        step("fault", "有效位为 0：产生缺页异常", "最终页表项表明页面不在内存，硬件保存异常信息并转入操作系统缺页处理程序。", [
          action("vm-e1", "③", "pt", "fault", "有效位 = 0", "status", "进入缺页异常")
        ], "TLB 未命中不是缺页；只有页表项表明页面未驻留时才进入本分支。"),
        step("fault-plan", "选择页框并发起调页", "操作系统选择空闲页框或牺牲页框，并向外存发起目标页面读取。", [
          action("vm-e2", "③b", "fault", "memory", "选择空闲或牺牲页框", "control", "目标页框确定"),
          action("vm-e3", "③c", "fault", "disk", "读取目标页面", "io", "外存开始传送")
        ], "若没有空闲页框，还需选择牺牲页；只有牺牲页为脏页时才必须先写回。"),
        step("fault-evict", "脏牺牲页先写回外存", "被替换页面已经修改时，必须先把该页从主存写回外存；干净页不需要这一步。", [
          action("vm-e7", "③d", "memory", "disk", "写回脏牺牲页", "io", "页框可安全复用")
        ], "“发生缺页”不等于“一定换出页面”，即使需要换出，也只有脏页必须写回。"),
        step("fault-load", "把目标页面调入所选页框", "外存把目标页面传入已准备好的主存页框。", [
          action("vm-e4", "③e", "disk", "memory", "页面调入页框", "data", "页面驻留主存")
        ], "页面调入完成后还不能直接继续原指令，页表与快表中的映射也必须同步修复。"),
        step("fault-update", "更新页表并维护 TLB", "操作系统写入页框号、置有效位，并失效旧快表项或回填新映射。", [
          action("vm-e5", "③f", "fault", "pt", "更新页框号与有效位", "feedback", "页表项恢复有效", "fault-update"),
          action("vm-e6", "③g", "fault", "tlb", "失效旧项或回填新项", "feedback", "快表状态与页表一致", "fault-update")
        ], "页表与快表修复后，处理程序返回；引起缺页的指令还必须重新执行。"),
        step("retry-translation", "重新执行原访存并再次翻译", "异常返回后重新发出原虚拟地址，更新后的快表或页表映射给出物理地址。", [
          action("vm-r1", "④", "va", "tlb", "重新查询虚页号", "lookup", "命中新映射"),
          action("vm-r2", "⑤", "tlb", "pa", "新页框号", "lookup", "重新形成物理地址")
        ], "缺页修复后仍须重新走地址翻译，不能直接把页面数据交给原指令。"),
        step("retry-access", "用新物理地址重新访问 Cache", "重新形成的物理地址用于查询 Cache。", [
          action("vm-r3", "⑥", "pa", "cache", "物理地址", "address", "重新访问 Cache"),
        ], "若 Cache 再发生缺失，则按 Cache 的独立缺失路径取块。"),
        step("retry-return", "原访存最终完成", "目标数据从 Cache 或完成填充后的 Cache 路径返回 CPU。", [
          action("vm-r4", "⑦", "cache", "va", "目标数据返回 CPU", "data", "原指令得以继续")
        ], "缺页处理的终点不是“页面已调入”，而是重新执行后原访问能够完成。")
      ]
    },
    {
      id: "os-semaphore-pv",
      subject: "操作系统",
      priority: "P0 核心",
      family: "同步与互斥",
      kicker: "SEMAPHORE P / V",
      title: "P/V 操作—同步互斥—阻塞与唤醒",
      subtitle: "连续追踪信号量 value、等待队列和进程状态，不把“唤醒”误当成“立即运行”。",
      question: "一次 P 或 V 操作会怎样改变资源计数、队列和进程状态？",
      knowledgeCardIds: ["OS-K96", "OS-K97", "OS-K222", "OS-K223"],
      actors: [
        actor("p1", "当前进程", "本次调用 P(S) 或 V(S) 的进程", "state", 40, 64, 170, 124),
        actor("sem", "记录型信号量 S", "value 表示可用许可或等待关系", "card", 310, 58, 224, 126),
        actor("queue", "S 的等待队列", "保存因该信号量阻塞的进程", "queue", 650, 66, 250, 116),
        actor("ready", "就绪队列", "被唤醒进程先回到这里", "queue", 804, 334, 248, 116),
        actor("resource", "临界资源 / 前驱条件", "许可对应的资源或同步事件", "decision", 330, 334, 220, 126),
        actor("cpu", "CPU 调度", "从就绪队列选择进程运行", "card", 52, 346, 188, 108, true)
      ],
      links: [
        link("p1", "sem", "P(S) / V(S)", "control"),
        link("sem", "queue", "value < 0：需要排队", "status"),
        link("p1", "queue", "保存现场并阻塞", "block"),
        link("sem", "resource", "许可变化", "state"),
        link("queue", "ready", "wakeup", "block"),
        link("ready", "cpu", "等待调度", "state")
      ],
      steps: [
        step("p-dec", "P：先原子减 1", "执行 P(S) 时先令 S.value--，测试结果决定继续还是阻塞。", [
          action("pv-a1", "①", "p1", "sem", "P(S)：value--", "control", "信号量值减少")
        ], "P/V 必须不可分割；检查条件不能与修改 value 分离。"),
        step("p-pass", "value ≥ 0：获得许可并继续", "减 1 后仍不小于 0，说明本次 P 成功取得一个许可。", [
          action("pv-b1", "②", "sem", "resource", "授予许可", "state", "P1 可进入临界区或越过同步点")
        ], "互斥信号量初值常为 1；同步信号量初值取决于先发生的事件数量。"),
        step("p-block", "value < 0：进入等待队列", "减 1 后为负，当前进程没有获得许可，保存现场并阻塞到 S 的队列。", [
          action("pv-c0", "②", "sem", "queue", "value < 0：确认存在等待关系", "status", "进入阻塞分支"),
          action("pv-c1", "③", "p1", "queue", "保存现场并加入 S 的等待队列", "block", "当前进程被挂起"),
          action("pv-c2", "④", "p1", "cpu", "让出 CPU", "state", "调度器可选择其他就绪进程")
        ], "负值常用于反映等待者关系；阻塞后当前进程不再占用 CPU。"),
        step("v-inc", "V：原子加 1", "执行 V(S) 时先令 S.value++，再判断是否存在需要唤醒的等待者。", [
          action("pv-d1", "①", "p1", "sem", "V(S)：value++", "feedback", "完成原子计数更新")
        ], "加 1 后还要按结果分支；不能在有等待者时同时宣称许可已经变成空闲。"),
        step("v-release", "value > 0：许可成为可用", "加 1 后为正，说明没有等待者需要接收本次许可，资源计数或同步事件对后续 P 操作可用。", [
          action("pv-d2", "②", "sem", "resource", "许可或前驱条件可用", "state", "后续 P 可取得许可")
        ], "V 不一定由曾执行 P 的同一进程调用；同步场景中它常由另一进程发布事件。"),
        step("v-wakeup", "value ≤ 0：唤醒一个等待者", "若加 1 后仍不大于 0，说明队列中有等待者，取出一个移入就绪队列。", [
          action("pv-e1", "③", "queue", "ready", "取出一个等待进程：阻塞 → 就绪", "block", "等待者进入就绪队列")
        ], "唤醒只完成“阻塞态 → 就绪态”，不保证该进程立即运行。")
      ]
    },
    {
      id: "os-process-lifecycle",
      subject: "操作系统",
      priority: "P0 核心",
      family: "进程管理",
      kicker: "PROCESS LIFECYCLE",
      title: "进程状态—PCB 队列—调度—上下文切换",
      subtitle: "把状态机、队列归属、调度决定和现场保存串成一条统一时间线。",
      question: "进程为什么转换状态，调度与上下文切换分别做什么？",
      knowledgeCardIds: ["OS-K68", "OS-K70", "OS-K82", "OS-K85", "OS-K114", "OS-K410", "OS-K417"],
      actors: [
        actor("new", "创建态", "正在建立 PCB 和初始资源", "state", 34, 48, 150, 114),
        actor("ready", "就绪队列", "具备运行条件但等待 CPU", "queue", 250, 46, 250, 112),
        actor("cpu", "运行态 / CPU", "当前占用处理机执行", "card", 590, 48, 212, 112),
        actor("blocked", "阻塞队列", "等待 I/O、信号量或其他事件", "queue", 780, 298, 252, 118),
        actor("pcb", "PCB / CPU 现场", "保存 PC、寄存器、状态和调度信息", "table", 432, 310, 242, 132),
        actor("exit", "终止态", "等待回收剩余信息和资源", "state", 894, 44, 160, 116),
        actor("event", "事件完成", "中断处理或内核事件使等待条件满足", "decision", 70, 340, 190, 118)
      ],
      links: [
        link("new", "ready", "接纳", "state"),
        link("ready", "cpu", "调度", "state"),
        link("cpu", "ready", "时间片到 / 抢占", "feedback"),
        link("cpu", "blocked", "等待事件", "block"),
        link("event", "blocked", "完成等待条件", "status"),
        link("blocked", "ready", "唤醒", "state"),
        link("cpu", "pcb", "保存现场", "control"),
        link("cpu", "exit", "结束 / 被终止", "state")
      ],
      steps: [
        step("create", "创建并进入就绪队列", "内核建立 PCB、分配必要资源，满足接纳条件后把进程加入就绪队列。", [
          action("pl-a1", "①a", "new", "pcb", "建立 PCB", "control", "进程拥有控制块", "create"),
          action("pl-a2", "①b", "new", "ready", "创建态 → 就绪态", "state", "等待 CPU", "create")
        ], "创建完成不等于立即运行；新进程先成为可调度对象。"),
        step("dispatch", "调度并恢复现场", "调度程序从就绪队列选出一个进程，分派程序恢复其 CPU 现场。", [
          action("pl-b1", "②a", "ready", "pcb", "选择队首 / 最高优先级 PCB", "control", "确定下一个进程", "dispatch"),
          action("pl-b2", "②b", "pcb", "cpu", "恢复 PC 与寄存器", "state", "就绪态 → 运行态", "dispatch")
        ], "调度是“选择谁”，上下文切换是“保存旧现场并恢复新现场”。"),
        step("preempt", "时间片到或更高优先级到来", "当前进程仍可运行，但 CPU 使用权被收回；现场保存后重新进入就绪队列。", [
          action("pl-c1", "③a", "cpu", "pcb", "保存当前 CPU 现场", "control", "PCB 记录断点", "preempt"),
          action("pl-c2", "③b", "cpu", "ready", "运行态 → 就绪态", "state", "等待再次调度", "preempt")
        ], "抢占不是阻塞：被抢占进程没有等待外部事件。"),
        step("block", "等待事件而主动/被迫阻塞", "运行进程发出阻塞式 I/O、P 操作失败或等待其他事件，进入相应阻塞队列。", [
          action("pl-d1", "④a", "cpu", "pcb", "保存现场与等待原因", "control", "记录阻塞断点", "block"),
          action("pl-d2", "④b", "cpu", "blocked", "运行态 → 阻塞态", "block", "让出 CPU", "block")
        ], "只有运行进程才能执行导致自身阻塞的操作；阻塞队列通常按等待事件分类。"),
        step("wakeup", "事件完成：阻塞转就绪", "中断处理程序或内核原语满足等待条件，把进程从阻塞队列移入就绪队列。", [
          action("pl-e1", "⑤a", "event", "blocked", "事件完成 / wakeup", "status", "定位等待进程", "wakeup"),
          action("pl-e2", "⑤b", "blocked", "ready", "阻塞态 → 就绪态", "state", "重新具备运行条件", "wakeup")
        ], "唤醒仍不等于立即运行；是否马上切换还取决于调度策略和当前时机。"),
        step("terminate", "进程结束并进入终止态", "进程正常结束、发生致命错误或被其他进程终止时，内核停止其执行并回收资源。", [
          action("pl-f1", "⑥a", "cpu", "pcb", "保存退出状态 / 记账信息", "control", "PCB 保留必要退出信息", "terminate"),
          action("pl-f2", "⑥b", "cpu", "exit", "运行态 → 终止态", "state", "等待父进程接收或内核回收", "terminate")
        ], "终止态不是继续等待 CPU 的普通队列状态；资源回收和 PCB 最终释放可能分阶段完成。")
      ]
    },
    {
      id: "co-pipeline-hazards",
      subject: "计算机组成原理",
      priority: "P0 核心",
      family: "流水线",
      kicker: "PIPELINE HAZARDS",
      title: "五段流水线—冒险—停顿、转发与清空",
      subtitle: "用阶段骨架和周期动作观察多条指令的重叠执行以及冒险处理。",
      question: "流水线中的相关怎样变成停顿、转发或清空？",
      knowledgeCardIds: ["CO-K274", "CO-K278", "CO-K279", "CO-K280", "CO-K281", "CO-K282", "CO-K283"],
      actors: [
        actor("if", "IF 取指", "按 PC 取得指令", "pipeline", 34, 112, 170, 260),
        actor("id", "ID 译码", "译码、读寄存器、检测相关", "pipeline", 252, 112, 170, 260),
        actor("ex", "EX 执行", "ALU 运算或形成地址", "pipeline", 470, 112, 170, 260),
        actor("mem", "MEM 访存", "访问数据存储层次", "pipeline", 688, 112, 170, 260),
        actor("wb", "WB 写回", "写回寄存器组", "pipeline", 906, 112, 170, 260),
        actor("hazard", "冒险检测 / 转发单元", "决定停顿、旁路或清空", "decision", 430, 444, 250, 118)
      ],
      links: [
        link("if", "id", "IF/ID", "data"),
        link("id", "ex", "ID/EX", "data"),
        link("ex", "mem", "EX/MEM", "data"),
        link("mem", "wb", "MEM/WB", "data"),
        link("hazard", "id", "停顿 / 清空", "control"),
        link("mem", "ex", "数据转发", "feedback"),
        link("wb", "ex", "写回值转发", "feedback")
      ],
      steps: [
        step("overlap", "正常重叠执行", "不同指令在同一周期占据不同阶段，理想情况下每周期完成一条指令。", [
          action("pipe-a1", "周期 n", "if", "id", "I3：进入 ID", "data", "I3 完成取指", "pipe-normal"),
          action("pipe-a2", "周期 n", "id", "ex", "I2：进入 EX", "data", "I2 获得操作数", "pipe-normal"),
          action("pipe-a3", "周期 n", "ex", "mem", "I1：进入 MEM", "data", "I1 完成执行", "pipe-normal"),
          action("pipe-a4", "周期 n", "mem", "wb", "I0：进入 WB", "data", "I0 准备写回", "pipe-normal")
        ], "重叠的是不同指令的不同阶段，不是一条指令同时处于所有阶段。"),
        step("raw", "检测 RAW 数据冒险", "后继指令在 ID/EX 需要的源操作数尚未由前驱指令产生或写回。", [
          action("pipe-b1", "①a", "ex", "hazard", "目的寄存器号", "status", "报告前驱写目标", "raw-compare"),
          action("pipe-b2", "①b", "id", "hazard", "源寄存器号", "status", "比较后继读源", "raw-compare")
        ], "判断 RAW 要看真正的读写寄存器及结果何时可用，不能只看指令相邻。"),
        step("forward", "结果已可用：转发旁路", "前驱结果从 EX/MEM 或 MEM/WB 直接送回 ALU 输入，无需等待寄存器写回。", [
          action("pipe-c1", "③a", "mem", "ex", "EX/MEM 结果转发", "feedback", "后继 ALU 获得最新值", "forward"),
          action("pipe-c2", "③b", "hazard", "ex", "选择转发输入", "control", "旁路多路器被控制", "forward")
        ], "转发减少停顿，但 load-use 相关常因数据到 MEM 末尾才可用而仍需停顿。"),
        step("stall", "数据尚不可用：插入气泡", "冻结 PC 和 IF/ID，向 ID/EX 注入空操作，让前驱继续向后推进。", [
          action("pipe-d1", "④a", "hazard", "if", "冻结 PC / 取指", "control", "不取新指令", "stall"),
          action("pipe-d2", "④b", "hazard", "id", "保持 IF/ID", "control", "相关指令留在 ID", "stall"),
          action("pipe-d3", "④c", "hazard", "ex", "注入气泡", "control", "EX 本周期执行空操作", "stall")
        ], "停顿不是把所有阶段都停住；通常只冻结前端，让更老指令继续流出。"),
        step("flush", "控制冒险：确认分支并清空错误路径", "分支结果确定后改写 PC，已经进入前端的错误路径指令被冲刷。", [
          action("pipe-e1", "⑤a", "ex", "hazard", "分支成立 + 目标地址", "status", "确认控制转移"),
          action("pipe-e2", "⑤b", "hazard", "if", "改写 PC", "control", "从正确目标重新取指", "flush"),
          action("pipe-e3", "⑤c", "hazard", "id", "清空错误路径指令", "control", "错误指令不产生体系结构效果", "flush")
        ], "停顿保留指令等待，清空则使错误路径指令失效；两者含义不同。")
      ]
    },
    {
      id: "os-file-access",
      subject: "操作系统",
      priority: "P0 核心",
      family: "文件管理",
      kicker: "FILE ACCESS CHAIN",
      title: "文件访问链：路径、打开文件表、inode 与磁盘块",
      subtitle: "分别演示 open 的路径解析和 read/write 的文件描述符快速访问链。",
      question: "文件名如何变成后续可重复使用的文件描述符和磁盘数据？",
      knowledgeCardIds: ["OS-K158", "OS-K318", "OS-K319", "OS-K322", "OS-K332", "OS-K423"],
      actors: [
        actor("process", "用户进程", "持有路径名、文件描述符和用户缓冲区", "card", 34, 74, 190, 112),
        actor("fd", "文件描述符表", "fd 索引到进程打开文件项", "table", 276, 58, 206, 128),
        actor("oft", "系统打开文件表", "保存偏移、状态与引用计数", "table", 538, 58, 214, 128),
        actor("path", "目录项 / 路径缓存", "把路径分量解析到 inode", "file", 270, 326, 208, 126),
        actor("inode", "inode / vnode", "保存文件元数据和块映射信息", "file", 548, 326, 206, 126),
        actor("cache", "页缓存 / 缓冲区", "缓存文件数据块", "memory", 814, 292, 204, 132),
        actor("disk", "磁盘数据块", "持久保存文件内容", "memory", 824, 486, 204, 102, true)
      ],
      links: [
        link("process", "path", "open(path)", "lookup"),
        link("path", "inode", "目录项命中", "lookup"),
        link("inode", "oft", "建立打开文件项", "control"),
        link("oft", "fd", "建立进程 fd", "control"),
        link("process", "fd", "read/write(fd)", "lookup"),
        link("fd", "oft", "打开文件项", "lookup"),
        link("oft", "inode", "文件对象", "lookup"),
        link("inode", "cache", "逻辑块映射", "address"),
        link("cache", "disk", "缺失时读块 / 回写", "io")
      ],
      steps: [
        step("open-path", "open：逐级解析路径", "内核从起始目录逐个查找路径分量，检查目录搜索权限并得到目标 inode。", [
          action("file-a1", "①", "process", "path", "路径名", "lookup", "开始路径解析"),
          action("file-a2", "②", "path", "inode", "目录项 → inode", "lookup", "定位文件对象")
        ], "路径解析服务于 open；open 成功后，普通 read/write 不再反复解析文件名。"),
        step("open-table", "建立打开文件关系", "内核建立或引用系统打开文件项，再在进程文件描述符表中分配一个 fd。", [
          action("file-b1", "③a", "inode", "oft", "文件对象 + 打开状态", "control", "系统打开文件项就绪", "open"),
          action("file-b2", "③b", "oft", "fd", "返回可用 fd 索引", "control", "进程获得文件描述符", "open")
        ], "fd 是进程内索引；系统打开文件项可保存当前偏移并被多个 fd 引用。"),
        step("fd-lookup", "read/write：从 fd 快速查表", "系统调用参数中的 fd 先索引进程表，再到系统打开文件表和 inode。", [
          action("file-c1", "④a", "process", "fd", "fd", "lookup", "找到进程打开文件项"),
          action("file-c2", "④b", "fd", "oft", "打开文件表指针", "lookup", "获得偏移与状态"),
          action("file-c3", "④c", "oft", "inode", "文件对象", "lookup", "获得块映射入口")
        ], "路径名和文件描述符是两条不同入口；后续操作依靠 fd 链。"),
        step("block-map", "把文件偏移映射到逻辑块", "打开文件项给出当前偏移，inode 的索引结构把文件逻辑块映射到底层块。", [
          action("file-d1", "⑤a", "oft", "inode", "当前偏移", "address", "确定文件逻辑块", "block-map"),
          action("file-d2", "⑤b", "inode", "cache", "逻辑块号 / 缓存键", "address", "查询页缓存", "block-map")
        ], "inode 保存的是映射信息，不是把整个文件内容直接放在 inode 中。"),
        step("read-hit", "read：页缓存命中并复制", "所需文件页已驻留时，内核直接从页缓存复制到用户缓冲区，再推进打开文件项中的偏移。", [
          action("file-e2", "⑥a", "cache", "process", "复制到用户缓冲区", "data", "read 返回数据", "file-read-hit"),
          action("file-e3", "⑥b", "process", "oft", "更新文件偏移", "feedback", "下次访问位置推进", "file-read-hit")
        ], "页缓存命中不需要本次再访问磁盘；控制表负责定位，页缓存承载文件正文。"),
        step("read-miss", "read：页缓存缺失后读取磁盘", "缓存未命中时，块层先把目标磁盘块读入页缓存，再复制到用户缓冲区并推进偏移。", [
          action("file-em1", "⑥a", "disk", "cache", "磁盘数据块", "io", "缓存获得文件数据"),
          action("file-em2", "⑥b", "cache", "process", "复制到用户缓冲区", "data", "read 返回数据"),
          action("file-em3", "⑥c", "process", "oft", "更新文件偏移", "feedback", "下次访问位置推进")
        ], "缺失时才发生磁盘 I/O；读取后留下的缓存页还能服务后续访问。"),
        step("write-cache", "write：把用户数据写入页缓存", "内核把用户缓冲区中的数据复制到对应页缓存页，标记为脏并推进文件偏移。", [
          action("file-ew1", "⑥a", "process", "cache", "用户写入数据", "data", "页缓存内容被修改", "file-write"),
          action("file-ew2", "⑥b", "process", "oft", "更新文件偏移", "feedback", "下次访问位置推进", "file-write")
        ], "普通缓冲写完成不等于数据已经持久化；返回时机取决于同步标志和文件系统策略。"),
        step("writeback", "脏页按策略写回磁盘", "同步请求、后台回写或内存回收触发时，文件系统把脏页写回对应磁盘块。", [
          action("file-ew3", "⑦", "cache", "disk", "脏页写回", "feedback", "持久化文件内容更新")
        ], "数据持久化的边界要结合 fsync、同步写和存储设备缓存等条件判断。")
      ]
    },
    {
      id: "cross-interrupt-return",
      subject: "跨科公共",
      priority: "P0 核心",
      family: "异常与中断",
      kicker: "INTERRUPT / EXCEPTION",
      title: "中断/异常—进入内核—调度判断—返回",
      subtitle: "区分硬件自动动作、软件现场保护、服务处理、调度决定和最终返回位置。",
      question: "进入内核是否必然调度？现场由谁保存，最后返回哪里？",
      knowledgeCardIds: ["OS-K46", "OS-K47", "OS-K53", "OS-K55", "OS-K82", "OS-K85", "OS-K417", "CO-K266", "CO-K268"],
      actors: [
        actor("user", "当前用户进程", "在用户态执行普通指令", "state", 40, 72, 190, 98),
        actor("cpu", "CPU 硬件入口", "检测事件、保存最小现场并切换特权级", "card", 292, 52, 220, 132),
        actor("vector", "向量 / 异常入口", "选择对应处理程序入口", "table", 570, 64, 190, 112),
        actor("handler", "内核处理程序", "保存完整软件现场并处理事件", "card", 816, 52, 240, 132),
        actor("scheduler", "调度判断", "判断是否需要切换到另一个进程", "diamond", 716, 326, 210, 126),
        actor("pcb", "PCB / 内核栈", "保存可恢复的进程上下文", "table", 408, 320, 224, 132),
        actor("return", "返回 / 切换", "恢复原进程或新进程的现场", "state", 90, 346, 220, 104)
      ],
      links: [
        link("user", "cpu", "中断 / 异常 / 系统调用", "status"),
        link("cpu", "vector", "事件号 / 向量号", "control"),
        link("vector", "handler", "入口地址", "control"),
        link("handler", "pcb", "软件现场", "control"),
        link("handler", "scheduler", "是否需要调度", "status"),
        link("scheduler", "pcb", "选择上下文", "control"),
        link("pcb", "return", "恢复现场", "state"),
        link("return", "user", "回到断点或下一条", "feedback")
      ],
      steps: [
        step("event", "事件到达并确定返回点", "CPU 在指令边界或规定时机接受事件；故障、陷入、外部中断的返回位置不同。", [
          action("int-a1", "①", "user", "cpu", "事件请求 / 同步异常", "status", "CPU 接受事件")
        ], "先区分事件来源与异常类型，再判断保存的是当前指令地址还是下一条指令地址。"),
        step("hardware", "硬件保存最小现场并进入内核", "硬件自动保存返回所需的最小信息，切换到内核态并屏蔽/调整中断状态。", [
          action("int-b1", "②a", "cpu", "pcb", "PC / 状态字等最小现场", "control", "形成硬件可返回点", "interrupt-entry"),
          action("int-b2", "②b", "cpu", "vector", "事件号查向量", "control", "选中处理入口", "interrupt-entry")
        ], "具体自动保存范围由体系结构决定；不能把所有通用寄存器都默认成硬件自动保存。"),
        step("handler", "进入处理程序并保存软件现场", "入口代码保存还需保留的寄存器，随后执行异常或中断服务。", [
          action("int-c1", "③a", "vector", "handler", "处理程序入口", "control", "转入内核代码", "handler"),
          action("int-c2", "③b", "handler", "pcb", "通用寄存器 / 内核上下文", "control", "完整现场可恢复", "handler")
        ], "硬件入口和软件处理是连续但不同的责任边界。"),
        step("schedule", "处理完成后判断是否调度", "处理程序可能唤醒进程或耗尽时间片；内核在合适时机判断是否需要重新调度。", [
          action("int-d1", "④", "handler", "scheduler", "就绪状态 / 抢占条件", "status", "作出调度判断"),
          action("int-d2", "⑤", "scheduler", "pcb", "选择原进程或新进程", "control", "确定要恢复的上下文")
        ], "进入内核只创造了调度机会，不等于每次中断或系统调用都会发生进程切换。"),
        step("return", "恢复现场并返回", "若不切换则恢复原进程；若切换则恢复新进程的 PCB，最后执行中断/异常返回。", [
          action("int-e1", "⑥a", "pcb", "return", "恢复软件与硬件现场", "state", "CPU 状态重建", "return"),
          action("int-e2", "⑥b", "return", "user", "返回断点 / 下一条 / 新进程", "feedback", "用户态执行继续", "return")
        ], "故障通常修复后重执行原指令；陷入常返回下一条；外部中断通常返回被打断位置或调度后的进程。")
      ]
    },
    {
      id: "cross-io-control",
      subject: "跨科公共",
      priority: "P0 核心",
      family: "I/O",
      kicker: "I/O CONTROL MODES",
      title: "程序查询、中断、DMA 与阻塞式 I/O",
      subtitle: "复用 CPU—接口—设备—主存底图，比较谁检查状态、谁搬数据、CPU 何时介入。",
      question: "不同 I/O 控制方式中，CPU、接口、DMA 和进程分别承担什么？",
      knowledgeCardIds: ["OS-K341", "OS-K344", "OS-K345", "OS-K415", "OS-K416", "CO-K369", "CO-K370", "CO-K371", "CO-K379"],
      actors: [
        actor("process", "请求进程", "发出系统调用并可能等待完成", "state", 34, 58, 180, 98),
        actor("cpu", "CPU", "设置控制信息、查询或处理中断", "card", 278, 44, 200, 126),
        actor("interface", "I/O 接口 / 控制器", "保存命令、状态并连接设备", "card", 566, 44, 226, 126),
        actor("device", "I/O 设备", "执行实际输入或输出", "device", 866, 54, 190, 112),
        actor("dma", "DMA 控制器", "取得总线后在设备与主存间成块传送", "decision", 570, 326, 226, 132),
        actor("memory", "主存缓冲区", "接收或提供 I/O 数据块", "memory", 860, 336, 194, 126),
        actor("blocked", "设备等待队列", "保存等待该 I/O 事件的进程", "queue", 230, 336, 250, 118)
      ],
      links: [
        link("process", "cpu", "系统调用", "control"),
        link("cpu", "interface", "命令 / 查询状态", "control"),
        link("interface", "device", "设备命令与数据", "io"),
        link("interface", "cpu", "中断请求", "status"),
        link("interface", "dma", "DMA 请求", "control"),
        link("dma", "memory", "成块传送", "data"),
        link("process", "blocked", "等待完成", "block"),
        link("cpu", "blocked", "内核唤醒完成请求者", "block")
      ],
      steps: [
        step("polling", "程序查询：CPU 反复检查状态", "CPU 启动设备后忙等接口状态，并由 CPU 指令逐次搬运数据。", [
          action("io-a1", "查询循环", "cpu", "interface", "读取状态寄存器", "control", "检查设备是否就绪"),
          action("io-a2", "就绪后", "interface", "cpu", "一个字 / 字节数据", "data", "数据经过 CPU"),
          action("io-a3", "随后", "cpu", "memory", "CPU 写入主存", "data", "一次数据传送完成")
        ], "程序查询不必产生中断；CPU 在等待与搬运阶段都深度介入。"),
        step("interrupt-start", "中断驱动：启动后阻塞进程", "CPU 设置接口并启动设备，请求进程若为阻塞式 I/O 则进入设备等待队列。", [
          action("io-b1", "①a", "process", "cpu", "发出 I/O 系统调用", "control", "内核接收请求"),
          action("io-b2", "①b", "cpu", "interface", "设置命令并启动设备", "control", "设备开始工作"),
          action("io-b3", "①c", "process", "blocked", "运行态 → 阻塞态", "block", "CPU 可运行其他进程")
        ], "设备忙不等于请求进程仍在运行；阻塞式请求会让出 CPU。"),
        step("interrupt-complete", "设备完成：中断 CPU 并搬运数据", "接口产生中断，CPU 执行服务程序；传统中断 I/O 中数据仍通常经 CPU 寄存器转移。", [
          action("io-c1", "②a", "device", "interface", "完成状态 / 数据", "io", "接口记录完成"),
          action("io-c2", "②b", "interface", "cpu", "中断请求", "status", "CPU 进入中断处理"),
          action("io-c3", "②c", "cpu", "memory", "服务程序搬运数据", "data", "数据进入主存"),
          action("io-c4", "②d", "cpu", "blocked", "内核唤醒完成请求者", "block", "阻塞进程转为就绪")
        ], "中断驱动减少等待浪费，但不能推出数据一定绕过 CPU。"),
        step("dma-start", "DMA：CPU 只设置整块参数", "CPU 把主存地址、设备方向和传送计数写入 DMA 控制器，随后可继续执行其他工作。", [
          action("io-d1", "③a", "cpu", "dma", "首地址 / 计数 / 方向", "control", "DMA 参数就绪"),
          action("io-d2", "③b", "dma", "interface", "启动 DMA 设备传送", "control", "DMA 接管后续块传送")
        ], "DMA 不是完全没有 CPU：初始化和完成处理仍需要 CPU。"),
        step("dma-transfer", "DMA 取得总线并成块传送", "DMA 控制器与设备握手并占用总线，在接口和主存之间直接传送数据。", [
          action("io-e1", "④a", "interface", "dma", "DMA 请求 / 设备数据", "io", "DMA 获得传送条件"),
          action("io-e2", "④b", "dma", "memory", "成块数据", "data", "地址递增、计数递减"),
          action("io-e3", "④c", "dma", "cpu", "完成中断", "status", "CPU 进入收尾处理"),
          action("io-e4", "④d", "cpu", "blocked", "唤醒完成请求者", "block", "阻塞进程转为就绪")
        ], "DMA 的核心是数据在设备与主存间直接成块传送；CPU 主要负责首尾控制。")
      ]
    },
    {
      id: "os-deadlock-banker",
      subject: "操作系统",
      priority: "P1 重要",
      family: "死锁",
      kicker: "DEADLOCK & BANKER",
      title: "资源分配图与银行家算法",
      subtitle: "把请求、试分配、安全性检查和提交/回滚放在同一张资源状态底图上。",
      question: "一次资源请求怎样经过银行家算法判断，资源分配图又怎样暴露死锁风险？",
      knowledgeCardIds: ["OS-K105", "OS-K109", "OS-K110", "OS-K111", "OS-K112"],
      actors: [
        actor("dead-process", "进程 / 请求向量", "提出 Request，并持有已分配资源", "state", 34, 54, 206, 112),
        actor("dead-banker", "银行家检查器", "检查 Request≤Need 与 Request≤Available", "decision", 430, 42, 224, 138),
        actor("dead-safe", "安全性算法", "寻找可完成进程并扩充 Work", "card", 850, 54, 218, 114),
        actor("dead-graph", "资源分配图", "请求边、分配边与等待环", "graph", 34, 344, 228, 126),
        actor("dead-available", "Available", "系统当前可立即分配的资源向量", "table", 300, 350, 190, 124),
        actor("dead-state", "Allocation / Need", "记录已分配量和剩余需求", "table", 540, 340, 230, 136),
        actor("dead-result", "提交或回滚", "安全则提交，不安全则恢复原状态", "state", 830, 346, 236, 122)
      ],
      links: [
        link("dead-process", "dead-banker", "Request", "control"),
        link("dead-available", "dead-banker", "可用量", "data"),
        link("dead-state", "dead-banker", "Need / Allocation", "data"),
        link("dead-banker", "dead-safe", "试分配状态", "control"),
        link("dead-safe", "dead-result", "安全 / 不安全", "status"),
        link("dead-process", "dead-graph", "请求与占有关系", "state"),
        link("dead-result", "dead-state", "提交或回滚", "feedback")
      ],
      steps: [
        step("dead-request", "提出请求并检查基本条件", "进程给出 Request，先检查它是否超过自身尚需量与系统当前可用量。", [
          action("dead-a1", "①a", "dead-process", "dead-banker", "Request", "control", "开始请求检查", "dead-check"),
          action("dead-a2", "①b", "dead-state", "dead-banker", "Need", "data", "确认未超出声明", "dead-check"),
          action("dead-a3", "①c", "dead-available", "dead-banker", "Available", "data", "确认当前资源足够", "dead-check")
        ], "Request＞Need 属于越界请求；Request＞Available 时进程等待，不进入试分配。"),
        step("dead-trial", "执行试分配", "暂时减少 Available，并同步增加该进程 Allocation、减少 Need。", [
          action("dead-b1", "②a", "dead-banker", "dead-available", "Available−Request", "feedback", "形成试分配可用量", "dead-trial"),
          action("dead-b2", "②b", "dead-banker", "dead-state", "更新 Allocation / Need", "control", "形成试分配状态", "dead-trial")
        ], "试分配只是安全性检测的假设状态，不等于已经最终提交。"),
        step("dead-safety", "寻找安全序列", "安全性算法令 Work=Available，反复寻找 Need≤Work 的未完成进程。", [
          action("dead-c1", "③a", "dead-banker", "dead-safe", "试分配后的系统状态", "control", "开始安全性扫描", "dead-safe"),
          action("dead-c2", "③b", "dead-safe", "dead-state", "检查 Need≤Work", "lookup", "尝试选出可完成进程", "dead-safe"),
          action("dead-c3", "③c", "dead-state", "dead-safe", "完成后释放 Allocation", "feedback", "Work 扩充并继续扫描", "dead-safe")
        ], "能让全部进程依次完成才是安全状态；找不到下一进程但仍有未完成者则不安全。"),
        step("dead-decision", "提交、回滚并观察等待环", "安全则提交试分配；不安全则恢复原状态。资源分配图同步呈现请求与占有关系。", [
          action("dead-d1", "④a", "dead-safe", "dead-result", "安全序列 / 无安全序列", "status", "形成分配结论", "dead-result"),
          action("dead-d2", "④b", "dead-result", "dead-state", "提交或恢复向量", "feedback", "系统状态确定", "dead-result"),
          action("dead-d3", "④c", "dead-process", "dead-graph", "请求边与分配边", "state", "显示等待关系", "dead-result")
        ], "不安全不等于当前已经死锁；单实例资源图中的环可直接说明死锁，多实例时还需进一步检测。")
      ]
    },
    {
      id: "os-cpu-scheduling-lab",
      subject: "操作系统",
      priority: "P1 重要",
      family: "进程调度",
      kicker: "CPU SCHEDULING LAB",
      title: "CPU 调度算法实验台",
      subtitle: "在到达队列、就绪队列、CPU 与时钟之间切换 FCFS、SJF/SRTF、优先级、RR 和 MLFQ。",
      question: "调度算法怎样选择下一个进程，抢占、时间片与等待时间怎样逐步变化？",
      knowledgeCardIds: ["OS-K82", "OS-K84", "OS-K86", "OS-K87", "OS-K88", "OS-K89", "OS-K413"],
      actors: [
        actor("sched-arrival", "到达进程", "携带到达时刻、服务时间与优先级", "queue", 34, 58, 212, 112),
        actor("sched-ready", "就绪队列", "按当前算法维护候选进程", "queue", 312, 48, 220, 130),
        actor("sched-dispatch", "调度器", "按算法规则选取队首或最优候选", "diamond", 606, 48, 206, 130),
        actor("sched-cpu", "CPU 时间轴", "执行当前进程并累计运行时间", "timeline", 872, 58, 196, 112),
        actor("sched-clock", "时钟 / 事件", "时间片到、进程到达或 I/O 完成", "state", 112, 350, 220, 112),
        actor("sched-preempt", "抢占与重新排队", "保存上下文并把未完成进程放回队列", "state", 422, 342, 232, 126),
        actor("sched-finish", "完成统计", "周转、带权周转、等待与响应时间", "table", 770, 342, 250, 128)
      ],
      links: [
        link("sched-arrival", "sched-ready", "进入就绪队列", "state"),
        link("sched-ready", "sched-dispatch", "候选集合", "control"),
        link("sched-dispatch", "sched-cpu", "分派", "control"),
        link("sched-clock", "sched-preempt", "时间片 / 抢占事件", "status"),
        link("sched-cpu", "sched-preempt", "保存未完成进程", "feedback"),
        link("sched-preempt", "sched-ready", "重新排队", "feedback"),
        link("sched-cpu", "sched-finish", "完成时刻", "state")
      ],
      steps: [
        step("sched-arrive", "进程到达并进入就绪队列", "新进程携带到达时间、估计服务时间和优先级进入当前算法维护的队列。", [
          action("sched-a1", "①", "sched-arrival", "sched-ready", "PCB 与调度属性", "state", "进程成为候选")
        ], "FCFS 按到达顺序；SJF/SRTF 比较服务时间；优先级算法比较优先级；MLFQ 还要决定进入哪一级。"),
        step("sched-select", "调度器选择并分派", "CPU 空闲或发生可调度事件时，调度器从就绪集合选出一个进程。", [
          action("sched-b1", "②a", "sched-ready", "sched-dispatch", "就绪候选集合", "control", "运行调度规则", "sched-select"),
          action("sched-b2", "②b", "sched-dispatch", "sched-cpu", "选中进程上下文", "control", "进程开始或继续运行", "sched-select")
        ], "算法是否抢占决定新到达的更优进程能否立即替换当前进程。"),
        step("sched-event", "时钟或新事件触发重新判断", "时间片到、新进程到达、I/O完成或当前进程结束，都可能改变调度状态。", [
          action("sched-c1", "③a", "sched-clock", "sched-preempt", "时间片到 / 抢占条件", "status", "判断是否保存当前进程", "sched-event"),
          action("sched-c2", "③b", "sched-cpu", "sched-preempt", "未完成进程上下文", "feedback", "形成重新排队对象", "sched-event"),
          action("sched-c3", "③c", "sched-preempt", "sched-ready", "按规则插回队列", "feedback", "等待下一次调度", "sched-event")
        ], "RR 的时间片到会重新排队；SRTF 在更短作业到达时可抢占；非抢占算法则通常等当前运行段结束。"),
        step("sched-account", "完成并计算指标", "进程完成后记录完成时刻，据到达、服务和首次响应时刻计算各项指标。", [
          action("sched-d1", "④a", "sched-cpu", "sched-finish", "完成时刻与运行量", "state", "得到单进程指标", "sched-account"),
          action("sched-d2", "④b", "sched-finish", "sched-dispatch", "CPU 已空闲", "status", "触发下一次选择", "sched-account")
        ], "周转时间=完成−到达；带权周转=周转/服务；响应时间看首次获得 CPU，不能与等待时间混为一谈。")
      ]
    },
    {
      id: "co-memory-chip-expansion",
      subject: "计算机组成原理",
      priority: "P1 重要",
      family: "主存",
      kicker: "MEMORY CHIP EXPANSION",
      title: "主存芯片扩展与低位交叉",
      subtitle: "用地址字段、片选译码、芯片组和数据总线展示位扩展、字扩展及并行存储体选择。",
      question: "地址线、片选线和数据线怎样共同决定访问哪组芯片、哪一个存储字？",
      knowledgeCardIds: ["CO-K111", "CO-K112", "CO-K113", "CO-K114", "CO-K115", "CO-K116", "CO-K117"],
      actors: [
        actor("memx-cpu", "CPU 地址 / 数据端", "给出地址、读写控制并交换数据", "card", 34, 52, 214, 126),
        actor("memx-field", "地址字段", "高位选组，低位选字或存储体", "bits", 308, 48, 220, 132),
        actor("memx-decode", "片选译码器", "把高位地址译成唯一片选信号", "decoder", 592, 50, 208, 128),
        actor("memx-bank", "芯片组 / 存储体", "多片并联扩位，多组扩充字数", "memory", 862, 48, 206, 130),
        actor("memx-control", "读写控制", "统一驱动所选芯片完成读或写", "state", 102, 350, 206, 110),
        actor("memx-data", "数据总线", "并行拼接各芯片的数据位", "bus", 392, 344, 238, 120),
        actor("memx-interleave", "低位交叉体", "低位地址选体，高位地址选体内字", "table", 762, 336, 260, 136)
      ],
      links: [
        link("memx-cpu", "memx-field", "地址", "address"),
        link("memx-field", "memx-decode", "高位片选字段", "address"),
        link("memx-decode", "memx-bank", "片选信号", "control"),
        link("memx-control", "memx-bank", "读 / 写", "control"),
        link("memx-bank", "memx-data", "并行数据位", "data"),
        link("memx-data", "memx-cpu", "存储字", "data"),
        link("memx-field", "memx-interleave", "低位体号 + 体内地址", "address")
      ],
      steps: [
        step("memx-split", "拆分地址与容量需求", "先由目标容量和芯片规格确定需要几片扩位、几组扩字，再划分地址字段。", [
          action("memx-a1", "①", "memx-cpu", "memx-field", "主存地址", "address", "得到片选与片内字段")
        ], "扩位倍数由目标字长/芯片位宽决定；扩字倍数由目标字数/芯片字数决定。"),
        step("memx-select", "高位译码选择芯片组", "字扩展时，高位地址送片选译码器，只使一组芯片有效。", [
          action("memx-b1", "②a", "memx-field", "memx-decode", "高位组号", "address", "译码片选", "memx-select"),
          action("memx-b2", "②b", "memx-decode", "memx-bank", "唯一片选", "control", "选中一组芯片", "memx-select")
        ], "未选中的芯片组数据端应处于高阻或不驱动状态，不能同时争用数据总线。"),
        step("memx-access", "所选芯片并行读写", "位扩展的多片芯片共享地址与控制线，各自贡献存储字的一部分位。", [
          action("memx-c1", "③a", "memx-control", "memx-bank", "读写命令", "control", "启动所选芯片", "memx-access"),
          action("memx-c2", "③b", "memx-bank", "memx-data", "多片并行数据位", "data", "拼成完整机器字", "memx-access"),
          action(
            "memx-c3",
            "③c",
            "memx-data",
            "memx-cpu",
            "完整存储字",
            "data",
            "CPU 完成数据交换",
            "memx-access",
            [{ x: 511, y: 464 }, { x: 511, y: 506 }, { x: 70, y: 506 }, { x: 70, y: 178 }]
          )
        ], "扩位时芯片同时工作；扩字时同一时刻通常只选中一个芯片组。"),
        step("memx-interleave", "低位交叉连续访问", "低位交叉用低位地址选存储体，相邻地址轮流落入不同存储体。", [
          action("memx-d1", "④a", "memx-field", "memx-interleave", "体号与体内地址", "address", "定位并行存储体", "memx-interleave"),
          action("memx-d2", "④b", "memx-interleave", "memx-data", "交叉体连续数据", "data", "重叠启动提高带宽", "memx-interleave")
        ], "低位交叉改善连续地址吞吐量，不会缩短单个存储体自身的存取周期。")
      ]
    },
    {
      id: "co-bus-transaction-timing",
      subject: "计算机组成原理",
      priority: "P1 重要",
      family: "总线",
      kicker: "BUS TRANSACTION & TIMING",
      title: "总线事务与同步 / 异步定时",
      subtitle: "在主设备、仲裁器、共享总线与从设备之间展示申请、寻址、握手、成组传送和释放。",
      question: "一次总线事务怎样取得控制权，同步与异步定时分别如何确认传送完成？",
      knowledgeCardIds: ["CO-K320", "CO-K326", "CO-K327", "CO-K328", "CO-K329", "CO-K334", "CO-K335"],
      actors: [
        actor("bust-master", "总线主设备", "发起事务并给出地址与命令", "card", 34, 54, 204, 116),
        actor("bust-bus", "共享总线", "承载地址、数据和控制信号", "bus", 340, 54, 220, 116),
        actor("bust-slave", "总线从设备", "响应地址并完成读写", "device", 700, 48, 208, 128),
        actor("bust-arbiter", "仲裁器", "在多个申请者中授予总线控制权", "diamond", 34, 346, 206, 128),
        actor("bust-clock", "公共时钟", "同步定时规定固定节拍", "timeline", 290, 352, 216, 108),
        actor("bust-handshake", "请求 / 应答握手", "异步定时根据双方实际速度推进", "state", 650, 338, 246, 136)
      ],
      links: [
        link("bust-master", "bust-arbiter", "总线请求", "control"),
        link("bust-arbiter", "bust-master", "总线允许", "feedback"),
        link("bust-master", "bust-bus", "地址 / 命令", "address"),
        link("bust-bus", "bust-slave", "选择与数据", "data"),
        link("bust-clock", "bust-bus", "同步节拍", "control"),
        link("bust-slave", "bust-handshake", "应答", "status"),
        link("bust-handshake", "bust-master", "完成确认", "feedback")
      ],
      steps: [
        step("bust-arbitrate", "申请并取得总线控制权", "主设备先请求共享总线，仲裁器按优先级或公平规则授予控制权。", [
          action("bust-a1", "①a", "bust-master", "bust-arbiter", "Bus Request", "control", "进入仲裁", "bus-arb"),
          action("bust-a2", "①b", "bust-arbiter", "bust-master", "Bus Grant", "feedback", "主设备获得控制权", "bus-arb")
        ], "仲裁解决谁能使用总线，不等于从设备已经完成本次数据传送。"),
        step("bust-address", "发出地址和读写命令", "主设备驱动地址及控制信号，从设备译码并准备响应。", [
          action("bust-b1", "②a", "bust-master", "bust-bus", "地址 + 读写命令", "address", "总线进入寻址阶段", "bus-address"),
          action("bust-b2", "②b", "bust-bus", "bust-slave", "选择从设备", "control", "目标设备开始响应", "bus-address")
        ], "地址阶段和数据阶段可在突发或流水式总线中部分重叠，但必须按具体协议判断。"),
        step("bust-timing", "按同步节拍或异步握手推进", "同步总线按公共时钟采样；异步总线用请求和应答适配不同速度。", [
          action("bust-c1", "③a", "bust-clock", "bust-bus", "固定采样节拍", "control", "同步传送按周期推进", "bus-timing"),
          action("bust-c2", "③b", "bust-slave", "bust-handshake", "Ready / Ack", "status", "异步传送确认就绪", "bus-timing"),
          action(
            "bust-c3",
            "③c",
            "bust-handshake",
            "bust-master",
            "完成应答",
            "feedback",
            "主设备知道可结束",
            "bus-timing",
            [
              { x: 773, y: 474 },
              { x: 773, y: 520 },
              { x: 260, y: 520 },
              { x: 260, y: 112 },
              { x: 238, y: 112 }
            ]
          )
        ], "同步方式简单但受最慢设备约束；异步方式适应速度差异但握手控制更复杂。"),
        step("bust-data", "传送数据并结束事务", "数据经过共享总线，突发事务可在一次地址阶段后连续传送多个数据单元。", [
          action("bust-d1", "④a", "bust-slave", "bust-bus", "读数据（写时反向）", "data", "数据进入共享总线", "bus-data"),
          action("bust-d2", "④b", "bust-bus", "bust-master", "一个或多个数据单元", "data", "主设备接收数据", "bus-data"),
          action("bust-d3", "④c", "bust-master", "bust-arbiter", "释放总线", "control", "其他主设备可再次仲裁", "bus-data")
        ], "分离事务会在请求和响应之间释放总线；计算时间时要分清总线周期、数据量和是否包含仲裁/地址开销。")
      ]
    },
    {
      id: "os-file-allocation-free-space",
      subject: "操作系统",
      priority: "P1 重要",
      family: "文件系统",
      kicker: "FILE ALLOCATION",
      title: "文件物理分配与空闲空间管理",
      subtitle: "把 FCB / inode、逻辑块映射、连续区或索引链、空闲结构和磁盘块分配串成一条可操作链。",
      question: "文件的逻辑块怎样映射到磁盘块，系统又怎样从位图或空闲表中取得和回收空间？",
      knowledgeCardIds: ["OS-K424", "OS-K425", "OS-K426"],
      actors: [
        actor("falloc-request", "文件读写 / 扩展", "给出逻辑块号或追加空间请求", "state", 34, 56, 210, 112),
        actor("falloc-inode", "FCB / inode", "保存分配方式、起始块或索引入口", "table", 306, 46, 218, 132),
        actor("falloc-map", "逻辑块映射", "按连续、链接或索引方式求物理块", "decoder", 590, 48, 218, 128),
        actor("falloc-block", "磁盘数据块", "保存文件正文数据", "memory", 866, 52, 202, 122),
        actor("falloc-free", "位图 / 空闲表", "记录哪些盘块可供分配", "bits", 88, 352, 224, 114),
        actor("falloc-allocator", "块分配器", "选择空闲块并更新元数据", "diamond", 400, 338, 228, 136),
        actor("falloc-index", "索引块 / FAT 链", "保存逻辑次序到后继或物理块的关系", "table", 754, 338, 250, 136)
      ],
      links: [
        link("falloc-request", "falloc-inode", "逻辑块号 / 扩展", "control"),
        link("falloc-inode", "falloc-map", "分配描述", "lookup"),
        link("falloc-map", "falloc-block", "物理块号", "address"),
        link("falloc-free", "falloc-allocator", "候选空闲块", "data"),
        link("falloc-allocator", "falloc-index", "建立索引或链接", "control"),
        link("falloc-index", "falloc-map", "块映射关系", "lookup"),
        link("falloc-allocator", "falloc-inode", "更新长度与入口", "feedback")
      ],
      steps: [
        step("falloc-locate", "根据 FCB / inode 解释逻辑块号", "系统先读取文件元数据，确定采用连续、链接、FAT 或索引分配。", [
          action("falloc-a1", "①a", "falloc-request", "falloc-inode", "逻辑块号", "control", "取得文件分配描述", "falloc-locate"),
          action("falloc-a2", "①b", "falloc-inode", "falloc-map", "起始块 / 索引入口", "lookup", "选择映射规则", "falloc-locate")
        ], "目录项或 inode 提供入口；它不一定直接保存文件每个数据块的全部地址。"),
        step("falloc-map", "把逻辑块映射到物理块", "连续分配用起始块加偏移，链接分配沿链，索引分配查询索引项。", [
          action("falloc-b1", "②a", "falloc-index", "falloc-map", "后继块 / 索引项", "lookup", "得到目标物理块", "falloc-map"),
          action("falloc-b2", "②b", "falloc-map", "falloc-block", "物理盘块号", "address", "定位文件数据", "falloc-map")
        ], "FAT 在内存只省去查 FAT 的访盘，仍需读取目录块和目标数据块。"),
        step("falloc-allocate", "文件扩展时申请空闲块", "块分配器从位图、空闲表或空闲链中选择可用块。", [
          action("falloc-c1", "③a", "falloc-free", "falloc-allocator", "空闲块候选", "data", "选出新块", "falloc-allocate"),
          action("falloc-c2", "③b", "falloc-allocator", "falloc-index", "追加索引 / 修改链", "control", "新块加入文件", "falloc-allocate"),
          action("falloc-c3", "③c", "falloc-allocator", "falloc-inode", "文件长度 / 入口更新", "feedback", "元数据与分配结果一致", "falloc-allocate")
        ], "位图中的一位表示一个管理单元；计算位图空间时还要继续换算成字节和占用盘块数。"),
        step("falloc-release", "释放文件块并恢复空闲状态", "删除或截断文件时，按其分配结构找出全部数据块并归还空闲结构。", [
          action("falloc-d1", "④a", "falloc-inode", "falloc-index", "释放范围", "control", "遍历文件占用块", "falloc-release"),
          action("falloc-d2", "④b", "falloc-index", "falloc-allocator", "待回收块号", "data", "形成回收清单", "falloc-release"),
          action("falloc-d3", "④c", "falloc-allocator", "falloc-free", "清除占用标志", "feedback", "空间重新可分配", "falloc-release")
        ], "释放不仅改文件长度，还必须同步更新索引/链接和空闲空间管理结构。")
      ]
    },
    {
      id: "os-disk-geometry-scheduling",
      subject: "操作系统",
      priority: "P1 重要",
      family: "磁盘",
      kicker: "DISK GEOMETRY & SCHEDULING",
      title: "磁盘几何与磁盘调度",
      subtitle: "把请求队列、调度算法、磁头移动、旋转等待和扇区传输叠加为可计算轨迹。",
      question: "FCFS、SSTF、SCAN、C-SCAN、LOOK 怎样改变磁头轨迹和总访问时间？",
      knowledgeCardIds: ["OS-K391", "OS-K392", "OS-K393", "OS-K394", "OS-K395", "OS-K396", "OS-K397", "OS-K399"],
      actors: [
        actor("disk-queue", "磁道请求队列", "记录到达的柱面或磁道号", "queue", 34, 56, 214, 116),
        actor("disk-scheduler", "磁盘调度器", "按所选算法决定下一个请求", "diamond", 310, 46, 214, 134),
        actor("disk-head", "磁头 / 当前磁道", "沿径向移动到目标磁道", "device", 590, 50, 204, 126),
        actor("disk-sector", "目标扇区", "等待盘片旋转到磁头下并传输", "disk", 858, 50, 210, 126),
        actor("disk-direction", "扫描方向与端点", "SCAN/C-SCAN/LOOK 的方向状态", "state", 88, 350, 230, 116),
        actor("disk-timeline", "访问时间分解", "寻道 + 旋转延迟 + 传输时间", "timeline", 402, 338, 250, 136),
        actor("disk-result", "轨迹与统计", "总移动量、平均等待与服务次序", "table", 766, 344, 254, 124)
      ],
      links: [
        link("disk-queue", "disk-scheduler", "待服务请求", "control"),
        link("disk-direction", "disk-scheduler", "方向 / 端点规则", "status"),
        link("disk-scheduler", "disk-head", "下一个磁道", "control"),
        link("disk-head", "disk-sector", "到达磁道", "state"),
        link("disk-sector", "disk-timeline", "旋转与传输", "data"),
        link("disk-head", "disk-timeline", "寻道距离", "state"),
        link("disk-timeline", "disk-result", "服务次序与耗时", "feedback")
      ],
      steps: [
        step("disk-input", "固定初始位置、方向和请求队列", "调度前先写清当前磁道、扫描方向、物理端点和请求到达顺序。", [
          action("disk-a1", "①a", "disk-queue", "disk-scheduler", "请求磁道集合", "control", "形成候选队列", "disk-input"),
          action("disk-a2", "①b", "disk-direction", "disk-scheduler", "当前方向与端点", "status", "确定扫描约束", "disk-input")
        ], "SCAN 类题若缺少物理端点，要先判断题目采用 SCAN 还是 LOOK 口径，不能盲算。"),
        step("disk-select", "算法选择下一个磁道", "FCFS 按到达顺序，SSTF 选最近请求，扫描类沿当前方向服务。", [
          action("disk-b1", "②", "disk-scheduler", "disk-head", "目标磁道号", "control", "磁头开始寻道")
        ], "SSTF 可能使远端请求长期等待；SCAN 与 LOOK 的区别在是否走到物理端点。"),
        step("disk-access", "寻道、旋转并传输扇区", "磁头到达目标磁道后，还要等待目标扇区旋转到位，最后才传输数据。", [
          action("disk-c1", "③a", "disk-head", "disk-sector", "到达目标磁道", "state", "进入旋转等待", "disk-access"),
          action("disk-c2", "③b", "disk-head", "disk-timeline", "寻道时间", "state", "累计机械移动", "disk-access"),
          action(
            "disk-c3",
            "③c",
            "disk-sector",
            "disk-timeline",
            "旋转延迟 + 传输",
            "data",
            "完成一个请求",
            "disk-access",
            [{ x: 950, y: 176 }, { x: 950, y: 300 }, { x: 600, y: 300 }, { x: 600, y: 338 }]
          )
        ], "磁盘访问时间通常由寻道、旋转延迟和传输三部分组成，调度算法主要优化寻道。"),
        step("disk-repeat", "更新位置并生成完整轨迹", "完成一个请求后更新当前磁道，再按算法选择下一个，直到队列为空。", [
          action("disk-d1", "④a", "disk-timeline", "disk-result", "本次移动量与耗时", "feedback", "记录服务轨迹", "disk-repeat"),
          action("disk-d2", "④b", "disk-result", "disk-direction", "新的当前位置 / 方向", "status", "准备下一次选择", "disk-repeat"),
          action("disk-d3", "④c", "disk-direction", "disk-scheduler", "继续扫描", "feedback", "重复调度", "disk-repeat")
        ], "C-SCAN 是到物理端点后回卷；C-LOOK 是到当前方向最远请求后跳到另一端请求。回卷是否计入距离按题设与规范口径判断。")
      ]
    },
    {
      id: "cross-segment-page-translation",
      subject: "跨科公共",
      priority: "P1 重要",
      family: "地址转换",
      kicker: "SEGMENT / PAGE TRANSLATION",
      title: "多级页表、分段与段页式地址转换",
      subtitle: "用可切换地址字段展示一级/多级分页、分段以及段页式的检查顺序与表项链。",
      question: "不同内存管理方式怎样拆分逻辑地址、检查权限与界限，并最终形成物理地址？",
      knowledgeCardIds: ["OS-K414", "CO-K146", "CO-K147", "CO-K150"],
      actors: [
        actor("seg-va", "逻辑地址字段", "页号+偏移，或段号+段内地址", "bits", 34, 244, 218, 122),
        actor("seg-st", "段表", "保存段长、页表入口、权限与状态", "table", 320, 48, 214, 138),
        actor("seg-check", "界限与权限检查", "验证段内偏移、访问类型和有效状态", "diamond", 602, 54, 232, 126),
        actor("seg-pd", "页目录 / 上级页表", "逐级定位下一级页表", "table", 320, 402, 218, 134),
        actor("seg-pt", "末级页表", "把虚页号映射为页框号", "table", 606, 404, 214, 130),
        actor("seg-frame", "页框 / 段基址", "提供物理页框号或段基址", "memory", 870, 220, 224, 132),
        actor("seg-pa", "物理地址", "页框号或段基址与偏移拼接/相加", "bits", 850, 430, 258, 120)
      ],
      links: [
        link("seg-va", "seg-st", "段号（分段/段页式）", "address"),
        link("seg-va", "seg-pd", "页目录号（多级分页）", "address"),
        link("seg-st", "seg-check", "段长 / 权限", "control"),
        link("seg-st", "seg-pd", "该段页表入口", "address"),
        link("seg-pd", "seg-pt", "下级页表地址", "lookup"),
        link("seg-pt", "seg-frame", "页框号", "address"),
        link("seg-frame", "seg-pa", "页框 / 基址 + 偏移", "address")
      ],
      steps: [
        step("seg-fields", "按管理方式拆分地址字段", "分页按页号和页内偏移拆分；分段按段号和段内偏移拆分；段页式再把段内地址拆成页号与偏移。", [
          action("seg-a1", "①a", "seg-va", "seg-st", "段号 / 段内地址", "address", "选择段表项", "seg-fields"),
          action("seg-a2", "①b", "seg-va", "seg-pd", "页目录号 / 页号高位", "address", "选择上级页表项", "seg-fields")
        ], "地址字段来自题设的位宽划分；不要把页表项地址、页框号和最终物理地址混为一物。"),
        step("seg-check", "分段先做界限与权限检查", "段表项给出段长、权限和基址或该段页表入口。段内偏移越界时直接异常。", [
          action("seg-b1", "②a", "seg-st", "seg-check", "段长 / 权限 / 有效位", "control", "检查访问是否合法", "seg-check"),
          action("seg-b2", "②b", "seg-check", "seg-frame", "纯分段的段基址", "address", "合法时准备地址相加", "seg-check")
        ], "分页强调固定大小的系统管理单位；分段反映逻辑模块并按段保护、共享。"),
        step("seg-walk", "多级页表逐级查找", "上级表项给出下级页表物理地址，直到末级页表项给出页框号。", [
          action("seg-c1", "③a", "seg-st", "seg-pd", "段页式页表入口", "address", "进入该段的页表", "seg-walk"),
          action("seg-c2", "③b", "seg-pd", "seg-pt", "下一级页表地址", "lookup", "定位末级页表", "seg-walk"),
          action("seg-c3", "③c", "seg-pt", "seg-frame", "有效页框号", "address", "得到物理页框", "seg-walk")
        ], "多级页表节省未使用地址空间对应的页表内存，但未命中快表时增加逐级访存次数。"),
        step("seg-compose", "拼接或相加形成物理地址", "分页用页框号拼接页内偏移；分段用段基址加段内偏移；段页式使用最终页框号拼接页内偏移。", [
          action("seg-d1", "④a", "seg-frame", "seg-pa", "页框号 / 段基址", "address", "提供物理高位或基址", "seg-compose"),
          action("seg-d2", "④b", "seg-va", "seg-pa", "页内 / 段内偏移", "address", "形成最终物理地址", "seg-compose")
        ], "段页式兼顾按段保护共享与分页离散装入，但要经过段表和页表两类结构。")
      ]
    },
    {
      id: "co-arithmetic-units",
      subject: "计算机组成原理",
      priority: "P1 重要",
      family: "运算器",
      kicker: "ARITHMETIC UNITS",
      title: "乘除运算器与浮点运算部件",
      subtitle: "复用寄存器、加减器和移位器，分别演示移位加法乘法、恢复余数除法和浮点加减流水。",
      question: "乘法、除法和浮点加减怎样由寄存器、加减器、移位器与规格化/舍入部件配合完成？",
      knowledgeCardIds: ["CO-K059", "CO-K060", "CO-K064", "CO-K065", "CO-K072", "CO-K073", "CO-K074", "CO-K075"],
      actors: [
        actor("arith-operands", "操作数寄存器", "保存被乘数/除数或浮点操作数", "register", 20, 54, 210, 122),
        actor("arith-add", "加减器", "完成部分积加减、余数试减和尾数运算", "alu", 330, 48, 190, 134),
        actor("arith-shift", "移位寄存器", "保存部分积、商/余数并移位", "register", 620, 48, 200, 132),
        actor("arith-result", "结果寄存器", "保存乘积、商余数或最终浮点数", "register", 920, 54, 180, 120),
        actor("arith-exp", "阶码比较 / 对阶", "求阶差并右移小阶尾数", "decoder", 40, 350, 232, 126),
        actor("arith-control", "迭代控制器", "按当前位选择加、减、空操作并计数", "state", 382, 344, 258, 124),
        actor("arith-normal", "规格化与舍入", "左规/右规、GRS 舍入和溢出检查", "card", 744, 338, 250, 140)
      ],
      links: [
        link("arith-operands", "arith-add", "操作数 / 尾数", "data"),
        link("arith-add", "arith-shift", "部分结果", "data"),
        link("arith-shift", "arith-add", "下一轮部分积 / 余数", "feedback"),
        link("arith-control", "arith-add", "加 / 减 / 空操作", "control"),
        link("arith-shift", "arith-result", "最终乘积 / 商余数", "data"),
        link("arith-operands", "arith-exp", "阶码与尾数", "data"),
        link("arith-exp", "arith-normal", "对齐尾数", "data"),
        link("arith-normal", "arith-result", "规格化舍入结果", "data")
      ],
      steps: [
        step("arith-multiply", "乘法：按乘数位选择并移位", "无符号移位加法检查当前乘数位；Booth 法依据相邻位决定加、减或空操作。", [
          action("arith-a1", "①a", "arith-shift", "arith-control", "当前位 / Booth 位对", "control", "确定本轮操作", "arith-mul"),
          action("arith-a2", "①b", "arith-control", "arith-add", "加 / 减 / 不操作", "control", "控制部分积更新", "arith-mul"),
          action("arith-a3", "①c", "arith-add", "arith-shift", "新部分积", "data", "移位进入下一轮", "arith-mul")
        ], "乘法器并非一次产生所有部分积；基本实现复用加减器并按位迭代。"),
        step("arith-divide", "除法：试减、判符号并恢复", "恢复余数除法先移位并试减除数；若余数为负则恢复，并在商中记 0。", [
          action("arith-b1", "②a", "arith-shift", "arith-add", "部分余数与除数", "feedback", "执行试减", "arith-div"),
          action("arith-b2", "②b", "arith-add", "arith-control", "余数符号", "status", "决定商位与是否恢复", "arith-div"),
          action("arith-b3", "②c", "arith-control", "arith-shift", "商位 + 移位命令", "control", "进入下一轮", "arith-div")
        ], "补码有符号除法还要单独处理商、余数符号以及最小负数除以−1的溢出。"),
        step("arith-float-align", "浮点加减：对阶并运算尾数", "比较阶码，小阶尾数带隐藏位和附加位右移，再送加减器。", [
          action("arith-c1", "③a", "arith-operands", "arith-exp", "阶码与有效数", "data", "计算阶差", "arith-float"),
          action("arith-c2", "③b", "arith-exp", "arith-add", "对齐后的尾数", "data", "小数点位置一致", "arith-float"),
          action("arith-c3", "③c", "arith-add", "arith-normal", "尾数和 / 差", "data", "进入规格化", "arith-float")
        ], "只能把小阶向大阶对齐；反向左移大阶尾数会丢失高位并带来严重误差。"),
        step("arith-finish-integer", "乘除迭代结束并提交结果", "达到规定迭代次数后，把移位寄存器中的乘积或商、余数送入结果寄存器，并报告异常。", [
          action("arith-d2", "④a", "arith-shift", "arith-result", "乘积 / 商与余数", "data", "整数结果写入目标寄存器", "arith-finish-integer"),
          action("arith-d3", "④b", "arith-control", "arith-result", "完成 / 除零 / 溢出标志", "status", "本次乘除运算结束", "arith-finish-integer")
        ], "整数乘除的提交不经过浮点规格化与 GRS 舍入，二者不能画成同一结束步骤。"),
        step("arith-finish-float", "规格化、舍入并写浮点结果", "尾数结果左规或右规，依据保护位、舍入位和粘滞位舍入，再检查阶码范围。", [
          action("arith-d1", "④", "arith-normal", "arith-result", "规格化并舍入的结果", "data", "写入目标浮点格式")
        ], "舍入可能使尾数再次进位并触发右规；下溢先进入非规格化范围，不一定立即变 0。")
      ]
    },
    {
      id: "co-microprogram-controller",
      subject: "计算机组成原理",
      priority: "P1 重要",
      family: "控制器",
      kicker: "MICROPROGRAM CONTROL",
      title: "微程序控制器取微指令过程",
      subtitle: "从机器指令映射到微程序入口，再由 μPC、控制存储器和 μIR 连续产生微命令。",
      question: "一条机器指令怎样找到微程序入口，后继微地址又怎样形成？",
      knowledgeCardIds: ["CO-K248", "CO-K249", "CO-K250", "CO-K251", "CO-K252", "CO-K253", "CO-K255", "CO-K258"],
      actors: [
        actor("micro-ir", "IR 操作码", "标识当前机器指令", "register", 34, 54, 202, 116),
        actor("micro-map", "入口映射逻辑", "把操作码映射为微程序首地址", "decoder", 296, 48, 216, 128),
        actor("micro-upc", "μPC / CMAR", "保存下一条微指令地址", "register", 574, 48, 210, 128),
        actor("micro-cm", "控制存储器", "按微地址读出微指令", "memory", 846, 48, 220, 132),
        actor("micro-datapath", "微命令译码与数据通路", "产生相容微命令并执行微操作", "alu", 170, 336, 250, 142),
        actor("micro-uir", "μIR / CMDR", "锁存当前微指令", "register", 540, 348, 218, 124),
        actor("micro-next", "后继地址形成", "顺序、转移、测试或操作码映射", "diamond", 850, 344, 250, 128)
      ],
      links: [
        link("micro-ir", "micro-map", "操作码", "control"),
        link("micro-map", "micro-upc", "微程序入口", "address"),
        link("micro-upc", "micro-cm", "微地址", "address"),
        link("micro-cm", "micro-uir", "微指令字", "data"),
        link("micro-uir", "micro-datapath", "控制字段 / 微命令", "control"),
        link("micro-uir", "micro-next", "顺序控制字段", "control"),
        link("micro-datapath", "micro-next", "条件状态", "status"),
        link("micro-next", "micro-upc", "后继微地址", "feedback")
      ],
      steps: [
        step("micro-entry", "由机器指令确定微程序入口", "取指公共微程序结束后，IR 操作码经过入口映射逻辑形成对应微程序首地址。", [
          action("micro-a1", "①a", "micro-ir", "micro-map", "机器指令操作码", "control", "选择微程序", "micro-entry"),
          action("micro-a2", "①b", "micro-map", "micro-upc", "微程序首地址", "address", "μPC 指向入口", "micro-entry")
        ], "机器指令与微程序是一对多条微指令的层次关系；不能把 IR 与 μIR 混为同一寄存器。"),
        step("micro-fetch", "从控制存储器取微指令", "μPC 给出微地址，控制存储器读出一条微指令并装入 μIR。", [
          action("micro-b1", "②a", "micro-upc", "micro-cm", "微地址", "address", "选中控制存储字", "micro-fetch"),
          action("micro-b2", "②b", "micro-cm", "micro-uir", "微指令", "data", "当前微指令稳定", "micro-fetch")
        ], "控制存储器保存微程序，通常与保存机器指令和数据的主存分离。"),
        step("micro-execute", "译码并并行发出相容微命令", "微指令控制字段直接或经译码产生多个相容微命令，驱动数据通路完成本拍微操作。", [
          action("micro-c1", "③a", "micro-uir", "micro-datapath", "控制字段", "control", "产生微命令", "micro-exec"),
          action("micro-c2", "③b", "micro-datapath", "micro-next", "条件标志 / 测试结果", "status", "提供转移条件", "micro-exec")
        ], "同一微指令中的微命令必须相容；字段编码节省位数，但会增加译码并降低并行性。"),
        step("micro-next", "形成后继微地址并继续", "顺序地址、条件转移、微指令字段或操作码映射共同决定下一条微指令地址。", [
          action("micro-d1", "④a", "micro-uir", "micro-next", "顺序控制字段", "control", "提供地址形成方式", "micro-next"),
          action("micro-d2", "④b", "micro-next", "micro-upc", "后继微地址", "feedback", "进入下一微周期", "micro-next")
        ], "微程序结束时通常转回公共取指微程序；控制存储器容量由微指令条数与字长共同决定。")
      ]
    },
    {
      id: "os-system-call-transition",
      subject: "操作系统",
      priority: "P1 重要",
      family: "系统调用",
      kicker: "SYSTEM CALL TRANSITION",
      title: "系统调用与用户态 / 内核态转换",
      subtitle: "从用户函数封装、陷入指令、系统调用表到内核服务和受控返回，拆清每一层责任。",
      question: "一次系统调用如何安全地从用户态进入内核，完成服务后又返回原程序？",
      knowledgeCardIds: ["OS-K12", "OS-K16", "OS-K44", "OS-K45", "OS-K48", "OS-K52"],
      actors: [
        actor("sys-user", "用户程序", "准备参数并调用库函数或封装接口", "state", 34, 54, 204, 116),
        actor("sys-stub", "系统调用封装", "放置调用号和参数，执行陷入指令", "card", 298, 48, 216, 128),
        actor("sys-trap", "陷入入口", "切换到内核态并保存最小现场", "diamond", 574, 48, 212, 130),
        actor("sys-table", "系统调用表", "按调用号选择内核服务例程", "table", 850, 50, 218, 126),
        actor("sys-context", "内核栈 / 现场", "保存返回所需的用户上下文", "register", 94, 340, 228, 136),
        actor("sys-return", "受控返回", "恢复现场和特权级，继续用户程序", "state", 430, 346, 258, 124),
        actor("sys-service", "内核服务例程", "校验参数、权限并执行受保护操作", "card", 780, 346, 242, 132)
      ],
      links: [
        link("sys-user", "sys-stub", "函数调用与参数", "control"),
        link("sys-stub", "sys-trap", "陷入指令 + 调用号", "status"),
        link("sys-trap", "sys-context", "返回现场", "control"),
        link("sys-trap", "sys-table", "系统调用号", "lookup"),
        link("sys-table", "sys-service", "内核入口", "control"),
        link("sys-service", "sys-return", "返回值 / 错误码", "data"),
        link("sys-context", "sys-return", "恢复上下文", "feedback"),
        link("sys-return", "sys-user", "返回下一条用户指令", "feedback")
      ],
      steps: [
        step("sys-prepare", "用户态准备参数和调用号", "应用通常先进入库函数或系统调用封装，把参数放入约定位置并设置调用号。", [
          action("sys-a1", "①", "sys-user", "sys-stub", "参数 + 调用请求", "control", "封装系统调用")
        ], "库函数不必都触发系统调用；只有需要内核服务时才执行陷入。"),
        step("sys-enter", "陷入并切换到内核态", "陷入指令触发同步异常，硬件切换特权级、转到入口并保存必要返回信息。", [
          action("sys-b1", "②a", "sys-stub", "sys-trap", "陷入指令 + 调用号", "status", "进入内核", "sys-enter"),
          action("sys-b2", "②b", "sys-trap", "sys-context", "PC / 状态字等现场", "control", "形成返回点", "sys-enter")
        ], "系统调用是主动、同步的陷入；进入内核态不等于立即发生进程调度。"),
        step("sys-dispatch", "查表并执行内核服务", "统一入口校验调用号，系统调用表给出服务例程地址，内核再检查参数与权限。", [
          action("sys-c1", "③a", "sys-trap", "sys-table", "系统调用号", "lookup", "选择服务例程", "sys-dispatch"),
          action("sys-c2", "③b", "sys-table", "sys-service", "内核函数入口", "control", "校验参数并执行受保护操作", "sys-dispatch")
        ], "用户指针不能被内核无条件信任；需校验地址、长度、权限并处理复制失败。"),
        step("sys-return", "返回值并恢复用户态", "服务完成后设置返回值，内核恢复现场并执行受控返回指令。", [
          action("sys-d1", "④a", "sys-service", "sys-return", "返回值 / 错误码", "data", "准备返回", "sys-return"),
          action("sys-d2", "④b", "sys-context", "sys-return", "用户现场", "feedback", "恢复 PC 与状态", "sys-return"),
          action("sys-d3", "④c", "sys-return", "sys-user", "回到陷入后的下一条", "feedback", "用户程序继续", "sys-return")
        ], "若服务期间阻塞或被调度，最终仍由对应进程的保存现场保证正确返回。")
      ]
    },
    {
      id: "os-buffer-device-spooling",
      subject: "操作系统",
      priority: "P1 重要",
      family: "I/O 软件",
      kicker: "BUFFER / DEVICE / SPOOL",
      title: "缓冲、设备分配与 SPOOLing",
      subtitle: "把内存缓冲、设备分配表、磁盘输入/输出井和独占设备守护进程分层展示。",
      question: "一次输出请求怎样经过缓冲、逻辑设备分配和 SPOOLing，最终交给独占设备？",
      knowledgeCardIds: ["OS-K337", "OS-K347", "OS-K364", "OS-K368", "OS-K369", "OS-K370", "OS-K357"],
      actors: [
        actor("spool-process", "用户进程", "使用逻辑设备名提交输入或输出请求", "state", 34, 54, 202, 116),
        actor("spool-buffer", "内存缓冲 / 缓冲池", "协调速度差并暂存当前数据块", "memory", 296, 48, 226, 130),
        actor("spool-alloc", "设备分配层", "由 SDT / DCT 等映射和排队请求", "table", 584, 46, 218, 134),
        actor("spool-well", "磁盘输入井 / 输出井", "把独占设备数据暂存在磁盘", "disk", 860, 48, 208, 132),
        actor("spool-device", "独占设备", "打印机等一次服务一个物理请求", "device", 86, 346, 248, 122),
        actor("spool-daemon", "预输入 / 缓输出进程", "后台选择请求并驱动数据转送", "card", 400, 338, 248, 138),
        actor("spool-queue", "SPOOLing 请求队列", "保存作业控制信息和输出文件入口", "queue", 774, 350, 230, 116)
      ],
      links: [
        link("spool-process", "spool-buffer", "应用数据", "data"),
        link("spool-buffer", "spool-alloc", "逻辑 I/O 请求", "control"),
        link("spool-alloc", "spool-well", "逻辑→物理 / 写井", "control"),
        link("spool-well", "spool-queue", "输出文件入口", "state"),
        link("spool-queue", "spool-daemon", "待服务请求", "control"),
        link("spool-daemon", "spool-device", "按序输出", "io"),
        link("spool-device", "spool-daemon", "完成状态", "status")
      ],
      steps: [
        step("spool-submit", "进程提交逻辑设备请求", "应用向逻辑设备写数据，内核先接收数据到缓冲区而不是让进程直接占用物理设备。", [
          action("spool-a1", "①", "spool-process", "spool-buffer", "输出数据块", "data", "请求进入内核缓冲")
        ], "缓冲位于内存，解决短期交接；SPOOLing 的输入井、输出井位于磁盘，承担更大规模的排队。"),
        step("spool-map", "分配层完成逻辑—物理映射", "设备独立性软件根据逻辑设备名、权限、忙闲状态和分配策略处理请求。", [
          action("spool-b1", "②a", "spool-buffer", "spool-alloc", "逻辑设备请求", "control", "查询设备表", "spool-map"),
          action("spool-b2", "②b", "spool-alloc", "spool-well", "写入输出井", "control", "独占设备请求被虚拟化", "spool-map")
        ], "DCT、COCT、CHCT 和 SDT 描述设备分配层次；它们不是缓冲区本身。"),
        step("spool-enqueue", "输出文件进入 SPOOLing 队列", "输出井保存数据文件，请求队列保存控制信息和入口，进程可较早继续运行。", [
          action("spool-c1", "③a", "spool-well", "spool-queue", "输出文件入口", "state", "请求进入后台队列", "spool-enqueue"),
          action("spool-c2", "③b", "spool-process", "spool-queue", "作业标识 / 优先级", "control", "控制信息与数据关联", "spool-enqueue")
        ], "SPOOLing 把独占设备改造成多个进程看起来可同时使用的虚拟设备，但物理设备仍逐个服务。"),
        step("spool-drain", "后台进程驱动独占设备", "守护进程从队列选出请求，从输出井分块读取并送往物理设备，完成后释放相关空间。", [
          action("spool-d1", "④a", "spool-queue", "spool-daemon", "下一个输出请求", "control", "后台选择作业", "spool-drain"),
          action("spool-d2", "④b", "spool-daemon", "spool-device", "分块输出数据", "io", "物理设备执行", "spool-drain"),
          action("spool-d3", "④c", "spool-device", "spool-daemon", "完成 / 错误状态", "status", "收尾并服务下一请求", "spool-drain")
        ], "设备安全分配强调进程获得设备后立即等待本次 I/O；SPOOLing 则通过后台排队减少用户进程直接占有独占设备。")
      ]
    },
    {
      id: "co-procedure-call-stack",
      subject: "计算机组成原理",
      priority: "P1 重要",
      family: "机器级程序",
      kicker: "PROCEDURE CALL STACK",
      title: "过程调用与栈帧",
      subtitle: "从参数准备、保存返回地址、建立栈帧、保存寄存器到恢复现场，展示调用约定的完整生命周期。",
      question: "调用者和被调用者分别保存什么，栈指针、帧指针和返回地址怎样变化？",
      knowledgeCardIds: ["CO-K186", "CO-K190", "CO-K191", "CO-K192"],
      actors: [
        actor("call-caller", "调用者", "准备参数并执行 call / jal", "state", 34, 230, 200, 116),
        actor("call-args", "参数与返回值区", "寄存器传参，溢出参数进入栈", "register", 320, 48, 218, 128),
        actor("call-callee", "被调用过程", "执行函数体并遵循调用约定", "card", 650, 50, 220, 126),
        actor("call-retaddr", "返回地址", "由指令或链接寄存器保存返回点", "register", 320, 408, 208, 128),
        actor("call-frame", "当前栈帧 / 保存区", "局部变量、保存寄存器和溢出参数", "stack", 650, 396, 242, 136),
        actor("call-return", "恢复与返回", "回收栈帧、恢复寄存器和 PC", "state", 900, 226, 200, 124)
      ],
      links: [
        link("call-caller", "call-args", "实参与参数寄存器", "data"),
        link("call-caller", "call-retaddr", "返回点", "control"),
        link("call-args", "call-callee", "参数", "data"),
        link("call-retaddr", "call-callee", "控制转移", "control"),
        link("call-callee", "call-frame", "建立栈帧并保存现场", "control"),
        link("call-frame", "call-return", "恢复寄存器", "feedback"),
        link("call-return", "call-caller", "返回值与控制权", "feedback")
      ],
      steps: [
        step("call-prepare", "调用者准备参数与易失现场", "调用者按约定把参数放入寄存器或栈，并在需要时保存调用者保存寄存器。", [
          action("call-a1", "①", "call-caller", "call-args", "参数", "data", "参数就位")
        ], "哪些寄存器由调用者或被调用者保存取决于调用约定，不能一概而论。"),
        step("call-transfer", "保存返回地址并转入被调用过程", "调用指令保存下一条指令地址，再把 PC 改为被调用过程入口。", [
          action("call-b1", "②a", "call-caller", "call-retaddr", "返回地址", "control", "返回点被记录", "call-transfer"),
          action("call-b2", "②b", "call-retaddr", "call-callee", "过程入口与返回约束", "control", "控制权转移", "call-transfer"),
          action("call-b3", "②c", "call-args", "call-callee", "形参值", "data", "函数获得参数", "call-transfer")
        ], "返回地址通常是调用指令后的下一条地址，但具体保存位置可能是链接寄存器或栈。"),
        step("call-frame", "建立栈帧并执行函数体", "被调用过程调整栈指针，为局部变量、保存寄存器和溢出参数分配空间。", [
          action("call-c1", "③a", "call-callee", "call-frame", "调整 SP / 建立 FP", "control", "栈帧形成", "call-frame"),
          action("call-c2", "③b", "call-callee", "call-frame", "保存非易失寄存器", "state", "长期寄存器值被保护", "call-frame")
        ], "栈通常向低地址增长，但题目必须按给定体系结构判断；栈帧的具体字段和顺序也由 ABI 决定。"),
        step("call-return", "写回返回值、拆除栈帧并返回", "被调用过程把返回值放到约定位置，恢复寄存器和栈指针，再把返回地址装回 PC。", [
          action("call-d1", "④a", "call-callee", "call-args", "返回值", "data", "结果进入约定位置", "call-return"),
          action("call-d2", "④b", "call-frame", "call-return", "恢复寄存器并回收栈帧", "feedback", "调用前现场重建", "call-return"),
          action("call-d3", "④c", "call-retaddr", "call-return", "装入返回地址", "control", "PC 恢复", "call-return"),
          action("call-d4", "④d", "call-return", "call-caller", "返回值与控制权", "feedback", "调用者继续执行", "call-return")
        ], "过程调用本身不是操作系统进程切换；它通常发生在同一线程地址空间和同一用户/内核态内。")
      ]
    }
  ];

  SCENES.push(
    {
      id: "os-boot-chain",
      subject: "操作系统",
      priority: "P2 后置",
      family: "系统启动",
      kicker: "BOOT CHAIN",
      title: "从上电到用户环境的操作系统引导链",
      subtitle: "分清固件、启动记录、启动管理器、内核映像和初始化进程各自接力的阶段。",
      question: "计算机上电后，控制权和装入对象怎样逐层转交，最终建立可用的用户环境？",
      knowledgeCardIds: ["OS-K59", "OS-K190", "OS-K191", "OS-K389"],
      actors: [
        actor("boot-firmware", "固件 / BIOS", "上电自检并选择启动设备", "card", 28, 64, 188, 110),
        actor("boot-mbr", "MBR / 启动记录", "包含早期启动代码与分区信息", "table", 260, 58, 198, 122),
        actor("boot-manager", "启动管理器", "选择系统并定位内核映像", "card", 510, 58, 196, 120),
        actor("boot-kernel", "内核映像", "被装入主存并取得控制权", "memory", 766, 58, 194, 126),
        actor("boot-hardware", "硬件与主存", "提供CPU、内存和设备运行环境", "device", 764, 360, 220, 122),
        actor("boot-init", "初始化进程", "建立用户空间基础服务", "state", 498, 364, 200, 114),
        actor("boot-user", "用户环境", "登录、服务与应用可开始运行", "state", 232, 364, 196, 112)
      ],
      links: [
        link("boot-firmware", "boot-mbr", "读取首阶段启动代码", "io"),
        link("boot-mbr", "boot-manager", "转交启动控制", "control"),
        link("boot-manager", "boot-kernel", "装入选定内核", "data"),
        link("boot-kernel", "boot-hardware", "初始化内存与设备", "control"),
        link("boot-hardware", "boot-init", "提供已初始化资源", "status"),
        link("boot-init", "boot-user", "启动服务与登录环境", "control")
      ],
      steps: [
        step("boot-power", "固件完成上电检查并选择启动设备", "CPU从固件入口开始执行，固件检查基本硬件并按启动顺序选择可启动设备。", [
          action("p2-boot-a1", "①", "boot-firmware", "boot-hardware", "自检与设备枚举", "control", "基本硬件状态可用"),
          action("p2-boot-a2", "②", "boot-hardware", "boot-firmware", "设备状态", "status", "启动设备被选定")
        ], "固件不是操作系统内核；它只建立最初执行环境并找到下一阶段。"),
        step("boot-record", "读取启动记录并进入启动管理器", "传统BIOS路径从启动设备读取MBR或相应启动记录，再由其中代码定位更完整的启动管理器。", [
          action("p2-boot-b1", "③", "boot-firmware", "boot-mbr", "读取启动记录", "io", "早期启动代码进入内存"),
          action("p2-boot-b2", "④", "boot-mbr", "boot-manager", "转交控制权", "control", "启动管理器开始运行")
        ], "MBR、PBR和启动管理器属于不同层次，具体链条依分区方式与固件体系而异。"),
        step("boot-load", "选择并装入操作系统内核", "启动管理器读取配置，定位内核及必要启动参数，把内核映像装入主存并跳转到入口。", [
          action("p2-boot-c1", "⑤", "boot-manager", "boot-kernel", "内核映像与参数", "data", "内核已装入主存"),
          action("p2-boot-c2", "⑥", "boot-manager", "boot-kernel", "跳转内核入口", "control", "内核取得CPU控制权")
        ], "把文件读入主存和把控制权跳转给内核是两个连续动作。"),
        step("boot-init", "内核初始化并建立用户环境", "内核建立内存管理、调度、中断和设备子系统，再创建首个用户态初始化进程。", [
          action("p2-boot-d1", "⑦", "boot-kernel", "boot-hardware", "初始化资源管理", "control", "硬件纳入内核管理"),
          action("p2-boot-d2", "⑧", "boot-hardware", "boot-init", "可用系统资源", "status", "初始化进程具备运行条件"),
          action("p2-boot-d3", "⑨", "boot-init", "boot-user", "启动系统服务", "control", "用户环境建立")
        ], "逻辑格式化只建立文件系统结构，并不等于操作系统已经安装或完成引导。")
      ]
    },
    {
      id: "os-kernel-architecture",
      subject: "操作系统",
      priority: "P2 后置",
      family: "内核结构",
      kicker: "KERNEL ARCHITECTURE",
      title: "宏内核、微内核与外核的服务边界",
      subtitle: "用同一请求路径比较服务放在哪里、怎样通信，以及隔离与开销从何而来。",
      question: "同一个文件或设备请求，在宏内核、微内核和外核结构中分别经过哪些边界？",
      knowledgeCardIds: ["OS-K57", "OS-K58", "OS-K188", "OS-K189"],
      actors: [
        actor("kern-app", "用户进程", "通过系统调用请求操作系统服务", "state", 36, 226, 176, 106),
        actor("kern-gate", "系统调用入口", "完成受控陷入与参数检查", "card", 280, 54, 198, 118),
        actor("kern-macro", "宏内核服务", "文件、内存、网络与驱动同处内核", "memory", 540, 46, 220, 134),
        actor("kern-micro", "微内核", "保留IPC、调度和基本地址空间机制", "card", 286, 374, 208, 126),
        actor("kern-server", "用户态服务进程", "文件或驱动服务通过消息协作", "state", 590, 384, 220, 116),
        actor("kern-exo", "外核 / 库操作系统", "安全复用硬件并由库提供抽象", "card", 840, 194, 230, 136),
        actor("kern-hw", "硬件资源", "CPU、内存与设备", "device", 820, 414, 210, 116, true)
      ],
      links: [
        link("kern-app", "kern-gate", "系统调用", "control"),
        link("kern-gate", "kern-macro", "内核内函数调用", "control"),
        link("kern-gate", "kern-micro", "最小机制请求", "control"),
        link("kern-micro", "kern-server", "IPC消息", "io"),
        link("kern-app", "kern-exo", "库操作系统接口", "control"),
        link("kern-macro", "kern-hw", "直接管理资源", "control"),
        link("kern-server", "kern-hw", "经微内核授权访问", "io"),
        link("kern-exo", "kern-hw", "安全绑定 / 复用", "control")
      ],
      steps: [
        step("kern-entry", "用户请求经过受控入口", "三种结构都不能让普通应用无条件直接操作真实硬件，请求先经过各自的保护与授权边界。", [
          action("p2-kern-a1", "①", "kern-app", "kern-gate", "系统调用请求", "control", "进入受控服务入口")
        ], "结构差异主要在服务的放置和通信方式，不在于是否需要保护。"),
        step("kern-macro", "宏内核在内核地址空间内完成服务", "系统调用入口通过内核内函数调用访问文件系统、内存管理或驱动，路径短但故障隔离较弱。", [
          action("p2-kern-b1", "②", "kern-gate", "kern-macro", "内核内调用", "control", "服务逻辑直接执行"),
          action("p2-kern-b2", "③", "kern-macro", "kern-hw", "设备或内存操作", "io", "硬件完成请求")
        ], "宏内核不等于完全没有模块化；它描述主要服务共享内核地址空间。"),
        step("kern-micro", "微内核通过IPC调用用户态服务器", "微内核只保留最小机制，文件系统或驱动等服务以用户态服务器运行，请求要经历消息传递。", [
          action("p2-kern-c1", "④", "kern-gate", "kern-micro", "最小机制请求", "control", "微内核检查并路由"),
          action("p2-kern-c2", "⑤", "kern-micro", "kern-server", "IPC消息", "io", "服务进程接收请求"),
          action("p2-kern-c3", "⑥", "kern-server", "kern-hw", "经授权的设备操作", "io", "服务完成")
        ], "用户态服务易隔离和重启，但IPC、切换和复制可能增加开销。"),
        step("kern-exo", "外核把低级资源复用交给内核", "外核保护和复用硬件资源，应用侧库操作系统自行构建较高层抽象。", [
          action("p2-kern-d1", "⑦", "kern-app", "kern-exo", "库操作系统请求", "control", "应用选择所需抽象"),
          action("p2-kern-d2", "⑧", "kern-exo", "kern-hw", "安全绑定资源", "control", "硬件资源被隔离复用")
        ], "外核不是取消保护，而是减少强加给应用的高层抽象。")
      ]
    },
    {
      id: "os-virtual-machine-layers",
      subject: "操作系统",
      priority: "P2 后置",
      family: "虚拟化",
      kicker: "VIRTUAL MACHINE LAYERS",
      title: "第一类与第二类虚拟机管理程序",
      subtitle: "把真实硬件权限、宿主操作系统、客户操作系统和虚拟设备放到正确层次。",
      question: "两类VMM分别位于哪里，客户系统的敏感操作怎样被截获和安全执行？",
      knowledgeCardIds: ["OS-K60", "OS-K192", "OS-K193", "CO-K013"],
      actors: [
        actor("vm-app", "客户应用", "在客户系统中运行", "state", 36, 59, 184, 108),
        actor("vm-guest", "客户操作系统", "管理虚拟 CPU、内存和设备", "memory", 274, 48, 210, 130),
        actor("vm-trap", "敏感操作处理", "陷入·模拟·硬件辅助", "diamond", 513, 43, 232, 140),
        actor("vm-vmm1", "第一类 VMM", "直接位于硬件之上分配资源", "card", 822, 20, 202, 128),
        actor("vm-hw", "真实硬件", "物理 CPU、主存和 I/O 设备", "device", 812, 210, 222, 126),
        actor("vm-vmm2", "第二类 VMM", "作为宿主系统上的应用运行", "card", 525, 381, 208, 126),
        actor("vm-host", "宿主操作系统", "提供进程与驱动服务", "memory", 815, 380, 216, 128)
      ],
      links: [
        link("vm-app", "vm-guest", "系统调用与虚拟设备访问", "control"),
        link("vm-guest", "vm-trap", "敏感指令", "control"),
        link("vm-trap", "vm-vmm1", "第一类处理路径", "control"),
        link("vm-vmm1", "vm-hw", "直接调度物理资源", "control"),
        link("vm-trap", "vm-vmm2", "第二类处理路径", "control"),
        link("vm-vmm2", "vm-host", "请求宿主服务", "io"),
        link("vm-host", "vm-hw", "宿主驱动访问", "io")
      ],
      steps: [
        step("vm-guest", "客户系统看到一套虚拟硬件", "客户应用把客户操作系统当作真实内核，客户系统管理的是VMM提供的虚拟CPU、内存和设备。", [
          action("p2-vm-a1", "①", "vm-app", "vm-guest", "客户系统调用", "control", "客户内核开始处理")
        ], "客户内核态是虚拟机内部的特权视图，不必等于物理机器最高特权级。"),
        step("vm-sensitive", "敏感操作被VMM截获", "客户系统执行敏感指令或访问虚拟设备时，VMM通过陷入、模拟或硬件虚拟化扩展获得控制。", [
          action("p2-vm-b1", "②", "vm-guest", "vm-trap", "敏感操作", "control", "真实硬件访问被截获")
        ], "虚拟化既可由软件解释，也可由CPU和I/O虚拟化硬件辅助。"),
        step("vm-type1", "第一类VMM直接管理硬件", "第一类VMM位于真实硬件之上，为不同虚拟机调度物理CPU、页框与设备。", [
          action("p2-vm-c1", "③", "vm-trap", "vm-vmm1", "虚拟化请求", "control", "VMM选择物理资源"),
          action("p2-vm-c2", "④", "vm-vmm1", "vm-hw", "调度与映射", "control", "操作在真实硬件执行")
        ], "第一类VMM掌握物理最高管理层，客户操作系统仍受到隔离。"),
        step("vm-type2", "第二类VMM依赖宿主操作系统", "第二类VMM作为宿主系统进程运行，设备和文件访问通常继续请求宿主内核服务。", [
          action("p2-vm-d1", "⑤", "vm-trap", "vm-vmm2", "虚拟化请求", "control", "第二类VMM处理"),
          action("p2-vm-d2", "⑥", "vm-vmm2", "vm-host", "宿主系统调用", "io", "宿主内核提供服务"),
          action("p2-vm-d3", "⑦", "vm-host", "vm-hw", "宿主驱动请求", "io", "真实硬件完成操作")
        ], "第二类VMM并非整体都运行在物理最高特权级。")
      ]
    },
    {
      id: "os-vfs-mount",
      subject: "操作系统",
      priority: "P2 后置",
      family: "文件系统",
      kicker: "VFS AND MOUNT",
      title: "VFS对象与文件系统挂载",
      subtitle: "把统一文件接口、目录项查找、挂载点跨越和具体文件系统实现连成一条路径。",
      question: "路径查找经过挂载点时，VFS怎样从统一目录树切换到另一个具体文件系统？",
      knowledgeCardIds: ["OS-K329", "OS-K330", "OS-K333", "OS-K321"],
      actors: [
        actor("vfs-app", "应用 / 系统调用", "使用统一的open、read和write接口", "state", 28, 228, 190, 110),
        actor("vfs-core", "VFS", "维护统一对象模型并分派操作", "card", 280, 54, 200, 124),
        actor("vfs-dentry", "目录项与路径缓存", "把路径分量解析为V节点", "table", 548, 46, 216, 136),
        actor("vfs-mount", "挂载表 / 挂载点", "把目录树入口连接到目标文件系统", "table", 834, 48, 224, 134),
        actor("vfs-local", "本地文件系统", "解释本地inode和磁盘块布局", "memory", 292, 390, 220, 132),
        actor("vfs-network", "网络文件系统", "把统一操作转成远程协议请求", "device", 588, 396, 220, 122),
        actor("vfs-object", "文件对象 / V节点", "保存打开状态并指向具体实现", "file", 860, 390, 210, 126)
      ],
      links: [
        link("vfs-app", "vfs-core", "统一文件操作", "control"),
        link("vfs-core", "vfs-dentry", "逐分量查找路径", "lookup"),
        link("vfs-dentry", "vfs-mount", "检查是否跨越挂载点", "lookup"),
        link("vfs-mount", "vfs-local", "分派本地实现", "control"),
        link("vfs-mount", "vfs-network", "分派远程实现", "control"),
        link("vfs-local", "vfs-object", "建立V节点与文件对象", "data"),
        link("vfs-network", "vfs-object", "建立远程文件对象", "data"),
        link("vfs-object", "vfs-app", "返回文件描述与数据", "feedback")
      ],
      steps: [
        step("vfs-call", "应用进入VFS统一接口", "应用使用相同系统调用，不需要先识别目标位于哪一种本地或网络文件系统。", [
          action("p2-vfs-a1", "①", "vfs-app", "vfs-core", "open / read / write", "control", "VFS接收请求")
        ], "VFS统一的是接口和对象抽象，不保证底层访问速度相同。"),
        step("vfs-path", "VFS逐分量解析路径", "VFS使用目录项与缓存查找路径分量，并在每个目录层检查是否遇到挂载点。", [
          action("p2-vfs-b1", "②", "vfs-core", "vfs-dentry", "路径分量", "lookup", "目标目录项被定位"),
          action("p2-vfs-b2", "③", "vfs-dentry", "vfs-mount", "挂载点检查", "lookup", "确定目标文件系统")
        ], "挂载把另一个文件系统接入统一目录树，不会复制其全部文件。"),
        step("vfs-dispatch-local", "本地路径：调用本地文件系统实现", "挂载表把当前路径入口切换到本地文件系统超级块，VFS调用该文件系统的操作表。", [
          action("p2-vfs-c1", "④", "vfs-mount", "vfs-local", "本地文件系统操作表", "control", "进入本地实现")
        ], "同一挂载点同一时刻通常只接一个目标；本地与网络路径是互斥示例，不会同时发生。"),
        step("vfs-object-local", "本地实现建立对象并返回应用", "本地文件系统解析inode，VFS建立V节点和文件对象，再把文件描述与数据返回应用。", [
          action("p2-vfs-d1", "⑤", "vfs-local", "vfs-object", "inode与操作表", "data", "本地文件对象形成"),
          action("p2-vfs-d3l", "⑥", "vfs-object", "vfs-app", "文件描述与数据", "feedback", "应用获得统一结果")
        ], "VFS对象位于运行时内存，磁盘上的inode和目录项仍由具体文件系统定义。"),
        step("vfs-dispatch-network", "网络路径：调用网络文件系统实现", "挂载表把当前路径入口切换到网络文件系统，VFS调用远程文件系统的操作表。", [
          action("p2-vfs-c2", "④", "vfs-mount", "vfs-network", "网络文件系统操作表", "control", "进入远程实现")
        ], "网络文件系统仍使用统一VFS接口，但实际数据传输依赖网络协议。"),
        step("vfs-object-network", "远程实现建立对象并返回应用", "网络文件系统用远程文件句柄建立VFS对象，后续请求通过该对象访问远端数据。", [
          action("p2-vfs-d2", "⑤", "vfs-network", "vfs-object", "远程文件句柄", "data", "远程文件对象形成"),
          action("p2-vfs-d3n", "⑥", "vfs-object", "vfs-app", "文件描述与数据", "feedback", "应用获得统一结果")
        ], "远程文件对象隐藏传输细节，但不会消除网络延迟与一致性问题。")
      ]
    }
  );

  SCENES.push(
    {
      id: "os-memory-mapped-file",
      subject: "操作系统",
      priority: "P2 后置",
      family: "虚拟存储",
      kicker: "MEMORY MAPPED FILE",
      title: "内存映射文件的按需调入、共享与写回",
      subtitle: "区分文件区间到虚拟地址、虚页到页框、文件逻辑块到磁盘块三层映射。",
      question: "mmap建立后，首次访问为什么会缺页，多个进程又怎样共享同一文件页？",
      knowledgeCardIds: ["OS-K143", "OS-K294"],
      actors: [
        actor("mmap-p1", "进程 A 虚拟区", "把文件区间映射到一段虚拟地址", "table", 28, 64, 206, 122),
        actor("mmap-p2", "进程 B 虚拟区", "可映射同一文件区间", "table", 28, 388, 206, 122),
        actor("mmap-pt", "页表", "记录虚页到物理页框的映射", "table", 300, 54, 196, 132),
        actor("mmap-fault", "缺页处理", "首次访问时定位并调入文件页", "diamond", 554, 62, 188, 118),
        actor("mmap-cache", "页缓存 / 物理页", "保存驻留文件页并供进程共享", "memory", 820, 52, 232, 140),
        actor("mmap-fs", "文件系统块映射", "把文件偏移定位到磁盘块", "card", 566, 390, 220, 126),
        actor("mmap-disk", "文件与磁盘块", "保存持久化文件内容", "file", 850, 394, 202, 124)
      ],
      links: [
        link("mmap-p1", "mmap-pt", "虚拟区与页表项", "lookup"),
        link("mmap-p2", "mmap-pt", "共享映射页表项", "lookup"),
        link("mmap-pt", "mmap-fault", "页不在内存", "status"),
        link("mmap-fault", "mmap-fs", "文件偏移", "lookup"),
        link("mmap-fs", "mmap-disk", "定位磁盘块", "io"),
        link("mmap-disk", "mmap-cache", "调入文件页", "data"),
        link("mmap-cache", "mmap-pt", "建立页框映射", "feedback"),
        link("mmap-cache", "mmap-disk", "脏页写回", "feedback")
      ],
      steps: [
        step("mmap-establish", "建立文件区间到虚拟地址的映射", "mmap记录文件、偏移、长度和保护属性，为进程保留虚拟区，但不必立即读入全部文件数据。", [
          action("p2-mmap-a1", "①", "mmap-p1", "mmap-pt", "建立虚拟区描述", "lookup", "文件区间具有虚拟地址入口")
        ], "映射目标是进程虚拟地址空间，不是把文件固定到一段物理地址。"),
        step("mmap-fault", "首次访问触发文件页缺页", "页表发现目标文件页尚未驻留，缺页处理根据映射记录计算文件偏移。", [
          action("p2-mmap-b1", "②", "mmap-pt", "mmap-fault", "文件页不在内存", "status", "进入缺页处理"),
          action("p2-mmap-b2", "③", "mmap-fault", "mmap-fs", "文件偏移", "lookup", "请求文件系统定位数据")
        ], "页表负责虚页到页框，文件系统负责文件逻辑位置到磁盘块，不能合并为一层。"),
        step("mmap-load", "文件页进入页缓存并更新页表", "文件系统定位磁盘块，I/O把文件页调入页缓存或物理页，再让页表指向该页框。", [
          action("p2-mmap-c1", "④", "mmap-fs", "mmap-disk", "磁盘块位置", "io", "开始文件I/O"),
          action("p2-mmap-c2", "⑤", "mmap-disk", "mmap-cache", "文件页", "data", "页面驻留内存"),
          action("p2-mmap-c3", "⑥", "mmap-cache", "mmap-pt", "页框号与权限", "feedback", "原访问可重新执行")
        ], "mmap不会绕过文件系统；它改变的是应用访问接口和按需调页路径。"),
        step("mmap-share", "多个进程共享同一驻留文件页", "另一个进程映射同一文件页时，可让各自页表项指向同一页缓存页框。", [
          action("p2-mmap-d1", "⑦", "mmap-p2", "mmap-pt", "同一文件页映射", "lookup", "进程B建立映射"),
          action("p2-mmap-d2", "⑧", "mmap-cache", "mmap-pt", "共享页框", "feedback", "两个虚拟区可见同一页")
        ], "共享映射建立并不等于页面立刻变脏或立刻写盘；是否修改取决于后续访问。"),
        step("mmap-writeback", "共享写形成脏页后择机写回", "进程修改共享映射页后，页缓存页变脏；系统按同步调用、回写策略或回收需要写回文件。", [
          action("p2-mmap-e1", "⑨", "mmap-cache", "mmap-disk", "脏文件页写回", "feedback", "持久化文件内容更新")
        ], "共享映射可用于进程通信；私有映射写入通常采用写时复制，不直接修改共享文件页。")
      ]
    },
    {
      id: "co-ssd-ftl-gc",
      subject: "跨科公共",
      priority: "P2 后置",
      family: "固态存储",
      kicker: "SSD FTL AND GC",
      title: "FTL映射、垃圾回收与磨损均衡",
      subtitle: "用页写、块擦除的真实约束解释重映射、有效页迁移、写放大和寿命管理。",
      question: "主机修改一个逻辑页时，SSD为何不能原地覆盖，后台又怎样重新获得空闲块？",
      knowledgeCardIds: ["CO-K122", "CO-K123", "OS-K403", "OS-K405"],
      actors: [
        actor("ssd-host", "主机逻辑块请求", "按LBA读写，不感知物理闪存位置", "state", 24, 226, 202, 112),
        actor("ssd-ftl", "FTL映射表", "维护逻辑页到物理页的映射", "table", 310, 220, 202, 130),
        actor("ssd-free", "空闲页池", "提供尚未写入的物理页", "queue", 318, 44, 202, 132),
        actor("ssd-new", "新写入块", "接收主机新写入和迁移的有效页", "memory", 748, 44, 224, 142),
        actor("ssd-old", "候选旧块", "混合保存有效页与无效页", "memory", 824, 386, 216, 142),
        actor("ssd-gc", "垃圾回收控制", "选择旧块、迁移有效页并触发擦除", "diamond", 548, 398, 218, 126),
        actor("ssd-wear", "磨损均衡", "依据擦写次数选择或迁移块", "card", 254, 414, 218, 128)
      ],
      links: [
        link("ssd-host", "ssd-ftl", "LBA读写请求", "address"),
        link("ssd-ftl", "ssd-free", "申请空闲物理页", "lookup"),
        link("ssd-free", "ssd-new", "写入新页", "data"),
        link("ssd-ftl", "ssd-old", "旧页失效", "status"),
        link("ssd-gc", "ssd-old", "选择并擦除候选块", "control"),
        link("ssd-old", "ssd-new", "迁移仍有效的页", "data"),
        link("ssd-old", "ssd-free", "擦除后返回空闲池", "feedback"),
        link("ssd-wear", "ssd-free", "选择低磨损块", "control"),
        link("ssd-new", "ssd-ftl", "更新映射", "feedback")
      ],
      steps: [
        step("ssd-map", "FTL把逻辑请求翻译为物理位置", "主机只提供LBA；FTL查映射表，读取可直接定位旧物理页，写入则准备新位置。", [
          action("p2-ssd-a1", "①", "ssd-host", "ssd-ftl", "LBA与读写命令", "address", "逻辑页被识别")
        ], "FTL是SSD控制层而非文件系统；文件系统仍工作在逻辑块之上。"),
        step("ssd-outplace", "修改采用异地写并使旧页失效", "已写闪存页不能原地覆盖，FTL从空闲页池选择新物理页，写入新数据并使旧映射失效。", [
          action("p2-ssd-b1", "②", "ssd-ftl", "ssd-free", "申请空闲页", "lookup", "新写位置确定"),
          action("p2-ssd-b2", "③", "ssd-free", "ssd-new", "写入新数据页", "data", "新物理页有效"),
          action("p2-ssd-b3", "④", "ssd-ftl", "ssd-old", "旧页标记无效", "status", "旧数据等待回收"),
          action("p2-ssd-b4", "⑤", "ssd-new", "ssd-ftl", "新物理页号", "feedback", "逻辑映射更新")
        ], "读写通常按页，擦除必须按块；这正是异地更新的原因。"),
        step("ssd-gc-migrate", "垃圾回收先选择旧块并迁移有效页", "空闲页不足时，GC选择无效页比例较高的候选块，把其中仍有效的页复制到新位置，并同步修正映射。", [
          action("p2-ssd-c1", "⑥", "ssd-gc", "ssd-old", "选择候选回收块", "control", "回收对象确定"),
          action("p2-ssd-c2", "⑦", "ssd-old", "ssd-new", "复制仍有效的页", "data", "有效数据得到保留"),
          action("p2-ssd-c3", "⑧", "ssd-new", "ssd-ftl", "更新迁移页映射", "feedback", "逻辑页改指向新位置")
        ], "有效页必须在擦除前迁移并完成映射更新；这些额外写入会造成写放大。"),
        step("ssd-gc-erase", "映射更新后擦除整块并回收到空闲池", "旧块中的有效页全部得到保护后，控制器才按块擦除，并把擦除后的块重新加入空闲池。", [
          action("p2-ssd-c4", "⑨", "ssd-gc", "ssd-old", "发出整块擦除命令", "control", "候选块恢复为可写状态"),
          action("p2-ssd-c5", "⑩", "ssd-old", "ssd-free", "擦除块返回空闲池", "feedback", "可用空间增加")
        ], "闪存按页读写、按块擦除；“迁移—更新映射—擦除—回收”的次序不能颠倒。"),
        step("ssd-wear", "磨损均衡分散擦写次数", "动态策略写入时优先选择低磨损块；静态策略还会迁移冷数据，释放低磨损块承担新写。", [
          action("p2-ssd-d1", "⑪", "ssd-wear", "ssd-free", "按擦写计数选块", "control", "新写负载被分散"),
          action("p2-ssd-d2", "⑫", "ssd-old", "ssd-wear", "冷数据与磨损计数", "status", "静态迁移候选形成"),
          action("p2-ssd-d3", "⑬", "ssd-wear", "ssd-new", "迁移冷数据", "data", "整盘磨损趋于均衡"),
          action("p2-ssd-d4", "⑭", "ssd-new", "ssd-ftl", "更新迁移后的映射", "feedback", "逻辑地址仍指向正确数据")
        ], "磨损均衡的首要目标是延长寿命，不应当被当作单纯的读写加速算法。")
      ]
    },
    {
      id: "co-sram-cell-read-write",
      subject: "计算机组成原理",
      priority: "P2 后置",
      family: "半导体存储器",
      kicker: "SRAM CELL",
      title: "SRAM存储单元的保持、读出与写入",
      subtitle: "从双稳态节点、字线和互补位线观察非破坏性读出以及写入翻转。",
      question: "一个SRAM位怎样保持状态，读操作为何不需要再生，写操作又怎样改变稳定状态？",
      knowledgeCardIds: ["CO-K091", "CO-K093", "CO-K094"],
      actors: [
        actor("sram-decoder", "行地址译码器", "选择目标字线", "card", 28, 228, 194, 112),
        actor("sram-word", "字线 WL", "控制访问晶体管是否导通", "state", 286, 56, 186, 106),
        actor("sram-cell", "双稳态存储单元", "两个互补内部节点保存1bit", "memory", 536, 46, 224, 134),
        actor("sram-bit", "互补位线 BL / BL̅", "传送互补读写电平", "table", 822, 48, 224, 132),
        actor("sram-sense", "读出放大器", "检测位线的微小差异", "card", 832, 388, 210, 122),
        actor("sram-driver", "写驱动器", "把目标值强制到互补位线", "card", 536, 398, 216, 122),
        actor("sram-data", "外部数据端", "接收读出值或提供写入值", "state", 258, 402, 210, 112)
      ],
      links: [
        link("sram-decoder", "sram-word", "选中字线", "address"),
        link("sram-word", "sram-cell", "打开访问管", "control"),
        link("sram-cell", "sram-bit", "内部状态影响位线", "data"),
        link("sram-bit", "sram-sense", "位线差分", "data"),
        link("sram-sense", "sram-data", "读出数据", "data"),
        link("sram-data", "sram-driver", "待写数据", "data"),
        link("sram-driver", "sram-bit", "互补写电平", "control"),
        link("sram-bit", "sram-cell", "强制翻转状态", "feedback")
      ],
      steps: [
        step("sram-hold", "未选中时由双稳态结构保持信息", "字线无效时访问晶体管关闭，交叉耦合反相器继续维持互补内部状态。", [
          action("p2-sram-a1", "①", "sram-word", "sram-cell", "字线无效，访问管关闭", "control", "双稳态状态与位线隔离")
        ], "SRAM无需周期刷新，但仍需持续供电，因此仍是易失性存储器。"),
        step("sram-select", "地址译码选中目标字线", "行地址译码器只使目标行字线有效，访问晶体管把存储节点接到预充电位线。", [
          action("p2-sram-b1", "②", "sram-decoder", "sram-word", "选中目标行", "address", "目标字线有效"),
          action("p2-sram-b2", "③", "sram-word", "sram-cell", "打开访问管", "control", "单元接入位线")
        ], "实际阵列还会配合列选择；本场景只放大一个被选位的核心读写关系。"),
        step("sram-read", "读出放大器检测互补位线差异", "存储节点使一侧位线产生轻微变化，差分放大器判定0或1并送往数据端。", [
          action("p2-sram-c1", "④", "sram-cell", "sram-bit", "位线微小差分", "data", "存储值进入读通路"),
          action("p2-sram-c2", "⑤", "sram-bit", "sram-sense", "差分电平", "data", "读出放大"),
          action("p2-sram-c3", "⑥", "sram-sense", "sram-data", "稳定读出值", "data", "外部获得数据")
        ], "合理设计下读操作不会破坏双稳态状态，因此无需像DRAM那样读后再生。"),
        step("sram-write", "写驱动器用互补电平翻转目标单元", "写驱动器把数据和反相值送到两条位线，字线有效时压过原状态并建立新的稳定值。", [
          action("p2-sram-d1", "⑦", "sram-data", "sram-driver", "待写位", "data", "写驱动器获得数据"),
          action("p2-sram-d2", "⑧", "sram-driver", "sram-bit", "BL / BL̅互补电平", "control", "位线进入写状态"),
          action("p2-sram-d3", "⑨", "sram-bit", "sram-cell", "强制新状态", "feedback", "双稳态单元翻转")
        ], "SRAM单元器件较多、面积较大，换来快速读写和无需刷新的特性。")
      ]
    },
    {
      id: "co-dynamic-superscalar",
      subject: "计算机组成原理",
      priority: "P2 后置",
      family: "高级流水线",
      kicker: "DYNAMIC SUPERSCALAR",
      title: "超标量动态调度、乱序执行与按序提交",
      subtitle: "把取指宽度、寄存器重命名、发射队列、多个功能单元和重排序缓冲区放到同一条生命周期。",
      question: "处理器怎样允许独立指令乱序执行，同时仍保持精确异常和程序可见顺序？",
      knowledgeCardIds: ["CO-K284", "CO-K285", "CO-K286"],
      actors: [
        actor("ooo-fetch", "宽取指 / 译码", "每周期取得并译码多条普通指令", "pipeline", 26, 58, 204, 132),
        actor("ooo-rename", "寄存器重命名", "消除WAR与WAW名字相关", "table", 284, 54, 208, 136),
        actor("ooo-queue", "发射队列", "等待操作数和功能单元就绪", "queue", 548, 52, 210, 136),
        actor("ooo-exec", "多个功能单元", "并行执行独立的算术、访存操作", "pipeline", 818, 48, 230, 144),
        actor("ooo-rob", "重排序缓冲区 ROB", "按程序顺序跟踪未提交指令", "queue", 834, 420, 218, 132),
        actor("ooo-write", "结果广播 / 写回", "唤醒依赖指令并暂存结果", "state", 558, 246, 218, 116),
        actor("ooo-arch", "体系结构状态", "按序提交后对程序可见", "register", 554, 430, 216, 126)
      ],
      links: [
        link("ooo-fetch", "ooo-rename", "多条已译码指令", "data"),
        link("ooo-rename", "ooo-queue", "物理寄存器依赖", "control"),
        link("ooo-queue", "ooo-exec", "就绪指令发射", "control"),
        link("ooo-exec", "ooo-write", "执行结果", "data"),
        link("ooo-write", "ooo-queue", "结果广播与唤醒", "feedback"),
        link("ooo-write", "ooo-rob", "完成状态与结果", "status"),
        link("ooo-rob", "ooo-arch", "按序提交", "control"),
        link("ooo-rename", "ooo-rob", "按程序顺序分配条目", "state")
      ],
      steps: [
        step("ooo-front", "宽取指后重命名并分配ROB", "前端每周期处理多条指令，重命名为每个目标分配物理寄存器，同时按程序顺序分配ROB条目。", [
          action("p2-ooo-a1", "①", "ooo-fetch", "ooo-rename", "多条已译码指令", "data", "进入重命名"),
          action("p2-ooo-a2", "②a", "ooo-rename", "ooo-queue", "物理依赖与操作", "control", "指令进入等待队列", "ooo-alloc"),
          action("p2-ooo-a3", "②b", "ooo-rename", "ooo-rob", "程序顺序条目", "state", "提交次序被记录", "ooo-alloc")
        ], "重命名消除WAR和WAW名字相关，不能消除真正的RAW数据依赖。"),
        step("ooo-issue", "就绪指令可越过未就绪前驱发射", "调度逻辑选择操作数已就绪且功能单元可用的指令，允许独立指令乱序进入执行。", [
          action("p2-ooo-b1", "③", "ooo-queue", "ooo-exec", "就绪指令", "control", "多个功能单元开始并行执行")
        ], "发射宽度是上限；依赖、功能单元和Cache状态都会降低实际IPC。"),
        step("ooo-result", "功能单元把执行结果送入完成通路", "独立指令可乱序完成，结果先进入广播/写回网络，但此时还未按程序顺序提交。", [
          action("p2-ooo-c1", "④", "ooo-exec", "ooo-write", "执行结果", "data", "结果进入完成通路")
        ], "完成、写回与提交是不同阶段；乱序完成不能直接改写体系结构状态。"),
        step("ooo-complete", "广播结果并唤醒后继", "完成通路把标签和结果广播到等待队列与ROB，使依赖者就绪并把对应ROB条目标记完成。", [
          action("p2-ooo-c2", "⑤a", "ooo-write", "ooo-queue", "标签与结果", "feedback", "依赖指令被唤醒", "ooo-complete"),
          action("p2-ooo-c3", "⑤b", "ooo-write", "ooo-rob", "完成状态", "status", "ROB条目标记完成", "ooo-complete")
        ], "完成顺序可以乱序，但尚未提交的结果通常还不能成为程序最终可见状态。"),
        step("ooo-commit", "ROB头部按程序顺序提交", "只有ROB头部指令完成且无异常时才更新体系结构状态；异常时丢弃更年轻指令并恢复精确状态。", [
          action("p2-ooo-d1", "⑥", "ooo-rob", "ooo-arch", "按序提交结果", "control", "状态正式对程序可见")
        ], "乱序执行与按序提交并不矛盾：前者提高并行度，后者维护精确异常和可见顺序。")
      ]
    }
  );

  SCENES.push(
    {
      id: "co-multicore-smt",
      subject: "计算机组成原理",
      priority: "P2 后置",
      family: "并行处理",
      kicker: "MULTICORE AND SMT",
      title: "多核、共享存储与同时多线程",
      subtitle: "区分物理核心、硬件线程、私有状态、共享执行资源、片上互连和内存层次。",
      question: "多个逻辑处理器究竟独立了什么、共享了什么，何时受益又何时互相争用？",
      knowledgeCardIds: ["CO-K294", "CO-K297", "CO-K298", "CO-K299"],
      actors: [
        actor("mc-thread", "硬件线程上下文", "各自保存PC和部分体系结构寄存器", "register", 28, 58, 220, 126),
        actor("mc-core", "物理核心", "共享流水线与多个执行单元", "pipeline", 304, 48, 220, 144),
        actor("mc-private", "每核私有资源", "私有寄存器、L1 Cache和局部队列", "memory", 580, 48, 218, 138),
        actor("mc-interconnect", "片上互连", "连接多个核心与共享层次", "card", 848, 58, 204, 126),
        actor("mc-shared", "共享Cache / 内存", "保存跨核共享数据和更高层缓存", "memory", 828, 398, 232, 136),
        actor("mc-coherence", "缓存一致性", "协调同一块的多份私有副本", "diamond", 556, 406, 218, 126),
        actor("mc-sync", "同步与内存次序", "约束临界区和跨核可见顺序", "card", 276, 408, 218, 126)
      ],
      links: [
        link("mc-thread", "mc-core", "同周期候选指令", "control"),
        link("mc-core", "mc-private", "访存与局部状态", "data"),
        link("mc-private", "mc-interconnect", "缺失与一致性请求", "io"),
        link("mc-interconnect", "mc-shared", "共享数据访问", "data"),
        link("mc-private", "mc-coherence", "副本状态", "status"),
        link("mc-coherence", "mc-interconnect", "失效 / 更新事务", "control"),
        link("mc-sync", "mc-core", "原子操作与屏障", "control"),
        link("mc-shared", "mc-sync", "共享变量可见性", "feedback")
      ],
      steps: [
        step("mc-smt", "SMT从多个线程填充同一核心发射槽", "每个硬件线程保留独立PC和部分体系结构状态，但共享核心的取发射带宽、功能单元和Cache。", [
          action("p2-mc-a1", "①", "mc-thread", "mc-core", "多线程候选指令", "control", "空闲发射槽被利用")
        ], "多个逻辑处理器不等于多个完整物理核心，性能不会必然成倍增加。"),
        step("mc-local", "指令先使用每核私有资源", "各物理核心通常拥有自己的寄存器、流水线与L1 Cache；命中时无需访问共享层次。", [
          action("p2-mc-b1", "②", "mc-core", "mc-private", "局部访存请求", "data", "访问私有Cache与状态")
        ], "多核与SMT可以同时存在：一块芯片有多个物理核心，每核又可包含多个硬件线程。"),
        step("mc-shared", "未命中请求经片上互连访问共享层次", "私有Cache未命中或访问远程数据时，请求进入片上互连，再访问共享Cache或主存。", [
          action("p2-mc-c1", "③", "mc-private", "mc-interconnect", "缺失请求", "io", "请求离开本地核心"),
          action("p2-mc-c2", "④", "mc-interconnect", "mc-shared", "共享地址访问", "data", "数据由共享层次提供")
        ], "共享地址空间不代表所有地址延迟相同；NUMA中本地和远程内存延迟不同。"),
        step("mc-consistency", "一致性协议和同步共同保证正确性", "缓存一致性处理同一块多副本，内存次序与锁等同步机制约束程序可见顺序和临界区。", [
          action("p2-mc-d1", "⑤", "mc-private", "mc-coherence", "副本状态变化", "status", "一致性事务被触发"),
          action("p2-mc-d2", "⑥", "mc-coherence", "mc-interconnect", "失效或更新", "control", "其他核心副本被协调"),
          action("p2-mc-d3", "⑦", "mc-shared", "mc-sync", "共享值", "feedback", "程序观察到跨核数据"),
          action("p2-mc-d4", "⑧", "mc-sync", "mc-core", "锁 / 原子操作 / 屏障", "control", "并发访问受约束")
        ], "缓存一致性不能消除数据竞争，程序仍需正确使用同步。")
      ]
    },
    {
      id: "os-disk-format-bad-block",
      subject: "操作系统",
      priority: "P2 后置",
      family: "外存管理",
      kicker: "FORMAT AND BAD BLOCK",
      title: "低级格式化、分区、逻辑格式化与坏块替换",
      subtitle: "按照介质层、分区层、文件系统层和控制器重映射层分开观察磁盘初始化。",
      question: "一块介质从物理扇区变成可挂载文件系统要经过什么阶段，坏块又在哪一层被隔离？",
      knowledgeCardIds: ["OS-K386", "OS-K387", "OS-K388", "OS-K390"],
      actors: [
        actor("fmt-media", "原始记录介质", "尚未形成可寻址扇区结构", "device", 28, 228, 194, 112),
        actor("fmt-sector", "物理扇区", "扇区头、数据区、CRC与间隙", "table", 286, 48, 210, 136),
        actor("fmt-partition", "分区表与分区", "把逻辑块范围划分给不同用途", "table", 554, 48, 208, 136),
        actor("fmt-filesystem", "文件系统结构", "建立根目录、元数据与空闲管理", "memory", 826, 44, 226, 142),
        actor("fmt-bad", "坏块检测", "识别不能可靠保存数据的扇区", "diamond", 826, 402, 212, 126),
        actor("fmt-spare", "备用扇区池", "提供可替换的物理位置", "queue", 554, 408, 208, 124),
        actor("fmt-map", "控制器重映射表", "保持原逻辑地址并改指备用位置", "table", 284, 402, 214, 132)
      ],
      links: [
        link("fmt-media", "fmt-sector", "低级格式化", "control"),
        link("fmt-sector", "fmt-partition", "可寻址逻辑块", "data"),
        link("fmt-partition", "fmt-filesystem", "逻辑格式化目标", "control"),
        link("fmt-sector", "fmt-bad", "读写校验失败", "status"),
        link("fmt-bad", "fmt-spare", "申请替代扇区", "control"),
        link("fmt-spare", "fmt-map", "备用物理位置", "address"),
        link("fmt-map", "fmt-sector", "逻辑地址重映射", "feedback"),
        link("fmt-filesystem", "fmt-map", "软件坏块标记", "status")
      ],
      steps: [
        step("fmt-low", "低级格式化建立物理扇区", "介质被组织为可识别的扇区，写入扇区头、同步、数据区和CRC等控制信息。", [
          action("p2-fmt-a1", "①", "fmt-media", "fmt-sector", "建立扇区结构", "control", "介质具有物理寻址单位")
        ], "低级格式化属于介质层，现代磁盘通常在制造阶段完成。"),
        step("fmt-part", "分区划分逻辑块范围", "分区表记录各分区的起点、长度与类型，把一块设备分成若干独立逻辑区域。", [
          action("p2-fmt-b1", "②", "fmt-sector", "fmt-partition", "逻辑块范围", "data", "分区边界形成")
        ], "更多分区不必然提高I/O性能；分区首先是组织和隔离手段。"),
        step("fmt-logical", "逻辑格式化建立文件系统结构", "在选定分区中创建超级块、根目录、空闲空间结构和必要元数据。", [
          action("p2-fmt-c1", "③", "fmt-partition", "fmt-filesystem", "建立文件系统", "control", "分区可以被文件系统使用")
        ], "逻辑格式化不等于安装操作系统；系统文件与引导配置还需另行写入。"),
        step("fmt-bad", "坏块被标记或重映射到备用扇区", "校验失败可由文件系统标记禁用，也可由设备控制器把原逻辑地址重映射到备用位置。", [
          action("p2-fmt-d1", "④", "fmt-sector", "fmt-bad", "不可纠正读写错误", "status", "坏块被确认"),
          action("p2-fmt-d2", "⑤", "fmt-bad", "fmt-spare", "请求备用扇区", "control", "替代位置被选中"),
          action("p2-fmt-d3", "⑥", "fmt-spare", "fmt-map", "备用物理地址", "address", "重映射项建立"),
          action("p2-fmt-d4", "⑦", "fmt-map", "fmt-sector", "逻辑地址保持不变", "feedback", "上层继续使用原逻辑地址")
        ], "坏块隔离避免再次使用，不能恢复已经损坏且没有冗余的数据。")
      ]
    },
    {
      id: "co-hardwired-controller",
      subject: "计算机组成原理",
      priority: "P2 后置",
      family: "控制器",
      kicker: "HARDWIRED CONTROL",
      title: "硬布线控制器的状态—时序—控制信号网络",
      subtitle: "把操作码、节拍、条件状态、组合逻辑和下一状态反馈组织成有限状态控制环。",
      question: "硬布线控制器怎样由当前指令和状态直接产生本节拍控制信号，并决定下一节拍？",
      knowledgeCardIds: ["CO-K247", "CO-K257"],
      actors: [
        actor("hwc-ir", "指令寄存器 IR", "提供操作码和寻址字段", "register", 34, 54, 196, 112),
        actor("hwc-clock", "时钟与节拍发生器", "提供T0、T1等时序条件", "state", 34, 244, 196, 112),
        actor("hwc-status", "状态标志", "提供Zero、Carry、中断等条件", "register", 34, 432, 196, 112),
        actor("hwc-logic", "组合控制逻辑", "计算控制信号与下一状态", "diamond", 390, 186, 226, 138),
        actor("hwc-signals", "控制信号组", "驱动寄存器、ALU、总线与存储器", "table", 786, 76, 238, 134),
        actor("hwc-datapath", "数据通路", "按控制信号完成微操作", "pipeline", 786, 362, 238, 146),
        actor("hwc-state", "控制状态寄存器", "保存当前控制阶段并接收下一状态", "register", 390, 420, 226, 124)
      ],
      links: [
        link("hwc-ir", "hwc-logic", "操作码", "control"),
        link("hwc-clock", "hwc-logic", "当前节拍", "control"),
        link("hwc-status", "hwc-logic", "条件状态", "status"),
        link("hwc-state", "hwc-logic", "当前控制状态", "state"),
        link("hwc-logic", "hwc-signals", "控制函数输出", "control"),
        link("hwc-signals", "hwc-datapath", "微命令", "control"),
        link("hwc-datapath", "hwc-status", "运算状态", "feedback"),
        link("hwc-logic", "hwc-state", "下一状态", "feedback"),
        link("hwc-clock", "hwc-state", "时钟沿锁存", "state")
      ],
      steps: [
        step("hwc-input", "收集操作码、节拍和条件状态", "当前机器指令、控制状态、时钟节拍和数据通路反馈共同构成控制逻辑输入。", [
          action("p2-hwc-a1", "①a", "hwc-ir", "hwc-logic", "操作码", "control", "指令类型可判定", "hwc-input"),
          action("p2-hwc-a2", "①b", "hwc-clock", "hwc-logic", "当前节拍", "control", "时序位置可判定", "hwc-input"),
          action("p2-hwc-a3", "①c", "hwc-status", "hwc-logic", "条件状态", "status", "分支条件可判定", "hwc-input"),
          action("p2-hwc-a4", "①d", "hwc-state", "hwc-logic", "当前控制状态", "state", "有限状态位置可判定", "hwc-input")
        ], "控制信号不是只由操作码决定，可抽象为操作码、时序、当前状态和条件输入的函数。"),
        step("hwc-generate", "组合逻辑直接产生本节拍控制信号", "门级逻辑把输入条件译为一组微命令，不需要先从控制存储器读取微指令。", [
          action("p2-hwc-b1", "②", "hwc-logic", "hwc-signals", "本节拍控制信号", "control", "微命令被激活")
        ], "硬布线速度快，但增加指令或修改流程通常需要改动逻辑网络。"),
        step("hwc-execute", "数据通路执行微操作并产生反馈", "控制信号使寄存器传送、ALU运算或访存动作发生，结果状态再反馈控制器。", [
          action("p2-hwc-c1", "③", "hwc-signals", "hwc-datapath", "寄存器与ALU控制", "control", "微操作执行"),
          action("p2-hwc-c2", "④", "hwc-datapath", "hwc-status", "Zero / Carry等", "feedback", "状态条件更新")
        ], "状态反馈是数据通路的结果，不是控制器向外发出的控制命令。"),
        step("hwc-next", "下一状态写回并进入后续节拍", "组合逻辑同时计算下一控制状态，时钟沿到来时写入状态寄存器，形成新的控制循环。", [
          action("p2-hwc-d1", "⑤", "hwc-logic", "hwc-state", "下一状态编码", "feedback", "下一控制阶段确定"),
          action("p2-hwc-d2", "⑥", "hwc-clock", "hwc-state", "时钟沿写入", "state", "控制状态寄存器进入下一阶段")
        ], "硬布线控制器仍含状态和时序部件，不等于纯组合电路。")
      ]
    },
    {
      id: "os-filesystem-runtime-layout",
      subject: "操作系统",
      priority: "P2 后置",
      family: "文件系统",
      kicker: "FILESYSTEM RUNTIME LAYOUT",
      title: "文件系统磁盘布局与内存运行时结构",
      subtitle: "把引导块、超级块、inode区、数据区与挂载表、缓存和打开文件对象建立对应关系。",
      question: "文件系统挂载、打开和读写时，磁盘上的持久结构怎样变成内存中的运行时对象？",
      knowledgeCardIds: ["OS-K321", "OS-K322", "OS-K329", "OS-K330"],
      actors: [
        actor("fsl-disk", "磁盘分区布局", "引导块、超级块、inode区与数据区", "memory", 28, 54, 232, 140),
        actor("fsl-super", "内存超级块", "保存已挂载文件系统全局信息", "table", 320, 48, 208, 136),
        actor("fsl-mount", "挂载表与VFS", "把超级块接入统一命名空间", "card", 584, 50, 216, 132),
        actor("fsl-dentry", "目录项 / V节点缓存", "缓存名称到文件对象的解析结果", "table", 850, 48, 216, 136),
        actor("fsl-open", "系统与进程打开表", "保存偏移、权限和引用关系", "table", 842, 402, 232, 136),
        actor("fsl-page", "页缓存 / 缓冲区", "缓存文件数据页与脏状态", "memory", 562, 398, 226, 140),
        actor("fsl-inode", "内存inode", "缓存文件元数据和块映射入口", "file", 292, 406, 216, 128)
      ],
      links: [
        link("fsl-disk", "fsl-super", "挂载时读取超级块", "data"),
        link("fsl-super", "fsl-mount", "登记文件系统实例", "control"),
        link("fsl-mount", "fsl-dentry", "路径查找", "lookup"),
        link("fsl-disk", "fsl-inode", "读入inode", "data"),
        link("fsl-inode", "fsl-dentry", "绑定文件对象", "feedback"),
        link("fsl-dentry", "fsl-open", "建立打开文件对象", "control"),
        link("fsl-inode", "fsl-page", "逻辑块映射", "lookup"),
        link("fsl-disk", "fsl-page", "读入 / 写回文件数据", "io"),
        link("fsl-page", "fsl-open", "按偏移返回数据", "data")
      ],
      steps: [
        step("fsl-mount", "挂载时读取磁盘超级块", "系统从分区固定位置读取超级块等元数据，在内存建立文件系统实例并登记到挂载表。", [
          action("p2-fsl-a1", "①", "fsl-disk", "fsl-super", "超级块与布局参数", "data", "内存超级块建立"),
          action("p2-fsl-a2", "②", "fsl-super", "fsl-mount", "文件系统实例", "control", "接入统一命名空间")
        ], "磁盘超级块是持久数据，内存超级块是挂载期间的运行时表示。"),
        step("fsl-lookup", "路径查找建立目录项和inode缓存", "VFS逐分量查找目录；未命中缓存时读取目录数据和inode，形成内存对象。", [
          action("p2-fsl-b1", "③", "fsl-mount", "fsl-dentry", "路径分量", "lookup", "目录项被定位"),
          action("p2-fsl-b2", "④", "fsl-disk", "fsl-inode", "inode元数据", "data", "内存inode形成"),
          action("p2-fsl-b3", "⑤", "fsl-inode", "fsl-dentry", "文件身份与操作表", "feedback", "名称绑定文件对象")
        ], "目录项缓存面向名称查找，inode面向文件元数据和块映射，职责不同。"),
        step("fsl-open", "open建立系统和进程打开状态", "路径解析成功后建立文件对象，记录访问模式和当前偏移，再由进程文件描述符引用。", [
          action("p2-fsl-c1", "⑥", "fsl-dentry", "fsl-open", "文件对象与访问模式", "control", "打开表项建立")
        ], "打开文件表是运行时结构，不直接等同于磁盘上的FCB或inode。"),
        step("fsl-io", "read/write经块映射访问页缓存和磁盘", "内存inode把文件偏移映射到逻辑块；页缓存命中直接提供数据，缺失或写回时再访问磁盘数据区。", [
          action("p2-fsl-d1", "⑦", "fsl-inode", "fsl-page", "文件偏移与块映射", "lookup", "目标缓存页确定"),
          action("p2-fsl-d2", "⑧", "fsl-disk", "fsl-page", "数据块读入 / 脏页写回", "io", "缓存与磁盘同步"),
          action("p2-fsl-d3", "⑨", "fsl-page", "fsl-open", "按当前偏移传输数据", "data", "本次文件I/O完成")
        ], "缓存能减少磁盘I/O，但持久化仍取决于脏页写回和同步策略。")
      ]
    }
  );

  const SCENE_SCENARIOS = Object.freeze({
    "co-cache-access": [
      { id: "read-hit", label: "读命中", condition: "标记匹配且有效", stepIds: ["split", "compare", "hit"] },
      { id: "write-through-hit", label: "写命中·全写", condition: "Cache 与下层同时更新", stepIds: ["split", "compare", "write-through-hit"] },
      { id: "write-back-hit", label: "写命中·回写", condition: "只更新 Cache 并置脏", stepIds: ["split", "compare", "write-back-hit"] },
      { id: "clean-miss", label: "读缺失·干净行", condition: "目标行无需写回", stepIds: ["split", "compare", "miss", "refill-block", "refill-retry"] },
      { id: "dirty-miss", label: "读缺失·脏行", condition: "先写回再填充", stepIds: ["split", "compare", "miss", "writeback", "refill-block", "refill-retry"] },
      { id: "no-write-allocate", label: "写缺失·不分配", condition: "绕过 Cache 直接写下层", stepIds: ["split", "compare", "miss", "write-miss-bypass"] }
    ],
    "co-instruction-cycle": [
      { id: "alu", label: "算术逻辑", condition: "寄存器运算", stepIds: ["fetch-address", "memory-read", "load-ir", "decode", "execute-alu"] },
      { id: "load", label: "取数", condition: "存储器 → 寄存器", stepIds: ["fetch-address", "memory-read", "load-ir", "decode", "execute-load"] },
      { id: "store", label: "存数", condition: "寄存器 → 存储器", stepIds: ["fetch-address", "memory-read", "load-ir", "decode", "execute-store"] },
      { id: "branch-taken", label: "转移成立", condition: "目标地址改写 PC", stepIds: ["fetch-address", "memory-read", "load-ir", "decode", "execute-branch"] },
      { id: "branch-not-taken", label: "转移不成立", condition: "保留顺序 PC", stepIds: ["fetch-address", "memory-read", "load-ir", "decode", "execute-branch-not-taken"] }
    ],
    "cross-address-translation": [
      { id: "tlb-hit", label: "TLB 命中", condition: "直接得到页框号", stepIds: ["tlb-lookup", "tlb-hit", "cache-access", "cache-return"] },
      { id: "tlb-miss", label: "TLB 未命中", condition: "逐级查表后访问", stepIds: ["tlb-lookup", "walk", "valid", "cache-access", "cache-return"] },
      { id: "page-fault-clean", label: "缺页·空闲/干净页框", condition: "无需写回即可调入", stepIds: ["tlb-lookup", "walk", "fault", "fault-plan", "fault-load", "fault-update", "retry-translation", "retry-access", "retry-return"] },
      { id: "page-fault-dirty", label: "缺页·脏页换出", condition: "先写回牺牲页再调入", stepIds: ["tlb-lookup", "walk", "fault", "fault-plan", "fault-evict", "fault-load", "fault-update", "retry-translation", "retry-access", "retry-return"] }
    ],
    "os-semaphore-pv": [
      { id: "p-pass", label: "P 成功", condition: "减 1 后 value ≥ 0", stepIds: ["p-dec", "p-pass"] },
      { id: "p-block", label: "P 阻塞", condition: "减 1 后 value < 0", stepIds: ["p-dec", "p-block"] },
      { id: "v-release", label: "V 无等待者", condition: "加 1 后 value > 0", stepIds: ["v-inc", "v-release"] },
      { id: "v-wakeup", label: "V 唤醒", condition: "加 1 后 value ≤ 0", stepIds: ["v-inc", "v-wakeup"] }
    ],
    "os-process-lifecycle": [
      { id: "create", label: "创建", condition: "新建 → 就绪", stepIds: ["create"] },
      { id: "dispatch", label: "调度与抢占", condition: "就绪 ↔ 运行", stepIds: ["dispatch", "preempt"] },
      { id: "block", label: "阻塞与唤醒", condition: "运行 → 阻塞 → 就绪", stepIds: ["block", "wakeup"] },
      { id: "terminate", label: "终止", condition: "运行 → 退出", stepIds: ["terminate"] }
    ],
    "co-pipeline-hazards": [
      { id: "normal", label: "正常重叠", condition: "无相关与冲突", stepIds: ["overlap"] },
      { id: "forward", label: "数据前递", condition: "结果已产生，可旁路", stepIds: ["raw", "forward"] },
      { id: "stall", label: "停顿", condition: "结果尚不可用", stepIds: ["raw", "stall"] },
      { id: "flush", label: "分支清空", condition: "预测或取指路径错误", stepIds: ["flush"] }
    ],
    "os-file-access": [
      { id: "open", label: "open", condition: "路径 → inode → 打开表", stepIds: ["open-path", "open-table"] },
      { id: "read-hit", label: "read·缓存命中", condition: "fd → 映射 → 页缓存", stepIds: ["fd-lookup", "block-map", "read-hit"] },
      { id: "read-miss", label: "read·缓存缺失", condition: "补读磁盘块后返回", stepIds: ["fd-lookup", "block-map", "read-miss"] },
      { id: "write-buffered", label: "write·缓冲写", condition: "先更新脏页和偏移", stepIds: ["fd-lookup", "block-map", "write-cache"] },
      { id: "writeback", label: "write·持久化", condition: "脏页择机写回磁盘", stepIds: ["fd-lookup", "block-map", "write-cache", "writeback"] }
    ],
    "cross-interrupt-return": [
      { id: "direct-return", label: "处理后返回", condition: "无需切换进程", stepIds: ["event", "hardware", "handler", "return"] },
      { id: "reschedule", label: "触发调度", condition: "出现更高优先级就绪进程", stepIds: ["event", "hardware", "handler", "schedule", "return"] }
    ],
    "cross-io-control": [
      { id: "polling", label: "程序查询", condition: "CPU 轮询并搬运", stepIds: ["polling"] },
      { id: "interrupt", label: "中断 I/O", condition: "设备完成后通知 CPU", stepIds: ["interrupt-start", "interrupt-complete"] },
      { id: "dma", label: "DMA", condition: "控制器直接搬运数据", stepIds: ["dma-start", "dma-transfer"] }
    ],
    "os-file-allocation-free-space": [
      { id: "map", label: "已有块访问", condition: "逻辑块映射到已分配块", stepIds: ["falloc-locate", "falloc-map"] },
      { id: "allocate", label: "文件扩展", condition: "取得新空闲块并更新元数据", stepIds: ["falloc-locate", "falloc-allocate"] },
      { id: "release", label: "释放", condition: "回收文件占用块", stepIds: ["falloc-release"] }
    ],
    "co-arithmetic-units": [
      { id: "multiply", label: "乘法", condition: "部分积迭代", stepIds: ["arith-multiply", "arith-finish-integer"] },
      { id: "divide", label: "除法", condition: "余数与商迭代", stepIds: ["arith-divide", "arith-finish-integer"] },
      { id: "float", label: "浮点加减", condition: "对阶、运算、规格化", stepIds: ["arith-float-align", "arith-finish-float"] }
    ],
    "os-kernel-architecture": [
      { id: "macro", label: "宏内核", condition: "服务位于内核地址空间", stepIds: ["kern-entry", "kern-macro"] },
      { id: "micro", label: "微内核", condition: "用户态服务器通过 IPC 协作", stepIds: ["kern-entry", "kern-micro"] },
      { id: "exo", label: "外核", condition: "库操作系统经外核绑定资源", stepIds: ["kern-exo"] }
    ],
    "os-virtual-machine-layers": [
      { id: "type1", label: "第一类 VMM", condition: "VMM 直接管理硬件", stepIds: ["vm-guest", "vm-sensitive", "vm-type1"] },
      { id: "type2", label: "第二类 VMM", condition: "经宿主操作系统访问硬件", stepIds: ["vm-guest", "vm-sensitive", "vm-type2"] }
    ],
    "os-vfs-mount": [
      { id: "local", label: "本地文件系统", condition: "挂载点指向本地实现", stepIds: ["vfs-call", "vfs-path", "vfs-dispatch-local", "vfs-object-local"] },
      { id: "network", label: "网络文件系统", condition: "挂载点指向远程实现", stepIds: ["vfs-call", "vfs-path", "vfs-dispatch-network", "vfs-object-network"] }
    ],
    "os-memory-mapped-file": [
      { id: "demand-load", label: "按需调页", condition: "首次访问建立页框映射", stepIds: ["mmap-establish", "mmap-fault", "mmap-load"] },
      { id: "shared", label: "共享映射", condition: "多个进程映射同一文件页", stepIds: ["mmap-establish", "mmap-fault", "mmap-load", "mmap-share"] },
      { id: "shared-writeback", label: "共享写回", condition: "共享页变脏后择机持久化", stepIds: ["mmap-establish", "mmap-fault", "mmap-load", "mmap-share", "mmap-writeback"] }
    ],
    "co-ssd-ftl-gc": [
      { id: "write", label: "异地写", condition: "逻辑页修改", stepIds: ["ssd-map", "ssd-outplace"] },
      { id: "gc", label: "垃圾回收", condition: "空闲页不足", stepIds: ["ssd-gc-migrate", "ssd-gc-erase"] },
      { id: "wear", label: "磨损均衡", condition: "分散擦写次数", stepIds: ["ssd-wear"] }
    ],
    "co-sram-cell-read-write": [
      { id: "read", label: "保持与读出", condition: "非破坏性读", stepIds: ["sram-hold", "sram-select", "sram-read"] },
      { id: "write", label: "写入", condition: "互补位线强制翻转", stepIds: ["sram-hold", "sram-select", "sram-write"] }
    ],
    "os-disk-format-bad-block": [
      { id: "format", label: "初始化与格式化", condition: "建立可用逻辑结构", stepIds: ["fmt-low", "fmt-part", "fmt-logical"] },
      { id: "bad-block", label: "坏块处理", condition: "检测失败后隔离或重映射", stepIds: ["fmt-bad"] }
    ]
  });

  const STEP_STATES = Object.freeze({
    "co-cache-access": {
      split: { address: "tag｜index｜offset" },
      compare: { compare: "并行比较", tag: "读出候选行" },
      hit: { compare: "命中", select: "选中目标字" },
      "write-through-hit": { compare: "写命中", data: "已更新", memory: "同步更新" },
      "write-back-hit": { compare: "写命中", data: "已更新", tag: "脏位 = 1" },
      "write-miss-bypass": { compare: "写缺失", memory: "直接接收写入" },
      miss: { compare: "未命中", tag: "检查有效位 / 脏位" },
      writeback: { memory: "接收脏块" },
      "refill-block": { data: "整块填充", tag: "更新元数据" },
      "refill-retry": { select: "按偏移选择", cpu: "原请求完成" }
    },
    "cross-address-translation": {
      "tlb-lookup": { tlb: "查快表" },
      "tlb-hit": { tlb: "命中", pa: "地址已形成" },
      walk: { pt: "逐级遍历" },
      valid: { pt: "有效且权限通过", pa: "地址已形成" },
      "cache-access": { cache: "按物理地址访问" },
      "cache-return": { cache: "命中", va: "取得目标数据" },
      fault: { fault: "内核处理中", memory: "目标页框", disk: "调页 I/O" },
      "fault-plan": { fault: "选择页框", memory: "待复用页框", disk: "读取请求" },
      "fault-evict": { memory: "脏牺牲页", disk: "接收写回" },
      "fault-load": { memory: "目标页已驻留", disk: "读取目标页" },
      "fault-update": { fault: "修复映射", pt: "有效映射", tlb: "同步维护" },
      "retry-translation": { tlb: "命中新映射", pa: "地址已形成" },
      "retry-access": { cache: "重新访问" },
      "retry-return": { va: "原请求完成" }
    },
    "os-semaphore-pv": {
      "p-dec": { sem: "value--" },
      "p-pass": { sem: "value ≥ 0", p1: "继续运行" },
      "p-block": { sem: "value < 0", p1: "阻塞", queue: "加入队列" },
      "v-inc": { sem: "value++" },
      "v-release": { sem: "value > 0", resource: "许可可用" },
      "v-wakeup": { queue: "移出 1 个", ready: "就绪" }
    },
    "os-process-lifecycle": {
      create: { new: "新建", ready: "就绪" },
      dispatch: { ready: "出队", cpu: "运行" },
      preempt: { cpu: "被抢占", ready: "重新入队" },
      block: { cpu: "让出处理机", blocked: "阻塞" },
      wakeup: { blocked: "事件满足", ready: "就绪" },
      terminate: { cpu: "结束执行", exit: "终止" }
    },
    "co-pipeline-hazards": {
      overlap: { if: "I4", id: "I3", ex: "I2", mem: "I1", wb: "I0" },
      raw: { hazard: "检测 RAW" },
      forward: { ex: "旁路取得结果" },
      stall: { if: "冻结", id: "冻结", ex: "插入气泡" },
      flush: { if: "重定向取指", id: "清空错误指令" }
    },
    "cross-io-control": {
      polling: { cpu: "忙等", interface: "反复读状态" },
      "interrupt-start": { blocked: "等待 I/O", interface: "设备工作" },
      "interrupt-complete": { interface: "完成并中断", blocked: "转为就绪" },
      "dma-start": { dma: "参数已就绪", cpu: "可继续执行" },
      "dma-transfer": { dma: "成块传送", memory: "直接写入" }
    }
  });

  const TRUE_PARALLEL_GROUPS = new Map([
    ["cache-b1", "cache-compare"], ["cache-b2", "cache-compare"],
    ["cache-c1", "cache-hit"], ["cache-c2", "cache-hit"],
    ["cache-w1", "cache-writeback"], ["cache-w2", "cache-writeback"],
    ["cache-e1", "cache-refill"], ["cache-e2", "cache-refill"],
    ["ic-a1", "fetch-parallel"], ["ic-a2", "fetch-parallel"],
    ["ic-b1", "fetch-read"], ["ic-b2", "fetch-read"],
    ["ic-l2", "load-read"], ["ic-l3", "load-read"],
    ["ic-s1", "store-prepare"], ["ic-s2", "store-prepare"],
    ["ic-s3", "store-write"], ["ic-s4", "store-write"], ["ic-s5", "store-write"],
    ["vm-c1", "translation-ok"], ["vm-c2", "translation-ok"],
    ["vm-e2", "fault-plan"], ["vm-e3", "fault-plan"],
    ["vm-e5", "fault-update"], ["vm-e6", "fault-update"],
    ["pipe-a1", "pipe-normal"], ["pipe-a2", "pipe-normal"], ["pipe-a3", "pipe-normal"], ["pipe-a4", "pipe-normal"],
    ["pipe-b1", "raw-compare"], ["pipe-b2", "raw-compare"],
    ["pipe-c1", "forward"], ["pipe-c2", "forward"],
    ["pipe-d1", "stall"], ["pipe-d2", "stall"], ["pipe-d3", "stall"],
    ["pipe-e2", "flush"], ["pipe-e3", "flush"],
    ["dead-a1", "dead-check"], ["dead-a2", "dead-check"], ["dead-a3", "dead-check"],
    ["disk-a1", "disk-input"], ["disk-a2", "disk-input"],
    ["p2-ooo-a2", "ooo-alloc"], ["p2-ooo-a3", "ooo-alloc"],
    ["p2-ooo-c2", "ooo-complete"], ["p2-ooo-c3", "ooo-complete"],
    ["p2-hwc-a1", "hwc-input"], ["p2-hwc-a2", "hwc-input"], ["p2-hwc-a3", "hwc-input"], ["p2-hwc-a4", "hwc-input"]
  ]);

  for (const scene of SCENES) {
    scene.scenarios = SCENE_SCENARIOS[scene.id] || [];
    const states = STEP_STATES[scene.id] || {};
    for (const item of scene.steps) {
      item.parallelMode = "";
      item.state = states[item.id] || item.state || {};
      for (const currentAction of item.actions) {
        currentAction.parallelGroup = TRUE_PARALLEL_GROUPS.get(currentAction.id) || "";
      }
    }
  }
  const pipelineOverlap = SCENES.find(scene => scene.id === "co-pipeline-hazards")?.steps.find(item => item.id === "overlap");
  if (pipelineOverlap) pipelineOverlap.parallelMode = "different-items";

  const SCENES_BY_ID = new Map(SCENES.map(scene => [scene.id, scene]));
  const SCENE_SUBJECTS = [...new Set(SCENES.map(scene => scene.subject))];
  const ALL_SUBJECTS = "全部";
  const sceneSearchText = new Map(SCENES.map(scene => [
    scene.id,
    normalizeSceneSearch([
      scene.title, scene.subject, scene.family, scene.subtitle, scene.kicker, scene.id,
      ...(scene.scenarios || []).map(scenario => scenario.label)
    ].join(" "))
  ]));
  let mounted = false;
  let currentScene = null;
  let currentStep = 0;
  let currentScenarioId = "";
  let pickerSubject = ALL_SUBJECTS;
  let playTimer = null;
  let refs = null;
  let zoomLevel = 1;
  let panX = 0;
  let panY = 0;
  let baseViewport = { x: 0, y: 0, width: VIEWBOX.width, height: VIEWBOX.height };
  let dragState = null;
  let suppressActorClick = false;

  function svgElement(name, attrs = {}) {
    const element = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
    return element;
  }

  function currentScenario(scene = currentScene) {
    if (!scene?.scenarios?.length) return null;
    return scene.scenarios.find(item => item.id === currentScenarioId) || scene.scenarios[0];
  }

  function activeSteps(scene = currentScene) {
    if (!scene) return [];
    const scenario = currentScenario(scene);
    if (!scenario) return scene.steps;
    const stepMap = new Map(scene.steps.map(item => [item.id, item]));
    return scenario.stepIds.map(stepId => stepMap.get(stepId)).filter(Boolean);
  }

  function chooseScenario(scene, requestedId = "") {
    const scenarios = scene?.scenarios || [];
    currentScenarioId = scenarios.some(item => item.id === requestedId)
      ? requestedId
      : scenarios[0]?.id || "";
  }

  function resetViewport() {
    zoomLevel = 1;
    panX = 0;
    panY = 0;
    applyViewport();
  }

  function viewportBox() {
    const width = baseViewport.width / zoomLevel;
    const height = baseViewport.height / zoomLevel;
    const centerX = baseViewport.x + baseViewport.width / 2 + panX;
    const centerY = baseViewport.y + baseViewport.height / 2 + panY;
    return {
      x: centerX - width / 2,
      y: centerY - height / 2,
      width,
      height
    };
  }

  function applyViewport() {
    const svg = refs?.canvas?.querySelector("svg");
    const box = viewportBox();
    if (svg) svg.setAttribute("viewBox", `${box.x} ${box.y} ${box.width} ${box.height}`);
    if (refs?.zoomValue) refs.zoomValue.textContent = `${Math.round(zoomLevel * 100)}%`;
  }

  function setZoom(nextZoom) {
    zoomLevel = Math.max(0.62, Math.min(2.5, nextZoom));
    applyViewport();
  }

  function bindCanvasNavigation(svg) {
    svg.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      dragState = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originPanX: panX,
        originPanY: panY,
        moved: false
      };
    });
    svg.addEventListener("pointermove", event => {
      if (!dragState || dragState.pointerId !== event.pointerId) return;
      const dx = event.clientX - dragState.startX;
      const dy = event.clientY - dragState.startY;
      if (Math.hypot(dx, dy) > 4 && !dragState.moved) {
        dragState.moved = true;
        svg.setPointerCapture(event.pointerId);
        svg.classList.add("is-dragging");
      }
      if (!dragState.moved) return;
      const rect = svg.getBoundingClientRect();
      const box = viewportBox();
      panX = dragState.originPanX - dx * box.width / Math.max(1, rect.width);
      panY = dragState.originPanY - dy * box.height / Math.max(1, rect.height);
      suppressActorClick = true;
      applyViewport();
    });
    const finishDrag = event => {
      if (!dragState || dragState.pointerId !== event.pointerId) return;
      const moved = dragState.moved;
      if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
      dragState = null;
      svg.classList.remove("is-dragging");
      if (moved) window.setTimeout(() => {
        suppressActorClick = false;
      }, 120);
    };
    svg.addEventListener("pointerup", finishDrag);
    svg.addEventListener("pointercancel", finishDrag);
    svg.addEventListener("click", event => {
      if (!suppressActorClick) return;
      event.preventDefault();
      event.stopPropagation();
      suppressActorClick = false;
    }, true);
  }

  function actorCenter(item) {
    return { x: item.x + item.w / 2, y: item.y + item.h / 2 };
  }

  function anchorPoints(source, target) {
    const a = actorCenter(source);
    const b = actorCenter(target);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      return {
        start: { x: dx >= 0 ? source.x + source.w : source.x, y: a.y },
        end: { x: dx >= 0 ? target.x : target.x + target.w, y: b.y },
        axis: "h"
      };
    }
    return {
      start: { x: a.x, y: dy >= 0 ? source.y + source.h : source.y },
      end: { x: b.x, y: dy >= 0 ? target.y : target.y + target.h },
      axis: "v"
    };
  }

  function segmentCrossesBox(from, to, box, padding = 10) {
    const left = box.x - padding;
    const right = box.x + box.w + padding;
    const top = box.y - padding;
    const bottom = box.y + box.h + padding;
    if (from.x === to.x) {
      if (from.x <= left || from.x >= right) return false;
      return Math.max(from.y, to.y) > top && Math.min(from.y, to.y) < bottom;
    }
    if (from.y === to.y) {
      if (from.y <= top || from.y >= bottom) return false;
      return Math.max(from.x, to.x) > left && Math.min(from.x, to.x) < right;
    }
    return true;
  }

  function compactRoutePoints(points) {
    const compact = [];
    for (const point of points) {
      const previous = compact.at(-1);
      if (!previous || previous.x !== point.x || previous.y !== point.y) compact.push(point);
    }
    return compact;
  }

  function actorCornerRadius(actor) {
    return actor.shape === "pipeline" ? 14 : 18;
  }

  const DECISION_TAPER = 0.23;

  function actorCrossSection(actor, fixed, horizontal = true) {
    const start = horizontal ? actor.x : actor.y;
    const width = horizontal ? actor.w : actor.h;
    const depth = horizontal ? actor.h : actor.w;
    const offset = Math.max(0, Math.min(depth, fixed - (horizontal ? actor.y : actor.x)));
    const relativeDistance = Math.abs(2 * offset / depth - 1);
    if (actor.shape === "file") {
      return horizontal
        ? [start, start + width - Math.max(0, 34 - offset)]
        : [start + Math.max(0, 34 - (depth - offset)), start + width];
    }
    let inset;
    if (actor.shape === "decision") {
      inset = horizontal
        ? width / 2 * Math.max(0, 1 - Math.min(offset, depth - offset) / (depth * DECISION_TAPER))
        : width * DECISION_TAPER * relativeDistance;
    } else if (actor.shape === "diamond") {
      inset = width * relativeDistance / 2;
    } else if (actor.shape === "state") {
      inset = width * (1 - Math.sqrt(1 - relativeDistance ** 2)) / 2;
    } else {
      const radius = actorCornerRadius(actor);
      const corner = Math.max(0, radius - Math.min(offset, depth - offset));
      inset = radius - Math.sqrt(radius ** 2 - corner ** 2);
    }
    return [start + inset, start + width - inset];
  }

  function outlinePort(actor, point, neighbor) {
    const horizontal = point.y === neighbor.y;
    const fixed = horizontal ? point.y : point.x;
    const span = actorCrossSection(actor, fixed, horizontal);
    const forward = horizontal ? neighbor.x > point.x : neighbor.y > point.y;
    const side = span[forward ? 1 : 0];
    return horizontal ? { x: side, y: fixed } : { x: fixed, y: side };
  }

  function attachRouteToOutline(route, source, target) {
    const points = [...route.points];
    points[0] = outlinePort(source, route.points[0], route.points[1]);
    points[points.length - 1] = outlinePort(target, route.points.at(-1), route.points.at(-2));
    return {
      ...route,
      points,
      d: points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ")
    };
  }

  function routeSegmentCrosses(leftFrom, leftTo, rightFrom, rightTo) {
    const leftVertical = leftFrom.x === leftTo.x;
    const rightVertical = rightFrom.x === rightTo.x;
    if (leftVertical === rightVertical) return false;
    const verticalFrom = leftVertical ? leftFrom : rightFrom;
    const verticalTo = leftVertical ? leftTo : rightTo;
    const horizontalFrom = leftVertical ? rightFrom : leftFrom;
    const horizontalTo = leftVertical ? rightTo : leftTo;
    const x = verticalFrom.x;
    const y = horizontalFrom.y;
    return x > Math.min(horizontalFrom.x, horizontalTo.x) &&
      x < Math.max(horizontalFrom.x, horizontalTo.x) &&
      y > Math.min(verticalFrom.y, verticalTo.y) &&
      y < Math.max(verticalFrom.y, verticalTo.y);
  }

  function routeSegmentOverlap(leftFrom, leftTo, rightFrom, rightTo) {
    const leftVertical = leftFrom.x === leftTo.x;
    const rightVertical = rightFrom.x === rightTo.x;
    if (leftVertical !== rightVertical) return 0;
    if (leftVertical && leftFrom.x !== rightFrom.x) return 0;
    if (!leftVertical && leftFrom.y !== rightFrom.y) return 0;
    const leftStart = leftVertical ? Math.min(leftFrom.y, leftTo.y) : Math.min(leftFrom.x, leftTo.x);
    const leftEnd = leftVertical ? Math.max(leftFrom.y, leftTo.y) : Math.max(leftFrom.x, leftTo.x);
    const rightStart = rightVertical ? Math.min(rightFrom.y, rightTo.y) : Math.min(rightFrom.x, rightTo.x);
    const rightEnd = rightVertical ? Math.max(rightFrom.y, rightTo.y) : Math.max(rightFrom.x, rightTo.x);
    return Math.max(0, Math.min(leftEnd, rightEnd) - Math.max(leftStart, rightStart));
  }

  function routePath(source, target, lane = 0, obstacles = [], existingRoutes = [], preserveLane = false) {
    const sourceCenter = actorCenter(source);
    const targetCenter = actorCenter(target);
    const laneOffset = lane * 13;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const horizontal = {
      start: {
        x: targetCenter.x >= sourceCenter.x ? source.x + source.w : source.x,
        y: clamp(sourceCenter.y + laneOffset, source.y + 18, source.y + source.h - 18)
      },
      end: {
        x: targetCenter.x >= sourceCenter.x ? target.x : target.x + target.w,
        y: clamp(targetCenter.y + laneOffset, target.y + 18, target.y + target.h - 18)
      }
    };
    const vertical = {
      start: {
        x: clamp(sourceCenter.x + laneOffset, source.x + 18, source.x + source.w - 18),
        y: targetCenter.y >= sourceCenter.y ? source.y + source.h : source.y
      },
      end: {
        x: clamp(targetCenter.x + laneOffset, target.x + 18, target.x + target.w - 18),
        y: targetCenter.y >= sourceCenter.y ? target.y : target.y + target.h
      }
    };
    if (!preserveLane && Math.abs(sourceCenter.y - targetCenter.y) <= 8) {
      const sharedY = Math.round((sourceCenter.y + targetCenter.y) / 2);
      horizontal.start.y = sharedY;
      horizontal.end.y = sharedY;
    }
    if (!preserveLane && Math.abs(sourceCenter.x - targetCenter.x) <= 8) {
      const sharedX = Math.round((sourceCenter.x + targetCenter.x) / 2);
      vertical.start.x = sharedX;
      vertical.end.x = sharedX;
    }
    const candidates = [];
    const add = points => {
      const compact = compactRoutePoints(points);
      if (compact.length >= 2) candidates.push(compact);
    };

    if (horizontal.start.y === horizontal.end.y) add([horizontal.start, horizontal.end]);
    if (vertical.start.x === vertical.end.x) add([vertical.start, vertical.end]);
    const xMids = new Set([
      (horizontal.start.x + horizontal.end.x) / 2 + lane * 18,
      horizontal.start.x + (horizontal.end.x >= horizontal.start.x ? 24 : -24),
      horizontal.end.x + (horizontal.start.x >= horizontal.end.x ? 24 : -24)
    ]);
    const yMids = new Set([
      (vertical.start.y + vertical.end.y) / 2 + lane * 18,
      vertical.start.y + (vertical.end.y >= vertical.start.y ? 24 : -24),
      vertical.end.y + (vertical.start.y >= vertical.end.y ? 24 : -24)
    ]);
    for (const item of obstacles) {
      if (item.id === source.id || item.id === target.id) continue;
      xMids.add(item.x - 18);
      xMids.add(item.x + item.w + 18);
      yMids.add(item.y - 18);
      yMids.add(item.y + item.h + 18);
    }
    for (const mid of xMids) {
      if (mid < 16 || mid > VIEWBOX.width - 16) continue;
      add([horizontal.start, { x: mid, y: horizontal.start.y }, { x: mid, y: horizontal.end.y }, horizontal.end]);
    }
    for (const mid of yMids) {
      if (mid < 16 || mid > VIEWBOX.height - 16) continue;
      add([vertical.start, { x: vertical.start.x, y: mid }, { x: vertical.end.x, y: mid }, vertical.end]);
    }

    const scored = candidates.map(points => {
      let length = 0;
      let crossings = 0;
      let borderLength = 0;
      let routeCrossings = 0;
      let routeOverlapLength = 0;
      for (let index = 1; index < points.length; index++) {
        const from = points[index - 1];
        const to = points[index];
        const segmentLength = Math.abs(from.x - to.x) + Math.abs(from.y - to.y);
        length += segmentLength;
        if (
          Math.min(from.x, to.x) < 24 || Math.max(from.x, to.x) > VIEWBOX.width - 24 ||
          Math.min(from.y, to.y) < 24 || Math.max(from.y, to.y) > VIEWBOX.height - 24
        ) borderLength += segmentLength;
        for (const item of obstacles) {
          if (item.id === source.id || item.id === target.id) continue;
          if (segmentCrossesBox(from, to, item)) crossings++;
        }
        for (const existing of existingRoutes) {
          for (let routeIndex = 1; routeIndex < existing.points.length; routeIndex++) {
            const existingFrom = existing.points[routeIndex - 1];
            const existingTo = existing.points[routeIndex];
            if (routeSegmentCrosses(from, to, existingFrom, existingTo)) routeCrossings++;
            routeOverlapLength += routeSegmentOverlap(from, to, existingFrom, existingTo);
          }
        }
      }
      const bends = Math.max(0, points.length - 2);
      const preferredAxis = Math.abs(targetCenter.x - sourceCenter.x) >= Math.abs(targetCenter.y - sourceCenter.y)
        ? points[0].y === points[1].y
        : points[0].x === points[1].x;
      const direct = Math.abs(points[0].x - points.at(-1).x) + Math.abs(points[0].y - points.at(-1).y);
      const detourRatio = direct ? length / direct : 1;
      return {
        points,
        score: crossings * 1000000 +
          routeCrossings * 80000 +
          routeOverlapLength * 600 +
          Math.max(0, detourRatio - 1.45) * 500000 +
          borderLength * 8 +
          length +
          bends * 28 +
          (preferredAxis ? 0 : 36)
      };
    }).sort((left, right) => left.score - right.score);

    const points = scored[0]?.points || [horizontal.start, horizontal.end];
    return {
      d: points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" "),
      points
    };
  }

  function relationRouteKey(item) {
    return `${item.source}->${item.target}:${item.kind || "data"}`;
  }

  function buildSceneRoutes(scene, relations = null, obstacleActors = null) {
    const laneOrder = [0, 1, -1, 2, -2];
    const sourceRelations = relations || [...scene.links, ...scene.steps.flatMap(item => item.actions)];
    const obstacles = obstacleActors || scene.actors;
    const uniqueRelations = [];
    const seen = new Set();
    for (const raw of sourceRelations) {
      const item = raw.item || raw;
      const key = relationRouteKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueRelations.push(item);
    }
    const actorById = new Map(scene.actors.map(item => [item.id, item]));
    const directDistance = item => {
      const source = actorById.get(item.source);
      const target = actorById.get(item.target);
      if (!source || !target) return 0;
      const a = actorCenter(source);
      const b = actorCenter(target);
      return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    };
    const createRoutes = orderedRelations => {
      const routes = new Map();
      const pairCounts = new Map();
      for (const item of orderedRelations) {
        const key = relationRouteKey(item);
        const source = actorById.get(item.source);
        const target = actorById.get(item.target);
        if (!source || !target) continue;
        // 保留原有的全局线路通道分配；只有同一对节点出现第二条及后续
        // 关系时，强制使用不同平行通道，避免双向或多语义连接完全重合。
        const pairKey = [item.source, item.target].sort().join("<->");
        const pairIndex = pairCounts.get(pairKey) || 0;
        pairCounts.set(pairKey, pairIndex + 1);
        const lane = pairIndex
          ? laneOrder[pairIndex % laneOrder.length]
          : laneOrder[routes.size % laneOrder.length];
        const explicitPoints = Array.isArray(item.routePoints)
          ? compactRoutePoints(item.routePoints.map(point => ({ x: point.x, y: point.y })))
          : [];
        const route = explicitPoints.length >= 2
          ? {
            d: explicitPoints.map((point, index) =>
              `${index ? "L" : "M"} ${point.x} ${point.y}`
            ).join(" "),
            points: explicitPoints
          }
          : routePath(source, target, lane, obstacles, [...routes.values()], pairIndex > 0);
        routes.set(key, { ...route, key, item });
      }
      return routes;
    };
    const routeSetCost = routes => {
      const values = [...routes.values()];
      let crossings = 0;
      let overlap = 0;
      let length = 0;
      let bends = 0;
      values.forEach(route => {
        bends += Math.max(0, route.points.length - 2);
        for (let index = 1; index < route.points.length; index++) {
          length += Math.abs(route.points[index].x - route.points[index - 1].x) +
            Math.abs(route.points[index].y - route.points[index - 1].y);
        }
      });
      for (let left = 0; left < values.length; left++) {
        for (let right = left + 1; right < values.length; right++) {
          for (let li = 1; li < values[left].points.length; li++) {
            for (let ri = 1; ri < values[right].points.length; ri++) {
              if (routeSegmentCrosses(
                values[left].points[li - 1],
                values[left].points[li],
                values[right].points[ri - 1],
                values[right].points[ri]
              )) crossings++;
              overlap += routeSegmentOverlap(
                values[left].points[li - 1],
                values[left].points[li],
                values[right].points[ri - 1],
                values[right].points[ri]
              );
            }
          }
        }
      }
      return crossings * 10000000 + overlap * 100000 + length + bends * 30;
    };
    const candidateOrders = [
      uniqueRelations,
      [...uniqueRelations].reverse(),
      [...uniqueRelations].sort((left, right) => directDistance(right) - directDistance(left)),
      [...uniqueRelations].sort((left, right) => directDistance(left) - directDistance(right)),
      [...uniqueRelations].sort((left, right) =>
        `${left.source}:${left.target}`.localeCompare(`${right.source}:${right.target}`)
      )
    ];
    const routes = candidateOrders
      .map(createRoutes)
      .sort((left, right) => routeSetCost(left) - routeSetCost(right))[0] || new Map();
    for (const [key, route] of routes) {
      routes.set(key, attachRouteToOutline(route, actorById.get(route.item.source), actorById.get(route.item.target)));
    }
    return routes;
  }

  function rectsOverlap(a, b, padding = 0) {
    return a.x < b.x + b.width + padding &&
      a.x + a.width + padding > b.x &&
      a.y < b.y + b.height + padding &&
      a.y + a.height + padding > b.y;
  }

  function labelBoxRouteDistance(box, route) {
    let distance = Infinity;
    for (let index = 1; index < route.points.length; index++) {
      const start = route.points[index - 1];
      const end = route.points[index];
      if (start.y === end.y) {
        const minX = Math.min(start.x, end.x);
        const maxX = Math.max(start.x, end.x);
        const dx = box.x > maxX ? box.x - maxX : minX > box.x + box.width ? minX - (box.x + box.width) : 0;
        const dy = start.y < box.y ? box.y - start.y : start.y > box.y + box.height ? start.y - (box.y + box.height) : 0;
        distance = Math.min(distance, Math.hypot(dx, dy));
      } else {
        const minY = Math.min(start.y, end.y);
        const maxY = Math.max(start.y, end.y);
        const dx = start.x < box.x ? box.x - start.x : start.x > box.x + box.width ? start.x - (box.x + box.width) : 0;
        const dy = box.y > maxY ? box.y - maxY : minY > box.y + box.height ? minY - (box.y + box.height) : 0;
        distance = Math.min(distance, Math.hypot(dx, dy));
      }
    }
    return distance;
  }

  function nearestPointOnRoute(point, route) {
    let nearest = route.points[0];
    let nearestDistance = Infinity;
    for (let index = 1; index < route.points.length; index++) {
      const start = route.points[index - 1];
      const end = route.points[index];
      const candidate = start.y === end.y
        ? { x: Math.max(Math.min(point.x, Math.max(start.x, end.x)), Math.min(start.x, end.x)), y: start.y }
        : { x: start.x, y: Math.max(Math.min(point.y, Math.max(start.y, end.y)), Math.min(start.y, end.y)) };
      const distance = Math.hypot(point.x - candidate.x, point.y - candidate.y);
      if (distance < nearestDistance) {
        nearest = candidate;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  function semanticLabelText(order, label, maxUnits = Infinity) {
    const prefix = order ? `${order} ` : "";
    if (!Number.isFinite(maxUnits) || textUnits(label) <= maxUnits) return `${prefix}${label}`.trim();
    let value = "";
    for (const character of [...label]) {
      if (value && textUnits(value + character) > maxUnits) break;
      value += character;
    }
    return `${prefix}${value}…`.trim();
  }

  function edgeLabelLayout(route, order, label, avoidBoxes = [], placedBoxes = [], allRoutes = [], ownerRouteKey = "") {
    const segments = route.points.slice(1).map((point, index) => {
      const start = route.points[index];
      const horizontal = start.y === point.y;
      return {
        start,
        end: point,
        horizontal,
        length: horizontal ? Math.abs(point.x - start.x) : Math.abs(point.y - start.y)
      };
    });
    const fullText = `${order ? `${order} ` : ""}${label}`.trim();
    const candidates = [];
    const rankedSegments = segments.slice().sort((a, b) => b.length - a.length);
    rankedSegments.forEach((segment, segmentIndex) => {
      const fractions = segment.length >= 180
        ? [0.5, 0.35, 0.65, 0.2, 0.8]
        : segment.length >= 70 ? [0.5, 0.3, 0.7] : [0.5];
      const modes = [
        { name: "full", textValue: semanticLabelText(order, label, 18), penalty: 0, compact: false },
        { name: "short", textValue: semanticLabelText(order, label, 4), penalty: 600, compact: false },
        { name: "order", textValue: order || "·", penalty: 4000, compact: true }
      ].filter((mode, index, items) => !items.slice(0, index).some(previous => previous.textValue === mode.textValue));
      for (const mode of modes) {
        const width = Math.min(252, Math.max(mode.compact ? 38 : 64, textUnits(mode.textValue) * 13 + 20));
        for (const [fractionIndex, fraction] of fractions.entries()) {
          if (segment.horizontal) {
            const x = segment.start.x + (segment.end.x - segment.start.x) * fraction;
            const offsets = mode.compact
              ? [-14, 34, -38, 58, -78, 96, -118, 136]
              : [-14, 34, -38, 58, -78, 96, -118, 136, -158, 176, -218, 238, -278, 298];
            for (const [offsetIndex, offset] of offsets.entries()) {
              candidates.push({
                x,
                y: segment.start.y + offset,
                width,
                textValue: mode.textValue,
                compact: mode.compact,
                labelMode: mode.name,
                modePenalty: mode.penalty,
                callout: offsetIndex >= 4,
                segmentIndex,
                fractionIndex,
                offsetIndex
              });
            }
          } else {
            const y = segment.start.y + (segment.end.y - segment.start.y) * fraction;
            const sideOffset = width / 2 + 12;
            const offsets = mode.compact
              ? [sideOffset, -sideOffset, sideOffset + 28, -sideOffset - 28, sideOffset + 70, -sideOffset - 70]
              : [
                sideOffset, -sideOffset, sideOffset + 28, -sideOffset - 28,
                sideOffset + 70, -sideOffset - 70, sideOffset + 120, -sideOffset - 120,
                sideOffset + 180, -sideOffset - 180
              ];
            for (const [offsetIndex, offset] of offsets.entries()) {
              candidates.push({
                x: segment.start.x + offset,
                y,
                width,
                textValue: mode.textValue,
                compact: mode.compact,
                labelMode: mode.name,
                modePenalty: mode.penalty,
                callout: offsetIndex >= 4,
                segmentIndex,
                fractionIndex,
                offsetIndex
              });
            }
          }
        }
      }
    });
    let best = null;
    for (const candidate of candidates) {
      const box = { x: candidate.x - candidate.width / 2, y: candidate.y - 18, width: candidate.width, height: 28 };
      if (avoidBoxes.some(actorBox => rectsOverlap(box, actorBox, 5))) continue;
      if (placedBoxes.some(labelBox => rectsOverlap(box, labelBox, 6))) continue;
      const ownerDistance = labelBoxRouteDistance(box, route);
      const nearestOtherDistance = Math.min(
        Infinity,
        ...allRoutes
          .filter(([routeKey]) => routeKey !== ownerRouteKey)
          .map(([, otherRoute]) => labelBoxRouteDistance(box, otherRoute))
      );
      const ambiguityPenalty = nearestOtherDistance + 4 < ownerDistance ? 12000 : 0;
      const distancePenalty = Math.max(0, ownerDistance - 24) ** 2 * 0.8;
      const score = candidate.segmentIndex * 14 +
        candidate.fractionIndex * 5 +
        candidate.offsetIndex * 3 +
        candidate.modePenalty +
        (candidate.callout ? 900 : 0) +
        distancePenalty +
        ambiguityPenalty;
      if (!best || score < best.score) best = { ...candidate, box, score, ownerDistance };
    }
    const chosen = best || {
      x: route.points[0].x,
      y: route.points[0].y,
      width: Math.min(252, Math.max(64, textUnits(fullText) * 13 + 20)),
      textValue: semanticLabelText(order, label, 18) || order || "·",
      compact: false,
      labelMode: "full",
      box: {
        x: route.points[0].x - Math.min(252, Math.max(64, textUnits(fullText) * 13 + 20)) / 2,
        y: route.points[0].y - 18,
        width: Math.min(252, Math.max(64, textUnits(fullText) * 13 + 20)),
        height: 28
      }
    };
    if (chosen.callout) chosen.leaderTo = nearestPointOnRoute({ x: chosen.x, y: chosen.y }, route);
    placedBoxes.push(chosen.box);
    return chosen;
  }

  function layoutSceneStep(scene, current) {
    const activeItems = current.actions.map(item => ({
      ...item,
      layer: "active",
      active: true,
      renderId: item.id,
      routeKey: relationRouteKey(item)
    }));
    const activeActorIds = new Set(activeItems.flatMap(item => [item.source, item.target]));
    const activeRouteKeys = new Set(activeItems.map(item => item.routeKey));
    const skeletonItems = [];
    const skeletonRouteItems = [];
    const seenSkeletonKeys = new Set();
    for (const [index, item] of (scene.links || []).entries()) {
      const routeKey = relationRouteKey(item);
      if (seenSkeletonKeys.has(routeKey)) continue;
      seenSkeletonKeys.add(routeKey);
      const skeletonItem = {
        ...item,
        layer: "context",
        active: false,
        renderId: `skeleton-${index}`,
        routeKey
      };
      skeletonRouteItems.push(skeletonItem);
      if (!activeRouteKeys.has(routeKey)) skeletonItems.push(skeletonItem);
    }

    // scene.links 始终作为完整、低对比度的结构骨架。当前动作单独作为
    // 一组共同寻路，避免为了复用某条背景路径而让多条活动线相互交叉；
    // 同一关系绘制时由当前动作覆盖背景样式。
    const skeletonRoutes = buildSceneRoutes(scene, skeletonRouteItems, scene.actors);
    const activeRoutes = buildSceneRoutes(scene, activeItems, scene.actors);
    const routes = new Map(skeletonRoutes);
    for (const item of activeItems) {
      const route = activeRoutes.get(item.routeKey);
      if (route) routes.set(item.routeKey, { ...route, key: item.routeKey, item });
    }

    const visibleRelations = [...skeletonItems, ...activeItems];
    const contextActorIds = new Set(scene.actors
      .map(item => item.id)
      .filter(id => !activeActorIds.has(id)));
    const visibleActors = scene.actors;
    const avoidBoxes = visibleActors.map(item => ({ x: item.x, y: item.y, width: item.w, height: item.h }));
    const placedBoxes = [];
    const routeEntries = activeItems
      .map(item => [item.routeKey, routes.get(item.routeKey)])
      .filter(([, route]) => Boolean(route));
    const labels = activeItems.map(item => {
      const route = routes.get(item.routeKey);
      if (!route) return null;
      const labelLayout = edgeLabelLayout(route, item.order, item.label, avoidBoxes, placedBoxes, routeEntries, item.routeKey);
      return { ...labelLayout, edgeKey: item.routeKey, routeKey: item.routeKey, item };
    }).filter(Boolean);
    const points = [
      ...visibleActors.flatMap(item => [
        { x: item.x, y: item.y },
        { x: item.x + item.w, y: item.y + item.h }
      ]),
      ...[...routes.values()].flatMap(item => item.points),
      ...labels.flatMap(item => [
        { x: item.box.x, y: item.box.y },
        { x: item.box.x + item.box.width, y: item.box.y + item.box.height }
      ])
    ];
    const rawBounds = points.length
      ? {
        minX: Math.min(...points.map(point => point.x)),
        minY: Math.min(...points.map(point => point.y)),
        maxX: Math.max(...points.map(point => point.x)),
        maxY: Math.max(...points.map(point => point.y))
      }
      : { minX: 0, minY: 0, maxX: VIEWBOX.width, maxY: VIEWBOX.height };
    const margin = 42;
    let bounds = {
      x: rawBounds.minX - margin,
      y: rawBounds.minY - margin,
      width: Math.max(480, rawBounds.maxX - rawBounds.minX + margin * 2),
      height: Math.max(300, rawBounds.maxY - rawBounds.minY + margin * 2)
    };
    const targetRatio = 1.72;
    if (bounds.width / bounds.height > 2.15) {
      const height = bounds.width / targetRatio;
      bounds = { ...bounds, y: bounds.y - (height - bounds.height) / 2, height };
    } else if (bounds.width / bounds.height < 0.82) {
      const width = bounds.height * targetRatio;
      bounds = { ...bounds, x: bounds.x - (width - bounds.width) / 2, width };
    }
    return {
      visibleRelations,
      routes,
      skeletonRoutes,
      labels,
      activeActorIds,
      contextActorIds,
      visibleActorIds: new Set(visibleActors.map(item => item.id)),
      bounds,
      fallback: false
    };
  }

  function textUnits(value) {
    return [...value].reduce((total, character) =>
      total + (/[\u2e80-\u9fff\uff00-\uffef]/.test(character) ? 1 : character === " " ? 0.35 : 0.58), 0);
  }

  function actorTextWidth(value, size) {
    return size * [...value].reduce((width, character) => width + (
      /[^\u0000-\u00ff]/u.test(character) ? 1 :
        /[MWmw]/.test(character) ? 0.84 : /[A-Z]/.test(character) ? 0.66 :
          character === " " ? 0.35 : 0.58
    ), 0);
  }

  function textRoom(item, top, bottom) {
    const center = item.x + item.w / 2;
    const [topLeft, topRight] = actorCrossSection(item, top);
    const [bottomLeft, bottomRight] = actorCrossSection(item, bottom);
    return 2 * Math.min(center - topLeft, topRight - center, center - bottomLeft, bottomRight - center) - 12;
  }

  function fitActorLines(value, baselines, item, fontSize) {
    const tokens = value.match(/[A-Za-z0-9]+(?:[._+:/-][A-Za-z0-9]+)*|\s+|./gu) || [];
    const lines = [];
    let index = 0;
    for (const y of baselines) {
      const room = textRoom(item, y - fontSize * 0.92, y + fontSize * 0.23);
      let line = "";
      while (index < tokens.length) {
        const next = (line + tokens[index]).trimEnd();
        if (actorTextWidth(next, fontSize) > room) break;
        line += tokens[index++];
      }
      if (!line.trim()) return null;
      lines.push(line.trim());
    }
    return index === tokens.length ? lines : null;
  }

  const actorTextLayouts = new WeakMap();

  function actorTextLayout(scene, item) {
    if (actorTextLayouts.has(item)) return actorTextLayouts.get(item);
    // Reserve space for the widest status so the title and summary stay still
    // as the learner steps through a scene.
    const stateText = scene.steps.map(step => step.state?.[item.id] || "").reduce((longest, value) =>
      actorTextWidth(value, 12) > actorTextWidth(longest, 12) ? value : longest, "");
    const titleSize = item.shape === "pipeline" ? 21 : 22;
    const statusWidth = Math.max(34, actorTextWidth(stateText, 12) + 16);
    const detailTop = {
      memory: item.h - 38,
      table: item.h - 30,
      queue: item.h - 36,
      device: item.h - 28,
      pipeline: 78
    }[item.shape] ?? item.h;

    function fit(titleCount, roleCount, bottom, showDetails) {
      const titleHeight = 25 + (titleCount - 1) * 24;
      const roleHeight = roleCount ? 20 + (roleCount - 1) * 17 : 0;
      const height = titleHeight + roleHeight + (stateText ? 24 : 0);
      const lastTop = bottom - height - 3;
      const idealTop = (bottom - height) / 2;
      const tops = [];
      for (let top = 4; top <= lastTop; top++) tops.push(top);
      tops.sort((a, b) => Math.abs(a - idealTop) - Math.abs(b - idealTop));
      for (const top of tops) {
        const titleY = item.y + top + 20;
        const roleY = item.y + top + titleHeight + 14;
        const statusY = item.y + top + titleHeight + roleHeight + 4;
        if (stateText && statusWidth > textRoom(item, statusY, statusY + 19)) continue;
        const title = fitActorLines(item.label, Array.from({ length: titleCount }, (_, i) => titleY + i * 24), item, titleSize);
        if (!title) continue;
        const role = fitActorLines(item.role, Array.from({ length: roleCount }, (_, i) => roleY + i * 17), item, 14);
        if (roleCount && !role) continue;
        return { title, titleY, role, roleY, statusY, showDetails };
      }
      return null;
    }

    const findLayout = () => {
      for (const roleCount of [1, 2, 3]) {
        for (const titleCount of [1, 2, 3]) {
          const layout = fit(titleCount, roleCount, detailTop, true) || fit(titleCount, roleCount, item.h, false);
          if (layout) return layout;
        }
      }
      return fit(1, 0, item.h, false) || fit(2, 0, item.h, false) || fit(3, 0, item.h, false);
    };
    const layout = findLayout();
    actorTextLayouts.set(item, layout);
    return layout;
  }

  function appendTextLines(textNode, lines, x, firstY, lineHeight) {
    lines.forEach((line, index) => {
      const tspan = svgElement("tspan", { x, y: firstY + index * lineHeight });
      tspan.textContent = line;
      textNode.append(tspan);
    });
  }

  function shapeMarkup(group, item, showDetails) {
    const { x, y, w, h, shape } = item;
    if (shape === "state") {
      group.append(svgElement("ellipse", { cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2, class: "process-actor-shape" }));
      return;
    }
    if (shape === "diamond" || shape === "decision") {
      const taper = h * (shape === "decision" ? DECISION_TAPER : 0.5);
      const points = [
        [x + w / 2, y], [x + w, y + taper], [x + w, y + h - taper],
        [x + w / 2, y + h], [x, y + h - taper], [x, y + taper]
      ];
      group.append(svgElement("polygon", { points: points.map(point => point.join(",")).join(" "), class: "process-actor-shape" }));
      return;
    }
    if (shape === "file") {
      group.append(svgElement("path", { d: `M ${x} ${y} H ${x + w - 34} L ${x + w} ${y + 34} V ${y + h} H ${x} Z M ${x + w - 34} ${y} V ${y + 34} H ${x + w}`, class: "process-actor-shape" }));
      return;
    }
    if (shape === "device") {
      group.append(svgElement("rect", { x, y, width: w, height: h, rx: 18, class: "process-actor-shape" }));
      if (showDetails) group.append(svgElement("path", { d: `M ${x + 28} ${y + h - 28} H ${x + w - 28}`, class: "process-actor-detail" }));
      return;
    }
    const radius = actorCornerRadius(item);
    if (shape === "memory") {
      group.append(svgElement("rect", { x: x + 8, y: y + 8, width: w, height: h, rx: radius, class: "process-actor-back" }));
    }
    group.append(svgElement("rect", { x, y, width: w, height: h, rx: radius, class: "process-actor-shape" }));
    if (!showDetails) return;
    if (shape === "memory") {
      group.append(svgElement("path", { d: `M ${x + 22} ${y + h - 24} H ${x + w - 22} M ${x + 22} ${y + h - 38} H ${x + w - 22}`, class: "process-actor-detail" }));
    }
    if (shape === "table") {
      const footerY = y + h - 30;
      group.append(svgElement("path", { d: `M ${x} ${footerY} H ${x + w} M ${x + w / 3} ${footerY} V ${y + h}`, class: "process-actor-detail" }));
    }
    if (shape === "queue") {
      const cellY = y + h - 36;
      for (let i = 0; i < 4; i++) group.append(svgElement("rect", { x: x + 20 + i * ((w - 40) / 4), y: cellY, width: (w - 52) / 4, height: 20, rx: 3, class: "process-queue-cell" }));
    }
    if (shape === "pipeline") {
      for (let i = 0; i < 3; i++) {
        const lineY = y + 78 + i * ((h - 94) / 2);
        group.append(svgElement("line", { x1: x + 16, y1: lineY, x2: x + w - 16, y2: lineY, class: "process-actor-detail" }));
      }
    }
  }

  function drawActor(svg, item, active, stateText, layout, inContext = false) {
    const context = item.context || inContext;
    const group = svgElement("g", {
      class: `process-actor shape-${item.shape}${active ? " is-active" : ""}${context ? " is-context" : ""}${!active && !context ? " is-distant" : ""}`,
      "data-actor-id": item.id,
      tabindex: "0",
      role: "button",
      "aria-label": `${item.label}：${item.role}`
    });
    shapeMarkup(group, item, layout?.showDetails);
    const tooltip = svgElement("title");
    tooltip.textContent = `${item.label}：${item.role}${stateText ? `。${stateText}` : ""}`;
    group.append(tooltip);
    const centerX = item.x + item.w / 2;
    if (layout?.title) {
      const title = svgElement("text", { x: centerX, y: layout.titleY, class: "process-actor-title", "text-anchor": "middle" });
      appendTextLines(title, layout.title, centerX, layout.titleY, 24);
      group.append(title);
    }
    if (layout?.role) {
      const role = svgElement("text", { x: centerX, y: layout.roleY, class: "process-actor-role", "text-anchor": "middle" });
      appendTextLines(role, layout.role, centerX, layout.roleY, 17);
      group.append(role);
    }
    if (stateText && layout) {
      const badge = svgElement("g", { class: "process-state-badge" });
      const width = Math.max(34, actorTextWidth(stateText, 12) + 16);
      badge.append(svgElement("rect", { x: centerX - width / 2, y: layout.statusY, width, height: 19, rx: 9 }));
      const text = svgElement("text", { x: centerX, y: layout.statusY + 14, "text-anchor": "middle" });
      text.textContent = stateText;
      badge.append(text);
      group.append(badge);
    }
    group.addEventListener("click", () => selectActor(item.id));
    group.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectActor(item.id);
      }
    });
    svg.append(group);
  }

  const ACTIVE_MARKER_KIND = Object.freeze({
    data: "data",
    io: "data",
    address: "address",
    lookup: "lookup",
    control: "control",
    block: "block",
    status: "status",
    state: "state",
    feedback: "feedback"
  });

  function addArrowMarker(defs, id, className, size = 7) {
    const marker = svgElement("marker", {
      id,
      viewBox: "0 0 10 10",
      refX: "9",
      refY: "5",
      markerWidth: size,
      markerHeight: size,
      orient: "auto-start-reverse"
    });
    marker.append(svgElement("path", { d: "M 0 0 L 10 5 L 0 10 z", class: className }));
    defs.append(marker);
  }

  function markerFor(item, active) {
    if (!active) return "url(#process-arrow-muted)";
    const markerKind = ACTIVE_MARKER_KIND[item.kind] || "data";
    return `url(#process-arrow-${markerKind})`;
  }

  function drawEdge(svg, item, route) {
    if (!route) return;
    const active = item.layer === "active" || item.active;
    const group = svgElement("g", {
      class: `process-edge-group kind-${item.kind || "data"}${active ? " is-active" : " is-context"}`,
      "data-edge-id": item.renderId || item.id || relationRouteKey(item),
      "data-source": item.source,
      "data-target": item.target,
      "data-layer": active ? "active" : "context"
    });
    const title = svgElement("title");
    title.textContent = `${KIND_LABELS[item.kind] || "连接"}：${item.label}`;
    group.append(title);
    group.append(svgElement("path", {
      d: route.d,
      class: "process-edge",
      "marker-end": markerFor(item, active)
    }));
    svg.append(group);
  }

  function drawEdgeLabel(svg, layout) {
    const item = layout.item;
    const labelGroup = svgElement("g", {
      class: `process-edge-label kind-${item.kind || "data"}${layout.compact ? " is-compact" : ""}${layout.callout ? " is-callout" : ""}`,
      "data-edge-label": item.renderId || item.id || relationRouteKey(item)
    });
    const title = svgElement("title");
    title.textContent = `${item.order ? `${item.order} ` : ""}${item.label}`;
    labelGroup.append(title);
    if (layout.callout && layout.leaderTo) {
      const dx = layout.leaderTo.x - layout.x;
      const dy = layout.leaderTo.y - layout.y;
      const scale = Math.max(
        Math.abs(dx) / Math.max(1, layout.width / 2),
        Math.abs(dy) / 14,
        1
      );
      labelGroup.append(svgElement("line", {
        x1: layout.x + dx / scale,
        y1: layout.y + dy / scale,
        x2: layout.leaderTo.x,
        y2: layout.leaderTo.y,
        class: "process-label-leader"
      }));
    }
    labelGroup.append(svgElement("rect", {
      x: layout.x - layout.width / 2,
      y: layout.y - 18,
      width: layout.width,
      height: 28,
      rx: 8
    }));
    const text = svgElement("text", { x: layout.x, y: layout.y + 2, "text-anchor": "middle" });
    text.textContent = layout.textValue;
    labelGroup.append(text);
    svg.append(labelGroup);
  }

  function makeSvg(scene, current) {
    const layout = layoutSceneStep(scene, current);
    baseViewport = layout.bounds;
    const box = viewportBox();
    const svg = svgElement("svg", {
      viewBox: `${box.x} ${box.y} ${box.width} ${box.height}`,
      role: "img",
      "aria-label": `${scene.title}，当前为${current.title}`
    });
    svg.style.setProperty("--process-context-actor-opacity", String(CONTEXT_VISUAL_POLICY.actorOpacity));
    svg.style.setProperty("--process-context-edge-opacity", String(CONTEXT_VISUAL_POLICY.edgeOpacity));
    svg.style.setProperty("--process-related-edge-opacity", String(CONTEXT_VISUAL_POLICY.relatedEdgeOpacity));
    svg.style.setProperty("--process-active-opacity", String(CONTEXT_VISUAL_POLICY.activeOpacity));
    svg.style.setProperty("--process-context-edge-width", String(CONTEXT_VISUAL_POLICY.contextEdgeWidth));
    svg.style.setProperty("--process-active-edge-width", String(CONTEXT_VISUAL_POLICY.activeEdgeWidth));
    const defs = svgElement("defs");
    addArrowMarker(defs, "process-arrow-muted", "process-arrow-muted", 6);
    for (const kind of ["data", "control", "block", "status", "state", "address", "lookup", "feedback"]) {
      addArrowMarker(defs, `process-arrow-${kind}`, `process-arrow-${kind}`, 7);
    }
    svg.append(defs);

    layout.visibleRelations.forEach(item => drawEdge(svg, item, layout.routes.get(item.routeKey)));
    scene.actors.filter(item => layout.visibleActorIds.has(item.id)).forEach(item => drawActor(
      svg,
      item,
      layout.activeActorIds.has(item.id),
      current.state?.[item.id] || "",
      actorTextLayout(scene, item),
      layout.contextActorIds.has(item.id)
    ));
    layout.labels.forEach(item => drawEdgeLabel(svg, item));
    bindCanvasNavigation(svg);
    return svg;
  }

  function stopPlayback() {
    if (playTimer) clearInterval(playTimer);
    playTimer = null;
    if (refs?.play) refs.play.textContent = "▶ 播放";
  }

  function selectActor(actorId) {
    if (suppressActorClick) {
      suppressActorClick = false;
      return;
    }
    if (!refs || !currentScene) return;
    refs.canvas.querySelectorAll(".process-actor").forEach(node => node.classList.toggle("is-selected", node.dataset.actorId === actorId));
    const item = currentScene.actors.find(actorItem => actorItem.id === actorId);
    if (!item) return;
    const current = activeSteps()[currentStep];
    const stepRelations = (current?.actions || []).filter((edge, index, items) =>
      (edge.source === actorId || edge.target === actorId) &&
      items.findIndex(candidate => relationRouteKey(candidate) === relationRouteKey(edge)) === index
    );
    const structureRelations = (currentScene.links || []).filter((edge, index, items) =>
      (edge.source === actorId || edge.target === actorId) &&
      items.findIndex(candidate => relationRouteKey(candidate) === relationRouteKey(edge)) === index
    );
    refs.canvas.querySelectorAll(".process-edge-group").forEach(edge => {
      const related = edge.dataset.source === actorId || edge.dataset.target === actorId;
      edge.classList.toggle("is-related", related);
    });
    const relationSummary = edges => edges
      .map(edge => `${edge.source === actorId ? "输出" : "输入"}“${edge.label}”`)
      .join("；");
    refs.outcome.textContent = `${item.label}：${item.role}。` +
      `本步关系：${relationSummary(stepRelations) || "本步未参与"}。` +
      `整体结构连接：${relationSummary(structureRelations) || "无静态直连"}`;
  }

  function normalizeSceneSearch(text) {
    return text.normalize("NFKC").toLowerCase().replace(/[\p{White_Space}\p{Punctuation}]/gu, "");
  }

  function renderSubjectTabs() {
    refs.subjectTabs.replaceChildren(...[ALL_SUBJECTS, ...SCENE_SUBJECTS].map(subject => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.subject = subject;
      button.textContent = subject;
      button.onclick = () => {
        pickerSubject = subject;
        renderScenePicker();
      };
      return button;
    }));
  }

  function createSceneOption(scene) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "process-scene-option";
    const title = document.createElement("strong");
    title.textContent = scene.title;
    const topic = document.createElement("small");
    topic.textContent = scene.id === currentScene.id ? `${scene.family} · 当前场景` : scene.family;
    if (scene.id === currentScene.id) button.setAttribute("aria-current", "true");
    button.append(title, topic);
    button.onclick = () => {
      refs.picker.close();
      if (scene.id !== currentScene.id) setScene(scene.id);
    };
    return button;
  }

  function renderScenePicker() {
    for (const button of refs.subjectTabs.children) {
      button.setAttribute("aria-pressed", String(button.dataset.subject === pickerSubject));
    }
    const terms = refs.pickerSearch.value.normalize("NFKC").split(/\s+/u).map(normalizeSceneSearch).filter(Boolean);
    const matches = SCENES.filter(scene =>
      (pickerSubject === ALL_SUBJECTS || pickerSubject === scene.subject) &&
      terms.every(term => sceneSearchText.get(scene.id).includes(term))
    );
    const groups = [];
    for (const subject of SCENE_SUBJECTS) {
      const scenes = matches.filter(scene => scene.subject === subject);
      if (!scenes.length) continue;
      const group = document.createElement("section");
      group.className = "process-scene-group";
      const heading = document.createElement("h3");
      heading.textContent = subject;
      group.append(heading, ...scenes.map(createSceneOption));
      groups.push(group);
    }
    refs.pickerResults.replaceChildren(...groups);
    refs.pickerResults.scrollTop = 0;
    refs.sceneCount.textContent = matches.length
      ? `${matches.length} 个场景`
      : "没有匹配的场景。试试其他关键词或切换科目。";
  }

  function openScenePicker() {
    stopPlayback();
    pickerSubject = ALL_SUBJECTS;
    refs.pickerSearch.value = "";
    renderScenePicker();
    refs.picker.showModal();
    refs.pickerSearch.focus();
  }

  function renderKnowledgeLinks(scene) {
    refs.knowledgeLinks.replaceChildren(...scene.knowledgeCardIds.map(cardId => {
      const button = document.createElement("button");
      button.type = "button";
      const title = global.getKnowledgeCardTitle?.(cardId);
      const label = document.createElement("span");
      label.textContent = title || "查看知识卡";
      const reference = document.createElement("small");
      reference.textContent = cardId;
      button.append(label, reference);
      button.dataset.cardId = cardId;
      button.onclick = () => document.dispatchEvent(new CustomEvent("mechanism-process-open-card", { detail: { cardId } }));
      return button;
    }));
  }

  function renderScenarioTabs(scene) {
    const scenarios = scene.scenarios || [];
    refs.scenarioTabs.hidden = scenarios.length < 2;
    const buttons = scenarios.map((item, index) => {
      const button = document.createElement("button");
      const selected = item.id === currentScenarioId;
      button.type = "button";
      button.role = "tab";
      button.classList.toggle("active", selected);
      button.setAttribute("aria-selected", String(selected));
      button.setAttribute("aria-label", `${item.label}：${item.condition}`);
      button.title = item.condition;
      button.tabIndex = selected ? 0 : -1;
      const label = document.createElement("b");
      const condition = document.createElement("span");
      label.textContent = item.label;
      condition.textContent = item.condition;
      button.append(label, condition);
      button.onclick = () => {
        stopPlayback();
        currentScenarioId = item.id;
        currentStep = 0;
        resetViewport();
        render();
      };
      button.onkeydown = event => {
        let targetIndex = index;
        if (event.key === "ArrowRight") targetIndex = (index + 1) % scenarios.length;
        else if (event.key === "ArrowLeft") targetIndex = (index - 1 + scenarios.length) % scenarios.length;
        else if (event.key === "Home") targetIndex = 0;
        else if (event.key === "End") targetIndex = scenarios.length - 1;
        else return;
        event.preventDefault();
        buttons[targetIndex].focus();
        buttons[targetIndex].click();
      };
      return button;
    });
    refs.scenarioTabs.replaceChildren(...buttons);
  }

  function renderStepTrack(scene) {
    const steps = activeSteps(scene);
    const buttons = steps.map((item, index) => {
      const button = document.createElement("button");
      const selected = index === currentStep;
      button.type = "button";
      button.role = "tab";
      button.setAttribute("aria-selected", String(selected));
      button.classList.toggle("active", selected);
      button.tabIndex = selected ? 0 : -1;
      const number = document.createElement("b");
      const label = document.createElement("span");
      number.textContent = index + 1;
      label.textContent = item.title;
      button.append(number, label);
      button.onclick = () => {
        stopPlayback();
        currentStep = index;
        resetViewport();
        render();
      };
      button.onkeydown = event => {
        let targetIndex = index;
        if (event.key === "ArrowRight") targetIndex = (index + 1) % steps.length;
        else if (event.key === "ArrowLeft") targetIndex = (index - 1 + steps.length) % steps.length;
        else if (event.key === "Home") targetIndex = 0;
        else if (event.key === "End") targetIndex = steps.length - 1;
        else return;
        event.preventDefault();
        buttons[targetIndex].focus();
        buttons[targetIndex].click();
      };
      return button;
    });
    refs.stepTrack.replaceChildren(...buttons);
  }

  function renderActions(current) {
    refs.actionList.replaceChildren(...current.actions.map(item => {
      const row = document.createElement("li");
      const order = document.createElement("b");
      const body = document.createElement("span");
      const source = currentScene.actors.find(actorItem => actorItem.id === item.source)?.label || item.source;
      const target = currentScene.actors.find(actorItem => actorItem.id === item.target)?.label || item.target;
      order.textContent = item.order;
      body.textContent = `${source} → ${target}：${item.label}${item.parallelGroup ? `（并行组 ${item.parallelGroup}）` : ""}`;
      row.append(order, body);
      return row;
    }));
  }

  function syncUrl() {
    const url = new URL(location.href);
    url.searchParams.set("view", "processes");
    url.searchParams.set("process", currentScene.id);
    if (currentScenarioId) url.searchParams.set("mode", currentScenarioId);
    else url.searchParams.delete("mode");
    url.searchParams.set("step", String(currentStep + 1));
    if (location.protocol !== "file:") history.replaceState(null, "", url);
  }

  function render() {
    if (!refs || !currentScene) return;
    const steps = activeSteps(currentScene);
    currentStep = Math.max(0, Math.min(steps.length - 1, currentStep));
    const current = steps[currentStep];
    if (!current) return;
    refs.sceneLocation.textContent = `${currentScene.subject} / ${currentScene.family}`;
    refs.priority.textContent = currentScene.priority;
    refs.kicker.textContent = currentScene.kicker;
    refs.title.textContent = currentScene.title;
    refs.subtitle.textContent = currentScene.subtitle;
    renderScenarioTabs(currentScene);
    renderStepTrack(currentScene);
    refs.canvas.replaceChildren(makeSvg(currentScene, current), refs.zoomControls);
    applyViewport();
    refs.stepBadge.textContent = `步骤 ${currentStep + 1}`;
    refs.stepIndex.textContent = `${currentStep + 1} / ${steps.length}`;
    refs.stepTitle.textContent = current.title;
    refs.stepSummary.textContent = current.summary;
    refs.outcome.textContent = current.outcome;
    refs.prev.disabled = currentStep === 0;
    refs.next.disabled = currentStep === steps.length - 1;
    renderActions(current);
    renderKnowledgeLinks(currentScene);
    syncUrl();
  }

  function setScene(sceneId, stepIndex = 0, scenarioId = "") {
    const target = SCENES_BY_ID.get(sceneId) || SCENES[0];
    currentScene = target;
    chooseScenario(target, scenarioId);
    const steps = activeSteps(target);
    const safeStep = Number.isFinite(stepIndex) && Number.isInteger(stepIndex) ? stepIndex : 0;
    currentStep = Math.max(0, Math.min(steps.length - 1, safeStep));
    stopPlayback();
    resetViewport();
    if (refs?.picker.open) renderScenePicker();
    render();
  }

  function mount() {
    if (mounted) {
      const url = new URL(location.href);
      const rawStep = Number(url.searchParams.get("step") || "1");
      const requestedStep = Number.isFinite(rawStep) && Number.isInteger(rawStep) && rawStep >= 1 ? rawStep - 1 : 0;
      setScene(url.searchParams.get("process") || currentScene?.id, requestedStep, url.searchParams.get("mode") || "");
      return;
    }
    refs = {
      subjectTabs: document.getElementById("processSubjectTabs"),
      sceneLocation: document.getElementById("processSceneLocation"),
      picker: document.getElementById("processPicker"),
      pickerOpen: document.getElementById("processPickerOpen"),
      pickerClose: document.getElementById("processPickerClose"),
      pickerSearch: document.getElementById("processPickerSearch"),
      pickerResults: document.getElementById("processPickerResults"),
      sceneCount: document.getElementById("processSceneCount"),
      priority: document.getElementById("processPriorityBadge"),
      kicker: document.getElementById("processSceneKicker"),
      title: document.getElementById("processSceneTitle"),
      subtitle: document.getElementById("processSceneSubtitle"),
      scenarioTabs: document.getElementById("processScenarioTabs"),
      stepTrack: document.getElementById("processStepTrack"),
      canvas: document.getElementById("processCanvas"),
      zoomControls: document.querySelector("#processCanvas .process-zoom-controls"),
      zoomOut: document.getElementById("processZoomOut"),
      zoomFit: document.getElementById("processZoomFit"),
      zoomValue: document.getElementById("processZoomValue"),
      zoomIn: document.getElementById("processZoomIn"),
      prev: document.getElementById("processPrev"),
      play: document.getElementById("processPlay"),
      next: document.getElementById("processNext"),
      reset: document.getElementById("processReset"),
      stepIndex: document.getElementById("processStepIndex"),
      stepBadge: document.getElementById("processStepBadge"),
      stepTitle: document.getElementById("processStepTitle"),
      stepSummary: document.getElementById("processStepSummary"),
      actionList: document.getElementById("processActionList"),
      outcome: document.getElementById("processOutcome"),
      knowledgeLinks: document.getElementById("processKnowledgeLinks")
    };
    if (Object.values(refs).some(value => !value)) throw new Error("机制过程页面缺少必要挂载节点");
    refs.pickerOpen.addEventListener("click", openScenePicker);
    refs.pickerClose.addEventListener("click", () => refs.picker.close());
    refs.pickerSearch.addEventListener("input", renderScenePicker);
    refs.pickerSearch.addEventListener("keydown", event => {
      if (event.isComposing) return;
      const choices = refs.pickerResults.querySelectorAll("button");
      const first = choices[0];
      if (event.key === "ArrowDown" && first) {
        event.preventDefault();
        first.focus();
      } else if (event.key === "Enter" && choices.length === 1) {
        event.preventDefault();
        first.click();
      }
    });
    refs.zoomOut.addEventListener("click", () => setZoom(zoomLevel - 0.14));
    refs.zoomFit.addEventListener("click", resetViewport);
    refs.zoomIn.addEventListener("click", () => setZoom(zoomLevel + 0.14));
    refs.prev.addEventListener("click", () => {
      stopPlayback();
      if (currentStep > 0) currentStep--;
      resetViewport();
      render();
    });
    refs.next.addEventListener("click", () => {
      stopPlayback();
      if (currentStep < activeSteps().length - 1) currentStep++;
      resetViewport();
      render();
    });
    refs.reset.addEventListener("click", () => {
      stopPlayback();
      currentStep = 0;
      resetViewport();
      render();
    });
    refs.play.addEventListener("click", () => {
      if (playTimer) {
        stopPlayback();
        return;
      }
      refs.play.textContent = "■ 暂停";
      playTimer = setInterval(() => {
        currentStep = currentStep >= activeSteps().length - 1 ? 0 : currentStep + 1;
        resetViewport();
        render();
      }, 2400);
    });
    const url = new URL(location.href);
    const requested = url.searchParams.get("process");
    const requestedScenario = url.searchParams.get("mode") || "";
    const rawStep = Number(url.searchParams.get("step") || "1");
    const requestedStep = Number.isFinite(rawStep) && Number.isInteger(rawStep) && rawStep >= 1 ? rawStep - 1 : 0;
    currentScene = SCENES_BY_ID.get(requested) || SCENES[0];
    chooseScenario(currentScene, requestedScenario);
    currentStep = Math.min(requestedStep, activeSteps().length - 1);
    mounted = true;
    renderSubjectTabs();
    render();
    refs.pickerOpen.disabled = false;
    window.addEventListener("popstate", () => {
      const stateUrl = new URL(location.href);
      if (stateUrl.searchParams.get("view") !== "processes") return;
      const stateRawStep = Number(stateUrl.searchParams.get("step") || "1");
      const stateStep = Number.isFinite(stateRawStep) && Number.isInteger(stateRawStep) && stateRawStep >= 1 ? stateRawStep - 1 : 0;
      setScene(stateUrl.searchParams.get("process") || currentScene.id, stateStep, stateUrl.searchParams.get("mode") || "");
    });
  }

  global.MechanismProcesses = Object.freeze({
    VIEWBOX,
    SCENES,
    SCENES_BY_ID,
    KIND_LABELS,
    CONTEXT_VISUAL_POLICY,
    routePath,
    buildSceneRoutes,
    edgeLabelLayout,
    layoutSceneStep,
    actorCrossSection,
    actorTextLayout,
    mount,
    setScene,
    pause() {
      stopPlayback();
      if (refs?.picker.open) refs.picker.close();
    }
  });
})(window);

;window.StudyDeskLoading?.confirmScript("assets/processes/mechanism-processes.js");
