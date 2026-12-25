// Lưu trong trình duyệt (IndexedDB). Ảnh nằm riêng ở "blobs" để mỗi lần sửa chỉ ghi phần chữ.
let db;
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function openStore() {
  const r = indexedDB.open('mindmap-studio', 2);
  r.onupgradeneeded = () => {
    const d = r.result, mk = (n, o) => d.objectStoreNames.contains(n) ? null : d.createObjectStore(n, o);
    mk('kv'); mk('maps', { keyPath: 'id' }); mk('blobs'); mk('files');
    mk('snaps', { keyPath: 'sid', autoIncrement: true })?.createIndex('mapId', 'mapId');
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
// Ghi âm nằm ở "files" dạng Blob, chỉ đọc khi cần.
export const putFile = (k, b) => req(os('files', 'readwrite').put(b, k));
export const getFile = k => req(os('files').get(k));
export const delFile = k => req(os('files', 'readwrite').delete(k));
export const fileKeys = () => req(os('files').getAllKeys());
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
