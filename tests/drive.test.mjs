// Chạy: node --test tests/drive.test.mjs. Drive được giả lập, không gọi Google thật.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto';
globalThis.sessionStorage = { getItem: () => JSON.stringify({ t: 'x', exp: Date.now() + 9e9 }), setItem() {}, removeItem() {} }; globalThis.document = { querySelector: () => null };
const C = await import('../core.js'), G = await import('../drive.js'), DIR = 'application/vnd.google-apps.folder';
let files, seq = 0, bad = null, sess = new Map(), log = [];
const md5 = t => createHash('md5').update(t).digest('hex'), pub = ({ body, ...r }) => r, isCay = f => /\.cay\.json$/.test(f.name);
const add = (o, b = '') => { const id = 'f' + ++seq; files.set(id, { id, parents: [], appProperties: {}, trashed: false, mimeType: 'application/json', ...o, body: b, md5Checksum: md5(b), modifiedTime: new Date(1e12 + seq * 1000).toISOString() }); return id; };
globalThis.fetch = async (url, opt = {}) => {
  const u = new URL(url), m = opt.method || 'GET', id = u.pathname.split('/files/')[1], R = (o, s = 200, h = {}) => new Response(typeof o === 'string' ? o : JSON.stringify(o), { status: s, headers: h });
  if (u.host === 'up') { const s = sess.get(u.pathname), t = await opt.body.text(); if (bad === 'net' && isCay(s.info)) throw new TypeError('Load failed'); if (bad === '403' && isCay(s.info)) return R({}, 403); log.push(s.info.name); if (!s.id) return R(pub(files.get(add(s.info, t)))); const f = files.get(s.id); Object.assign(f, s.info, { appProperties: { ...f.appProperties, ...s.info.appProperties }, body: t, md5Checksum: md5(t), modifiedTime: new Date(1e12 + ++seq * 1000).toISOString() }); return R(pub(f)); }
  if (id && !files.has(id)) return R({}, 404);
  if (u.pathname.startsWith('/upload')) { const k = '/s' + ++seq; sess.set(k, { id, info: JSON.parse(opt.body) }); return R({}, 200, { Location: 'https://up' + k }); }
  if (!id) return R({ files: [...files.values()].filter(f => !f.trashed).map(pub) });
  if (m === 'PATCH') { Object.assign(files.get(id), JSON.parse(opt.body)); return R(pub(files.get(id))); }
  return u.searchParams.get('alt') ? R(files.get(id).body) : R(pub(files.get(id)));
};
const device = () => { const h = { maps: new Map(), folders: [], blobs: new Map(), progress: {}, progressDirty: 0, progressMd5: '', files: {}, snaps: [], saveMap: async () => {}, saveBlob: async (i, v) => h.blobs.set(i, v), saveFolders: async () => {}, saveProgress: async p => { h.progress = p; }, snapshot: async (i, d, w) => h.snaps.push([w, structuredClone(d)]), dropMap: async r => h.maps.delete(r.id), getFile: async () => null, saveFiles: async () => {} }; return h; };
const edit = (h, f) => { const r = h.maps.get('m1'); f(r.data.root.children[0]); r.dirty = true; r.stamp = (r.stamp || 0) + 1; r.data.revision++; }, cayF = () => [...files.values()].filter(f => isCay(f) && !f.trashed), cay = () => JSON.parse(cayF()[0].body), full = () => JSON.parse([...files.values()].find(f => /mindmap\.json$/.test(f.name)).body);
const setup = async () => { files = new Map(); bad = null; log = []; const root = add({ name: 'R', mimeType: DIR }), a = device(), b = device(), m = { ...C.newMap('Thuốc'), id: 'm1' }; m.root.children = [{ ...C.newNode('X', 'Liều 10 mg\nHỏi: Liều?\nĐáp: 10 mg'), id: 'x' }]; a.maps.set('m1', { id: 'm1', data: m, dirty: true }); await G.syncAll(a, root); await G.syncAll(b, root); return { a, b, go: h => G.syncAll(h, root) }; };
const text = o => JSON.stringify(o);

