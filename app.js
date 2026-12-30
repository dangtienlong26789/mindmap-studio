import * as C from './core.js';
import * as ST from './stickers.js';
import * as DB from './store.js';
import * as G from './drive.js';

const $ = s => document.querySelector(s), body = document.body, touch = matchMedia('(hover:none)').matches;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PAL = { 'Xanh dương': '#4f93e6', 'Xanh ngọc': '#24a68a', Cam: '#dd8f35', Tím: '#9a70d8', Hồng: '#d95f8e', 'Xanh lá': '#7f9f3a', Đỏ: '#d95b50', 'Xanh trời': '#39a5c4' }, HEX = Object.values(PAL);
const LV = { 0: 'Chưa ôn', 1: 'Chưa nhớ', 2: 'Nhớ một phần', 3: 'Tự giải thích được', 4: 'Vận dụng được', 5: 'Nhớ bền' };
const lvb = n => `<span class="lvb" style="--c:var(${n ? '--l' + n : '--line'})">L${n || 0}</span>`;

const S = { maps: new Map(), folders: [], blobs: new Map(), prog: {}, cur: null, sel: [], view: { x: 0, y: 0, k: 1 }, focus: null, undo: [], redo: [], mode: 'map', clip: null, inc: new Map(), join: null, back: null, reveal: new Set(), pos: new Map(),
  prefs: { both: false, notes: true, levels: true, rels: true, hide: false, fresh: 10, closed: {}, clientId: '', root: null, email: '', auto: true, last: 0 } };
const rec = () => S.maps.get(S.cur), root = () => rec()?.data.root;
const live = () => [...S.maps.values()].filter(r => !r.deleted);
const node = id => { let r = null; if (root()) C.walk(root(), n => { if (n.id === id) r = n; }); return r; };
const at = id => C.index(root()).get(id);
const primary = () => S.sel.at(-1);
const savePrefs = () => DB.set('prefs', S.prefs);

/* ---------- Thông báo, hộp thoại, menu ---------- */
/** Trang có thể mở nhiều ngày trên iPad: báo khi đã có bản mới. */
let newAt = 0;
async function checkNew(ask = false) {
  if (!ask && Date.now() - newAt < 6e5) return; newAt = Date.now(); const ver = d => d.querySelector('meta[name=version]')?.content;
  try {
    const r = await fetch('./', { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); const v = ver(new DOMParser().parseFromString(await r.text(), 'text/html'));
    if (v && v !== ver(document)) toast('Đã có bản mới của trang', 'Tải lại', () => location.reload(), 30000); else if (ask) toast('Đang dùng bản mới nhất: ' + ver(document));
  } catch { if (ask) toast('Chưa kiểm tra được, hãy xem lại kết nối mạng'); }
}
function toast(msg, act, fn, ms = 5000) {
  const d = document.createElement('div'); d.append(Object.assign(document.createElement('span'), { textContent: msg }));
  if (act) { const b = Object.assign(document.createElement('button'), { textContent: act }); b.onclick = () => { d.remove(); fn(); }; d.append(b); }
  while ($('#toast').children.length > 1) $('#toast').firstChild.remove();
  $('#toast').append(d); setTimeout(() => d.remove(), act ? ms + 3000 : ms);
}
function dialog(title, html, wide = false) {
  const d = $('#dlg'); d.className = wide ? 'wide' : '';
  d.innerHTML = `<div class="dh"><h2>${esc(title)}</h2><button class="ic" data-act="close" aria-label="Đóng">✕</button></div><div class="db">${html}</div>`;
  if (!d.open) d.showModal(); return d;
}
const close = () => { $('#dlg .vid')?.remove(); if ($('#dlg').open) $('#dlg').close(); };
$('#dlg').addEventListener('close', () => { if (!$('#dlg').open) $('#dlg').innerHTML = ''; });
function ask(title, value = '', ok = 'Lưu') {
  return new Promise(res => {
    const d = dialog(title, `<form method="dialog"><input id="askv" aria-label="${esc(title)}" value="${esc(value)}" autocomplete="off"><div class="df" style="margin-top:14px"><button type="button" data-act="close">Hủy</button><button class="p">${ok}</button></div></form>`);
    let v = null; $('#askv').select(); d.querySelector('form').onsubmit = e => { e.preventDefault(); v = $('#askv').value.trim(); close(); };
    d.addEventListener('close', () => res(v), { once: true });
  });
}
function confirmBox(title, text, ok) {
  return new Promise(res => {
    const d = dialog(title, `<p>${esc(text)}</p><div class="df"><button data-act="close">Hủy</button><button class="p" id="yes">${esc(ok)}</button></div>`);
    let v = false; $('#yes').onclick = () => { v = true; close(); }; d.addEventListener('close', () => res(v), { once: true });
  });
}
function menu(x, y, items) {
  const p = $('#pop'); p.innerHTML = items.map((it, i) => it ? `<button data-i="${i}" class="${it[3] || ''}"><span>${esc(it[0])}</span>${it[2] ? `<kbd>${it[2]}</kbd>` : ''}</button>` : '<hr>').join('');
  p.hidden = false; p.style.left = Math.max(8, Math.min(x, innerWidth - p.offsetWidth - 8)) + 'px'; p.style.top = Math.max(8, Math.min(y, innerHeight - p.offsetHeight - 8)) + 'px';
  p.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { p.hidden = true; items[b.dataset.i][1](); } };
}
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { dialog('Sao chép thủ công', `<p>Trình duyệt không cho tự sao chép. Chọn hết nội dung dưới đây rồi chép.</p><textarea rows="12" id="man" readonly>${esc(text)}</textarea>`); $('#man').select(); }
}
function download(name, data, type) {
  const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })), a = Object.assign(document.createElement('a'), { href: u, download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(u), 9000);
}

/* ---------- Lưu và hoàn tác ---------- */
let saveT, syncT; const pending = new Set();
function touchRec(r, dirty = true) {
  if (dirty) { r.dirty = true; r.stamp = (r.stamp || 0) + 1; r.data.revision++; r.data.updatedAt = new Date().toISOString(); }
  pending.add(r); clearTimeout(saveT); saveT = setTimeout(flush, 250); setSync();
  if (dirty) soon();
}
async function flush() {
  clearTimeout(saveT); const l = [...pending]; pending.clear();
  try { for (const r of l) if (S.maps.has(r.id)) await DB.putMap(r); }
  catch (e) { l.forEach(r => pending.add(r)); toast('Không lưu được vào trình duyệt: ' + e.message + '. Hãy xuất file sao lưu.'); }
}
const soon = (ms = 12000) => { clearTimeout(syncT); if (S.prefs.auto && S.prefs.root) syncT = setTimeout(() => sync(), ms); };
/** Khóa chỉnh sửa: chỉ xem, thu mở, ôn. quiet: chạm nhầm thì im lặng bỏ qua. */
function locked(quiet = false) { if (!S.prefs.lock) return false; if (!quiet) toast('Đang khóa chỉnh sửa', 'Mở khóa', () => A.lock()); return true; }
function edit(fn, force = false) {
  const r = rec(); if (!r) return; if (!force && locked()) return;
  const before = JSON.stringify(r.data.root), sel = [...S.sel]; const out = fn(r.data.root);
  if (JSON.stringify(r.data.root) === before) { draw(); return out; }
  S.undo.push([before, sel]); if (S.undo.length > 120) S.undo.shift(); S.redo = [];
  touchRec(r); draw(); return out;
}
function step(from, to) {
  if (locked()) return;
  if (!from.length) return; const r = rec(), [t, sel] = from.pop();
  to.push([JSON.stringify(r.data.root), [...S.sel]]); r.data.root = JSON.parse(t); S.sel = sel.filter(id => node(id)); if (!S.sel.length) S.sel = [r.data.root.id];
  if (S.focus && !node(S.focus)) S.focus = null; touchRec(r); draw(); noteSave?.();
}

/* ---------- Vẽ sơ đồ ---------- */
const els = new Map(); let sigs = new Map();
const colorOf = (() => { const ok = c => typeof c === 'string' && CSS.supports('color', c) ? c : null; return (n, up, i, d) => ok(n.color) || (d === 1 ? HEX[i % HEX.length] : up); })();
/** Tập trung: nhánh được chọn thành trung tâm, các ý tỏa ra hai bên. Không đổi cấu trúc sơ đồ. */
function focusOn(id = primary()) {
  if (!rec()) return; if (id === root().id || !node(id)) return toast('Chọn một nhánh trước, rồi bấm Tập trung'); if (!node(id).children.length) return toast('Nhánh này chưa có ý con');
  stopEdit(); closeNote(); if (!S.focus) panels = ['noinfo', 'noside'].filter(c => !body.classList.contains(c)); S.focus = id; S.sel = [id]; body.classList.add('noinfo', 'noside'); draw(false); home();
}
let panels = [];
const phone = () => innerWidth <= 600;
/** Nhớ bảng nào đang mở trên máy này. Màn hình hẹp luôn bắt đầu bằng sơ đồ. */
function keepPanels() { if (innerWidth <= 900 || S.focus) return; S.prefs.panels = ['noside', 'noinfo'].filter(c => body.classList.contains(c)); savePrefs(); }
function unfocus() { const f = S.focus; if (!f) return; S.focus = null; S.sel = [f]; body.classList.remove(...panels); panels = []; draw(false); show(f, true); }
const twoSide = () => S.prefs.both || !!S.focus;
const viewRoot = () => (S.focus && node(S.focus)) || root();
function visible() {
  const out = []; const vr = viewRoot(); if (!vr) return out;
  let c0 = null; const chain = at(vr.id); if (vr !== root()) { let n = vr; const ups = []; for (let e = chain; e.parent; e = at(e.parent.id)) ups.unshift(e.node); c0 = '#24a68a'; ups.forEach((u, i) => { c0 = colorOf(u, c0, root().children.indexOf(u), i + 1); }); }
  const base = chain.path.length;
  (function go(n, d, c, p, covered) {
    out.push({ n, d, c, p, cov: covered });
    if (!n.collapsed || (n === vr && vr !== root())) n.children.forEach((k, i) => go(k, d + 1, colorOf(k, c, i, d + 1), n, covered || d + 1 > base + 1));
  })(vr, base, c0 || '#24a68a', null, false);
  return out;
}
const stk = id => { const u = ST.srcOf(id), n = esc(ST.nameOf(id)); return u ? `<img class="st" src="${u}" alt="${n}" title="${n}" draggable="false">` : `<span class="st" role="img" aria-label="${n}" title="${n}">${esc(id)}</span>`; };
function nodeHTML(v) {
  const { n, d } = v, s = C.splitNotes(n.notes), im = (n.attachments || []).filter(a => a.kind === 'image' && a.showOnMap !== false), at = n.attachments || [];
  const video = at.filter(C.videoOf).length, links = at.filter(a => a.kind === 'link').length - video, audio = at.filter(a => a.kind === 'audio').length, other = at.length - links - im.length - audio - video, r = S.prog[n.id], rel = (n.links?.length || 0) + (S.inc.get(`${S.cur}/${n.id}`)?.length || 0);
  const T = C.tasksOf(n), t = `<div class="t">${esc(n.title)}</div>`, head = n.task || n.icons?.length ? `<div class="tl ${n.task === 'done' ? 'ok' : ''}">${n.task ? `<button class="tk" data-act="tick" role="checkbox" aria-checked="${n.task === 'done'}" aria-label="Việc: ${esc(n.title)}"></button>` : ''}${n.icons?.length ? `<span class="ik">${n.icons.map(stk).join('')}</span>` : ''}${t}</div>` : t;
  return `${head}${im.map(a => S.blobs.has(a.id) ? `<img src="${esc(S.blobs.get(a.id))}" alt="${esc(a.name)}" draggable="false">` : '').join('')}`
    + (s.body && S.prefs.notes ? `<div class="nt">${esc(s.body.length > 170 ? s.body.slice(0, 165) + '…' : s.body)}</div>` : '')
    + (C.clashesOf(n).length ? `<div class="bd"><button class="cq" data-act="clash" title="Nhánh này có hai bản khác nhau, cần chọn bản đúng">! Cần chọn bản đúng</button></div>` : '')
    + (links || other || audio || video || T.all || rel || s.qa.length || s.cases.length || at.some(hasMask) ? `<div class="bd">${T.all ? `<span class="tp ${T.done === T.all ? 'ok' : ''}" title="Việc đã xong trong nhánh">☑ ${T.done}/${T.all}</span>` : ''}${rel ? `<button class="rb" data-act="rels" title="Các nhánh liên quan">⇄ ${rel}</button>` : ''}${s.qa.length || s.cases.length ? `<button data-act="askq" title="Câu hỏi ôn của ý này">? ${s.cases.length ? 'Tình huống' : 'Câu hỏi'}</button>` : ''}${video ? `<button class="vb" data-act="openvideo" title="Xem video">▶ ${video > 1 ? video + ' video' : 'Video'}</button>` : ''}${at.some(hasMask) ? `<button data-act="openmask" title="Tự gọi tên các nhãn bị che">▧ ${at.reduce((s, a) => s + C.masksOf(a).length, 0)} nhãn</button>` : ''}${links ? `<button data-act="openlink" title="Mở tài liệu gốc">↗ ${links > 1 ? links + ' tài liệu' : 'Tài liệu'}</button>` : ''}${audio ? `<button data-act="play" title="Nghe ghi âm">♪ ${audio > 1 ? audio + ' ghi âm' : 'Ghi âm'}</button>` : ''}${other ? `<span>▤ ${other}</span>` : ''}</div>` : '')
    + (s.body ? `<button class="ni" data-act="notenode" title="Xem và sửa ghi chú" aria-label="Xem và sửa ghi chú">${svg('note')}</button>` : '')
    + (S.prefs.levels && r?.lv ? `<i class="lv" style="background:var(--l${r.lv})" title="L${r.lv} · ${LV[r.lv]}"></i>` : '')
    + (n.children.length && (n !== viewRoot() || n === root()) ? `<button class="f ${n.collapsed ? '' : 'open'}" data-act="fold" aria-label="${n.collapsed ? 'Mở' : 'Thu'} nhánh">${n.collapsed ? C.count(n) - 1 : '−'}</button>` : '');
}
let editing = null;
function draw(keep = true) {
  const r = rec(); $('#title').textContent = r ? r.data.root.title : 'MindMap Studio';
  if (!r) { els.forEach(e => e.remove()); els.clear(); sigs.clear(); $('#wires').innerHTML = ''; drawInfo(); return; }
  S.inc = C.incoming([...S.maps.values()].filter(x => !x.deleted).map(x => x.data)); const vs = visible(), live = new Set(vs.map(v => v.n.id)), host = $('#nodes'), old = S.pos, anchor = keep && primary() && old.get(primary());
  for (const [id, e] of els) if (!live.has(id)) { e.remove(); els.delete(id); sigs.delete(id); }
  for (const v of vs) {
    let e = els.get(v.n.id); if (!e) { e = document.createElement('div'); e.dataset.id = v.n.id; els.set(v.n.id, e); host.append(e); }
    const cls = `n d${Math.min(v.d, 2)}${S.focus && v.n.id === S.focus ? ' hub' : ''}${S.sel.includes(v.n.id) ? ' sel' : ''}${v.cov && !S.reveal.has(v.n.id) ? ' cov' : ''}`; if (e.className !== cls) e.className = cls;
    e.style.setProperty('--c', v.c);
    if (editing?.id === v.n.id) continue;
    const h = nodeHTML(v); if (sigs.get(v.n.id) !== h) { e.innerHTML = h; sigs.set(v.n.id, h); }
  }
  $('#board').classList.toggle('hide', S.prefs.hide);
  relayout(vs, anchor); drawBar(); drawInfo(); markSticker();
}
function relayout(vs = visible(), anchor) {
  const size = new Map(vs.map(v => { const e = els.get(v.n.id); return [v.n.id, { w: e.offsetWidth, h: e.offsetHeight }]; }));
  S.pos = C.layout(viewRoot(), id => size.get(id), { both: twoSide(), foldRoot: viewRoot() === root() });
  const now = anchor && S.pos.get(primary());
  if (now) { S.view.x += (anchor.x - now.x) * S.view.k; S.view.y += (anchor.y - now.y) * S.view.k; apply(); }
  let d = '';
  for (const v of vs) {
    const p = S.pos.get(v.n.id), e = els.get(v.n.id); e.style.transform = `translate(${p.x}px,${p.y}px)`; e.classList.toggle('left', p.side < 0);
    if (!v.p) continue; const q = S.pos.get(v.p.id), y1 = q.y + q.h / 2, y2 = p.y + p.h / 2, x1 = p.side > 0 ? q.x + q.w : q.x, x2 = p.side > 0 ? p.x : p.x + p.w, m = (x1 + x2) / 2;
    d += `<path stroke="${esc(v.c)}" d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}"/>`;
  }
  let lb = ''; for (const w of relWires(vs)) { const h = `<path class="rel${w.on ? ' on' : ''}" d="${w.d}"/><path class="rel hd${w.on ? ' on' : ''}" d="${w.head}"/>`; if (w.on) lb = h + lb; else d += h; if (w.text) lb += `<text class="${w.on ? 'on' : ''}" x="${w.x}" y="${w.y}">${esc(w.text)}</text>`; }
  $('#wires').innerHTML = d; $('#rels').innerHTML = lb;
}
/** Chỗ đặt chữ trên đường cong: gần giữa nhất mà không đè lên nhánh nào. */
function spot(x1, y1, c1, c2, x2, y2, text) {
  const at = t => { const u = 1 - t; return { x: u * u * u * x1 + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t * t * t * x2, y: u * u * (u + 3 * t) * y1 + t * t * (t + 3 * u) * y2 }; }, w = text.length * 3.7 + 6;
  for (const t of [.5, .44, .56, .38, .62, .32, .68, .26, .74, .2, .8, .14, .86]) { const p = at(t); if (![...S.pos.values()].some(q => p.x + w > q.x && p.x - w < q.x + q.w && p.y + 11 > q.y && p.y - 11 < q.y + q.h)) return p; } return at(.5);
}
/** Đường nối giữa hai nhánh đang hiện. Nhánh đang chọn thì đường của nó đậm lên. */
function relWires(vs) {
  const out = []; if (!S.prefs.rels) return out;
  for (const { n } of vs) for (const l of n.links || []) {
    const p = !l.map && S.pos.get(n.id), q = S.pos.get(l.to); if (!p || !q) continue; const y1 = p.y + p.h / 2, y2 = q.y + q.h / 2; let x1, x2, a, b;
    if (p.x + p.w + 20 < q.x) { x1 = p.x + p.w; x2 = q.x; a = b = Math.max(40, (x2 - x1) / 2); b = -b; } else if (q.x + q.w + 20 < p.x) { x1 = p.x; x2 = q.x + q.w; b = Math.max(40, (x1 - x2) / 2); a = -b; }
    else { const s = p.side || 1; x1 = s > 0 ? p.x + p.w : p.x; x2 = s > 0 ? q.x + q.w : q.x; a = b = s * Math.min(170, 46 + Math.abs(y2 - y1) * .22); }
    const c1 = x1 + a, c2 = x2 + b, v = Math.sign(x2 - c2) || 1; out.push({ d: `M${x1} ${y1}C${c1} ${y1} ${c2} ${y2} ${x2} ${y2}`, head: `M${x2 - v * 9} ${y2 - 5}L${x2} ${y2}L${x2 - v * 9} ${y2 + 5}`, ...spot(x1, y1, c1, c2, x2, y2, l.text), text: l.text, on: S.sel.includes(n.id) || S.sel.includes(l.to) });
  }
  return out;
}
const apply = () => {
  const { x, y, k } = S.view, b = $('#board'); $('#stage').style.transform = `translate(${x}px,${y}px) scale(${k})`;
  const g = 26 * (k < .5 ? k * 2 : k); b.style.backgroundSize = `${g}px ${g}px`; b.style.backgroundPosition = `${x}px ${y}px`; $('#zv').textContent = Math.round(k * 100) + '%';
};
function zoomAt(k, cx, cy) {
  const b = $('#board').getBoundingClientRect(); cx ??= b.width / 2; cy ??= b.height / 2; k = Math.max(.08, Math.min(3, k));
  S.view.x = cx - (cx - S.view.x) * k / S.view.k; S.view.y = cy - (cy - S.view.y) * k / S.view.k; S.view.k = k; apply();
}
function fit() {
  if (!S.pos.size) return; const b = $('#board').getBoundingClientRect(); let a = 1e9, t = 1e9, r = -1e9, m = -1e9;
  for (const p of S.pos.values()) { a = Math.min(a, p.x); t = Math.min(t, p.y); r = Math.max(r, p.x + p.w); m = Math.max(m, p.y + p.h); }
  const k = Math.max(.08, Math.min(1.1, (b.width - 60) / (r - a), (b.height - 60) / (m - t)));
  S.view = { k, x: (b.width - (a + r) * k) / 2, y: (b.height - (t + m) * k) / 2 }; apply();
}
/** Khi mở sơ đồ: chữ phải đọc được. Quá lớn để vừa màn hình thì đặt chủ đề gốc ở mép trái. */
function home() {
  fit(); const min = innerWidth < 600 ? .7 : .8, p = S.pos.get(viewRoot()?.id); if (S.view.k >= min || !p) return;
  const b = board.getBoundingClientRect(); S.view = { k: min, x: twoSide() ? b.width / 2 - (p.x + p.w / 2) * min : 28 - p.x * min, y: b.height / 2 - (p.y + p.h / 2) * min }; apply();
}
function show(id, center = false) {
  const p = S.pos.get(id); if (!p) return; const b = $('#board').getBoundingClientRect(), { x, y, k } = S.view, l = p.x * k + x, t = p.y * k + y, w = p.w * k, h = p.h * k;
  const up = phone() && !body.classList.contains('noinfo') ? .22 : .5;   // điện thoại: bảng chi tiết che nửa dưới
  if (center) { S.view.x = b.width / 2 - (p.x + p.w / 2) * k; S.view.y = b.height * up - (p.y + p.h / 2) * k; }
  else { S.view.x += l < 20 ? 20 - l : l + w > b.width - 24 ? b.width - 24 - l - w : 0; S.view.y += t < 20 ? 20 - t : t + h > b.height - 24 ? b.height - 24 - t - h : 0; }
  apply();
}
function pick(id, add = false) { S.sel = add ? (S.sel.includes(id) && S.sel.length > 1 ? S.sel.filter(x => x !== id) : [...S.sel.filter(x => x !== id), id]) : [id]; draw(); }
function goTo(mapId, id, from = null) {
  S.back = from;
  if (mapId !== S.cur) openMap(mapId); setMode('map'); S.focus = null;
  for (let e = at(id); e?.parent; e = at(e.parent.id)) e.parent.collapsed = false;
  touchRec(rec(), false); S.sel = [node(id) ? id : root().id]; draw(false); if (S.view.k < .6) S.view.k = .9; show(primary(), true);
}

