(() => {
  "use strict";

  const stage = document.getElementById("hardwareStage");
  const host = document.getElementById("hardwareSceneHost");
  if (!stage || !host) return;

  const workspace = document.getElementById("hardwareWorkspace");
  const backButton = document.getElementById("hardwareBack");
  const resetButton = document.getElementById("hardwareReset");
  const fullscreenButton = document.getElementById("hardwareFullscreen");
  const fullscreenControls = document.getElementById("hardwareFullscreenControls");
  const fullscreenBackButton = document.getElementById("hardwareFullscreenBack");
  const fullscreenMechanismButton = document.getElementById("hardwareFullscreenMechanism");
  const fullscreenExitButton = document.getElementById("hardwareFullscreenExit");
  const fullscreenClearButton = document.getElementById("hardwareFullscreenClear");
  const enterButton = document.getElementById("hardwareEnter");
  const breadcrumb = document.getElementById("hardwareBreadcrumb");
  const perspectiveTabs = document.getElementById("hardwarePerspectiveTabs");
  const levelBadge = document.getElementById("hardwareLevelBadge");
  const zoomLabel = document.getElementById("hardwareZoomLabel");
  const canvasKicker = document.getElementById("hardwareCanvasKicker");
  const canvasTitle = document.getElementById("hardwareCanvasTitle");
  const canvasHint = document.getElementById("hardwareCanvasHint");
  const loadStatus = document.getElementById("hardwareLoadStatus");
  const sceneModes = document.getElementById("hardwareSceneModes");
  const mechanismHost = document.getElementById("hardwareMechanismHost");
  const detailType = document.getElementById("hardwareDetailType");
  const detailCode = document.getElementById("hardwareDetailCode");
  const detailName = document.getElementById("hardwareDetailName");
  const detailSummary = document.getElementById("hardwareDetailSummary");
  const detailUpstream = document.getElementById("hardwareDetailUpstream");
  const detailFlowCurrent = document.getElementById("hardwareDetailFlowCurrent");
  const detailDownstream = document.getElementById("hardwareDetailDownstream");
  const detailPosition = document.getElementById("hardwareDetailPosition");
  const detailOperation = document.getElementById("hardwareDetailOperation");
  const detailConnections = document.getElementById("hardwareDetailConnections");
  const detailConnectionCount = document.getElementById("hardwareDetailConnectionCount");
  const detailFeatures = document.getElementById("hardwareDetailFeatures");
  const detailHint = document.getElementById("hardwareDetailHint");
  const detailPanel = workspace?.querySelector(".hardware-detail");
  const legend = document.getElementById("hardwareLegend");
  const camera = stage.querySelector(".hardware-camera");
  const zoomOutButton = document.getElementById("hardwareZoomOut");
  const zoomInButton = document.getElementById("hardwareZoomIn");
  const fitViewButton = document.getElementById("hardwareFitView");
  const zoomPercent = document.getElementById("hardwareZoomPercent");
  const query = new URLSearchParams(window.location.search);

  const graphContracts = window.HardwareGraphContracts;
  const release = window.StudyDeskRelease;
  const atlas = release?.atlas;
  const atlases = [
    window.ComputerOrganizationHardwareAtlas,
    window.OperatingSystemHardwareAtlas
  ].filter(Boolean);
  const mechanismRegistry = window.HardwareMechanismRegistry;
  const SCENES = Object.assign(Object.create(null), ...(atlas ? [atlas.structures] : atlases.map(item => item.scenes || {})));
  const ROOT_SCENES = atlas?.roots || [...new Set(atlases.flatMap(item => item.rootSceneIds || []))];
  const GRAPH_SCENE_IDS = Object.fromEntries(Object.keys(SCENES).map(id => [id, id]));
  const graphSceneFor = sceneId => {
    const id = GRAPH_SCENE_IDS[sceneId];
    return (atlas ? SCENES[id] : graphContracts?.scenes?.[id]) || null;
  };

  if (!graphContracts || !ROOT_SCENES.length || !Object.keys(SCENES).length) {
    host.innerHTML = '<p class="hw-contract-error">硬件结构场景数据未加载。</p>';
    return;
  }

  const escapeMarkup = value => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

  const markerKinds = [
    "data",
    "control",
    "status",
    "address",
    "translation",
    "page",
    "device",
    "interconnect"
  ];

  function graphPath(points) {
    return points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
  }

  function graphEdgeLayer(scene) {
    if (!scene || !graphContracts?.routeEdge) {
      return '<p class="hw-contract-error">结构契约未加载，无法生成端口绑定连线。</p>';
    }
    const edgeMarkup = [];
    const labelMarkup = [];
    for (const edge of scene.edges) {
      const points = graphContracts.routeEdge(scene, edge);
      if (!points) continue;
      const labelPoint = graphContracts.labelPoint(points, edge.labelOffset || 0);
      const markerStart = edge.direction === "bidirectional"
        ? ` marker-start="url(#hw-arrow-${escapeMarkup(edge.kind)}-start)"`
        : "";
      edgeMarkup.push(`
        <path
          class="hw-semantic-edge hw-semantic-${escapeMarkup(edge.kind)}"
          data-edge-id="${escapeMarkup(edge.id)}"
          data-edge-priority="${escapeMarkup(edge.visualPriority || 1)}"
          data-knowledge-role="${escapeMarkup(edge.knowledgeRole || "core")}"
          data-edge-source="${escapeMarkup(`${edge.source.nodeId}.${edge.source.portId}`)}"
          data-edge-target="${escapeMarkup(`${edge.target.nodeId}.${edge.target.portId}`)}"
          ${markerStart}
          marker-end="url(#hw-arrow-${escapeMarkup(edge.kind)})"
          d="${graphPath(points)}"></path>`);
      labelMarkup.push(`
        <span class="hw-semantic-label hw-semantic-label-${escapeMarkup(edge.kind)}"
          data-edge-label-for="${escapeMarkup(edge.id)}"
          data-knowledge-role="${escapeMarkup(edge.knowledgeRole || "core")}"
          style="--x:${labelPoint.x}px;--y:${labelPoint.y}px"
          data-tooltip="${escapeMarkup(edge.description)}">${escapeMarkup(edge.shortLabel)}</span>`);
    }
    return `
      <svg class="hw-semantic-edges" viewBox="0 0 ${scene.viewport.width} ${scene.viewport.height}" aria-hidden="true">
        <defs>
          ${markerKinds.map(kind => `
            <marker id="hw-arrow-${kind}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0 0 L8 4 L0 8 Z"></path>
            </marker>
            <marker id="hw-arrow-${kind}-start" markerWidth="8" markerHeight="8" refX="1" refY="4" orient="auto">
              <path d="M8 0 L0 4 L8 8 Z"></path>
            </marker>`).join("")}
        </defs>
        ${edgeMarkup.join("")}
      </svg>
      ${labelMarkup.join("")}`;
  }

  function graphPortLayer(scene) {
    if (!scene || !graphContracts?.portPoint) return "";
    return scene.nodes.flatMap(graphNode =>
      (graphNode.ports || []).map(port => {
        const point = graphContracts.portPoint(scene, { nodeId: graphNode.id, portId: port.id });
        return `
          <span class="hw-port-marker hw-port-${escapeMarkup(port.kind)}"
            data-port-ref="${escapeMarkup(`${graphNode.id}.${port.id}`)}"
            data-knowledge-role="${escapeMarkup(graphNode.knowledgeRole || "core")}"
            style="--x:${point.x}px;--y:${point.y}px"
            aria-hidden="true"></span>`;
      })
    ).join("");
  }

  function graphZoneLayer(scene) {
    return (scene?.zones || []).map(zone => `
      <div class="hw-graph-zone"
        data-zone-id="${escapeMarkup(zone.id)}"
        style="--x:${zone.layout.x}px;--y:${zone.layout.y}px;--w:${zone.layout.width}px;--h:${zone.layout.height}px"
        aria-hidden="true">
        <span>${escapeMarkup(zone.title)}</span>
      </div>
    `).join("");
  }

  function nodeMarkup(graphNode) {
    const { x, y, width, height } = graphNode.layout;
    return `
      <button type="button"
        class="hw-card-node hw-contract-node hw-contract-${escapeMarkup(graphNode.kind)} ${height <= 160 ? "hw-node-compact" : ""}"
        style="--x:${x}px;--y:${y}px;--w:${width}px;--h:${height}px"
        data-hw-node="${escapeMarkup(graphNode.id)}"
        data-knowledge-role="${escapeMarkup(graphNode.knowledgeRole || "core")}"
        data-focus-x="${x + width / 2}"
        data-focus-y="${y + height / 2}"
        aria-pressed="false">
        <span class="hw-node-kicker">${escapeMarkup(graphNode.typeLabel)}</span>
        <strong>${escapeMarkup(graphNode.title)}</strong>
        <small>${escapeMarkup(graphNode.summary)}</small>
        ${graphNode.knowledgeRole === "context" ? '<i class="hw-context-badge">结构上下文</i>' : ""}
        ${graphNode.childSceneId ? '<em>双击下钻 <b aria-hidden="true">↗</b></em>' : ""}
      </button>`;
  }

  function contractScene(sceneId) {
    const scene = graphSceneFor(sceneId);
    if (!scene) return '<p class="hw-contract-error">未找到当前硬件场景。</p>';
    return `
      <section class="hardware-scene hw-contract-scene"
        data-scene-layer="${escapeMarkup(sceneId)}"
        data-graph-contract="${escapeMarkup(scene.id)}">
        <div class="hw-scene-frame"><span>${escapeMarkup(scene.title)}</span></div>
        ${graphZoneLayer(scene)}
        ${graphEdgeLayer(scene)}
        ${scene.nodes.map(nodeMarkup).join("")}
        ${graphPortLayer(scene)}
      </section>`;
  }

  function sceneNode(scene, nodeId) {
    return scene?.nodes?.find(item => item.id === nodeId) || null;
  }

  function sceneMeta(scene) {
    return scene.navigation || {};
  }

  const state = {
    rootScene: ROOT_SCENES[0],
    scene: ROOT_SCENES[0],
    selectedNode: sceneMeta(SCENES[ROOT_SCENES[0]]).defaultNodeId,
    viewMode: "structure",
    mechanismSelection: null,
    history: [],
    transitionToken: 0
  };
  let isFullWindow = false;

  let activeMechanismRenderer = null;
  let activeMechanismSceneId = "";

  const cameraState = {
    sceneWidth: 1000,
    sceneHeight: 620,
    fitScale: 1,
    scale: 1,
    panX: 0,
    panY: 0,
    mode: "fit",
    pointerId: null,
    pointerX: 0,
    pointerY: 0
  };

  function currentScene() {
    return SCENES[state.scene];
  }

  function mechanismRenderer(scene) {
    if (!mechanismHost || !scene?.mechanism?.renderer) return null;
    return (atlas ? release.mechanism(scene.mechanism.renderer) : mechanismRegistry?.resolve(scene.mechanism.renderer)) || null;
  }

  function hasMechanism(scene) {
    return atlas ? Boolean(mechanismHost && scene?.mechanism?.renderer) : Boolean(mechanismRenderer(scene));
  }

  function withHardwareResource(pending, action) {
    const token = ++state.transitionToken;
    stage.classList.remove("is-drilling", "is-returning");
    backButton.disabled = state.history.length === 0;
    if (fullscreenBackButton) fullscreenBackButton.disabled = backButton.disabled;
    if (!pending) {
      if (loadStatus) loadStatus.hidden = true;
      stage.removeAttribute("aria-busy");
      return action();
    }
    if (loadStatus) {
      loadStatus.textContent = "正在载入图谱资料…";
      loadStatus.hidden = false;
    }
    stage.setAttribute("aria-busy", "true");
    return pending.then(() => {
      if (token !== state.transitionToken) return;
      if (loadStatus) loadStatus.hidden = true;
      stage.removeAttribute("aria-busy");
      return action();
    }, error => {
      if (token !== state.transitionToken) return;
      stage.removeAttribute("aria-busy");
      if (loadStatus) loadStatus.textContent = "图谱资料载入失败，请再次选择重试。";
      console.error(error);
    });
  }

  function unmountActiveMechanism() {
    if (activeMechanismRenderer && mechanismHost) {
      activeMechanismRenderer.unmount?.(mechanismHost);
    }
    activeMechanismRenderer = null;
    activeMechanismSceneId = "";
  }

  function childSceneOf(nodeId) {
    return sceneNode(currentScene(), nodeId)?.childSceneId || "";
  }

  function renderBreadcrumb() {
    breadcrumb.replaceChildren();
    const route = [
      ...state.history.map(item => ({
        scene: item.scene,
        label: sceneMeta(SCENES[item.scene]).breadcrumb || SCENES[item.scene].title
      })),
      {
        scene: state.scene,
        label: sceneMeta(currentScene()).breadcrumb || currentScene().title
      }
    ];
    route.forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = item.label;
      button.dataset.historyIndex = String(index);
      button.disabled = index === route.length - 1;
      if (button.disabled) button.setAttribute("aria-current", "page");
      breadcrumb.append(button);
      if (index < route.length - 1) {
        const separator = document.createElement("span");
        separator.textContent = "›";
        separator.setAttribute("aria-hidden", "true");
        breadcrumb.append(separator);
      }
    });
  }

  function renderLegend() {
    legend.replaceChildren();
    if (state.viewMode === "mechanism" && mechanismRenderer(currentScene())) {
      const entries = [
        ["legend-data", "实线：数据或数值内容"],
        ["legend-address", "地址：定位、索引或映射"],
        ["legend-control", "虚线：控制、选择或时序"],
        ["legend-status", "状态：条件、反馈或元数据"]
      ];
      for (const [className, text] of entries) {
        const item = document.createElement("span");
        item.innerHTML = `<i class="${className}"></i>${text}`;
        legend.append(item);
      }
      const note = document.createElement("p");
      note.textContent = "单击具体形状、字段或箭头可查看其解释；淡化对象用于保留必要的结构上下文，不表示需要单独背诵。";
      legend.append(note);
      return;
    }
    const entries = [
      ["legend-data", "数据通路"],
      ["legend-address", "地址通路"],
      ["legend-control", "控制通路"],
      ["legend-status", "状态信息"],
      ["legend-context", "结构上下文（弱化）"]
    ];
    for (const [className, text] of entries) {
      const item = document.createElement("span");
      item.innerHTML = `<i class="${className}"></i>${text}`;
      legend.append(item);
    }
    const note = document.createElement("p");
    note.textContent = "浅色节点和线路用于保持上下层连接一致；它们是理解结构所需的上下文，不代表当前需要单独背诵。";
    legend.append(note);
  }

  function connectionText(edge, selectedNodeId) {
    const scene = currentScene();
    const source = sceneNode(scene, edge.source.nodeId);
    const target = sceneNode(scene, edge.target.nodeId);
    if (edge.direction === "bidirectional") {
      const peer = edge.source.nodeId === selectedNodeId ? target : source;
      return `双向｜与${peer?.title || "相邻部件"}交换“${edge.shortLabel}”。${edge.description}`;
    }
    if (edge.source.nodeId === selectedNodeId) {
      return `输出｜向${target?.title || edge.target.nodeId}送出“${edge.shortLabel}”。${edge.description}`;
    }
    return `输入｜从${source?.title || edge.source.nodeId}接收“${edge.shortLabel}”。${edge.description}`;
  }

  function appendTextItems(container, items, tagName = "li") {
    container.replaceChildren(...items.map(text => {
      const item = document.createElement(tagName);
      item.textContent = text;
      return item;
    }));
  }

  function completeSentence(text) {
    const value = String(text || "").trim();
    return !value || /[。！？；]$/u.test(value) ? value : `${value}。`;
  }

  function compactNodeNames(nodes, fallback) {
    const names = [...new Set(nodes.filter(Boolean))];
    if (!names.length) return fallback;
    if (names.length <= 2) return names.join("、");
    return `${names.slice(0, 2).join("、")}等 ${names.length} 项`;
  }

  function setDetailFlow(graphNode, directEdges) {
    const scene = currentScene();
    const incoming = [];
    const outgoing = [];
    for (const edge of directEdges) {
      const source = sceneNode(scene, edge.source.nodeId);
      const target = sceneNode(scene, edge.target.nodeId);
      if (edge.direction === "bidirectional") {
        const peer = edge.source.nodeId === graphNode.id ? target : source;
        incoming.push(peer?.title);
        outgoing.push(peer?.title);
      } else if (edge.target.nodeId === graphNode.id) {
        incoming.push(source?.title);
      } else if (edge.source.nodeId === graphNode.id) {
        outgoing.push(target?.title);
      }
    }
    detailUpstream.textContent = compactNodeNames(incoming, "本层起点");
    detailFlowCurrent.textContent = graphNode.title;
    detailDownstream.textContent = compactNodeNames(outgoing, "本层终点");
  }

  function operationStepsFor(graphNode, directEdges) {
    const incoming = directEdges.filter(edge =>
      edge.direction !== "bidirectional" && edge.target.nodeId === graphNode.id
    );
    const outgoing = directEdges.filter(edge =>
      edge.direction !== "bidirectional" && edge.source.nodeId === graphNode.id
    );
    const exchanges = directEdges.filter(edge => edge.direction === "bidirectional");
    const steps = [];
    if (incoming.length) {
      const inputs = incoming.map(edge => {
        const source = sceneNode(currentScene(), edge.source.nodeId);
        return `${source?.title || edge.source.nodeId}送入“${edge.shortLabel}”`;
      });
      steps.push(`接收：${inputs.join("；")}。`);
    } else if (exchanges.length) {
      steps.push("交互起点：本节点通过双向通路按需接收地址、数据、状态或控制信息，不固定为单一发送方。");
    } else {
      steps.push("结构起点：本节点在本层没有前置输入，主要作为信息源、物理资源或结构入口。");
    }
    steps.push(`处理：${completeSentence(graphNode.summary)}`);
    if (outgoing.length) {
      const outputs = outgoing.map(edge => {
        const target = sceneNode(currentScene(), edge.target.nodeId);
        return `向${target?.title || edge.target.nodeId}送出“${edge.shortLabel}”`;
      });
      steps.push(`交付：${outputs.join("；")}。`);
    }
    if (exchanges.length) {
      const peers = exchanges.map(edge => {
        const peerId = edge.source.nodeId === graphNode.id ? edge.target.nodeId : edge.source.nodeId;
        const peer = sceneNode(currentScene(), peerId);
        return `${peer?.title || peerId}交换“${edge.shortLabel}”`;
      });
      steps.push(`协作：与${peers.join("；")}；实际方向由当前读写、请求或响应决定。`);
    }
    if (!outgoing.length && !exchanges.length) {
      steps.push("链路终点：本节点在当前层接收并保存、执行或呈现结果；若需继续追踪，应进入其内部场景或返回上层查看使用者。");
    }
    return steps;
  }

  function positionTextFor(graphNode, directEdges) {
    if (graphNode.detailPosition) return graphNode.detailPosition;
    const scene = currentScene();
    const incomingPeers = directEdges
      .filter(edge => edge.direction !== "bidirectional" && edge.target.nodeId === graphNode.id)
      .map(edge => sceneNode(scene, edge.source.nodeId)?.title || edge.source.nodeId);
    const outgoingPeers = directEdges
      .filter(edge => edge.direction !== "bidirectional" && edge.source.nodeId === graphNode.id)
      .map(edge => sceneNode(scene, edge.target.nodeId)?.title || edge.target.nodeId);
    const exchangePeers = directEdges
      .filter(edge => edge.direction === "bidirectional")
      .map(edge => {
        const peerId = edge.source.nodeId === graphNode.id ? edge.target.nodeId : edge.source.nodeId;
        return sceneNode(scene, peerId)?.title || peerId;
      });
    const parts = [`位于“${scene.title}”中`];
    if (incomingPeers.length) parts.push(`上承${[...new Set(incomingPeers)].join("、")}`);
    if (outgoingPeers.length) parts.push(`下接${[...new Set(outgoingPeers)].join("、")}`);
    if (exchangePeers.length) parts.push(`并与${[...new Set(exchangePeers)].join("、")}双向协作`);
    return `${parts.join("，")}。${graphNode.knowledgeRole === "context" ? "它用于衔接上下层结构，而不是本页展开重点。" : "它的位置由信息流向决定，不是孤立的功能方框。"}`;
  }

  function characteristicsFor(graphNode, directEdges) {
    const signature = `${graphNode.title} ${graphNode.typeLabel}`.toLowerCase();
    const features = [];
    if (graphNode.knowledgeRole === "context") {
      features.push("这是从父层或相邻子系统保留下来的结构上下文，颜色较浅；它用于说明通路从哪里来、向哪里去，不要求在本页把其内部再次展开。");
    }
    if (/cache|tlb|快表|缓存|buffer|缓冲/u.test(signature)) {
      features.push("它利用较小、较快的局部存储保存近期或正在交换的内容，减少下一级慢速访问；命中或就绪时可直接使用，未命中或未就绪时仍要访问下一级。");
    } else if (/中断|interrupt|exception|fault|异常/u.test(signature)) {
      features.push("它改变的是控制流而不是普通数据计算：满足受理条件后保存必要现场并转向处理入口，处理完成后才能恢复原执行流。");
    } else if (/时钟|timer|clock|定时/u.test(signature)) {
      features.push("它提供可重复的时间基准或周期事件，使控制动作按节拍推进；时间信号负责规定何时发生，不承载业务数据本身。");
    } else if (/mmu|地址转换|译码|decoder|页表|page table|tag|index|地址字段/u.test(signature)) {
      features.push("它主要处理地址或选择信息：把逻辑标识转换、比较或译码为下一层能够使用的位置，并在必要时同时完成有效性与权限检查。");
    } else if (/寄存器|register|\bpc\b|\bir\b|\bmar\b|\bmdr\b|\bpsw\b|\bsp\b/u.test(signature)) {
      features.push("它容量小但位置和职责明确，保存当前动作必须稳定保持的地址、指令、数据或状态；名称不同意味着保存内容和使用时机不同。");
    } else if (/总线|互连|bus|interconnect|bridge|桥接/u.test(signature)) {
      features.push("它本身通常不产生信息，而是提供共享或分层通路；需要同时理解传输内容、方向、主控者和仲裁条件，不能把一条总线误认为一根单独导线。");
    } else if (/控制器|control logic|控制逻辑|判优|仲裁|arbiter/u.test(signature)) {
      features.push("它负责决定顺序、选择和使能条件，通常通过控制信号组织其他部件；控制器说明“谁在何时做什么”，不等同于承载被处理的数据。");
    } else if (/主存|页框|memory|storage array|存储矩阵/u.test(signature)) {
      features.push("它按地址或固定单元保存可被处理器和 I/O 使用的内容；结构上要区分保存位置、访问地址以及真正传输的数据。");
    } else if (/磁盘|ssd|flash|外存|扇区|磁道|storage device/u.test(signature)) {
      features.push("它面向大容量、非易失保存，通常按块通过 I/O 子系统访问；数据要进入主存后才成为处理器可直接使用的工作内容。");
    } else if (/alu|运算器|加法器|移位器|浮点|乘法|除法|execution/u.test(signature)) {
      features.push("它接收操作数和操作选择，产生运算结果及状态标志；数据加工与控制决策分离，运算部件不负责解释完整指令流程。");
    } else if (/i\/o|设备|接口|端口|peripheral|device/u.test(signature)) {
      features.push("它位于主机与设备边界，负责适配速度、格式和控制方式；设备、接口与控制器是相邻但职责不同的层次。");
    } else if (/多核|多处理器|multiprocessor|原子|coherence|一致性/u.test(signature)) {
      features.push("它引入并行访问和共享状态，除单个部件功能外还必须考虑互斥、可见性、仲裁或一致性，不能只按单处理器顺序理解。");
    } else {
      features.push("理解该节点时应把“保存或处理什么”与“由哪条通路送入、再交给谁”结合起来；孤立记名称无法说明它为何存在。");
    }
    const incomingCount = directEdges.filter(edge => edge.direction !== "bidirectional" && edge.target.nodeId === graphNode.id).length;
    const outgoingCount = directEdges.filter(edge => edge.direction !== "bidirectional" && edge.source.nodeId === graphNode.id).length;
    if (incomingCount && outgoingCount) {
      features.push(`它在当前层是中间环节：承接 ${incomingCount} 类上游输入，并形成 ${outgoingCount} 类下游输出；阅读时应按“输入—本节点作用—输出”连续追踪。`);
    } else if (incomingCount) {
      features.push(`它在当前层主要是接收端或结果端，共承接 ${incomingCount} 类输入；继续理解其结果被谁使用，需要进入内部或返回更高层。`);
    } else if (outgoingCount) {
      features.push(`它在当前层主要是信息源或控制源，共驱动 ${outgoingCount} 类输出；下游节点说明这些信息如何被使用。`);
    }
    if (graphNode.childSceneId) {
      features.push("当前卡片只解释它在本层的外部职责；“进入内部”后会保持必要的父层接口，并展开内部组成和连接。");
    }
    const kindNames = {
      data: "数据",
      address: "地址",
      control: "控制",
      status: "状态 / 反馈",
      translation: "地址转换结果",
      interconnect: "互连传输",
      device: "设备命令与数据",
      page: "页面 / 页框",
      interrupt: "中断",
      request: "请求",
      response: "响应",
      clock: "时钟"
    };
    const signalKinds = [...new Set(directEdges.map(edge => kindNames[edge.kind] || edge.kind).filter(Boolean))];
    if (signalKinds.length) {
      features.push(`本节点的直接通路包含${signalKinds.join("、")}。这些线表示的职责不同：地址负责定位，数据承载内容，控制或状态负责决定动作与报告结果，阅读时不能把相邻线路视为同一种交换。`);
    }
    return features.slice(0, 3);
  }

  function clearStructureEmphasis() {
    host.querySelectorAll("[data-hw-node]").forEach(button => {
      button.classList.remove("is-selected", "is-related", "is-dimmed");
      button.setAttribute("aria-pressed", "false");
      button.querySelector(".hw-selected-mark")?.remove();
    });
    host.querySelectorAll("[data-edge-id],[data-edge-label-for],[data-port-ref]").forEach(item => {
      item.classList.remove("is-related", "is-dimmed");
    });
  }

  function renderUnselectedDetail() {
    const scene = currentScene();
    clearStructureEmphasis();
    mechanismHost?.querySelectorAll(".is-selected,.is-related").forEach(item => {
      item.classList.remove("is-selected", "is-related");
      if (item.hasAttribute("aria-pressed")) item.setAttribute("aria-pressed", "false");
    });
    detailType.textContent = "未选择";
    detailCode.textContent = sceneMeta(scene).levelLabel || "SCENE";
    detailName.textContent = "请选择图中对象";
    detailSummary.textContent = "单击节点、字段或连接后，这里会常驻显示它在当前结构中的位置、作用与直接联系。";
    detailPosition.textContent = `当前正在查看“${scene.title}”；取消选中不会改变当前层级和画布视角。`;
    detailUpstream.textContent = "选择节点后显示";
    detailFlowCurrent.textContent = "当前结构";
    detailDownstream.textContent = "选择节点后显示";
    appendTextItems(detailOperation, [
      "先选择一个节点，右侧会按上游输入、本节点处理、下游输出的顺序解释其参与方式。"
    ]);
    const item = document.createElement("li");
    item.textContent = "尚未选中对象，完整结构保持可见。";
    detailConnections.replaceChildren(item);
    detailConnectionCount.textContent = "0";
    appendTextItems(detailFeatures, [
      "取消选中只解除高亮，便于重新观察整张结构图；不会删除节点、线路或必要的浅色上下文。"
    ]);
    enterButton.hidden = true;
    enterButton.dataset.targetScene = "";
    enterButton.querySelector("span").textContent = "";
    detailHint.hidden = false;
    detailHint.textContent = "双击带下钻标记的节点，或选中后点击“进入内部”。";
    if (fullscreenClearButton) fullscreenClearButton.disabled = true;
  }

  function renderDetail() {
    const scene = currentScene();
    if (state.viewMode === "mechanism" && state.mechanismSelection) {
      const selected = state.mechanismSelection;
      detailType.textContent = selected.type || "机制图元";
      detailCode.textContent = [selected.rendererId, selected.viewId].filter(Boolean).join(" · ").toUpperCase();
      detailName.textContent = selected.title || "当前图形对象";
      detailSummary.textContent = selected.explanation || "单击机制图中的具体对象查看其作用。";
      detailPosition.textContent = selected.position || `位于“${scene.title}”的专用结构可视化中。`;
      detailUpstream.textContent = "所在结构";
      detailFlowCurrent.textContent = selected.title || "当前图元";
      detailDownstream.textContent = "作用结果";
      const connections = Array.isArray(selected.connections) ? selected.connections : [];
      detailConnections.replaceChildren(...connections.map(text => {
        const item = document.createElement("li");
        item.textContent = text;
        return item;
      }));
      if (!connections.length) {
        const item = document.createElement("li");
        item.textContent = "该图元用于表达局部结构或数值字段，没有单独的信息通路。";
        detailConnections.append(item);
      }
      detailConnectionCount.textContent = String(connections.length);
      appendTextItems(detailOperation, [
        `图中定位：${selected.position || `位于“${scene.title}”的专用结构可视化中。`}`,
        `当前作用：${selected.explanation || "表达该局部结构、字段或动作在完整机制中的职责。"}`,
        connections.length
          ? `结构衔接：${connections.join("；")}。`
          : "结构衔接：该对象没有独立的信息通路，应结合所在形状或字段整体理解。"
      ]);
      appendTextItems(detailFeatures, [
        "这是机制图中的局部对象解释，不是知识卡正文；它只说明当前图元如何参与本页结构。",
        "图元与结构节点、结构边通过显式 ID 对应，右侧文字不会按名称相似度猜测关系。"
      ]);
      enterButton.hidden = true;
      enterButton.dataset.targetScene = "";
      enterButton.querySelector("span").textContent = "";
      detailHint.hidden = false;
      const linkedNodes = Array.isArray(selected.relatedNodeIds) ? selected.relatedNodeIds.length : 0;
      const linkedEdges = Array.isArray(selected.relatedEdgeIds) ? selected.relatedEdgeIds.length : 0;
      detailHint.textContent = `已显式关联本页 ${linkedNodes} 个结构节点、${linkedEdges} 条结构连接；不会按名称模糊推断。`;
      if (fullscreenClearButton) fullscreenClearButton.disabled = false;
      return;
    }
    const graphNode = sceneNode(scene, state.selectedNode);
    if (!graphNode) {
      renderUnselectedDetail();
      return;
    }
    if (fullscreenClearButton) fullscreenClearButton.disabled = false;
    detailType.textContent = graphNode.knowledgeRole === "context"
      ? "结构上下文"
      : graphNode.typeLabel;
    detailCode.textContent = graphNode.typeLabel;
    detailName.textContent = graphNode.title;
    detailSummary.textContent = graphNode.summary;
    const contractScene = graphSceneFor(state.scene);
    const directEdges = contractScene.edges.filter(edge =>
      edge.source.nodeId === state.selectedNode ||
      edge.target?.nodeId === state.selectedNode
    );
    setDetailFlow(graphNode, directEdges);
    detailPosition.textContent = positionTextFor(graphNode, directEdges);
    appendTextItems(detailOperation, operationStepsFor(graphNode, directEdges));
    appendTextItems(detailFeatures, characteristicsFor(graphNode, directEdges));
    detailConnections.replaceChildren(...directEdges.map(edge => {
      const item = document.createElement("li");
      item.textContent = connectionText(edge, state.selectedNode);
      if (edge.knowledgeRole === "context") item.dataset.knowledgeRole = "context";
      return item;
    }));
    if (!directEdges.length) {
      const item = document.createElement("li");
      item.textContent = "本层仅表示结构归属；具体连接在其内部场景或名词详情中说明。";
      detailConnections.append(item);
    }
    detailConnectionCount.textContent = String(directEdges.length);

    const childScene = childSceneOf(state.selectedNode);
    enterButton.hidden = !childScene;
    enterButton.dataset.targetScene = childScene;
    enterButton.querySelector("span").textContent = childScene ? `进入${graphNode.title}内部` : "";
    detailHint.hidden = !childScene;
    detailHint.textContent = childScene
      ? `下一层：${SCENES[childScene]?.title || graphNode.title}。也可双击图中的节点进入。`
      : "";

    const directEdgeIds = new Set(directEdges.map(edge => edge.id));
    const relatedNodeIds = new Set(directEdges.flatMap(edge => [
      edge.source.nodeId,
      edge.target.nodeId
    ]));
    const relatedPortRefs = new Set(directEdges.flatMap(edge => [
      `${edge.source.nodeId}.${edge.source.portId}`,
      `${edge.target.nodeId}.${edge.target.portId}`
    ]));

    host.querySelectorAll("[data-hw-node]").forEach(button => {
      const nodeId = button.dataset.hwNode;
      const selected = nodeId === state.selectedNode;
      button.classList.toggle("is-selected", selected);
      button.classList.toggle("is-related", !selected && relatedNodeIds.has(nodeId));
      button.classList.toggle("is-dimmed", !selected && directEdges.length > 0 && !relatedNodeIds.has(nodeId));
      button.setAttribute("aria-pressed", String(selected));
      button.querySelector(".hw-selected-mark")?.remove();
      if (selected) {
        const mark = document.createElement("span");
        mark.className = "hw-selected-mark";
        mark.textContent = "已选中";
        button.append(mark);
      }
    });
    host.querySelectorAll("[data-edge-id]").forEach(edge => {
      edge.classList.toggle("is-related", directEdgeIds.has(edge.dataset.edgeId));
      edge.classList.toggle("is-dimmed", directEdges.length > 0 && !directEdgeIds.has(edge.dataset.edgeId));
    });
    host.querySelectorAll("[data-edge-label-for]").forEach(label => {
      const related = directEdgeIds.has(label.dataset.edgeLabelFor);
      label.classList.toggle("is-related", related);
      label.classList.toggle("is-dimmed", directEdges.length > 0 && !related);
    });
    host.querySelectorAll("[data-port-ref]").forEach(port => {
      const related = relatedPortRefs.has(port.dataset.portRef);
      port.classList.toggle("is-related", related);
      port.classList.toggle("is-dimmed", directEdges.length > 0 && !related);
    });
  }

  function resolvedViewport(scene) {
    const viewport = scene.viewport || { width: 1000, height: 620 };
    return {
      width: Number.isFinite(viewport.width) && viewport.width > 0 ? viewport.width : 1000,
      height: Number.isFinite(viewport.height) && viewport.height > 0 ? viewport.height : 620
    };
  }

  function applyCameraTransform() {
    camera.style.setProperty("--scene-width", `${cameraState.sceneWidth}px`);
    camera.style.setProperty("--scene-height", `${cameraState.sceneHeight}px`);
    camera.style.setProperty("--hardware-scale", String(cameraState.scale));
    camera.style.setProperty("--camera-pan-x", `${cameraState.panX}px`);
    camera.style.setProperty("--camera-pan-y", `${cameraState.panY}px`);
    zoomPercent.textContent = `${Math.round(cameraState.scale * 100)}%`;
  }

  function fitCamera({ force = false } = {}) {
    const detailInset = isFullWindow && detailPanel
      ? detailPanel.getBoundingClientRect().width + 48
      : 0;
    const availableWidth = stage.clientWidth - detailInset - 24;
    const availableHeight = stage.clientHeight - 24;
    if (availableWidth <= 0 || availableHeight <= 0) return;
    cameraState.fitScale = Math.min(
      availableWidth / cameraState.sceneWidth,
      availableHeight / cameraState.sceneHeight,
      1
    );
    if (force || cameraState.mode === "fit") {
      cameraState.mode = "fit";
      cameraState.scale = Math.max(cameraState.fitScale, 0.01);
      cameraState.panX = detailInset ? -detailInset / 2 : 0;
      cameraState.panY = 0;
    }
    applyCameraTransform();
  }

  function configureCamera(scene, previousCamera) {
    const viewport = resolvedViewport(scene);
    const saved = previousCamera?.fullWindow === isFullWindow ? previousCamera : null;
    cameraState.sceneWidth = viewport.width;
    cameraState.sceneHeight = viewport.height;
    cameraState.mode = saved?.mode ?? "fit";
    cameraState.scale = saved?.scale ?? cameraState.scale;
    cameraState.panX = saved?.panX ?? 0;
    cameraState.panY = saved?.panY ?? 0;
    stage.style.setProperty(
      "--hardware-stage-height",
      sceneMeta(scene).stageHeight ? `${sceneMeta(scene).stageHeight}px` : "clamp(620px,60vw,820px)"
    );
    applyCameraTransform();
    requestAnimationFrame(() => fitCamera());
  }

  function zoomCamera(factor) {
    const minimum = Math.max(0.01, cameraState.fitScale * 0.5);
    cameraState.mode = "manual";
    cameraState.scale = Math.min(3, Math.max(minimum, cameraState.scale * factor));
    applyCameraTransform();
  }

  function syncFullscreenMechanismButton(available = hasMechanism(currentScene())) {
    if (!fullscreenMechanismButton) return;
    fullscreenMechanismButton.hidden = !available;
    const mechanismActive = available && state.viewMode === "mechanism";
    fullscreenMechanismButton.setAttribute("aria-pressed", String(mechanismActive));
    fullscreenMechanismButton.textContent = mechanismActive ? "返回结构视图" : "进入机制演示";
  }

  function setHardwareViewMode(mode) {
    const scene = currentScene();
    if (!hasMechanism(scene)) return;
    const pending = atlas && mode === "mechanism" ? release.loadMechanism(scene.mechanism.renderer) : null;
    return withHardwareResource(pending, () => {
      state.viewMode = mode === "mechanism" ? "mechanism" : "structure";
      state.mechanismSelection = null;
      renderScene();
    });
  }

  function renderScene({ reveal = false, previousCamera } = {}) {
    const scene = currentScene();
    const meta = sceneMeta(scene);
    const renderer = mechanismRenderer(scene);
    if (!renderer) state.viewMode = "structure";
    const isMechanism = state.viewMode === "mechanism" && Boolean(renderer);
    stage.dataset.scene = state.scene;
    stage.dataset.root = state.rootScene;
    stage.classList.toggle("is-mechanism", isMechanism);
    levelBadge.textContent = meta.levelLabel;
    zoomLabel.textContent = `L${meta.level || 1}`;
    canvasKicker.textContent = isMechanism ? "SPECIALIZED STRUCTURE VISUALIZATION" : meta.kicker;
    canvasTitle.textContent = isMechanism ? `${scene.title} · 专用结构可视化` : scene.title;
    canvasHint.textContent = isMechanism
      ? "单击字段、部件或箭头查看对应解释"
      : scene.nodes.some(node => node.childSceneId)
        ? "单击查看详情 · 双击带下钻标记的节点进入内部"
        : "单击节点查看详情与直接连接";
    backButton.disabled = state.history.length === 0;
    if (fullscreenBackButton) fullscreenBackButton.disabled = state.history.length === 0;
    if (sceneModes) {
      sceneModes.hidden = !hasMechanism(scene);
      sceneModes.querySelectorAll("[data-hardware-mode]").forEach(button => {
        button.classList.toggle("active", button.dataset.hardwareMode === state.viewMode);
        button.setAttribute("aria-pressed", String(button.dataset.hardwareMode === state.viewMode));
      });
    }
    syncFullscreenMechanismButton();
    if (isMechanism) {
      host.replaceChildren();
      mechanismHost.hidden = false;
      stage.style.setProperty("--hardware-stage-height", "clamp(680px,64vw,860px)");
      if (activeMechanismRenderer !== renderer || activeMechanismSceneId !== scene.id) {
        unmountActiveMechanism();
        activeMechanismRenderer = renderer;
        activeMechanismSceneId = scene.id;
        renderer.mount?.(mechanismHost, { scene, manifest: scene.mechanism });
      }
    } else {
      if (mechanismHost) {
        mechanismHost.hidden = true;
        unmountActiveMechanism();
      }
      configureCamera(scene, previousCamera);
      host.innerHTML = contractScene(state.scene);
      const layer = host.firstElementChild;
      if (reveal && layer) {
        layer.classList.add("is-revealing");
        requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.remove("is-revealing")));
      }
    }
    perspectiveTabs.querySelectorAll("[data-hardware-root]").forEach(button => {
      button.classList.toggle("active", button.dataset.hardwareRoot === state.rootScene);
    });
    renderBreadcrumb();
    renderLegend();
    renderDetail();
    fullscreenButton.disabled = false;
  }

  function transitionTo(sceneId, selectedNode, options = {}) {
    if (!SCENES[sceneId] || sceneId === state.scene) return;
    return withHardwareResource(atlas && release.sceneDetail(sceneId), () => moveToScene(sceneId, selectedNode, options));
  }

  function moveToScene(sceneId, selectedNode, { historyLength, previousCamera } = {}) {
    const reverse = historyLength !== undefined;
    const focus = host.querySelector(`[data-hw-node="${state.selectedNode}"]`);
    if (focus) {
      stage.style.setProperty("--focus-x", `${focus.dataset.focusX || 500}px`);
      stage.style.setProperty("--focus-y", `${focus.dataset.focusY || 310}px`);
    }
    const token = ++state.transitionToken;
    stage.classList.add(reverse ? "is-returning" : "is-drilling");
    backButton.disabled = true;
    if (fullscreenBackButton) fullscreenBackButton.disabled = true;
    setTimeout(() => {
      if (token !== state.transitionToken) return;
      if (reverse) {
        state.history.length = historyLength;
      } else {
        const { mode, scale, panX, panY } = cameraState;
        state.history.push({ scene: state.scene, selectedNode: state.selectedNode, camera: { mode, scale, panX, panY, fullWindow: isFullWindow } });
      }
      state.scene = sceneId;
      state.selectedNode = selectedNode ?? sceneMeta(SCENES[sceneId]).defaultNodeId;
      state.viewMode = "structure";
      state.mechanismSelection = null;
      stage.classList.remove("is-drilling", "is-returning");
      renderScene({ reveal: true, previousCamera });
    }, 230);
  }

  function switchRoot(sceneId) {
    if (!SCENES[sceneId]) return;
    return withHardwareResource(atlas && release.sceneDetail(sceneId), () => {
      state.rootScene = sceneId;
      state.scene = sceneId;
      state.selectedNode = sceneMeta(SCENES[sceneId]).defaultNodeId;
      state.viewMode = "structure";
      state.mechanismSelection = null;
      state.history = [];
      renderScene({ reveal: true });
    });
  }

  function ancestryFor(sceneId) {
    const path = [];
    let current = SCENES[sceneId];
    const visited = new Set();
    while (current?.navigation?.parentSceneId && !visited.has(current.id)) {
      visited.add(current.id);
      const parent = SCENES[current.navigation.parentSceneId];
      if (!parent) break;
      path.unshift({
        scene: parent.id,
        selectedNode: current.navigation.parentNodeId || sceneMeta(parent).defaultNodeId
      });
      current = parent;
    }
    return path;
  }

  function openSceneDirect(sceneId, requestedMode) {
    if (!SCENES[sceneId]) return;
    return withHardwareResource(atlas && release.sceneDetail(sceneId), () => {
      const meta = sceneMeta(SCENES[sceneId]);
      state.history = ancestryFor(sceneId);
      state.rootScene = meta.rootSceneId || state.history[0]?.scene || sceneId;
      state.scene = sceneId;
      state.selectedNode = meta.defaultNodeId;
      state.viewMode = "structure";
      state.mechanismSelection = null;
      renderScene({ reveal: true });
      if (requestedMode === "mechanism") setHardwareViewMode(requestedMode);
    });
  }

  function goBack() {
    const index = state.history.length - 1;
    const previous = state.history[index];
    if (!previous) return;
    transitionTo(previous.scene, previous.selectedNode, { historyLength: index, previousCamera: previous.camera });
  }

  function clearSelection() {
    state.selectedNode = "";
    state.mechanismSelection = null;
    renderDetail();
  }

  function setFullWindow(active) {
    if (!workspace || isFullWindow === active) return;
    isFullWindow = active;
    workspace.classList.toggle("is-full-window", active);
    document.body.classList.toggle("hardware-full-window-active", active);
    fullscreenControls.hidden = !active;
    fullscreenButton.setAttribute("aria-pressed", String(active));
    syncFullscreenMechanismButton();
    requestAnimationFrame(() => fitCamera({ force: true }));
    (active ? fullscreenExitButton : fullscreenButton)?.focus({ preventScroll: true });
  }

  sceneModes?.addEventListener("click", event => {
    const button = event.target.closest("[data-hardware-mode]");
    if (!button || !hasMechanism(currentScene())) return;
    setHardwareViewMode(button.dataset.hardwareMode);
  });

  mechanismHost?.addEventListener("hardware-mechanism-select", event => {
    if (state.viewMode !== "mechanism") return;
    const detail = event.detail;
    if (!detail || !detail.visualObjectId) return;
    state.mechanismSelection = detail;
    const relatedNodeId = (detail.relatedNodeIds || []).find(nodeId => sceneNode(currentScene(), nodeId));
    if (relatedNodeId) state.selectedNode = relatedNodeId;
    renderDetail();
  });

  host.addEventListener("click", event => {
    const button = event.target.closest("[data-hw-node]");
    if (!button || !sceneNode(currentScene(), button.dataset.hwNode)) return;
    state.selectedNode = button.dataset.hwNode;
    renderDetail();
  });

  host.addEventListener("dblclick", event => {
    const button = event.target.closest("[data-hw-node]");
    if (!button) return;
    state.selectedNode = button.dataset.hwNode;
    const childScene = childSceneOf(state.selectedNode);
    if (childScene) transitionTo(childScene);
  });

  enterButton.addEventListener("click", () => {
    const target = enterButton.dataset.targetScene;
    if (target) transitionTo(target);
  });

  backButton.addEventListener("click", goBack);
  fullscreenBackButton?.addEventListener("click", goBack);
  fullscreenMechanismButton?.addEventListener("click", () => {
    setHardwareViewMode(state.viewMode === "mechanism" ? "structure" : "mechanism");
  });
  fullscreenButton?.addEventListener("click", () => setFullWindow(true));
  fullscreenExitButton?.addEventListener("click", () => setFullWindow(false));
  fullscreenClearButton?.addEventListener("click", clearSelection);

  resetButton.addEventListener("click", () => switchRoot(state.rootScene));
  zoomOutButton.addEventListener("click", () => zoomCamera(1 / 1.15));
  zoomInButton.addEventListener("click", () => zoomCamera(1.15));
  fitViewButton.addEventListener("click", () => fitCamera({ force: true }));

  stage.addEventListener("wheel", event => {
    if (state.viewMode === "mechanism") return;
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoomCamera(event.deltaY < 0 ? 1.1 : 1 / 1.1);
  }, { passive: false });

  stage.addEventListener("pointerdown", event => {
    if (
      state.viewMode === "mechanism" ||
      event.button !== 0 ||
      event.target.closest(".hardware-camera-controls,button,[data-hw-node],a,input,select,textarea")
    ) return;
    event.preventDefault();
    cameraState.mode = "manual";
    cameraState.pointerId = event.pointerId;
    cameraState.pointerX = event.clientX;
    cameraState.pointerY = event.clientY;
    stage.classList.add("is-panning");
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener("pointermove", event => {
    if (cameraState.pointerId !== event.pointerId) return;
    event.preventDefault();
    cameraState.panX += event.clientX - cameraState.pointerX;
    cameraState.panY += event.clientY - cameraState.pointerY;
    cameraState.pointerX = event.clientX;
    cameraState.pointerY = event.clientY;
    applyCameraTransform();
  });
  const stopCameraPan = event => {
    if (cameraState.pointerId !== event.pointerId) return;
    cameraState.pointerId = null;
    stage.classList.remove("is-panning");
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
  };
  stage.addEventListener("pointerup", stopCameraPan);
  stage.addEventListener("pointercancel", stopCameraPan);
  stage.addEventListener("selectstart", event => event.preventDefault());
  stage.addEventListener("dragstart", event => event.preventDefault());

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && isFullWindow) setFullWindow(false);
  });

  perspectiveTabs.addEventListener("click", event => {
    const button = event.target.closest("[data-hardware-root]");
    if (button) switchRoot(button.dataset.hardwareRoot);
  });

  breadcrumb.addEventListener("click", event => {
    const button = event.target.closest("[data-history-index]");
    if (!button || button.disabled) return;
    const index = Number(button.dataset.historyIndex);
    const target = state.history[index];
    if (!target) return;
    transitionTo(target.scene, target.selectedNode, { historyLength: index, previousCamera: target.camera });
  });

  if ("ResizeObserver" in window) new ResizeObserver(() => fitCamera()).observe(stage);
  else window.addEventListener("resize", () => fitCamera());

  const requestedScene = query.get("scene");
  const requestedMode = query.get("mode");
  renderScene();
  if (requestedScene && SCENES[requestedScene]) {
    openSceneDirect(requestedScene, requestedMode);
  }
  fitCamera();
  window.HardwareStructure = { fit: fitCamera };

  if (!window.StudyDeskLoading && (query.get("view") === "hardware" || requestedScene)) {
    setTimeout(() => document.querySelector('.tab[data-view="hardware"]')?.click(), 0);
  }
})();

;window.StudyDeskLoading?.confirmScript("assets/hardware/hardware-map.js");
