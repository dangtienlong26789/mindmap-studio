// Phần lõi: không đụng tới giao diện, chạy được cả trong Node để kiểm thử.
import * as ST from './stickers.js';
export const uid = () => crypto.randomUUID();
export const key = t => String(t ?? '').normalize('NFC').split(/\s+/).filter(Boolean).join(' ').toLowerCase();
export const fold = t => key(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
/** Ô che nhãn trên ảnh: [trái, trên, rộng, cao], tính theo tỉ lệ 0–1 của ảnh. */
export const masksOf = a => a?.kind === 'image' && Array.isArray(a.masks) ? a.masks.filter(m => Array.isArray(m) && m.length === 4 && m.every(v => Number.isFinite(v) && v >= 0 && v <= 1) && m[2] > 0 && m[3] > 0) : [];
/** Lấy địa chỉ web trong đoạn vừa dán, kể cả khi kèm chữ hoặc thiếu https:// */
export const findUrl = t => { const s = String(t || '').trim(), m = s.match(/https?:\/\/[^\s<>"]+/i); if (m) return m[0]; return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s) ? 'https://' + s : ''; };
/** Cách phát một liên kết video ngay trong trang; null nếu không phải video. a.video: người dùng đánh dấu là video. */
export function videoOf(a) {
  if (a?.kind !== 'link' || !safeUrl(a.url)) return null; let u; try { u = new URL(a.url); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), p = u.pathname.split('/').filter(Boolean), q = u.searchParams;
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? p[0] : p[0] === 'watch' ? q.get('v') : ['shorts', 'live', 'embed'].includes(p[0]) ? p[1] : '';
    if (/^[\w-]{11}$/.test(id || '')) {
      const t = (q.get('t') || q.get('start') || '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/), at = t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0;
      return { site: 'YouTube', type: 'frame', src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0${at ? '&start=' + at : ''}`, tall: p[0] === 'shorts' };
    }
  }
  if (host === 'vimeo.com' && /^\d+$/.test(p[0] || '')) return { site: 'Vimeo', type: 'frame', src: `https://player.vimeo.com/video/${p[0]}?autoplay=1&playsinline=1${/^\w+$/.test(p[1] || '') ? '&h=' + p[1] : ''}` };
  if (/\.(mp4|m4v|webm|mov)$/i.test(u.pathname)) return { site: 'trang gốc', type: 'file', src: a.url };
  if (!a.video) return null;
  if (host === 'drive.google.com') { const i = p.indexOf('d'), id = i >= 0 && p[i - 1] === 'file' ? p[i + 1] : ['open', 'uc'].includes(p[0]) ? q.get('id') : '', rk = q.get('resourcekey'); if (/^[\w-]{10,}$/.test(id || '')) return { site: 'Google Drive', type: 'frame', src: `https://drive.google.com/file/d/${id}/preview${rk ? '?resourcekey=' + encodeURIComponent(rk) : ''}` }; }
  return { site: 'trang gốc', type: 'open', src: a.url };
}
export const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
export const newNode = (title = '', notes = '') =>
  ({ id: uid(), title, notes, color: null, collapsed: false, x: 0, y: 0, children: [] });
export const newMap = title =>
  ({ schemaVersion: 1, id: uid(), revision: 1, updatedAt: new Date().toISOString(), root: newNode(title), captureLog: [] });

export function walk(node, fn, parent = null, path = []) {
  fn(node, parent, path);
  for (const c of node.children || []) walk(c, fn, node, [...path, c.title]);
}
export function index(root) {
  const m = new Map();
  walk(root, (node, parent, path) => m.set(node.id, { node, parent, path }));
  return m;
}
export const count = root => { let n = 0; walk(root, () => n++); return n; };
export const contains = (node, id) => node.id === id || (node.children || []).some(c => contains(c, id));

/* ---------- Kiểm tra và tách ảnh khỏi sơ đồ ---------- */
export function normalizeMap(d) {
  if (!d || typeof d !== 'object' || !d.root || typeof d.root !== 'object') throw new Error('Tệp không phải sơ đồ MindMap Studio');
  const seen = new Set();
  walkRaw(d.root);
  function walkRaw(n) {
    if (typeof n.id !== 'string' || !n.id || seen.has(n.id)) n.id = uid();
    seen.add(n.id);
    n.title = String(n.title ?? ''); n.notes = String(n.notes ?? '');
    n.color ??= null; n.collapsed = !!n.collapsed; n.x ??= 0; n.y ??= 0;
    if (!Array.isArray(n.children)) n.children = [];
    if (n.attachments !== undefined && !Array.isArray(n.attachments)) delete n.attachments;
    if (n.icons !== undefined) { n.icons = ST.tidy(n.icons); if (!n.icons.length) delete n.icons; }
    if (n.task !== undefined && n.task !== 'todo' && n.task !== 'done') delete n.task;
    if (n.links !== undefined) { n.links = (Array.isArray(n.links) ? n.links : []).filter(l => l && typeof l.to === 'string' && (l.to !== n.id || (l.map && l.map !== d.id))).map(l => ({ id: String(l.id || uid()), to: l.to, ...(typeof l.map === 'string' && l.map !== d.id && { map: l.map }), text: String(l.text ?? '').slice(0, 80) })); if (!n.links.length) delete n.links; }
    n.children.forEach(walkRaw);
  }
  if (typeof d.id !== 'string' || !d.id) d.id = uid();
  d.schemaVersion ??= 1; d.revision = Number(d.revision) || 1;
  d.updatedAt ??= new Date().toISOString();
  if (!Array.isArray(d.captureLog)) d.captureLog = [];
  return d;
}
/** Tách phần nặng (data) của tệp đính kèm sang blobs, trả về sơ đồ nhẹ. */
export function dehydrate(map, blobs) {
  walk(map.root, n => (n.attachments || []).forEach(a => {
    a.id ||= uid();
    if (typeof a.data === 'string') { blobs.set(a.id, a.data); delete a.data; a.hasData = true; }
  }));
  return map;
}
export function hydrate(map, blobs) {
  const m = structuredClone(map);
  walk(m.root, n => (n.attachments || []).forEach(a => {
    if (a.hasData) {
      const d = blobs.get(a.id);
      if (d === undefined) throw new Error(`Thiếu dữ liệu của tệp "${a.name}"`);
      delete a.hasData; a.data = d;
    }
  }));
  return m;
}
/** Bản cây gọn (không ảnh) để Claude đọc thẳng trên Drive. */
export function lightMap(map) {
  const m = structuredClone(map);
  walk(m.root, n => {
    delete n.x; delete n.y; delete n.collapsed; if (n.color == null) delete n.color;
    const files = (n.attachments || []).filter(a => a.kind !== 'link').map(a => ({ kind: a.kind, name: a.name, ...(a.url && { url: a.url }) }));
    delete n.attachments; if (files.length) n.files = files;
    if (n.icons) { n.stickers = n.icons.map(ST.nameOf); delete n.icons; }
  });
  return { note: 'Bản cây gọn do MindMap Studio tự tạo, không có ảnh. Không sửa tệp này.', id: m.id, topic: m.root.title, revision: m.revision, updatedAt: m.updatedAt, root: m.root };
}

/* ---------- Ghi chú: tách phần người đọc và phần máy ---------- */
const LINK = /\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/;
/** Tình huống lâm sàng nằm trọn trên một dòng: Ca: dữ kiện | Hỏi: … | Đáp: … | Thêm: dữ kiện mới | Hỏi: … | Đáp: … */
export function parseCase(line) {
  const steps = [];
  for (const part of String(line).split(/\s*\|\s*(?=(?:Thêm|Hỏi|Đáp):)/)) {
    const m = part.match(/^\s*(Ca|Thêm|Hỏi|Đáp):\s*([\s\S]*)$/); if (!m) continue; const v = m[2].trim(); let l = steps.at(-1);
    if (m[1] === 'Ca' || m[1] === 'Thêm') steps.push({ fact: v, q: '', a: '' });
    else if (m[1] === 'Hỏi') { if (!l || l.q) steps.push(l = { fact: '', q: '', a: '' }); l.q = v; }
    else if (l?.q) l.a = v;
  }
  const ok = steps.filter(x => x.q); return ok.length && steps[0].fact ? { steps, line: line.trim() } : null;
}
/** Bản để người học sửa: mỗi mục một dòng, các câu cách nhau một dòng trống. */
export function quizText(notes) {
  const s = splitNotes(notes); return [...s.qa.map(q => `Hỏi: ${q.q}${q.a ? '\n' + q.a.split('\n').map(a => 'Đáp: ' + a).join('\n') : ''}`), ...s.cases.map(c => c.line.replace(/\s*\|\s*(?=(?:Thêm|Hỏi|Đáp):)/g, '\n'))].join('\n\n');
}
export function setQuiz(notes, text) {
  const s = splitNotes(notes), keep = s.meta.filter(l => !/^\s*(Hỏi|Đáp|Ca):/.test(l)), out = [], bad = [];
  for (const block of String(text).replace(/\r/g, '').split(/\n\s*\n|\n(?=\s*Ca:)/)) {
    const ls = []; for (const l of block.split('\n').map(x => x.trim()).filter(Boolean)) /^(Ca|Thêm|Hỏi|Đáp):/.test(l) || !ls.length ? ls.push(l) : ls[ls.length - 1] += ' ' + l;
    if (!ls.length) continue;
    if (/^Ca:/.test(ls[0])) { const one = ls.join(' | '); parseCase(one) ? out.push(one) : bad.push(ls[0]); }
    else if (/^Hỏi:\s*\S/.test(ls[0]) && ls.every(l => /^(Hỏi|Đáp):/.test(l))) out.push(...ls); else bad.push(ls[0]);
  }
  return { notes: joinNotes(s.body, [...keep, ...out]), bad };
}
export function splitNotes(notes) {
  const out = { body: '', kid: '', sources: [], qa: [], cases: [], joins: [], meta: [] };
  const body = [];
  for (const line of String(notes || '').split('\n')) {
    let m;
    if ((m = line.match(/^\s*KID:\s*(\S+)/))) { out.kid ||= m[1]; out.meta.push(line); }
    else if (/^\s*Nguồn:/.test(line) && (m = line.match(LINK))) { out.sources.push({ label: m[1], url: m[2] }); out.meta.push(line); }
    else if ((m = line.match(/^\s*Hỏi:\s*(.+)/))) { out.qa.push({ q: m[1].trim(), a: '' }); out.meta.push(line); }
    else if ((m = line.match(/^\s*Đáp:\s*(.+)/)) && out.qa.length) { const l = out.qa.at(-1); l.a += (l.a ? '\n' : '') + m[1].trim(); out.meta.push(line); }
    else if (/^\s*Ca:/.test(line) && (m = parseCase(line))) { out.cases.push(m); out.meta.push(line); }
    else if ((m = line.match(/^\s*Nối:\s*(.*?)\s*(?:→|->)\s*(\S.*)$/))) { out.joins.push({ text: m[1], to: m[2].trim() }); out.meta.push(line); }
    else body.push(line);
  }
  out.body = body.join('\n').trim();
  return out;
}
export const joinNotes = (body, meta) => [body.trim(), ...meta].filter(Boolean).join('\n');
const flat1 = t => String(t ?? '').split(/\s+/).filter(Boolean).join(' ');   // so nguyên chữ hoa, chữ thường: mg khác Mg
const answers = a => a.split('\n').map(x => 'Đáp: ' + x);
/** Đính chính: thay đáp án của câu trùng câu hỏi, thay tình huống trùng dữ kiện mở đầu, giữ nguyên vị trí và mọi dòng khác. */
function fixQuiz(meta, inc, fix) {
  const qa = new Map(inc.qa.filter(q => q.a).map(q => [key(q.q), q.a])), ca = new Map(inc.cases.map(c => [key(c.steps[0].fact), c.line])), out = [], old = splitNotes(meta.join('\n')).qa; let i = -1, skip = false;
  for (const l of meta) {
    let m, c;
    if ((m = l.match(/^\s*Hỏi:\s*(.+)/))) { const was = old[++i].a, now = qa.get(key(m[1])); skip = now != null && flat1(now) !== flat1(was); out.push(l); if (skip) { out.push(...answers(now)); fix.push({ f: 'Đáp', of: m[1].trim(), old: was, now }); } }
    else if (/^\s*Đáp:/.test(l) && skip) continue;
    else if (/^\s*Ca:/.test(l) && (c = parseCase(l)) && ca.has(key(c.steps[0].fact)) && flat1(ca.get(key(c.steps[0].fact))) !== flat1(c.line)) { const now = ca.get(key(c.steps[0].fact)); out.push(now); fix.push({ f: 'Ca', of: '', old: c.line, now }); }
    else out.push(l);
  }
  return out;
}
const OTHER = ' (bản khác)', plainQ = q => key(q).replace(key(OTHER), '').trim();
/** Hai bản ghi chú khác nhau: cùng câu hỏi mà khác đáp án thì giữ thành hai câu riêng, không dồn hai đáp án vào một câu. */
function mergeMeta(a, c) {
  const have = new Set(a.meta), out = [...a.meta, ...c.meta.filter(x => !have.has(x) && !/^\s*(Hỏi|Đáp):/.test(x) && !(a.kid && /^\s*KID:/.test(x)))], qa = [...a.qa];
  for (const q of c.qa) {
    const mine = qa.filter(x => plainQ(x.q) === plainQ(q.q)); if (mine.length && (!q.a || mine.some(x => flat1(x.a) === flat1(q.a)))) continue;
    const n = { q: mine.length && key(q.q) === plainQ(q.q) ? q.q + OTHER : q.q, a: q.a }; qa.push(n); out.push('Hỏi: ' + n.q, ...(n.a ? answers(n.a) : []));
  }
  return out;
}

/* ---------- Đọc Markdown ---------- */
export function parseCapture(text) {
  const groups = [], warnings = [];
  let g = null, stack = [], last = null, stray = 0;
  const open = header => { g = { header, nodes: [] }; groups.push(g); stack = []; last = null; };
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/\t/g, '  ');
    if (!line.trim() || /^\s*(```|~~~)/.test(line)) continue;
    let m = line.match(/<!--\s*MINDMAP_UPDATE_V1\s+(\{.*\})\s*-->/);
    if (m) {
      try { open(JSON.parse(m[1])); } catch { warnings.push('Một dòng định vị bị hỏng, nhóm đó cần chọn lại đích.'); open({ broken: true }); }
      continue;
    }
    if (/^\s*<!--.*-->\s*$/.test(line)) continue;
    if ((m = line.match(/^\s*>\s?(.*)$/))) {
      if (last) last.notes += (last.notes ? '\n' : '') + m[1].trim(); else stray++;
      continue;
    }
    let depth, title;
    if ((m = line.match(/^(#{1,6})\s+(.+)$/))) { depth = m[1].length; title = m[2]; }
    else if ((m = line.match(/^(\s*)(?:[-*+•]|\d+[.)])\s+(.+)$/))) { depth = 10 + m[1].length; title = m[2]; }
    else { if (last) last.notes += (last.notes ? '\n' : '') + line.trim(); else stray++; continue; }
    if (!g) open(null);
    while (stack.length && stack.at(-1).depth >= depth) stack.pop();
    last = { title: title.replace(/\*\*|__/g, '').trim(), notes: '', children: [] };
    (stack.length ? stack.at(-1).node.children : g.nodes).push(last);
    stack.push({ depth, node: last });
  }
  if (stray) warnings.push(`${stray} dòng chữ nằm ngoài nhánh đã được bỏ qua.`);
  return { groups: groups.filter(x => x.nodes.length), warnings };
}

export function resolveTarget(map, header, fallbackId) {
  const idx = index(map.root);
  if (!header) return { id: idx.has(fallbackId) ? fallbackId : map.root.id, how: 'chosen' };
  if (header.broken) return { id: null, how: 'missing' };
  if (header.mapId && header.mapId !== map.id) return { id: null, how: 'othermap' };
  const p = Array.isArray(header.targetPath) ? header.targetPath.map(String) : null;
  const hit = idx.get(header.targetId);
  if (hit) return { id: header.targetId, how: p && p.map(key).join('\n') !== hit.path.map(key).join('\n') ? 'moved' : 'exact' };
  if (header.mode === 'root' || header.mode === 'base') return { id: map.root.id, how: 'path' };
  if (p) {
    const same = [...idx.values()].filter(e => e.path.map(key).join('\n') === p.map(key).join('\n'));
    if (same.length === 1) return { id: same[0].node.id, how: 'path' };
  }
  return { id: null, how: 'missing' };
}

/** Tìm một nhánh theo KID, theo mã nhánh, hoặc theo tên nếu tên đó chỉ có một. */
export function findTarget(map, t) {
  const all = [...index(map.root).values()].map(e => e.node), n = all.find(x => splitNotes(x.notes).kid === t) || all.find(x => x.id === t) || (l => l.length === 1 ? l[0] : null)(all.filter(x => key(x.title) === key(t)));
  return n ? { map: map.id, id: n.id, title: n.title } : null;
}
/** Tệp cả chuyên đề có một ý ngoài cùng bọc mọi nhánh. Khi đích là chủ đề gốc, ý đó chính là chủ đề gốc chứ không phải một nhánh con.
 *  Trả về ý bọc ngoài và việc có nên gộp hay không; null nếu không áp dụng được. */
function shellOf(root, g, kids) {
  const it = g.nodes[0];
  if (g.id !== root.id || (g.header && g.header.mode !== 'base') || g.nodes.length !== 1 || !it.children.length) return null;
  if (key(it.title) === key(root.title) || root.children.some(c => key(c.title) === key(it.title))) return null;
  const kid = splitNotes(it.notes).kid, owner = kid && kids.get(kid); if (owner && owner !== root) return null;
  // Sơ đồ đã có nhánh: chỉ gộp khi đây là lần nhập lại, tức ít nhất nửa số nhánh trong tệp đã nằm ngay dưới gốc.
  const have = new Set(root.children.map(c => key(c.title))), hit = it.children.filter(c => have.has(key(c.title))).length;
  const again = !!owner || hit * 2 >= it.children.length;
  return !root.children.length || again ? { title: it.title, count: it.children.length } : null;
}
/** Áp nội dung vào BẢN SAO của sơ đồ; giao diện dùng bản sao để xem trước. */
export function applyCapture(map, parsed, { targetId, policy = 'append', overrides = {}, others = [], unwrap = true } = {}) {
  const next = structuredClone(map), report = [], changes = [], joins = [];
  const idx = index(next.root), kids = new Map();
  for (const { node } of idx.values()) { const k = splitNotes(node.notes).kid; if (k) kids.set(k, node); }
  const pathOf = n => { const e = index(next.root).get(n.id); return e ? [next.root.title, ...e.path].join(' › ') : n.title; };
  const groups = parsed.groups.map((g, i) => {
    const r = overrides[i] ? { id: overrides[i], how: 'chosen' } : resolveTarget(next, g.header, targetId);
    return { ...r, i, nodes: g.nodes, header: g.header };
  });
  const missing = groups.filter(g => !g.id || !idx.has(g.id));
  let shell = null;
  const put = (parent, items, depth, gi, into = null) => {
    for (const it of items) {
      const inc = splitNotes(it.notes), warn = [], fix = [], mend = policy === 'replace';
      let ex = into || parent.children.find(c => key(c.title) === key(it.title));
      const owner = inc.kid && kids.get(inc.kid);
      if (mend && owner && !ex && !into && parent.children.includes(owner)) { fix.push({ f: 'Tên', of: '', old: owner.title, now: it.title }); owner.title = it.title; ex = owner; }
      if (owner && owner !== ex && !into) { if (inc.body || it.children.length || key(owner.title) !== key(it.title)) warn.push(`Mã ${inc.kid} đã có ở "${pathOf(owner)}", bổ sung tại đó`); ex = owner; }
      const added = !ex;
      if (!ex) { ex = newNode(it.title); parent.children.push(ex); }
      const old = splitNotes(ex.notes);
      let body = old.body, note = false, corrected = 0;
      if (inc.body && inc.body !== old.body) {
        if (!old.body) { body = inc.body; note = true; }
        else if (policy === 'append') {
          const have = new Set(old.body.split('\n').map(key));
          const extra = inc.body.split('\n').filter(l => !have.has(key(l)));
          if (extra.length) { body = old.body + '\n' + extra.join('\n'); note = true; }
        } else if (mend) {
          // Khối trộn: phần chỉ ghi "Bổ sung (ngày)" thì nối thêm, không xóa ghi chú cũ.
          const lot = b => b.match(/^Bổ sung\s*(\([^)]*\)|:)/)?.[0]; if (lot(inc.body) && lot(inc.body) !== lot(old.body)) { const have = new Set(old.body.split('\n').map(key)), extra = inc.body.split('\n').filter(l => !have.has(key(l))); if (extra.length) { body = old.body + '\n' + extra.join('\n'); note = true; } }
          else { body = inc.body; fix.push({ f: 'Ghi chú', of: '', old: old.body, now: body }); }
        }
      }
      let meta = mend ? fixQuiz(old.meta, inc, fix) : [...old.meta]; const urls = new Set(old.sources.map(s => s.url));
      if (inc.kid) {
        if (!old.kid) { meta.unshift('KID: ' + inc.kid); kids.set(inc.kid, ex); }
        else if (old.kid !== inc.kid) warn.push(`Nhánh này đã mang mã ${old.kid}, giữ mã cũ`);
      }
      let links = 0;
      if (mend) for (const s of inc.sources) {
        // Cùng tài liệu, cùng nhãn, khác điểm đánh dấu: chuyển link cũ sang chỗ mới.
        const doc = u => u.split('#')[0], was = old.sources.filter(o => o.label === s.label && doc(o.url) === doc(s.url)); if (urls.has(s.url) || was.length !== 1) continue;
        const u = was[0].url; meta = meta.map(l => /^\s*Nguồn:/.test(l) && l.includes(`](${u})`) ? l.replace(`](${u})`, () => `](${s.url})`) : l); urls.delete(u); urls.add(s.url);
        const dup = ex.attachments?.some(a => a.url === s.url); if (ex.attachments) ex.attachments = ex.attachments.filter(a => !(dup && a.url === u)).map(a => a.url === u ? { ...a, url: s.url } : a); fix.push({ f: 'Link', of: '', old: u, now: s.url });
      }
      for (const s of inc.sources) {
        if (!urls.has(s.url)) { urls.add(s.url); meta.push(`Nguồn: [${s.label}](${s.url})`); }
        ex.attachments ||= [];
        if (!ex.attachments.some(a => a.url === s.url)) { ex.attachments.push({ id: uid(), name: s.label || 'Đọc chi tiết', kind: 'link', url: s.url }); links++; }
      }
      if (ex.attachments && !ex.attachments.length) delete ex.attachments;
      const asked = new Set(old.qa.map(q => key(q.q)));
      for (const q of inc.qa) if (!asked.has(key(q.q))) { meta.push('Hỏi: ' + q.q); if (q.a) q.a.split('\n').forEach(a => meta.push('Đáp: ' + a)); note = true; }
      const cased = new Set(old.cases.map(x => key(x.steps[0].fact))), cased0 = new Set(cased);
      for (const x of inc.cases) if (!cased.has(key(x.steps[0].fact))) { cased.add(key(x.steps[0].fact)); meta.push(x.line); note = true; }
      if (mend && !added) {
        const nq = new Set(inc.qa.map(q => key(q.q))), nc = new Set(inc.cases.map(x => key(x.steps[0].fact)));
        if (inc.qa.some(q => !asked.has(key(q.q)))) old.qa.filter(q => !nq.has(key(q.q))).forEach(q => warn.push(`Câu cũ vẫn còn, nếu đã được thay thì mở câu hỏi của nút và xóa: "${q.q}"`));
        if (inc.cases.some(x => !cased0.has(key(x.steps[0].fact)))) old.cases.filter(x => !nc.has(key(x.steps[0].fact))).forEach(x => warn.push(`Tình huống cũ vẫn còn, nếu đã được thay thì xóa: "${x.steps[0].fact}"`));
      }
      if (fix.length) { note = true; corrected = 1; }
      if (/^\s*Ca:/m.test(it.notes) && !inc.cases.length) warn.push('Tình huống viết sai mẫu, chưa đọc được');
      ex.notes = joinNotes(body, meta);
      const kind = added ? 'new' : note || links ? 'update' : 'same';
      report.push({ id: ex.id, title: ex.title, depth, kind, note, corrected, fix, links, warn, group: gi });
      if (kind !== 'same') changes.push({ nodeId: ex.id, title: ex.title, added, note, corrected, links });
      for (const j of inc.joins) joins.push({ node: ex, j, row: report.at(-1) });
      put(ex, it.children, depth + 1, gi);
    }
  };
  for (const g of groups) {
    if (missing.includes(g)) continue;
    const t = idx.get(g.id).node;
    let items = g.nodes;
    // Bỏ lớp vỏ khi nội dung dán lặp lại đúng tên nút đích.
    const same = items.length === 1 && key(items[0].title) === key(t.title) && items[0].children.length, sh = groups.length === 1 && shellOf(next.root, g, kids);
    if (sh) shell = { ...sh, on: unwrap };
    if (same || (sh && unwrap)) {
      // Ghi chú, mã và nguồn của lớp vỏ thuộc về chính nút đích.
      if (items[0].notes.trim()) { put(null, items, 0, g.i, t); continue; }
      items = items[0].children;
    }
    put(t, items, 0, g.i);
  }
  for (const { node, j, row } of joins) {
    const t = findTarget(next, j.to) || others.reduce((f, m) => f || findTarget(m, j.to), null);
    if (!t || (t.id === node.id && t.map === next.id)) { row.warn.push(`Không tìm thấy nhánh để nối: ${j.to}`); continue; }
    const mapId = t.map === next.id ? undefined : t.map; if ((node.links || []).some(l => l.to === t.id && l.map === mapId)) continue;
    (node.links ||= []).push({ id: uid(), to: t.id, ...(mapId && { map: mapId }), text: j.text.slice(0, 80) }); row.links++;
    const c = changes.find(x => x.nodeId === node.id); if (c) c.links++; else { row.kind = 'update'; changes.push({ nodeId: node.id, title: node.title, added: false, note: false, corrected: 0, links: 1 }); }
  }
  return { next, report, changes, groups, missing, shell };
}
export function hashText(s) {
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 0x01000193); b = Math.imul(b ^ s.charCodeAt(i), 0x5bd1e995); }
  return 'v2:' + [a, b].map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

/* ---------- Xuất ---------- */
/** Dữ liệu "vị trí nhánh", khớp với so_do.py. Có branchId thì chỉ lấy nhánh đó và các cha. */
export function positions(map, branchId) {
  const targets = [], idx = index(map.root);
  const b = branchId && idx.get(branchId);
  for (const { node, path } of idx.values()) {
    if (b && !contains(b.node, node.id) && !contains(node, branchId)) continue;
    const kid = splitNotes(node.notes).kid;
    targets.push({ targetId: node.id, targetPath: path, ...(kid && { kid }) });
  }
  return { mapId: map.id, topic: map.root.title, revision: map.revision, ...(b && { selectedId: branchId, selectedPath: b.path }), targets };
}
export function toMarkdown(node, depth = 0) {
  const pad = '  '.repeat(depth);
  const out = [`${pad}- ${node.title}`];
  for (const l of node.notes.split('\n')) if (l.trim()) out.push(`${pad}  > ${l}`);
  const known = new Set(splitNotes(node.notes).sources.map(s => s.url));
  for (const a of node.attachments || []) if (a.kind === 'link' && a.url && !known.has(a.url)) out.push(`${pad}  > Nguồn: [${a.name}](${a.url})`);
  for (const c of node.children) out.push(toMarkdown(c, depth + 1));
  return out.join('\n');
}

/* ---------- Bố cục ---------- */
export function layout(root, size, { both = false, gapX = 54, gapY = 14, foldRoot = false } = {}) {
  const pos = new Map(), H = new Map();
  const kids = n => n.collapsed && (foldRoot || n !== root) ? [] : n.children;
  const h = n => {
    const ks = kids(n), own = size(n.id).h;
    const v = Math.max(own, ks.reduce((s, c) => s + h(c), 0) + Math.max(0, ks.length - 1) * gapY);
    H.set(n.id, v); return v;
  };
  h(root);
  const stackH = l => l.reduce((s, c) => s + H.get(c.id), 0) + Math.max(0, l.length - 1) * gapY;
  const place = (list, px, cy, side) => {
    let y = cy - stackH(list) / 2;
    for (const c of list) {
      const s = size(c.id), hh = H.get(c.id), mid = y + hh / 2;
      const x = side > 0 ? px + gapX : px - gapX - s.w;
      pos.set(c.id, { x, y: mid - s.h / 2, w: s.w, h: s.h, side });
      place(kids(c), side > 0 ? x + s.w : x, mid, side);
      y += hh + gapY;
    }
  };
  const r = size(root.id), top = kids(root);
  pos.set(root.id, { x: -r.w / 2, y: -r.h / 2, w: r.w, h: r.h, side: 1 });
  let right = top, left = [];
  if (both && top.length > 1) {
    const half = stackH(top) / 2; let acc = 0, i = 0;
    while (i < top.length - 1 && (i === 0 || acc + H.get(top[i].id) / 2 < half)) acc += H.get(top[i++].id) + gapY;
    right = top.slice(0, i); left = top.slice(i);
  }
  place(right, r.w / 2, 0, 1); place(left, -r.w / 2, 0, -1);
  return pos;
}

/* ---------- Gộp ba chiều: bản gốc chung, bản trên máy, bản Drive ---------- */
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export function mergeMaps(base, local, remote) {
  if (!base && remote.revision > local.revision) { const r = mergeMaps({ root: { ...local.root, id: '', children: [] } }, remote, local); return r; }
  const flat = m => { const o = new Map(); if (m) walk(m.root, (n, p) => o.set(n.id, { n, p: p?.id ?? null, order: n.children.map(c => c.id) })); return o; };
  const B = flat(base), L = flat(local), R = flat(remote), out = new Map(), notes = [];
  const lr = local.root.id;
  const touched = (X, id) => { const x = X.get(id), b = B.get(id); return !b || x.p !== b.p || ['title', 'notes', 'color', 'attachments', 'icons', 'task', 'links'].some(f => !same(x.n[f], b.n[f])); };
  const liveUnder = (X, Y, id) => touched(X, id) || X.get(id).order.some(c => (!Y.has(c) || touched(X, c)) && liveUnder(X, Y, c));
  for (const id of new Set([...L.keys(), ...R.keys()])) {
    const l = L.get(id), r = R.get(id), b = B.get(id);
    if (!l || !r) {
      const X = l ? L : R, Y = l ? R : L, x = l || r;
      if (b && id !== lr && !liveUnder(X, Y, id)) continue;       // bên kia đã xóa, bên này không đụng tới
      if (b) notes.push({ id, title: x.n.title, why: 'Một bên xóa, bên kia đã sửa: giữ lại' });
      out.set(id, { ...structuredClone(x.n), children: [], p: x.p }); continue;
    }
    const n = { ...structuredClone(r.n), ...structuredClone(l.n), children: [], p: l.p };
    const pick = (f, lv, rv, bv) => !b ? (same(lv, rv) ? [lv] : [lv, true]) : same(lv, bv) ? [rv] : same(rv, bv) || same(lv, rv) ? [lv] : [lv, true];
    const [title, ct] = pick('title', l.n.title, r.n.title, b?.n.title); n.title = title;
    if (ct) notes.push({ id, title, why: `Tên khác nhau, bản kia là "${r.n.title}"` });
    const [nt, cn] = pick('notes', l.n.notes, r.n.notes, b?.n.notes); n.notes = nt;
    if (cn) {
      const a = splitNotes(l.n.notes), c = splitNotes(r.n.notes), have = new Set(a.body.split('\n').map(key));
      n.notes = joinNotes([a.body, ...c.body.split('\n').filter(x => !have.has(key(x)))].filter(Boolean).join('\n'), mergeMeta(a, c));
      notes.push({ id, title, why: 'Ghi chú sửa ở cả hai nơi: đã ghép cả hai' });
    }
    n.color = pick('color', l.n.color, r.n.color, b?.n.color)[0];
    const bi = b?.n.icons || [], li0 = l.n.icons || [], ri0 = r.n.icons || [], ic = ST.tidy([...li0.filter(i => ri0.includes(i) || !bi.includes(i)), ...ri0.filter(i => !li0.includes(i) && !bi.includes(i))]);
    if (ic.length) n.icons = ic; else delete n.icons;
    const tk = pick('task', l.n.task, r.n.task, b?.n.task)[0]; if (tk) n.task = tk; else delete n.task;
    const bl = new Map((b?.n.links || []).map(x => [x.id, x])), ll = l.n.links || [], rl = r.n.links || [], rlm = new Map(rl.map(x => [x.id, x])), lli = new Set(ll.map(x => x.id));
    const lk = [...ll.filter(x => rlm.has(x.id) || !bl.has(x.id)).map(x => rlm.has(x.id) && same(x, bl.get(x.id)) ? rlm.get(x.id) : x), ...rl.filter(x => !lli.has(x.id) && !bl.has(x.id))].filter((x, i, a) => a.findIndex(y => y.to === x.to && y.map === x.map) === i);
    if (lk.length) n.links = structuredClone(lk); else delete n.links;
    const [p, cp] = pick('p', l.p, r.p, b?.p); n.p = p;
    if (cp) notes.push({ id, title, why: 'Nhánh được chuyển đến hai chỗ khác nhau: giữ vị trí của máy này' });
    const la = l.n.attachments || [], ra = r.n.attachments || [], ba = new Set((b?.n.attachments || []).map(a => a.id));
    const li = new Set(la.map(a => a.id)), ri = new Set(ra.map(a => a.id));
    const baseAtt = new Map((b?.n.attachments || []).map(a => [a.id, a])), rm = new Map(ra.map(a => [a.id, a]));
    const att = [...la.filter(a => ri.has(a.id) || !ba.has(a.id)).map(a => rm.has(a.id) && same(a, baseAtt.get(a.id)) ? rm.get(a.id) : a), ...ra.filter(a => !li.has(a.id) && !ba.has(a.id))];
    if (att.length) n.attachments = structuredClone(att); else delete n.attachments;
    out.set(id, n);
  }
  const root = out.get(lr); root.p = null;
  for (const n of out.values()) if (n !== root) {               // cha đã bị xóa hoặc tạo vòng lặp: đưa về gốc
    const seen = new Set([n.id]); let q = n;
    while (q !== root) { const up = out.get(q.p); if (!up || seen.has(up.id)) { n.p = q === n || seen.has(up?.id) ? lr : n.p; if (!up && q !== n) q.p = lr; break; } seen.add(up.id); q = up; }
  }
  for (const n of out.values()) {
    const want = [...out.values()].filter(c => c !== root && c.p === n.id).map(c => c.id), ws = new Set(want);
    const lo = L.get(n.id)?.order || [], ro = R.get(n.id)?.order || [], bo = B.get(n.id)?.order;
    const [first, second] = bo && same(lo, bo) ? [ro, lo] : [lo, ro];
    const res = first.filter(i => ws.has(i));
    for (const src of [second, want]) src.forEach((id, i) => {
      if (!ws.has(id) || res.includes(id)) return;
      const prev = src.slice(0, i).reverse().find(x => res.includes(x));
      res.splice(prev ? res.indexOf(prev) + 1 : src === want ? res.length : 0, 0, id);
    });
    n.children = res.map(i => out.get(i));
  }
  for (const n of out.values()) delete n.p;
  const log = new Map([...(remote.captureLog || []), ...(local.captureLog || [])].map(c => [c.id, c]));
  return { map: { ...remote, ...local, id: local.id, root, revision: Math.max(local.revision, remote.revision) + 1, updatedAt: new Date().toISOString(), captureLog: [...log.values()].sort((a, b) => a.at < b.at ? -1 : 1) }, notes };
}
/** So nội dung, bỏ qua trạng thái thu/mở. */
export function sameContent(a, b) {
  const s = m => { const r = []; walk(m.root, (n, p) => r.push([n.id, p?.id, n.title, n.notes, n.color ?? null, n.icons || [], n.task ?? null, (n.links || []).map(l => [l.id, l.to, l.map ?? null, l.text]), (n.attachments || []).map(x => [x.id, x.name, x.url, !!x.showOnMap, x.driveFile ?? null, ...(x.video ? [1] : []), ...(x.masks?.length ? [x.masks] : [])])])); return JSON.stringify(r); };
  return s(a) === s(b);
}

/** Khóa của tệp ghi âm trong kho trên máy; nhánh sao chép dùng chung tệp. */
export const fileKey = a => a.fk || a.id;

/* ---------- Ôn ngắt quãng theo thang L0–L5 ---------- */
export const today = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const GAP = { 1: [1], 2: [1, 2, 3], 3: [3, 5, 7], 4: [7, 10, 14], 5: [30, 60, 90] };
/** g: 1 không nhớ · 2 nhớ một phần · 3 tự giải thích đúng · 4 vận dụng được */
export function grade(rec, g, day = today()) {
  const r = rec ? structuredClone(rec) : { lv: 0, run: 0, miss: 0, h: [] };
  if (r.last === day) {                       // vừa xem đáp án hôm nay: chỉ có thể hạ, không nâng
    if (g < r.lv) { if (g === 1) r.miss++; if (g < 3) delete r.l4; r.lv = g; r.run = 0; r.due = addDays(day, 1); }
    r.at = Date.now(); return r;
  }
  let lv = g;
  if (g < 3) delete r.l4;
  if (g === 1) r.miss++;
  if (g === 4) { r.l4 ||= day; if (daysBetween(r.l4, day) >= 30) lv = 5; }
  r.run = lv === r.lv ? r.run + 1 : 0; r.lv = lv;
  r.due = addDays(day, GAP[lv][Math.min(r.run, GAP[lv].length - 1)]);
  r.last = day; r.first ||= day; r.at = Date.now();
  r.h.push([day, g]); if (r.h.length > 60) r.h.shift();
  return r;
}
/** Thẻ ôn: ý có ghi chú hoặc câu hỏi; hoặc nhánh có từ 2 ý con để kể lại. */
/** Số việc đã xong và tổng số việc nằm dưới một nhánh, không tính chính nó. */
export function tasksOf(n) { let done = 0, all = 0; for (const c of n.children) walk(c, x => { if (x.task) { all++; if (x.task === 'done') done++; } }); return { done, all }; }
export function cardsOf(map, fromId) {
  const out = [], start = fromId ? index(map.root).get(fromId) : null;
  walk(map.root, (n, p, path) => {
    if (start && !contains(start.node, n.id)) return;
    const s = splitNotes(n.notes);
    const type = s.qa.length ? 'qa' : s.body ? 'explain' : n.children.length > 1 && p ? 'list' : (n.attachments || []).some(a => masksOf(a).length) ? 'mask' : '';
    if (type) out.push({ id: n.id, mapId: map.id, type, node: n, path: path.slice(0, -1), notes: s, topic: map.root.title });
    s.cases.forEach((x, i) => out.push({ id: `${n.id}#ca${i || ''}`, mapId: map.id, type: 'case', steps: x.steps, node: n, path: path.slice(0, -1), notes: s, topic: map.root.title }));
  });
  return out;
}
export function queue(cards, prog, { day = today(), fresh = 10, extra = false } = {}) {
  const due = [], neu = [], rest = []; let started = 0;
  for (const r of Object.values(prog)) if (r.first === day) started++;
  for (const c of cards) { const r = prog[c.id]; if (!r?.lv) neu.push(c); else if (r.due <= day) due.push(c); else rest.push(c); }
  const mix = c => hashText(c.id + day);
  due.sort((a, b) => { const x = prog[a.id], y = prog[b.id]; return x.lv - y.lv || y.miss - x.miss || (mix(a) < mix(b) ? -1 : 1); });
  const n = neu.slice(0, extra ? fresh : Math.max(0, fresh - started));
  if (extra && !due.length && !n.length) rest.sort((a, b) => prog[a.id].lv - prog[b.id].lv || (prog[a.id].due < prog[b.id].due ? -1 : 1));
  return { due, fresh: n, waiting: neu.length - n.length, list: [...due, ...n, ...(extra && !due.length && !n.length ? rest.slice(0, 15) : [])] };
}
export function mergeProgress(a, b) {
  const o = { ...a };
  for (const [id, r] of Object.entries(b || {})) {
    const m = o[id];
    if (!m) { o[id] = r; continue; }
    const win = (r.at || 0) > (m.at || 0) ? r : m, h = new Map([...(m.h || []), ...(r.h || [])].map(x => [x.join(), x]));
    o[id] = { ...win, miss: Math.max(m.miss || 0, r.miss || 0), first: [m.first, r.first].filter(Boolean).sort()[0], h: [...h.values()].sort((x, y) => x[0] < y[0] ? -1 : 1) };
  }
  return o;
}

/* ---------- Đường nối giữa các nhánh ---------- */
/** Mọi liên kết đang trỏ tới từng nhánh, tính trên tất cả sơ đồ. Khóa: "mã sơ đồ/mã nhánh". */
export function incoming(maps) {
  const m = new Map(); for (const d of maps) walk(d.root, n => (n.links || []).forEach(l => { const k = `${l.map || d.id}/${l.to}`; if (!m.has(k)) m.set(k, []); m.get(k).push({ map: d.id, id: n.id, title: n.title, topic: d.root.title, text: l.text }); })); return m;
}
/** Gợi ý nhánh có thể liên quan: đếm cụm từ hiếm mà hai nhánh cùng dùng. Chỉ là gợi ý theo chữ, không hiểu nghĩa. */
export function related(maps, mapId, id, max = 6) {
  const all = [], df = new Map();
  for (const d of maps) walk(d.root, (n, p, path) => { if (!p) return; const w = fold(n.title + ' . ' + splitNotes(n.notes).body).replace(/chua doi chieu[a-z ]*/g, '.').match(/[a-z0-9α-ω]+(?:-[a-z0-9]+)*|\./g) || [], t = new Set(); w.forEach((x, i) => { if (x === '.') return; if (x.length > 5 || /[a-z].*\d|\d.*[a-z]/.test(x)) t.add(x); if (w[i + 1] && w[i + 1] !== '.' && (x + w[i + 1]).length > 5) t.add(x + ' ' + w[i + 1]); }); t.forEach(x => df.set(x, (df.get(x) || 0) + 1)); all.push({ map: d.id, id: n.id, node: n, parent: p, title: n.title, topic: d.root.title, path: path.slice(0, -1), t }); });
  const me = all.find(x => x.map === mapId && x.id === id); if (!me) return []; const cap = Math.max(3, all.length * .05), linked = new Set((me.node.links || []).map(l => l.to));
  return all.filter(x => x !== me && !linked.has(x.id) && !contains(me.node, x.id) && !contains(x.node, id) && x.parent !== me.parent).map(x => { const hit = [...x.t].filter(w => me.t.has(w) && df.get(w) <= cap); return { ...x, hit, s: hit.reduce((a, w) => a + 1 / df.get(w) + (w.includes(' ') ? .3 : 0), 0) }; }).filter(x => x.s >= .6).sort((a, b) => b.s - a.s).slice(0, max);
}