/* ---------- Thao tác trên nhánh ---------- */
const clone = n => { const c = structuredClone(n), ids = new Map(); C.walk(c, x => { const was = x.id; x.id = C.uid(); ids.set(was, x.id); x.notes = x.notes.split('\n').filter(l => !/^\s*KID:/.test(l)).join('\n'); (x.attachments || []).forEach(a => { const o = a.id; a.id = C.uid(); if (a.hasData && S.blobs.has(o)) addBlob(a.id, S.blobs.get(o)); else if (a.pending || a.driveFile) a.fk ||= o; }); }); C.walk(c, x => x.links?.forEach(l => { l.id = C.uid(); if (!l.map && ids.has(l.to)) l.to = ids.get(l.to); else { l.map ||= S.clipMap; if (l.map === S.cur || !l.map) delete l.map; } })); return c; };
const addBlob = (id, d) => { S.blobs.set(id, d); return DB.putBlob(id, d); };
function addChild(id = primary(), n = C.newNode(''), go = true) { if (!node(id) || locked()) return; edit(() => { const p = node(id); p.children.push(n); p.collapsed = false; }); S.sel = [n.id]; draw(); show(n.id); if (go) startEdit(n.id, true); }
function addSibling(before = false) {
  if (locked()) return;
  const e = at(primary()); if (!e) return; if (!e.parent || e.node.id === S.focus) return addChild();
  const n = C.newNode(''); edit(() => { const p = node(e.parent.id); p.children.splice(p.children.findIndex(c => c.id === e.node.id) + (before ? 0 : 1), 0, n); }); S.sel = [n.id]; draw(); show(n.id); startEdit(n.id, true);
}
const tops = () => S.sel.filter(id => id !== root().id && !S.sel.some(o => o !== id && C.contains(node(o), id)));
function remove() {
  if (locked()) return;
  const ids = tops(); if (!ids.length) return; const n = ids.reduce((s, id) => s + C.count(node(id)), 0), e = at(ids[0]), i = e.parent.children.findIndex(c => c.id === ids[0]);
  const next = e.parent.children[i + 1] || e.parent.children[i - 1] || e.parent;
  if (ids.includes(S.focus)) S.focus = null;
  edit(() => ids.forEach(id => { const p = at(id).parent; p.children = p.children.filter(c => c.id !== id); })); S.sel = [node(next.id) ? next.id : root().id]; draw();
  if (n > 1) toast(`Đã xóa ${n} chủ đề`, 'Hoàn tác', () => step(S.undo, S.redo));
}
function move(ids, to, idx) {
  if (locked(true)) return;
  ids = ids.filter(id => id !== root().id && !C.contains(node(id), to)); if (!ids.length) return;
  edit(() => { const mark = idx == null ? null : node(to).children.slice(idx).find(c => !ids.includes(c.id))?.id, ns = ids.map(id => { const e = at(id); e.parent.children = e.parent.children.filter(c => c.id !== id); return e.node; });
    const p = node(to), k = mark ? p.children.findIndex(c => c.id === mark) : p.children.length; p.children.splice(k, 0, ...ns); if (idx == null) p.collapsed = false; });
}
function nudge(d) { const e = at(primary()); if (!e?.parent) return; const i = e.parent.children.indexOf(e.node), j = i + d; if (j < 0 || j >= e.parent.children.length) return; edit(() => { const l = node(e.parent.id).children; [l[i], l[j]] = [l[j], l[i]]; }); }
function fold(id, v) { const n = node(id); if (!n?.children.length) return; n.collapsed = v ?? !n.collapsed; if (n.collapsed) C.walk(n, c => { if (c.children.length) c.collapsed = true; }); if (n.collapsed && !S.sel.every(s => s === id || !C.contains(n, s))) S.sel = [id]; touchRec(rec(), false); flush(); const s = S.sel; S.sel = [id]; draw(); if (s[0] !== id) { S.sel = s; draw(); } }
/** Cấp tính từ chủ đề đang xem. Thu luôn các tầng bên trong, nên mở lại sẽ chỉ ra từng cấp. */
const depths = () => { const m = new Map(); (function go(n, d) { m.set(n.id, d); n.children.forEach(c => go(c, d + 1)); })(viewRoot(), 0); return m; };
function afterFold() { const seen = new Set(visible().map(v => v.n.id)); S.sel = S.sel.filter(id => seen.has(id)); if (!S.sel.length) S.sel = [viewRoot().id]; touchRec(rec(), false); flush(); draw(false); home(); }
function foldTo(depth) { if (!rec()) return; const d = depths(); if (viewRoot() === root()) root().collapsed = false; C.walk(viewRoot(), n => { if (n !== viewRoot()) n.collapsed = n.children.length > 0 && d.get(n.id) >= depth; }); afterFold(); }
function copyBranch(cut) { if (cut && locked()) return; const ids = tops().length ? tops() : [root().id]; S.clip = ids.map(id => structuredClone(node(id))); S.clipMap = S.cur; S.clipText = S.clip.map(n => C.toMarkdown(n)).join('\n'); navigator.clipboard?.writeText(S.clipText).catch(() => {}); toast(cut ? 'Đã cắt nhánh' : 'Đã sao chép nhánh'); if (cut) remove(); }
function startEdit(id, fresh = false, replace = false) {
  if (locked(true)) return;
  const e = els.get(id), t = e?.querySelector('.t'); if (!t || (S.prefs.hide && e.classList.contains('cov'))) return; stopEdit();
  editing = { id, fresh, was: node(id).title }; t.contentEditable = 'plaintext-only'; if (t.contentEditable !== 'plaintext-only') t.contentEditable = 'true';
  t.focus({ preventScroll: true }); const s = getSelection(), g = document.createRange(); g.selectNodeContents(t); s.removeAllRanges(); s.addRange(g); if (!replace && !fresh) g.collapse(false);
  t.oninput = () => relayout(visible(), S.pos.get(id)); t.onblur = () => stopEdit();
  t.onkeydown = ev => {
    ev.stopPropagation(); if (ev.isComposing || ev.keyCode === 229) return;
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); stopEdit(); $('#board').focus(); }
    else if (ev.key === 'Tab') { ev.preventDefault(); stopEdit(); if (node(id)) addChild(id); }
    else if (ev.key === 'Escape') { ev.preventDefault(); t.textContent = editing.was; stopEdit(); $('#board').focus(); }
  };
}
function stopEdit() {
  if (!editing) return; const { id, fresh, was } = editing, t = els.get(id)?.querySelector('.t'), v = (t?.innerText || '').replace(/\s+/g, ' ').trim(); editing = null; sigs.delete(id);
  if (!node(id)) return draw();
  if (!v && fresh && !node(id).children.length) { const p = at(id).parent; S.sel = [p.id]; step(S.undo, []); S.sel = [p.id]; draw(); return; }
  if (v && v !== was) { if (fresh) { node(id).title = v; touchRec(rec()); draw(); } else edit(() => { node(id).title = v; }); if (id === root().id) drawSide(); } else draw();
}
function arrow(k) {
  const id = primary(), e = at(id), p = S.pos.get(id); if (!e || !p) return; const out = p.side > 0 ? 'ArrowRight' : 'ArrowLeft'; let to;
  if (id === viewRoot().id && /Left|Right/.test(k)) { const want = k === 'ArrowRight' ? 1 : -1, ks = e.node.children.filter(c => S.pos.get(c.id)?.side === want); to = ks[Math.floor(ks.length / 2)]?.id; }
  else if (k === out) { if (e.node.collapsed) return fold(id, false); to = e.node.children[Math.floor((e.node.children.length - 1) / 2)]?.id; }
  else if (/Left|Right/.test(k)) to = e.parent?.id;
  else { const dir = k === 'ArrowDown' ? 1 : -1, cx = p.x + p.w / 2; let best = 1e12; for (const [i, q] of S.pos) { const dy = (q.y + q.h / 2 - p.y - p.h / 2) * dir; if (i !== id && dy > 2 && q.side === p.side) { const s = dy + Math.abs(q.x + q.w / 2 - cx) * 3; if (s < best) { best = s; to = i; } } } }
  if (to && S.pos.has(to)) { pick(to); show(to); }
}

/* ---------- Chuột, chạm, bàn phím ---------- */
const board = $('#board'), ptr = new Map(); let g = null;
board.addEventListener('pointerdown', e => {
  $('#pop').hidden = true; closeNote(); if (e.target.closest('button') || e.target.isContentEditable || e.button === 2) return; if (editing) stopEdit();
  board.focus({ preventScroll: true }); ptr.set(e.pointerId, e); board.setPointerCapture(e.pointerId); const el = e.target.closest('.n');
  if (ptr.size === 2) { const [a, b] = [...ptr.values()]; clearTimeout(g?.hold); endDrag(); g = { pinch: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), k: S.view.k }; return; }
  g = { x: e.clientX, y: e.clientY, vx: S.view.x, vy: S.view.y, id: el?.dataset.id, img: el ? [...el.querySelectorAll('img:not(.st)')].indexOf(e.target) : -1, moved: false, touch: e.pointerType === 'touch' };
  if (g.touch && g.id) g.hold = setTimeout(() => { if (g && !g.moved) { g.grab = true; navigator.vibrate?.(15); if (!S.sel.includes(g.id)) pick(g.id); } }, 420);
});
board.addEventListener('pointermove', e => {
  if (!ptr.has(e.pointerId) || !g) return; ptr.set(e.pointerId, e); const r = board.getBoundingClientRect();
  if (g.pinch) { if (ptr.size < 2) return; const [a, b] = [...ptr.values()], cx = (a.clientX + b.clientX) / 2 - r.left, cy = (a.clientY + b.clientY) / 2 - r.top; if (g.cx != null) { S.view.x += cx - g.cx; S.view.y += cy - g.cy; } g.cx = cx; g.cy = cy; zoomAt(g.k * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / g.pinch, cx, cy); return; }
  const dx = e.clientX - g.x, dy = e.clientY - g.y; if (!g.moved && Math.hypot(dx, dy) < 6) return;
  if (!g.moved) { g.moved = true; clearTimeout(g.hold); g.drag = !S.prefs.lock && g.id && (!g.touch || g.grab) && g.id !== root().id; if (g.drag) { if (!S.sel.includes(g.id)) pick(g.id); g.ids = tops(); g.ids.forEach(i => els.get(i)?.classList.add('drag')); } else board.classList.add('pan'); }
  if (!g.drag) { S.view.x = g.vx + dx; S.view.y = g.vy + dy; apply(); return; }
  target((e.clientX - r.left - S.view.x) / S.view.k, (e.clientY - r.top - S.view.y) / S.view.k);
});
function target(x, y) {
  document.querySelector('.n.into')?.classList.remove('into'); $('#drop').style.display = 'none'; g.to = null;
  for (const [id, p] of S.pos) {
    if (x < p.x - 8 || x > p.x + p.w + 30 || y < p.y - 8 || y > p.y + p.h + 8 || g.ids.some(i => C.contains(node(i), id))) continue;
    const f = (y - p.y) / p.h, e = at(id);
    if (e.parent && id !== viewRoot().id && (f < .27 || f > .73)) { const after = f > .73; g.to = { id: e.parent.id, idx: e.parent.children.indexOf(e.node) + (after ? 1 : 0) }; const k = S.view.k; Object.assign($('#drop').style, { display: 'block', left: p.x * k + S.view.x + 'px', width: p.w * k + 'px', top: (after ? p.y + p.h + 5 : p.y - 7) * k + S.view.y + 'px' }); }
    else { g.to = { id }; els.get(id).classList.add('into'); }
    return;
  }
}
function endDrag() { document.querySelectorAll('.n.drag,.n.into').forEach(n => n.classList.remove('drag', 'into')); $('#drop').style.display = 'none'; board.classList.remove('pan'); }
let lastTap = [0, ''];
board.addEventListener('pointerup', e => {
  ptr.delete(e.pointerId); const d = g; clearTimeout(d?.hold); endDrag(); if (d?.pinch) { if (!ptr.size) g = null; return; } g = null; if (!d) return;
  if (d.drag) { if (d.to) move(d.ids, d.to.id, d.to.idx); return; }
  if (d.moved) return;
  if (!d.id) { if (touch) body.classList.add('noinfo', 'noside'); return; }
  if (S.join) { const j = S.join; if (S.cur === j.map && d.id === j.id) return; S.join = null; addRel(j, S.cur, d.id); if (S.cur !== j.map) goTo(j.map, j.id); return relDlg(j.id); }
  if (d.grab) return nodeMenu(e.clientX, e.clientY);
  if (S.prefs.hide && els.get(d.id)?.classList.contains('cov')) { S.reveal.add(d.id); return pick(d.id); }
  if (Date.now() - lastTap[0] < 350 && lastTap[1] === d.id) { lastTap = [0, '']; if (d.img < 0) return startEdit(d.id); const l = (node(d.id).attachments || []).filter(a => a.kind === 'image' && a.showOnMap !== false && S.blobs.has(a.id)); return l[d.img] && lightbox(l[d.img].id); }
  lastTap = [Date.now(), d.id]; pick(d.id, e.shiftKey || e.metaKey || e.ctrlKey);
});
board.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); clearTimeout(g?.hold); endDrag(); g = null; });
board.addEventListener('wheel', e => { e.preventDefault(); const r = board.getBoundingClientRect(), u = e.deltaMode ? 18 : 1; if (e.ctrlKey || e.metaKey) zoomAt(S.view.k * Math.exp(-Math.max(-60, Math.min(60, e.deltaY * u)) * .009), e.clientX - r.left, e.clientY - r.top); else { S.view.x -= (e.shiftKey ? e.deltaY : e.deltaX) * u; S.view.y -= (e.shiftKey ? 0 : e.deltaY) * u; apply(); } }, { passive: false });
board.addEventListener('contextmenu', e => { e.preventDefault(); const el = e.target.closest('.n'); if (!el || touch) return; if (!S.sel.includes(el.dataset.id)) pick(el.dataset.id); nodeMenu(e.clientX, e.clientY); });
function nodeMenu(x, y) {
  const n = node(primary()), r = n === root();
  if (S.prefs.lock) return menu(x, y, [['Tập trung vào nhánh này', () => focusOn(n.id)], ['Ôn nhánh này', () => study({ map: S.cur, branch: n.id })], C.splitNotes(n.notes).body && ['Xem ghi chú', () => openNote(n.id, false)], ['Sao chép', () => copyBranch()], null, ['Mở khóa chỉnh sửa', () => A.lock()]].filter(i => i !== ''));
  menu(x, y, [['Thêm nhánh con', () => addChild(), 'Tab'], !r && ['Thêm nhánh cùng cấp', () => addSibling(), 'Enter'], ['Đổi tên', () => startEdit(n.id), 'F2'], null,
    !r && ['Tập trung vào nhánh này', () => focusOn(n.id)], ['Ôn nhánh này', () => study({ map: S.cur, branch: n.id })], ['Sao chép vị trí nhánh cho Claude', () => copyPos(n.id)], null,
    ['Sao chép', () => copyBranch(), '⌘C'], ['Cắt', () => copyBranch(true), '⌘X'], ['Dán vào nhánh', () => pasteFromClipboard(), '⌘V'], S.sel.length === 2 && ['Nối hai nhánh đang chọn', () => { const [a, b] = S.sel; addRel({ map: S.cur, id: a, text: '' }, S.cur, b); relDlg(a); }], ['Nối với nhánh khác', () => relDlg(n.id)], ['Câu hỏi, tình huống', () => editQuiz(n.id)], ['Sticker', openSticker], [n.task ? 'Bỏ ô việc' : 'Thêm ô việc', setTask], ['Viết ghi chú', () => openNote(), 'F4'], ['Ghi âm vào nhánh', () => record()], ['Chèn ảnh', () => pickImages()], ['Chèn video', () => addLink(true)], ['Chèn liên kết', () => addLink()], null, !r && ['Xóa nhánh', remove, 'Del', 'bad']].filter(i => i !== false));
}
const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
addEventListener('keydown', e => {
  const m = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (e.key === 'Escape') { $('#pop').hidden = true; if (S.join && !$('#dlg').open) { S.join = null; return drawBar(); } if (noteSave) { closeNote(); board.focus(); return; } if (!$('#stk').hidden && !$('#dlg').open) { closeSticker(); board.focus(); return; } if (S.focus && S.mode === 'map' && !$('#dlg').open && !typing(e)) unfocus(); }
  if ($('#dlg').open) return;
  if (m && k === 'k') { e.preventDefault(); return search(); }
  if (typing(e)) return;
  if (S.mode === 'study') return studyKey(e);
  if (S.mode !== 'map' || !rec() || (e.target.closest('button') && /Enter| /.test(e.key))) return;
  const done = f => { e.preventDefault(); f(); };
  if (m) {
    if (k === 'z') return done(() => e.shiftKey ? step(S.redo, S.undo) : step(S.undo, S.redo)); if (k === 'y') return done(() => step(S.redo, S.undo));
    if (k === 'c') return done(() => copyBranch()); if (k === 'x') return done(() => copyBranch(true)); if (k === 'f') return done(search);
    if (k === 'a') return done(() => { S.sel = [...S.pos.keys()]; draw(); }); if (k === '0') return done(fit); if (k === '=' || k === '+') return done(() => zoomAt(S.view.k * 1.2)); if (k === '-') return done(() => zoomAt(S.view.k / 1.2)); return;
  }
  if (e.altKey && /Up|Down/.test(e.key)) return done(() => nudge(e.key === 'ArrowUp' ? -1 : 1));
  if (e.key === 'Tab') return done(() => addChild()); if (e.key === 'Enter') return done(() => addSibling(e.shiftKey)); if (e.key === 'F2') return done(() => startEdit(primary())); if (e.key === 'F4') return done(() => openNote());
  if (/Delete|Backspace/.test(e.key)) return done(remove); if (e.key === ' ') return done(() => fold(primary())); if (/^Arrow/.test(e.key)) return done(() => arrow(e.key));
  if (!e.altKey && (e.key.length === 1 || e.keyCode === 229 || e.key === 'Process')) startEdit(primary(), false, true);
});

