window.StudyDeskLoading = (() => {
  const plan = window.studyDeskLoadPlan;
  const get = id => document.getElementById(id);
  const overview = get("loadOverview");
  const bar = get("loadBar"), count = get("loadCount"), message = get("startupMessage");
  const resume = get("startupResume"), reload = get("startupRetry");
  const confirmedScripts = new Set(), loaded = new Set();
  const sections = Object.fromEntries(Object.entries(plan.sections).map(([id, section]) => [id, {
    ...section, id, state: id === "core" ? "loading" : "waiting", waiters: []
  }]));
  const groups = plan.statusGroups.map(group => ({ ...group, element: get(`loadGroup-${group.id}`) }));
  const files = new Set(Object.values(sections).flatMap(section => section.blocks));
  let stageIndex = 0, tasks, onReady, running = null, slowTimer, mustReload = false;

  function render() {
    bar.value = loaded.size;
    count.textContent = `已加载 ${loaded.size} / ${plan.total} 块`;
    bar.setAttribute("aria-valuetext", count.textContent);
    for (const group of groups) {
      const complete = group.sections.every(id => sections[id].state === "ready");
      if (group.element.dataset.complete === String(complete)) continue;
      group.element.dataset.complete = String(complete);
      group.element.querySelector(".load-mark").textContent = complete ? "✓" : "✕";
      group.element.querySelector("[data-completion]").textContent = complete ? "已完成" : "未完成";
    }
  }

  function groupLabels(state) {
    return groups.filter(group => group.sections.some(id => sections[id].state === state))
      .map(group => group.label).join("、");
  }

  async function runSection(section) {
    const load = tasks[section.id];
    try { await load(); }
    catch (error) {
      if (error.reloadPage) throw error;
      await new Promise(resolve => setTimeout(resolve, 600));
      await load();
    }
    if (!section.blocks.every(block => loaded.has(block))) {
      throw Object.assign(new Error(`部分资料未就绪：${section.label}`), { reloadPage: true });
    }
  }

  function watchProgress() {
    clearTimeout(slowTimer);
    const labels = groupLabels("loading");
    if (!labels) return;
    reload.hidden = true;
    delete overview.dataset.attention;
    const text = `正在加载 ${labels}`;
    if (message.textContent !== text) message.textContent = text;
    slowTimer = setTimeout(() => {
      message.textContent = `${labels}等待响应较久，仍在尝试。可重新打开页面。`;
      reload.hidden = false;
      overview.dataset.attention = "true";
    }, 12000);
  }

  function blockReady(block) {
    if (!files.has(block) || loaded.has(block)) return;
    loaded.add(block);
    render();
    watchProgress();
  }

  function setSection(section, state, error) {
    section.state = state;
    section.error = error;
    if (state === "ready" || state === "failed") {
      for (const waiter of section.waiters.splice(0)) {
        if (error) waiter.reject(error); else waiter.resolve();
      }
    }
    render();
    watchProgress();
  }

  async function run() {
    resume.hidden = true;
    reload.hidden = true;
    delete overview.dataset.attention;
    while (stageIndex < plan.phases.length) {
      const batch = plan.phases[stageIndex].map(id => sections[id]).filter(section => section.state !== "ready");
      for (const section of batch) setSection(section, "loading");
      await Promise.all(batch.map(async section => {
        try {
          await runSection(section);
          setSection(section, "ready");
          onReady?.(section.id);
        } catch (error) {
          setSection(section, "failed", error);
          console.error(error);
        }
      }));
      const failed = batch.filter(section => section.state === "failed");
      if (failed.length) {
        mustReload = failed.some(section => section.error?.reloadPage);
        message.textContent = `${groupLabels("failed")}加载失败。`;
        resume.hidden = mustReload;
        reload.hidden = !mustReload;
        overview.dataset.attention = "true";
        return;
      }
      stageIndex++;
    }
    message.textContent = "全部板块资料已就绪。";
  }

  function retry() {
    if (!tasks || mustReload || running) return running;
    running = run().finally(() => { running = null; });
    return running;
  }

  resume.onclick = retry;
  return {
    start(handlers, sectionReady) {
      tasks = handlers;
      onReady = sectionReady;
      blockReady("core");
      setSection(sections.core, "ready");
      return retry();
    },
    isReady(id) { return !sections[id] || sections[id].state === "ready"; },
    waitFor(id) {
      const section = sections[id];
      if (!section || section.state === "ready") return null;
      if (section.state === "failed") return Promise.reject(section.error);
      return new Promise((resolve, reject) => section.waiters.push({ resolve, reject }));
    },
    retry,
    styleReady: blockReady,
    confirmScript(file) { confirmedScripts.add(file); },
    scriptReady(url) {
      if (!confirmedScripts.has(url.split("?")[0])) {
        const error = new Error(`脚本未成功执行：${url}`);
        error.reloadPage = true;
        throw error;
      }
      blockReady(url);
    }
  };
})();
