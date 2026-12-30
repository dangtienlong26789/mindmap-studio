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

/* ---------- Đính chính ---------- */
const DC = () => ({ ...C.newMap('GỐC'), id: 'm', revision: 5, root: N('r', 'GỐC', '', [N('x', 'Xử trí', '', [
  { ...N('h', 'Hạ áp từ 170/110', 'Từ 170/110\nTheo dõi 10 phút\nKID: T-00000001\nNguồn: [Đọc chi tiết](https://d.g/1#cũ)\nHỏi: Ngưỡng?\nĐáp: 170/110\nĐáp: nhắc lại\nHỏi: Thuốc nào?\nĐáp: Labetalol\nCa: HA 165/112 | Hỏi: Làm gì? | Đáp: Chờ\nCa: Ca tôi tự thêm | Hỏi: ? | Đáp: giữ'), attachments: [{ id: 'l1', name: 'Đọc chi tiết', kind: 'link', url: 'https://d.g/1#cũ' }, { id: 'p1', name: 'ảnh', kind: 'image' }] },
  N('g', 'Magie', 'Tấn công 4-6 g\nKID: T-00000002\nHỏi: Liều?\nĐáp: 4 mg')])]) });
const fixBlock = block('x', ['Xử trí'], '- Hạ áp từ 160/110\n  > Từ 160/110\n  > KID: T-00000001\n  > Nguồn: [Đọc chi tiết](https://d.g/1#mới)\n  > Hỏi: ngưỡng?\n  > Đáp: 160/110, trong 30-60 phút\n  > Ca: HA 165/112 | Hỏi: Làm gì? | Đáp: Hạ áp ngay\n- Magie\n  > Bổ sung (28/12/2026): ngừng khi thở dưới 12\n  > KID: T-00000002\n  > Hỏi: Liều?\n  > Đáp: 4 g');
test('đính chính thay ghi chú, đáp án, tình huống, link và tên; giữ phần không nhắc tới', () => {
  const r = C.applyCapture(DC(), C.parseCapture(fixBlock), { policy: 'replace' }), h = find(r.next, 'h').node, s = C.splitNotes(h.notes);
  assert.equal(h.title, 'Hạ áp từ 160/110'); assert.equal(s.body, 'Từ 160/110');
  assert.deepEqual(s.qa, [{ q: 'Ngưỡng?', a: '160/110, trong 30-60 phút' }, { q: 'Thuốc nào?', a: 'Labetalol' }]);
  assert.equal(s.cases.length, 2); assert.equal(s.cases[0].steps[0].a, 'Hạ áp ngay'); assert.equal(s.cases[1].steps[0].a, 'giữ');
  assert.ok(!h.notes.includes('170')); assert.deepEqual(s.sources.map(x => x.url), ['https://d.g/1#mới']);
  assert.deepEqual(h.attachments.map(a => [a.id, a.url]), [['l1', 'https://d.g/1#mới'], ['p1', undefined]]);
  assert.deepEqual(r.report[0].fix.map(x => x.f), ['Tên', 'Ghi chú', 'Đáp', 'Ca', 'Link']); assert.equal(r.report[0].fix[2].old, '170/110\nnhắc lại');
  assert.equal(find(r.next, 'x').node.children.length, 2, 'không tạo nút mới');
  assert.equal(C.applyCapture(r.next, C.parseCapture(fixBlock), { policy: 'replace' }).changes.length, 0, 'nhập lại không đổi gì');
});
test('đính chính: phần "Bổ sung (ngày)" nối thêm, không xóa ghi chú cũ; mg khác g', () => {
  const r = C.applyCapture(DC(), C.parseCapture(fixBlock), { policy: 'replace' }), s = C.splitNotes(find(r.next, 'g').node.notes);
  assert.equal(s.body, 'Tấn công 4-6 g\nBổ sung (28/12/2026): ngừng khi thở dưới 12'); assert.equal(s.qa[0].a, '4 g');
  const put = (m, note) => C.applyCapture(m, C.parseCapture(block('x', ['Xử trí'], `- Magie\n  > ${note}\n  > KID: T-00000002`)), { policy: 'replace' }).next, body = m => C.splitNotes(find(m, 'g').node.notes).body;
  const m = DC(); find(m, 'g').node.notes = 'Bổ sung (27/12/2026): 5 mg\nKID: T-00000002';
  assert.equal(body(put(m, 'Bổ sung (28/12/2026): thêm')), 'Bổ sung (27/12/2026): 5 mg\nBổ sung (28/12/2026): thêm', 'đợt khác thì nối thêm');
  assert.equal(body(put(m, 'Bổ sung (27/12/2026): 5 g')), 'Bổ sung (27/12/2026): 5 g', 'cùng đợt thì thay');
});
test('chế độ bổ sung và giữ không đổi đáp án, tên, link', () => {
  for (const policy of ['append', 'keep']) { const r = C.applyCapture(DC(), C.parseCapture(fixBlock), { policy }), h = find(r.next, 'h').node;
    assert.equal(h.title, 'Hạ áp từ 170/110'); assert.equal(C.splitNotes(h.notes).qa[0].a, '170/110\nnhắc lại'); assert.ok(r.report.every(x => !x.fix.length)); }
});
test('đính chính: câu bị viết lại thì thêm câu mới và báo câu cũ; đáp án trống không xóa đáp án cũ', () => {
  let r = C.applyCapture(DC(), C.parseCapture(block('x', ['Xử trí'], '- Magie\n  > KID: T-00000002\n  > Hỏi: Liều tấn công?\n  > Đáp: 4 g')), { policy: 'replace' });
  assert.equal(C.splitNotes(find(r.next, 'g').node.notes).qa.length, 2); assert.match(r.report[0].warn[0], /Câu cũ vẫn còn.*Liều\?/);
  r = C.applyCapture(DC(), C.parseCapture(block('x', ['Xử trí'], '- Magie\n  > KID: T-00000002\n  > Hỏi: Liều?')), { policy: 'replace' });
  assert.equal(r.changes.length, 0);
});
test('đính chính không đổi tên khi KID nằm ở nhánh khác', () => {
  const m = DC(); m.root.children.push(N('y', 'Khác'));
  const r = C.applyCapture(m, C.parseCapture(block('y', ['Khác'], '- Tên lạ\n  > KID: T-00000002')), { policy: 'replace' });
  assert.equal(find(r.next, 'g').node.title, 'Magie'); assert.equal(r.report[0].warn.length, 1);
});
test('gộp hai bản khác đáp án: đáp án không rơi sang câu khác, gộp lại không nhân thêm', () => {
  const l = DC(), q = DC(); find(q, 'h').node.notes = find(q, 'h').node.notes.replace('Đáp: 170/110\nĐáp: nhắc lại', 'Đáp: 160/110');
  const one = C.mergeMaps(null, l, q).map, s = C.splitNotes(find(one, 'h').node.notes);
  assert.deepEqual(s.qa, [{ q: 'Ngưỡng?', a: '170/110\nnhắc lại' }, { q: 'Thuốc nào?', a: 'Labetalol' }, { q: 'Ngưỡng? (bản khác)', a: '160/110' }]);
  assert.equal(C.splitNotes(find(C.mergeMaps(null, one, q).map, 'h').node.notes).qa.length, 3); assert.equal(C.splitNotes(find(C.mergeMaps(null, q, one).map, 'h').node.notes).qa.length, 3);
});