/* ---------- Dán và ảnh ---------- */
async function shrink(file) {
  const raw = () => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
  if (/svg|gif/.test(file.type)) return { data: await raw(), mime: file.type };
  const bmp = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = bmp.width * k; c.height = bmp.height * k;
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); const d = c.toDataURL('image/webp', .88), o = await raw();
  return k === 1 && o.length <= d.length ? { data: o, mime: file.type } : { data: d, mime: d.slice(5, d.indexOf(';')) };
}
async function addImages(files, id = primary()) {
  if (locked()) return;
  const l = [...files].filter(f => f.type.startsWith('image/')); if (!l.length || !node(id)) return;
  const at = []; for (const f of l) try { const { data, mime } = await shrink(f), a = { id: C.uid(), name: f.name || 'Ảnh dán', kind: 'image', mime, size: Math.round(data.length * .75), hasData: true, showOnMap: true }; await addBlob(a.id, data); at.push(a); } catch { toast(`Không đọc được ảnh ${f.name}`); }
  if (at.length && node(id)) { edit(() => { (node(id).attachments ||= []).push(...at); }); toast(`Đã thêm ${at.length} ảnh`); }
}
const pickFile = (accept, fn, multiple = false) => { const f = $('#file'); f.accept = accept; f.multiple = multiple; f.value = ''; f.onchange = () => fn([...f.files]); f.click(); };
/* ---------- Ghi âm ---------- */
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const nodeIn = (mapId, id) => { const m = S.maps.get(mapId); return m && !m.deleted ? C.index(m.data.root).get(id)?.node : null; };
let R = null;
const MIME = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
async function record(mapId = S.cur, id = primary()) {
  if (S.mode === 'map' && locked()) return;
  if (R) return toast('Đang ghi âm rồi'); const n = nodeIn(mapId, id); if (!n) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('Trình duyệt này không hỗ trợ ghi âm');
  R = { starting: true }; let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); }
  catch (e) { R = null; return toast(e.name === 'NotAllowedError' ? 'Chưa cho phép dùng micro. Hãy bật micro cho trang này trong cài đặt trình duyệt.' : 'Không mở được micro: ' + e.message, '', null, 8000); }
  const type = MIME.find(t => MediaRecorder.isTypeSupported(t)), rec = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 48000 });
  await clearDraft(); let i = 0; R = { rec, stream, mapId, id, title: n.title, chunks: [], ms: 0, from: Date.now(), writes: Promise.resolve() };
  const r0 = R, meta = { mapId, id, mime: (rec.mimeType || type || 'audio/webm').split(';')[0], at: Date.now() }; r0.mime = meta.mime; r0.writes = DB.set('draft', meta);
  // Cứ 5 giây cất một đoạn xuống máy: trang bị đóng giữa chừng vẫn lấy lại được.
  rec.ondataavailable = e => { if (!e.data.size) return; r0.chunks.push(e.data); const k = 'draft:' + String(i++).padStart(6, '0'); r0.writes = r0.writes.then(() => DB.putFile(k, e.data)).catch(() => {}); };
  stream.getAudioTracks()[0].onended = () => { if (R === r0) finishRec(); };
  try { const ax = r0.ax = new AudioContext(), an = ax.createAnalyser(); an.fftSize = 512; ax.createMediaStreamSource(stream).connect(an); const buf = new Uint8Array(512); r0.level = () => { an.getByteTimeDomainData(buf); return Math.min(1, buf.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 70); }; } catch { r0.level = () => 0; }
  try { r0.lock = await navigator.wakeLock?.request('screen'); } catch { /* không bắt buộc */ }
  rec.start(5000); r0.from = Date.now(); drawRec(); r0.t = setInterval(tickRec, 150);
}
const recTime = () => (R.ms + (R.rec.state === 'recording' ? Date.now() - R.from : 0)) / 1000;
function drawRec() {
  const b = $('#rec'); b.hidden = !R?.rec; if (b.hidden) return; const p = R.rec.state === 'paused';
  b.innerHTML = `<i class="${p ? '' : 'on'}"></i><div class="grow"><b id="rt">${mmss(recTime())}</b> <span class="dim sm">${p ? 'Đang tạm dừng' : 'Đang ghi vào'}: ${esc(R.title)}</span><div class="track"><i id="rl"></i></div></div><button data-act="recpause">${p ? 'Ghi tiếp' : 'Tạm dừng'}</button><button class="p" data-act="recdone">Xong</button><button class="g" data-act="reccancel">Bỏ</button>`;
}
function tickRec() { if (!R?.rec || !$('#rt')) return; $('#rt').textContent = mmss(recTime()); $('#rl').style.width = (R.rec.state === 'recording' ? R.level() * 100 : 0) + '%'; }
function pauseRec() { if (R.rec.state === 'recording') { R.ms += Date.now() - R.from; R.rec.pause(); } else { R.from = Date.now(); R.rec.resume(); } drawRec(); }
async function stopRec() {
  const r = R, dur = recTime(); clearInterval(r.t); if (r.rec.state !== 'inactive') await new Promise(ok => { r.rec.onstop = ok; r.rec.stop(); });
  R = null; r.stream.getTracks().forEach(t => t.stop()); r.ax?.close().catch(() => {}); r.lock?.release().catch(() => {}); drawRec(); await r.writes; return { ...r, dur };
}
async function finishRec() { if (!R?.rec || R.ending) return; R.ending = true; const r = await stopRec(), blob = new Blob(r.chunks, { type: r.mime }); if (!blob.size) return toast('Bản ghi trống'); if (await addAudio(r.mapId, r.id, blob, r.dur)) await clearDraft(); }
async function cancelRec() { if (recTime() > 5 && !await confirmBox('Bỏ bản ghi này?', `Đoạn ghi ${mmss(recTime())} sẽ bị xóa.`, 'Bỏ bản ghi')) return; if (R?.rec && !R.ending) { R.ending = true; await stopRec(); await clearDraft(); } }
async function clearDraft() { for (const k of await DB.fileKeys()) if (String(k).startsWith('draft:')) await DB.delFile(k); await DB.set('draft', null); }
async function recoverDraft() {
  const d = await DB.get('draft'); if (!d) return; const ks = (await DB.fileKeys()).filter(k => String(k).startsWith('draft:')).sort(); if (!ks.length) return clearDraft();
  const blob = new Blob(await Promise.all(ks.map(k => DB.getFile(k))), { type: d.mime });
  dialog('Có bản ghi âm chưa lưu', `<p>Trang đã đóng khi đang ghi lúc ${new Date(d.at).toLocaleString('vi-VN')}. Nghe thử rồi chọn giữ hay bỏ.</p><audio controls id="dra"></audio><div class="df"><button id="drx">Bỏ</button><button class="p" id="drk">Giữ lại</button></div>`);
  $('#dra').src = URL.createObjectURL(blob); $('#drx').onclick = async () => { close(); await clearDraft(); };
  $('#drk').onclick = async () => { close(); const ok = nodeIn(d.mapId, d.id); if (await addAudio(ok ? d.mapId : S.cur, ok ? d.id : root()?.id, blob, 0)) await clearDraft(); };
}
async function addAudio(mapId, id, blob, dur, name) {
  const r = S.maps.get(mapId), n = nodeIn(mapId, id); if (!n) { toast('Nhánh đã bị xóa. Bản ghi vẫn được giữ, mở lại trang để lưu vào chỗ khác.', '', null, 9000); return false; }
  const ext = { 'audio/mp4': '.m4a', 'audio/webm': '.webm', 'audio/ogg': '.ogg' }[blob.type] || '', now = new Date(), p = x => String(x).padStart(2, '0');
  const a = { id: C.uid(), name: name || `Ghi âm ${p(now.getDate())}-${p(now.getMonth() + 1)}-${now.getFullYear()} ${p(now.getHours())}h${p(now.getMinutes())}${ext}`, kind: 'audio', mime: blob.type, size: blob.size, ...(dur > 0 && { duration: Math.round(dur) }), pending: true };
  try { await DB.putFile(a.id, blob); } catch (e) { toast('Không lưu được ghi âm: ' + e.message, 'Tải về máy', () => download(a.name, blob), 60000); return false; }
  const put = () => (nodeIn(mapId, id).attachments ||= []).push(a); if (mapId === S.cur) edit(put, true); else { put(); touchRec(r); } toast(`Đã lưu ghi âm vào "${n.title}"`); return true;
}
async function audioBlob(a) {
  if (S.blobs.has(a.id)) return (await fetch(S.blobs.get(a.id))).blob(); const k = C.fileKey(a), b = await DB.getFile(k); if (b) return b;
  if (!a.driveFile) throw new Error('Ghi âm này còn ở máy đã thu, chưa lên Drive'); if (!G.connected()) throw new Error('Bấm nút trạng thái để nối Drive rồi nghe lại');
  const f = await G.download(a.driveFile), t = new Blob([f], { type: a.mime || f.type }); await DB.putFile(k, t); return t;
}
async function play(id) {
  const box = document.querySelector(`[data-aud="${CSS.escape(id)}"]`), a = findAtt(id); if (!box || !a) return; box.textContent = 'Đang mở…';
  try { const b = await audioBlob(a), el = Object.assign(new Audio(URL.createObjectURL(b)), { controls: true }); el.onerror = () => { box.textContent = 'Trình duyệt này không phát được định dạng ' + (a.mime || ''); }; box.replaceChildren(el); el.play().catch(() => {}); } catch (e) { box.innerHTML = `<button data-act="playatt" data-id="${esc(id)}">▶ Nghe</button> <span class="warn">${esc(e.message)}</span>`; }
}
const audioRow = a => `<div class="aud" data-aud="${esc(a.id)}"><button data-act="playatt" data-id="${esc(a.id)}">▶ Nghe${a.duration ? ' ' + mmss(a.duration) : ''}</button></div>`;
/** Bản sao lưu đầy đủ: nhúng cả ghi âm đang có trên máy. */
async function full(data) {
  const m = C.hydrate(data, S.blobs), l = []; C.walk(m.root, n => (n.attachments || []).forEach(a => { if (a.kind === 'audio' && !a.data) l.push(a); })); let miss = 0;
  for (const a of l) { const b = await DB.getFile(C.fileKey(a)); if (b) a.data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); }); else miss++; }
  if (miss) toast(`${miss} ghi âm chỉ có trên Drive nên không nằm trong tệp sao lưu`, '', null, 9000); return m;
}
const pickAudio = () => { if (locked()) return; const m = S.cur, id = primary(); pickFile('audio/*,.m4a,.mp3,.wav', async l => { for (const f of l) { if (f.size > 1e8) { toast(`${f.name} lớn hơn 100 MB`); continue; } await addAudio(m, id, new Blob([f], { type: f.type || 'audio/mpeg' }), 0, f.name); } }, true); };
const pickImages = () => locked() || pickFile('image/*', l => addImages(l), true);
board.addEventListener('dragover', e => e.preventDefault());
board.addEventListener('drop', e => { e.preventDefault(); const id = e.target.closest?.('.n')?.dataset.id || primary(); if (e.dataTransfer.files.length) { if (/\.(json|md|txt)$/i.test(e.dataTransfer.files[0].name)) importFiles([...e.dataTransfer.files]); else addImages(e.dataTransfer.files, id); } });
addEventListener('paste', e => { if (typing(e) || $('#dlg').open || S.mode !== 'map' || !rec()) return; const im = [...e.clipboardData.files]; if (im.some(f => f.type.startsWith('image/'))) { e.preventDefault(); return addImages(im); } e.preventDefault(); pasteText(e.clipboardData.getData('text/plain')); });
async function pasteFromClipboard() { try { pasteText(await navigator.clipboard.readText()); } catch { S.clip ? pasteText(S.clipText) : toast('Trình duyệt chặn đọc bộ nhớ tạm. Hãy bấm ⌘V.'); } }
function pasteText(t) {
  if (locked()) return;
  if (!t?.trim()) return; const id = primary(), nl = s => s.replace(/\r/g, '').trim();
  if (S.clip && nl(t) === nl(S.clipText)) { const ns = S.clip.map(clone); edit(() => { const p = node(id); p.children.push(...ns); p.collapsed = false; }); S.sel = ns.map(n => n.id); return draw(); }
  if (/MINDMAP_UPDATE_V1/.test(t) || t.trim().includes('\n')) return capture(t);
  addChild(id, C.newNode(t.trim()), false);
}

/* ---------- Nhận bài học ---------- */
let cap = null;
function capture(text = '') {
  if (locked()) return;
  cap = { text, policy: 'append', unwrap: true, overrides: {}, decide: {}, target: rec() ? primary() : null, map: S.cur };
  dialog('Nhận bài học từ Claude', `<div class="two"><div style="display:grid;gap:10px;align-content:start"><p class="dim sm">Dán nguyên khối Markdown khi chốt phiên học. Nội dung tự vào đúng nhánh theo dữ liệu định vị.</p>
    <div class="row"><button data-act="cappaste">Dán từ bộ nhớ tạm</button><button data-act="capfile">Mở tệp .md</button></div><textarea id="capt" rows="13" aria-label="Nội dung Markdown" placeholder="- Ý chính&#10;  > Giải thích&#10;  > KID: TSG-A1B2C3D4&#10;  > Nguồn: [Buổi 03 · Đọc chi tiết](https://…)">${esc(text)}</textarea>
    <label>Khi nhánh đã có ghi chú<select id="capp"><option value="append">Bổ sung vào ghi chú cũ</option><option value="replace">Đính chính: thay ghi chú, đáp án, ca cũ</option><option value="keep">Giữ ghi chú cũ, chỉ thêm link và nhánh</option></select></label></div>
    <div style="display:grid;gap:10px;align-content:start"><b>Xem trước</b><div class="pv" id="capv"></div><div class="df"><button data-act="close">Hủy</button><button class="p" id="capok" data-act="capok" disabled>Thêm vào sơ đồ</button></div></div></div>`, true);
  let t; $('#capt').oninput = e => { cap.text = e.target.value; cap.overrides = {}; cap.decide = {}; clearTimeout(t); t = setTimeout(preview, 200); }; $('#capp').onchange = e => { cap.policy = e.target.value; preview(); }; if (!text) $('#capt').focus(); preview();
  const own = cap; $('#dlg').classList.add('cp'); $('#dlg').addEventListener('close', () => { if (!own.done && (own.res?.changes.length || own.res?.open.length)) toast('Bài học CHƯA được thêm vào sơ đồ', 'Mở lại', () => capture(own.text), 15000); }, { once: true });
}
function preview() {
  const v = $('#capv'), ok = $('#capok'); if (!v) return; ok.disabled = true; ok.textContent = 'Thêm vào sơ đồ'; cap.res = null;
  if (!cap.text.trim()) { v.innerHTML = '<p class="dim">Các nhánh mới và nhánh được bổ sung sẽ hiện ở đây trước khi thêm.</p>'; return; }
  const p = C.parseCapture(cap.text), want = p.groups.find(x => x.header?.mapId)?.header.mapId;
  if (!p.groups.length) { v.innerHTML = '<p class="warn">Chưa thấy nhánh nào. Mỗi ý cần bắt đầu bằng "- ".</p>'; return; }
  if (want && S.maps.has(want) && !S.maps.get(want).deleted) cap.map = want;
  const r = S.maps.get(cap.map); let head = p.warnings.map(w => `<p class="warn">${esc(w)}</p>`).join('');
  if (!r || (want && want !== cap.map)) {
    const topic = p.groups[0].header?.topic || (p.groups[0].nodes.length === 1 && !p.groups[0].header ? p.groups[0].nodes[0].title : 'Chuyên đề mới');
    v.innerHTML = head + (want ? `<p class="warn">Bài học này thuộc sơ đồ "${esc(topic)}", chưa có trên máy. Hãy đồng bộ Drive hoặc nhập file sao lưu trước.</p>` : `<p>Sẽ tạo sơ đồ mới <b>${esc(topic)}</b>.</p>`); cap.topic = topic; ok.disabled = !!want; ok.textContent = 'Tạo sơ đồ mới'; return;
  }
  const res = cap.res = C.applyCapture(r.data, p, { others: live().filter(x => x !== r).map(x => x.data), targetId: cap.map === S.cur ? cap.target : r.data.root.id, policy: cap.policy, overrides: cap.overrides, unwrap: cap.unwrap, decide: cap.decide });
  const all = [...C.index(r.data.root).values()], hash = C.hashText(cap.text); cap.hash = hash;
  if (r.data.captureLog.some(c => c.sourceHash === hash)) head += '<p class="warn">Khối này đã được nhập trước đó. Nhập lại sẽ không tạo nhánh trùng.</p>';
  // Chỗ khác bản đang có: hiện cũ và mới, người học chọn từng chỗ. Chưa chọn hết thì chưa thêm được.
  const diff = res.report.flatMap(i => i.clash), keep = cap.policy === 'keep';
  if (diff.length) head += `<div class="cz${res.open.length ? ' on' : ''}" role="status"><b>${keep ? `Đang giữ ${diff.length} chỗ khác bản mới` : res.open.length ? `${diff.length} chỗ khác bản đang có, còn ${res.open.length} chỗ cần chọn` : `Đã chọn xong ${diff.length} chỗ khác bản đang có`}</b>${keep ? '' : '<div class="row"><button data-all="new">Thay hết bằng bản mới</button><button data-all="old">Giữ hết bản cũ</button></div>'}</div>`;
  const askHTML = c => `<div class="fix ask${c.pick ? '' : ' on'}"><b>${c.f}</b>${c.of ? ` <span class="dim">${esc(c.of)}</span>` : ''}<del class="${c.pick === 'old' ? 'keep' : ''}">${esc(c.old)}</del><ins class="${c.pick === 'old' ? 'off' : ''}">${esc(c.now)}</ins>${keep ? '' : `<div class="row">${[['new', 'Dùng bản mới'], ['old', 'Giữ bản cũ'], ...(c.f === 'Ghi chú' ? [['both', 'Giữ cả hai']] : [])].map(([v, t]) => `<button data-dc="${esc(c.id)}" data-v="${v}" aria-pressed="${c.pick === v}">${t}</button>`).join('')}</div>`}</div>`;
  const T = { new: ['Mới', '--ok'], update: ['Bổ sung', '--l3'], same: ['Đã có', '--dim'] };
  v.innerHTML = head + `<p class="sm dim">Sơ đồ: <b>${esc(r.data.root.title)}</b></p>` + (res.shell ? `<label class="ck"><input type="checkbox" id="capu" ${res.shell.on ? 'checked' : ''}><span>Đặt ${res.shell.count} nhánh trong tệp ngay dưới chủ đề gốc, không thêm tầng "${esc(res.shell.title)}"</span></label>` : '') + res.groups.map(x => {
    const e = x.id && all.find(a => a.node.id === x.id), bad = !e || cap.overrides[x.i];
    return `<div class="g">${e ? '→ ' + esc([...e.path].join(' › ') || 'Chủ đề gốc') : `<span class="warn">Không thấy nhánh "${esc((x.header?.targetPath || []).join(' › '))}". Chọn lại đích:</span>`}${x.how === 'moved' ? ' <span class="warn">(nhánh đã đổi tên hoặc chuyển chỗ, vẫn nhận đúng)</span>' : ''}</div>`
      + (bad || !x.header ? `<select data-ov="${x.i}" aria-label="Nhánh đích"><option value="">Chọn nhánh đích…</option>${all.map(a => `<option value="${a.node.id}" ${a.node.id === x.id ? 'selected' : ''}>${'\u2003'.repeat(a.path.length)}${esc(a.node.title)}</option>`).join('')}</select>` : '')
      + res.report.filter(i => i.group === x.i).map(i => `<div class="i" style="padding-left:${i.depth * 16}px"><span class="tag" style="--c:var(${i.fix?.length || (i.clash.length && !keep) ? '--accent' : T[i.kind][1]})">${i.fix?.length ? 'Đính chính' : i.clash.length && !keep ? 'Khác bản cũ' : T[i.kind][0]}</span><span>${esc(i.title)}${i.links ? ' ↗' : ''}${i.clash.map(askHTML).join('')}${(i.fix || []).filter(x => !x.asked).map(x => `<div class="fix"><b>${x.f}</b>${x.of ? ` <span class="dim">${esc(x.of)}</span>` : ''}<del>${esc(x.old || '(trống)')}</del><ins>${esc(x.now)}</ins></div>`).join('')}${i.warn.map(w => `<div class="warn">${esc(w)}</div>`).join('')}</span></div>`).join('');
  }).join('');
  if ($('#capu')) $('#capu').onchange = e => { cap.unwrap = e.target.checked; preview(); };
  v.querySelectorAll('[data-ov]').forEach(s => s.onchange = () => { if (s.value) cap.overrides[s.dataset.ov] = s.value; else delete cap.overrides[s.dataset.ov]; preview(); });
  const again = (sel, f) => v.querySelectorAll(sel).forEach(b => b.onclick = () => { f(b); const y = v.scrollTop; preview(); v.scrollTop = y; [...v.querySelectorAll(sel)].find(x => x.dataset.dc === b.dataset.dc && x.dataset.v === b.dataset.v && x.dataset.all === b.dataset.all)?.focus({ preventScroll: true }); });
  again('[data-dc]', b => { cap.decide[b.dataset.dc] = b.dataset.v; }); again('[data-all]', b => diff.forEach(c => { cap.decide[c.id] = b.dataset.all; }));
  ok.disabled = !!res.missing.length || !!res.open.length || !res.changes.length; ok.textContent = res.open.length ? `Còn ${res.open.length} chỗ cần chọn` : res.changes.length ? `Thêm vào sơ đồ (${res.changes.length} ý)` : 'Không có gì mới';
}
async function capOk() {
  if (cap.res?.open.length) return; cap.done = true;
  if (!cap.res) {
    const p = C.parseCapture(cap.text), d = C.newMap(cap.topic), r = { id: d.id, data: C.applyCapture(d, p, { targetId: d.root.id }).next, folderId: S.newIn || null, dirty: true };
    S.maps.set(r.id, r); touchRec(r); close(); openMap(r.id); drawSide(); return toast('Đã tạo sơ đồ mới');
  }
  const { next, changes, groups } = cap.res, r = S.maps.get(cap.map); await DB.snapshot(r.id, r.data, 'Trước khi nhận bài học'); if (S.cur !== r.id) openMap(r.id); setMode('map');
  next.captureLog.push({ id: C.uid(), at: new Date().toISOString(), label: '', targetId: groups[0].id, targetPath: [next.root.title, ...C.index(next.root).get(groups[0].id).path].join(' › '), checkpointId: groups.find(x => x.header?.checkpoint)?.header.checkpoint, sourceHash: cap.hash, changes });
  close(); S.focus = null; edit(() => { r.data.root = next.root; r.data.captureLog = next.captureLog; changes.forEach(c => { for (let e = at(c.nodeId); e?.parent; e = at(e.parent.id)) e.parent.collapsed = false; }); });
  S.sel = changes.map(c => c.nodeId); draw(false); show(primary(), true); toast(`Đã thêm ${changes.length} ý`, 'Hoàn tác', () => step(S.undo, S.redo)); soon(1500);
}
function copyPos(branch) { if (!rec()) return; flush(); copy(JSON.stringify(C.positions(rec().data, branch && branch !== root().id ? branch : null)), branch && branch !== root().id ? 'Đã chép vị trí nhánh này. Dán cho Claude.' : 'Đã chép vị trí toàn bộ nhánh. Dán cho Claude.'); }

