// Keep large snapshots outside the synchronous localStorage draft quota.
const interval = 60_000;
const limit = 30;

function historyStore(scope, entry) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('doudou-valley-editor-history', 1);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore('scenes', { autoIncrement: true });
      store.createIndex('scope', 'scope');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('scenes', entry ? 'readwrite' : 'readonly', { durability: 'strict' });
      const store = tx.objectStore('scenes');
      const index = store.index('scope');
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      db.close();
      if (!entry) {
        const list = index.getAll(scope);
        list.onsuccess = () => { result = list.result.reverse(); };
        return;
      }
      store.add({ scope, ...entry });
      const keys = index.getAllKeys(scope);
      keys.onsuccess = () => {
        for (const key of keys.result.slice(0, -limit)) store.delete(key);
      };
    };
  });
}

async function saveFile(scene) {
  const response = await fetch('/api/scene-backup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout?.(10000),
    body: JSON.stringify(scene),
  });
  if (!response.ok) throw Error('写入地图文件失败');
}

export function createBackups(scope, onFailure) {
  const disk = document.documentElement.hasAttribute('data-scene-backup');
  let initial, last = '', time = 0, timer, pending;
  let browserWrite = Promise.resolve(), diskWrite = Promise.resolve();
  const failures = new Set();

  async function attempt(name, save) {
    try {
      await save();
      failures.delete(name);
    } catch {
      if (!failures.has(name)) onFailure(name + '备份失败，请按 Ctrl+S 导出 JSON');
      failures.add(name);
    }
  }

  function write(scene, data) {
    const retry = data === last;
    last = data;
    time = Date.now();
    const entry = { time, scene };
    // A slow or unavailable server must not block browser saves or recovery.
    if (!retry || failures.has('浏览器'))
      browserWrite = browserWrite.then(() => attempt('浏览器', () => historyStore(scope, entry)));
    if (typeof __DEV_EDITOR__ === 'undefined' && disk && (!retry || failures.has('磁盘')))
      diskWrite = diskWrite.then(() => attempt('磁盘', () => saveFile(scene)));
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (pending) write(pending.scene, pending.data);
    pending = null;
  }

  function content(scene) {
    return JSON.stringify({ ...scene, camera: undefined });
  }

  function save(scene, force = false) {
    // Camera movement still updates the draft, but must not evict map versions.
    const data = content(scene);
    if ((data === last && !failures.size) || (!force && !time && data === initial)) {
      pending = null;
      return;
    }
    if (pending?.data !== data) pending = { scene: { ...JSON.parse(data), camera: scene.camera }, data };
    else pending.scene.camera = scene.camera;
    const wait = time + interval - Date.now();
    if (force || wait <= 0) flush();
    else timer ??= setTimeout(flush, wait);
  }

  return {
    save, flush, disk, failures,
    start(scene) { initial = content(scene); },
    async list(current) {
      await browserWrite;
      const entries = await historyStore(scope);
      if (entries.length) entries[0].current = content(current) === content(entries[0].scene);
      return entries;
    },
  };
}
