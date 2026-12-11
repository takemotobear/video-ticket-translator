// 組成單一 index.html，並檢查沒有混入內部資料。用法：node build.mjs
import fs from 'fs'; import path from 'path'; import crypto from 'crypto';
const dir = import.meta.dirname, read = f => fs.readFileSync(path.join(dir, 'src', f), 'utf8').replace(/\r\n/g, '\n');
const icon = read('icon.svg').trim();
const js = `const LOGO = ${JSON.stringify(icon)};\n` + ['extract.js', 'parser.js', 'images.js', 'safe.js', 'store.js', 'sample.js', 'app.js'].map(read).join('\n');
if (/<\/script|<!--/i.test(js)) throw new Error('程式內不可出現 script 結尾標籤或 HTML 註解');
const hash = crypto.createHash('sha256').update(js).digest('base64');
// connect-src 'none'：瀏覽器層級禁止程式對外傳輸；script-src 只准這份程式執行
const csp = `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'`;
const html = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex">
<title>影片工單翻譯蒟蒻</title><link rel="icon" href="data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}"><style>
${read('style.css')}</style></head>
<body><div id="app"></div><div id="print"></div><div id="toast" role="status"></div>
<script type="application/json" id="embedded"></script>
<script>${js}</script></body></html>
`;
fs.writeFileSync(path.join(dir, 'index.html'), html);

// 上架前檢查：會公開的檔案不能有內部資訊
const bad = [[/(?<![A-Za-z])(?!D:\\+範例)[A-Z]:\\{1,2}[\u4e00-\u9fff\w★●]{2}/, '磁碟路徑'], [/AIza[\w-]{30}|\bsk-[A-Za-z0-9]{20}|ghp_\w{20}/, '金鑰'], [/[A-Za-z0-9.+-]+@[a-z0-9-]+\.(?:com|tw|net)\b/, 'Email']];
const pre = path.join(dir, '../內部資料/presets.json'); // 有的話，用私有品牌庫的關鍵字檢查
const kw = fs.existsSync(pre) ? JSON.parse(fs.readFileSync(pre, 'utf8')).brands.flatMap(b => [b.name, ...b.keywords]) : [];
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.name === '.git' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const allow = new Set(['index.html', 'build.mjs', 'README.md', '.gitignore', '.nojekyll', 'LICENSE']);
let n = 0; const hit = m => { n++; console.error('✗ ' + m); };
for (const f of walk(dir)) {
  const rel = path.relative(dir, f).replace(/\\/g, '/'), t = fs.readFileSync(f, 'utf8');
  if (!allow.has(rel) && !/^src\/[\w-]+\.(js|css|svg)$/.test(rel)) { hit(`${rel} 不在公開清單內，請移走`); continue; }
  for (const [re, name] of bad) { const m = t.match(re); if (m) hit(`${rel} 含${name}：${m[0]}`); }
  for (const k of kw) if (t.includes(k)) hit(`${rel} 含內部關鍵字：${k}`);
}
if (n) process.exit(1);
console.log(`完成 index.html（${(html.length / 1024).toFixed(0)} KB），公開檢查通過`);
