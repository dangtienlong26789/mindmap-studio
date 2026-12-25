// Chạy: node tests/e2e.mjs [sơ-đồ.mindmap.json]  (cần Playwright). Drive được giả lập, không gọi Google thật.
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { createRequire } from 'node:module';
import { createHash } from 'node:crypto'; import assert from 'node:assert/strict'; import { isDeepStrictEqual } from 'node:util'; import * as C from '../core.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = new URL('..', import.meta.url), shots = process.env.SHOTS;
const srv = createServer(async (q, s) => { const p = q.url.split('?')[0]; try { const b = await readFile(new URL('.' + (p === '/' ? '/index.html' : p), dir)); s.setHeader('content-type', { js: 'text/javascript', css: 'text/css', html: 'text/html', svg: 'image/svg+xml' }[p.split('.').pop()] || 'text/html'); s.end(b); } catch { s.statusCode = 404; s.end(); } }).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const N = (id, t, n = '', c = []) => ({ ...C.newNode(t, n), id, children: c });
const seed = process.argv[2] ? await readFile(process.argv[2], 'utf8') : JSON.stringify({ ...C.newMap('Mẫu'), id: 'm1', root: N('r', 'Mẫu', '', [N('a', 'Cơ chế', '', [N('a1', 'Ý một', 'Giải thích\nKID: T-00000001'), N('a2', 'Ý hai', 'Khác')]), N('b', 'Chẩn đoán')]) });
/* Drive giả */
const F = new Map(); let seq = 0; const F_ = 'application/vnd.google-apps.folder', md5 = t => createHash('md5').update(t).digest('hex');
const put = (o, t) => { const id = o.id || 'd' + ++seq; F.set(id, { id, parents: ['root0'], trashed: false, modifiedTime: new Date(1e12 + ++seq * 1000).toISOString(), ...F.get(id), ...o, ...(t != null && { text: t, md5Checksum: md5(t) }) }); return F.get(id); };
put({ id: 'R', name: '10 Mindmap Studio', mimeType: F_ }); put({ id: 'S', name: 'Sản khoa', mimeType: F_, parents: ['R'] }); put({ id: 'M', name: 'TSG.mindmap.json', mimeType: 'application/json', parents: ['S'] }, seed);
const pub = f => { const { text, ...r } = f; return r; }, cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'Location' };
const sess = new Map();
async function drive(route) {
  const q = route.request(), u = new URL(q.url()), m = q.method(), J = (b, h) => route.fulfill({ status: 200, headers: { ...cors, ...h }, contentType: 'application/json', body: JSON.stringify(b) });
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors }); const id = u.pathname.split('/files/')[1];
  if (u.pathname.endsWith('/about')) return J({ user: { emailAddress: 'thu@example.com' } });
  if (u.searchParams.has('sid')) { const s = sess.get(u.searchParams.get('sid')); return J(pub(put(s, q.postData()))); }
  if (u.pathname.startsWith('/upload')) { const k = 's' + ++seq, b = q.postDataJSON(); sess.set(k, id ? { ...b, id } : { ...b, mimeType: 'application/json' }); return J({}, { Location: `https://www.googleapis.com/upload/x?sid=${k}` }); }
  if (m === 'GET' && !id) { const fo = /mimeType=/.test(u.searchParams.get('q')); return J({ files: [...F.values()].filter(f => !f.trashed && (!fo || f.mimeType === F_)).map(pub) }); }
  if (id && !F.has(id)) return route.fulfill({ status: 404, headers: cors, body: '{}' });
  if (m === 'GET') return u.searchParams.get('alt') ? route.fulfill({ status: 200, headers: cors, body: F.get(id).text }) : J(pub(F.get(id)));
  const b = q.postDataJSON(), add = u.searchParams.get('addParents'); if (add) b.parents = [add]; return J(pub(put(m === 'POST' ? b : { ...b, id })));
}
const br = await chromium.launch(), errors = [];
async function device(opt = {}) {
  const cx = await br.newContext({ viewport: { width: 1440, height: 860 }, colorScheme: 'dark', serviceWorkers: 'block', ...opt }); await cx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url.slice(0, -1) });
  await cx.route('https://www.googleapis.com/**', drive);
  await cx.route('https://accounts.google.com/**', r => r.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:o=>({requestAccessToken:()=>setTimeout(()=>o.callback({access_token:'t',expires_in:3600}),20)})}}}` }));
  const p = await cx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); await p.goto(url); await p.waitForSelector('#tree'); return p;
}
const ok = async p => { await p.waitForFunction(() => document.querySelector('#sync').className === 'ok', null, { timeout: 20000 }); };
const connect = async p => { await p.click('#sync'); await p.fill('#cid', '1-abc.apps.googleusercontent.com'); await p.click('[data-act=connect]'); await p.waitForSelector('.n.d0'); await ok(p); };
const force = async p => { await p.click('#sync'); await p.waitForTimeout(150); await ok(p); };
const drv = id => C.normalizeMap(JSON.parse(F.get(id).text)), snap = (p, n) => shots && p.screenshot({ path: `${shots}/${n}.png` }); const step = t => console.log('✓', t);

const A = await device(); await snap(A, '0-empty'); await connect(A); const m0 = drv('M'); assert.equal(await A.textContent('#title'), m0.root.title); assert.ok(await A.locator('.fo', { hasText: 'Sản khoa' }).count()); await snap(A, '1-map'); step('kết nối, nhận sơ đồ và thư mục từ Drive');
assert.equal(F.get('M').text, seed, 'chỉ mở xem thì không ghi lại tệp'); const cay = [...F.values()].find(f => /cay\.json$/.test(f.name)); assert.ok(cay && !cay.text.includes('base64') && cay.parents[0] === 'S'); step(`bản cây gọn cho Claude: ${cay.text.length} byte, tệp gốc ${seed.length} byte`);
/* gõ phím kiểu XMind */
await A.locator('.n.d0').click(); await A.keyboard.press('Tab'); await A.keyboard.type('Nhánh thử'); await A.keyboard.press('Enter'); await A.keyboard.press('Enter'); await A.keyboard.type('Nhánh hai'); await A.keyboard.press('Tab'); await A.keyboard.type('Con'); await A.keyboard.press('Enter'); await force(A);
let d = drv('M'), top = d.root.children.map(c => c.title); assert.deepEqual(top.slice(-2), ['Nhánh thử', 'Nhánh hai']); assert.equal(d.root.children.at(-1).children[0].title, 'Con'); step('Tab, Enter, gõ tên nhánh; đã lên Drive');
{ const keep = o => { const r = []; C.walk(m0.root, n => { const x = C.index(o.root).get(n.id)?.node; r.push(x && x.title === n.title && x.notes === n.notes && isDeepStrictEqual(x.attachments, n.attachments)); }); return r.every(Boolean); }; assert.ok(keep(d)); step(`${C.count(m0.root)} chủ đề cũ, ghi chú và ảnh còn nguyên`); }
/* sao chép vị trí, nhận bài học, nhập lại, hoàn tác */
await A.click('[data-act=copypos]'); const pos = JSON.parse(await A.evaluate(() => navigator.clipboard.readText())); assert.equal(pos.targets.length, C.count(d.root)); const t = pos.targets.find(x => x.targetPath.length === 2);
const md = `<!-- MINDMAP_UPDATE_V1 ${JSON.stringify({ topic: pos.topic, mapId: pos.mapId, revision: pos.revision, checkpoint: 'CP-1', mode: 'append', targetId: t.targetId, targetPath: t.targetPath })} -->\n- Ý kiểm thử <b>x</b>\n  > Vì sao quan trọng\n  > KID: TST-0000AAAA\n  > Nguồn: [Buổi 09 · Đọc chi tiết](https://docs.google.com/document/d/x/edit#bookmark=id.1)\n  > Hỏi: Câu hỏi thử?\n  > Đáp: Đáp án thử`;
await A.evaluate(x => navigator.clipboard.writeText(x), md); await A.click('[data-act=capture]'); await A.click('[data-act=cappaste]'); await A.waitForSelector('#capok:not([disabled])'); await snap(A, '2-capture'); await A.click('#capok'); await A.waitForSelector('.n:has-text("Ý kiểm thử <b>x</b>")'); await A.waitForTimeout(200); await snap(A, '3-added');
await A.click('[data-act=capture]'); await A.click('[data-act=cappaste]'); await A.waitForTimeout(300); assert.ok(await A.locator('#capok').isDisabled()); await A.click('.df [data-act=close]'); step('nhận bài học đúng nhánh; dán lần hai không tạo trùng'); await force(A);
/* hai máy cùng sửa */
const B = await device(); await connect(B); const first = d.root.children[0].id, sec = d.root.children[1].id;
const rename = async (p, id, v) => { await p.click('[data-act=zoom][data-v="0"]'); await p.click('[data-act=fit]'); await p.dblclick(`[data-id="${id}"] .t`); await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type(v); await p.keyboard.press('Enter'); };
await rename(A, first, 'Sửa ở máy A'); await force(A); await rename(B, sec, 'Sửa ở máy B'); await force(B); await force(A); d = drv('M'); assert.deepEqual(d.root.children.slice(0, 2).map(c => c.title), ['Sửa ở máy A', 'Sửa ở máy B']); assert.equal(await A.textContent(`[data-id="${sec}"] .t`), 'Sửa ở máy B'); step('hai máy sửa hai chỗ: tự gộp, không xung đột');
/* kéo thả */
{ await A.click('[data-act=fit]'); const s = await A.locator(`[data-id="${sec}"]`).boundingBox(), q = await A.locator(`[data-id="${first}"]`).boundingBox(); await A.mouse.move(s.x + s.width / 2, s.y + s.height / 2); await A.mouse.down(); await A.mouse.move(q.x + q.width / 2 + 5, q.y + q.height / 2 + 1, { steps: 8 }); await A.mouse.up(); await force(A); assert.ok(C.index(drv('M').root).get(sec).parent.id === first); await A.locator('#board').press('ControlOrMeta+z'); await force(A); assert.equal(C.index(drv('M').root).get(sec).parent.id, d.root.id); step('kéo thả đổi nhánh và hoàn tác'); }
/* ôn tập, đồng bộ tiến độ */
await A.click('#tabs [data-v=study]'); await snap(A, '4-study'); await A.click('[data-act=start]'); for (const g of [1, 3, 4]) { await A.keyboard.press(' '); if (g === 3) await snap(A, '5-card'); await A.keyboard.press(String(g)); } await force(A);
const pr = JSON.parse([...F.values()].find(f => /Tiến độ/.test(f.name)).text); assert.deepEqual(Object.values(pr.cards).map(c => c.lv).sort(), process.argv[2] ? [1, 3, 4] : [1, 3, 4]); await B.click('#sync'); await B.waitForTimeout(400); await ok(B); await B.click('#tabs [data-v=progress]'); await B.waitForTimeout(100); await snap(B, '6-progress'); assert.match(await B.textContent('#progress h2'), /giải thích được 2\//); step('ôn tập; tiến độ sang máy thứ hai');
/* tải lại trang, tìm kiếm, che đáp án, sáng */
await A.reload(); await A.waitForSelector('.n.d0'); await A.keyboard.press('ControlOrMeta+k'); await A.fill('#sq', 'y kiem thu'); await A.waitForSelector('.res'); await A.keyboard.press('Enter'); await A.waitForSelector('.n.sel:has-text("Ý kiểm thử")'); step('dữ liệu còn sau khi tải lại; tìm không dấu');
await A.click('[data-act=menu]'); await A.click('#pop button:has-text("Giao diện sáng")'); await A.click('[data-act=viewmenu]'); await A.click('#pop button:has-text("Mở tất cả")'); await A.waitForTimeout(200); await snap(A, '7-light-all'); { const [dl] = await Promise.all([A.waitForEvent('download'), (async () => { await A.click('[data-act=menu]'); await A.click('#pop button:has-text("Xuất")'); await A.click('#xp'); })()]); if (shots) await dl.saveAs(`${shots}/export.png`); await A.keyboard.press('Escape'); } step('xuất ảnh PNG');
/* điện thoại */
const P = await device({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await P.locator('#sync').tap(); await P.fill('#cid', '1-abc.apps.googleusercontent.com'); await P.locator('[data-act=connect]').tap(); await P.waitForSelector('.n.d0'); await ok(P); await P.waitForTimeout(300); await snap(P, '8-phone'); assert.ok(await P.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await P.locator('#tabs [data-v=study]').tap(); await P.waitForTimeout(100); await P.locator('[data-act=start],[data-act=startx]').tap(); await P.locator('[data-act=reveal]').tap(); await snap(P, '9-phone-card'); step('giao diện điện thoại');
/* 1000 chủ đề */
{ const big = { ...C.newMap('Lớn'), root: N('big', 'Lớn', '', [...Array(10)].map((_, i) => N('x' + i, 'Nhánh ' + i, '', [...Array(10)].map((_, j) => N(`x${i}-${j}`, 'Mục ' + j, '', [...Array(9)].map((_, k) => N(`x${i}-${j}-${k}`, 'Ý chi tiết số ' + k, 'Ghi chú ngắn'))))))) }; await A.evaluate(t => { const f = new File([t], 'lon.mindmap.json'), d = new DataTransfer(); d.items.add(f); document.querySelector('#board').dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, JSON.stringify(big)); await A.waitForSelector('[data-id="x9-9-8"]'); const ms = await A.evaluate(async () => { const t = performance.now(); document.querySelector('[data-act=viewmenu]').click(); document.querySelector('#pop button').click(); document.body.offsetHeight; return performance.now() - t; }); step(`sơ đồ 1.011 chủ đề: vẽ lại ${Math.round(ms)} ms`); }
const bad = errors.filter(e => !/404/.test(e)); assert.deepEqual(bad, []); await br.close(); srv.close(); console.log('Đạt toàn bộ');
