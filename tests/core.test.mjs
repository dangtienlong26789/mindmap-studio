import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';

const N = (id, title, notes = '', children = []) => ({ ...C.newNode(title, notes), id, children });
const M = () => ({ ...C.newMap('GỐC'), id: 'm', revision: 5, root: N('r', 'GỐC', '', [
  N('a', 'Cơ chế', '', [N('a1', 'Oxy dao động', 'Co mạch\nKID: T-1'), N('a2', 'ROS')]), N('b', 'Chẩn đoán')]) });
const find = (m, id) => C.index(m.root).get(id);
const block = (t, p, body, extra = {}) => `<!-- MINDMAP_UPDATE_V1 ${JSON.stringify({ mapId: 'm', revision: 5, mode: 'append', targetId: t, targetPath: p, ...extra })} -->\n${body}`;

test('nhập nhiều nhóm vào đúng nhánh, gộp ghi chú, thêm link', () => {
  const txt = '```markdown\n' + block('a', ['Cơ chế'], '- oxy  dao động\n  > Tái tưới máu\n  > KID: T-1\n  > Nguồn: [Buổi 02](https://x.y/a#b)\n  - Ý con\n    > Hỏi: Vì sao?\n    > Đáp: Do co mạch') + '\n' + block('b', ['Chẩn đoán'], '- HA ≥ 140/90') + '\n```';
  const r = C.applyCapture(M(), C.parseCapture(txt));
  assert.equal(r.missing.length, 0);
  const a1 = find(r.next, 'a1').node;
  assert.equal(C.splitNotes(a1.notes).body, 'Co mạch\nTái tưới máu');
  assert.equal(a1.attachments[0].url, 'https://x.y/a#b');
  assert.equal(C.splitNotes(a1.children[0].notes).qa[0].a, 'Do co mạch');
  assert.equal(find(r.next, 'b').node.children[0].title, 'HA ≥ 140/90');
  const again = C.applyCapture(r.next, C.parseCapture(txt));
  assert.equal(again.changes.length, 0, 'nhập lại không tạo trùng');
});
test('đích đã đổi tên vẫn nhận theo mã; mất đích thì yêu cầu chọn; sai sơ đồ thì báo', () => {
  const m = M(); find(m, 'a').node.title = 'Bệnh sinh';
  assert.equal(C.resolveTarget(m, { targetId: 'a', targetPath: ['Cơ chế'] }).how, 'moved');
  assert.equal(C.resolveTarget(m, { targetId: 'zz', targetPath: ['Không có'] }).id, null);
  assert.equal(C.resolveTarget(m, { mapId: 'khác', targetId: 'a' }).how, 'othermap');
  assert.equal(C.applyCapture(m, C.parseCapture(block('zz', ['Không'], '- x'))).missing.length, 1);
});
test('KID đã có ở chỗ khác thì bổ sung tại chỗ cũ', () => {
  const r = C.applyCapture(M(), C.parseCapture(block('b', ['Chẩn đoán'], '- Tên khác\n  > thêm\n  > KID: T-1')));
  assert.equal(find(r.next, 'b').node.children.length, 0);
  assert.match(find(r.next, 'a1').node.notes, /thêm/);
  assert.equal(r.report[0].warn.length, 1);
});
test('Markdown có tiêu đề # và vỏ trùng tên gốc', () => {
  const r = C.applyCapture(M(), C.parseCapture('# Gốc\n## Xử trí\n- Magie sulfat\n  - Liều'));
  const x = r.next.root.children.at(-1);
  assert.equal(x.title, 'Xử trí'); assert.equal(x.children[0].children[0].title, 'Liều');
});
test('tệp cả chuyên đề vào sơ đồ mới: ý bọc ngoài gộp vào chủ đề gốc', () => {
  const md = '# TIỀN SẢN GIẬT\n> Tổng quát\n> KID: T-9\n## Tổng quan\n- a\n## Chẩn đoán\n- b', p = C.parseCapture(md), m = C.newMap('TIỀN SẢN GIẬT FINAL'), kids = x => x.next.root.children.map(c => c.title);
  const r = C.applyCapture(m, p, { targetId: m.root.id });
  assert.deepEqual(kids(r), ['Tổng quan', 'Chẩn đoán']); assert.equal(r.next.root.title, 'TIỀN SẢN GIẬT FINAL'); assert.equal(r.next.root.notes, 'Tổng quát\nKID: T-9'); assert.deepEqual(r.shell, { title: 'TIỀN SẢN GIẬT', count: 2, on: true });
  assert.equal(C.applyCapture(r.next, p, { targetId: m.root.id }).changes.length, 0, 'nhập lại không tạo trùng');
  const q = C.parseCapture('- TSG\n  - Tổng quan\n  - Chẩn đoán\n  - Mới'), n = C.applyCapture(m, C.parseCapture('- TSG\n  - Tổng quan\n  - Chẩn đoán')).next; assert.deepEqual(kids(C.applyCapture(n, q)), ['Tổng quan', 'Chẩn đoán', 'Mới']);
  const off = C.applyCapture(m, p, { unwrap: false }); assert.deepEqual(kids(off), ['TIỀN SẢN GIẬT']); assert.equal(off.shell.on, false);
  const old = C.applyCapture(M(), C.parseCapture('- Xử trí\n  - Magie sulfat')); assert.equal(old.shell, null); assert.equal(old.next.root.children.at(-1).title, 'Xử trí');
  const kept = C.applyCapture(m, C.parseCapture(`<!-- MINDMAP_UPDATE_V1 {"mode":"append","targetId":"${m.root.id}"} -->\n- Cơ chế\n  - x`)); assert.deepEqual(kids(kept), ['Cơ chế']);
});
test('tách và ghép ảnh giữ nguyên dữ liệu', () => {
  const m = M(); m.root.attachments = [{ id: 'i', kind: 'image', name: 'x', data: 'data:abc', size: 3 }];
  const orig = structuredClone(m), blobs = new Map();
  assert.deepEqual(C.hydrate(C.dehydrate(m, blobs), blobs), orig);
  assert.throws(() => C.hydrate(m, new Map()));
});
test('vị trí nhánh: đủ cha cho so_do.py', () => {
  const p = C.positions(M(), 'a1');
  assert.deepEqual(p.targets.map(t => t.targetId), ['r', 'a', 'a1']);
  assert.equal(C.positions(M()).targets.length, 5);
});
test('gộp: hai máy sửa hai chỗ khác nhau, không mất gì', () => {
  const b = M(), l = M(), r = M();
  find(l, 'a').node.children.push(N('l1', 'Mới ở Mac')); find(l, 'b').node.title = 'Chẩn đoán xác định';
  find(r, 'a').node.children.unshift(N('r1', 'Mới ở iPhone')); find(r, 'a2').node.notes = 'ghi chú';
  const { map, notes } = C.mergeMaps(b, l, r);
  assert.deepEqual(find(map, 'a').node.children.map(c => c.id), ['r1', 'a1', 'a2', 'l1']);
  assert.equal(find(map, 'b').node.title, 'Chẩn đoán xác định'); assert.equal(find(map, 'a2').node.notes, 'ghi chú');
  assert.equal(notes.length, 0); assert.equal(map.revision, 6);
});
test('gộp: ghi chú sửa hai nơi được ghép; xóa được tôn trọng; xóa gặp sửa thì giữ', () => {
  const b = M(), l = M(), r = M();
  find(l, 'a1').node.notes = 'Máy\nKID: T-1'; find(r, 'a1').node.notes = 'Drive\nKID: T-1';
  l.root.children.pop();                                   // máy xóa b, Drive không đụng
  let x = C.mergeMaps(b, l, r);
  assert.equal(find(x.map, 'a1').node.notes, 'Máy\nDrive\nKID: T-1'); assert.ok(!find(x.map, 'b'));
  find(r, 'b').node.children.push(N('b1', 'Thêm ở Drive'));
  x = C.mergeMaps(b, l, r); assert.ok(find(x.map, 'b1')); 
});
test('gộp: chuyển nhánh chéo nhau không tạo vòng lặp, không mất nút', () => {
  const b = M(), l = M(), r = M();
  const mv = (m, id, to) => { const e = find(m, id); e.parent.children = e.parent.children.filter(c => c.id !== id); find(m, to).node.children.push(e.node); };
  mv(l, 'a', 'b'); mv(r, 'b', 'a');
  const { map } = C.mergeMaps(b, l, r);
  assert.equal(C.count(map.root), 5);
});
test('gộp không có bản gốc: giữ hợp của hai bên', () => {
  const l = M(), r = M(); r.revision = 9; find(r, 'b').node.children.push(N('z', 'Z')); find(l, 'b').node.children.push(N('y', 'Y'));
  const { map } = C.mergeMaps(null, l, r); assert.ok(find(map, 'z') && find(map, 'y'));
});
test('lịch ôn theo thang L', () => {
  let r = C.grade(null, 1, '2026-12-01'); assert.deepEqual([r.lv, r.due, r.miss], [1, '2026-12-02', 1]);
  r = C.grade(r, 4, '2026-12-01'); assert.equal(r.lv, 1, 'cùng ngày không nâng mức');
  r = C.grade(r, 3, '2026-12-02'); assert.equal(r.due, '2026-12-05');
  r = C.grade(r, 4, '2026-12-05'); assert.deepEqual([r.lv, r.due], [4, '2026-12-12']);
  r = C.grade(r, 4, '2026-12-12'); assert.equal(r.lv, 4);
  r = C.grade(r, 4, '2027-01-05'); assert.deepEqual([r.lv, r.due], [5, '2027-02-04']);
  r = C.grade(r, 1, '2027-02-04'); assert.equal(r.lv, 1); assert.ok(!r.l4);
});
test('thẻ ôn và hàng đợi có giới hạn thẻ mới', () => {
  const cards = C.cardsOf(M()); assert.deepEqual(cards.map(c => [c.id, c.type]), [['a', 'list'], ['a1', 'explain']]);
  assert.equal(C.queue(cards, {}, { fresh: 1 }).list.length, 1);
  const p = { a: C.grade(null, 1, '2020-01-01') }; assert.equal(C.queue(cards, p, { fresh: 0 }).due.length, 1);
  const m = C.mergeProgress(p, { a: { ...p.a, at: p.a.at + 1, lv: 3, h: [['2020-01-02', 3]] } });
  assert.equal(m.a.lv, 3); assert.equal(m.a.h.length, 2);
});
test('bố cục: không chồng nhau, hai bên cân', () => {
  const m = M(), pos = C.layout(m.root, () => ({ w: 100, h: 40 }), { both: true }), a = [...pos.values()];
  assert.equal(a.length, 5); assert.ok(pos.get('b').x < pos.get('r').x);
  for (const p of a) for (const q of a) if (p !== q) assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y);
});