/* ---------- Thư viện ---------- */
function openMap(id) {
  stopEdit(); closeNote(); S.cur = id; S.focus = null; S.undo = []; S.redo = []; S.reveal.clear(); els.forEach(e => e.remove()); els.clear(); sigs.clear(); S.pos = new Map();
  const r = rec(); if (r) { r.opened = Date.now(); touchRec(r, false); S.sel = [r.data.root.id]; } DB.set('cur', id); draw(false); home(); drawSide(); if (innerWidth <= 900) body.classList.add('noside');
}
function drawSide() {
  const f = C.fold(S.filter || ''), day = C.today(), items = live();
  const row = r => { const due = C.cardsOf(r.data).filter(c => S.prog[c.id]?.lv && S.prog[c.id].due <= day).length; return `<div class="mp ${r.id === S.cur ? 'on' : ''}" draggable="true" data-map="${r.id}"><button data-act="open" data-id="${r.id}">${r.fav ? '★ ' : ''}${esc(r.data.root.title)}<small>${C.count(r.data.root)} chủ đề${due ? ` · ${due} đến hạn` : ''}${r.dirty && S.prefs.root ? ' · chờ đồng bộ' : ''}${r.cayBad && S.prefs.root ? ' · tệp cho Claude chưa cập nhật' : ''}${clashList(r).length ? ' · cần chọn bản đúng' : ''}</small></button><button class="more" data-act="mapmenu" data-id="${r.id}" aria-label="Tùy chọn sơ đồ">⋯</button></div>`; };
  const by = (a, b) => a.data.root.title.localeCompare(b.data.root.title, 'vi'), ids = new Set(S.folders.filter(x => !x.deleted).map(x => x.id));
  const tree = (p, d) => S.folders.filter(x => !x.deleted && (ids.has(x.parentId) ? x.parentId : null) === p).sort((a, b) => a.name.localeCompare(b.name, 'vi')).map(x => { const c = S.prefs.closed[x.id], n = items.filter(r => r.folderId === x.id).length; return `<div style="padding-left:${d ? 14 : 0}px"><div class="fo" data-folder="${x.id}"><button data-act="folder" data-id="${x.id}" aria-expanded="${!c}">${c ? '▸' : '▾'} ${esc(x.name)}${n ? ` <span class="sm">${n}</span>` : ''}</button><button class="more" data-act="foldermenu" data-id="${x.id}" aria-label="Tùy chọn thư mục">⋯</button></div>${c ? '' : `<div style="padding-left:10px">${items.filter(r => r.folderId === x.id).sort(by).map(row).join('')}${tree(x.id, d + 1)}</div>`}</div>`; }).join('');
  if (!$('#tree')) { $('#side').innerHTML = `<div class="shead"><div class="row"><button class="p grow" data-act="newmap">+ Sơ đồ mới</button><button data-act="newfolder" title="Thư mục mới">+ Thư mục</button></div><input id="flt" type="search" placeholder="Lọc theo tên sơ đồ" aria-label="Lọc theo tên sơ đồ"></div><div id="tree"></div>`; $('#flt').oninput = e => { S.filter = e.target.value; drawSide(); }; }
  $('#tree').innerHTML = f ? items.filter(r => C.fold(r.data.root.title).includes(f)).sort(by).map(row).join('') || '<p class="empty">Không có sơ đồ nào khớp</p>'
    : (items.length || S.folders.length ? items.filter(r => r.fav).sort(by).map(row).join('') + tree(null, 0) + `<div data-folder="" style="min-height:60px">${items.filter(r => !ids.has(r.folderId)).sort(by).map(row).join('')}</div>` : '<div class="empty">Chưa có sơ đồ nào.<br>Kết nối Drive hoặc nhập file sao lưu để bắt đầu.</div>');
  dueBadge();
}
const cardsAll = () => live().flatMap(r => C.cardsOf(r.data));
function dueBadge() { const n = C.queue(cardsAll(), S.prog, { fresh: S.prefs.fresh }).list.length; $('#dueN').textContent = n || ''; }
$('#side').addEventListener('dragstart', e => { const m = e.target.closest?.('[data-map]'); if (m) e.dataTransfer.setData('text/mm', m.dataset.map); });
$('#side').addEventListener('dragover', e => { const f = e.target.closest('[data-folder]'); document.querySelector('.over')?.classList.remove('over'); if (f) { e.preventDefault(); f.classList.add('over'); } });
$('#side').addEventListener('drop', e => { const f = e.target.closest('[data-folder]'), id = e.dataTransfer.getData('text/mm'); document.querySelector('.over')?.classList.remove('over'); if (f && id) { e.preventDefault(); moveMap(id, f.dataset.folder || null); } });
function moveMap(id, folder) { const r = S.maps.get(id); r.folderId = folder; if (r.driveId) r.moved = true; touchRec(r, false); drawSide(); soon(2000); }
const saveFolders = () => DB.set('folders', S.folders);
async function newMap(folderId = null) { const t = await ask('Tên chuyên đề', '', 'Tạo sơ đồ'); if (!t) return; const d = C.newMap(t), r = { id: d.id, data: d, folderId, dirty: true }; S.maps.set(d.id, r); touchRec(r); openMap(d.id); setMode('map'); }
async function newFolder(parentId = null) { const t = await ask('Tên thư mục', '', 'Tạo'); if (!t) return; S.folders.push({ id: 'f-' + C.uid(), name: t, parentId }); await saveFolders(); drawSide(); soon(2000); }
function mapMenu(id, x, y) {
  const r = S.maps.get(id); menu(x, y, [['Đổi tên', async () => { const t = await ask('Đổi tên sơ đồ', r.data.root.title); if (t) { if (id === S.cur) edit(() => { root().title = t; }); else { r.data.root.title = t; touchRec(r); } drawSide(); } }], [r.fav ? 'Bỏ yêu thích' : 'Yêu thích', () => { r.fav = !r.fav; touchRec(r, false); drawSide(); }],
    ['Chuyển thư mục…', () => { dialog('Chuyển vào thư mục', `<select id="mv" size="10"><option value="">Thư mục gốc</option>${S.folders.filter(f => !f.deleted).map(f => `<option value="${f.id}" ${f.id === r.folderId ? 'selected' : ''}>${esc(fpath(f))}</option>`).join('')}</select><div class="df"><button class="p" id="mvok">Chuyển</button></div>`); $('#mvok').onclick = () => { moveMap(id, $('#mv').value || null); close(); }; }],
    ['Ôn sơ đồ này', () => study({ map: id })], ['Xuất file…', () => exportBox(id)], ['Lịch sử phiên bản', () => history(id)], r.driveId && ['Mở trên Drive', () => open(`https://drive.google.com/file/d/${encodeURIComponent(r.driveId)}/view`, '_blank', 'noopener')], null,
    ['Xóa sơ đồ', async () => { if (!await confirmBox('Xóa sơ đồ này?', `"${r.data.root.title}" sẽ bị gỡ khỏi máy.${r.driveId ? ' Tệp trên Drive được chuyển vào thùng rác, có thể khôi phục trong 30 ngày.' : ' Sơ đồ này chưa có trên Drive, hãy xuất file sao lưu nếu còn cần.'}`, 'Xóa sơ đồ')) return; if (r.driveId) { r.deleted = true; touchRec(r, false); } else await dropMap(r); if (S.cur === id) openMap(live()[0]?.id || null); drawSide(); soon(1000); }, '', 'bad']].filter(i => i !== undefined));
}
const fpath = f => { const p = S.folders.find(x => x.id === f.parentId); return (p ? fpath(p) + ' › ' : '') + f.name; };
function folderMenu(id, x, y) {
  const f = S.folders.find(a => a.id === id); menu(x, y, [['Sơ đồ mới ở đây', () => newMap(id)], ['Thư mục con mới', () => newFolder(id)], ['Đổi tên', async () => { const t = await ask('Đổi tên thư mục', f.name); if (t) { f.name = t; f.dirty = true; await saveFolders(); drawSide(); soon(2000); } }], null,
    ['Xóa thư mục', async () => { if (live().some(r => r.folderId === id) || S.folders.some(a => a.parentId === id && !a.deleted)) return toast('Thư mục còn nội dung. Hãy chuyển sơ đồ ra trước.'); if (f.driveId) f.deleted = true; else S.folders = S.folders.filter(a => a !== f); await saveFolders(); drawSide(); soon(2000); }, '', 'bad']]);
}
async function dropMap(r) { S.maps.delete(r.id); pending.delete(r); await DB.delMap(r.id); if (S.cur === r.id) openMap(live()[0]?.id || null); }

