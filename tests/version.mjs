// Chạy trước khi đẩy lên: node tests/version.mjs
// Gắn mã nội dung vào đường dẫn tệp để trình duyệt không ghép giao diện mới với mã cũ.
import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const dir = new URL('..', import.meta.url), read = f => readFileSync(new URL(f, dir), 'utf8');
export const stamp = () => {
  const html = read('index.html').replace(/\?v=[0-9a-f]+/g, '').replace(/(name="version" content=")[^"]*/, '$1'), h = createHash('sha256').update(html);
  for (const f of ['app.css', 'app.js', 'core.js', 'drive.js', 'stickers.js', 'store.js']) h.update(read(f)); return h.digest('hex').slice(0, 8);
};
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const v = stamp(); writeFileSync(new URL('index.html', dir), read('index.html').replace(/(name="version" content=")[^"]*/, '$1' + v).replace(/((?:app|core|drive|stickers|store)\.(?:js|css))(\?v=[0-9a-f]+)?(?=")(?!":)/g, '$1?v=' + v)); console.log('Phiên bản', v);
}
