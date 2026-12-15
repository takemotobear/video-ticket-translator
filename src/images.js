/* 工單裡的圖片：抓出來、對到分鏡；對不上的留給使用者指派。全部在瀏覽器內處理 */
const Images = (() => {
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };
const MAX = 80;
const attr = (tag, name) => (tag.match(new RegExp('\\b' + name + '="([^"]*)"')) || [])[1] || '';
const plain = x => Extract.stripHtml(x).replace(/\s+/g, ' ').trim();
const relsOf = (zip, part) => { const i = part.lastIndexOf('/'), x = zip.getText(part.slice(0, i) + '/_rels/' + part.slice(i + 1) + '.rels') || ''; return new Map([...x.matchAll(/<Relationship\b[^>]*>/g)].map(m => [attr(m[0], 'Id'), { t: attr(m[0], 'Target'), out: /TargetMode="External"/.test(m[0]) }])); };
const resolve = (part, t) => { if (t.startsWith('/')) return t.slice(1); const seg = part.split('/').slice(0, -1); for (const s of t.split('/')) if (s === '..') seg.pop(); else if (s !== '.') seg.push(s); return seg.join('/'); };
const REF = /(?:r:embed|r:link|<v:imagedata\b[^>]*?\br:id)="([^"]+)"/g;