/* ---------- Thanh công cụ và bảng chi tiết ---------- */
const I = { child: '<path d="M4 5h7v5H4zM13 15h7v5h-7zM7 10v7h6"/>', sib: '<path d="M8 4h9v6H8zM8 14h9v6H8zM4 7v10"/>', undo: '<path d="M9 7 4 12l5 5M4 12h10a5 5 0 0 1 5 5"/>', redo: '<path d="m15 7 5 5-5 5M20 12H10a5 5 0 0 0-5 5"/>', note: '<path d="M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 9h7M8.5 13h4"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', focus: '<circle cx="12" cy="12" r="3"/><path d="M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.500q3.500 3.500 7 0M9 9.5v.5M15 9.5v.5"/>', plus: '<path d="M12 5v14M5 12h14"/>', vid: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', img: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="m4 16 5-5 5 5 2-2 4 4"/>', cap: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>', pos: '<circle cx="12" cy="10" r="3"/><path d="M12 21c5-5 7-8 7-11a7 7 0 0 0-14 0c0 3 2 6 7 11z"/>', eye: '<path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6zM4 20 20 4"/>', view: '<path d="M4 7h16M7 12h10M10 17h4"/>', info: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M14 5v14"/>' };
const svg = k => `<svg viewBox="0 0 24 24">${I[k]}</svg>`;
function drawBar() {
  const n = !!rec(), off = n ? '' : 'disabled', b = (k, a, t, o = '') => `<button data-act="${a}" title="${t[1] || t[0]}" aria-label="${t[1] || t[0]}" ${o}>${svg(k)}${t[0] ? `<span class="lb0">${t[0]}</span>` : ''}</button>`, sep = '<span class="sep"></span>';
  const lock = b('lock', 'lock', S.prefs.lock ? ['Mở khóa', 'Đang khóa chỉnh sửa. Bấm để mở khóa'] : ['', 'Khóa chỉnh sửa: chỉ xem, không sợ chạm nhầm'], S.prefs.lock ? 'class="on"' : ''), foc = S.focus ? b('focus', 'unfocus', ['Thoát tập trung', 'Xem lại cả sơ đồ'], 'class="on"') : b('focus', 'focus', ['Tập trung', 'Đưa nhánh đang chọn thành trung tâm'], off);
  const h = (S.prefs.lock ? lock + sep : b('cap', 'capture', ['Nhận bài học', 'Nhận bài học: dán nội dung khi chốt phiên học'], 'class="p"') + sep + b('note', 'note', ['Ghi chú', 'Viết ghi chú cho nhánh đang chọn (F4)'], off) + b('plus', 'insert', ['Chèn', 'Chèn ảnh, video, liên kết, ghi âm'], off) + b('smile', 'sticker', ['', 'Sticker và ô việc'], off) + b('child', 'child', ['', 'Thêm nhánh con (Tab)'], off) + b('sib', 'sib', ['', 'Thêm nhánh cùng cấp (Enter)'], off)
    + sep + b('undo', 'undo', ['', 'Hoàn tác ⌘Z'], S.undo.length ? '' : 'disabled') + b('redo', 'redo', ['', 'Làm lại ⌘⇧Z'], S.redo.length ? '' : 'disabled') + sep + lock)
    + foc + (S.prefs.hide ? b('eye', 'hide', ['Bỏ che', 'Bỏ che các ý trên sơ đồ'], 'class="on"') : b('eye', 'cover', ['Che', 'Che để tự kiểm tra: các ý, hoặc nhãn trên ảnh'], off)) + b('view', 'viewmenu', ['', 'Tùy chọn hiển thị']) + b('info', 'info', ['', 'Bảng chi tiết'], body.classList.contains('noinfo') ? '' : 'class="on"');
  if ($('#bar').dataset.h !== h) { const x = $('#bar').scrollLeft; $('#bar').innerHTML = h; $('#bar').dataset.h = h; $('#bar').scrollLeft = x; }
  const from = S.back && S.maps.get(S.back.map); $('#crumb').innerHTML = S.join ? `<span class="jn">Chạm nhánh muốn nối với <b>${esc(S.join.title)}</b></span><button data-act="joinstop">Hủy</button>` : (from && !from.deleted ? `<button data-act="goback">← Về ${esc(S.back.title.slice(0, 40))}</button>` : '') + (S.focus && rec() ? `<button data-act="unfocus">← Xem cả sơ đồ</button><button data-act="studyfocus">Ôn nhánh này</button>` : '');
}
/** Ô ghi chú tự lưu khi ngừng gõ; mã kiến thức và nguồn được giữ nguyên. */
function bindNote(t, id) {
  let w, was = t.value.trim(); const map = S.cur;
  const save = () => {
    clearTimeout(w); if (S.prefs.lock || S.cur !== map) return; const x = rec() && node(id); if (!x) return; const s = C.splitNotes(x.notes), typed = t.value.trim();
    if (s.body === typed) { was = typed; return; }
    if (typed === was) { t.value = was = s.body; return; }                       // chưa gõ gì: ghi chú đã đổi ở nơi khác hoặc vừa hoàn tác, không ghi đè
    const m = s.body === was ? { body: typed, clash: [] } : C.mergeBody(typed, s.body, was);
    edit(() => { const n = node(id); n.notes = C.joinNotes(m.body, s.meta); if (m.clash.length) n.clash = [...(n.clash || []), ...m.clash]; }); was = m.body.trim(); if (was !== typed) t.value = was;
    if (m.clash.length) toast('Ghi chú này vừa được sửa ở máy khác, cần chọn bản đúng', 'Chọn', () => clashBox(id), 15000);
  };
  t.onchange = save; t.oninput = () => { clearTimeout(w); w = setTimeout(save, 900); }; return save;
}
let noteSave = null;
function closeNote() { if (!noteSave) return; const f = noteSave; noteSave = null; f(); $('#note').hidden = true; $('#note').innerHTML = ''; }
function openNote(id = primary(), write = true) {
  closeNote(); closeSticker(); const n = node(id), e = els.get(id); if (!n || !e) return; if (primary() !== id || S.sel.length > 1) pick(id); show(id);
  const box = $('#note'); box.innerHTML = `<div class="row" style="flex-wrap:nowrap"><b class="grow">${esc(n.title)}</b><button class="ic" data-act="noteclose" aria-label="Đóng ghi chú">✕</button></div><textarea id="nq" aria-label="Ghi chú" ${S.prefs.lock ? 'readonly' : ''} placeholder="Giải thích, cơ chế, ngưỡng, điểm dễ nhầm…">${esc(C.splitNotes(n.notes).body)}</textarea>${S.prefs.lock ? '<p class="sm dim">Đang khóa chỉnh sửa</p>' : `<div class="row nf"><span class="sm dim grow">Tự lưu khi ngừng gõ</span>${C.splitNotes(n.notes).body ? `<button class="g bad" data-act="noteclear" title="Xóa ghi chú">${svg('trash')} Xóa</button>` : ''}</div>`}`;
  box.hidden = false; noteSave = bindNote($('#nq'), id);
  const a = els.get(id).getBoundingClientRect(), w = box.offsetWidth, vh = window.visualViewport?.height || innerHeight, x = a.right + 14 + w < innerWidth ? a.right + 14 : a.left - 14 - w > 0 ? a.left - 14 - w : (innerWidth - w) / 2;
  box.style.left = Math.max(8, x) + 'px'; box.style.top = Math.max(60, Math.min(a.top, vh * .38, vh - box.offsetHeight - 10)) + 'px';   // chừa chỗ cho bàn phím ảo
  if (!S.prefs.lock && (write || !$('#nq').value)) { const t = $('#nq'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
}
let infoFor = '';
function drawInfo() {
  const box = $('#info'), n = rec() && node(primary()); if (!n) { box.innerHTML = ''; infoFor = ''; return; }
  if (box.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA' && infoFor === n.id) return; infoFor = n.id;
  const s = C.splitNotes(n.notes), e = at(n.id), r = S.prog[n.id], A = n.attachments || [], day = C.today();
  if (S.sel.length > 1) { box.innerHTML = `<h2>Đang chọn ${S.sel.length} nhánh</h2><h3>Màu</h3>${sw(n)}<div class="row" style="margin-top:16px"><button class="bad" data-act="del">Xóa các nhánh</button></div>`; return; }
  box.innerHTML = `<div class="row" style="flex-wrap:nowrap;align-items:flex-start"><div class="grow"><p class="sm dim" style="margin:0 0 4px">${esc(e.path.slice(0, -1).join(' › ') || (e.parent ? root().title : 'Chủ đề gốc'))}</p><h2>${esc(n.title)}</h2></div><button class="ic" data-act="info" aria-label="Đóng chi tiết">✕</button></div>
   <h3 class="${s.body ? '' : 'nob'}"><label for="nt">Ghi chú</label></h3><textarea id="nt" class="${s.body ? '' : 'nob'}" ${S.prefs.lock ? 'readonly' : ''} rows="6" placeholder="Giải thích, cơ chế, ngưỡng, điểm dễ nhầm…">${esc(s.body)}</textarea>
   ${n.children.length || e.parent ? `<div class="kids">${n.children.length ? '<h3>Các ý con</h3>' : ''}${n.children.map(k => { const b = C.splitNotes(k.notes).body; return `<button data-act="kid" data-id="${esc(k.id)}"><b>${esc(k.title)}</b>${b ? `<span>${esc(b)}</span>` : ''}</button>`; }).join('')}${e.parent ? `<button class="g" data-act="kid" data-id="${esc(e.parent.id)}">↑ ${esc(e.parent.title)}</button>` : ''}</div>` : ''}
   ${C.clashesOf(n).length ? `<div class="cz on"><b>Nhánh này có hai bản khác nhau</b><div class="row"><button data-act="clash" data-id="${esc(n.id)}">Chọn bản đúng</button></div></div>` : ''}
   ${s.qa.map(q => `<h3>Câu hỏi tự kiểm tra</h3><details><summary>${esc(q.q)}</summary><p style="white-space:pre-wrap">${esc(q.a)}</p></details>`).join('')}
   ${s.cases.length ? `<p class="sm dim">${s.cases.length} tình huống lâm sàng</p>` : ''}<div class="row ed" style="margin-top:9px"><button data-act="editquiz">+ Câu hỏi</button><button data-act="reladd">⇄ Nối nhánh</button></div>
   <h3>Tài liệu và ảnh</h3>${A.map(a => { const d = S.blobs.get(a.id), u = C.safeUrl(a.url || a.webViewLink); return `<div class="att">${a.kind === 'image' && d ? `<img src="${esc(d)}" alt="" data-act="zoomimg" data-id="${a.id}">` : ''}${C.videoOf(a) ? `<button class="lk" data-act="playvideo" data-id="${esc(a.id)}">▶ ${esc(a.name)}</button>` : u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(a.name)}</a>` : `<span class="nm" title="${esc(a.name)}">${esc(a.name)}</span>`}<button class="more" data-act="attmenu" data-id="${a.id}" aria-label="Tùy chọn tệp">⋯</button></div>${a.kind === 'audio' ? audioRow(a) : ''}${a.kind === 'image' && d ? `<div class="aud${hasMask(a) ? '' : ' ed'}"><button data-act="${hasMask(a) ? 'zoomimg' : 'maskedit'}" data-id="${esc(a.id)}">▧ ${hasMask(a) ? `Tự gọi tên ${C.masksOf(a).length} nhãn` : 'Che nhãn để ôn'}</button></div>` : ''}`; }).join('')}
   <div class="row ed" style="margin-top:9px"><button data-act="rec">● Ghi âm</button><button data-act="audio">+ Tệp audio</button><button data-act="img">+ Ảnh</button><button data-act="video">+ Video</button><button data-act="link">+ Liên kết</button></div>
   <h3>Mức nhớ</h3><p class="row" style="margin:0">${lvb(r?.lv)} <span>${LV[r?.lv || 0]}${r?.due ? ` · ôn ${r.due <= day ? 'hôm nay' : r.due.split('-').reverse().slice(0, 2).join('/')}` : ''}</span></p>${r?.miss ? `<p class="sm dim" style="margin:4px 0">Đã quên ${r.miss} lần</p>` : ''}
   <div class="row" style="margin-top:9px"><button data-act="studybranch">Ôn nhánh này</button><button data-act="posbranch">Sao chép vị trí</button></div><div class="ed"><h3>Màu nhánh</h3>${sw(n)}</div>${s.kid ? `<p class="sm dim" style="margin-top:18px">Mã kiến thức ${esc(s.kid)}</p>` : ''}`;
  const t = $('#nt'); bindNote(t, n.id);
}
const sw = n => `<div class="sw"><button data-act="color" data-v="" class="${n.color ? '' : 'on'}" style="--c:var(--raise)" title="Theo nhánh cha" aria-label="Theo nhánh cha"></button>${Object.entries(PAL).map(([k, v]) => `<button data-act="color" data-v="${v}" class="${n.color === v ? 'on' : ''}" style="--c:${v}" title="${k}" aria-label="${k}"></button>`).join('')}</div>`;
const findAtt = id => { for (const r of S.maps.values()) { let a; C.walk(r.data.root, n => { a ||= (n.attachments || []).find(x => x.id === id); }); if (a) return a; } };
function playVideo(id) {
  const a = findAtt(id), v = C.videoOf(a); if (!v) return; if (v.type === 'open') return open(a.url, '_blank', 'noopener');
  dialog(a.name, `<div class="vid${v.tall ? ' tall' : ''}">${v.type === 'file' ? `<video src="${esc(v.src)}" controls autoplay playsinline></video>` : `<iframe src="${esc(v.src)}" title="${esc(a.name)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`}</div>
    <div class="row"><a class="btn" href="${esc(a.url)}" target="_blank" rel="noopener">↗ Mở trên ${esc(v.site)}</a><span class="sm dim grow">${v.site === 'Google Drive' ? 'Không hiện video thì bấm nút này. Video riêng tư cần đăng nhập đúng tài khoản Google.' : 'Video không cho phát ở đây thì bấm nút này.'}</span></div>`, true).classList.add('vd');
}
/* ---------- Sticker và việc cần làm ---------- */
const picked = () => S.sel.map(node).filter(Boolean);
function openSticker() {
  if (locked() || !rec()) return; closeNote(); const box = $('#stk'), rc = (S.prefs.stk || []).map(id => [id, ST.nameOf(id)]);
  const sec = g => `<section><h3>${g.name}</h3><div class="sg">${g.items.map(([id, n]) => `<button data-act="stick" data-v="${esc(id)}" data-q="${esc(C.fold(n.replace('|', ' ') + ' ' + g.name))}" title="${esc(n.split('|')[0])}" aria-label="${esc(n.split('|')[0])}">${stk(id)}</button>`).join('')}</div></section>`;
  box.innerHTML = `<div class="row" style="flex-wrap:nowrap"><input type="search" id="skq" placeholder="Tìm sticker: tử cung, thuốc…" aria-label="Tìm sticker" autocomplete="off"><button class="ic" data-act="stkclose" aria-label="Đóng sticker">✕</button></div>
   <div class="row sa"><button data-act="task" id="skt"></button><button data-act="unstick">Bỏ hết sticker</button></div>
   <select id="skg" aria-label="Nhóm sticker">${ST.GROUPS.map((g, i) => `<option value="${i}">${g.name}</option>`).join('')}</select>
   <div class="sl">${rc.length ? sec({ name: 'Vừa dùng', items: rc }) : ''}${ST.GROUPS.map(sec).join('')}<p class="dim" id="sk0" hidden>Không có sticker này. Thử từ khác.</p></div>`;
  box.hidden = false; body.classList.add('stk'); const l = box.querySelector('.sl'), all = [...l.querySelectorAll('section')], gs = all.slice(-ST.GROUPS.length);
  $('#skq').oninput = e => { const w = C.fold(e.target.value).split(' ').filter(Boolean); let any = false; all.forEach((s, i) => { let n = 0; s.querySelectorAll('button').forEach(b => { b.hidden = !w.every(x => b.dataset.q.includes(x)); if (!b.hidden) n++; }); s.hidden = !n || (w.length > 0 && !gs.includes(s)); if (!s.hidden) any = true; }); $('#sk0').hidden = any; l.scrollTop = 0; };
  $('#skg').onchange = e => { $('#skq').value = ''; $('#skq').oninput({ target: $('#skq') }); l.scrollTop = gs[e.target.value].offsetTop; };
  l.onscroll = () => { const i = gs.findLastIndex(s => !s.hidden && s.offsetTop <= l.scrollTop + 8); $('#skg').value = Math.max(0, i); }; markSticker();
}
function closeSticker() { $('#stk').hidden = true; $('#stk').innerHTML = ''; body.classList.remove('stk'); }
function markSticker() {
  if ($('#stk').hidden) return; if (S.prefs.lock || S.mode !== 'map' || !rec()) return closeSticker(); const ns = picked();
  $('#stk').querySelectorAll('[data-v]').forEach(b => { const on = ns.length > 0 && ns.every(n => n.icons?.includes(b.dataset.v)); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#skt').textContent = ns.length && ns.every(n => n.task) ? '☑ Bỏ ô việc' : '☑ Thêm ô việc'; 
}
const setIcons = (n, l) => { if (l.length) n.icons = l; else delete n.icons; };
function stick(id) {
  const on = !picked().every(n => n.icons?.includes(id)); edit(() => picked().forEach(n => setIcons(n, ST.toggle(n.icons, id, on))));
  if (on) { S.prefs.stk = [id, ...(S.prefs.stk || []).filter(x => x !== id)].slice(0, 14); savePrefs(); }
}
function setTask() { const on = !picked().every(n => n.task); edit(() => picked().forEach(n => { if (on) n.task ||= 'todo'; else delete n.task; })); }
function askQ(id) {
  const n = node(id), s = C.splitNotes(n.notes), qa = (q, a) => `<p class="q">${esc(q)}</p><details><summary>Mở đáp án</summary><p>${esc(a || 'Chưa có đáp án ghi sẵn.')}</p></details>`;
  dialog(n.title, s.qa.map(q => `<div class="qx">${qa(q.q, q.a)}</div>`).join('') + s.cases.map(c => `<div class="qx"><p><b>Tình huống ${c.steps.length} bước</b><br>${esc(c.steps[0].fact)}</p></div>`).join('') + `<div class="df"><button data-act="editquiz" data-id="${esc(id)}">Sửa</button><button class="p" data-act="studyone" data-id="${esc(id)}">${s.cases.length ? 'Làm tình huống' : 'Ôn và chấm mức nhớ'}</button></div>`);
}
function editQuiz(id) {
  if (locked()) return; const n = node(id);
  dialog('Câu hỏi của: ' + n.title, `<p class="sm dim" style="margin-top:0">Mỗi câu cách nhau một dòng trống. Tình huống bắt đầu bằng <b>Ca:</b>, thêm dữ kiện bằng <b>Thêm:</b></p><textarea id="qe" rows="13" aria-label="Câu hỏi và tình huống">${esc(C.quizText(n.notes))}</textarea><p id="qw" class="bad sm" role="alert"></p><div class="df" style="flex-wrap:wrap"><button id="qa1">+ Câu hỏi</button><button id="qa2">+ Tình huống</button><span class="grow"></span><button data-act="close">Hủy</button><button class="p" id="qs">Lưu</button></div>`, true);
  const t = $('#qe'), put = x => { t.value = (t.value.trim() ? t.value.trim() + '\n\n' : '') + x; t.focus(); t.scrollTop = t.scrollHeight; };
  $('#qa1').onclick = () => put('Hỏi: \nĐáp: '); $('#qa2').onclick = () => put('Ca: \nHỏi: \nĐáp: \nThêm: \nHỏi: \nĐáp: ');
  $('#qs').onclick = () => { const o = C.setQuiz(n.notes, t.value); if (o.bad.length) { $('#qw').textContent = `Chưa đúng mẫu ở: "${o.bad[0].slice(0, 60)}". Cần có đủ Hỏi, và tình huống phải có dữ kiện sau chữ Ca.`; return; } close(); edit(() => { node(id).notes = o.notes; }); toast('Đã lưu câu hỏi'); };
}

/* ---------- Hai bản khác nhau, chờ người học chọn ---------- */
const clashList = r => (r ? [r] : live()).flatMap(r => { const l = []; C.walk(r.data.root, n => C.clashesOf(n).forEach(c => l.push({ r, n, c }))); return l; });
let cz = null;
/** id: chỉ một nhánh; bỏ trống: mọi sơ đồ. */
function clashBox(id, mapId) {
  const r = mapId && S.maps.get(mapId); cz = { id, r: id ? r || rec() : null }; cz.list = clashList(cz.r).filter(x => !id || x.n.id === id); if (!cz.list.length) return close();
  const one = (i, v, t, both) => `<div class="opt"><p>${esc(t || (both ? '(bỏ phần này)' : '(trống)'))}</p><button data-act="clashpick" data-i="${i}" data-v="${v}">Dùng bản này</button></div>`;
  dialog('Chọn bản đúng', `<p class="sm dim" style="margin:0">Hai nơi đã ghi khác nhau. Chọn bản đúng, bản kia sẽ được bỏ. Hai bản trước khi gộp vẫn nằm trong Lịch sử phiên bản.</p>${cz.list.slice(0, 60).map(({ r, n, c }, i) => `<div class="cz on"><p class="sm dim">${esc([r.data.root.title, ...(C.index(r.data.root).get(n.id)?.path || [])].join(' › '))}</p><b>${c.f === 'Đáp' ? 'Đáp án: ' + esc(c.of) : c.f === 'Ca' ? 'Tình huống' : 'Ghi chú'}</b><div class="two">${one(i, 'a', c.a, 1)}${one(i, 'b', c.b, 1)}</div>${c.f === 'Ghi chú' ? `<div class="row"><button data-act="clashpick" data-i="${i}" data-v="both">Giữ cả hai</button></div>` : ''}</div>`).join('')}`, true);
}
function clashPick(i, v) {
  const x = cz?.list[i]; if (!x) return; const n = nodeIn(x.r.id, x.n.id); if (!n) return clashBox(cz.id, cz.r?.id);
  if (x.r.id === S.cur && S.mode === 'map') edit(() => C.settle(n, x.c, v), true);
  else { if (x.r.id === S.cur) { S.undo.push([JSON.stringify(x.r.data.root), [...S.sel]]); S.redo = []; } C.settle(n, x.c, v); touchRec(x.r); }
  drawSide(); if (st) { st.sig = ''; freshCards(); } const y = $('#dlg .db')?.scrollTop; clashBox(cz.id, cz.r?.id); if ($('#dlg').open) $('#dlg .db').scrollTop = y; else toast('Đã chọn xong');
}

/* ---------- Nối các nhánh, trong một sơ đồ hoặc giữa hai sơ đồ ---------- */
const REL = ['gây ra', 'dẫn đến', 'làm nặng thêm', 'phân biệt với', 'điều trị bằng', 'theo dõi bằng', 'giải thích cho', 'cùng cơ chế với', 'so sánh với'];
const relTo = l => { const r = S.maps.get(l.map || S.cur), n = r && !r.deleted && nodeIn(r.id, l.to); return { map: l.map || S.cur, id: l.to, n, topic: r?.data.root.title }; };
function addRel(from, mapId, to) {
  if (locked()) return; const m = mapId === from.map ? undefined : mapId, r = S.maps.get(from.map);
  const put = () => { const n = nodeIn(from.map, from.id); if (!n || (n.links || []).some(l => l.to === to && l.map === m)) return; (n.links ||= []).push({ id: C.uid(), to, ...(m && { map: m }), text: (from.text || '').trim().slice(0, 80) }); };
  if (from.map === S.cur) edit(put); else { put(); touchRec(r); }
}
function relMenu(id, x, y) {
  const n = node(id), here = { map: S.cur, id, title: n.title }, cut = t => t.length > 46 ? t.slice(0, 45) + '…' : t, other = m => m.map !== S.cur ? `  [${m.topic}]` : '';
  menu(x, y, [...(n.links || []).map(l => { const t = relTo(l); return t.n ? [`→ ${l.text ? l.text + ': ' : ''}${cut(t.n.title)}${other(t)}`, () => goTo(t.map, t.id, here)] : ['→ (nhánh đã bị xóa)', () => relDlg(id)]; }), ...(S.inc.get(`${S.cur}/${id}`) || []).map(i => [`← ${cut(i.title)}${i.text ? ` (${i.text})` : ''}${other(i)}`, () => goTo(i.map, i.id, here)]), ...(S.prefs.lock ? [] : [null, ['Thêm hoặc sửa liên kết', () => relDlg(id)]])]);
}
function relDlg(id) {
  if (locked() || !node(id)) return; const me = node(id), mine = S.cur, others = live().filter(r => r.id !== mine).length;
  const line = (o, extra = '') => `<span class="grow"><b>${esc(o.title)}</b><br><span class="sm dim">${esc([o.topic, ...(o.path || [])].join(' › '))}${extra}</span></span>`;
  const outs = (me.links || []).map(l => { const t = relTo(l); return `<div class="rl"><input data-l="${esc(l.id)}" value="${esc(l.text)}" list="rlx" placeholder="quan hệ" aria-label="Quan hệ"><span>→</span>${t.n ? line({ title: t.n.title, topic: t.map === mine ? 'Sơ đồ này' : t.topic }) : '<span class="grow dim">Nhánh đã bị xóa</span>'}<button class="ic" data-x="${esc(l.id)}" aria-label="Xóa liên kết">✕</button></div>`; }).join('');
  const ins = (S.inc.get(`${mine}/${id}`) || []).map(i => `<p class="sm" style="margin:4px 0">← ${esc(i.title)}${i.text ? ` <i>${esc(i.text)}</i>` : ''} <span class="dim">[${esc(i.topic)}]</span></p>`).join('');
  dialog('Nối nhánh: ' + me.title, `<datalist id="rlx">${REL.map(x => `<option value="${x}">`).join('')}</datalist>${outs ? `<h3>Đã nối tới</h3>${outs}` : ''}${ins ? `<h3>Nhánh khác trỏ tới đây</h3>${ins}` : ''}<h3>Thêm liên kết</h3>
    <div class="chips" id="rc">${REL.map(x => `<button data-r="${x}" aria-pressed="false">${x}</button>`).join('')}</div><input id="rt" aria-label="Quan hệ" placeholder="Hoặc tự gõ quan hệ (có thể bỏ trống)" maxlength="80" autocomplete="off">
    <div class="row" style="margin:10px 0;flex-wrap:nowrap"><input id="rq" type="search" aria-label="Tìm nhánh để nối" placeholder="Tìm nhánh ${others ? 'trong mọi sơ đồ' : 'trong sơ đồ'}" autocomplete="off"><button id="rp" style="flex:none">Chạm trên sơ đồ</button></div><div id="rr"></div>`, true);
  const D = $('#dlg'), from = () => ({ map: mine, id, title: me.title, text: $('#rt').value });
  const items = []; live().forEach(r => C.walk(r.data.root, (n, p, path) => { if (n.id !== id) items.push({ map: r.id, id: n.id, title: n.title, topic: r.data.root.title, path: path.slice(0, -1), f: C.fold(n.title), all: C.fold([r.data.root.title, ...path, C.splitNotes(n.notes).body].join(' ')) }); }));
  const run = () => { const w = C.fold($('#rq').value).split(' ').filter(Boolean), sg = !w.length; const l = sg ? C.related(live().map(r => r.data), mine, id) : items.map(x => ({ ...x, s: w.every(k => x.f.includes(k)) ? 2 : w.every(k => x.all.includes(k)) ? 1 : 0 })).filter(x => x.s).sort((a, b) => b.s - a.s || (b.map === mine) - (a.map === mine)).slice(0, 25);
    $('#rr').innerHTML = (sg && l.length ? '<p class="sm dim" style="margin:0 0 4px">Gợi ý vì có từ giống nhau. Bác sĩ xem có liên quan thật không rồi hãy nối.</p>' : '') + (l.map(o => `<button class="res" data-m="${esc(o.map)}" data-n="${esc(o.id)}">${line(o, sg ? `<br>Cùng nhắc: ${esc(o.hit.slice(0, 3).join(', '))}` : '')}</button>`).join('') || (sg ? '' : '<p class="dim">Không tìm thấy</p>')); };
  $('#rq').oninput = run; run();
  $('#rc').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; $('#rt').value = b.dataset.r; $('#rt').oninput(); }; $('#rt').oninput = () => $('#rc').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === $('#rt').value));
  $('#rr').onclick = e => { const b = e.target.closest('[data-n]'); if (b) { addRel(from(), b.dataset.m, b.dataset.n); relDlg(id); toast('Đã nối'); } };
  $('#rp').onclick = () => { S.join = from(); close(); drawBar(); };
  D.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { edit(() => { const n = node(id); n.links = n.links.filter(l => l.id !== b.dataset.x); if (!n.links.length) delete n.links; }); relDlg(id); });
  D.querySelectorAll('[data-l]').forEach(i => i.onchange = () => edit(() => { const l = node(id)?.links?.find(l => l.id === i.dataset.l); if (l) l.text = i.value.trim().slice(0, 80); }));
}

function addLink(video) {
  if (locked()) return;
  const id = primary(); if (!node(id)) return;
  dialog(video ? 'Chèn video' : 'Thêm liên kết', `<label>${video ? 'Link YouTube, Google Drive hoặc trang khác' : 'Địa chỉ'}<input id="lu" type="url" inputmode="url" autocomplete="off" placeholder="${video ? 'Dán link vào đây' : 'https://…'}"></label><label>Tên hiển thị<input id="ln" autocomplete="off" placeholder="${video ? 'Ví dụ: Cách lấy mặt cắt qua tiểu não' : 'Guideline, bài báo, tài liệu Drive…'}"></label>${video ? '<p class="sm dim">Drive: mở video, bấm Chia sẻ → Sao chép đường liên kết. Video vẫn nằm ở chỗ cũ, sơ đồ chỉ giữ link.</p>' : ''}<div class="df"><button class="p" id="lo">Thêm</button></div>`);
  $('#lu').focus(); const go = () => {
    const url = C.safeUrl(C.findUrl($('#lu').value)); if (!url) return toast('Chưa thấy đường link hợp lệ');
    const a = { id: C.uid(), kind: 'link', url, ...(video && { video: true }) }, v = C.videoOf(a); if (video && /^https:\/\/drive\.google\.com\/drive\//.test(url)) return toast('Đây là link thư mục. Hãy sao chép link của từng video.');
    a.name = $('#ln').value.trim() || (v ? 'Video ' + (v.site === 'trang gốc' ? new URL(url).hostname : v.site) : new URL(url).hostname); close(); edit(() => { (node(id).attachments ||= []).push(a); }); if (v) toast(`Đã thêm video vào "${node(id).title}"`, 'Xem', () => playVideo(a.id));
  };
  $('#lo').onclick = go; $('#dlg').querySelectorAll('input').forEach(i => { i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } }; });
}
/** Ảnh kèm các ô che; chạm từng ô để mở. show: mở sẵn tất cả. */
const pct = v => (v * 100).toFixed(2) + '%', box4 = m => `left:${pct(m[0])};top:${pct(m[1])};width:${pct(m[2])};height:${pct(m[3])}`;
const occ = (a, show = false) => `<div class="occ"><img src="${esc(S.blobs.get(a.id))}" alt="Ảnh có nhãn bị che" draggable="false" onload="this.parentNode.style.setProperty('--r',this.naturalWidth/this.naturalHeight)">${C.masksOf(a).map((m, i) => `<button class="mk${show ? ' on' : ''}" data-act="mask" style="${box4(m)}" aria-label="Ô che ${i + 1}">${i + 1}</button>`).join('')}</div>`;
const hasMask = a => C.masksOf(a).length > 0 && S.blobs.has(a.id), mine = id => !!rec() && S.mode === 'map' && [...C.index(root()).values()].some(e => (e.node.attachments || []).some(a => a.id === id));
function lightbox(id) {
  const a = findAtt(id); if (!a || !S.blobs.has(id)) return; const m = hasMask(a), own = mine(id);
  dialog(a.name, `${m ? occ(a) : `<img src="${esc(S.blobs.get(id))}" alt="${esc(a.name)}">`}${m || own ? `<div class="row">${m ? '<span class="dim sm grow">Tự gọi tên, rồi chạm từng ô để mở</span><button data-act="maskall">Mở hết</button>' : ''}${own ? `<button data-act="maskedit" data-id="${esc(id)}">${m ? 'Sửa ô che' : 'Che nhãn để ôn'}</button>` : ''}</div>` : ''}`, true).classList.add('lb'); zoomable($('#dlg .occ') || $('#dlg .db > img'));
}
/** Phóng riêng tấm ảnh: chụm hai ngón, chạm đúp, hoặc chụm trên bàn di. Trang không bị phóng theo. */
function zoomable(el) {
  if (!el) return; const box = document.createElement('div'); box.className = 'zw'; el.before(box); box.append(el); const P = new Map(); let k = 1, x = 0, y = 0, g = null, tap = 0, moved = false;
  const set = (nk, cx, cy) => { nk = Math.max(1, Math.min(6, nk)); x = cx - (cx - x) * nk / k; y = cy - (cy - y) * nk / k; k = nk; put(); };
  const put = () => { const w = box.clientWidth, h = box.clientHeight; x = Math.min(0, Math.max(w - w * k, x)); y = Math.min(0, Math.max(h - h * k, y)); el.style.transformOrigin = `${-el.offsetLeft}px ${-el.offsetTop}px`; el.style.transform = k > 1 ? `translate(${x}px,${y}px) scale(${k})` : ''; };
  const at = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, two = () => { const [a, b] = [...P.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
  box.onpointerdown = e => { P.set(e.pointerId, at(e)); if (P.size === 1) moved = false; g = P.size === 2 ? { ...two(), k } : null; };
  box.onpointermove = e => { const o = P.get(e.pointerId); if (!o) return; const n = at(e); if (P.size === 2 && g) { P.set(e.pointerId, n); const t = two(); moved = true; x += t.x - g.x; y += t.y - g.y; g.x = t.x; g.y = t.y; set(g.k * t.d / g.d, t.x, t.y); } else if (k > 1 && (moved || Math.hypot(n[0] - o[0], n[1] - o[1]) > 6)) { if (!moved) { moved = true; box.setPointerCapture(e.pointerId); } x += n[0] - o[0]; y += n[1] - o[1]; P.set(e.pointerId, n); put(); } };
  const up = e => { if (!P.delete(e.pointerId)) return; g = null; if (e.type === 'pointerup' && !moved && !e.target.closest('button')) { if (Date.now() - tap < 330) { tap = 0; set(k > 1 ? 1 : 2.5, ...at(e)); } else tap = Date.now(); } };
  box.onpointerup = box.onpointercancel = up; box.onpointerleave = e => { if (!box.hasPointerCapture(e.pointerId)) up(e); };
  box.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
  box.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); set(k * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .009), ...at(e)); }, { passive: false });
}
/** Kéo trên ảnh để vẽ ô che, kéo ô để dời, chạm ô để chọn rồi xóa. Đóng cửa sổ là lưu. */
function maskEdit(id) {
  if (locked()) return;
  const a = findAtt(id); if (!a || !S.blobs.has(id) || !mine(id)) return; let ms = structuredClone(C.masksOf(a)), sel = -1, g = null; const was = JSON.stringify(ms);
  $('#dlg .occ')?.remove(); const d = dialog('Che nhãn: ' + a.name, `<p class="sm dim" style="margin:0">Kéo ngón tay phủ lên từng tên cấu trúc. Kéo ô để dời. Chạm ô để chọn rồi xóa.</p>${occ({ ...a, masks: [] })}<div class="row"><span class="grow sm dim" id="mkn"></span><button id="mkd">Xóa ô đang chọn</button><button class="p" data-act="close">Xong</button></div>`, true); d.classList.add('lb', 'med');
  const o = d.querySelector('.occ'), cl = v => Math.max(0, Math.min(1, v)), r4 = v => Math.round(v * 1e4) / 1e4, at = e => { const b = o.getBoundingClientRect(); return [cl((e.clientX - b.left) / b.width), cl((e.clientY - b.top) / b.height)]; };
  const paint = () => { o.querySelectorAll('.mk').forEach(x => x.remove()); ms.forEach((m, i) => { const x = document.createElement('div'); x.className = 'mk' + (i === sel ? ' sel' : ''); x.dataset.i = i; x.style.cssText = box4(m); x.textContent = i + 1; o.append(x); }); $('#mkn').textContent = ms.length ? ms.length + ' ô che' : 'Chưa có ô che nào'; $('#mkd').disabled = sel < 0; };
  o.onpointerdown = e => { if (g || e.button > 0) return; e.preventDefault(); o.setPointerCapture(e.pointerId); const p = at(e), hit = e.target.closest('.mk'), i = hit ? +hit.dataset.i : -1; sel = i; g = { id: e.pointerId, p, i, from: i >= 0 ? [...ms[i]] : null }; if (i < 0) { ms.push([p[0], p[1], 0, 0]); g.i = ms.length - 1; } paint(); };
  o.onpointermove = e => { if (g?.id !== e.pointerId) return; const p = at(e), m = ms[g.i]; if (g.from) { m[0] = r4(Math.max(0, Math.min(1 - m[2], g.from[0] + p[0] - g.p[0]))); m[1] = r4(Math.max(0, Math.min(1 - m[3], g.from[1] + p[1] - g.p[1]))); } else ms[g.i] = [Math.min(p[0], g.p[0]), Math.min(p[1], g.p[1]), Math.abs(p[0] - g.p[0]), Math.abs(p[1] - g.p[1])].map(r4); paint(); };
  const end = e => { if (g?.id !== e.pointerId) return; const b = o.getBoundingClientRect(), m = ms[g.i]; if (!g.from) { if (e.type === 'pointercancel' || m[2] * b.width < 8 || m[3] * b.height < 8) ms.splice(g.i, 1); sel = -1; } g = null; paint(); };
  o.onpointerup = end; o.onpointercancel = end; $('#mkd').onclick = () => { if (sel >= 0) { ms.splice(sel, 1); sel = -1; paint(); } }; paint();
  d.addEventListener('close', () => { if (g && !g.from) ms.splice(g.i, 1); if (JSON.stringify(ms) === was || !rec()) return; let n; C.walk(root(), x => { if ((x.attachments || []).some(k => k.id === id)) n = x.id; }); if (!n) return; edit(() => { const k = node(n).attachments.find(k => k.id === id); if (ms.length) k.masks = ms; else delete k.masks; }); toast(ms.length ? `Đã lưu ${ms.length} ô che. Ảnh này sẽ hiện khi ôn tập.` : 'Đã bỏ các ô che'); }, { once: true });
}
function attMenu(id, x, y) {
  const n = node(primary()), a = n.attachments.find(i => i.id === id), d = S.blobs.get(id); menu(x, y, [a.kind === 'image' && d && ['Xem lớn', () => lightbox(id)], a.kind === 'image' && d && [C.masksOf(a).length ? 'Sửa ô che nhãn' : 'Che nhãn để ôn', () => maskEdit(id)], a.kind === 'image' && [a.showOnMap === false ? 'Hiện trên sơ đồ' : 'Ẩn khỏi sơ đồ', () => edit(() => { const k = node(n.id).attachments.find(i => i.id === id); k.showOnMap = k.showOnMap === false; })], C.videoOf(a) && ['Xem video', () => playVideo(id)], a.kind === 'link' && ['Mở ở thẻ mới', () => open(a.url, '_blank', 'noopener')], a.kind === 'link' && !C.videoOf({ ...a, video: false }) && [a.video ? 'Coi là tài liệu' : 'Coi là video', () => edit(() => { const k = node(n.id).attachments.find(i => i.id === id); if (k.video) delete k.video; else k.video = true; })], a.kind !== 'image' && ['Đổi tên', async () => { const t = await ask('Đổi tên', a.name); if (t) edit(() => { node(n.id).attachments.find(i => i.id === id).name = t; }); }], a.kind === 'audio' && ['Tải xuống', () => audioBlob(a).then(b => download(a.name, b)).catch(e => toast(e.message))], a.kind !== 'audio' && d && ['Tải xuống', () => fetch(d).then(r => r.blob()).then(b => download(a.name, b))],
    ['Gỡ khỏi nhánh', () => { edit(() => { const k = node(n.id); k.attachments = k.attachments.filter(i => i.id !== id); if (!k.attachments.length) delete k.attachments; if (a.url) k.notes = k.notes.split('\n').filter(l => !(/^\s*Nguồn:/.test(l) && l.includes(`(${a.url})`))).join('\n'); }); toast('Đã gỡ ' + a.name, 'Hoàn tác', () => step(S.undo, S.redo)); }, '', 'bad']].filter(i => i && (!S.prefs.lock || /^(Xem|Mở|Tải)/.test(i[0]))));
}

/* ---------- Ôn tập ---------- */
let st = null;
function study(scope = {}) { S.scope = scope; st = null; setMode('study'); }
const allCards = () => { const { map, branch } = S.scope || {}; return map && S.maps.has(map) ? C.cardsOf(S.maps.get(map).data, branch) : cardsAll(); }, scopeCards = () => allCards().filter(c => !S.scope?.kind || c.type === S.scope.kind);
function drawStudy() {
  const el = $('#study');
  if (!st) {
    const every = allCards(), nq = every.filter(c => c.type === 'qa').length, nc = every.filter(c => c.type === 'case').length, kd = S.scope?.kind || '', cards = scopeCards(), q = C.queue(cards, S.prog, { fresh: S.prefs.fresh }), sc = S.scope || {}, seen = cards.filter(c => S.prog[c.id]?.lv).length;
    const name = sc.branch ? C.index(S.maps.get(sc.map).data.root).get(sc.branch)?.node.title : '';
    el.innerHTML = `<div class="page"><h2>${q.list.length ? `${q.list.length} ý cần nhớ lại hôm nay` : cards.length ? 'Hôm nay đã ôn xong' : 'Chưa có ý nào để ôn'}</h2><p class="dim">${cards.length ? 'Tự trả lời thành lời trước, rồi mới mở đáp án. Chấm đúng thực tế thì lịch ôn mới sát.' : 'Thẻ ôn được tạo tự động từ ghi chú và các nhánh trong sơ đồ.'}</p>
      <div class="card" style="display:grid;gap:14px"><label>Phạm vi<select id="sc"><option value="">Tất cả sơ đồ</option>${name ? `<option value="b" selected>Nhánh: ${esc(name)}</option>` : ''}${live().map(r => `<option value="${r.id}" ${!name && sc.map === r.id ? 'selected' : ''}>${esc(r.data.root.title)}</option>`).join('')}</select></label>${nq || nc || kd ? `<label>Nội dung ôn<select id="sq0"><option value="">Tất cả các ý (${every.length})</option><option value="qa" ${kd === 'qa' ? 'selected' : ''}>Chỉ câu hỏi soạn sẵn (${nq})</option><option value="case" ${kd === 'case' ? 'selected' : ''}>Chỉ tình huống lâm sàng (${nc})</option></select></label>` : ''}
      <div class="row"><span class="grow">Đến hạn ôn lại</span><b>${q.due.length}</b></div><div class="row"><span class="grow">Ý mới hôm nay${q.waiting ? ` <span class="dim sm">(${q.waiting} ý chờ các ngày sau)</span>` : ''}</span><b>${q.fresh.length}</b></div>
      <div class="row"><label class="grow" for="fr">Số ý mới tối đa mỗi ngày</label><select id="fr" style="width:88px">${[0, 5, 10, 15, 20, 30].map(n => `<option ${n === S.prefs.fresh ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      ${q.list.length ? '<button class="p" data-act="start">Bắt đầu ôn</button>' : cards.length ? `<button data-act="startx">${seen < cards.length ? `Học thêm ${S.prefs.fresh || 10} ý mới` : 'Ôn thêm ý còn yếu'}</button>` : ''}</div></div>`;
    $('#sc').onchange = e => { S.scope = { ...(e.target.value && { map: e.target.value }), ...(S.scope?.kind && { kind: S.scope.kind }) }; drawStudy(); }; if ($('#sq0')) $('#sq0').onchange = e => { S.scope = { ...S.scope, kind: e.target.value }; drawStudy(); }; $('#fr').onchange = e => { S.prefs.fresh = +e.target.value; savePrefs(); drawStudy(); dueBadge(); }; return;
  }
  const c = st.list[st.i], two = c && C.clashesOf(c.node).length ? `<div class="cz on"><b>Ý này có hai bản khác nhau, chưa chọn bản đúng</b><div class="row"><button data-act="clash" data-m="${c.mapId}" data-id="${esc(c.node.id)}">Chọn bản đúng</button></div></div>` : '';
  if (!c) {
    const w = st.log.filter(l => l.g < 3); el.innerHTML = `<div class="page"><h2>Xong ${st.log.length} ý</h2><p class="dim">${w.length ? `${w.length} ý chưa chắc sẽ quay lại sớm. Nên nhờ Claude giảng lại các ý này.` : 'Các ý đều tự giải thích được. Lần ôn tới được giãn xa hơn.'}</p><div class="card">${w.map(l => weakRow(l.c)).join('') || 'Không có ý yếu.'}</div><div class="row" style="margin-top:16px"><button class="p" data-act="copyresult">Sao chép kết quả cho Claude</button><button data-act="endstudy">Về trang ôn tập</button></div></div>`; return;
  }
  if (c.type === 'case') return drawCase(el, c, two);
  const n = c.node, im = (n.attachments || []).filter(a => a.kind === 'image' && S.blobs.has(a.id)), ln = (n.attachments || []).filter(a => a.kind === 'link' && C.safeUrl(a.url) && !C.videoOf(a)), vd = (n.attachments || []).filter(C.videoOf), mk = im.filter(hasMask), qa = c.notes.qa[(S.prog[c.id]?.h.length || 0) % (c.notes.qa.length || 1)], day = C.today();
  const ask = qa ? qa.q : n.title, hint = qa ? n.title : c.type === 'mask' ? 'Gọi tên từng cấu trúc bị che trên ảnh' : c.type === 'list' ? `Kể lại ${n.children.length} ý thuộc nhánh này` : 'Giải thích ý này bằng lời của bạn: cơ chế, điều kiện, ngoại lệ';
  const kids = n.children.length ? `<p class="sm dim" style="margin:12px 0 0">Các ý con</p><ul>${n.children.map(k => `<li>${esc(k.title)}${C.splitNotes(k.notes).body ? ` <span class="dim">– ${esc(C.splitNotes(k.notes).body.split('\n')[0])}</span>` : ''}</li>`).join('')}</ul>` : '';
  el.innerHTML = `<div class="page"><div class="row" style="margin-bottom:10px"><span class="dim grow sm">${st.i + 1}/${st.list.length}</span><button class="g" data-act="endstudy">Dừng</button></div><div class="track"><i style="width:${st.i / st.list.length * 100}%"></i></div>
   ${two}<div class="card"><p class="dim sm" style="margin:0">${esc([c.topic, ...c.path].join(' › '))}</p><p class="q">${esc(ask)}</p><p class="dim" style="margin:0">${esc(hint)}</p>${mk.length ? `${c.type === 'mask' ? '' : '<p class="dim sm" style="margin:12px 0 0">Gọi tên các nhãn bị che, rồi chạm từng ô để mở</p>'}${mk.map(a => occ(a, st.open)).join('')}` : ''}
   ${st.open ? `<div class="ans">${qa ? `<p>${esc(qa.a || 'Chưa có đáp án ghi sẵn.')}</p>` : ''}${c.notes.body ? `<p>${esc(c.notes.body)}</p>` : ''}${im.filter(a => !hasMask(a)).map(a => `<img src="${esc(S.blobs.get(a.id))}" alt="${esc(a.name)}" data-act="zoomimg" data-id="${a.id}">`).join('')}${(n.attachments || []).filter(a => a.kind === 'audio').map(a => `<p class="sm dim" style="margin:8px 0 0;font-size:13px">${esc(a.name)}</p>${audioRow(a)}`).join('')}${kids}<div class="row" style="margin-top:12px">${vd.map(a => `<button data-act="playvideo" data-id="${esc(a.id)}">▶ ${esc(a.name)}</button>`).join('')}${ln.map(a => `<a href="${esc(C.safeUrl(a.url))}" target="_blank" rel="noopener">↗ ${esc(a.name)}</a>`).join('')}<button class="g" data-act="goto" data-m="${c.mapId}" data-id="${c.node.id}">Xem trên sơ đồ</button></div></div>
   ${gradeRow(c)}` : '<button class="p" data-act="reveal" style="width:100%;margin-top:22px;min-height:48px">Mở đáp án</button>'}${st.open ? '' : `<button class="g" data-act="recstudy" data-m="${c.mapId}" data-id="${c.node.id}" style="width:100%;margin-top:6px">● Ghi âm lời giảng của tôi</button>`}</div></div>`; el.scrollTop = 0;
}
const gradeRow = c => { const day = C.today(), nx = g => { const r = C.grade(S.prog[c.id], g, day), d = C.daysBetween(day, r.due); return d <= 1 ? 'ôn lại ngày mai' : `sau ${d} ngày`; }; return `<div class="gr">${[[1, 'Không nhớ'], [2, 'Nhớ một phần'], [3, 'Giải thích đúng'], [4, 'Vận dụng được']].map(([g, t]) => `<button data-act="grade" data-v="${g}" style="--c:var(--l${g})" title="Phím ${g}">${t}<small>${nx(g)}</small></button>`).join('')}</div>`; };
/** Tình huống: mở dần từng dữ kiện, chỉ chấm sau bước cuối. */
function drawCase(el, c, two = '') {
  st.step ||= 0; const n = c.steps.length, last = st.step >= n - 1;
  el.innerHTML = `<div class="page"><div class="row" style="margin-bottom:10px"><span class="dim grow sm">${st.i + 1}/${st.list.length} · Tình huống, bước ${st.step + 1}/${n}</span><button class="g" data-act="endstudy">Dừng</button></div><div class="track"><i style="width:${st.i / st.list.length * 100}%"></i></div>
   ${two}<div class="card">${c.steps.slice(0, st.step + 1).map((x, i) => { const now = i === st.step, shown = !now || st.open; return `<div class="cs ${now ? 'now' : ''}">${x.fact ? `<p class="cf"><b>${i ? 'Diễn biến' : 'Tình huống'}</b>${esc(x.fact)}</p>` : ''}${x.q ? `<p class="${now ? 'q' : 'cq'}">${esc(x.q)}</p>` : ''}${shown && x.q ? `<div class="ans"><p>${esc(x.a || 'Chưa có đáp án ghi sẵn.')}</p></div>` : ''}</div>`; }).join('')}
   ${st.open || !c.steps[st.step].q ? last ? `<p class="dim sm">Thuộc nhánh: ${esc([c.topic, ...c.path, c.node.title].join(' › '))} <button class="g" data-act="goto" data-m="${c.mapId}" data-id="${c.node.id}">Xem trên sơ đồ</button></p>${gradeRow(c)}` : '<button class="p" data-act="nextfact" style="width:100%;margin-top:18px;min-height:48px">Xem diễn biến tiếp theo</button>' : '<button class="p" data-act="reveal" style="width:100%;margin-top:18px;min-height:48px">Mở đáp án</button>'}</div></div>`;
  const cur = el.querySelector('.cs.now'); st.step || st.open ? cur.scrollIntoView({ block: st.open ? 'nearest' : 'start' }) : el.scrollTop = 0; if (st.open) el.querySelector('.card').lastElementChild.scrollIntoView({ block: 'nearest' });
}
/** Thẻ đang ôn được chụp lúc bắt đầu. Khi sơ đồ đổi (đồng bộ, chọn bản đúng) thì lấy lại nội dung mới, không để đáp án cũ. */
function freshCards() {
  if (!st?.list.length) return; const now = new Map(cardsAll().map(c => [c.id, c])), cur = st.list[st.i], sig = c => c && JSON.stringify([c.node.title, c.node.notes, c.node.children.map(k => [k.title, k.notes])]), was = st.sig ?? sig(cur);
  st.list = st.list.map(c => now.get(c.id) || c); st.sig = undefined; const next = st.list[st.i]; if (S.mode === 'study' && next && sig(next) !== was) { if (next.steps && st.step >= next.steps.length) st.step = 0; drawStudy(); }
}
const caseMore = c => c?.type === 'case' && (st.step || 0) < c.steps.length - 1;
function start(extra) { const l = C.queue(scopeCards(), S.prog, { fresh: extra ? S.prefs.fresh || 10 : S.prefs.fresh, extra }).list; st = { list: l, i: 0, open: false, log: [], again: new Set() }; drawStudy(); }
async function gradeCard(g) {
  const c = st.list[st.i]; if (!c || !st.open || caseMore(c)) return; S.prog[c.id] = C.grade(S.prog[c.id], g); if (!st.again.has(c.id)) st.log.push({ c, g });
  if (g < 3 && !st.again.has(c.id)) { st.again.add(c.id); st.list.push(c); } st.i++; st.open = false; st.step = 0; host.progressDirty = Date.now(); drawStudy(); dueBadge(); await DB.set('prog', S.prog); await DB.set('progDirty', host.progressDirty); soon(20000);
}
function studyKey(e) { if (!st || e.target.closest('button') && e.key === 'Enter') return; if (st.open && caseMore(st.list[st.i]) && /^( |Enter)$/.test(e.key)) { e.preventDefault(); return A.nextfact(); } if (!st.open && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); st.open = true; drawStudy(); } else if (st.open && /^[1-4]$/.test(e.key)) { e.preventDefault(); gradeCard(+e.key); } }
const weakRow = c => `<button class="weak" data-act="goto" data-m="${c.mapId}" data-id="${c.node.id}">${lvb(S.prog[c.id]?.lv)}<span class="grow">${esc(c.node.title)}${c.type === 'case' ? ' · tình huống' : ''}<br><span class="dim sm">${esc([c.topic, ...c.path].join(' › '))}</span></span>${S.prog[c.id]?.miss ? `<span class="sm dim">quên ${S.prog[c.id].miss} lần</span>` : ''}</button>`;
function resultText(list, title) { const day = C.today(); return `${title} (${day})\n` + list.map(c => { const r = S.prog[c.id]; return `- ${c.node.title}${c.type === 'case' ? ' (tình huống)' : ''}${c.notes.kid ? ` [${c.notes.kid}]` : ''} · ${[c.topic, ...c.path].join(' > ')} · L${r?.lv || 0}${r?.miss ? ` · quên ${r.miss} lần` : ''}${r?.due ? ` · ôn lại ${r.due}` : ''}`; }).join('\n') + '\n\nHãy giúp tôi giảng lại và kiểm tra các ý dưới mức L3, hỏi từng câu và chờ tôi trả lời.'; }

/* ---------- Tiến độ ---------- */
const weakCards = cs => cs.filter(c => { const r = S.prog[c.id]; return r?.lv && (r.lv < 3 || r.miss > 1); }).sort((a, b) => S.prog[a.id].lv - S.prog[b.id].lv || S.prog[b.id].miss - S.prog[a.id].miss);
function drawProgress() {
  const cs = cardsAll(), day = C.today(), days = [...Array(14)].map((_, i) => C.addDays(day, i)), n = days.map((d, i) => cs.filter(c => { const r = S.prog[c.id]; return r?.lv && (i ? r.due === d : r.due <= d); }).length), mx = Math.max(1, ...n), done = new Set(); Object.values(S.prog).forEach(r => (r.h || []).forEach(h => done.add(h[0])));
  let streak = 0; for (let d = done.has(day) ? day : C.addDays(day, -1); done.has(d); d = C.addDays(d, -1)) streak++;
  const cnt = l => [0, 1, 2, 3, 4, 5].map(v => l.filter(c => (S.prog[c.id]?.lv || 0) === v).length), sum = cnt(cs), good = sum[3] + sum[4] + sum[5], bar = l => { const k = cnt(l); return `<div class="stack">${[5, 4, 3, 2, 1].map(v => `<i style="width:${k[v] / (l.length || 1) * 100}%;background:var(--l${v})" title="L${v}: ${k[v]}"></i>`).join('')}</div>`; }, weak = weakCards(cs);
  $('#progress').innerHTML = `<div class="page"><h2>${cs.length ? `Tự giải thích được ${good}/${cs.length} ý` : 'Chưa có dữ liệu học'}</h2><p class="dim">${streak ? `Đang ôn liên tục ${streak} ngày.` : 'Bắt đầu ôn để thấy tiến độ theo từng sơ đồ.'}</p>
   ${live().map(r => [r, C.cardsOf(r.data)]).filter(x => x[1].length).map(([r, l]) => `<div style="margin:16px 0"><div class="row" style="margin-bottom:5px"><b class="grow">${esc(r.data.root.title)}</b><button class="g sm" data-act="studymap" data-id="${r.id}">Ôn</button></div>${bar(l)}</div>`).join('')}
   <div class="key">${[1, 2, 3, 4, 5].map(v => `<span><i style="background:var(--l${v})"></i>L${v} ${LV[v]}: ${sum[v]}</span>`).join('')}<span><i style="background:var(--line)"></i>Chưa ôn: ${sum[0]}</span></div>
   <p class="sec" style="margin-top:30px">Số ý đến hạn trong 14 ngày tới</p><div class="days">${days.map((d, i) => `<div><span>${n[i] || ''}</span><i style="height:${n[i] / mx * 75}%"></i><span>${i ? +d.slice(8) : 'Nay'}</span></div>`).join('')}</div>
   <div class="row" style="margin-top:30px"><p class="sec grow" style="margin:0">Ý còn yếu</p>${weak.length ? '<button data-act="copyweak">Sao chép cho Claude kiểm tra</button>' : ''}</div><div>${weak.slice(0, 30).map(weakRow).join('') || '<p class="dim">Chưa có ý nào bị đánh dấu yếu.</p>'}</div></div>`;
}
function setMode(m) { stopEdit(); closeNote(); S.mode = m; body.dataset.mode = m; $('#mapView').hidden = m !== 'map'; $('#study').hidden = m !== 'study'; $('#progress').hidden = m !== 'progress'; document.querySelectorAll('#tabs button').forEach(b => { b.classList.toggle('on', b.dataset.v === m); b.setAttribute('aria-current', b.dataset.v === m); }); if (m === 'study') drawStudy(); if (m === 'progress') drawProgress(); if (m === 'map') draw(); }

/* ---------- Tìm kiến thức ---------- */
function search() {
  dialog('Tìm trong toàn bộ kiến thức', '<input id="sq" type="search" placeholder="Gõ không dấu cũng được, ví dụ: tieu cau" aria-label="Từ khóa" autocomplete="off"><div id="sf" role="group" aria-label="Lọc theo sticker và việc"></div><p id="sn" class="sm dim" role="status" hidden></p><div id="sr"></div>'); const q = $('#sq'); q.focus(); let i = 0;
  const items = [], used = new Map(), on = new Set(), inc = k => used.set(k, (used.get(k) || 0) + 1);
  live().forEach(r => C.walk(r.data.root, (n, p, path) => {
    const s = C.splitNotes(n.notes), tags = new Set(n.icons || []); if (n.task) tags.add('=' + n.task); if (s.qa.length) tags.add('=qa'); if (s.cases.length) tags.add('=ca'); if (n.links?.length) tags.add('=noi'); tags.forEach(inc);
    items.push({ r, n, path, body: s.body, tags, t: C.fold(n.title), b: C.fold(s.body), k: s.kid.toLowerCase() + ' ' + C.fold((n.icons || []).map(ST.nameOf).join(' ')) });
  }));
  const FIX = [['=todo', '☐ Việc chưa xong'], ['=done', '☑ Việc đã xong'], ['=qa', '? Có câu hỏi'], ['=ca', '? Có tình huống'], ['=noi', '⇄ Có liên kết']], ids = ST.GROUPS.flatMap(g => g.items.map(x => x[0])), stks = [...used.keys()].filter(k => k[0] !== '=').sort((a, b) => ids.indexOf(a) - ids.indexOf(b));
  $('#sf').innerHTML = [...FIX.filter(([k]) => used.has(k)).map(([k, t]) => [k, t, t]), ...stks.map(k => [k, stk(k), ST.nameOf(k)])].map(([k, h, t]) => `<button data-t="${esc(k)}" aria-pressed="false" title="${esc(t)}" aria-label="${esc(t)}, ${used.get(k)} nhánh">${h}<small>${used.get(k)}</small></button>`).join('') + (stks.length ? '' : '<span class="sm dim">Nhánh nào được gắn sticker thì sticker đó hiện ở đây để lọc.</span>');
  const run = () => {
    const w = C.fold(q.value).split(' ').filter(Boolean), max = on.size ? 200 : 40; if (!w.length && !on.size) { $('#sr').innerHTML = ''; $('#sn').hidden = true; return; }
    const all = items.filter(x => [...on].every(k => x.tags.has(k))).map(x => ({ x, s: w.every(k => x.t.includes(k)) ? w.length && x.t.startsWith(w.join(' ')) ? 4 : 3 : w.every(k => (x.t + ' ' + x.b + ' ' + x.k).includes(k)) ? 1 : 0 })).filter(o => o.s).sort((a, b) => b.s - a.s || (b.x.r.id === S.cur) - (a.x.r.id === S.cur)), f = all.slice(0, max);
    $('#sn').hidden = !all.length; $('#sn').textContent = `${all.length} nhánh${all.length > max ? `, đang hiện ${max} nhánh đầu` : ''}`;
    $('#sr').innerHTML = f.map((o, j) => `<button class="res ${j === i ? 'on' : ''}" data-act="goto" data-m="${o.x.r.id}" data-id="${o.x.n.id}">${o.x.n.icons?.length ? `<span class="rk">${o.x.n.icons.map(stk).join('')}</span>` : ''}<b>${o.x.n.task ? (o.x.n.task === 'done' ? '☑ ' : '☐ ') : ''}${esc(o.x.n.title)}</b><br><span class="sm dim">${esc([o.x.r.data.root.title, ...o.x.path.slice(0, -1)].join(' › '))}${o.x.body ? '<br>' + esc(o.x.body.slice(0, 110)) : ''}</span></button>`).join('') || '<p class="dim">Không tìm thấy</p>'; $('.res.on')?.scrollIntoView({ block: 'nearest' });
  };
  $('#sf').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; const k = b.dataset.t, v = !on.has(k); v ? on.add(k) : on.delete(k); b.setAttribute('aria-pressed', v); i = 0; run(); };
  q.oninput = () => { i = 0; run(); }; q.onkeydown = e => { if (/ArrowDown|ArrowUp/.test(e.key)) { e.preventDefault(); i = Math.max(0, Math.min(document.querySelectorAll('.res').length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))); run(); } if (e.key === 'Enter' && !e.isComposing) $('.res.on')?.click(); };
}