test('tệp cây ghi hỏng: báo ra, nhớ lại, vòng sau tự ghi lại dù không sửa gì', async () => {
  for (const how of ['net', '403']) {
    const { a, go } = await setup(); edit(a, n => { n.notes = n.notes.replaceAll('10 mg', '5 mg'); }); bad = how; const r = await go(a);
    assert.deepEqual(r.cayFail, ['Thuốc']); assert.ok(a.maps.get('m1').cayBad); assert.equal(a.maps.get('m1').dirty, false); assert.match(text(full()), /5 mg/); assert.match(text(cay()), /10 mg/);
    bad = null; assert.deepEqual((await go(a)).cayFail, []); assert.match(text(cay()), /5 mg/); assert.doesNotMatch(text(cay()), /10 mg/); assert.equal(a.maps.get('m1').cayBad, undefined);
  }
});
test('tệp cây cũ từ trước, không có dấu md5: vòng đầu ghi lại một lần, sau đó không ghi nữa', async () => {
  const { a, b, go } = await setup(), f = cayF()[0]; f.appProperties = { mapId: 'm1' }; f.body = '{"cũ":1}'; log = [];
  await go(a); assert.deepEqual(log, ['Thuốc.cay.json']); assert.equal(cay().cũ, undefined); await go(a); await go(b); await go(a); assert.equal(log.length, 1); assert.equal(cayF().length, 1);
});
test('tệp cây bị xóa hoặc vào thùng rác: tạo lại đúng một tệp', async () => {
  for (const kill of [f => files.delete(f.id), f => { f.trashed = true; }]) { const { a, b, go } = await setup(); kill(cayF()[0]); await go(a); await go(b); await go(a); assert.equal(cayF().length, 1); edit(a, n => { n.notes += '\nthêm'; }); await go(a); assert.equal(cayF().length, 1); assert.match(text(cay()), /thêm/); }
});
test('tệp cây luôn khớp tệp chính sau khi hai máy sửa xen kẽ', async () => {
  const { a, b, go } = await setup(); for (let i = 0; i < 6; i++) { edit(i % 2 ? a : b, n => { n.notes = `lần ${i}\n` + n.notes; }); await go(i % 2 ? a : b); assert.equal(text(cay()), text(C.lightMap(C.normalizeMap(full())))); }
});
test('hai máy: một máy sửa liều, máy kia thêm ý, bản gộp không còn liều cũ và có trong Lịch sử', async () => {
  const { a, b, go } = await setup(); edit(a, n => { n.notes = n.notes.replaceAll('10 mg', '5 mg'); }); await go(a); edit(b, n => { n.notes = n.notes.replace('Liều 10 mg', 'Liều 10 mg\nTheo dõi huyết áp'); }); const r = await go(b); await go(a);
  assert.equal(r.merged.length, 1); assert.equal(b.snaps.length, 2); for (const h of [a, b]) { const n = h.maps.get('m1').data.root.children[0]; assert.equal(n.notes, 'Liều 5 mg\nTheo dõi huyết áp\nHỏi: Liều?\nĐáp: 5 mg'); assert.deepEqual(C.clashesOf(n), []); } assert.doesNotMatch(text(cay()), /10 mg/);
});
test('hai máy sửa cùng một liều: cả hai máy thấy chờ chọn, chọn ở một máy là xong ở cả hai', async () => {
  const { a, b, go } = await setup(), x = h => h.maps.get('m1').data.root.children[0]; edit(a, n => { n.notes = n.notes.replaceAll('10 mg', '5 mg'); }); await go(a); edit(b, n => { n.notes = n.notes.replaceAll('10 mg', '7 mg'); }); await go(b); await go(a);
  for (const h of [a, b]) { assert.equal(C.clashesOf(x(h)).length, 2); assert.doesNotMatch(x(h).notes, /10 mg/); }
  edit(a, n => { for (let c; (c = C.clashesOf(n)[0]);) C.settle(n, c, /5 mg/.test(c.a) ? 'a' : 'b'); }); await go(a); await go(b); await go(a);
  for (const h of [a, b]) { assert.equal(x(h).notes, 'Liều 5 mg\nHỏi: Liều?\nĐáp: 5 mg'); assert.equal(C.clashesOf(x(h)).length, 0); assert.equal(h.maps.get('m1').dirty, false); }
});