/* ---------- Khác bản cũ thì phải hỏi ---------- */
const LX = () => { const m = C.newMap('Thuốc'); m.id = 'm1'; m.root = N('r', 'Thuốc', '', [N('x', 'Thuốc X', 'Liều tối đa 10 mg\nUống sau ăn\nKID: T-0000000X\nHỏi: Liều tối đa?\nĐáp: 10 mg\nCa: Nữ 30 tuổi | Hỏi: Liều? | Đáp: 10 mg')]); return m; };
const fixX = '- Thuốc X\n  > Liều tối đa 5 mg\n  > Uống sau ăn\n  > KID: T-0000000X\n  > Hỏi: Liều tối đa?\n  > Đáp: 5 mg\n  > Ca: Nữ 30 tuổi | Hỏi: Liều? | Đáp: 5 mg', cap = (m, t, o) => C.applyCapture(m, C.parseCapture(t), { targetId: 'r', ...o }), notesX = m => find(m, 'x').node.notes;
test('bổ sung mà khác bản cũ: báo từng chỗ, chưa chọn thì không đổi đáp án, chọn rồi mới thay', () => {
  let r = cap(LX(), fixX); assert.deepEqual(r.open.map(c => [c.f, c.old, c.now]), [['Ghi chú', 'Liều tối đa 10 mg\nUống sau ăn', 'Liều tối đa 5 mg\nUống sau ăn'], ['Đáp', '10 mg', '5 mg'], ['Ca', 'Ca: Nữ 30 tuổi | Hỏi: Liều? | Đáp: 10 mg', 'Ca: Nữ 30 tuổi | Hỏi: Liều? | Đáp: 5 mg']]);
  const all = v => Object.fromEntries(r.open.map(c => [c.id, v]));
  const neu = cap(LX(), fixX, { decide: all('new') }), old = cap(LX(), fixX, { decide: all('old') });
  assert.equal(neu.open.length, 0); assert.doesNotMatch(notesX(neu.next), /10 mg/); assert.equal(notesX(neu.next), notesX(cap(LX(), fixX, { policy: 'replace' }).next)); assert.equal(neu.changes[0].corrected, 1);
  assert.equal(old.open.length, 0); assert.equal(old.changes.length, 0); assert.equal(notesX(old.next), notesX(LX()));
  const both = cap(LX(), fixX, { decide: { ...all('old'), [r.open[0].id]: 'both' } }); assert.match(notesX(both.next), /^Liều tối đa 10 mg\nUống sau ăn\nLiều tối đa 5 mg\n/);
  assert.equal(cap(LX(), fixX, { policy: 'keep' }).open.length, 0); assert.equal(cap(LX(), fixX, { policy: 'keep' }).report[0].clash.length, 3); assert.equal(cap(LX(), fixX, { policy: 'replace' }).report[0].clash.length, 0);
});
test('tệp chỉ bổ sung thì không hỏi gì', () => {
  for (const t of ['- Thuốc X\n  > Bổ sung (30/12): thận trọng khi suy thận\n  > Hỏi: Suy thận thì sao?\n  > Đáp: Giảm liều', '- Thuốc X\n  > Liều tối đa 10 mg\n  > Uống sau ăn\n  > Theo dõi huyết áp', '- Thuốc X\n  > Hỏi: Liều tối đa?\n  > Đáp:  10  mg', '- Thuốc X\n  > Hỏi: Liều tối đa?', '- Thuốc Y\n  > Liều 5 mg', '- Thuốc X\n  > Bổ sung: a\n  > dòng nối của a'])
    { const r = cap(LX(), t); assert.equal(r.open.length, 0, t); assert.match(notesX(r.next), /Liều tối đa 10 mg/); }
  const m = cap(LX(), '- Thuốc X\n  > Bổ sung (30/12): giảm nửa liều').next; assert.equal(cap(m, '- Thuốc X\n  > Bổ sung (30/12): giảm nửa liều').changes.length, 0);
  assert.equal(cap(m, '- Thuốc X\n  > Bổ sung (30/12): giảm một phần ba liều').open.length, 1, 'cùng đợt bổ sung mà khác chữ thì hỏi'); assert.equal(cap(m, '- Thuốc X\n  > Bổ sung (31/12): ý khác').open.length, 0);
});
test('đợt bổ sung nhiều dòng: dòng nối theo sau bị đổi số thì phải hỏi, và chỉ thay đúng đợt đó', () => {
  const m = LX(); find(m, 'x').node.notes = 'Ý chính\nBổ sung (30/12/2026): Theo nguồn\nBộ Y tế: dưới 100 mL\nACOG: dưới 30 mL\nBổ sung (31/12/2026): Đợt sau\nKID: T-0000000X';
  const full = '- Thuốc X\n  > Ý chính\n  > Bổ sung (30/12/2026): Theo nguồn\n  > Bộ Y tế: dưới 120 mL\n  > ACOG: dưới 30 mL\n  > Bổ sung (31/12/2026): Đợt sau', lot = '- Thuốc X\n  > Bổ sung (30/12/2026): Theo nguồn\n  > Bộ Y tế: dưới 120 mL\n  > ACOG: dưới 30 mL', want = notesX(m).replace('100 mL', '120 mL');
  for (const [t, policy] of [[full, 'append'], [lot, 'append'], [lot, 'replace']]) { const r = cap(m, t, { policy }); assert.equal(r.open.length, 1, policy + t); assert.equal(r.open[0].f, 'Ghi chú'); assert.equal(notesX(cap(m, t, { policy, decide: { [r.open[0].id]: 'new' } }).next), want); assert.equal(notesX(cap(m, t, { policy, decide: { [r.open[0].id]: 'old' } }).next), notesX(m)); }
  assert.equal(notesX(cap(m, full, { policy: 'replace' }).next), want); assert.equal(cap(m, '- Thuốc X\n  > Bổ sung (01/01/2027): ý mới\n  > dòng nối').open.length, 0);
});
test('một tệp nói hai lần khác nhau về cùng một ý mới: vẫn chọn được', () => {
  const t = '- Ý mới\n  > KID: T-000000NN\n  > Hỏi: Bao nhiêu?\n  > Đáp: 1\n- Ý mới\n  > Hỏi: Bao nhiêu?\n  > Đáp: 2', r = cap(LX(), t); assert.equal(r.open.length, 1); assert.equal(cap(LX(), t, { decide: { [r.open[0].id]: 'new' } }).open.length, 0);
});