/* ---------- Nhập, xuất, lịch sử ---------- */
const fname = t => t.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 100);
function exportBox(id = S.cur) {
  const r = S.maps.get(id); dialog('Xuất và sao lưu', `${r ? `<p>Sơ đồ <b>${esc(r.data.root.title)}</b></p><div class="row"><button class="p" id="xj">File sao lưu JSON</button><button id="xm">Markdown</button>${id === S.cur ? '<button id="xp">Ảnh PNG</button>' : ''}</div><p class="sm dim">JSON giữ đủ ghi chú, ảnh, liên kết. Ảnh PNG chụp các nhánh đang mở.</p>` : ''}<hr style="width:100%;border:0;border-top:1px solid var(--line)"><p>Toàn bộ thư viện</p><div class="row"><button id="xa">Sao lưu tất cả sơ đồ và tiến độ</button></div>`);
  if (r) { $('#xj').onclick = async () => download(fname(r.data.root.title) + '.mindmap.json', JSON.stringify(await full(r.data)), 'application/json'); $('#xm').onclick = () => download(fname(r.data.root.title) + '.md', C.toMarkdown(r.data.root), 'text/markdown'); if ($('#xp')) $('#xp').onclick = () => png().catch(e => toast('Không tạo được ảnh: ' + e.message)); }
  $('#xa').onclick = async () => { const maps = []; for (const x of live()) maps.push({ folderId: x.folderId, data: await full(x.data) }); download(`MindMap Studio - ${C.today()}.library.json`, JSON.stringify({ kind: 'mindmap-library', version: 1, folders: S.folders.map(({ id, name, parentId }) => ({ id, name, parentId })), maps, cards: S.prog }), 'application/json'); };
}
async function importFiles(files) {
  let n = 0, last; for (const f of files) try {
    const t = await f.text(); if (/\.(md|txt)$/i.test(f.name)) { capture(t); return; }
    const d = JSON.parse(t), list = d.kind === 'mindmap-library' ? d.maps : [{ data: d }];
    if (d.kind === 'mindmap-library') { for (const x of d.folders || []) if (!S.folders.some(y => y.id === x.id)) S.folders.push({ id: String(x.id), name: String(x.name), parentId: x.parentId ?? null }); S.prog = C.mergeProgress(S.prog, d.cards); host.progressDirty = Date.now(); await DB.set('prog', S.prog); await saveFolders(); }
    for (const x of list) {
      const m = C.normalizeMap(x.data), aud = []; C.walk(m.root, n => (n.attachments || []).forEach(a => { if (a.kind === 'audio' && a.data && (a.pending || a.driveFile)) aud.push(a); }));
      for (const a of aud) { await DB.putFile(C.fileKey(a), await (await fetch(a.data)).blob()); delete a.data; } const heavy = new Map(); C.dehydrate(m, heavy); for (const [id, v] of heavy) await addBlob(id, v); let r = S.maps.get(m.id);
      if (r && !r.deleted) { if (!C.sameContent(r.data, m)) { await DB.snapshot(r.id, r.data, 'Trước khi nhập file'); r.data = C.mergeMaps(null, r.data, m).map; touchRec(r); const k = clashList(r).length; toast(`"${m.root.title}" đã có sẵn: đã gộp hai bản${k ? `, ${k} chỗ khác nhau cần chọn` : ''}`, k ? 'Chọn' : '', () => clashBox(), k ? 20000 : 5000); } }
      else { r = { id: m.id, data: m, folderId: x.folderId || null, dirty: true }; S.maps.set(m.id, r); touchRec(r); } last = m.id; n++;
    }
  } catch (e) { toast(`Không nhập được ${f.name}: ${e instanceof SyntaxError ? 'tệp hỏng' : e.message}`); }
  if (n) { await flush(); openMap(last); setMode('map'); toast(`Đã nhập ${n} sơ đồ`); }
}
async function history(id = S.cur) {
  const r = S.maps.get(id); if (!r) return; const l = (await DB.snaps(id)).reverse(); dialog('Lịch sử phiên bản', `<p class="dim sm">Trang tự giữ 30 bản gần nhất trên máy này: trước khi nhận bài học, trước khi gộp, và mỗi ngày mở sơ đồ. Khôi phục không làm mất bản hiện tại.</p>${l.map((s, i) => `<div class="att"><span class="grow">${new Date(s.at).toLocaleString('vi-VN')}<br><span class="sm dim">${esc(s.why)} · ${C.count(s.data.root)} chủ đề</span></span><button data-r="${i}">Khôi phục</button></div>`).join('') || '<p>Chưa có bản nào.</p>'}`);
  $('#dlg').querySelectorAll('[data-r]').forEach(b => b.onclick = async () => { const s = l[b.dataset.r]; await DB.snapshot(id, r.data, 'Trước khi khôi phục'); if (S.cur !== id) openMap(id); close(); edit(() => { rec().data.root = structuredClone(s.data.root); }); S.sel = [root().id]; draw(false); fit(); drawSide(); toast('Đã khôi phục', 'Hoàn tác', () => step(S.undo, S.redo)); });
}
async function png() {
  const vs = visible(), ps = [...S.pos.values()], pad = 40, x0 = Math.min(...ps.map(p => p.x)) - pad, y0 = Math.min(...ps.map(p => p.y)) - pad, w = Math.max(...ps.map(p => p.x + p.w)) + pad - x0, h = Math.max(...ps.map(p => p.y + p.h)) + pad - y0, k = Math.min(2, 15000 / w, 15000 / h, Math.sqrt(6e7 / (w * h)));
  const c = document.createElement('canvas'); c.width = w * k; c.height = h * k; const x = c.getContext('2d'), cs = getComputedStyle(document.documentElement), col = v => cs.getPropertyValue(v).trim(); x.scale(k, k); x.translate(-x0, -y0); x.fillStyle = col('--bg'); x.fillRect(x0, y0, w, h);
  for (const v of vs) if (v.p) { const p = S.pos.get(v.n.id), q = S.pos.get(v.p.id), a = p.side > 0 ? q.x + q.w : q.x, b = p.side > 0 ? p.x : p.x + p.w, m = (a + b) / 2; x.strokeStyle = v.c; x.lineWidth = 2.2; x.beginPath(); x.moveTo(a, q.y + q.h / 2); x.bezierCurveTo(m, q.y + q.h / 2, m, p.y + p.h / 2, b, p.y + p.h / 2); x.stroke(); }
  const RW = relWires(vs); x.strokeStyle = '#e0a03a'; x.lineWidth = 2; for (const w of RW) { x.setLineDash([7, 5]); x.stroke(new Path2D(w.d)); x.setLineDash([]); x.stroke(new Path2D(w.head)); }
  for (const v of vs) {
    const p = S.pos.get(v.n.id), e = els.get(v.n.id), s = getComputedStyle(e), er = e.getBoundingClientRect(), z = S.view.k; x.beginPath(); x.roundRect(p.x, p.y, p.w, p.h, 11); x.fillStyle = s.backgroundColor; x.fill(); x.strokeStyle = v.c; x.lineWidth = 1.6; x.stroke();
    for (const im of e.querySelectorAll('img')) { const st = im.classList.contains('st'); const r = im.getBoundingClientRect(), X = p.x + (r.left - er.left) / z, Y = p.y + (r.top - er.top) / z, W = r.width / z, H = r.height / z, f = Math.min(W / im.naturalWidth, H / im.naturalHeight); if (!st) { x.fillStyle = '#fff'; x.fillRect(X, Y, W, H); } if (f > 0 && isFinite(f)) x.drawImage(im, X + (W - im.naturalWidth * f) / 2, Y + (H - im.naturalHeight * f) / 2, im.naturalWidth * f, im.naturalHeight * f); }
    const tk = e.querySelector('.tk'); if (tk) { const b = tk.getBoundingClientRect(), X = p.x + (b.left - er.left) / z, Y = p.y + (b.top - er.top) / z, on = v.n.task === 'done'; x.beginPath(); x.roundRect(X, Y, 20, 20, 6); x.lineWidth = 2; x.strokeStyle = on ? '#2f9e5b' : col('--dim'); if (on) { x.fillStyle = '#2f9e5b'; x.fill(); } x.stroke(); if (on) { x.strokeStyle = '#fff'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(X + 5, Y + 10.5); x.lineTo(X + 8.7, Y + 14); x.lineTo(X + 15, Y + 6.5); x.stroke(); } }
    for (const t of e.querySelectorAll('.t,.nt,span.st,.tp')) { const ts = getComputedStyle(t), fs = parseFloat(ts.fontSize), lh = parseFloat(ts.lineHeight) || fs * 1.35, r = t.getBoundingClientRect(), W = r.width / z + 1; x.font = `${ts.fontWeight} ${fs}px ${ts.fontFamily}`; x.fillStyle = S.prefs.hide && e.classList.contains('cov') ? 'transparent' : ts.color; x.textBaseline = 'middle'; let Y = p.y + (r.top - er.top) / z + lh / 2; const X = p.x + (r.left - er.left) / z;
      for (const para of t.textContent.split('\n')) { let line = ''; for (const wd of para.split(' ')) { const nx = line ? line + ' ' + wd : wd; if (x.measureText(nx).width > W && line) { x.fillText(line, X, Y); Y += lh; line = wd; } else line = nx; } x.fillText(line, X, Y); Y += lh; } }
  }
  x.font = '600 13px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; for (const w of RW) if (w.text) { x.lineWidth = 5; x.strokeStyle = col('--bg'); x.strokeText(w.text, w.x, w.y); x.fillStyle = '#e0a03a'; x.fillText(w.text, w.x, w.y); }
  const b = await new Promise(o => c.toBlob(o, 'image/png')); if (!b) throw new Error('sơ đồ quá lớn, hãy thu bớt nhánh'); download(fname(root().title) + '.png', b);
}

