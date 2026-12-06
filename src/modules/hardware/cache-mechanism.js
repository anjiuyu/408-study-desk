(function attachCacheMechanismVisual(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CacheMechanismVisual = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildCacheMechanismVisual() {
  "use strict";

  const DEFAULT_CONFIG = Object.freeze({
    addressBits: 16,
    cacheBytes: 256,
    blockBytes: 16,
    ways: 2,
    address: 0x02b7,
    sequence: [0, 8, 1, 9, 0, 16, 8]
  });

  const FIELD_DETAILS = {
    tag: {
      visualObjectId: "cache.address.tag",
      title: "标记 Tag",
      text: "与所选组内各有效行的标记并行比较；标记相等且有效位为 1 才能命中。",
      type: "地址字段",
      relatedNodeIds: ["cache-tag-array", "cache-comparator"],
      relatedEdgeIds: ["cache-tag-compare"],
      conceptIds: [],
      knowledgeCardIds: ["CO-K130", "CO-K132", "CO-K137"]
    },
    index: {
      visualObjectId: "cache.address.index",
      title: "组索引 Index",
      text: "由主存块号对 Cache 组数取模得到，只负责定位唯一候选组。",
      type: "地址字段",
      relatedNodeIds: ["cache-tag-array"],
      relatedEdgeIds: ["cache-cpu-tag"],
      conceptIds: [],
      knowledgeCardIds: ["CO-K129", "CO-K130"]
    },
    offset: {
      visualObjectId: "cache.address.offset",
      title: "块内偏移 Offset",
      text: "命中后在整块数据中选择目标字节；它不参与组选择和标记比较。",
      type: "地址字段",
      relatedNodeIds: ["cache-data-array", "cache-mux"],
      relatedEdgeIds: ["cache-data-mux"],
      conceptIds: [],
      knowledgeCardIds: ["CO-K130", "CO-K137"]
    },
    valid: {
      visualObjectId: "cache.line.valid",
      title: "有效位 Valid",
      text: "有效位为 0 时，即使标记数值碰巧相同也不能判定命中。",
      type: "Cache 行状态",
      relatedNodeIds: ["cache-line-meta", "cache-comparator"],
      relatedEdgeIds: ["cache-meta-mux"],
      conceptIds: [],
      knowledgeCardIds: ["CO-K128", "CO-K132"]
    },
    dirty: {
      visualObjectId: "cache.line.dirty",
      title: "修改位 Dirty",
      text: "回写法中记录数据块是否被修改；替换脏块前必须写回下一级存储器。",
      type: "Cache 行状态",
      relatedNodeIds: ["cache-line-meta", "cache-memory-context"],
      relatedEdgeIds: ["cache-mux-memory"],
      conceptIds: [],
      knowledgeCardIds: ["CO-K128", "CO-K135", "CO-K136"]
    },
    lru: {
      visualObjectId: "cache.line.lru",
      title: "LRU 状态",
      text: "只在当前组内维护访问先后；组满且缺失时淘汰最近最久未使用的一路。",
      type: "替换状态",
      relatedNodeIds: ["cache-line-meta", "cache-mux"],
      relatedEdgeIds: ["cache-meta-mux"],
      conceptIds: [],
      knowledgeCardIds: ["CO-K133", "CO-K134"]
    },
    data: {
      visualObjectId: "cache.line.data",
      title: "数据块",
      text: "Cache 与主存按块交换数据；命中后再由块内偏移选择本次需要的字节。",
      type: "数据阵列",
      relatedNodeIds: ["cache-data-array", "cache-mux"],
      relatedEdgeIds: ["cache-data-mux", "cache-mux-memory"],
      conceptIds: [],
      knowledgeCardIds: ["CO-K128", "CO-K137"]
    }
  };

  function isPowerOfTwo(value) {
    return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
  }

  function integerLog2(value) {
    if (!isPowerOfTwo(value)) throw new Error(`${value} 不是 2 的整数次幂`);
    return Math.log2(value);
  }

  function deriveConfig(input = {}) {
    const config = {
      addressBits: Number(input.addressBits ?? DEFAULT_CONFIG.addressBits),
      cacheBytes: Number(input.cacheBytes ?? DEFAULT_CONFIG.cacheBytes),
      blockBytes: Number(input.blockBytes ?? DEFAULT_CONFIG.blockBytes),
      ways: Number(input.ways ?? DEFAULT_CONFIG.ways)
    };
    if (![16, 24, 32].includes(config.addressBits)) throw new Error("地址位数仅支持 16、24 或 32");
    if (![256, 1024, 4096].includes(config.cacheBytes)) throw new Error("Cache 数据区容量不受支持");
    if (![16, 32, 64].includes(config.blockBytes)) throw new Error("块大小不受支持");
    if (![1, 2, 4].includes(config.ways)) throw new Error("关联度不受支持");
    if (config.cacheBytes % (config.blockBytes * config.ways) !== 0) {
      throw new Error("Cache 容量必须能被块大小与路数整除");
    }
    const lineCount = config.cacheBytes / config.blockBytes;
    const setCount = lineCount / config.ways;
    if (!isPowerOfTwo(lineCount) || !isPowerOfTwo(setCount)) {
      throw new Error("Cache 行数和组数必须是 2 的整数次幂");
    }
    const offsetBits = integerLog2(config.blockBytes);
    const indexBits = integerLog2(setCount);
    const tagBits = config.addressBits - indexBits - offsetBits;
    if (tagBits <= 0) throw new Error("地址位数不足以容纳当前 Cache 字段");
    return {
      ...config,
      lineCount,
      setCount,
      offsetBits,
      indexBits,
      tagBits
    };
  }

  function clampAddress(address, addressBits) {
    const maximum = 2 ** addressBits - 1;
    return Math.min(maximum, Math.max(0, Math.floor(Number(address) || 0)));
  }

  function decodeAddress(address, inputConfig = {}) {
    const config = deriveConfig(inputConfig);
    const normalizedAddress = clampAddress(address, config.addressBits);
    const blockNumber = Math.floor(normalizedAddress / config.blockBytes);
    const offset = normalizedAddress % config.blockBytes;
    const index = blockNumber % config.setCount;
    const tag = Math.floor(blockNumber / config.setCount);
    const binary = normalizedAddress.toString(2).padStart(config.addressBits, "0");
    return {
      config,
      address: normalizedAddress,
      blockNumber,
      tag,
      index,
      offset,
      tagBinary: binary.slice(0, config.tagBits),
      indexBinary: binary.slice(config.tagBits, config.tagBits + config.indexBits),
      offsetBinary: binary.slice(config.tagBits + config.indexBits)
    };
  }

  function createSimulation(inputConfig = {}) {
    const config = deriveConfig(inputConfig);
    return {
      config,
      clock: 0,
      hits: 0,
      misses: 0,
      lastEvent: null,
      sets: Array.from({ length: config.setCount }, () =>
        Array.from({ length: config.ways }, (_, way) => ({
          way,
          valid: false,
          dirty: false,
          tag: null,
          blockNumber: null,
          lastUsed: -1
        }))
      )
    };
  }

  function accessBlock(simulation, blockNumber) {
    if (!simulation?.config || !Number.isInteger(blockNumber) || blockNumber < 0) {
      throw new Error("主存块号必须是非负整数");
    }
    const { setCount } = simulation.config;
    const setIndex = blockNumber % setCount;
    const tag = Math.floor(blockNumber / setCount);
    const set = simulation.sets[setIndex];
    simulation.clock += 1;
    let wayIndex = set.findIndex(line => line.valid && line.tag === tag);
    let result = "hit";
    let evictedBlock = null;
    if (wayIndex >= 0) {
      simulation.hits += 1;
    } else {
      simulation.misses += 1;
      wayIndex = set.findIndex(line => !line.valid);
      if (wayIndex >= 0) {
        result = "miss-fill";
      } else {
        result = "miss-replace";
        wayIndex = set.reduce((oldestIndex, line, index) =>
          line.lastUsed < set[oldestIndex].lastUsed ? index : oldestIndex
        , 0);
        evictedBlock = set[wayIndex].blockNumber;
      }
      Object.assign(set[wayIndex], {
        valid: true,
        dirty: false,
        tag,
        blockNumber
      });
    }
    set[wayIndex].lastUsed = simulation.clock;
    simulation.lastEvent = {
      blockNumber,
      setIndex,
      tag,
      wayIndex,
      result,
      evictedBlock
    };
    return simulation.lastEvent;
  }

  function runSequence(inputConfig, sequence) {
    const simulation = createSimulation(inputConfig);
    return sequence.map(blockNumber => accessBlock(simulation, blockNumber));
  }

  const escapeMarkup = value => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

  function groupBits(bits) {
    return bits.replace(/(.{4})(?=.)/g, "$1 ");
  }

  function bitRange(high, width) {
    if (width === 1) return `位 ${high}`;
    return `位 ${high}～${high - width + 1}`;
  }

  function formatHex(value, bits) {
    return `0x${value.toString(16).toUpperCase().padStart(Math.ceil(bits / 4), "0")}`;
  }

  function resultLabel(result) {
    if (result === "hit") return "命中";
    if (result === "miss-fill") return "缺失 · 装入空行";
    return "缺失 · LRU 替换";
  }

  function renderAddressVisual(state) {
    const decoded = decodeAddress(state.address, state.config);
    const config = decoded.config;
    const tagHigh = config.addressBits - 1;
    const indexHigh = config.offsetBits + config.indexBits - 1;
    return `
      <section class="cm-visual cm-address-visual" aria-label="Cache 地址字段拆分">
        <div class="cm-address-heading">
          <label>示例地址
            <input id="cmAddressInput" type="text" value="${formatHex(decoded.address, config.addressBits)}"
              inputmode="text" aria-label="十六进制主存地址">
          </label>
          <span>${config.addressBits} 位地址 · ${config.setCount} 组 · ${config.ways} 路 · 每块 ${config.blockBytes} B</span>
        </div>
        <div class="cm-bit-ruler" aria-hidden="true">
          <span>最高位 ${config.addressBits - 1}</span><span>最低位 0</span>
        </div>
        <div class="cm-address-strip"
          style="--tag-fr:${config.tagBits};--index-fr:${config.indexBits};--offset-fr:${config.offsetBits}">
          <button type="button" class="cm-field cm-field-tag" data-field="tag" data-visual-object-id="cache.address.tag" data-node-ref="cache-comparator">
            <span>标记 Tag</span><b>${config.tagBits} 位</b>
            <code>${groupBits(decoded.tagBinary)}</code>
            <small>${bitRange(tagHigh, config.tagBits)} · 值 ${decoded.tag}</small>
          </button>
          <button type="button" class="cm-field cm-field-index" data-field="index" data-visual-object-id="cache.address.index" data-node-ref="cache-tag-array">
            <span>组索引 Index</span><b>${config.indexBits} 位</b>
            <code>${groupBits(decoded.indexBinary)}</code>
            <small>${bitRange(indexHigh, config.indexBits)} · 第 ${decoded.index} 组</small>
          </button>
          <button type="button" class="cm-field cm-field-offset" data-field="offset" data-visual-object-id="cache.address.offset" data-node-ref="cache-data-array">
            <span>块内偏移 Offset</span><b>${config.offsetBits} 位</b>
            <code>${groupBits(decoded.offsetBinary)}</code>
            <small>${bitRange(config.offsetBits - 1, config.offsetBits)} · 第 ${decoded.offset} B</small>
          </button>
        </div>
        <div class="cm-address-flow" aria-label="地址访问顺序">
          <span>CPU 地址</span><i>→</i>
          <span>索引第 ${decoded.index} 组</span><i>→</i>
          <span>并行比较 Tag ${decoded.tag}</span><i>→</i>
          <span>选择块内第 ${decoded.offset} 字节</span>
        </div>
      </section>`;
  }

  function recencyLabel(set, line) {
    if (!line.valid) return "—";
    const validLines = set.filter(item => item.valid).sort((left, right) => right.lastUsed - left.lastUsed);
    const rank = validLines.findIndex(item => item.way === line.way);
    return rank === 0 ? "MRU" : rank === validLines.length - 1 ? "LRU" : `第 ${rank + 1}`;
  }

  function cacheLineMarkup(line, set, config, activeWay, setIndex) {
    const dataCells = Array.from({ length: Math.min(8, config.blockBytes) }, (_, index) =>
      `<i>${line.valid ? `+${index}` : "—"}</i>`
    ).join("");
    return `
      <div class="cm-cache-line ${activeWay === line.way ? "is-active" : ""}">
        <b class="cm-way-label">路 ${line.way}</b>
        <button type="button" class="cm-line-field cm-line-valid" data-field="valid" data-visual-object-id="cache.line.set-${setIndex}.way-${line.way}.valid" data-node-ref="cache-line-meta">
          <small>Valid</small><strong>${line.valid ? 1 : 0}</strong>
        </button>
        <button type="button" class="cm-line-field cm-line-tag" data-field="tag" data-visual-object-id="cache.line.set-${setIndex}.way-${line.way}.tag" data-node-ref="cache-tag-array">
          <small>Tag</small><strong>${line.valid ? line.tag : "—"}</strong>
        </button>
        <button type="button" class="cm-line-field cm-line-dirty" data-field="dirty" data-visual-object-id="cache.line.set-${setIndex}.way-${line.way}.dirty" data-node-ref="cache-line-meta">
          <small>Dirty</small><strong>${line.valid ? Number(line.dirty) : "—"}</strong>
        </button>
        <button type="button" class="cm-line-field cm-line-lru" data-field="lru" data-visual-object-id="cache.line.set-${setIndex}.way-${line.way}.lru" data-node-ref="cache-line-meta">
          <small>LRU</small><strong>${recencyLabel(set, line)}</strong>
        </button>
        <button type="button" class="cm-line-field cm-line-data" data-field="data" data-visual-object-id="cache.line.set-${setIndex}.way-${line.way}.data" data-node-ref="cache-data-array">
          <small>数据块 ${config.blockBytes} B</small><span>${dataCells}</span>
        </button>
      </div>`;
  }

  function renderLineVisual(state) {
    const decoded = decodeAddress(state.address, state.config);
    const selectedSet = state.simulation.lastEvent?.setIndex ?? decoded.index;
    const set = state.simulation.sets[selectedSet];
    const activeWay = state.simulation.lastEvent?.setIndex === selectedSet
      ? state.simulation.lastEvent.wayIndex
      : -1;
    return `
      <section class="cm-visual cm-line-visual" aria-label="Cache 行字段结构">
        <div class="cm-line-heading">
          <div><b>Cache 第 ${selectedSet} 组</b><span>${state.config.ways} 路并行候选</span></div>
          <p>每一行都由控制字段、标记和完整数据块组成；模拟执行后，内容会在这里同步更新。</p>
        </div>
        <div class="cm-line-header" aria-hidden="true">
          <span>路</span><span>有效位</span><span>标记</span><span>修改位</span><span>替换状态</span><span>数据块副本</span>
        </div>
        <div class="cm-cache-lines">
          ${set.map(line => cacheLineMarkup(line, set, state.config, activeWay, selectedSet)).join("")}
        </div>
        <div class="cm-line-link">
          <span>地址 Tag</span><i>→ 比较有效行 →</i><span>命中路</span><i>→ Offset 选字节 →</i><span>CPU</span>
        </div>
      </section>`;
  }

  function mappingSetMarkup(state) {
    const event = state.simulation.lastEvent;
    const setIndex = event?.setIndex ?? 0;
    const set = state.simulation.sets[setIndex];
    return `
      <div class="cm-mapping-set">
        <header><b>Cache 组 ${setIndex}</b><span>只在本组 ${state.config.ways} 路内查找</span></header>
        ${set.map(line => `
          <div class="cm-mapping-way ${event?.wayIndex === line.way ? "is-active" : ""}">
            <b>路 ${line.way}</b>
            <span>V=${Number(line.valid)}</span>
            <span>Tag=${line.valid ? line.tag : "—"}</span>
            <span>${recencyLabel(set, line)}</span>
            <strong>${line.valid ? `主存块 ${line.blockNumber}` : "空行"}</strong>
          </div>`).join("")}
      </div>`;
  }

  function renderMappingVisual(state) {
    const event = state.simulation.lastEvent;
    const attempts = state.simulation.hits + state.simulation.misses;
    const hitRate = attempts ? `${Math.round(state.simulation.hits / attempts * 100)}%` : "—";
    const resultClass = event?.result === "hit" ? "is-hit" : event ? "is-miss" : "";
    return `
      <section class="cm-visual cm-mapping-visual" aria-label="组相联 Cache 访问与 LRU 模拟">
        <div class="cm-sequence-controls">
          <label>主存块访问序列
            <input id="cmSequenceInput" type="text" value="${state.sequence.join(", ")}"
              aria-label="以逗号分隔的主存块号">
          </label>
          <button id="cmApplySequence" type="button">应用序列</button>
          <button id="cmResetSequence" type="button">重置</button>
          <button id="cmNextAccess" type="button" class="primary">下一次访问</button>
        </div>
        <div class="cm-sequence" aria-label="访问进度">
          ${state.sequence.map((block, index) => `
            <button type="button" data-sequence-index="${index}"
              class="${index < state.stepIndex ? "is-done" : ""} ${index === state.stepIndex ? "is-current" : ""}">
              <small>${index + 1}</small><b>块 ${block}</b>
            </button>`).join("")}
        </div>
        <div class="cm-mapping-grid">
          <div class="cm-memory-block">
            <small>当前主存块</small>
            <strong>${event ? event.blockNumber : "—"}</strong>
            <span>${event ? `块号 mod ${state.config.setCount}` : "等待访问"}</span>
          </div>
          <div class="cm-map-arrow">
            <span>${event ? `组号 ${event.setIndex}` : "组索引"}</span><i>→</i>
            <span>${event ? `Tag ${event.tag}` : "标记"}</span>
          </div>
          ${mappingSetMarkup(state)}
          <div class="cm-access-result ${resultClass}">
            <small>本次结果</small>
            <strong>${event ? resultLabel(event.result) : "尚未开始"}</strong>
            <span>${event?.evictedBlock !== null && event?.evictedBlock !== undefined
              ? `淘汰主存块 ${event.evictedBlock}`
              : event ? `使用第 ${event.wayIndex} 路` : "点击“下一次访问”逐步演示"}</span>
          </div>
        </div>
        <div class="cm-simulation-stats">
          <span>访问 <b>${attempts}</b></span>
          <span>命中 <b>${state.simulation.hits}</b></span>
          <span>缺失 <b>${state.simulation.misses}</b></span>
          <span>命中率 <b>${hitRate}</b></span>
        </div>
      </section>`;
  }

  function parseSequence(value) {
    const entries = String(value).split(/[,，\s]+/).filter(Boolean).map(Number);
    if (!entries.length || entries.some(item => !Number.isInteger(item) || item < 0)) {
      throw new Error("访问序列必须由非负整数块号组成");
    }
    return entries.slice(0, 24);
  }

  function mount(host, options = {}) {
    if (!host || typeof document === "undefined") return null;
    if (host.__cacheMechanismCleanup) host.__cacheMechanismCleanup();
    const state = {
      activeView: options.activeView || "address",
      config: deriveConfig(options.config || DEFAULT_CONFIG),
      address: clampAddress(options.address ?? DEFAULT_CONFIG.address, options.config?.addressBits || DEFAULT_CONFIG.addressBits),
      sequence: [...(options.sequence || DEFAULT_CONFIG.sequence)],
      stepIndex: -1,
      simulation: createSimulation(options.config || DEFAULT_CONFIG),
      selectedDetail: FIELD_DETAILS.tag
    };

    host.innerHTML = `
      <section class="cache-mechanism" aria-label="Cache 机制演示">
        <div class="cm-toolbar">
          <div class="cm-tabs" role="tablist" aria-label="选择 Cache 机制">
            <button type="button" data-cm-view="address" role="tab">地址拆分</button>
            <button type="button" data-cm-view="line" role="tab">Cache 行结构</button>
            <button type="button" data-cm-view="mapping" role="tab">组相联与 LRU</button>
          </div>
          <div class="cm-config">
            <label>地址
              <select id="cmAddressBits">
                <option value="16">16 位</option><option value="24">24 位</option><option value="32">32 位</option>
              </select>
            </label>
            <label>数据区
              <select id="cmCacheBytes">
                <option value="256">256 B</option><option value="1024">1 KiB</option><option value="4096">4 KiB</option>
              </select>
            </label>
            <label>块大小
              <select id="cmBlockBytes">
                <option value="16">16 B</option><option value="32">32 B</option><option value="64">64 B</option>
              </select>
            </label>
            <label>关联度
              <select id="cmWays">
                <option value="1">直接映射</option><option value="2">2 路</option><option value="4">4 路</option>
              </select>
            </label>
          </div>
        </div>
        <div id="cmVisualHost"></div>
        <p id="cmSelectedDetail" class="cm-selected-detail" aria-live="polite"></p>
      </section>`;

    const visualHost = host.querySelector("#cmVisualHost");
    const detailHost = host.querySelector("#cmSelectedDetail");
    const selectValues = () => {
      host.querySelector("#cmAddressBits").value = String(state.config.addressBits);
      host.querySelector("#cmCacheBytes").value = String(state.config.cacheBytes);
      host.querySelector("#cmBlockBytes").value = String(state.config.blockBytes);
      host.querySelector("#cmWays").value = String(state.config.ways);
    };
    const announceDetail = (detail, visualObjectId = detail.visualObjectId) => {
      state.selectedDetail = detail;
      detailHost.textContent = `${detail.title}：${detail.text}`;
      host.dispatchEvent(new CustomEvent("hardware-mechanism-select", {
        bubbles: true,
        detail: {
          sceneId: options.scene?.id || "cache",
          rendererId: "cache",
          viewId: state.activeView,
          visualObjectId,
          title: detail.title,
          type: detail.type || "Cache 机制图元",
          explanation: detail.text,
          position: `位于“Cache 内部结构”的“${state.activeView}”机制视图中。`,
          connections: (detail.relatedNodeIds || []).map(nodeId => `显式关联结构节点｜${nodeId}`),
          relatedNodeIds: detail.relatedNodeIds || [],
          relatedEdgeIds: detail.relatedEdgeIds || [],
          conceptIds: detail.conceptIds || [],
          knowledgeCardIds: detail.knowledgeCardIds || []
        }
      }));
    };
    const resetSimulation = () => {
      state.stepIndex = -1;
      state.simulation = createSimulation(state.config);
    };
    const render = () => {
      host.querySelectorAll("[data-cm-view]").forEach(button => {
        const selected = button.dataset.cmView === state.activeView;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-selected", String(selected));
      });
      if (state.activeView === "address") visualHost.innerHTML = renderAddressVisual(state);
      else if (state.activeView === "line") visualHost.innerHTML = renderLineVisual(state);
      else visualHost.innerHTML = renderMappingVisual(state);
      detailHost.textContent = `${state.selectedDetail.title}：${state.selectedDetail.text}`;
    };
    const runTo = targetIndex => {
      resetSimulation();
      for (let index = 0; index <= targetIndex && index < state.sequence.length; index += 1) {
        accessBlock(state.simulation, state.sequence[index]);
        state.stepIndex = index;
      }
      render();
    };

    selectValues();
    const handleClick = event => {
      const viewButton = event.target.closest("[data-cm-view]");
      if (viewButton) {
        state.activeView = viewButton.dataset.cmView;
        render();
        announceDetail(state.selectedDetail);
        return;
      }
      const fieldButton = event.target.closest("[data-field]");
      if (fieldButton && FIELD_DETAILS[fieldButton.dataset.field]) {
        announceDetail(
          FIELD_DETAILS[fieldButton.dataset.field],
          fieldButton.dataset.visualObjectId || FIELD_DETAILS[fieldButton.dataset.field].visualObjectId
        );
        return;
      }
      const sequenceButton = event.target.closest("[data-sequence-index]");
      if (sequenceButton) {
        runTo(Number(sequenceButton.dataset.sequenceIndex));
        return;
      }
      if (event.target.closest("#cmNextAccess")) {
        runTo((state.stepIndex + 1) % state.sequence.length);
        return;
      }
      if (event.target.closest("#cmResetSequence")) {
        resetSimulation();
        render();
        return;
      }
      if (event.target.closest("#cmApplySequence")) {
        try {
          state.sequence = parseSequence(host.querySelector("#cmSequenceInput").value);
          resetSimulation();
          render();
        } catch (error) {
          detailHost.textContent = error.message;
        }
      }
    };

    const handleChange = event => {
      if (event.target.id === "cmAddressInput") {
        const cleaned = event.target.value.trim();
        const parsed = cleaned.toLowerCase().startsWith("0x")
          ? Number.parseInt(cleaned.slice(2), 16)
          : Number.parseInt(cleaned, 10);
        if (Number.isFinite(parsed)) state.address = clampAddress(parsed, state.config.addressBits);
        render();
        return;
      }
      if (!["cmAddressBits", "cmCacheBytes", "cmBlockBytes", "cmWays"].includes(event.target.id)) return;
      state.config = deriveConfig({
        addressBits: host.querySelector("#cmAddressBits").value,
        cacheBytes: host.querySelector("#cmCacheBytes").value,
        blockBytes: host.querySelector("#cmBlockBytes").value,
        ways: host.querySelector("#cmWays").value
      });
      state.address = clampAddress(state.address, state.config.addressBits);
      resetSimulation();
      render();
    };

    host.addEventListener("click", handleClick);
    host.addEventListener("change", handleChange);

    render();
    announceDetail(state.selectedDetail);
    host.__cacheMechanismState = state;
    host.__cacheMechanismCleanup = () => {
      host.removeEventListener("click", handleClick);
      host.removeEventListener("change", handleChange);
    };
    return state;
  }

  function unmount(host) {
    if (!host) return;
    host.__cacheMechanismCleanup?.();
    host.replaceChildren();
    delete host.__cacheMechanismState;
    delete host.__cacheMechanismCleanup;
  }

  return {
    version: 1,
    DEFAULT_CONFIG,
    deriveConfig,
    decodeAddress,
    createSimulation,
    accessBlock,
    runSequence,
    parseSequence,
    mount,
    unmount
  };
});

;window.StudyDeskLoading?.confirmScript("assets/hardware/cache-mechanism.js");