/* ---------- Hai máy cùng sửa một ý ---------- */
const ed = (m, f) => { const c = structuredClone(m); f(find(c, 'x').node); return c; }, sw = (a, b) => n => { n.notes = n.notes.replaceAll(a, b); };
test('gộp: máy này sửa liều, máy kia thêm chữ ở chỗ khác thì không còn liều cũ', () => {
  const b = LX(), A = ed(b, sw('10 mg', '5 mg')), B = ed(b, n => { n.notes = n.notes.replace('Uống sau ăn', 'Uống sau ăn\nTheo dõi huyết áp'); });
  for (const [l, r] of [[A, B], [B, A]]) { const m = C.mergeMaps(b, l, r).map; assert.equal(notesX(m), 'Liều tối đa 5 mg\nUống sau ăn\nTheo dõi huyết áp\nKID: T-0000000X\nHỏi: Liều tối đa?\nĐáp: 5 mg\nCa: Nữ 30 tuổi | Hỏi: Liều? | Đáp: 5 mg'); assert.equal(C.clashesOf(find(m, 'x').node).length, 0); }
});
test('gộp: hai máy sửa cùng một liều khác nhau thì giữ hai bản và chờ chọn; chọn xong thì hết', () => {
  const b = LX(), A = ed(b, sw('10 mg', '5 mg')), B = ed(b, sw('10 mg', '7 mg')), m = C.normalizeMap(JSON.parse(JSON.stringify(C.mergeMaps(b, A, B).map))), n = find(m, 'x').node;
  assert.deepEqual(C.clashesOf(n).map(c => [c.f, c.a.match(/\d+ mg/)[0], c.b.match(/\d+ mg/)[0]]), [['Ghi chú', '5 mg', '7 mg'], ['Đáp', '5 mg', '7 mg'], ['Ca', '5 mg', '7 mg']]); assert.doesNotMatch(n.notes, /10 mg/);
  for (const [v, keep, drop] of [['a', '5 mg', '7 mg'], ['b', '7 mg', '5 mg']]) { const k = structuredClone(n); for (let c; (c = C.clashesOf(k)[0]);) C.settle(k, c, v); assert.ok(!k.notes.includes(drop)); assert.equal(k.notes, notesX(ed(b, sw('10 mg', keep)))); assert.equal(k.clash, undefined); }
  const k = structuredClone(n); C.settle(k, C.clashesOf(k)[0], 'both'); assert.match(k.notes, /5 mg\n(Uống sau ăn\n)?Liều tối đa 7 mg/); assert.equal(C.clashesOf(k).length, 2);
  // máy kia nhận bản đã chọn thì không mở lại câu hỏi
  const done = structuredClone(m); { const x = find(done, 'x').node; for (let c; (c = C.clashesOf(x)[0]);) C.settle(x, c, 'a'); } assert.equal(C.clashesOf(find(C.mergeMaps(m, m, done).map, 'x').node).length, 0); assert.equal(C.clashesOf(find(C.mergeMaps(m, done, m).map, 'x').node).length, 0);
});
test('chọn đúng một trong ba bản đáp án không làm mất bản còn lại', () => {
  const n = N('q', 'Q', 'Hỏi: Liều?\nĐáp: 1\nHỏi: Liều? (bản khác)\nĐáp: 2\nHỏi: Liều? (bản khác)\nĐáp: 3\nHỏi: Khác?\nĐáp: 9'); assert.equal(C.clashesOf(n).length, 2);
  C.settle(n, C.clashesOf(n)[0], 'a'); assert.deepEqual(C.splitNotes(n.notes).qa.map(q => q.a), ['1', '3', '9']); C.settle(n, C.clashesOf(n)[0], 'b'); assert.equal(n.notes, 'Hỏi: Liều?\nĐáp: 3\nHỏi: Khác?\nĐáp: 9');
});
test('gộp ngẫu nhiên: không mất dòng nào ngoài dòng mà một bên đã chủ ý bỏ hoặc sửa', () => {
  let s = 7; const rnd = k => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) % k; }, L = t => t.split('\n').filter(Boolean);
  for (let t = 0; t < 3000; t++) {
    const o = [...Array(rnd(5))].map((_, i) => 'd' + i), mut = p => { const r = o.flatMap(l => { const k = rnd(6); return k === 0 ? [] : k === 1 ? [p + rnd(3)] : [l]; }); if (!rnd(3)) r.splice(rnd(r.length + 1), 0, p + 'moi' + rnd(2)); return r; }, a = mut('a'), b = mut(rnd(2) ? 'a' : 'b');
    const m = C.mergeBody(a.join('\n'), b.join('\n'), o.join('\n')), out = L(m.body); for (const x of [...a, ...b]) if (!out.includes(x)) assert.ok(o.includes(x) && !(a.includes(x) && b.includes(x)), JSON.stringify({ o, a, b, out, x }));
    for (const x of o) if (out.includes(x)) assert.ok(a.includes(x) && b.includes(x) || m.clash.length, JSON.stringify({ o, a, b, out, x }));
  }
});