test('số hiệu phiên bản khớp với nội dung (chạy node tests/version.mjs nếu lỗi)', async () => {
  const { stamp } = await import('./version.mjs'), { readFileSync } = await import('node:fs'), h = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), v = stamp();
  assert.ok(h.includes(`name="version" content="${v}"`)); for (const f of ['app.css', 'app.js', 'core.js', 'drive.js', 'store.js']) assert.ok(h.includes(`${f}?v=${v}"`), f);
});

test('nhận link video', () => {
  const v = (url, video) => C.videoOf({ kind: 'link', url, video }), id = 'dQw4w9WgXcQ';
  for (const u of [`https://youtu.be/${id}?si=abc`, `https://www.youtube.com/watch?v=${id}&list=x`, `https://m.youtube.com/watch?v=${id}`, `https://youtube.com/shorts/${id}?feature=share`, `https://www.youtube.com/live/${id}`]) assert.ok(v(u).src.startsWith(`https://www.youtube-nocookie.com/embed/${id}?`), u);
  assert.match(v(`https://youtu.be/${id}?t=1m30s`).src, /start=90$/); assert.match(v(`https://youtu.be/${id}?t=75`).src, /start=75$/); assert.ok(v(`https://youtube.com/shorts/${id}`).tall);
  const d = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing'; assert.equal(v(d), null); assert.equal(v(d, true).src, 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview');
  assert.equal(v('https://docs.google.com/document/d/abc/edit'), null); assert.equal(v('javascript:alert(1)', true), null); assert.equal(v('https://www.youtube.com/@kenh'), null); assert.equal(v('https://a.vn/x', true).type, 'open'); assert.equal(v('https://a.vn/x.mp4').type, 'file');
  assert.equal(C.findUrl(`Xem hay lắm https://youtu.be/${id}\nnhé`), `https://youtu.be/${id}`); assert.equal(C.findUrl(`youtu.be/${id}`), `https://youtu.be/${id}`); assert.equal(C.findUrl('siêu âm thai'), '');
});

