/* 本機儲存（IndexedDB，只在這台電腦的這個瀏覽器） */
const Store = (() => {
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('konjac-workorder', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('list', { keyPath: 'id' }); r.result.createObjectStore('docs'); r.result.createObjectStore('kv'); };
  // 瀏覽器中途關掉連線（清理儲存空間、另一個分頁升級）時，下次重新開
  r.onsuccess = () => { const db = r.result; db.onclose = () => { dbp = null; }; db.onversionchange = () => { db.close(); dbp = null; }; ok(db); };
  r.onerror = () => no(r.error);
});
// 瀏覽器不給用 IndexedDB 時改放記憶體，功能照常，關閉分頁後消失
const mem = { list: new Map(), docs: new Map(), kv: new Map() };
const fake = { objectStore: n => ({
  getAll: () => ({ result: structuredClone([...mem[n].values()]) }),
  get: k => ({ result: structuredClone(mem[n].get(k)) }),
  put: (v, k) => mem[n].set(k ?? v.id, structuredClone(v)),
  delete: k => mem[n].delete(k),
  clear: () => mem[n].clear()
}) };
let temp = false;
async function run(stores, mode, fn) {
  let db;
  try { db = await open(); } catch { temp = true; return fn(fake)?.result; }
  let t;
  try { t = db.transaction(stores, mode); } catch { dbp = null; db = await open(); t = db.transaction(stores, mode); } // 連線正在關閉
  return new Promise((ok, no) => {
    const q = fn(t);
    t.oncomplete = () => ok(q?.result);
    t.onerror = t.onabort = () => no(t.error || new Error('儲存失敗'));
  });
}
return {
  get temp() { return temp; },
  list: () => run(['list'], 'readonly', t => t.objectStore('list').getAll()),
  doc: id => run(['docs'], 'readonly', t => t.objectStore('docs').get(id)),
  save: (row, doc) => run(['list', 'docs'], 'readwrite', t => { t.objectStore('list').put(row); if (doc) t.objectStore('docs').put(doc, row.id); }),
  del: id => run(['list', 'docs'], 'readwrite', t => { t.objectStore('list').delete(id); t.objectStore('docs').delete(id); }),
  get: k => run(['kv'], 'readonly', t => t.objectStore('kv').get(k)),
  set: (k, v) => run(['kv'], 'readwrite', t => { t.objectStore('kv').put(v, k); }),
  wipe: () => run(['list', 'docs', 'kv'], 'readwrite', t => { for (const s of ['list', 'docs', 'kv']) t.objectStore(s).clear(); })
};
})();