async function office(ext, bytes, add, skip) {
  const zip = await Extract.openZip(bytes), seen = new Set();
  // 一個部件裡依出現順序抓圖，near(位置) 給出旁邊的文字
  async function part(name, near, from) {
    const xml = (zip.getText(name) || '').replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, ''), rels = relsOf(zip, name);
    for (const m of xml.matchAll(REF)) {
      const rel = rels.get(m[1]); if (!rel) continue;
      if (rel.out) { if (/\.(png|jpe?g|gif|bmp|webp)(\?|$)/i.test(rel.t)) skip('外部連結的圖片'); continue; }
      const path = resolve(name, rel.t), e = path.split('.').pop().toLowerCase();
      if (!/\/media\//.test(path) || e === 'svg') continue; // SVG 一定附一張點陣替代圖
      seen.add(path);
      if (!MIME[e]) { skip(e.toUpperCase() + ' 格式不支援'); continue; }
      const data = await zip.getBytes(path).catch(() => null);
      data ? add({ bytes: data, type: MIME[e], near: near(xml, m.index), from }) : skip('檔案內的圖片讀不出來');
    }
  }
  if (ext === 'docx') {
    await part('word/document.xml', (xml, i) => {
      const row = Math.max(xml.lastIndexOf('<w:tr>', i), xml.lastIndexOf('<w:tr ', i));
      const text = x => [...x.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(p => [...p[0].matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(t => t[1]).join('')).filter(Boolean);
      if (row > xml.lastIndexOf('</w:tr>', i)) { const end = xml.indexOf('</w:tr>', i); return text(xml.slice(row, end)).join(' | '); }
      const own = xml.indexOf('</w:p>', i);
      return text(xml.slice(Math.max(0, i - 4000), own + 6)).slice(-1)[0] || '';
    }, 'Word 文件');
  } else if (ext === 'pptx') {
    const slides = zip.names().filter(n => /^ppt\/slides\/slide\d+\.xml$/i.test(n)).sort((a, b) => parseInt(a.match(/(\d+)\.xml/)[1], 10) - parseInt(b.match(/(\d+)\.xml/)[1], 10));
    for (const n of slides) { const words = [...(zip.getText(n) || '').matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => m[1]).join(' '); await part(n, () => words, `第 ${n.match(/(\d+)\.xml/)[1]} 張投影片`); }
  } else {
    const book = await Extract.xlsx(bytes);
    for (const sh of book.sheets) {
      for (const rel of relsOf(zip, sh.path).values()) {
        if (!/drawing\d*\.xml$/i.test(rel.t)) continue;
        await part(resolve(sh.path, rel.t), (xml, i) => {
          const a = xml.slice(0, i), row = +((a.slice(a.lastIndexOf('<xdr:from>')).match(/<xdr:row>(\d+)<\/xdr:row>/) || [])[1] ?? -2) + 1;
          return Object.values(sh.rows.find(r => r.rowNum === row)?.cells || {}).join(' | ');
        }, `工作表「${sh.name}」`);
      }
    }
  }
  // 沒被上面抓到的內嵌圖（頁首、儲存格內嵌圖等）也列出來，不默默丟掉
  if (ext !== 'pptx') for (const path of zip.media()) {
    const e = path.split('.').pop().toLowerCase();
    if (seen.has(path) || e === 'svg') continue;
    if (!MIME[e]) { skip(e.toUpperCase() + ' 格式不支援'); continue; }
    const data = await zip.getBytes(path).catch(() => null); if (data) add({ bytes: data, type: MIME[e], near: '', from: '檔案內的圖片' });
  }
}

function html(text, add, skip) {
  const h = text.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '');
  for (const m of h.matchAll(/<img\b[^>]*>/gi)) {
    const src = (m[0].match(/\bsrc\s*=\s*["']([^"']+)["']/i) || [])[1] || '', d = src.match(/^data:(image\/(?:png|jpe?g|gif|bmp|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!d) { skip(/^data:image\/(?:png|jpe?g|gif|bmp|webp)\b/i.test(src) ? '圖片資料不完整' : /^data:/i.test(src) ? '不支援的圖片格式' : '外部連結或本機路徑的圖片'); continue; }
    let bytes; try { bytes = Uint8Array.from(atob(d[2].replace(/\s/g, '')), c => c.charCodeAt(0)); } catch { skip('圖片資料損壞'); continue; }
    const before = h.slice(0, m.index), row = before.lastIndexOf('<tr'), inRow = row > before.lastIndexOf('</tr>');
    const near = inRow ? plain(h.slice(row, h.indexOf('</tr>', m.index) + 5).replace(/<\/t[dh]>/gi, ' | ')) : plain(before.slice(-300).replace(/^[^<]*>/, '')).slice(-120);
    add({ bytes, type: d[1].toLowerCase(), near: near || (m[0].match(/\balt\s*=\s*["']([^"']*)["']/i) || [])[1] || '', from: 'HTML' });
  }
}

async function collect(fileName, bytes) {
  const ext = (fileName.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '', list = [], skipped = {};
  const skip = (why, n = 1) => { skipped[why] = (skipped[why] || 0) + n; };
  const add = p => (list.length < MAX ? list.push(p) : skip(`超過 ${MAX} 張上限`));
  try {
    if (['docx', 'pptx', 'xlsx'].includes(ext)) await office(ext, bytes, add, skip);
    else if (ext === 'pdf') { const r = await Extract.pdf(bytes); r.images.forEach(add); for (const [k, n] of Object.entries(r.imageSkips)) skip(k, n); }
    else if (ext === 'html' || ext === 'htm') html(Extract.decodeText(bytes), add, skip);
  } catch (e) { skip('圖片讀取失敗：' + e.message); }
  return { list, skipped };
}

const grams = t => new Set((String(t).match(/[\u3040-\u30ff\u4e00-\u9fff]+/g) || []).flatMap(w => [...w].slice(1).map((c, i) => w[i] + c)));
// 工單「分鏡圖」欄寫的檔名
const wanted = s => (s.assets || []).filter(a => a.tag === '分鏡圖' && a.label).map(a => a.label.toLowerCase());
const stem = n => String(n).toLowerCase().split(/[\\/]/).pop().replace(/\.(png|jpe?g|webp|gif|bmp)$/, '').trim();
// 另外加進來的圖片檔：先比對工單寫的檔名；沒寫的話，檔名就是鏡號（02.jpg、鏡2.png、shot_02.png）也算
function byName(shots, fileName, numbered = shots, videos = []) {
  const name = stem(fileName), hit = shots.find(s => wanted(s).some(w => stem(w) === name));
  if (hit) return hit;
  // 「匯出圖片包」多支影片時的檔名：V2_03.jpg＝第 2 支影片第 3 鏡
  const vk = name.match(/^v0*(\d{1,3})[\s_\-]+(?:鏡|shot|sc)?0*(\d{1,3})$/);
  if (vk) return videos[+vk[1] - 1]?.storyboard[+vk[2] - 1] || null;
  // 檔名就是鏡號（02.jpg、鏡2.png）：照位置放；那一鏡工單另外指定了檔名也一樣（圖片包匯出就是這樣命名）
  const n = name.match(/^(?:鏡號|鏡頭|分鏡|鏡|shot|sc)?[\s_\-]*0*(\d{1,3})$/);
  return (n && numbered[+n[1] - 1]) || null;
}
// 依旁邊文字找最像的一鏡：檔名 → 鏡號 → 時間碼 → 文字重疊；沒把握就回 null
function match(shots, near) {
  const t = String(near || '').trim(); if (!t) return null;
  const low = t.toLowerCase(), named = shots.filter(s => wanted(s).some(w => low.includes(w)));
  if (named.length === 1) return named[0];
  const n = t.match(/第\s*0*(\d{1,3})\s*[鏡格幕景]|(?:鏡號|鏡頭|分鏡|shot)\s*[#：:]?\s*0*(\d{1,3})/i) || t.match(/^#?0*(\d{1,2})\s*(?:[|｜、]|\.(?!\d)|$)/);
  const k = n && +(n[1] || n[2]);
  if (k && shots[k - 1]) return shots[k - 1];
  const flat = x => String(x).replace(/\s/g, '').replace(/[–—~～〜]/g, '-');
  const byTime = shots.filter(s => s.timecode && s.timecode.length > 3 && flat(t).includes(flat(s.timecode)));
  if (byTime.length === 1) return byTime[0];
  const g = grams(t), score = shots.map(s => { const own = grams([s.visual, s.subtitleText, s.voiceoverText].join(' ')); return [...g].filter(x => own.has(x)).length; });
  const best = Math.max(0, ...score), at = score.indexOf(best);
  return best >= 4 && score.every((x, i) => i === at || x <= best - 3) ? shots[at] : null;
}

const sig = b => b.length + ':' + b.subarray(0, 24).join() + ':' + b.subarray(b.length >> 1, (b.length >> 1) + 24).join();
// toJpeg：縮到長邊 1280、重新編碼
async function place(doc, found, toJpeg) {
  const stat = { got: 0, placed: 0, loose: 0, skipped: { ...found.skipped } };
  const shots = doc.videos.flatMap(v => v.storyboard), used = new Map();
  const bad = () => { stat.skipped['瀏覽器無法解碼'] = (stat.skipped['瀏覽器無法解碼'] || 0) + 1; };
  const encode = p => toJpeg(p.imageData || new Blob([p.bytes], { type: p.type }));
  // 解析器依版面已經對好的先放
  const mark = p => used.set(sig(p.bytes), (used.get(sig(p.bytes)) || 0) + 1);
  for (const s of shots) if (s.pic) try { s.image = await encode(s.pic); mark(s.pic); stat.got++; stat.placed++; } catch {}
  // 一鏡有好幾張圖：第一張放進分鏡，其餘放到「同一支影片」的未對應圖片，標明是哪一鏡的
  for (const v of doc.videos) for (const [i, s] of v.storyboard.entries()) {
    for (const p of s.morePics || []) try {
      const image = await encode(p); mark(p); stat.got++; stat.loose++;
      (v.extraImages ||= []).push({ image, from: `第 ${i + 1} 鏡 ${s.timecode} 的其他圖` });
    } catch { bad(); }
    delete s.morePics;
  }
  for (const p of found.list) {
    const key = p.bytes && sig(p.bytes);
    if (key && used.get(key)) { used.set(key, used.get(key) - 1); continue; }
    let img; try { img = await encode(p); } catch { bad(); continue; }
    stat.got++;
    const s = match(shots, p.near);
    if (s && !s.image) { s.image = img; stat.placed++; } else { (doc.videos[0].extraImages ||= []).push({ image: img, from: p.from || '' }); stat.loose++; }
  }
  // 已經直接放進分鏡的圖，不算在「超過上限」裡
  const cap = `超過 ${MAX} 張上限`, left = [...used.values()].reduce((a, n) => a + n, 0);
  if (stat.skipped[cap] && !(stat.skipped[cap] = Math.max(0, stat.skipped[cap] - left))) delete stat.skipped[cap];
  return stat;
}
return { collect, place, match, byName, MAX };
})();
