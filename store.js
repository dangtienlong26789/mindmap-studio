// Lưu trong trình duyệt (IndexedDB). Ảnh nằm riêng ở "blobs" để mỗi lần sửa chỉ ghi phần chữ.
let db;
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function openStore() {
  const r = indexedDB.open('mindmap-studio', 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    d.createObjectStore('kv'); d.createObjectStore('maps', { keyPath: 'id' }); d.createObjectStore('blobs');
    d.createObjectStore('snaps', { keyPath: 'sid', autoIncrement: true }).createIndex('mapId', 'mapId');
  };
  db = await req(r);
  navigator.storage?.persist?.().catch(() => {});
}
const os = (n, m = 'readonly') => db.transaction(n, m).objectStore(n);
export const get = k => req(os('kv').get(k));
export const set = (k, v) => req(os('kv', 'readwrite').put(v, k));
export const allMaps = () => req(os('maps').getAll());
export const putMap = m => req(os('maps', 'readwrite').put(m));
export const delMap = id => req(os('maps', 'readwrite').delete(id));
export const putBlob = (id, d) => req(os('blobs', 'readwrite').put(d, id));
export async function allBlobs() {
  const s = os('blobs'), [k, v] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
  return new Map(k.map((x, i) => [x, v[i]]));
}
export async function snapshot(mapId, data, why) {
  await req(os('snaps', 'readwrite').add({ mapId, at: Date.now(), why, data: structuredClone(data) }));
  const keys = await req(os('snaps').index('mapId').getAllKeys(mapId));
  if (keys.length > 30) { const s = os('snaps', 'readwrite'); keys.slice(0, keys.length - 30).forEach(k => s.delete(k)); }
}
export const snaps = mapId => req(os('snaps').index('mapId').getAll(mapId));