/* ---------- Google Drive ---------- */
const host = { get maps() { return S.maps; }, get folders() { return S.folders; }, get blobs() { return S.blobs; }, get progress() { return S.prog; }, progressDirty: 0, progressMd5: '', ignored: new Set(),
  saveMap: r => DB.putMap(r), saveBlob: addBlob, saveFolders, saveProgress: async p => { S.prog = p; await DB.set('prog', p); }, snapshot: DB.snapshot, dropMap, files: {}, getFile: DB.getFile, saveFiles: () => DB.set('files', host.files), onRemote: r => { if (r.id === S.cur) { S.undo = []; S.redo = []; } } };
let busy = false, err = '', cayTold = '', cayTry = 0;
/** Sơ đồ có tệp cây (bản Claude đọc) chưa ghi được lên Drive. */
const cayBad = () => live().filter(r => r.cayBad && r.driveId);
function setSync() {
  const b = $('#sync'), wait = [...S.maps.values()].some(r => r.dirty || r.moved || r.deleted) || host.progressDirty, on = G.connected();
  const [c, t] = !S.prefs.root ? ['', 'Chỉ lưu trên máy này'] : busy ? ['busy', 'Đang đồng bộ…'] : err ? ['err', err] : !on ? ['wait', wait ? 'Có thay đổi, bấm để đồng bộ' : 'Bấm để nối lại Drive'] : !navigator.onLine ? ['wait', 'Mất mạng, đã lưu trên máy'] : wait ? ['wait', 'Chờ đồng bộ'] : cayBad().length ? ['wait', 'Tệp cho Claude chưa cập nhật, sẽ thử lại'] : ['ok', 'Đã đồng bộ Drive'];
  b.className = c; b.lastElementChild.textContent = t; b.title = t;
}
async function sync(manual = false) {
  if (busy || !S.prefs.root || !G.connected() || !navigator.onLine) return setSync(); if (editing || g?.drag) return soon(4000);
  busy = true; err = ''; setSync(); await flush();
  try {
    const cur = S.cur, before = rec()?.data, r = await G.syncAll(host, S.prefs.root.id); S.prefs.last = Date.now(); savePrefs(); await DB.set('progDirty', host.progressDirty);
    if (rec() && rec().data !== before) { S.sel = S.sel.filter(id => node(id)); if (!S.sel.length) S.sel = [root().id]; if (S.focus && !node(S.focus)) S.focus = null; if (!editing) draw(); } else drawInfo();
    if (!cur && live().length) openMap(live().sort((a, b) => (b.opened || 0) - (a.opened || 0) || (a.data.updatedAt < b.data.updatedAt ? 1 : -1))[0].id);
    drawSide(); if (S.mode === 'progress') drawProgress(); if (S.mode === 'study' && !st) drawStudy(); if (r.down || r.merged.length) { freshCards(); noteSave?.(); }
    const two = r.merged.flatMap(m => S.maps.has(m.id) ? clashList(S.maps.get(m.id)) : []).length;
    if (two) toast(`Hai máy ghi khác nhau ở ${two} chỗ. Cần chọn bản đúng`, 'Chọn', () => clashBox(), 30000); else if (r.merged.length) { const k = r.merged.flatMap(m => m.notes.map(n => ({ ...n, map: m }))); toast(`Đã gộp thay đổi từ hai máy: ${r.merged.map(m => m.title).join(', ')}`, k.length ? `Xem ${k.length} chỗ` : '', () => dialog('Chỗ cần xem lại sau khi gộp', `<p class="dim sm">Không có nội dung nào bị bỏ. Hai bản trước khi gộp nằm trong Lịch sử phiên bản.</p>${k.map(n => `<button class="weak" data-act="goto" data-m="${n.map.id}" data-id="${n.id}"><span><b>${esc(n.title)}</b><br><span class="sm dim">${esc(n.why)}</span></span></button>`).join('')}`), 12000); }
    else if (manual) toast(r.down || r.up ? `Đã đồng bộ: nhận ${r.down}, gửi ${r.up} sơ đồ` : 'Mọi thứ đã khớp với Drive', '', null, 2500); if (r.removed.length) toast(`Đã gỡ theo Drive: ${r.removed.join(', ')}`);
  } catch (e) { console.error(e); err = e.auth ? '' : e instanceof TypeError ? 'Mạng gián đoạn, sẽ thử lại' : e.message; if (!e.auth) soon(60000); }
  const bad = cayBad().map(r => r.data.root.title), told = bad.sort().join(', ');
  if (bad.length && told !== cayTold) toast(`Chưa cập nhật được tệp để Claude đọc: ${told}. Sơ đồ đầy đủ vẫn an toàn, trang sẽ tự ghi lại.`, '', null, 9000); cayTold = told; cayTry = bad.length ? cayTry + 1 : 0;
  busy = false; setSync(); if (!err && [...S.maps.values()].some(r => r.dirty)) soon(); else if (!err && bad.length) soon(Math.min(6e4 * 2 ** (cayTry - 1), 6e5));
}
async function connect() {
  const v = $('#cid') ? $('#cid').value.trim() : S.prefs.clientId; if (!/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(v)) return toast('Mã Client ID chưa đúng. Mã kết thúc bằng .apps.googleusercontent.com');
  S.prefs.clientId = v; savePrefs(); try { await G.connect(v, S.prefs.email); err = ''; if (!S.prefs.email) S.prefs.email = await G.whoami(); if (!S.prefs.root) { const f = await G.findRoot(); if (f) S.prefs.root = { id: f.id, name: f.name }; } savePrefs(); if (S.prefs.root) { close(); sync(true); } else driveBox(); } catch (e) { toast(e.message, '', null, 8000); } setSync();
}
function driveBox() {
  const p = S.prefs, on = G.connected(); G.prepare().catch(() => {});
  dialog('Google Drive', `${on ? `<p>Đã kết nối <b>${esc(p.email)}</b></p>` : ''}
   ${on ? `<p>${p.root ? `Sơ đồ được lưu tại thư mục <b>${esc(p.root.name)}</b>${p.last ? `<br><span class="dim sm">Đồng bộ gần nhất ${new Date(p.last).toLocaleString('vi-VN')}</span>` : ''}` : 'Chưa tìm thấy thư mục sơ đồ. Hãy chọn thư mục trên Shared Drive.'}</p>${cayBad().length ? `<p class="warn">Tệp để Claude đọc chưa cập nhật: ${esc(cayBad().map(r => r.data.root.title).join(', '))}. Trang sẽ tự ghi lại, hoặc bấm Đồng bộ ngay. Trong lúc chờ, Claude có thể đọc phải bản cũ của các sơ đồ này.</p>` : ''}<div class="row">${p.root ? '<button class="p" data-act="syncnow">Đồng bộ ngay</button>' : ''}<button data-act="pickroot">${p.root ? 'Đổi thư mục' : 'Chọn thư mục Shared Drive'}</button>${p.root ? '' : '<button data-act="mkroot">Tạo thư mục mới trong My Drive</button>'}</div>
   <label class="ck"><input type="checkbox" id="au" ${p.auto ? 'checked' : ''}><span>Tự đồng bộ khi có thay đổi</span></label><p class="sm dim">Google chỉ cho mỗi lần kết nối khoảng 1 giờ. Hết giờ, nút trạng thái chuyển vàng, bấm một lần là nối lại. Trong lúc đó mọi thay đổi vẫn được lưu trên máy.</p>`
    : `<label for="cid">OAuth Client ID</label><input id="cid" value="${esc(p.clientId)}" placeholder="…apps.googleusercontent.com" autocomplete="off" spellcheck="false"><p class="sm dim">Dùng đúng mã của trang cũ để thấy ngay các sơ đồ đã có. Không nhập mật khẩu hay Client Secret.</p><button class="p" data-act="connect">Kết nối tài khoản Google</button>
   <details><summary>Lần đầu dùng ở địa chỉ này</summary><p class="sm" style="margin-top:8px">Mở Google Cloud Console → APIs &amp; Services → Credentials → chọn Client ID đang dùng → mục Authorized JavaScript origins → Add URI, dán địa chỉ sau rồi Save:</p><p class="row"><code>${esc(location.origin)}</code><button data-act="copyorigin">Sao chép</button></p></details>`}`);
  if ($('#au')) $('#au').onchange = e => { p.auto = e.target.checked; savePrefs(); };
}

