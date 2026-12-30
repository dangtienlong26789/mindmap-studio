// Đồng bộ Google Drive, quyền hẹp drive.file: chỉ thấy tệp do ứng dụng này tạo hoặc được bác sĩ chọn cho.
import * as C from './core.js';
const API = 'https://www.googleapis.com/drive/v3/files', UP = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder', SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FIELDS = 'id,name,mimeType,parents,md5Checksum,modifiedTime,appProperties,trashed';
export const PROGRESS = 'MindMap Studio - Tiến độ ôn tập.json';

const loadScript = src => new Promise((ok, no) => {
  if (document.querySelector(`script[src="${src}"]`)?.dataset.ok) return ok();
  const s = document.createElement('script'); s.src = src;
  s.onload = () => { s.dataset.ok = 1; ok(); }; s.onerror = () => { s.remove(); no(new Error('Không tải được dịch vụ Google. Kiểm tra mạng.')); };
  document.head.append(s);
});
let tok = null;
try { tok = JSON.parse(sessionStorage.getItem('mm-tok')); } catch { /* chưa có */ }
export const connected = () => !!tok && tok.exp > Date.now() + 60e3;
export const forget = () => { tok = null; sessionStorage.removeItem('mm-tok'); };
export const prepare = () => loadScript('https://accounts.google.com/gsi/client');