test('ô che nhãn: tạo thẻ ôn, đồng bộ, bỏ ô hỏng', () => {
  const m = C.newMap('X'), n = C.newNode('Mặt cắt tiểu não'); n.attachments = [{ id: 'i', kind: 'image', name: 'a', masks: [[.1, .1, .2, .1], [2, 0, 1, 1], 'x'] }]; m.root.children.push(n);
  assert.equal(C.masksOf(n.attachments[0]).length, 1); assert.equal(C.cardsOf(m)[0].type, 'mask');
  const k = structuredClone(m); k.root.children[0].attachments[0].masks = [[.1, .1, .3, .1]]; assert.ok(!C.sameContent(m, k)); assert.deepEqual(C.mergeMaps(m, m, k).map.root.children[0].attachments[0].masks, [[.1, .1, .3, .1]]);
});
test('dán câu hỏi theo KID: vào đúng ý cũ, không cảnh báo, không đổi ghi chú', () => {
  const m = C.newMap('X'), a = C.newNode('A'), b = C.newNode('B', 'Ghi chú cũ\nKID: T-0000000A'); a.children.push(b); m.root.children.push(a);
  const r = C.applyCapture(m, C.parseCapture('- B\n  > KID: T-0000000A\n  > Hỏi: Vì sao?\n  > Đáp: Do x'), { targetId: m.root.id }), s = C.splitNotes(C.index(r.next.root).get(b.id).node.notes);
  assert.equal(C.count(r.next.root), C.count(m.root)); assert.equal(s.body, 'Ghi chú cũ'); assert.deepEqual(s.qa, [{ q: 'Vì sao?', a: 'Do x' }]); assert.deepEqual(r.report[0].warn, []);
});