/* ---------- Lệnh ---------- */
const here = e => { const r = e.target.closest('button').getBoundingClientRect(); return [r.left, r.bottom + 4]; };
const A = {
  side: () => { body.classList.toggle('noside'); keepPanels(); }, info: () => { body.classList.toggle('noinfo'); keepPanels(); draw(); }, mode: (e, b) => { if (b.dataset.v === 'study') { S.scope = {}; if (!st?.list[st.i]) st = null; } setMode(b.dataset.v); }, close, search,
  sync: () => { if (!S.prefs.root || !S.prefs.clientId) driveBox(); else if (!G.connected()) connect(); else sync(true); }, syncnow: () => { close(); sync(true); }, connect, copyorigin: () => copy(location.origin, 'Đã chép địa chỉ'),
  pickroot: async () => { const d = $('#dlg'); d.close(); try { const f = await G.pickFolder(S.prefs.clientId); if (f) { if (S.prefs.root && S.prefs.root.id !== f.id) { for (const r of S.maps.values()) { r.driveId = r.md5 = r.cayId = r.base = undefined; r.dirty = true; } S.folders.forEach(x => { x.driveId = undefined; }); await saveFolders(); } S.prefs.root = f; savePrefs(); sync(true); } } catch (e) { toast('Không mở được bảng chọn: ' + e.message); } },
  mkroot: async () => { try { const f = await G.mkdir('MindMap Studio'); S.prefs.root = { id: f.id, name: f.name }; savePrefs(); close(); sync(true); } catch (e) { toast(e.message); } },
  clash: (e, b) => clashBox(b.dataset.id || b.closest('.n')?.dataset.id, b.dataset.m), clashpick: (e, b) => clashPick(+b.dataset.i, b.dataset.v),
  menu: e => menu(...here(e), [...(clashList().length ? [[`Chọn bản đúng (${clashList().length} chỗ)`, () => clashBox()], null] : []), ['Google Drive', driveBox], ['Nhập file JSON hoặc Markdown', () => pickFile('', importFiles, true)], ['Xuất và sao lưu', () => exportBox()], rec() && ['Lịch sử phiên bản', () => history()], rec() && ['Sao chép vị trí nhánh cho Claude', () => copyPos()], null, [document.documentElement.dataset.theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối', () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('mm-theme', t); }], ['Phím tắt', keys], ['Kiểm tra bản mới', () => checkNew(true)]].filter(i => i !== undefined)),
  open: (e, b) => { S.back = null; openMap(b.dataset.id); setMode('map'); }, folder: (e, b) => { S.prefs.closed[b.dataset.id] = !S.prefs.closed[b.dataset.id]; savePrefs(); drawSide(); }, newmap: () => newMap(), newfolder: () => newFolder(), mapmenu: (e, b) => mapMenu(b.dataset.id, ...here(e)), foldermenu: (e, b) => folderMenu(b.dataset.id, ...here(e)),
  capture: () => capture(), cappaste: async () => { try { cap.text = await navigator.clipboard.readText(); $('#capt').value = cap.text; cap.overrides = {}; cap.decide = {}; preview(); } catch { $('#capt').focus(); toast('Trình duyệt chặn đọc bộ nhớ tạm. Bấm vào khung rồi dán.'); } }, capfile: () => pickFile('', async l => { cap.text = await l[0].text(); $('#capt').value = cap.text; cap.overrides = {}; cap.decide = {}; preview(); }), capok: capOk,
  copypos: () => copyPos(), posbranch: () => copyPos(primary()), child: () => addChild(), sib: () => addSibling(), img: pickImages, note: () => openNote(), notenode: (e, b) => openNote(b.closest('.n').dataset.id, false), noteclose: closeNote, rec: () => record(), audio: pickAudio, recpause: pauseRec, recdone: finishRec, reccancel: cancelRec, playatt: (e, b) => play(b.dataset.id), play: (e, b) => { const id = b.closest('.n').dataset.id, a = node(id).attachments.find(x => x.kind === 'audio'); body.classList.remove('noinfo'); pick(id); play(a.id); },
  recstudy: (e, b) => record(b.dataset.m, b.dataset.id), undo: () => step(S.undo, S.redo), redo: () => step(S.redo, S.undo), del: remove,
  hide: () => { S.prefs.hide = !S.prefs.hide; S.reveal.clear(); savePrefs(); draw(); if (S.prefs.hide) toast('Đã che các ý. Tự nhớ lại rồi bấm từng ý để mở.'); },
  viewmenu: e => { const t = (k, on, off) => [S.prefs[k] ? off : on, () => { S.prefs[k] = !S.prefs[k]; savePrefs(); draw(); if (k === 'both') fit(); }]; menu(...here(e), [t('both', 'Bố cục hai bên', 'Bố cục một bên'), t('notes', 'Hiện ghi chú trên sơ đồ', 'Ẩn ghi chú trên sơ đồ'), t('levels', 'Hiện mức nhớ', 'Ẩn mức nhớ'), t('rels', 'Hiện đường nối', 'Ẩn đường nối'), null, ['Thu hết về cấp 1', () => foldTo(1)], ['Hiện đến cấp 2', () => foldTo(2)], ['Hiện đến cấp 3', () => foldTo(3)], ['Mở tất cả nhánh', () => foldTo(99)]]); },
  zoom: (e, b) => +b.dataset.v ? zoomAt(S.view.k * (b.dataset.v > 0 ? 1.2 : 1 / 1.2)) : zoomAt(1), fit, unfocus, fold: (e, b) => fold(b.closest('.n').dataset.id),
  lock: () => { stopEdit(); closeNote(); S.prefs.lock = !S.prefs.lock; body.classList.toggle('locked', S.prefs.lock); savePrefs(); draw(); toast(S.prefs.lock ? 'Đã khóa chỉnh sửa. Vẫn xem, thu mở và ôn bình thường.' : 'Đã mở khóa chỉnh sửa'); },
  focus: () => focusOn(), studyfocus: () => study({ map: S.cur, branch: S.focus }),
  noteclear: () => { if (locked()) return; $('#nq').value = ''; closeNote(); toast('Đã xóa ghi chú', 'Hoàn tác', () => step(S.undo, S.redo)); },
  rels: (e, b) => relMenu(b.closest('.n').dataset.id, ...here(e)), reladd: () => relDlg(primary()), joinstop: () => { S.join = null; drawBar(); }, goback: () => { const b = S.back; goTo(b.map, b.id); }, editquiz: (e, b) => editQuiz(b.dataset.id || primary()), nextfact: () => { st.step++; st.open = false; drawStudy(); },
  sticker: () => $('#stk').hidden ? openSticker() : closeSticker(), stkclose: closeSticker, stick: (e, b) => stick(b.dataset.v), unstick: () => edit(() => picked().forEach(n => delete n.icons)), task: setTask,
  tick: (e, b) => { const id = b.closest('.n').dataset.id; edit(() => { const n = node(id); n.task = n.task === 'done' ? 'todo' : 'done'; }); },
  askq: (e, b) => askQ(b.closest('.n').dataset.id), studyone: (e, b) => { close(); study({ map: S.cur, branch: b.dataset.id }); },
  insert: e => menu(...here(e), [['Sticker', openSticker], ['Ô việc cần làm', setTask], ['Nối với nhánh khác', () => relDlg(primary())], ['Câu hỏi, tình huống', () => editQuiz(primary())], null, ['Ảnh', () => pickImages(), '⌘V'], ['Video YouTube, Drive', () => addLink(true)], ['Liên kết trang web', () => addLink()], ['Ghi âm', () => record()], ['Tệp audio có sẵn', () => pickAudio()]]),
  cover: e => { const l = (node(primary())?.attachments || []).filter(a => a.kind === 'image' && S.blobs.has(a.id)), xy = here(e), one = (f, t) => l.length === 1 ? f(l[0].id) : menu(...xy, l.map(a => [t + a.name, () => f(a.id)]));
    menu(...xy, [['Che các ý trên sơ đồ', () => A.hide()], ['Che nhãn trên ảnh', () => l.length ? one(maskEdit, 'Che nhãn: ') : toast('Chọn một nhánh có ảnh trước, rồi bấm lại')], ...(l.some(hasMask) ? [['Tự gọi tên các nhãn đã che', () => lightbox(l.find(hasMask).id)]] : [])]); },
  video: () => addLink(true), playvideo: (e, b) => playVideo(b.dataset.id), openvideo: (e, b) => { const l = node(b.closest('.n').dataset.id).attachments.filter(C.videoOf); if (l.length === 1) playVideo(l[0].id); else menu(...here(e), l.map(a => ['▶ ' + a.name, () => playVideo(a.id)])); },
  openlink: (e, b) => { const l = node(b.closest('.n').dataset.id).attachments.filter(a => a.kind === 'link' && C.safeUrl(a.url) && !C.videoOf(a)), go = a => open(a.url, '_blank', 'noopener'); if (l.length === 1) go(l[0]); else if (l.length) menu(...here(e), l.map(a => [a.name, () => go(a)])); },
  color: (e, b) => edit(() => S.sel.forEach(id => { node(id).color = b.dataset.v || null; })), zoomimg: (e, b) => lightbox(b.dataset.id), mask: (e, b) => b.classList.toggle('on'), maskedit: (e, b) => maskEdit(b.dataset.id),
  maskall: (e, b) => { const l = [...document.querySelectorAll('#dlg .mk')], on = l.some(x => !x.classList.contains('on')); l.forEach(x => x.classList.toggle('on', on)); b.textContent = on ? 'Che lại' : 'Mở hết'; },
  openmask: (e, b) => { const l = node(b.closest('.n').dataset.id).attachments.filter(hasMask); if (l.length === 1) lightbox(l[0].id); else menu(...here(e), l.map(a => [a.name, () => lightbox(a.id)])); }, attmenu: (e, b) => attMenu(b.dataset.id, ...here(e)),
  link: () => addLink(),
  studybranch: () => study({ map: S.cur, branch: primary() }), studymap: (e, b) => study({ map: b.dataset.id }), start: () => start(), startx: () => start(true), reveal: () => { st.open = true; drawStudy(); }, grade: (e, b) => gradeCard(+b.dataset.v), endstudy: () => { st = null; drawStudy(); }, goto: (e, b) => { close(); if (phone()) body.classList.remove('noinfo'); goTo(b.dataset.m, b.dataset.id); }, kid: (e, b) => { S.back = null; goTo(S.cur, b.dataset.id); $('#info').scrollTop = 0; },
  copyresult: () => copy(resultText(st.log.map(l => l.c), 'Kết quả ôn tập'), 'Đã chép kết quả. Dán cho Claude.'), copyweak: () => copy(resultText(weakCards(cardsAll()).slice(0, 30), 'Các ý còn yếu'), 'Đã chép các ý yếu. Dán cho Claude.'),
};
function keys() { dialog('Phím tắt', `<div class="keys">${[['Tab', 'Thêm nhánh con'], ['Enter', 'Thêm nhánh cùng cấp'], ['Gõ chữ', 'Thay tên nhánh đang chọn'], ['F2 / bấm đúp', 'Sửa tên'], ['F4', 'Viết ghi chú'], ['Phím cách', 'Thu hoặc mở nhánh'], ['Mũi tên', 'Di chuyển giữa các nhánh'], ['Alt + ↑ ↓', 'Đổi thứ tự nhánh'], ['Shift + bấm', 'Chọn nhiều nhánh'], ['⌘Z / ⌘⇧Z', 'Hoàn tác / làm lại'], ['⌘C ⌘X ⌘V', 'Sao chép, cắt, dán nhánh hoặc ảnh'], ['⌘K', 'Tìm trong toàn bộ kiến thức'], ['⌘0', 'Vừa màn hình'], ['Khi ôn', 'Phím cách mở đáp án, 1–4 để chấm']].map(([a, b]) => `<kbd>${a}</kbd><span>${b}</span>`).join('')}</div>`); }
document.addEventListener('click', e => { if (!e.target.closest('#pop') && !e.target.closest('[data-act]')) $('#pop').hidden = true; const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; $('#pop').hidden = true; A[b.dataset.act]?.(e, b); });
addEventListener('beforeunload', e => { stopEdit(); closeNote(); if (R?.rec) e.preventDefault(); if (document.activeElement?.id === 'nt') document.activeElement.blur(); if (pending.size) { flush(); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNew(); if (document.hidden) { noteSave?.(); flush(); if (S.prefs.auto) sync(); } else if (Date.now() - S.prefs.last > 60000 && S.prefs.auto) sync(); });
addEventListener('online', () => { setSync(); soon(1000); }); addEventListener('offline', setSync); setInterval(() => { setSync(); if (!document.hidden && S.prefs.auto && Date.now() - S.prefs.last > 180000) sync(); }, 30000);
// Hai thẻ trình duyệt cùng mở sẽ ghi đè nhau: thẻ mở sau được dùng, thẻ trước dừng lại.
const ch = new BroadcastChannel('mindmap-studio'); ch.onmessage = async () => { if (R?.rec) await finishRec(); await flush(); clearTimeout(syncT); S.prefs.auto = false; busy = true; body.innerHTML = '<div class="empty"><h2>MindMap Studio đang mở ở thẻ khác</h2><p>Dữ liệu ở thẻ này đã được lưu.</p><button class="p" onclick="location.reload()">Dùng ở thẻ này</button></div>'; };

/* iPad, iPhone: không cho phóng cả trang (sơ đồ và ảnh có cách phóng riêng); nếu vẫn bị phóng thì trả về cỡ chuẩn. */
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
let unT, unN = 0; const VP = $('meta[name=viewport]'), vp0 = VP.content;
function unzoom() { clearTimeout(unT); unT = setTimeout(() => { const v = window.visualViewport; if (!touch || !v || v.scale < 1.03 || unN > 5) { if (v?.scale < 1.03) unN = 0; return; } unN++; VP.content = vp0 + ',minimum-scale=1'; scrollTo(0, 0); setTimeout(() => { VP.content = vp0; unzoom(); }, 120); }, 350); }
window.visualViewport?.addEventListener('resize', unzoom); addEventListener('pageshow', unzoom); document.addEventListener('visibilitychange', unzoom); unzoom();

(async function boot() {
  if (innerWidth <= 1200) body.classList.add('noinfo'); if (innerWidth <= 900) body.classList.add('noside');
  try {
    ch.postMessage('mở'); await new Promise(r => setTimeout(r, 120)); await DB.openStore(); const [p, f, c, maps, bl, pr, pd] = await Promise.all([DB.get('prefs'), DB.get('folders'), DB.get('cur'), DB.allMaps(), DB.allBlobs(), DB.get('prog'), DB.get('progDirty')]); host.files = await DB.get('files') || {};
    Object.assign(S.prefs, p); if (!p && phone()) S.prefs.lock = true; if (innerWidth > 900 && S.prefs.panels) { body.classList.remove('noside', 'noinfo'); body.classList.add(...S.prefs.panels.filter(c => c === 'noside' || c === 'noinfo')); } S.folders = f || []; S.blobs = bl; S.prog = pr || {}; host.progressDirty = pd || 0; maps.forEach(m => S.maps.set(m.id, m)); S.cur = S.maps.get(c) && !S.maps.get(c).deleted ? c : live()[0]?.id || null;
  } catch (e) { toast('Trình duyệt không cho lưu dữ liệu (có thể do chế độ ẩn danh): ' + e.message, '', null, 15000); }
  body.classList.toggle('locked', !!S.prefs.lock); setMode('map'); drawSide(); if (S.cur) { openMap(S.cur); const r = rec(), last = (await DB.snaps(r.id)).at(-1); if (!last || C.today(new Date(last.at)) !== C.today()) DB.snapshot(r.id, r.data, 'Khi mở trong ngày'); } else body.classList.remove('noside'); setSync();
  recoverDraft().catch(() => {}); checkNew();
  if (S.prefs.root) { G.prepare().catch(() => {}); sync(); } if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