/** Phải gọi ngay trong một cú bấm, vì Google mở cửa sổ nhỏ. */
export async function connect(clientId, hint) {
  if (!window.google?.accounts?.oauth2) await prepare();
  return new Promise((ok, no) => {
    google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE, login_hint: hint || undefined, prompt: '',
      callback: r => {
        if (r.error) return no(new Error('Google từ chối: ' + (r.error_description || r.error)));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return no(new Error('Chưa cấp quyền Drive. Kết nối lại và đánh dấu ô cho phép.'));
        tok = { t: r.access_token, exp: Date.now() + r.expires_in * 1000 };
        sessionStorage.setItem('mm-tok', JSON.stringify(tok)); ok();
      },
      error_callback: e => no(new Error(e.type === 'popup_failed_to_open' ? 'Trình duyệt chặn cửa sổ Google. Hãy cho phép cửa sổ bật lên.' : 'Chưa hoàn tất đăng nhập Google.')),
    }).requestAccessToken();
  });
}
async function call(url, opt = {}, tries = 4) {
  if (!connected()) throw Object.assign(new Error('Hết phiên Google'), { auth: true });
  for (let i = 0; ; i++) {
    const r = await fetch(url, { ...opt, headers: { ...opt.headers, Authorization: 'Bearer ' + tok.t } });
    if (r.ok || r.status === 308) return r;
    if (r.status === 401) { forget(); throw Object.assign(new Error('Hết phiên Google'), { auth: true }); }
    const e = await r.json().catch(() => ({})), why = e.error?.errors?.[0]?.reason || '';
    if (i < tries && (r.status === 429 || r.status >= 500 || /rateLimit/i.test(why))) { await new Promise(k => setTimeout(k, 600 * 2 ** i + Math.random() * 300)); continue; }
    throw Object.assign(new Error(`Drive báo lỗi ${r.status}${why ? ' (' + why + ')' : ''}`), { status: r.status });
  }
}
const q = o => new URLSearchParams({ supportsAllDrives: 'true', ...o });
const json = r => r.json();
export const whoami = () => call('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)').then(json).then(d => d.user?.emailAddress || '');
export async function list(query) {
  const out = []; let pageToken;
  do {
    const d = await call(`${API}?${q({ q: (query ? query + ' and ' : '') + 'trashed=false', fields: `nextPageToken,incompleteSearch,files(${FIELDS})`, pageSize: 1000, includeItemsFromAllDrives: 'true', corpora: 'allDrives', ...(pageToken && { pageToken }) })}`).then(json);
    out.push(...d.files); pageToken = d.nextPageToken;
  } while (pageToken);
  return out;
}
export const meta = id => call(`${API}/${id}?${q({ fields: FIELDS })}`).then(json);
export const read = id => call(`${API}/${id}?${q({ alt: 'media' })}`).then(json);
export const patch = (id, body, extra = {}) => call(`${API}/${id}?${q({ fields: FIELDS, ...extra })}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(json);
export const mkdir = (name, parent, appProperties) => call(`${API}?${q({ fields: FIELDS })}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, ...(appProperties && { appProperties }), ...(parent && { parents: [parent] }) }) }).then(json);
/** Tải lên kiểu resumable: không vướng giới hạn 5 MB khi sơ đồ có nhiều ảnh. */
export async function write(id, info, text, type = 'application/json') {
  const body = text instanceof Blob ? text : new Blob([text], { type });
  const s = await call(`${UP}${id ? '/' + id : ''}?${q({ uploadType: 'resumable', fields: FIELDS })}`, {
    method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type }, body: JSON.stringify(info),
  });
  const loc = s.headers.get('Location');
  if (!loc) throw new Error('Drive không mở được phiên tải lên');
  return call(loc, { method: 'PUT', headers: { 'Content-Type': type }, body }, 1).then(json);
}
export const download = id => call(`${API}/${id}?${q({ alt: 'media' })}`).then(r => r.blob());
export async function pickFolder(clientId) {
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise(ok => gapi.load('picker', ok));
  return new Promise(ok => {
    const P = google.picker, v = shared => { const w = new P.DocsView(P.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes(FOLDER); return shared ? w.setEnableDrives(true) : w.setParent('root'); };
    new P.PickerBuilder().setOAuthToken(tok.t).setAppId(clientId.split('-')[0]).enableFeature(P.Feature.SUPPORT_DRIVES)
      .addView(v(true)).addView(v(false)).setTitle('Chọn thư mục chứa sơ đồ')
      .setCallback(d => { if (d.action === 'picked') ok({ id: d.docs[0].id, name: d.docs[0].name }); if (d.action === 'cancel') ok(null); }).build().setVisible(true);
  });
}
export async function findRoot() {
  const fs = await list(`mimeType='${FOLDER}'`), ids = new Set(fs.map(f => f.id));
  const tops = fs.filter(f => !f.parents?.some(p => ids.has(p)));
  return tops.find(f => /mind\s*map studio/i.test(f.name)) || null;
}

/**
 * Một vòng đồng bộ. host cung cấp: maps, folders, blobs, progress, saveMap, saveBlob, saveFolders, saveProgress, snapshot, onRemote.
 * Không bao giờ ghi đè khi bản Drive đã đổi: gộp ba chiều trước, bản cũ của cả hai bên được giữ trong Lịch sử.
 */
export async function syncAll(host, rootId) {
  const files = await list('');
  const byId = new Map(files.map(f => [f.id, f]));
  const under = f => { for (let p = f.parents?.[0], i = 0; p && i < 30; i++) { if (p === rootId) return true; p = byId.get(p)?.parents?.[0]; } return false; };
  const res = { down: 0, up: 0, merged: [], removed: [], skipped: [], cayFail: [] };

  /* Thư mục */
  const rf = files.filter(f => f.mimeType === FOLDER && f.id !== rootId && !f.appProperties?.mmFiles && under(f));
  const localOf = new Map(host.folders.filter(f => f.driveId).map(f => [f.driveId, f]));
  for (const f of rf) if (!localOf.has(f.id)) { const x = { id: f.id, driveId: f.id, name: f.name, parentId: null }; host.folders.push(x); localOf.set(f.id, x); }
  for (const f of rf) { const x = localOf.get(f.id); if (!x.dirty) { x.name = f.name; x.parentId = f.parents[0] === rootId ? null : localOf.get(f.parents[0])?.id ?? null; } }
  const fById = id => host.folders.find(f => f.id === id);
  const driveFolder = async (id, depth = 0) => {
    const f = id && fById(id); if (!f || depth > 20) return rootId;
    if (!f.driveId) { const d = await mkdir(f.name, await driveFolder(f.parentId, depth + 1)); f.driveId = d.id; f.dirty = false; byId.set(d.id, d); await host.saveFolders(); }
    return f.driveId;
  };
  for (const f of [...host.folders]) {
    if (f.deleted) { if (f.driveId && byId.has(f.driveId)) await patch(f.driveId, { trashed: true }); host.folders.splice(host.folders.indexOf(f), 1); continue; }
    if (!f.driveId) { await driveFolder(f.id); continue; }
    if (!byId.has(f.driveId)) {                                   // chỉ gỡ khi Drive xác nhận đã vào thùng rác
      const m = await meta(f.driveId).catch(() => null);
      if (m?.trashed && !f.dirty) { host.maps.forEach(r => { if (r.folderId === f.id) r.folderId = null; }); host.folders.splice(host.folders.indexOf(f), 1); }
      continue;
    }
    if (f.dirty) {
      const to = await driveFolder(f.parentId), was = byId.get(f.driveId).parents?.[0];
      await patch(f.driveId, { name: f.name }, to !== was ? { addParents: to, removeParents: was } : {}); f.dirty = false;
    }
  }
  await host.saveFolders();

  /* Sơ đồ: Drive → máy */
  const mapFiles = files.filter(f => /\.mindmap\.json$/i.test(f.name) && under(f)).sort((a, b) => a.modifiedTime < b.modifiedTime ? 1 : -1);
  const cays = new Map(files.filter(f => /\.cay\.json$/i.test(f.name) && f.appProperties?.mapId && under(f)).map(f => [f.appProperties.mapId, f]));
  const known = new Map([...host.maps.values()].filter(r => r.driveId).map(r => [r.driveId, r]));
  const seen = new Set();
  const pull = async (f, rec) => {
    let d;
    try { d = C.normalizeMap(await read(f.id)); } catch (e) { if (e.auth || e.status) throw e; res.skipped.push(f.name); return null; }
    const heavy = new Map(); C.dehydrate(d, heavy);
    for (const [id, v] of heavy) if (!host.blobs.has(id)) await host.saveBlob(id, v);
    rec ||= host.maps.get(d.id);
    if (rec && rec.driveId && rec.driveId !== f.id && byId.has(rec.driveId)) { res.skipped.push(f.name); return null; }   // bản trùng trên Drive
    const link = { driveId: f.id, md5: f.md5Checksum, driveName: f.name, driveParent: f.parents[0], cayId: cays.get(d.id)?.id || rec?.cayId };
    if (!rec) {
      rec = { id: d.id, data: d, folderId: localOf.get(f.parents[0])?.id ?? null, dirty: false, ...link };
      host.maps.set(d.id, rec); res.down++;
    } else if (C.sameContent(rec.data, d)) {
      Object.assign(rec, link, { dirty: false });
      if (d.revision > rec.data.revision) rec.data.revision = d.revision;
    } else if (rec.dirty || !rec.base) {
      await host.snapshot(rec.id, rec.data, 'Bản trên máy trước khi gộp'); await host.snapshot(rec.id, d, 'Bản Drive trước khi gộp');
      const m = C.mergeMaps(rec.base || null, rec.data, d);
      rec.data = m.map; rec.dirty = true; Object.assign(rec, link); res.merged.push({ id: rec.id, title: m.map.root.title, notes: m.notes });
      host.onRemote?.(rec);
    } else {
      const prev = rec.data, open = new Map(); C.walk(rec.data.root, n => open.set(n.id, n.collapsed));
      C.walk(d.root, n => { if (open.has(n.id)) n.collapsed = open.get(n.id); });
      rec.data = d; Object.assign(rec, link); res.down++; host.onRemote?.(rec);
      await host.snapshot(rec.id, prev, 'Trước khi nhận bản mới từ Drive');
    }
    if (!rec.moved) rec.folderId = localOf.get(f.parents[0])?.id ?? null;
    rec.base = structuredClone(d); await host.saveMap(rec); return rec;
  };
  for (const f of mapFiles) {
    const rec = known.get(f.id);
    if (rec) {
      seen.add(rec.id); if (rec.deleted) continue;
      if (f.md5Checksum !== rec.md5) await pull(f, rec);
      else if (!rec.moved) { rec.folderId = localOf.get(f.parents[0])?.id ?? null; rec.driveParent = f.parents[0]; }
    } else { if (host.ignored?.has(f.id + f.md5Checksum)) continue; const r = await pull(f); if (r) seen.add(r.id); else host.ignored?.add(f.id + f.md5Checksum); }
  }

  /* Sơ đồ: máy → Drive */
  for (const rec of [...host.maps.values()]) {
    if (rec.deleted) {
      if (rec.driveId) for (const id of [rec.driveId, rec.cayId]) if (id) await patch(id, { trashed: true }).catch(e => { if (e.status !== 404) throw e; });
      await host.dropMap(rec); continue;
    }
    if (rec.driveId && !seen.has(rec.id)) {
      const m = await meta(rec.driveId).catch(e => { if (e.status === 404) return null; throw e; });
      if (m?.trashed && !rec.dirty) { await host.snapshot(rec.id, rec.data, 'Đã xóa trên Drive'); await host.dropMap(rec); res.removed.push(rec.data.root.title); continue; }
      if (!m || m.trashed) { rec.driveId = rec.md5 = rec.cayId = undefined; rec.dirty = true; }
    }
    if (!rec.dirty && !rec.moved && rec.driveId) {
      // Tệp cây ghi kèm "src" là md5 của tệp chính lúc ghi. Lệch hoặc thiếu nghĩa là lần trước chưa ghi được: ghi lại.
      const c = cays.get(rec.id); if (c) rec.cayId = c.id; else if (rec.cayId && !byId.has(rec.cayId)) { const m = await meta(rec.cayId).catch(e => { if (e.status === 404) return null; throw e; }); if (!m || m.trashed) rec.cayId = undefined; }
      if (!rec.cayId || (c && c.appProperties.src !== rec.md5) || rec.cayBad) await writeCay(rec); continue;
    }
    const parent = await driveFolder(rec.folderId);
    if (rec.driveId) {                                            // kiểm tra lần cuối ngay trước khi ghi
      const m = await meta(rec.driveId);
      if (m.md5Checksum !== rec.md5) await pull(m, rec);
    }
    await sendFiles(rec);
    const sent = structuredClone(rec.data), stamp = rec.stamp;
    const name = sent.root.title.replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 120) + '.mindmap.json';
    let f;
    if (rec.dirty || !rec.driveId) f = await write(rec.driveId, { name, ...(!rec.driveId && { parents: [parent], appProperties: { mapId: rec.id } }) }, JSON.stringify(C.hydrate(sent, host.blobs)));
    if (rec.driveId && rec.moved && rec.driveParent !== parent) {
      f = await patch(rec.driveId, {}, { addParents: parent, removeParents: rec.driveParent });
      if (rec.cayId) await patch(rec.cayId, {}, { addParents: parent, removeParents: rec.driveParent }).catch(() => {});
    }
    f ||= await meta(rec.driveId);
    Object.assign(rec, { driveId: f.id, md5: f.md5Checksum, driveParent: f.parents?.[0] || parent, base: sent, moved: false });
    if (rec.stamp === stamp) rec.dirty = false;                   // có sửa trong lúc tải lên thì để vòng sau
    await host.saveMap(rec); res.up++; await writeCay(rec, sent);
  }
  /* Ghi âm: mỗi tệp một file riêng trên Drive, sơ đồ chỉ giữ đường dẫn. */
  async function sendFiles(rec) {
    const wait = []; C.walk(rec.data.root, n => (n.attachments || []).forEach(a => { if (a.pending) wait.push(C.fileKey(a)); }));
    for (const k of new Set(wait)) {
      let up = host.files[k];
      if (!up) {
        const blob = await host.getFile(k); if (!blob) continue;                  // tệp đang ở máy khác
        let dir = files.find(f => f.appProperties?.mmFiles && f.parents?.[0] === rootId);
        if (!dir) { dir = await mkdir('Ghi âm', rootId, { mmFiles: '1' }); files.push(dir); }
        let name = 'Ghi âm'; C.walk(rec.data.root, n => (n.attachments || []).forEach(a => { if (C.fileKey(a) === k) name = a.name; }));
        const f = await write(null, { name, parents: [dir.id], appProperties: { mmFile: k } }, blob, blob.type || 'application/octet-stream');
        up = host.files[k] = { driveFile: f.id, url: `https://drive.google.com/file/d/${f.id}/view` }; await host.saveFiles();
      }
      C.walk(rec.data.root, n => (n.attachments || []).forEach(a => { if (a.pending && C.fileKey(a) === k) { delete a.pending; Object.assign(a, up); } }));
    }
  }
  /** Cây gọn cho Claude đọc. Ghi hỏng thì không chặn đồng bộ, nhưng phải nhớ lại (cayBad) để báo và ghi lại vòng sau. */
  async function writeCay(rec, data = rec.data) {
    const name = data.root.title.replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 120) + '.cay.json', text = JSON.stringify(C.lightMap(data)), appProperties = { mapId: rec.id, src: rec.md5 || '' };
    const put = () => write(rec.cayId, { name, appProperties, ...(!rec.cayId && { parents: [rec.driveParent] }) }, text, 'text/plain');
    try {
      const f = await put().catch(e => { if (e.status !== 404 || !rec.cayId) throw e; rec.cayId = undefined; return put(); });
      rec.cayId = f.id; delete rec.cayBad;
    } catch (e) { rec.cayBad = true; res.cayFail.push(data.root.title); if (e.auth) { await host.saveMap(rec); throw e; } }
    await host.saveMap(rec);
  }

  /* Tiến độ ôn tập: gộp theo từng thẻ nên không có xung đột */
  const pf = files.filter(f => f.name === PROGRESS && f.parents?.[0] === rootId).sort((a, b) => a.id < b.id ? -1 : 1);
  let remote = {};
  for (const f of pf) if (f.md5Checksum !== host.progressMd5 || pf.length > 1) remote = C.mergeProgress(remote, (await read(f.id)).cards);
  const before = JSON.stringify(host.progress), merged = C.mergeProgress(host.progress, remote);
  if (JSON.stringify(merged) !== before) await host.saveProgress(merged);
  if (host.progressDirty || (!pf.length && Object.keys(merged).length)) {
    const mark = host.progressDirty;
    const f = await write(pf[0]?.id, { name: PROGRESS, ...(!pf.length && { parents: [rootId] }) }, JSON.stringify({ kind: 'mindmap-progress', version: 1, updatedAt: new Date().toISOString(), cards: host.progress }));
    host.progressMd5 = f.md5Checksum; if (host.progressDirty === mark) host.progressDirty = 0;
  } else if (pf.length === 1) host.progressMd5 = pf[0].md5Checksum;
  return res;
}