test('sticker và việc: gộp hai máy, dọn mục hỏng, bản cho Claude đọc', () => {
  const b = M(), l = structuredClone(b), r = structuredClone(b); find(b, 'a1').node.icons = ['💊', ':p1']; find(l, 'a1').node.icons = ['💊', ':p1', ':uterus']; find(r, 'a1').node.icons = [':p1', '❗'];
  find(l, 'a2').node.task = 'todo'; find(b, 'b').node.task = 'todo'; find(l, 'b').node.task = 'todo'; find(r, 'b').node.task = 'done';
  const m = C.mergeMaps(b, l, r).map ?? C.mergeMaps(b, l, r); assert.deepEqual([...find(m, 'a1').node.icons].sort(), [':p1', ':uterus', '❗'].sort());
  assert.equal(find(m, 'a2').node.task, 'todo'); assert.equal(find(m, 'b').node.task, 'done'); assert.deepEqual(C.tasksOf(m.root), { done: 1, all: 2 });
  assert.equal(C.sameContent(l, b), false); const light = C.lightMap(m), x = find(light, 'a1').node; assert.ok(x.stickers.includes('Tử cung') && !x.icons);
  const bad = M(); bad.root.icons = [':p1', ':p2', 5, 'x'.repeat(40), '💊', '💊']; bad.root.task = 'x'; const ok = C.normalizeMap(bad).root; assert.deepEqual(ok.icons, [':p1', '💊']); assert.equal(ok.task, undefined);
});

test('tình huống và đường nối: nhập, dán lại, gộp, nối sang sơ đồ khác', () => {
  const other = M(); other.id = 'k'; find(other, 'a1').node.notes = 'KID: K-9';
  const txt = block('a', ['Cơ chế'], '- Oxy dao động\n  > KID: T-1\n  > Ca: Thai 30 tuần | Hỏi: Vì sao? | Đáp: A | Thêm: HA 170 | Hỏi: Làm gì? | Đáp: B\n  > Nối: gây ra → b\n  > Nối: so sánh với -> K-9\n  > Nối: x → không có'), p = C.parseCapture(txt), r = C.applyCapture(M(), p, { others: [other] });
  const n = find(r.next, 'a1').node, s = C.splitNotes(n.notes); assert.equal(s.body, 'Co mạch'); assert.deepEqual(s.cases[0].steps.map(x => [x.fact, x.q, x.a]), [['Thai 30 tuần', 'Vì sao?', 'A'], ['HA 170', 'Làm gì?', 'B']]);
  assert.deepEqual(n.links.map(l => [l.text, l.to, l.map]), [['gây ra', 'b', undefined], ['so sánh với', 'a1', 'k']]); assert.equal(r.report[0].warn.length, 1); assert.equal(C.applyCapture(r.next, p, { others: [other] }).changes.length, 0);
  assert.equal(C.incoming([r.next, other]).get('m/b')[0].id, 'a1'); assert.equal(C.incoming([r.next, other]).get('k/a1')[0].text, 'so sánh với');
  assert.equal(C.setQuiz(n.notes, C.quizText(n.notes)).notes, n.notes); assert.equal(C.setQuiz('KID: Q', 'Ca: thiếu câu').bad.length, 1); assert.equal(C.setQuiz('x\nKID: Q', 'Hỏi: a\nĐáp: b\n\nCa: c\nHỏi: d\nĐáp: e').notes, 'x\nKID: Q\nHỏi: a\nĐáp: b\nCa: c | Hỏi: d | Đáp: e');
  const cards = C.cardsOf(r.next).filter(c => c.type === 'case'); assert.equal(cards[0].id, 'a1#ca'); assert.equal(C.sameContent(r.next, M()), false);
  const l = structuredClone(r.next), q = structuredClone(r.next); find(l, 'a1').node.links.shift(); find(q, 'a1').node.links[1].text = 'khác'; find(q, 'a2').node.links = [{ id: 'z', to: 'b', text: '' }]; const m = C.mergeMaps(r.next, l, q).map ?? C.mergeMaps(r.next, l, q);
  assert.deepEqual(find(m, 'a1').node.links.map(x => x.text), ['khác']); assert.equal(find(m, 'a2').node.links.length, 1);
});
