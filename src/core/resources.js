const StudyDeskRelease = (() => {
  const requests = new Map();
  const styles = new Map();
  const records = {};
  const lists = { cards: SEED_ENTRIES, terms: GLOSSARY_TERMS };

  function inventory(items, { buckets, urls }) {
    const byId = new Map();
    const pending = new Map();
    for (const [index, item] of items.entries()) {
      byId.set(item.id, item);
      const url = urls[buckets[index]];
      if (url) pending.set(item, url);
    }
    return { byId, pending };
  }

  function load(url) {
    if (requests.has(url)) return requests.get(url);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url;
      script.onload = () => {
        try {
          window.StudyDeskLoading?.scriptReady(url);
          resolve();
        } catch (error) { reject(error); }
      };
      script.onerror = () => {
        requests.delete(url);
        script.remove();
        reject(new Error(`无法载入 ${url}`));
      };
      document.body.append(script);
    });
    requests.set(url, promise);
    return promise;
  }

  async function loadBatch(values, task, concurrency = 4) {
    let next = 0, failure;
    async function worker() {
      while (!failure && next < values.length) {
        const value = values[next++];
        try { await task(value); }
        catch (error) { if (!failure) failure = error; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(values.length, concurrency) }, worker));
    if (failure) throw failure;
  }

  function recordUrl(kind, record) {
    return records[kind]?.pending.get(record);
  }

  function loadRecord(kind, record) {
    const url = recordUrl(kind, record);
    return url ? load(url).then(() => {
      if (recordUrl(kind, record)) throw new Error(`找不到资料 ${record.id}`);
    }) : null;
  }

  async function loadAll(kind) {
    const { pending } = records[kind];
    const urls = [...new Set(pending.values())];
    await loadBatch(urls, load);
    if (pending.size) throw new Error("部分搜索资料缺失");
  }

  const api = {
    metadata: STUDY_DESK_CONTENT,
    loadStyle(group) {
      const marker = document.querySelector(`meta[data-resource-style="${group}"]`);
      if (!marker) return null;
      if (styles.has(group)) return styles.get(group);
      const request = new Promise((resolve, reject) => {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = marker.dataset.styleHref;
        link.onload = () => {
          window.StudyDeskLoading.styleReady(marker.dataset.styleHref);
          resolve();
        };
        link.onerror = () => {
          styles.delete(group);
          link.remove();
          reject(new Error(`无法载入 ${marker.dataset.styleHref}`));
        };
        marker.parentNode.insertBefore(link, marker.nextSibling);
      });
      styles.set(group, request);
      return request;
    },
    hasCatalogue: kind => Boolean(records[kind]),
    async loadCatalogue(kind) {
      if (!records[kind]) await load(STUDY_DESK_CONTENT.indexes[kind]);
      if (!records[kind]) throw new Error("缺少资料索引");
    },
    installCatalogue(kind, values, index, relations) {
      const items = lists[kind];
      const first = new Map(items.map(item => [item.id, item]));
      const merged = values.map(value => first.get(value.id) || value);
      items.splice(0, items.length, ...merged);
      records[kind] = inventory(items, index);
      if (relations) api.termRelations = relations;
    },
    install(kind, values) {
      const { byId, pending } = records[kind];
      for (const value of values) {
        const item = byId.get(value.id);
        Object.assign(item, value);
        pending.delete(item);
      }
    },
    cardDetail: record => loadRecord("cards", record),
    termDetail: record => loadRecord("terms", record),
    loadAllCards: () => loadAll("cards"),
    loadAllTerms: () => loadAll("terms"),
    setAtlas(atlas) { api.atlas = atlas; },
    installScene(scene) { Object.assign(api.atlas.structures[scene.id], scene, { url: null }); },
    sceneDetail(id) {
      const scene = api.atlas.structures[id];
      return scene?.url ? load(scene.url).then(() => {
        if (scene.url) throw new Error(`找不到场景 ${id}`);
      }) : null;
    },
    mechanism(id) {
      if (id === "cache") return window.CacheMechanismVisual;
      if (id === "shapes") return window.ComputerOrganizationMechanismVisuals;
    },
    loadMechanism(id) {
      return api.mechanism(id) ? null : load(api.atlas.mechanismUrls[id]).then(() => {
        if (!api.mechanism(id)) throw new Error(`找不到演示 ${id}`);
      });
    },
    async loadAllHardware() {
      const { structures, mechanismUrls } = api.atlas;
      await loadBatch(Object.keys(structures), id => api.sceneDetail(id));
      await loadBatch(Object.keys(mechanismUrls), id => api.loadMechanism(id));
    }
  };
  window.StudyDeskRelease = api;
  return api;
})();
