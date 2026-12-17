/* 介面 */
(() => {
const SHELL = document.documentElement.outerHTML; // 匯出單檔 HTML 時沿用本頁原始碼
const $ = s => document.querySelector(s);
// 深淺色：沒手動選過就跟系統；選的和系統一樣時清掉記錄，回到跟隨系統
const THEME = 'konjac-theme', sysDark = matchMedia('(prefers-color-scheme:dark)');
let themeSet = ''; try { themeSet = localStorage.getItem(THEME) || ''; } catch {}
const isDark = () => (themeSet ? themeSet === 'dark' : sysDark.matches);
const themeText = () => (isDark() ? '切換成淺色模式' : '切換成深色模式');
function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  const b = $('.thm'); if (b) { b.innerHTML = svg(isDark() ? ICON.sun : ICON.moon) + '<span>' + themeText() + '</span>'; b.title = themeText(); }
}
document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
sysDark.addEventListener('change', () => applyTheme());
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const S = { view: 'home', row: null, doc: null, vi: 0, page: 'overview', bv: 'card', edit: false, ro: false, nar: false, show: false, q: '', f: { proj: '', st: '', need: '', sort: 'recent' }, list: [], brands: [], words: [], fold: {}, lf: '', opts: {}, pk: '', rem: [], cfg: { lead: 1, notify: false, sound: true, dueDone: {}, dueHide: {} }, cm: null, cd: '' };

const VERSION = '1.16.1', UPDATED = '2026-12-17';
const KIND = { gameplay: '實機錄屏', ai: 'AI 生成', existing_video: '既有影片', shoot: '拍攝', graphic: '字卡 / 示意', endcard: '尾卡', mixed: '混合製作', tbd: '待確認' };
// 素材類型可自訂：自訂的直接存文字，顏色統一用 --k-custom
const kindKey = k => KIND[k] ? k : Object.keys(KIND).find(x => KIND[x] === k), kindName = k => KIND[k] || k || KIND.tbd, kindVar = k => `var(--k-${kindKey(k) || (k ? 'custom' : 'tbd')})`;
const kindList = cur => [...Object.entries(KIND), ...[...new Set([...(S.opts.sourceKind || []), ...S.doc.videos.flatMap(v => v.storyboard.map(s => s.sourceKind)), cur])].filter(k => k && !kindKey(k)).map(k => [k, k])];
const VO = { yes: '要旁白', partial: '部分要旁白', game_vo_only: '不配旁白，用角色原音', no: '不用旁白', tbd: '旁白待確認' };
const SUB = { yes: '要上字幕', partial: '部分上字幕', title_card_only: '只上字卡', localize_replace: '日文改繁中', no: '不上字幕', tbd: '字幕待確認' };
const SRC = { workorder: '工單指定', brand_preset: '自動帶入', missing: '待確認', confirmed: '已確認' };
const DL = { rating: '分級標章', copyright: '版權 CR', specs: '輸出尺寸', dueDate: '交付日期', logo: 'LOGO', endcard: '尾卡', frame: '影片框', resizeRule: 'Resize', cta: 'CTA', namingRule: '檔名規則' };
const voCls = a => a === 'tbd' ? 'bad' : a === 'yes' || a === 'partial' ? 'vo' : 'off';
const subCls = a => a === 'tbd' ? 'bad' : a === 'no' ? 'off' : 'sub';

/* ---------- 小工具 ---------- */
// 停留時間依字數，最長 5 秒；點一下立刻關閉
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); t.onclick = () => t.classList.remove('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), Math.min(5000, 900 + m.length * 90)); }
async function copy(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const x = document.createElement('textarea'); x.value = t; (document.querySelector('dialog[open]') || document.body).append(x); x.select(); document.execCommand('copy'); x.remove(); }
  toast('已複製');
}
function download(name, text, type) {
  const file = name.replace(/[\\/:*?"<>|\n]/g, '_');
  try {
    const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type }));
    a.href = u; a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    toast('已開始下載：' + file); return true;
  } catch (e) { toast('下載失敗：' + e.message); return false; }
}
const nice = t => String(t || '').replace(/^\d{8}_工單_/, '').replace(/_/g, ' ');
// 標題拆成主標＋副標：「主題｜標語」或「主題（說明）」
function split(t) { const i = t.lastIndexOf('｜'); if (i > 0) return [t.slice(0, i).trim(), t.slice(i + 1).trim()]; const m = t.match(/^(.{2,}?)（(.+)）$/); return m ? [m[1].trim(), m[2].trim()] : [t, '']; }
// 主專案與語系：使用者設定優先，沒設定就從工單的遊戲名稱推測
const LRE = [['繁中', /繁|台版|台灣/], ['日文', /日本|日版|日文/], ['簡中', /簡體|簡中/], ['韓文', /韓/], ['英文', /英文|歐美/]];
function proj(o) {
  const g = o.game ?? o.gameName ?? '', t = o.title ?? o.batchTitle ?? '';
  const name = o.proj || o.project || (/未標註/.test(g) ? '' : g.replace(/繁體中文|繁體|簡體|日本|日版|台版|韓版/g, '').replace(/[《》]/g, ' ').replace(/\s+/g, ' ').trim()) || '未分類';
  const lang = o.lang || (LRE.find(x => x[1].test(g)) || LRE.find(x => x[1].test(t)) || ['其他'])[0];
  return { name, lang };
}
// 專案 → 語系 → 工單
function tree(list) {
  const m = new Map();
  for (const r of [...list].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.at - a.at)) { const { name, lang } = proj(r); if (!m.has(name)) m.set(name, new Map()); const g = m.get(name); g.set(lang, [...(g.get(lang) || []), r]); }
  for (const [k, g] of m) m.set(k, new Map([...g].sort((a, b) => Safe.LANGS.indexOf(a[0]) - Safe.LANGS.indexOf(b[0]))));
  return m;
}
// 語系是從標題推測的，拆分或整併會換標題，所以先把原本的語系寫進新工單
const keepLang = rows => rows.map(r => proj(r).lang).find(x => x !== '其他') || '';
const shortName = r => { const p = proj(r).name; return nice(r.title).split(p).join('').replace(/^\s*(?:繁體|日本|簡體)\s*/, '').replace(/^[\s｜|・\-]+/, '').trim() || nice(r.title); };
const V = () => S.doc.videos[S.vi];
const todo = v => Safe.FIELDS.filter(k => ['missing', 'brand_preset'].includes(v.delivery[k].source));
// 一支影片的待確認總數：交付規格＋匯入時沒判讀到、還沒處理的原文
const pending = v => todo(v).length + (v.unparsed?.length || 0);
function secs(tc) {
  const p = String(tc).match(/(?:\d+:)?\d+(?:\.\d+)?/g);
  if (!p || p.length < 2) return null;
  const n = x => x.split(':').reduce((a, b) => a * 60 + +b, 0), a = n(p[0]), b = n(p[1]);
  return b > a ? [a, b] : null;
}
function weights(sb) { const t = sb.map(s => secs(s.timecode)); return t.every(Boolean) ? t.map(x => x[1] - x[0]) : sb.map(() => 1); }
function ratios(s) {
  return [['16:9', 64, 36, /16\s*[:：]\s*9|1920\s*[×xX*]\s*1080/], ['9:16', 36, 64, /(?<!\d)9\s*[:：]\s*16|1080\s*[×xX*]\s*1920/], ['1:1', 48, 48, /(?<!\d)1\s*[:：]\s*1(?!\d)|1080\s*[×xX*]\s*1080/], ['4:5', 46, 57, /(?<!\d)4\s*[:：]\s*5(?!\d)|1200\s*[×xX*]\s*1500|1080\s*[×xX*]\s*1350/]].filter(r => r[3].test(s || ''));
}
function shortDur(s) { const t = String(s || '').match(/\d+\s*分(?:鐘)?(?:\s*\d+\s*秒)?/); if (t) return t[0].replace(/\s/g, ''); const m = String(s || '').match(/\d+(?:\.\d+)?(?:\s*[～~\-–]\s*\d+)?\s*秒(?:\s*[＋+]\s*\d+\s*秒)?/); return m ? m[0].replace(/[～~]/, '–').replace(/\s/g, '') : (/未標/.test(s) || !s ? '待確認' : s.slice(0, 12)); }
// 工單自相矛盾就直接提醒
function conflicts(v) {
  const a = v.audioSubtitle, any = k => v.storyboard.some(s => s[k].trim()), o = [];
  if (['yes', 'partial'].includes(a.needsVoiceover) && !any('voiceoverText')) o.push('工單說要旁白，但分鏡裡沒有旁白稿，請向發單方確認。');
  if (['no', 'game_vo_only'].includes(a.needsVoiceover) && any('voiceoverText')) o.push('工單說不用旁白，但分鏡裡有旁白文字，請向發單方確認。');
  if (a.needsSubtitle === 'no' && any('subtitleText')) o.push('工單說不上字幕，但分鏡裡有字幕文字，請向發單方確認。');
  return o;
}

/* ---------- 編輯欄位 ---------- */
let PRINT = false;
const chap = k => k.startsWith('shot') ? 'board' : k;
const lk = (v, ...ks) => !S.ro && ks.some(k => v.locks?.[k]);
const editing = () => S.edit && !S.ro && !PRINT && !lk(V(), chap(S.page));
// 同一段文字會出現在兩頁（旁白、素材），任一頁鎖定就不能改
function pathLocked(p) {
  const m = p.match(/^videos\.(\d+)\.(.+)$/); if (!m) return S.doc.videos.some(v => lk(v, 'overview'));
  const r = m[2], ks = /^storyboard\.\d+\.(voiceoverText|subtitleText|audioCue)$/.test(r) ? ['board', 'sound'] : /^storyboard\.\d+\.assets/.test(r) ? ['board', 'assets'] : /^storyboard/.test(r) ? ['board'] : /^audioSubtitle/.test(r) ? ['sound'] : /^delivery/.test(r) ? ['delivery'] : /^localizeTable/.test(r) ? ['localize'] : ['overview'];
  return lk(S.doc.videos[m[1]], ...ks);
}
const lines = (path, list) => `<textarea class="in" data-path="${path}" placeholder="一行一項"${pathLocked(path) ? ' disabled' : ''}>${esc(list.join('\n'))}</textarea>`;
// 表格裡的輸入欄沒有可見標籤，給讀螢幕軟體用的名稱（例：第 2 鏡 旁白）
const TXN = { code: '影片編號', title: '標題', summary: '摘要', duration: '片長', category: '類別', text: '內容', source: '原文', target: '譯文', note: '說明', segment: '段落', timecode: '時間碼', timeRange: '素材時間碼', visual: '畫面內容', voiceoverText: '旁白', subtitleText: '字幕 / 字卡', audioCue: '音效 / BGM', specialNote: '特別注意', voiceoverDetail: '旁白說明', subtitleDetail: '字幕說明', bgmSfxNote: '音效 / BGM 說明', giftCodes: '禮包碼', label: '素材名稱', path: '檔案路徑', firstFrame: '首幀提示詞', img2vid: '圖生影片提示詞' };
const txName = path => { const p = path.split('.'), k = p[p.length - 1], i = p.indexOf('storyboard'); return (i < 0 ? '' : `第 ${+p[i + 1] + 1} 鏡 `) + (k === 'value' ? DL[p[p.length - 2]] : TXN[k] || '內容'); };
const tx = (path, val, o = {}) => editing() && !pathLocked(path) ? (o.one ? `<input class="in" data-path="${path}" aria-label="${txName(path)}" value="${esc(val)}" placeholder="${esc(o.ph || '')}">` : `<textarea class="in" data-path="${path}" aria-label="${txName(path)}" placeholder="${esc(o.ph || '')}">${esc(val)}</textarea>`) : esc(val || o.empty || '');
let selN = 0;
const sel = (path, val, map) => dd('sd' + selN++, val, Object.entries(map), { path, fixed: 1, rr: 1 });
const btn = (act, label, cls = '', arg = '') => `<button type="button" class="btn ${cls}" data-act="${act}"${arg !== '' ? ` data-arg="${esc(arg)}"` : ''}>${label}</button>`;

/* ---------- 頁面 ---------- */
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/>',
  overview: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  board: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M3 15h18M9 4v5M15 4v5M9 15v5M15 15v5"/>',
  sound: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  assets: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  delivery: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  shot: '<rect x="3" y="5" width="18" height="14" rx="3"/>',
  card: '<rect x="3" y="4" width="8" height="7" rx="2"/><rect x="13" y="4" width="8" height="7" rx="2"/><rect x="3" y="14" width="8" height="7" rx="2"/><rect x="13" y="14" width="8" height="7" rx="2"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9.5h18M3 15h18M9 9.5V20"/>',
  side: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15H4V6a2 2 0 0 1 2-2h9v1"/>',
  pen: '<path d="M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>',
  lib: '<path d="M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4"/>',
  up: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21a2 2 0 0 0 4 0"/>',
  localize: '<path d="M4 6h10M9 4v2c0 5-3 8-5 9M6 10c1 3 4 5 7 6M13 20l4-9 4 9M14.5 17h5"/>'
};
const ARROW = { '-1': svg('<path d="M15 5l-7 7 7 7"/>'), 1: svg('<path d="M9 5l7 7-7 7"/>') };
const isShot = k => k.startsWith('shot');
const inBoard = () => chap(S.page) === 'board';
const chapters = v => pages(v).filter(p => !isShot(p[0]));
const badge = (v, k) => `<span class="tic">${svg(ICON[k])}</span>`;
const DESC = { cal: '工單交期會自動放進日曆，也可以自己新增提醒；到期、逾期的項目會列在「待處理」，「日曆與提醒」按鈕上也會顯示數量。', board: '依鏡號看每一鏡的畫面、旁白與字幕，可切換表格、卡片、單格。', sound: '整理旁白與字幕稿，確認要不要配音、上字，可一鍵複製。', assets: '這支影片會用到的素材，以及每一鏡用了哪些。', delivery: '交付規格與待確認項目：尺寸、分級、CR、LOGO、尾卡等。', localize: '原文與譯文對照，標出位置與備註。' };
const fld = (label, html, o = {}) => o.grp ? `<div class="fl ${o.c || ''}" role="group" aria-label="${label}"><span>${label}</span>${html}</div>` : `<label class="fl ${o.c || ''}"><span>${label}</span>${html}</label>`;
const DEFOPT = { productionType: ['實機錄屏剪輯', 'AI 生成影片', 'KOL 素材剪輯', '字卡 / 示意', '混合製作', '待確認'], priority: ['一般', '優先', '急件'] };
const optList = (key, cur) => [...new Set([...DEFOPT[key], ...(S.opts[key] || []), ...S.doc.videos.map(x => x[key]), cur])].filter(Boolean);
const dd = (id, cur, list, o = {}) => { const L = list.map(x => Array.isArray(x) ? x : [x, x]), on = L.find(x => x[0] === cur); return `<div class="dd"><input type="hidden" id="${id}" value="${esc(cur)}"${o.lib ? ` data-lib="${o.lib}"` : ''}${o.path ? ` data-path="${o.path}"` : ''}${o.rr ? ' data-rr="1"' : ''}${o.tp ? ` data-tp="${o.tp}"` : ''}${o.grade ? ' data-grade="1"' : ''}${o.assign !== undefined ? ` data-assign="${o.assign}"` : ''}><button type="button" class="in ddb" data-act="ddOpen" aria-haspopup="listbox" aria-expanded="false"><span>${esc(on ? on[1] : cur) || '請選擇'}</span>${svg('<path d="M6 9l6 6 6-6"/>')}</button><ul class="ddl" role="listbox" hidden>${L.map(([k, l]) => `<li role="option" tabindex="0" data-act="ddPick" data-arg="${esc(k)}" aria-selected="${k === cur}">${esc(l)}</li>`).join('')}${o.fixed ? '' : `<li role="option" tabindex="0" class="nw" data-act="ddPick" data-arg="">＋ 新增${o.what || '選項'}…</li>`}</ul></div>${o.fixed ? '' : `<input class="in np" id="${id}n" placeholder="輸入新的${o.what || '選項'}"${o.path ? ` data-path="${o.path}" data-opt="${o.opt}"` : ''} hidden>`}`; };
const hlMode = t => esc(t).replace(/(滿版|滿屏|全版|滿幅|填滿)|(套框|影片框|加框)/g, (m, a) => `<mark class="mk ${a ? 'full' : 'inset'}" title="${a ? '滿版' : '套框'}">${m}</mark>`);
const hd = (v, k, title, small, acts) => `<div class="hd"><div class="ht"><h2>${badge(v, k)}${title}${small ? `<small>${small}</small>` : ''}</h2><p class="pd">${DESC[k]}</p></div><div class="acts">${acts}</div></div>`;
// 分鏡比例：手動 > 工單明寫為主 / 只出 > 工單只有一種尺寸 > 預設 16:9
function ratioOf(v) {
  if (v.ratio) return [v.ratio, '手動設定'];
  const t = v.delivery.specs.source === 'brand_preset' ? '' : v.delivery.specs.value;
  const R = '(16\\s*[:：]\\s*9|9\\s*[:：]\\s*16|1\\s*[:：]\\s*1|4\\s*[:：]\\s*5|直式|直版|橫式|橫版)';
  const m = t.match(new RegExp('(?:以|主要為|主要)\\s*' + R + '[^，。；\\n]{0,4}(?:為主|製作)')) || t.match(new RegExp('(?:只|僅)(?:出|做|要|需要|需)?\\s*' + R));
  if (m) return [/直/.test(m[1]) ? '9:16' : /橫/.test(m[1]) ? '16:9' : m[1].replace(/\s/g, '').replace('：', ':'), '依工單指定'];
  const r = ratios(t);
  return r.length === 1 ? [r[0][0], '依工單尺寸'] : ['16:9', '預設'];
}
function ratioBar(v) {
  const [r, why] = ratioOf(v);
  return S.ro || PRINT || S.show || lk(v, 'board') ? '' : `<div class="seg ratio" title="分鏡比例（${why}）">${[['16:9', 16, 9], ['9:16', 8, 14], ['1:1', 12, 12], ['4:5', 10, 13]].map(x => `<button type="button" class="${x[0] === r ? 'on' : ''}" aria-pressed="${x[0] === r}" data-act="ratio" data-arg="${x[0]}"><i style="width:${x[1]}px;height:${x[2]}px"></i>${x[0]}</button>`).join('')}</div>`;
}
function viewBar(v) {
  const cur = isShot(S.page) ? 'shot' : S.bv;
  return PRINT || !v.storyboard.length ? '' : `<div class="seg" role="group" aria-label="瀏覽方式">${[['table', '表格'], ['card', '卡片'], ['shot', '單格']].map(x => `<button type="button" class="${x[0] === cur ? 'on' : ''}" aria-pressed="${x[0] === cur}" data-act="view" data-arg="${x[0]}">${svg(ICON[x[0]])}${x[1]}</button>`).join('')}</div>`;
}
const bar2 = (v, ratio, x = '') => { const h = viewBar(v) + (ratio ? ratioBar(v) : '') + x; return h ? `<div class="bar2">${h}</div>` : ''; };
function tools(v, k) {
  if (S.ro || PRINT || S.show) return '';
  const L = lk(v, k);
  return `<span class="tools">${L ? '' : `<button type="button" class="btn" data-act="undo" title="復原上一步（Ctrl+Z）"${H.stack.length || H.t ? '' : ' disabled'}>復原</button>${btn('versions', '版本紀錄')}`}${L ? '' : btn('edit', S.edit ? '完成編輯' : svg(ICON.pen) + '編輯', S.edit ? 'on' : '')}<button type="button" class="btn${L ? ' locked' : ''}" data-act="lock" aria-pressed="${L}" title="${L ? '點一下解除鎖定' : '鎖定這一頁，避免誤改'}">${svg(ICON[L ? 'lock' : 'unlock'])}${L ? '已鎖定' : '鎖定'}</button></span>`;
}
function pages(v) {
  return [['overview', '總覽'], ['board', '分鏡'], ...v.storyboard.map((s, i) => ['shot:' + i, pad(i + 1)]), ['sound', '旁白字幕'], ['assets', '素材'], ['delivery', '交付'], ...(v.localizeTable.length ? [['localize', v.localizeTitle || '日繁對照']] : [])];
}
// 時間碼拆成起、訖兩段，窄欄位時各占一行
// 時間碼一律顯示成 MM:SS - MM:SS（只改顯示，資料保留工單原字串；看不懂的寫法照原樣）
const mmss = n => { const m = Math.floor(n / 60), s = +(n - m * 60).toFixed(2); return pad(m) + ':' + (s < 10 ? '0' : '') + s; };
function fmtTc(t) {
  const raw = String(t ?? '').trim(), U = '(\\d+(?::\\d{1,2}){0,2}(?:\\.\\d+)?)\\s*(s|秒)?';
  const m = raw.match(new RegExp('^' + U + '(?:\\s*(?:[–—~～〜-]|到|至)\\s*' + U + ')?$', 'i'));
  if (!m || (!m[3] && !m[2] && !m[1].includes(':'))) return raw;
  return [m[1], m[3]].filter(Boolean).map(x => mmss(x.split(':').reduce((a, b) => a * 60 + +b, 0))).join(' - ');
}
const tc1 = t => t ? `<span class="tc1 num">${esc(fmtTc(t))}</span>` : '';
// 能不能拖拉排序：只在編輯模式，鎖定時不行
const canSort = (v, page) => editing() && !S.show && !lk(v, 'board', page);
const grip = i => `<button type="button" class="grip" data-act="noop" data-grip="${i}" aria-label="調整第 ${i + 1} 鏡順序：拖拉，或按方向鍵" title="按住拖拉，或用方向鍵調整順序">${svg('<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/>')}</button>`;
function timeline(v) {
  const w = weights(v.storyboard), kinds = [...new Set(v.storyboard.map(s => s.sourceKind))];
  const lane = fn => `<div class="lane">${v.storyboard.map((s, i) => fn(s, i, `flex:${w[i]} 1 0`)).join('')}</div>`;
  if (!w.length) return '';
  return `<div><h3 class="h3">剪輯時間軸</h3><div class="tl">
    <span>畫面</span>${lane((s, i, f) => `<button class="clip" style="${f};--k:${kindVar(s.sourceKind)}" data-act="go" data-arg="shot:${i}" title="${esc(s.segment + ' ' + fmtTc(s.timecode))}"><b class="num">${pad(i + 1)}</b></button>`)}
    <span class="v">旁白</span>${lane((s, i, f) => `<i class="${s.voiceoverText.trim() ? 'v' : ''}" style="${f}"></i>`)}
    <span class="s">字幕 / 字卡</span>${lane((s, i, f) => `<i class="${s.subtitleText.trim() ? 's' : ''}" style="${f}"></i>`)}
  </div><div class="legend">${kinds.map(k => `<span><i style="--k:${kindVar(k)}"></i>${esc(kindName(k))}</span>`).join('')}${v.storyboard.every(s => secs(s.timecode)) ? '' : '<span>工單沒寫完整秒數，各鏡以等長顯示</span>'}</div></div>`;
}
const turn = (d, off, label) => `<button type="button" class="round" data-act="step" data-arg="${d}" aria-label="${label}" title="${label}"${off ? ' disabled' : ''}>${ARROW[d]}</button>`;
function shotNav(v, cur) {
  const last = v.storyboard.length - 1;
  return S.show || PRINT ? '' : `<nav class="shots" aria-label="鏡號">${turn(-1, cur < 1, '上一鏡')}<div class="strip">${v.storyboard.map((s, i) => `<button class="num ${i === cur ? 'on' : ''}" style="--k:${kindVar(s.sourceKind)}" data-act="go" data-arg="shot:${i}">${pad(i + 1)}</button>`).join('')}</div>${turn(1, cur >= last, '下一鏡')}</nav>`;
}
// 每一行沒判讀到的原因，匯入結果和工單頁共用。dup＝內容真的已經在某一鏡或某個欄位裡（標錯會讓人刪掉還沒處理的原文）
function unreadInfo(doc, v) {
  const flat = t => String(t).toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  const strings = o => { const all = []; JSON.stringify(o, (k, x) => { if (typeof x === 'string' && k !== 'image') all.push(x); return x; }); return all.map(flat); };
  // 摘要與旁白說明常是整段原文的複本，不能拿來當「已經填進欄位」的證據
  const have = [...strings({ ...v, unparsed: [], extraImages: [], summary: '', audioSubtitle: {} }), ...(doc.meta.sharedNotes || []).map(flat)];
  const shots = v.storyboard.map(strings);
  return (v.unparsed || []).map(t => {
    const { no, time, parts } = Parser.readLine(t), enough = parts.join('').length >= 4;
    const at = enough ? shots.findIndex((h, i) => (!no || no === i + 1) && parts.every(p => h.some(x => x.includes(p)))) : -1;
    const dup = at >= 0 || (enough && !no && !time && parts.every(p => have.some(h => h.includes(p))));
    const filled = no && v.storyboard[no - 1] && (v.storyboard[no - 1].visual || v.storyboard[no - 1].timecode);
    const why = at >= 0 ? `疑似重複：和第 ${at + 1} 鏡相同`
      : dup ? '疑似重複：內容已在其他欄位'
      : filled ? `寫的是第 ${no} 鏡，但那一鏡已有內容，這行沒有併進去`
      : no ? `寫了第 ${no} 鏡，但其餘內容認不出該放哪一欄`
      : time ? '有時間碼，但認不出是哪一鏡、哪一欄'
      : /^[\[【]?\s*(旁白|口播|配音|字幕|字卡|音效|BGM|畫面)\s*[\]】：:]/i.test(t) ? '沒寫是哪一鏡'
      : /聯絡|電話|信箱|窗口|@/.test(t) ? '沒有對應的欄位' : '沒有鏡號、時間碼或認得的欄名';
    return { t, dup, why };
  });
}
// 匯入時沒判讀到的原文：逐行忽略或加到備註，也能整批清除
function unreadHtml(v) {
  const list = v.unparsed || []; if (!list.length) return '';
  const view = !S.ro && !S.show && !PRINT, can = view && !lk(v, 'overview'), info = view ? unreadInfo(S.doc, v) : [], n = info.filter(x => x.dup).length;
  const bar = can ? `<div class="unb"><span class="sm mute">不需要的按「忽略」，內容要留著按「加到備註」。</span>${n ? btn('unSeen', `清除疑似重複的 ${n} 行`, 'xs') : ''}${btn('unAll', '全部清除', 'xs bad')}</div>` : lk(v, 'overview') ? '<p class="sm mute">總覽已鎖定，解除鎖定後可以處理這些項目。</p>' : '';
  const ai = view ? `<div class="unb"><span class="sm mute">沒讀到的很多？先請 AI 整理，再重新匯入。舊版匯入的工單不會自動重新判讀，要重新匯入原檔才會套用新規則。</span>${btn('aiPrompt', '複製 AI 整理提示詞', 'xs')}${btn('aiPromptHtml', '複製 HTML 版提示詞', 'xs')}</div>` : '';
  return `<details class="more unr"${S.unOpen || PRINT ? ' open' : ''}><summary>待確認：匯入時有 ${list.length} 行原文沒判讀到</summary>${bar}${ai}<ul class="sm">${list.map((x, i) => `<li><span>${esc(x)}${info[i] ? `<small class="${info[i].dup ? 'dup' : 'mute'}">${esc(info[i].why)}</small>` : ''}</span>${can ? `<span class="b">${btn('unNote', '加到備註', 'xs', i)}${btn('unSkip', '忽略', 'xs', i)}</span>` : ''}</li>`).join('')}</ul></details>`;
}
async function unDrop(pick, title) {
  const v = V();
  if (!await ask(title, '清除後不再列入待確認。清除前的內容會存一份到「版本紀錄」，需要時可以還原。', '清除')) return;
  if (!S.row.demo) await addVersion(S.row.id, pack(S.doc), '清除未判讀清單前');
  v.unparsed = v.unparsed.filter((x, i) => !pick(i)); S.unOpen = true; dirty(); render(true);
}
document.addEventListener('toggle', e => { if (e.target.matches?.('details.unr')) S.unOpen = e.target.open; }, true);
// 首頁的 AI 整理說明預設收起，記住使用者上次開或關
function aipOpen() { try { return localStorage.getItem('konjac-aip') === '1'; } catch { return false; } }
document.addEventListener('toggle', e => { if (e.target.matches?.('details.aip')) try { localStorage.setItem('konjac-aip', e.target.open ? '1' : '0'); } catch {} }, true);
const P = {
  overview(v, b) {
    const a = v.audioSubtitle, d = v.delivery, n = todo(v), r = ratios(d.specs.value), m = S.doc.meta;
    const [h1, h2] = split(v.title), sum = (v.summary.startsWith(v.title) ? v.summary.slice(v.title.length) : v.summary).replace(/^[\s｜|，]+/, '');
    const crit = [...conflicts(v).map(t => ({ category: '請確認', text: t })), ...(editing() ? [] : v.complianceAlerts.filter(x => x.level === 'critical'))];
    const groups = [['提醒事項', v.complianceAlerts.filter(x => x.level !== 'critical').map(x => `${x.category}：${x.text}`)], ['特殊需求', v.specialRequirements], ['備註', v.notes.filter(x => !v.complianceAlerts.some(y => x.includes(y.text)))], ['整份工單共通規格', m.sharedNotes.map(x => x.replace(/^・/, ''))]].filter(g => g[1].length);
    return `<section class="page ov">
      <div class="hd"><div style="flex:1;min-width:min(280px,100%)">${editing() ? `<h1>${badge(v, 'overview')}<span>編輯總覽</span></h1><p class="pd">改好後按右上角「完成編輯」。標題、編號、類型、優先順序都可以改。</p><div class="fg g3">${fld('影片編號', tx(b + 'code', v.code, { one: 1, ph: '例如：01' }))}${fld('製作類型', dd('ptype', v.productionType, optList('productionType', v.productionType), { path: b + 'productionType', opt: 'productionType', what: '類型' }), { grp: 1 })}${fld('優先順序', dd('prio', v.priority, optList('priority', v.priority), { path: b + 'priority', opt: 'priority', what: '優先順序' }), { grp: 1 })}</div>${fld('標題', tx(b + 'title', v.title, { one: 1, ph: '例如：主題｜標語' }))}${fld('摘要', tx(b + 'summary', v.summary, { ph: '一句話說明這支影片' }))}` : `<h1>${badge(v, 'overview')}<span>${esc(h1)}${h2 ? `<small>${esc(h2)}</small>` : ''}</span></h1><p class="ey">${v.priority !== '一般' ? `<span class="chip prio">${esc(v.priority)}</span>` : ''}${[v.code && '編號 ' + v.code, v.productionType !== '待確認' && v.productionType].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</p>${sum ? `<p class="lead">${esc(sum)}</p>` : ''}`}</div><div class="acts">${tools(v, 'overview')}</div></div>
      ${crit.length || n.length ? `<div class="two${crit.length && n.length ? '' : ' one'}">
        ${crit.length ? `<div class="alerts"><h3>開工前必看</h3><ul>${crit.map(x => `<li class="critical"><b>${esc(x.category)}</b>：${esc(x.text)}</li>`).join('')}</ul></div>` : ''}
        ${n.length ? `<div class="alerts"><h3>交付還有 ${n.length} 項待確認</h3><p>${n.map(k => `<span class="chip ${d[k].source}">${DL[k]}</span>`).join(' ')}</p><div>${btn('go', '前往確認', 'xs', 'delivery')}</div></div>` : ''}
      </div>` : ''}
      <div class="facts">
        <button class="fact ${voCls(a.needsVoiceover)}" data-act="go" data-arg="sound"><span>旁白</span><b>${VO[a.needsVoiceover]}</b></button>
        <button class="fact ${subCls(a.needsSubtitle)}" data-act="go" data-arg="sound"><span>字幕 / 字卡</span><b>${SUB[a.needsSubtitle]}</b></button>
        <div class="fact"><span>片長</span>${editing() ? tx(b + 'duration', v.duration, { one: 1 }) : `<b class="num" title="${esc(v.duration)}">${esc(shortDur(v.duration))}</b>`}</div>
        <button class="fact ${r.length ? '' : 'bad'}" data-act="go" data-arg="delivery"><span>尺寸</span><b class="num">${r.length ? r.map(x => x[0]).join('、') : '待確認'}</b></button>
        <button class="fact ${d.dueDate.value ? '' : 'bad'}" data-act="go" data-arg="delivery"><span>交付日期</span><b class="num">${esc(dueText(d.dueDate.value) || '待確認')}</b></button>
      </div>
      ${timeline(v)}
      ${editing() ? `<div class="nts"><div class="nt"><h3>提醒事項</h3>${v.complianceAlerts.map((x, i) => `<div class="al">${fld('類別', tx(b + `complianceAlerts.${i}.category`, x.category, { one: 1, ph: '例如：版權' }))}${fld('內容', tx(b + `complianceAlerts.${i}.text`, x.text, { ph: '提醒內容' }))}${btn('rmAlert', '移除', 'xs bad', i)}</div>`).join('')}<div>${btn('addAlert', '新增提醒', 'xs')}</div></div>
        <label class="nt"><h3>特殊需求</h3>${lines(b + 'specialRequirements', v.specialRequirements)}</label><label class="nt"><h3>備註</h3>${lines(b + 'notes', v.notes)}</label><label class="nt"><h3>整份工單共通規格</h3>${lines('meta.sharedNotes', m.sharedNotes)}</label></div>` : ''}
      ${m.warnings.length ? `<p class="mute sm">${m.warnings.map(esc).join('<br>')}</p>` : ''}
      ${unreadHtml(v)}
      ${groups.length && !editing() ? `<div><h3 class="h3">注意事項與備註</h3><div class="nts">${groups.map(g => `<div class="nt"><h3>${g[0]}</h3><ul>${g[1].map(x => `<li class="pre">${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div></div>` : ''}
    </section>`;
  },
  board(v, b) {
    if (S.bv === 'table' && !PRINT) return boardTable(v, b);
    const [r] = ratioOf(v), ar = `aspect-ratio:${r.replace(':', '/')}`, ed = editing();
    return `<section class="page">${hd(v, 'board', '分鏡', `共 ${v.storyboard.length} 鏡`, tools(v, 'board'))}${bar2(v, 1, (ed ? btn('addShot', '新增一鏡', 'xs') : '') + (canSort(v, 'board') ? '<span class="sm mute">按住卡片左上角的點點拖拉，可調整順序</span>' : ''))}
      <div class="grid${r === '16:9' ? '' : ' tall'}">${v.storyboard.map((s, i) => `<article class="card" style="--k:${kindVar(s.sourceKind)}" data-act="go" data-arg="shot:${i}" data-img="${i}" data-sort="${i}" tabindex="0" aria-label="第 ${i + 1} 鏡 ${esc(s.segment)}，按 Enter 開啟">
        <div class="th">${canSort(v, 'board') ? grip(i) : ''}<b class="num">${pad(i + 1)}</b></div>
        <div class="tm">${tc1(s.timecode)}<span>${esc(s.segment)}</span></div>
        <div class="mid"><div class="thumb" style="${ar}">${s.image ? `<img src="${s.image}" alt="第 ${i + 1} 鏡參考圖">` : '<span class="noimg">尚無分鏡圖</span>'}</div>
        <div class="bd"><p class="vis pre">${esc(s.visual || '（沒有畫面說明）')}</p>${ln(s)}</div></div>
        <div class="ft"><span>${esc(kindName(s.sourceKind))}</span><span>本鏡素材 ${esc(s.assets.map(a => a.assetId).join('、') || '未指定')}</span></div></article>`).join('')}</div></section>`;
  },
  shot(v, b, i) {
    const s = v.storyboard[i], p = b + `storyboard.${i}.`, ed = editing(), edA = ed && !lk(v, 'assets'), canPic = !S.ro && !S.show && !PRINT && !lk(v, 'board'), [r] = ratioOf(v);
    const blk = (c, label, key, none) => s[key].trim() || ed ? `<div class="blk ${c}"><span>${label}</span><div class="t pre">${tx(p + key, s[key])}</div></div>` : none ? `<div class="blk off"><span>${none}</span></div>` : '';
    return `<section class="page">${hd(v, 'board', '分鏡', `共 ${v.storyboard.length} 鏡`, tools(v, 'board'))}${bar2(v, 1, ed ? btn('delShot', '刪除這鏡', 'xs bad', i) : '')}
      <div class="cap"><div class="nl">${canSort(v, 'board') ? `<span class="mvs" title="單格檢視用這兩顆按鈕調整順序">${btn('moveShot', '往前移', 'xs', i + ',-1')}${btn('moveShot', '往後移', 'xs', i + ',1')}</span>` : ''}<b class="no num">第 ${i + 1} 鏡</b></div>${ed ? `<div class="fg g3">${fld('時間（開始 - 結束）', tx(p + 'timecode', fmtTc(s.timecode), { one: 1, ph: '00:00 - 00:03' }))}${fld('段落', tx(p + 'segment', s.segment, { one: 1, ph: '例如：開場' }))}${fld('素材類型', dd('sd' + selN++, s.sourceKind, kindList(s.sourceKind), { path: p + 'sourceKind', rr: 1, opt: 'sourceKind', what: '素材類型' }))}</div>` : `${s.timecode ? `<div class="nl">${tc1(s.timecode)}</div>` : ''}<h3>${esc(s.segment)}</h3><span class="chip" style="background:${kindVar(s.sourceKind)};color:var(--ink)">${esc(kindName(s.sourceKind))}</span>`}</div>
      <div class="shot${r === '16:9' ? '' : ' tall'}" style="--r:${r.replace(':', '/')}"><div class="l">
        <div class="frame" style="--k:${kindVar(s.sourceKind)};aspect-ratio:${r.replace(':', '/')}" data-img="${i}">${s.image ? `<img src="${s.image}" alt="第 ${i + 1} 鏡參考圖">` : '<span class="noimg">尚無分鏡圖</span>'}${canPic ? `<div class="io">${s.image ? btn('rmImg', '移除圖片', 'xs', i) : ''}${btn('pickImg', s.image ? '換圖片' : '加參考圖', 'xs', i)}</div>` : ''}</div>
      </div><div class="r">
        ${blk('n', '特別注意', 'specialNote')}
        <div class="blk vz"><span>畫面敘述</span><div class="t pre">${tx(p + 'visual', s.visual, { ph: '畫面內容', empty: '（沒有畫面說明）' })}</div></div>
        ${s.aiPrompt.firstFrame || s.aiPrompt.img2vid ? `<details class="more ai"${PRINT ? ' open' : ''}><summary>AI 生成指令</summary>${[['首幀圖', 'firstFrame'], ['圖生影片', 'img2vid']].filter(x => s.aiPrompt[x[1]]).map(x => `<p style="margin-top:8px"><b>${x[0]}</b> ${btn('copy', '複製', 'xs', s.aiPrompt[x[1]])}<br><span class="pre">${esc(s.aiPrompt[x[1]])}</span></p>`).join('')}</details>` : ''}
        ${blk('v', '旁白', 'voiceoverText', '這鏡沒有旁白')}${blk('s', '字幕 / 字卡', 'subtitleText', '這鏡不上字')}${blk('', '音效 / BGM', 'audioCue')}
        <div class="as"><b class="sm">本鏡素材</b>${s.assets.map((a, j) => edA ? `<div class="a1 ae">${fld('素材名稱', tx(p + `assets.${j}.label`, a.label, { one: 1, ph: '例如：角色立繪' }))}${fld('時間碼', tx(p + `assets.${j}.timeRange`, a.timeRange, { one: 1, ph: '例如：00:10–00:15' }))}${fld('檔案路徑', tx(p + `assets.${j}.path`, a.path, { one: 1, ph: '例如：素材/角色立繪.png' }), { c: 'wide' })}${btn('rmAsset', '移除這項', 'xs bad', i + ',' + j)}</div>` : `<div class="a1 ${a.role}"><b class="num aid">${esc(a.assetId)}</b><span>${esc(a.label || a.tag)}${a.timeRange ? `　<b class="num">${esc(a.timeRange)}</b>` : ''}</span>${a.path ? btn('copy', '複製路徑', 'xs', a.path) : '<span></span>'}<span class="p">${esc(a.tag)}${a.inferred ? '，系統推測請確認' : ''}${a.path ? '<br>' + esc(a.path) : ''}</span></div>`).join('')}${edA ? btn('addAsset', '新增素材', 'xs', i) : s.assets.length ? '' : '<span class="mute sm">工單沒有指定素材</span>'}</div>
      </div></div>${shotNav(v, i)}</section>`;
  },
  sound(v, b) {
    const a = v.audioSubtitle, p = b + 'audioSubtitle.', c = conflicts(v);
    const ca = (k, l) => { const c = v.storyboard.filter(s => s[k].trim()).length; return c ? `<div class="ca">${btn('copyAll', '複製全部' + l, 'xs', k)}<span class="sm mute">${c} 鏡有${l}文字</span></div>` : ''; };
    const cls = x => ({ vo: 'v', sub: 's', bad: 'bad', off: '' }[x]);
    return `<section class="page">${hd(v, 'sound', '旁白字幕', '', tools(v, 'sound'))}
      ${c.map(t => `<div class="note">${esc(t)}</div>`).join('')}
      <div class="verd"><div class="${cls(voCls(a.needsVoiceover))}">旁白<b>${editing() ? sel(p + 'needsVoiceover', a.needsVoiceover, VO) : VO[a.needsVoiceover]}</b><p class="pre">${tx(p + 'voiceoverDetail', a.voiceoverDetail)}</p>${ca('voiceoverText', '旁白')}</div>
      <div class="${cls(subCls(a.needsSubtitle))}">字幕 / 字卡<b>${editing() ? sel(p + 'needsSubtitle', a.needsSubtitle, SUB) : SUB[a.needsSubtitle]}</b><p class="pre">${tx(p + 'subtitleDetail', a.subtitleDetail)}</p>${ca('subtitleText', '字幕')}</div></div>
      <hr><p><b>整體配樂：</b>${tx(p + 'bgmSfxNote', a.bgmSfxNote, { one: 1, empty: '未指定' })}</p>
      <hr>${shotTable(v, b, 'sound')}
    </section>`;
  },
  assets(v, b) {
    const sb = v.storyboard, guess = sb.some(s => s.assets.some(a => a.inferred)), ed = editing();
    const rows = ed ? v.assetsSummary : [...v.assetsSummary].sort((x, y) => (y.role === 'missing') - (x.role === 'missing'));
    const as = (r, k, ph) => fld(ph, `<input class="in" data-as="${esc(r.assetId)}|${k}" value="${esc(r[k])}" placeholder="${ph}">`);
    const cell = (s, si, r) => {
      const u = s.assets.map((a, j) => [a, j]).filter(x => x[0].assetId === r.assetId);
      if (ed) return `<td class="c" data-l="${pad(si + 1)} ${esc(fmtTc(s.timecode))}">${u.length ? u.map(([a, j]) => tx(b + `storyboard.${si}.assets.${j}.timeRange`, a.timeRange, { one: 1, ph: '時間碼' })).join('') + `<button data-act="unuse" data-arg="${esc(r.assetId)}|${si}" class="sm" style="color:var(--bad)">不用</button>` : `<button data-act="use" data-arg="${esc(r.assetId)}|${si}" aria-label="第 ${si + 1} 鏡使用這項素材">＋</button>`}</td>`;
      if (!u.length) return '<td class="c"></td>';
      if (r.role === 'missing') return `<td class="c x" data-l="${pad(si + 1)} ${esc(fmtTc(s.timecode))}">缺</td>`;
      const q = u.every(x => x[0].inferred);
      return `<td class="c ${q ? 'q' : 'u'}" data-l="${pad(si + 1)} ${esc(fmtTc(s.timecode))}">${esc(u.map(x => x[0].timeRange).filter(Boolean).join('、')) || (q ? '推測有用' : '✓ 有用到')}</td>`;
    };
    const loose = v.extraImages || [], canPut = ed && !S.show && !lk(v, 'board', 'assets');
    const looseHtml = loose.length ? `<div><h3 class="h3">未對應圖片<span class="cnt">${loose.length}</span></h3><p class="sm mute">抓到或加入、但判斷不出屬於哪一鏡的圖片。${canPut ? '選鏡號就會放到那一鏡。' : '按「編輯」可以指派到某一鏡。'}</p><div class="xim">${loose.map((x, k) => `<figure><img src="${x.image}" alt="未對應圖片 ${k + 1}"><figcaption class="sm mute">${esc(x.from)}</figcaption>${canPut ? dd('xi' + k, '', sb.map((s, i) => [String(i), `放到第 ${i + 1} 鏡${s.image ? '（換掉原圖）' : ''}`]), { fixed: 1, assign: k }) + btn('delExtra', '移除', 'xs bad', k) : ''}</figure>`).join('')}</div></div>` : '';
    return `<section class="page${loose.length ? '' : ' fill'}">${hd(v, 'assets', '素材', `共 ${rows.length} 項`, (ed ? btn('addPics', '批次加圖片', 'xs') + btn('newAsset', '新增素材', 'xs') : '') + tools(v, 'assets'))}${rows.length ? `<p class="sm mute">每一欄是一個鏡號。「✓ 有用到」或時間碼＝這一鏡會用到該素材；「缺」＝需要但還沒有檔案。${guess ? '斜線底＝系統推測，請確認。' : ''}</p>` : ''}
      ${rows.length ? `<div class="wrap"><table class="mx stk"><thead><tr><th>素材</th>${sb.map((s, i) => `<th class="c"><button data-act="go" data-arg="shot:${i}" class="num">${pad(i + 1)}<br>${tc1(s.timecode)}</button></th>`).join('')}</tr></thead><tbody>${rows.map(r => {
        const other = r.usedInShots.filter(u => !/^#\d/.test(u));
        return `<tr><td><div class="am"><b class="num aid">${ed ? '' : esc(r.assetId)}</b><div>${ed ? as(r, 'label', '素材名稱') + as(r, 'path', '路徑') + as(r, 'tag', '類型') : `<b>${esc(r.label || r.tag)}</b> <span class="chip ${r.role === 'missing' ? 'missing' : ''}">${esc(r.tag)}</span>${other.length ? ` <span class="sm">${esc(other.join('、'))}</span>` : ''}<br><span class="sm mute">${esc(r.path || '路徑待確認')}</span>`}</div>${ed ? btn('delAsset', '移除', 'xs bad', r.assetId) : r.path ? btn('copy', '複製路徑', 'xs', r.path) : ''}</div></td>${sb.map((s, si) => cell(s, si, r)).join('')}</tr>`; }).join('')}</tbody></table></div>` : '<p class="mute">這支影片沒有素材資料。可按「編輯」新增。</p>'}${looseHtml}</section>`;
  },
  delivery(v, b) {
    const d = v.delivery, n = todo(v), p = b + 'delivery.', L = lk(v, 'delivery'), ed = editing();
    const val = k => tx(p + k + '.value', d[k].value, { empty: '工單沒寫，需要問發單方' });
    const ops = k => { const f = d[k]; return ed ? '' : (f.source === 'brand_preset' && !S.ro && !L ? btn('confirm', '確認無誤', 'xs', k) : '') + (f.source === 'missing' && !S.ro && !L ? btn('edit', '填寫', 'xs') : '') + (f.value ? btn('copy', '複製', 'xs', f.value) : ''); };
    const chip = k => `<span class="chip ${d[k].source}">${SRC[d[k].source]}</span>`;
    const free = ed && !L && !S.show; // 編輯模式才出現下拉與日期選擇器
    const body = k => {
      if (k === 'dueDate') {
        const f = d[k], iso = parseDue(f.value);
        if (!free) return `<div class="val">${esc(dueText(f.value) || '工單沒寫，需要問發單方')}${f.value && !iso && !PRINT ? '<p class="sm" style="color:var(--bad)">缺年份或格式不完整，還沒排進日曆。按「編輯」選完整日期。</p>' : ''}</div>`;
        return `<div class="val">${f.value && !iso ? `<p class="sm" style="color:var(--bad)">工單寫的是「${esc(f.value)}」，缺年份或格式不完整，還沒排進日曆。請點下面選完整日期。</p>` : ''}${dpHtml('dueInput', iso, { due: 1, view: iso || guessDue(f.value) })}${f.value ? '' : '<p class="sm mute">工單沒寫交期，留空會顯示「待確認」。</p>'}</div>`;
      }
      if (k === 'rating' && free) {
        const [g0, rest0] = splitRating(d[k].value), custom = S.rc === S.row?.id + ':' + S.vi || g0 === '自訂', g = custom ? '自訂' : g0, text = custom ? d[k].value : rest0;
        return `<div class="val rt">${dd('grade', g, [...GRADES.map(x => x[0]), '自訂'], { fixed: 1, grade: 1 })}<label class="fl"><span>${custom ? '自訂分級內容' : '顯示方式 / 補充說明'}</span><input class="in" data-rating="${esc(g)}" value="${esc(text)}" placeholder="${custom ? '輸入分級文字' : '例如：右下角常駐'}"></label></div>`;
      }
      return `<div class="val pre${k === 'specs' && ratios(d[k].value).length ? ' sm' : ''}">${val(k)}</div>`;
    };
    const card = k => { const r = k === 'specs' ? ratios(d[k].value) : [];
      return `<div class="${d[k].source}"><h3>${DL[k]}${chip(k)}</h3>${r.length && !ed ? `<div class="rat">${r.map(x => `<div><i style="width:${x[1] * .7}px;height:${x[2] * .7}px"></i>${x[0]}</div>`).join('')}</div>` : ''}${body(k)}<div class="b">${ops(k)}</div></div>`; };
    const N = Safe.FIELDS.length, grp = ['missing', 'brand_preset'].map(k => [k, SRC[k], n.filter(x => d[x].source === k)]).filter(x => x[2].length);
    const prog = `<div class="pg${n.length ? '' : ' ok'}"><div class="pt"><b>${n.length ? `<span class="num">${N - n.length} / ${N}</span> 項規格已明確` : '交付格式都確認好了'}</b>${n.length ? btn('ask', '複製詢問訊息', 'xs') : ''}</div><div class="pb"><i style="width:${(N - n.length) / N * 100}%"></i></div>${grp.map(g => `<p><span class="chip ${g[0]}">${g[1]}</span> ${g[2].map(k => DL[k]).join('、')}</p>`).join('')}</div>`;
    const gift = ed ? `<div class="gift">${tx(p + 'giftCodes', d.giftCodes.join('、'), { one: 1, ph: '例如：HARBOR88' })}</div>` : d.giftCodes.length ? d.giftCodes.map(c => btn('copy', esc(c), 'xs', c)).join(' ') : '<span class="mute">無</span>';
    return `<section class="page">${hd(v, 'delivery', '交付', '', tools(v, 'delivery'))}${prog}
      <hr><div class="dv">${['dueDate', 'rating', 'copyright', 'specs'].map(card).join('')}</div>
      <hr><div class="wrap"><table class="dt stk"><thead><tr><th style="width:130px">項目</th><th>內容</th><th style="width:170px">狀態</th><th style="width:190px"></th></tr></thead><tbody>${['logo', 'endcard', 'frame', 'resizeRule', 'cta', 'namingRule'].map(k => `<tr class="${d[k].source}"><td><b>${DL[k]}</b></td><td class="pre${d[k].value ? '' : ' off'}">${k === 'resizeRule' && !ed && d[k].value ? hlMode(d[k].value) + (/<mark/.test(hlMode(d[k].value)) ? '<div class="sm mute mkl"><mark class="mk full">滿版</mark> <mark class="mk inset">套框</mark> 文字中的版型已標色，兩種都有就是兩種都要做</div>' : '') : val(k)}</td><td>${chip(k)}</td><td><div class="b">${ops(k)}</div></td></tr>`).join('')}<tr><td><b>禮包碼</b></td><td colspan="3">${gift}</td></tr></tbody></table></div></section>`;
  },
  localize(v, b) {
    const ed = editing(), cols = v.localizeCols?.length === 2 ? v.localizeCols : ['日文原文', '繁中'], PH = { source: '例如：日文原句', target: '例如：對應的繁中', note: '例如：第 3 鏡字卡' }, c = (r, i, k) => tx(b + `localizeTable.${i}.${k}`, r[k], { ph: PH[k] });
    return `<section class="page">${hd(v, 'localize', v.localizeTitle || '日繁對照', `共 ${v.localizeTable.length} 處`, (ed ? btn('addLoc', '新增一列', 'xs') : '') + tools(v, 'localize'))}<div class="wrap"><table class="stk"><thead><tr><th>${esc(cols[0])}</th><th class="s">${esc(cols[1])}</th><th>位置與備註</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>${v.localizeTable.map((r, i) => `<tr><td class="pre" data-l="${esc(cols[0])}">${c(r, i, 'source')}</td><td class="pre s" data-l="${esc(cols[1])}">${!ed && !PRINT && r.target ? `<button class="cp" data-act="copy" data-arg="${esc(r.target)}" title="複製" aria-label="複製這句繁中">${svg(ICON.copy)}</button>` : ''}<b>${c(r, i, 'target')}</b></td><td class="pre" data-l="位置與備註">${c(r, i, 'note')}</td>${ed ? `<td>${btn('rmLoc', '移除', 'xs bad', i)}</td>` : ''}</tr>`).join('')}</tbody></table></div></section>`;
  }
};
function boardTable(v, b) {
  const ed = editing();
  return `<section class="page">${hd(v, 'board', '分鏡', `共 ${v.storyboard.length} 鏡`, tools(v, 'board'))}${bar2(v, 0, ed ? btn('addShot', '新增一鏡', 'xs') : '')}
    ${shotTable(v, b, 'board')}</section>`;
}
// 分鏡表與旁白表共用版式：左欄放把手、鏡號、時間（編輯時加段落）；分鏡表的圖片和文字敘述各自一欄
function shotTable(v, b, kind) {
  const full = kind === 'board', ed = editing() && !lk(v, 'board'), sort = canSort(v, kind), [r] = ratioOf(v), ar = `aspect-ratio:${r.replace(':', '/')}`;
  const COLS = [['voiceoverText', '旁白', 'v', '無旁白'], ['subtitleText', '字幕 / 字卡', 's', '不上字'], ['audioCue', '音效 / BGM', '', '']];
  const rows = v.storyboard.map((s, i) => {
    const p = b + `storyboard.${i}.`;
    const tags = `<div class="tags">${s.segment ? `<span>${esc(s.segment)}</span>` : ''}<span style="background:${kindVar(s.sourceKind)}">${esc(kindName(s.sourceKind))}</span></div>`;
    const kindSel = fld('素材類型', dd('sd' + selN++, s.sourceKind, kindList(s.sourceKind), { path: p + 'sourceKind', rr: 1, opt: 'sourceKind', what: '素材類型' }));
    const id = `<td class="idc" style="--k:${kindVar(s.sourceKind)}"><div class="nl">${sort ? grip(i) : ''}<button class="no num" data-act="go" data-arg="shot:${i}" title="看這一鏡">${pad(i + 1)}</button></div>${ed ? `<input class="in tcin num" data-path="${p}timecode" value="${esc(fmtTc(s.timecode))}" placeholder="00:00 - 00:03" aria-label="第 ${i + 1} 鏡時間">${fld('段落', tx(p + 'segment', s.segment, { one: 1, ph: '例如：開場' }))}<div class="mv">${btn('moveShot', '↑', 'xs', i + ',-1')}${btn('moveShot', '↓', 'xs', i + ',1')}${btn('delShot', '刪除', 'xs bad', i)}</div>` : tc1(s.timecode)}</td>`;
    const pic = full ? `<td class="pic" data-img="${i}" data-l="畫面">${s.image ? `<img class="ti" style="${ar}" src="${s.image}" alt="第 ${i + 1} 鏡參考圖">` : `<div class="ti none" style="${ar}">尚無分鏡圖</div>`}${ed ? `<div class="mv">${btn('pickImg', s.image ? '換圖片' : '加圖片', 'xs', i)}${s.image ? btn('rmImg', '移除', 'xs bad', i) : ''}</div>` : ''}</td>` : '';
    const desc = full ? `<td class="pre" data-l="畫面敘述">${ed ? fld('畫面內容', tx(p + 'visual', s.visual, { ph: '畫面內容' })) + fld('特別注意', tx(p + 'specialNote', s.specialNote, { ph: '沒有可留空' })) : `${tags}${esc(s.visual)}${s.specialNote ? `<div class="warn">注意：${esc(s.specialNote)}</div>` : ''}`}</td>` : '';
    const cells = COLS.map(([k, label, c, none], j) => { const has = s[k].trim(); return `<td class="pre ${c ? (has ? c : 'off') : ''}" data-l="${label}">${!full && !j && !ed ? tags : ''}${ed ? tx(p + k, s[k]) + (!full && !j ? kindSel : '') : (kind === 'sound' && c && has && !PRINT ? `<button class="cp" data-act="copy" data-arg="${esc(has)}" title="複製這段" aria-label="複製第 ${i + 1} 鏡${label}">${svg(ICON.copy)}</button>` : '') + esc(has || none)}</td>`; }).join('');
    const assets = full ? `<td data-l="本鏡素材">${ed ? kindSel : ''}${s.assets.map(a => `<div class="sm"><b class="num aid">${esc(a.assetId)}</b> ${esc(a.label || a.tag)}${a.timeRange ? ` <span class="num mute">${esc(a.timeRange)}</span>` : ''}</div>`).join('') || '<span class="mute sm">未指定</span>'}</td>` : '';
    return `<tr${sort ? ` data-sort="${i}"` : ''}>${id}${pic}${desc}${cells}${assets}</tr>`;
  }).join('');
  return `<div class="wrap st"><table class="bt stk${full ? ' full' : ''}${ed ? ' ed' : ''}"><thead><tr><th class="idc">鏡號</th>${full ? '<th class="pic">畫面</th><th style="width:22%">畫面敘述</th>' : ''}<th class="v">旁白</th><th class="s">字幕 / 字卡</th><th style="width:${full ? 10 : 22}%">音效 / BGM</th>${full ? '<th style="width:15%">本鏡素材</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
function ln(s) {
  return (!s.voiceoverText.trim() && !s.subtitleText.trim() ? '<div class="mute sm">無旁白，無字幕</div>' : (s.voiceoverText.trim() ? `<div class="ln v"><b>旁白</b><p class="pre">${esc(s.voiceoverText)}</p></div>` : '<div class="ln o"><b>旁白</b>無</div>')
      + (s.subtitleText.trim() ? `<div class="ln s"><b>字幕 / 字卡</b><p class="pre">${esc(s.subtitleText)}</p></div>` : '<div class="ln o"><b>字幕 / 字卡</b>無</div>'))
    + (s.specialNote ? `<div class="ln n"><b>注意</b><p class="pre">${esc(s.specialNote)}</p></div>` : '');
}
function pageHtml(key, v, vi) { const [k, i] = key.split(':'); return P[k](v, `videos.${vi}.`, +i); }

function rowsHtml() {
  const q = S.q.trim().toLowerCase();
  const f = S.f, t = todayS(), dues = r => r.dues || [];
  const status = { todo: r => r.todo > 0, done: r => !r.todo, late: r => dues(r).some(g => g.date < t && !S.cfg.dueDone?.[dues(r).length > 1 ? r.id + '|' + g.date : r.id]), nodue: r => !dues(r).length };
  const l = S.list.filter(r => { const p = proj(r); return (!S.lf || p.lang === S.lf) && (!f.proj || p.name === f.proj) && (!f.st || status[f.st](r)) && (!f.need || r.need?.includes(f.need)) && (!q || (r.title + r.vids + p.name + p.lang).toLowerCase().includes(q)); });
  if (!l.length) return `<p class="mute">${S.list.length ? '找不到符合的工單，試試清掉搜尋或篩選條件。' : '還沒有工單。轉換過的工單會自動存在這裡。'}</p>`;
  // 子分頁放在所屬工單的卡片裡；編號、交期、待確認數用來分辨同名的影片
  const kid = (r, t, i) => { const k = r.kids?.[i]; return `<button type="button" data-act="openSub" data-arg="${r.id},${i}"><b class="num">${esc(k?.code || pad(i + 1))}</b><span>${esc(split(t)[0])}</span>${k ? `<small class="num">${k.due ? '交期 ' + esc(k.due.slice(5).replace('-', '/')) : '交期待確認'}${k.todo ? `<em>待確認 ${k.todo}</em>` : ''}</small>` : ''}</button>`; };
  const subs = r => r.n > 1 && r.subs ? `<div class="subs" role="group" aria-label="${esc(nice(r.title))} 包含的影片"><p>包含 ${r.n} 支影片</p><div>${r.subs.map((t, i) => kid(r, t, i)).join('')}</div></div>` : '';
  const row = r => `<div class="row"><button data-act="open" data-arg="${r.id}"><b>${esc(nice(r.title))}</b><span class="sm mute">${r.n} 支影片${r.dues?.length > 1 ? '，交期 ' + esc(r.dues.map(x => x.date.slice(5).replace('-', '/')).join('、')) : r.due ? '，交期 ' + esc(r.due) : ''}${r.todo ? `，<span style="color:var(--bad)">${r.todo} 項待確認</span>` : ''}，${new Date(r.at).toLocaleDateString('zh-TW')} 更新</span></button><span class="b">${btn('editOrder', '編輯', 'xs', r.id)}${r.n > 1 ? btn('splitDlg', '拆分', 'xs', r.id) : ''}${btn('pin', r.pin ? '取消釘選' : '釘選', 'xs', r.id)}${btn('del', '刪除', 'xs bad', r.id)}</span>${subs(r)}</div>`;
  if (f.sort !== 'recent') {
    const by = { due: (a, b) => (dues(a)[0]?.date || '9999').localeCompare(dues(b)[0]?.date || '9999'), todo: (a, b) => b.todo - a.todo, name: (a, b) => nice(a.title).localeCompare(nice(b.title), 'zh-Hant') }[f.sort];
    return `<div class="rows">${[...l].sort(by).map(row).join('')}</div>`;
  }
  return [...tree(l)].map(([k, g]) => `<section class="pj"><div class="ph"><h3>${esc(k)}</h3><span class="sm mute">${[...g.values()].flat().length} 份</span>${btn('editProj', svg(ICON.pen) + '改名', 'xs', k)}</div>${[...g].map(([lang, rs]) => `<div class="lg"><span class="chip lang">${lang}</span><div class="rows">${rs.map(row).join('')}</div></div>`).join('')}</section>`).join('<hr>');
}
function libFilters() {
  const f = S.f, projs = [...tree(S.list).keys()]; if (f.proj && !projs.includes(f.proj)) f.proj = '';
  const pick = (label, key, opts) => `<div class="fl" role="group" aria-label="${label}"><span>${label}</span>${dd('f' + key, f[key], opts, { fixed: 1, lib: key })}</div>`;
  return `<div class="libf"><label class="fl"><span>搜尋</span><input class="in" id="q" placeholder="專案、工單、影片" value="${esc(S.q)}"></label>${pick('專案', 'proj', [['', '全部專案'], ...projs.map(x => [x, x])])}${pick('狀態', 'st', [['', '全部狀態'], ['todo', '有待確認'], ['done', '已全部確認'], ['late', '交期已過'], ['nodue', '沒有交期']])}${pick('待確認項目', 'need', [['', '不限項目'], ...Safe.FIELDS.map(k => [k, DL[k]])])}${pick('排序', 'sort', [['recent', '依專案（最近更新）'], ['due', '交期由近到遠'], ['todo', '待確認多到少'], ['name', '名稱']])}</div><p class="sm mute" id="usage"></p>`;
}
async function showUsage() {
  const el = $('#usage'); if (!el) return;
  try { const e = await navigator.storage.estimate(), mb = n => n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : (n / 1048576).toFixed(1) + ' MB'; el.textContent = `儲存用量：已用約 ${mb(e.usage)}，這個瀏覽器最多可用約 ${mb(e.quota)}。`;
  } catch {
    // 拿不到瀏覽器的數字（例如直接開本機檔案）就自己算工單資料大小
    let n = 0; for (const r of S.list) n += new Blob([JSON.stringify(await Store.doc(r.id))]).size;
    el.textContent = `儲存用量：工單資料約 ${(n / 1048576).toFixed(2)} MB。`;
  }
}
function home() {
  const langs = Safe.LANGS.filter(x => S.list.some(r => proj(r).lang === x)); if (!langs.includes(S.lf)) S.lf = '';
  return `<section class="page"><header class="site"><img src="data:image/svg+xml,${encodeURIComponent(LOGO)}" alt=""><div><h1>影片工單翻譯蒟蒻</h1><p class="sm mute">把各種格式的影片工單轉成統一的分鏡頁，檔案只在你的瀏覽器裡處理。</p></div></header>
    <div class="drop${S.list.length ? ' mini' : ''}" data-drop><b>把工單拖進來</b><span class="mute">支援 .xlsx、.pptx、.docx、.pdf、.html、.txt、.md（單檔上限 40 MB）與備份 .json（上限 300 MB），可一次多個。圖檔可以和工單一起選，照檔名放到分鏡。檔案只在這台裝置處理，不會上傳。靠關鍵字、時間碼和表格判讀，寫法差很多時請對照原檔。<button type="button" class="more3" data-act="about">怎麼判讀、圖片支援</button></span><div>${btn('import', '選擇檔案', 'go')}${btn('paste', '貼上文字')}${S.list.length ? '' : btn('sample', '看範例')}${btn('sampleFile', '下載範例檔')}</div></div>
    <details class="aip"${aipOpen() ? ' open' : ''}><summary>工單寫法很不一樣？先請 AI 整理再匯入</summary><div class="aib"><div><ol class="sm"><li>按「複製 AI 整理提示詞」，貼到 ChatGPT、Claude、Gemini 等 AI 工具，最後面接上你的原始工單。</li><li>把 AI 回覆的內容整段複製。</li><li>回到這裡按「貼上文字」貼上，確認每一鏡的欄位後再匯入。</li></ol><p class="sm">一次有<b>好幾支影片</b>，或想讓 AI <b>連圖片一起包進去</b>，就用「HTML 版提示詞」。AI 給的是 .html 檔就用「選擇檔案」匯入，給的是程式碼就整段貼上。</p><p class="sm">要<b>貼網址</b>給 AI 也可以，但只適合公開、以文字為主的網頁：不是每個 AI 都打得開網址，內嵌很多圖的大檔常被截斷。本網站不能用網址匯入。</p><p class="sm">圖片要 AI <b>能讀附件並執行程式</b>才包得進去，請把原始工單檔案一起上傳。做不到時（以及純文字版）只會記下每一鏡要放哪個圖檔，匯入後把圖檔（例如 01.jpg、02.jpg）一次拖進工單頁，就會放到對應的分鏡。</p><p class="sm mute">交給 AI 的內容會傳到該服務，公司機密請先確認能不能外傳。</p></div><div class="acts">${btn('aiPrompt', '複製 AI 整理提示詞', 'go')}${btn('aiPromptHtml', '複製 HTML 版提示詞')}${btn('aiFile', '下載 AI 整理範本')}</div></div></details>
    <hr><div class="hd"><h2>工單庫${S.list.length ? `<small>共 ${S.list.length} 份</small>` : ''}</h2><div class="acts">${langs.length > 1 ? `<div class="seg" role="group" aria-label="語系">${['', ...langs].map(x => `<button type="button" class="${S.lf === x ? 'on' : ''}" aria-pressed="${S.lf === x}" data-act="lf" data-arg="${x}">${x || '全部語系'}</button>`).join('')}</div>` : ''}${S.list.length && !S.ro ? btn('dueBulk', '批次改交期') : ''}${S.list.length > 1 ? btn('mergeDlg', '整併工單') : ''}${S.list.length ? btn('backup', '匯出全部工單') : ''}${btn('safety', '資料管理')}</div></div>
    ${S.list.length ? libFilters() : ''}
    <div id="rows">${rowsHtml()}</div>
    <footer class="foot"><span>影片工單翻譯蒟蒻 v${VERSION}</span><span>資料只存在這台裝置的瀏覽器</span><button type="button" data-act="about">說明與常見問題</button><a href="https://github.com/takemotobear/video-ticket-translator" target="_blank" rel="noopener noreferrer">原始碼（GPLv3）</a></footer></section>`;
}

function sideTree(inOrder) {
  const vids = !inOrder ? '' : `<nav class="vids">${S.doc.videos.map((x, i) => `<button class="${i === S.vi ? 'on' : ''}" data-act="video" data-arg="${i}" title="${esc(x.title)}"><span class="num">${pad(i + 1)}</span><span class="vt">${esc(split(x.title)[0])}</span>${pending(x) ? `<em class="num" title="${pending(x)} 項待確認">${pending(x)}</em>` : '<i></i>'}${split(x.title)[1] ? `<small>${esc(split(x.title)[1])}</small>` : ''}</button>`).join('')}</nav>`, cur = inOrder && proj(S.ro ? S.doc.meta : S.row);
  if (S.ro) return `<nav class="ptree" aria-label="影片"><div class="pn"><span>${esc(cur.name)}</span><small>${cur.lang}</small></div><p class="on1">${esc(nice(S.doc.meta.batchTitle))}</p>${vids}</nav>`;
  const t = tree(S.list); if (!t.size) return '';
  const opt = r => `<option value="${r.id}"${inOrder && r.id === S.row.id ? ' selected' : ''}>${esc(shortName(r))}</option>`;
  return `<select class="in jump" id="jump" aria-label="切換工單">${inOrder ? '' : '<option value="">選擇工單</option>'}${[...t].map(([k, g]) => [...g].map(([lang, rs]) => `<optgroup label="${esc(k)}｜${lang}">${rs.map(opt).join('')}</optgroup>`).join('')).join('')}</select>
    <nav class="ptree" aria-label="專案與工單">${[...t].map(([k, g]) => {
      const open = S.fold[k] ?? (!inOrder || cur.name === k);
      return `<div class="pn${cur && cur.name === k ? ' now' : ''}"><button data-act="fold" data-arg="${esc(k)}" aria-expanded="${open}"><span class="ar">${ARROW[1]}</span><span>${esc(k)}</span><small class="num">${[...g.values()].flat().length}</small></button></div>${open ? [...g].map(([lang, rs]) => `<div class="ln1">${lang}</div>${rs.map(r => inOrder && r.id === S.row.id ? `<div class="od"><p class="on1" title="${esc(nice(r.title))}">${esc(shortName(r))}</p>${vids}</div>` : `<button class="ob" data-act="open" data-arg="${r.id}" title="${esc(nice(r.title))}">${esc(shortName(r))}</button>`).join('')}`).join('') : ''}`;
    }).join('')}</nav>`;
}
// 整頁重畫會弄丟鍵盤焦點：記下原本在哪個控制項，畫完再放回去
const AREAS = '.rail,.top,.shots,.pager,.page';
const focusKey = e => [e.closest(AREAS)?.classList[0], e.id, e.dataset.act, e.dataset.arg, e.dataset.path, e.dataset.as].join('\n');
function refocus(key) {
  const all = [...document.querySelectorAll('#app :is(button,input,select,textarea,[tabindex])')];
  let el = all.find(e => !e.disabled && focusKey(e) === key);
  if (!el) { el = $('.stage .page'); if (el) el.tabIndex = -1; } // 原控制項已不存在或停用
  el?.focus({ preventScroll: true });
}
// 橫向捲動列：讓選中的項目留在畫面內
function center(sel) {
  const d = $(sel), on = d?.querySelector('.on'); if (!on) return;
  const a = d.getBoundingClientRect(), b = on.getBoundingClientRect();
  d.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
}
let byKey = false;
addEventListener('keydown', () => byKey = true, true); addEventListener('pointerdown', () => byKey = false, true);
// 單格換鏡：舊圖滑出、新圖滑入，其他版面停在原位
function slideShot(old, d) {
  const f = $('.stage .frame'), cur = f?.querySelector('img,.noimg');
  if (!old || !cur || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const layer = el => { const x = document.createElement('div'); x.className = 'sl'; x.append(el); return x; };
  const out = layer(old), inn = layer(cur), o = { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'both' };
  f.classList.add('sliding'); f.prepend(inn, out);
  inn.animate([{ transform: `translateX(${d * 100}%)` }, { transform: 'none' }], o);
  out.animate([{ transform: 'none' }, { transform: `translateX(${-d * 100}%)` }], o);
  setTimeout(() => { out.remove(); inn.replaceWith(cur); f.classList.remove('sliding'); }, o.duration + 30);
}
function render(keep) {
  const had = byKey && $('#app').contains(document.activeElement) && document.activeElement, key = had && focusKey(had);
  const app = $('#app'), old = $('.stage .page')?.scrollTop, oldV = $('.ptree')?.scrollTop, inOrder = S.view === 'order' && S.doc;
  app.className = (S.nar && inOrder ? 'nar ' : '') + (S.show && inOrder ? 'show' : '');
  let main;
  if (inOrder) {
    const v = V(), pg = pages(v); if (!pg.some(p => p[0] === S.page)) S.page = 'overview';
    const at = pg.findIndex(p => p[0] === S.page), tab = inBoard() ? 'board' : S.page;
    main = `<div class="top"><button type="button" class="round" data-act="nar" aria-label="${S.nar ? '顯示側欄' : '收起側欄'}" title="${S.nar ? '顯示側欄' : '收起側欄'}">${svg(ICON.side)}</button><nav class="tabs" aria-label="章節">${chapters(v).map((p, i) => `<button class="${p[0] === tab ? 'on' : ''}"${p[0] === tab ? ' aria-current="page"' : ''} data-act="go" data-arg="${p[0]}"><b class="num">${i + 1}</b>${p[1]}${lk(v, p[0]) ? `<span class="lki" title="已鎖定">${svg(ICON.lock)}</span>` : ''}${p[0] === 'overview' && v.unparsed?.length ? `<em title="${v.unparsed.length} 行原文待確認">待確認 ${v.unparsed.length}</em>` : ''}${p[0] === 'delivery' && todo(v).length ? `<em title="${todo(v).length} 項待確認">待確認 ${todo(v).length}</em>` : ''}</button>`).join('')}</nav>${btn('show', '簡報模式')}${S.ro ? btn('print', '列印 / PDF', 'go') : btn('export', '匯出')}</div>
      <div class="stage">${pageHtml(S.page, v, S.vi)}</div>
      ${S.show ? `<div class="pager">${turn(-1, !at, '上一頁')}<span class="num">${at + 1} / ${pg.length}</span>${turn(1, at >= pg.length - 1, '下一頁')}${btn('show', '結束簡報', 'xs')}</div>` : ''}`;
  } else main = `<div class="stage" style="padding:16px">${S.view === 'cal' ? calHtml() : home()}</div>`;
  // 前後兩次都是同一支影片的單格、但換了一鏡
  const was = S.cell, n = inOrder && isShot(S.page) ? +S.page.split(':')[1] : -1;
  S.cell = n < 0 ? null : { key: (S.row?.id || '') + '/' + S.vi, i: n, shot: V().storyboard[n] };
  const flip = was && S.cell && was.key === S.cell.key && was.i !== n && was.shot !== S.cell.shot;
  const from = flip && $('.stage .frame :is(img,.noimg)')?.cloneNode(true), at0 = flip && [app.scrollTop, scrollY];
  app.innerHTML = `<a class="skip" href="#main" data-act="skip">跳到主要內容</a><aside class="rail"><div class="logo">${LOGO}影片工單翻譯蒟蒻</div>${S.ro ? '' : `<button class="imp" data-act="import">${svg(ICON.up)}匯入工單</button><button class="lib${S.view === 'home' ? ' on' : ''}"${S.view === 'home' ? ' aria-current="page"' : ''} data-act="home"><span>${svg(ICON.lib)}工單庫</span><span class="num">${S.list.length}</span></button><button class="lib cal${S.view === 'cal' ? ' on' : ''}"${S.view === 'cal' ? ' aria-current="page"' : ''} data-act="cal"><span>${svg(ICON.cal)}日曆與提醒</span><span class="num calbadge"${alerts().length ? '' : ' hidden'}>${alerts().length}</span></button>`}<button type="button" class="helpb" data-act="tourOpen" aria-label="開啟新手導覽" title="新手導覽">？</button>
    ${sideTree(inOrder)}
<button type="button" class="thm" data-act="theme" title="${themeText()}">${svg(isDark() ? ICON.sun : ICON.moon)}<span>${themeText()}</span></button>
<button type="button" class="about" data-act="about">說明與常見問題</button>
<p class="priv">${svg(ICON.lock)}<span>${S.ro ? '這是離線單檔，內容都在本頁內，不會連到網路。' : '所有檔案只在這台電腦的瀏覽器內讀取與儲存，不會上傳到任何伺服器。'}</span></p></aside><div class="split" role="separator" aria-orientation="vertical" aria-label="調整側欄寬度：左右方向鍵微調，Enter 或雙擊恢復預設" title="左右拖移調整側欄寬度，雙擊恢復預設" tabindex="0"></div><main class="main" id="main" tabindex="-1">${main}</main>`;
  if (keep && old) $('.stage .page').scrollTop = old;
  if (oldV && $('.ptree')) $('.ptree').scrollTop = oldV;
  const pk = S.view + (S.row?.id || '') + S.vi + S.page;
  if (flip) { S.pk = pk; const p = $('.stage .page'); if (p) p.scrollTop = old || 0; app.scrollTop = at0[0]; scrollTo(scrollX, at0[1]); slideShot(from, n > was.i ? 1 : -1); }
  else if (pk !== S.pk) { S.pk = pk; $('.stage .page')?.classList.add('enter'); app.scrollTop = 0; }
  center('.tabs'); center('.strip'); tourDraw(); showUsage(); splitAria();
  if (key) refocus(key);
}

/* ---------- 儲存 ---------- */
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
// 交期只認各支影片的交付日期（總覽、交付頁、日曆、工單庫共用）
const vDue = v => parseDue(v.delivery.dueDate.value);
const getDoc = async id => { const d = await Store.doc(id); return d && Safe.syncDue(d); };
const dueGroups = doc => { const g = new Map(); doc.videos.forEach((v, i) => { const d = vDue(v); if (d) (g.get(d) || g.set(d, []).get(d)).push(v.code || String(i + 1).padStart(2, '0')); }); return [...g].map(([date, codes]) => ({ date, codes })).sort((a, b) => a.date.localeCompare(b.date)); };
function fixOldSample(doc) {
  if (doc.meta.sourceFile !== '範例') return;
  for (const v of doc.videos) if (v.code === 'DEMO-01' && !v.delivery.dueDate.value) v.delivery.dueDate = { ...SAMPLE.videos[0].delivery.dueDate, note: '' };
}
// 舊版存的工單列沒有逐支影片的交期，開啟時補算一次（只補 dues，不動更新時間）
async function backfillDues() {
  let ch = false;
  for (const r of [...S.list]) { if (r.dv === 7) continue; try { const doc = await getDoc(r.id); if (!doc) continue; fixOldSample(doc); const row = { ...rowOf(r.id, doc, r), at: r.at }; await Store.save(row, doc); S.list = S.list.map(x => x.id === r.id ? row : x); ch = true; } catch {} }
  if (ch) { render(true); tick(); }
}
const rowOf = (id, doc, old = {}) => ({ ...old, id, title: doc.meta.batchTitle, proj: doc.meta.project || '', lang: doc.meta.lang || '', game: doc.meta.gameName, n: doc.videos.length, subs: doc.videos.map(v => v.title), vids: doc.videos.map(v => v.code + v.title).join(' '), due: doc.videos[0].delivery.dueDate.value, dues: dueGroups(doc), kids: doc.videos.map(v => ({ code: v.code, due: vDue(v), todo: pending(v) })), dv: 7,need: [...new Set(doc.videos.flatMap(todo))], todo: doc.videos.reduce((a, v) => a + pending(v), 0), at: Date.now() });
let timer = 0;
function dirty() { if (S.ro || !S.row || S.row.demo) return; clearTimeout(timer); timer = setTimeout(flush, 500); H.touched = true; clearTimeout(H.t); H.t = setTimeout(commit, 600); undoState(); }
/* 復原與版本紀錄。圖片很大，快照裡只放代號 */
const pics = new Map(), picIds = new Map();
const pack = d => JSON.stringify(d, (k, v) => { if (k !== 'image' || typeof v !== 'string') return v; let id = picIds.get(v); if (!id) { id = '#img' + picIds.size; picIds.set(v, id); pics.set(id, v); } return id; });
const unpack = s => JSON.parse(s, (k, v) => k === 'image' && pics.has(v) ? pics.get(v) : v);
let H = { id: '', last: '', stack: [], t: 0, base: '', touched: false };
function histStart() { clearTimeout(H.t); H = { id: S.row.id, last: pack(S.doc), stack: [], t: 0, base: '', touched: false }; }
// 停手 0.6 秒算一步
function commit() {
  clearTimeout(H.t); H.t = 0;
  if (!S.doc || S.row?.id !== H.id) return;
  const now = pack(S.doc);
  if (now !== H.last) { H.stack.push(H.last); if (H.stack.length > 50) H.stack.shift(); H.last = now; }
  undoState();
}
function undoState() { const b = $('[data-act=undo]'); if (b) b.disabled = !H.stack.length && !H.t; }
async function addVersion(id, snap, label) {
  try { const list = (await Store.get('ver:' + id)) || []; list.unshift({ at: Date.now(), label, doc: unpack(snap) }); await Store.set('ver:' + id, list.slice(0, 10)); } catch (e) { toast('版本紀錄儲存失敗：' + e.message); }
}
async function flush() {
  if (!timer || !S.row || !S.doc) return;
  clearTimeout(timer); timer = 0;
  S.row = rowOf(S.row.id, S.doc, S.row);
  S.list = [...S.list.filter(r => r.id !== S.row.id), S.row];
  try { await Store.save(S.row, S.doc); } catch (e) { toast('自動儲存失敗：' + e.message + '，請先匯出備份'); }
}
// 改專案名稱 / 語系 / 工單名稱，不影響「更新日期」排序
async function setMeta(id, patch) {
  await flush();
  const old = S.list.find(r => r.id === id), mine = S.row?.id === id, doc = mine ? S.doc : await getDoc(id); if (!doc) return;
  Object.assign(doc.meta, patch);
  const row = { ...rowOf(id, doc, old), at: old.at };
  S.list = S.list.map(r => r.id === id ? row : r); if (mine) S.row = row;
  await Store.save(row, doc);
}
const projSel = (id, cur) => dd(id, cur, [...tree(S.list).keys()], { what: '專案名稱' });
const readProj = id => { const v = $('#' + id).value; return (v === '__new' ? $('#' + id + 'n').value : v).trim(); };
function rebuild(v) {
  const used = new Set(v.storyboard.flatMap(s => s.assets.map(a => a.assetId)).filter(Boolean));
  const extra = v.assetsSummary.filter(r => !used.has(r.assetId) && !r.usedInShots.some(u => /^#\d/.test(u))).map(r => ({ ...r, assetId: '', usedInDefault: r.usedInShots[0] }));
  v.storyboard.forEach((s, i) => { s.index = i + 1; s.assets.forEach(a => a.assetId = ''); });
  v.assetsSummary = Parser.buildAssets(v.storyboard, extra);
}
function endEdit() {
  if (!S.edit) return; S.edit = false;
  const changed = H.touched, base = H.base;
  S.doc.videos.forEach(rebuild); dirty();
  if (changed && base && pack(S.doc) !== base) addVersion(S.row.id, base, '編輯前');
  H.base = ''; H.touched = false;
}
async function addDoc(doc, fresh) {
  doc = Safe.doc(doc); if (fresh) doc.videos.forEach(rebuild);
  const row = rowOf(newId(), doc); await Store.save(row, doc); S.list.push(row);
  return { row, doc };
}
/* ---------- 整併與拆分：一份工單的每支影片就是一個子分頁 ---------- */
function mergeDocs(docs, name) {
  const all = k => [...new Set(docs.flatMap(d => d.meta[k] || []))], notes = d => d.meta.sharedNotes || [];
  const same = docs.every(d => JSON.stringify(notes(d)) === JSON.stringify(notes(docs[0])));
  // 各份的共通備註不一樣時，跟著自己的子分頁走，才不會混在一起
  const videos = docs.flatMap(d => structuredClone(d.videos).map(v => (same ? v : { ...v, notes: [...new Set([...v.notes, ...notes(d)])] })));
  const first = k => docs.map(d => d.meta[k]).find(Boolean) || '';
  return { schemaVersion: '1.0', meta: { ...docs[0].meta, batchTitle: name, project: first('project'), sharedNotes: same ? notes(docs[0]) : [], warnings: all('warnings'), sourceFile: docs.map(d => d.meta.sourceFile).filter(Boolean).join('、') }, videos };
}
// 交期在日曆上的「已完成 / 已移除」記號跟著搬到新的工單
function moveDueFlags(from, to) {
  const key = (r, date) => (r.dues.length > 1 ? r.id + '|' + date : r.id);
  for (const m of ['dueDone', 'dueHide']) {
    const on = new Set(from.flatMap(r => (r.dues || []).filter(g => S.cfg[m]?.[key(r, g.date)]).map(g => g.date)));
    for (const r of to) for (const g of r.dues || []) if (on.has(g.date)) (S.cfg[m] ||= {})[key(r, g.date)] = true;
  }
}
const checked = () => [...document.querySelectorAll('dialog input[type=checkbox]:checked')].map(x => x.value);
const pickRow = (value, title, note) => `<label class="o"><input type="checkbox" value="${value}"><span><b>${esc(title)}</b><br><span class="sm mute">${esc(note)}</span></span></label>`;
function show(o) { Object.assign(S, { view: 'order', row: o.row, doc: o.doc, vi: 0, page: 'overview', edit: false }); histStart(); render(); }
async function leave() { if (S.doc) endEdit(); await flush(); }

/* ---------- 匯入 ---------- */
const EXTS = ['xlsx', 'html', 'htm', 'pptx', 'docx', 'pdf', 'txt', 'md', 'json'];
let importing = false;
function progress(i, total, name) {
  let d = document.querySelector('dialog.prog');
  if (!d) { d = dlg('<h2>正在轉換工單</h2><p id="pgn" role="status"></p><div class="pg"><div class="pb"><i id="pgb"></i></div></div><p class="sm mute">大檔案或圖片多時需要一點時間，請不要關閉分頁。</p>'); d.classList.add('prog'); d.querySelector('[data-act=close]').closest('.e').remove(); d.addEventListener('cancel', e => e.preventDefault()); }
  d.querySelector('#pgn').textContent = `第 ${i + 1} / ${total} 個：${name}`;
  d.querySelector('#pgb').style.width = (i + .5) / total * 100 + '%';
}
function summaryOf(name, doc) {
  const shots = doc.videos.flatMap(v => v.storyboard), need = new Set(); let got = 0;
  for (const v of doc.videos) for (const k of Safe.FIELDS) if (['workorder', 'confirmed'].includes(v.delivery[k].source)) got++; else need.add(DL[k]);
  const unsure = [], blank = shots.filter(s => !s.visual.trim()).length, kind = shots.filter(s => s.sourceKind === 'tbd').length, guess = shots.flatMap(s => s.assets).filter(a => a.inferred).length;
  if (blank) unsure.push(`${blank} 鏡沒有讀到畫面說明`);
  if (kind) unsure.push(`${kind} 鏡判斷不出素材類型`);
  if (guess) unsure.push(`${guess} 處素材對應是系統推測`);
  const read = doc.videos.flatMap(v => [
    ...v.storyboard.map((s, i) => `${doc.videos.length > 1 ? v.code + ' ' : ''}鏡 ${pad(i + 1)}｜${fmtTc(s.timecode) || '沒有時間'}｜${s.segment}｜畫面：${s.visual.slice(0, 24) || '無'}${s.voiceoverText ? '｜旁白：' + s.voiceoverText.slice(0, 16) : ''}${s.subtitleText ? '｜字幕：' + s.subtitleText.slice(0, 16) : ''}`),
    ...Safe.FIELDS.filter(k => v.delivery[k].value).map(k => `${DL[k]} → ${v.delivery[k].value.slice(0, 40)}${v.delivery[k].source === 'brand_preset' ? '（自動帶入）' : ''}`)
  ]);
  const wantPics = shots.filter(s => !s.image && s.assets.some(a => a.tag === '分鏡圖')).length;
  return { read, wantPics, unread: doc.videos.flatMap(v => unreadInfo(doc, v)), name, title: nice(doc.meta.batchTitle), videos: doc.videos.length, shots: shots.length, got, total: doc.videos.length * Safe.FIELDS.length, need: [...need], unsure: [...unsure, ...doc.meta.warnings] };
}
// 貼上文字：寫入工單庫之前，逐欄對照原文，可以直接改或退回去改原文
const PV_COLS = [['timecode', '時間', 1], ['visual', '畫面敘述'], ['voiceoverText', '旁白'], ['subtitleText', '字幕 / 字卡'], ['audioCue', '音效 / BGM'], ['specialNote', '特別注意']];
const PV_LISTS = [['mat', '本鏡素材（多個用「、」分開）', a => a.tag !== '分鏡圖'], ['img', '分鏡圖檔名', a => a.tag === '分鏡圖']];
let PV = null;
function previewDlg(r, input) {
  PV = { doc: r.doc, input };
  const videos = r.doc.videos, many = videos.length > 1, total = videos.reduce((n, v) => n + v.storyboard.length, 0);
  const unread = unreadInfo(r.doc, { ...videos[0], unparsed: r.doc.meta.unparsed || [] });
  const field = (key, label, value, one) => `<label class="fl${one ? ' one' : ''}"><span>${label}</span>${one ? `<input class="in" data-pv="${key}" value="${esc(value)}">` : `<textarea class="in" data-pv="${key}" rows="2">${esc(value)}</textarea>`}</label>`;
  const shot = (vi, s, i) => { const src = r.sources[vi]?.[i]; return `<fieldset><legend>第 ${i + 1} 鏡</legend>${src ? `<p class="src sm pre"><b>原文</b>${esc(src)}</p>` : '<p class="src sm mute">原文沒有對應的行</p>'}<div class="pvg">${PV_COLS.map(([k, label, one]) => field(`${vi}.${i}.${k}`, label, s[k], one)).join('')}${PV_LISTS.map(([k, label, is]) => field(`${vi}.${i}.${k}`, label, s.assets.filter(is).map(a => a.label || a.path).join('、'), 1)).join('')}</div></fieldset>`; };
  const video = (v, vi) => `${many ? `<h3>影片 ${vi + 1}：${esc(v.title)}</h3>` : ''}<div class="pvs">${v.storyboard.map((s, i) => shot(vi, s, i)).join('')}</div>
    <details><summary>${many ? '這支的' : ''}交付規格（空白＝待確認）</summary><div class="pvg">${Safe.FIELDS.map(k => field(`d.${vi}.${k}`, DL[k], v.delivery[k].value || '', 1)).join('')}</div></details>`;
  const d = dlg(`<h2>匯入前確認</h2><p class="sm">還沒存進工單庫。讀到 ${many ? `<b>${videos.length} 支影片</b>、` : ''}<b>${total} 鏡</b>${unread.length ? `，有 <b>${unread.length} 行</b>沒判讀到` : ''}。請對照原文，放錯欄位的直接在下面改。</p>${input.imgs ? imgLine(input.imgs) : ''}
    ${r.doc.meta.warnings.length ? `<ul class="sm">${r.doc.meta.warnings.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${unread.length ? `<details class="pvu" open><summary>沒判讀到的原文（匯入後列在總覽的待確認）</summary><ul class="sm">${unread.map(x => `<li>${esc(x.t)} <span class="mute">— ${esc(x.why)}</span></li>`).join('')}</ul></details>` : ''}
    ${field('title', '工單標題', r.doc.meta.batchTitle, 1)}
    ${videos.map(video).join('')}
    <div class="e">${btn('pasteBack', '回去改原文')}${btn('pasteSave', '確認匯入', 'go')}</div>`);
  d.classList.add('pv');
}
function readPreview() {
  const doc = PV.doc;
  for (const el of document.querySelectorAll('dialog [data-pv]')) {
    if (el.value === el.defaultValue) continue; // 沒改的欄位維持判讀結果
    const [a, b, k] = el.dataset.pv.split('.'), val = el.value.trim();
    if (a === 'title') { if (val) { doc.meta.batchTitle = val; if (doc.videos.length === 1) doc.videos[0].title = val; } }
    else if (a === 'd') doc.videos[+b].delivery[k] = { value: val, source: val ? 'confirmed' : 'missing', note: '' };
    else {
      const s = doc.videos[+a].storyboard[+b], list = PV_LISTS.find(x => x[0] === k);
      if (!list) { s[k] = val; continue; }
      const names = val.split(/[、\n]/).map(x => x.trim()).filter(Boolean), old = s.assets.filter(list[2]);
      s.assets = [...s.assets.filter(x => !list[2](x)), ...names.map(n => old.find(x => (x.label || x.path) === n) || { role: 'reference', tag: k === 'img' ? '分鏡圖' : '素材說明', label: n, path: '', timeRange: '', note: '' })];
    }
  }
  return doc; // 素材清單在 addDoc 時依分鏡重建
}
const nextStep = why =>/不支援/.test(why) ? '請改用 .xlsx、.pptx、.docx、.pdf、.html、.txt、.md，或按「貼上文字」直接貼內容。' : /太大/.test(why) ? '請刪掉大圖或拆成幾個檔案再匯入。' : /貼上文字|另存/.test(why) ? '' : '請確認檔案能用原本的軟體打開，另存一份新檔再匯入；或按「貼上文字」直接貼內容。';
function imgLine(m) {
  if (!m) return '';
  const skip = Object.entries(m.skipped), n = skip.reduce((a, x) => a + x[1], 0);
  if (!m.got && !n) return '<p class="sm mute">圖片：這個檔案裡沒有抓到圖片。</p>';
  const over = overCap(m);
  return `<p class="sm">圖片：擷取到 ${m.got} 張，對應到分鏡 ${m.placed} 張，未對應 ${m.loose} 張${m.loose ? '（到「素材」章指派）' : ''}。${n ? `另有 ${n} 張沒有匯入：${esc(skip.map(x => x[0] + ' ' + x[1] + ' 張').join('、'))}。` : ''}</p>${over ? `<p class="note">${esc(over)}</p>` : ''}`;
}
// 超過張數上限時要講清楚，匯入結果和工單總覽都顯示
function overCap(m) {
  const n = m.skipped[`超過 ${Images.MAX} 張上限`] || 0;
  return n ? `圖片超過上限：每份工單最多匯入 ${Images.MAX} 張，這次匯入 ${m.got} 張，有 ${n} 張沒有匯入。缺的圖可以打開工單後把圖檔拖進去補上。` : '';
}
function resultDlg(done, bad, extra) {
  dlg(`<h2>${bad.length ? (done.length ? '部分檔案匯入成功' : '匯入沒有成功') : '匯入完成'}</h2>
    ${done.map(s => `<div class="res"><b>✓ ${esc(s.title)}</b><span class="sm mute">${esc(s.name)}</span><p>找到 ${s.videos} 支影片、${s.shots} 鏡；交付規格讀到 ${s.got} / ${s.total} 項。</p>${s.need.length ? `<p class="sm">待確認：${esc(s.need.join('、'))}</p>` : ''}${s.unsure.length ? `<ul class="sm">${s.unsure.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${imgLine(s.imgs)}${s.wantPics && done.length === 1 ? `<p class="sm">有 ${s.wantPics} 鏡寫了分鏡圖檔名但還沒有圖。圖片要另外加：${btn('addPics', '選圖片檔加入', 'xs')}</p>` : ''}${s.unread?.length ? `<details><summary>有 ${s.unread.length} 行原文沒判讀到（也列在總覽，請核對）</summary><ul class="sm">${s.unread.map(x => `<li>${esc(x.t)} <span class="mute">— ${esc(x.why)}</span></li>`).join('')}</ul></details><p class="sm">沒讀到的很多？可以先請 AI 整理再匯入一次：${btn('aiPrompt', '複製 AI 整理提示詞', 'xs')}</p>` : ''}<details><summary>看判讀結果（哪段被判成什麼）</summary><ul class="sm">${s.read.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details></div>`).join('')}
    ${bad.map(b => `<div class="res bad" role="alert"><b>✗ ${esc(b.name)}</b><p>原因：${esc(b.why)}</p>${nextStep(b.why) ? `<p class="sm">下一步：${nextStep(b.why)}</p>` : ''}<p class="sm mute">這個檔案沒有建立任何工單。</p></div>`).join('')}
    ${extra.length ? `<p class="sm">${esc(extra.join('；'))}</p>` : ''}${!done.length && !bad.length && !extra.length ? '<p>沒有可匯入的內容。</p>' : ''}`);
}
async function importFiles(files) {
  if (importing) return toast('上一批還在轉換，請稍候');
  importing = true;
  await leave();
  let last, ok = 0, n = 0; const bad = [], done = [], extra = new Set();
  // 一起選的圖片檔等工單匯入完，再照檔名放到分鏡
  const pics = [...files].filter(f => IMG_FILE.test(f.name));
  // 品牌預設先匯入，同批的工單才套得到
  const queue = [...files].filter(f => !IMG_FILE.test(f.name)).sort((a, b) => /\.json$/i.test(b.name) - /\.json$/i.test(a.name));
  for (const f of queue) {
    try {
      progress(n++, queue.length, f.name);
      await new Promise(r => setTimeout(r, 60)); // 讓進度畫面先出現
      const isJson = /\.json$/i.test(f.name), ext = (f.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '';
      if (ext && !EXTS.includes(ext)) throw new Error(`不支援 .${ext} 格式`);
      // 本工具匯出的 .html 內含工單資料，可能比一般工單大（含圖片），先放寬到和備份一樣
      const isHtml = ext === 'html' || ext === 'htm', cap = isJson || isHtml ? 300 : 40;
      if (f.size > cap * 1048576) throw new Error(`檔案太大（上限 ${cap} MB）`);
      if (!f.size) throw new Error('檔案是空的');
      const bytes = new Uint8Array(await f.arrayBuffer()), emb = isHtml && embedOf(bytes);
      if (isHtml && !emb && f.size > 40 * 1048576) throw new Error('檔案太大（上限 40 MB）');
      if (emb) {
        // 從本工具匯出的 HTML：直接還原裡面的工單（含圖片、編輯過的內容），不重新判讀
        let j; try { j = JSON.parse(emb); } catch { throw new Error('匯出檔裡的工單資料損壞，讀不出來'); }
        if (S.list.some(x => x.title === j?.meta?.batchTitle)) extra.add('同名工單已存在，另存新的一份');
        last = await addDoc(j); ok++; done.push(summaryOf(f.name, last.doc));
      } else if (isJson) {
        let j; try { j = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error('JSON 內容損壞，讀不出來'); }
        if (j.type === 'konjac-backup') {
          let skip = 0;
          // 全部檢查過才寫入，壞掉的備份不會只還原一半
          for (const doc of (j.orders || []).map(Safe.doc)) {
            const key = doc.videos.map(v => v.code + v.title).join(' ');
            if (S.list.some(r => r.title === doc.meta.batchTitle && r.n === doc.videos.length && r.vids === key)) { skip++; continue; }
            last = await addDoc(doc); ok++; done.push(summaryOf(f.name, last.doc));
          }
          if (skip) extra.add(`${skip} 份工單已存在，已略過`);
          if (Array.isArray(j.brands)) await mergeBrands(j.brands);
          if (Array.isArray(j.reminders)) { const have = new Set(S.rem.map(x => x.id)); const add = j.reminders.filter(x => x && typeof x.title === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && !have.has(String(x.id))).map(x => ({ id: String(x.id || newId()).slice(0, 40), title: x.title.slice(0, 200), date: x.date, time: /^\d{2}:\d{2}$/.test(x.time) ? x.time : '', oid: '', done: !!x.done })); S.rem.push(...add); await saveRem(); }
          if (Array.isArray(j.words)) { S.words = [...new Set([...S.words, ...Safe.strs(j.words)])]; await Store.set('words', S.words); }
          extra.add('備份已還原');
        } else if (Array.isArray(j.brands)) extra.add(`已匯入 ${await mergeBrands(j.brands)} 個品牌預設`);
        else { last = await addDoc(j); ok++; done.push(summaryOf(f.name, last.doc)); }
      } else {
        const r = await Parser.parseInput({ bytes, fileName: f.name, brands: S.brands });
        if (!r.doc.videos.some(v => v.storyboard.length)) throw new Error('沒有讀到可用的內容（檔案是空的，或格式無法辨識）');
        const imgs = await Images.place(r.doc, await Images.collect(f.name, bytes), toJpeg);
        if (S.list.some(x => x.title === r.doc.meta.batchTitle)) extra.add('同名工單已存在，另存新的一份');
        const info = summaryOf(f.name, r.doc), over = overCap(imgs); // 圖片超量的提示只在結果裡列一次
        if (over) r.doc.meta.warnings.push(over);
        last = await addDoc(r.doc, true); ok++; done.push({ ...info, ...summaryOf(f.name, last.doc), unsure: info.unsure, imgs });
      }
    }
    catch (e) { bad.push({ name: f.name, why: e.message }); }
  }
  importing = false;
  document.querySelector('dialog')?.remove();
  if (ok === 1) show(last); else { if (ok) S.view = 'home'; render(); }
  if (pics.length && ok === 1) {
    if (done[0].imgs && !done[0].imgs.got && !Object.keys(done[0].imgs.skipped).length) delete done[0].imgs; // 圖是另外給的，不用說「檔案裡沒抓到」
    extra.add(await addImages(pics, true));
    done[0].wantPics = V().storyboard.filter(s => !s.image && s.assets.some(a => a.tag === '分鏡圖')).length;
  } else if (pics.length) extra.add(`${pics.length} 張圖片沒有加入：一次只匯入一份工單時才知道要放哪一份，請打開工單後再把圖拖進去`);
  resultDlg(done, bad, [...extra]);
}
const IMG_FILE = /\.(png|jpe?g|webp|gif|bmp)$/i;
// 找匯出檔裡的工單資料（A.xHtml 放進 #embedded 的 JSON）；一般網頁沒有這段，回傳空字串
const embedOf = bytes => ((new TextDecoder().decode(bytes).match(/<script type="application\/json" id="embedded">([\s\S]*?)<\/script>/) || [])[1] || '').trim();
async function mergeBrands(list) { const b = Safe.brands(list); S.brands = [...S.brands.filter(x => !b.some(y => y.id === x.id)), ...b]; await Store.set('brands', S.brands); return b.length; }
// 檔案選擇器共用同一個掛在頁面上的 input：沒掛上去的 input 在部分瀏覽器點了不會開
let fileIn, picked = 0;
function pick(accept, multi, fn) {
  if (Date.now() - picked < 800) return; // 連點不重複開
  picked = Date.now();
  if (!fileIn) { fileIn = document.createElement('input'); fileIn.type = 'file'; fileIn.id = 'filepick'; fileIn.hidden = true; document.body.append(fileIn); }
  fileIn.accept = accept; fileIn.multiple = multi; fileIn.value = '';
  fileIn.onchange = () => { const f = [...fileIn.files]; fileIn.value = ''; picked = 0; if (f.length) fn(f); };
  fileIn.click();
}
// 一次加多張圖：照工單寫的檔名或檔名裡的鏡號放到分鏡，對不上的放「未對應圖片」
async function addImages(files, quiet) {
  if (S.ro || S.view !== 'order' || !S.doc) return toast('請先打開要放圖的工單');
  const here = V(); if (lk(here, 'board', 'assets')) return toast('分鏡或素材頁已鎖定，請先解除');
  const shots = S.doc.videos.flatMap(v => v.storyboard); let placed = 0, loose = 0, full = 0, bad = 0;
  for (const f of [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
    let img; try { img = await toJpeg(f); } catch { bad++; continue; }
    const s = Images.byName(shots, f.name, here.storyboard, S.doc.videos);
    if (s && !s.image) { s.image = img; placed++; }
    else if ((here.extraImages ||= []).length < Images.MAX) { here.extraImages.push({ image: img, from: f.name.slice(0, 120) }); loose++; }
    else full++;
  }
  dirty(); render(true);
  const msg = `圖片 ${files.length} 張：放到分鏡 ${placed} 張${loose ? `，未對應 ${loose} 張（到「素材」章指派）` : ''}${full ? `，${full} 張超過未對應圖片 ${Images.MAX} 張上限沒有加入` : ''}${bad ? `，${bad} 張讀不出來` : ''}`;
  if (!quiet) toast(msg);
  return msg;
}
// 指派未對應圖片；原本那一鏡有圖就換回清單
function assignImage(k, i) {
  const v = V(), s = v.storyboard[i], x = v.extraImages[k]; if (!s || !x) return;
  if (s.image) v.extraImages[k] = { image: s.image, from: `原本在第 ${i + 1} 鏡` }; else v.extraImages.splice(k, 1);
  s.image = x.image; dirty(); render(true); toast(`已放到第 ${i + 1} 鏡`);
}
async function setImage(i, file) {
  if (lk(V(), 'board')) return toast('分鏡頁已鎖定，請先解除');
  try {
    if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) throw new Error('請用 PNG、JPG 或 WebP 圖片');
    V().storyboard[i].image = await toJpeg(file); dirty(); render(true);
  } catch (e) { toast('圖片無法加入：' + e.message); }
}
async function toJpeg(file) {
    const bm = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height); // 重新編碼，同時清掉 EXIF / GPS
    return c.toDataURL('image/jpeg', 0.84);
}

/* ---------- 對話框 ---------- */
function dlg(html) {
  document.querySelector('dialog')?.remove();
  const d = document.createElement('dialog'); d.innerHTML = `<div class="f">${html}<div class="e">${btn('close', '關閉')}</div></div>`; document.body.append(d); d.addEventListener('close', () => d.remove());
  const foot = d.querySelector('.f > .e:last-child'), acts = foot.previousElementSibling;
  if (acts?.matches('.e:not([style])')) { acts.prepend(...foot.children); foot.remove(); }
  d.showModal(); return d;
}
function ask(title, body, yes) { return new Promise(ok => { const d = dlg(`<h2>${esc(title)}</h2><p>${esc(body)}</p><div class="e"><button type="button" class="btn go" data-yes>${yes}</button></div>`); d.querySelector('[data-yes]').onclick = () => { d.close(); d.remove(); ok(true); }; d.addEventListener('close', () => ok(false)); }); }
function exportDlg() {
  if (S.edit) { endEdit(); render(true); }
  const c = {}; Safe.mask(S.doc, S.words, c);
  const n = Object.entries(c), pics = S.doc.videos.reduce((a, v) => a + v.storyboard.filter(s => s.image).length, 0);
  dlg(`<h2>匯出這份工單</h2>
    <label class="o"><input type="radio" name="mk" value="1" checked><span><b>遮蔽版</b><br><span class="sm">${n.length ? '會遮蔽 ' + n.map(([k, x]) => `${k} ${x} 處`).join('、') + '。路徑只留檔名。' : '沒有偵測到路徑、Email、電話、網址、金鑰等敏感內容。'}</span></span></label>
    <label class="o"><input type="radio" name="mk" value="0"><span><b>完整版，限內部</b><br><span class="sm">保留所有路徑與連結。</span></span></label>
    <p class="sm mute">人名、檔名、未公開活動、禮包碼${pics ? `，以及 ${pics} 張圖片的內容` : ''}無法自動判斷，給外部前請自己看過。要固定遮蔽的字詞可在工單庫的「資料管理」設定。</p>
    <div class="e" style="justify-content:flex-start;align-items:center"><span class="sm">用 Excel 對照修改：</span>${btn('xCsvBoard', '分鏡表 CSV')}${btn('xCsvScript', '旁白字幕 CSV')}</div>
    ${pics || S.doc.videos.some(v => v.extraImages?.length) ? `<div class="e" style="justify-content:flex-start;align-items:center"><span class="sm">圖片照鏡序命名（01.jpg、02.jpg…）附圖片清單，可再拖回工單自動配對：</span>${btn('xPics', '下載圖片包 .zip')}</div>` : ''}
    <div class="e">${btn('xHtml', '下載單檔 HTML', 'go')}${btn('print', '列印 / PDF')}${btn('xJson', '下載 JSON')}</div>`);
}
// 開頭是 = + - @ 的儲存格加上單引號，避免 Excel 當成公式執行
const csvCell = x => { let s = String(x ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
// 不壓縮的 zip（圖片本來就是壓縮過的 JPG），檔名用 UTF-8
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  const head = (sig, n) => { const b = new DataView(new ArrayBuffer(n)); b.setUint32(0, sig, true); return b; };
  for (const [name, data] of files) {
    const nm = enc.encode(name), crc = crc32(data), h = head(0x04034b50, 30);
    h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
    const c = head(0x02014b50, 46);
    c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    parts.push(h, nm, data); dir.push(c, nm); off += 30 + nm.length + data.length;
  }
  const size = dir.reduce((a, x) => a + x.byteLength, 0), e = head(0x06054b50, 22);
  e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, e]);
}
function csvExport(kind, cols, cells) {
  const { doc, tag } = outDoc();
  const rows = [['影片編號', '影片標題', '鏡號', ...cols], ...doc.videos.flatMap(v => v.storyboard.map((s, i) => [v.code, v.title, pad(i + 1), ...cells(s)]))];
  if (download(`${nice(doc.meta.batchTitle)}_${kind}${tag}.csv`, '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv')) A.close();
}
const outDoc = () => { const r = document.querySelector('dialog input[name=mk]:checked'), m = !S.ro && (!r || r.value === '1'); return { doc: m ? Safe.mask(S.doc, S.words) : S.doc, tag: m ? '_遮蔽版' : '_完整版_限內部' }; };
const BPH = { name: '例如：範例遊戲', displayName: '例如：《範例遊戲》繁體中文版', keywords: '例如：範例遊戲，Example Game', 'defaults.rating': '例如：輔導級 12+，標章放左下角、顯示 5 秒', 'defaults.copyright': '例如：© 2026 Example Co., Ltd. All Rights Reserved.', 'defaults.specs': '例如：1920×1080（16:9）、1080×1920（9:16）', 'defaults.resizeRule': '例如：以 16:9 為主，其餘依安全區重新裁切', 'defaults.logo': '例如：右上角，全片顯示，不遮擋字幕', 'defaults.endcard': '例如：最後 3 秒，LOGO＋下載按鈕', 'defaults.frame': '例如：不加影片框', 'defaults.cta': '例如：立即下載', 'defaults.namingRule': '例如：日期_遊戲_版本_尺寸', defaultCompliance: '例如：不得出現競品名稱（一行一項）' };
function brandsDlg() {
  dlg(`<h2>品牌預設</h2><p class="sm mute">工單沒寫的交付規格（分級、CR、LOGO、尾卡…），會用這裡的內容補上並標成「自動帶入」。只存在這台裝置，不會放上 GitHub。</p>
    <ol class="sm"><li>按「新增品牌」，每個欄位都有範例文字可參考。</li><li>「偵測關鍵字」填工單裡會出現的遊戲名稱，之後匯入的工單才會自動套用。</li><li>沒有現成資料？先「下載範本」，照格式改好再用「匯入品牌檔」。</li></ol>
    <div class="e" style="justify-content:flex-start">${btn('brAdd', '新增品牌', 'go')}${btn('brTemplate', '下載範本')}${btn('brImport', '匯入品牌檔')}${S.brands.length ? btn('brExport', '匯出') : ''}</div>${S.brands.length ? '' : '<p class="sm mute">還沒有品牌預設。</p>'}
    ${S.brands.map((b, i) => `<details><summary><b>${esc(b.name)}</b></summary><div class="f" style="margin-top:10px">${[['name', '名稱'], ['displayName', '顯示全名'], ['keywords', '偵測關鍵字（用逗號分開）'], ...Object.entries(DL).filter(x => x[0] !== 'dueDate').map(([k, l]) => ['defaults.' + k, l]), ['defaultCompliance', '固定提醒（一行一項）']].map(([k, l]) => { const x = k.startsWith('defaults.') ? b.defaults[k.slice(9)] : b[k]; return `<label class="sm">${l}<textarea class="in" style="min-height:38px" rows="1" placeholder="${esc(BPH[k] || '')}" data-brand="${i}.${k}">${esc(Array.isArray(x) ? x.join(k === 'keywords' ? '，' : '\n') : x)}</textarea></label>`; }).join('')}<div class="e">${S.doc && S.view === 'order' ? btn('brApply', '套用到目前工單', 'xs', b.id) : ''}${btn('brDel', '刪除品牌', 'xs bad', i)}</div></div></details>`).join('')}`);
}
function safetyDlg() {
  dlg(`<h2>資料管理</h2><ul class="sm"><li>工單、圖片、品牌預設只存在這台裝置的瀏覽器，沒有伺服器、Cookie 或追蹤；頁面的安全規則（CSP）也禁止程式對外傳送資料。</li><li>換裝置不會自動同步，清除瀏覽資料也會一起清掉，請定期備份。公用電腦用完請按「清除全部資料」。</li></ul>
    <details open><summary><b>① 備份與還原</b></summary><ol class="sm"><li>按「下載完整備份」，會得到 <b>工單備份_內部_日期.json</b>（含工單、圖片、品牌預設、遮蔽字詞）。</li><li>換電腦、換瀏覽器或資料被清掉後，開啟<b>同一個網頁</b>，按「還原備份」選這個檔案即可讀回。</li><li>還原是「加進」現有清單，不會覆蓋；工單名稱與影片內容都相同的會自動略過，不會重複。</li></ol></details>
    <details open><summary><b>② 固定遮蔽字詞</b></summary><p class="sm mute">匯出「遮蔽版」時，下面這些字會自動變成 ＊＊＊。適合人名、未公開角色代號、內部專案名。一行填一個，不分大小寫；路徑、Email、電話、網址會自動遮蔽，不必填。</p><textarea class="in" id="words" placeholder="範例（照格式填自己的）：&#10;王小明&#10;PROJECT-X&#10;未公開角色代號">${esc(S.words.join('\n'))}</textarea></details>
    <details><summary><b>③ 品牌預設</b></summary><ol class="sm"><li>按「品牌預設」→「新增品牌」，欄位內有範例文字可參考，也可先「下載範本」。</li><li>填好遊戲名稱關鍵字與分級、CR、LOGO、尾卡等常用規格。</li><li>之後匯入的工單若沒寫這些規格，會自動帶入並標示「自動帶入」，請到交付頁確認。</li></ol></details>
    <div class="e" style="justify-content:flex-start">${btn('backup', '下載完整備份', 'go')}${btn('import', '還原備份')}${btn('brands', '品牌預設')}</div><p class="sm mute">備份檔含未遮蔽的內容，請勿放到 GitHub 或公開空間。</p>`).querySelector('.f > .e:last-child').insertAdjacentHTML('afterbegin', btn('wipe', '清除全部資料', 'bad'));
}
/* ---------- 列印 ---------- */
function fillPrint(doc) {
  PRINT = true; const keep = S.doc; S.doc = doc;
  $('#print').innerHTML = doc.videos.map((v, i) => pages(v).filter(p => !p[0].startsWith('shot')).map(p => pageHtml(p[0], v, i)).join('')).join('');
  S.doc = keep; PRINT = false;
}
addEventListener('beforeprint', () => { if (!$('#print').innerHTML && S.doc) fillPrint(outDoc().doc); });
addEventListener('afterprint', () => { $('#print').innerHTML = ''; });

/* ---------- 日曆與提醒 ---------- */
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const todayS = () => ymd(new Date());
const parseDue = t => { const m = String(t || '').match(/(\d{4})\s*[-\/.年]\s*(\d{1,2})\s*[-\/.月]\s*(\d{1,2})/); return m ? m[1] + '-' + pad(m[2]) + '-' + pad(m[3]) : ''; };
const orderName = id => { const r = S.list.find(x => x.id === id); return r ? shortName(r) : ''; };
function events() {
  const dues = S.list.flatMap(r => { const gs = r.dues || (parseDue(r.due) ? [{ date: parseDue(r.due), codes: [] }] : []); return gs.map(g => { const key = gs.length > 1 ? r.id + '|' + g.date : r.id; return { k: 'due', id: 'd' + key, dkey: key, date: g.date, time: '', title: shortName(r) + (gs.length > 1 && g.codes.length ? '（' + g.codes.join('、') + '）' : ''), oid: r.id, done: !!S.cfg.dueDone?.[key], proj: proj(r).name }; }); }).filter(e => !S.cfg.dueHide?.[e.dkey]);
  const rems = S.rem.map(x => ({ k: 'rm', id: x.id, date: x.date, time: x.time || '', title: x.title, oid: x.oid || '', done: !!x.done, proj: (S.list.find(r => r.id === x.oid) ? proj(S.list.find(r => r.id === x.oid)).name : x.proj || '') }));
  return [...dues, ...rems].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}
const hue = n => [...String(n)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
const projTag = n => n ? '<span class="pt" style="--h:' + hue(n) + '">' + esc(n) + '</span>' : '';
function alerts() { const t = todayS(), hi = addDays(t, S.cfg.lead), lo = addDays(t, -30); return events().filter(e => !e.done && (e.k === 'rm' ? e.date <= t : e.date >= lo && e.date <= hi)); }
function rel(d) { const t = todayS(), n = Math.round((new Date(d + 'T00:00') - new Date(t + 'T00:00')) / 864e5); return n === 0 ? '今天' : n === 1 ? '明天' : n > 1 ? n + ' 天後' : '逾期 ' + -n + ' 天'; }
const evRow = e => { const key = e.k === 'due' ? 'due:' + e.dkey : e.id; return '<div class="ei ' + e.k + (e.done ? ' done' : '') + '">' + '<button type="button" class="ck" data-act="remDone" data-arg="' + key + '" aria-pressed="' + !!e.done + '" aria-label="標記完成">' + (e.done ? svg('<path d="M5 12l5 5 9-10"/>') : '') + '</button>' + '<div>' + (e.k === 'due' ? '<span class="tag">交期</span> ' : '') + projTag(e.proj) + '<b>' + esc(e.title) + '</b><span class="sm mute">' + e.date.slice(5).replace('-', '/') + (e.time ? ' ' + e.time : '') + '　' + rel(e.date) + (e.k === 'rm' && e.oid && orderName(e.oid) ? '｜' + esc(orderName(e.oid)) : '') + '</span></div><span class="b">' + btn('dateEdit', '改日期', 'xs', (e.k === 'due' ? 'd|' + e.oid + '|' + e.date : 'r|' + e.id)) + (e.oid && S.list.some(r => r.id === e.oid) ? btn('open', '開啟', 'xs', e.oid) : '') + btn('remDel', '刪除', 'xs bad', key) + '</span></div>'; };
const list = (es, none) => es.length ? '<div class="eis">' + es.map(evRow).join('') + '</div>' : '<p class="sm mute">' + none + '</p>';
function calHtml() {
  const t = todayS(); if (!S.cm) { const n = new Date(); S.cm = { y: n.getFullYear(), m: n.getMonth() + 1 }; } if (!S.cd) S.cd = t;
  const { y, m } = S.cm, ev = events(), by = {}; for (const e of ev) (by[e.date] ||= []).push(e);
  const start = new Date(y, m - 1, 1 - new Date(y, m - 1, 1).getDay());
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), s = ymd(d), es = by[s] || [];
    return '<div class="cd' + (d.getMonth() !== m - 1 ? ' out' : '') + (s === t ? ' today' : '') + (s === S.cd ? ' sel' : '') + '" role="button" tabindex="0" data-act="calPick" data-arg="' + s + '" aria-label="' + s + '，' + es.length + ' 項"><span class="n num">' + d.getDate() + '</span><div class="evs">' + es.slice(0, 3).map(e => '<span class="ev ' + e.k + (e.done ? ' done' : '') + '" style="--h:' + hue(e.proj) + '" title="' + esc((e.proj ? e.proj + '｜' : '') + e.title) + '">' + esc(e.title) + '</span>').join('') + (es.length > 3 ? '<span class="more2">+' + (es.length - 3) + '</span>' : '') + '</div></div>'; }).join('');
  // 三區互不重複：待處理 → 當日（選到的那天）→ 未來事項
  const al = alerts(), alIds = new Set(al.map(e => e.id)), day = (by[S.cd] || []).filter(e => !alIds.has(e.id)), dayIds = new Set(day.map(e => e.id));
  const soon = ev.filter(e => !e.done && e.date > t && e.date <= addDays(t, 14) && !alIds.has(e.id) && !dayIds.has(e.id));
  return '<section class="page">' + hd(null, 'cal', '日曆與提醒', '', btn('remNew', svg(ICON.bell) + '新增提醒', 'go xs', S.cd) + btn('calIcs', '匯出 .ics', 'xs') + btn('calCfg', '提醒設定', 'xs')) +
    '<div class="cal"><div><div class="cnav"><button type="button" class="round" data-act="calGo" data-arg="-1" aria-label="上個月">' + ARROW[-1] + '</button><b class="num">' + y + ' 年 ' + m + ' 月</b><button type="button" class="round" data-act="calGo" data-arg="1" aria-label="下個月">' + ARROW[1] + '</button>' + btn('calGo', '今天', 'xs', 'today') + '</div>' +
    '<div class="cgrid">' + ['日', '一', '二', '三', '四', '五', '六'].map(w => '<span class="cw">' + w + '</span>').join('') + cells + '</div>' +
    '<div class="clg"><span class="li"><span class="ev due">交期</span>工單交期（自動）</span><span class="li"><span class="ev rm">提醒</span>自己新增的提醒</span>' + [...new Set(ev.map(e => e.proj).filter(Boolean))].map(n => '<span class="li"><i class="sw" style="--h:' + hue(n) + '"></i>' + esc(n) + '</span>').join('') + '</div></div>' +
    '<div class="cside"><div><h3 class="h3">待處理<span class="cnt">' + al.length + '</span></h3>' + list(al, '沒有逾期、今天或快到期的項目。') + '</div>' +
    '<div><h3 class="h3">當日<span class="cnt">' + day.length + '</span><span class="dt">' + S.cd.slice(5).replace('-', '/') + '</span></h3>' + list(day, '這天沒有其他項目。') + '</div>' +
    '<div><h3 class="h3">未來事項<span class="cnt">' + soon.length + '</span><span class="dt">14 天內</span></h3>' + list(soon, '未來兩週沒有排定的項目。') + '</div></div></div></section>';
}
function remDlg(date) {
  dlg('<h2>新增提醒</h2><label class="fl"><span>提醒內容</span><input class="in" id="rt" placeholder="例如：確認尾卡素材"></label><div class="fg" style="grid-template-columns:1fr 1fr"><div class="fl" role="group" aria-label="日期"><span>日期</span>' + dpHtml('rd', date || todayS()) + '</div><div class="fl" role="group" aria-label="時間"><span>時間（選填）</span>' + tpHtml('rtm', '') + '</div></div><div class="fl" role="group" aria-label="關聯工單"><span>關聯工單（選填）</span>' + dd('ro', '', [['', '不關聯工單'], ...S.list.map(r => [r.id, shortName(r)])], { fixed: 1 }) + '</div><div class="fl" role="group" aria-label="主專案"><span>主專案（沒關聯工單時可自己選）</span>' + dd('rp', '', [['', '不指定'], ...[...tree(S.list).keys()].map(k => [k, k])], { fixed: 1 }) + '</div><div class="e">' + btn('remSave', '儲存', 'go') + '</div>');
}
const WK = ['日', '一', '二', '三', '四', '五', '六'];
const weekday = s => '（' + WK[new Date(s + 'T00:00').getDay()] + '）';
const dpLabel = v => v.replace(/-/g, '/') + weekday(v);
// 顯示用：完整日期附星期；缺年份的原字串照樣顯示並註明
const dueText = t => { if (!t) return ''; const iso = parseDue(t); return iso ? iso + weekday(iso) : t + '（日期不完整）'; };
// 只有「月/日」時，讓日曆直接開在下一個符合的月份
function guessDue(t) { const m = String(t || '').match(/(\d{1,2})\s*[\/月.-]\s*(\d{1,2})/); if (!m || m[1] > 12 || m[2] > 31) return ''; const y = new Date().getFullYear(), s = y + '-' + pad(m[1]) + '-' + pad(m[2]); return s < todayS() ? y + 1 + s.slice(4) : s; }
async function setDue(date) {
  V().delivery.dueDate = { value: date, source: date ? 'confirmed' : 'missing', note: '' };
  if (S.row) for (const key of [S.row.id, S.row.id + '|' + date]) { delete S.cfg.dueDone?.[key]; delete S.cfg.dueHide?.[key]; }
  dirty(); render(true); await flush(); await saveRem(); render(true);
  toast(date ? '交付日期已改為 ' + date : '已清除交付日期');
}
// 分級：把既有文字拆成「分級」＋「補充說明」，改選分級時說明保留
const GRADES = [['普遍級', /^(普遍級|普級)/], ['保護級', /^(保護級|護\s*6?\s*級)/], ['輔導12歲級', /^(輔導?\s*級?\s*12\s*(\+|歲)?\s*級?|12\s*\+)/], ['輔導15歲級', /^(輔導?\s*級?\s*15\s*(\+|歲)?\s*級?|15\s*\+)/], ['限制級', /^(限制級|限\s*18\s*(\+|歲)?\s*級?)/], ['不適用', /^(不適用|不需要|無需|免標)/]];
function splitRating(t) { const s = String(t || '').trim(); for (const [g, re] of GRADES) { const m = s.match(re); if (m) return [g, s.slice(m[0].length).replace(/^[\s，,、；;：:]+/, '')]; } return [s ? '自訂' : '', s]; }
const joinRating = (g, rest) => g + (rest ? (!g || /^[（(]/.test(rest) ? '' : '，') + rest : '');
function writeRating(value) { V().delivery.rating = { ...V().delivery.rating, value, source: value.trim() ? 'confirmed' : 'missing' }; dirty(); }
function setGrade(g) {
  const old = V().delivery.rating.value, [was, rest] = splitRating(old);
  if (g === '自訂') S.rc = S.row?.id + ':' + S.vi;
  else { const custom = S.rc === S.row?.id + ':' + S.vi || was === '自訂'; S.rc = ''; writeRating(joinRating(g, custom ? splitRating(old)[1] : rest)); }
  render(true);
}
const dpHtml = (id, val, o = {}) => { const [y, m] = (val || o.view || todayS()).split('-').map(Number); return '<div class="dp dd" data-y="' + y + '" data-m="' + m + '"' + (o.due ? ' data-due="1"' : '') + '><input type="hidden" id="' + id + '" value="' + esc(val || '') + '"><button type="button" class="in ddb" data-act="dpOpen" aria-haspopup="dialog" aria-expanded="false"><span>' + (val ? dpLabel(val) : '選擇日期') + '</span>' + svg(ICON.cal) + '</button><div class="dpp" hidden></div></div>'; };
function dpDraw(w) {
  const y = +w.dataset.y, m = +w.dataset.m, sel = w.querySelector('input').value, t = todayS(), start = new Date(y, m - 1, 1 - new Date(y, m - 1, 1).getDay());
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), s = ymd(d); return '<button type="button" class="dpc' + (d.getMonth() !== m - 1 ? ' out' : '') + (s === t ? ' today' : '') + (s === sel ? ' sel' : '') + '" data-act="dpPick" data-arg="' + s + '">' + d.getDate() + '</button>'; }).join('');
  w.querySelector('.dpp').innerHTML = '<div class="dph"><button type="button" class="round" data-act="dpGo" data-arg="-1" aria-label="上個月">' + ARROW[-1] + '</button><b class="num">' + y + ' 年 ' + m + ' 月</b><button type="button" class="round" data-act="dpGo" data-arg="1" aria-label="下個月">' + ARROW[1] + '</button></div><div class="dpg">' + WK.map(x => '<span class="cw">' + x + '</span>').join('') + cells + '</div><div class="dpf">' + btn('dpToday', '今天', 'xs') + btn('dpClear', '清除', 'xs') + '</div>';
}
function dpSet(t, v) { const w = t.closest('.dp'); w.querySelector('input').value = v; const [py, pm] = (v || todayS()).split('-').map(Number); w.dataset.y = py; w.dataset.m = pm; w.querySelector('.ddb span').textContent = v ? dpLabel(v) : '選擇日期'; const p = w.querySelector('.dpp'); p.hidden = true; w.querySelector('.ddb').setAttribute('aria-expanded', false); if (w.dataset.due) setDue(v); }
const tpHtml = (id, val) => { const [h, mi] = (val || '').split(':'); return '<div class="fg" style="grid-template-columns:1fr 1fr"><input type="hidden" id="' + id + '" value="' + esc(val || '') + '">' + dd(id + 'h', h || '', [['', '不指定'], ...Array.from({ length: 24 }, (_, i) => [pad(i), pad(i) + ' 時'])], { fixed: 1, tp: id }) + dd(id + 'm', mi || '00', Array.from({ length: 12 }, (_, i) => [pad(i * 5), pad(i * 5) + ' 分']), { fixed: 1, tp: id }) + '</div>'; };
function tpSync(id) { const h = $('#' + id + 'h').value, m = $('#' + id + 'm').value; $('#' + id).value = h === '' ? '' : h + ':' + (m || '00'); }
const saveRem = () => Promise.all([Store.set('rem', S.rem), Store.set('remcfg', S.cfg)]).catch(() => {});
function banner(title, body) { const b = $('#remind'); if (!b) return toast(title + '：' + body); b.innerHTML = svg(ICON.bell) + '<div><b>' + esc(title) + '</b><span class="sm">' + esc(body) + '</span></div>' + btn('cal', '查看', 'xs go') + btn('bannerClose', '關閉', 'xs'); b.hidden = false; }
// 提示音：Web Audio 合成三聲短音，不載入任何檔案；瀏覽器要求先有一次點擊才能發聲
let AC; const audio = () => AC ||= new (window.AudioContext || window.webkitAudioContext)();
document.addEventListener('pointerdown', () => { try { audio().resume(); } catch {} }, { once: true });
function beep() {
  try {
    const c = audio(); if (c.state === 'suspended') c.resume();
    [880, 1175, 880].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + i * 0.28; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24); o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + 0.26); });
  } catch {}
}
function tick(first) {
  const a = alerts(), b = document.querySelector('.calbadge'); if (b) { b.textContent = a.length; b.hidden = !a.length; }
  const n = new Date(), t = todayS(), hm = pad(n.getHours()) + ':' + pad(n.getMinutes());
  const fire = (title, body) => {
    banner(title, body); if (S.cfg.sound) beep();
    if (S.cfg.notify && 'Notification' in window && Notification.permission === 'granted') try { new Notification(title, { body, requireInteraction: true }); } catch {}
    if (document.hidden) { const old = document.title.replace(/^🔔 /, ''); document.title = '🔔 ' + title; document.addEventListener('visibilitychange', () => { document.title = old; }, { once: true }); }
  };
  if (first && a.length) fire('提醒', '有 ' + a.length + ' 項待處理（含今天與快到期）');
  tick.f ||= new Set();
  for (const r of S.rem) if (!r.done && r.date === t && r.time && r.time <= hm && !tick.f.has(r.id) && (first ? false : true)) { tick.f.add(r.id); fire('提醒 ' + r.time, r.title); }
  if (first) for (const r of S.rem) if (r.date === t && r.time && r.time <= hm) tick.f.add(r.id);
}

/* ---------- 新手導覽 ---------- */
const T = { open: false, i: 0 };
const TOUR = [
  { t: '歡迎使用', b: '帶你走一遍：匯入工單 → 看分鏡 → 確認交付 → 匯出。按「？」可隨時重看，按 ✕ 可關閉。' },
  { t: '① 匯入工單', b: '按「匯入工單」，或直接把 Excel、PPT、Word、PDF、HTML 檔拖進來。檔案只在這台裝置處理，不會上傳。', sel: '.rail .imp', go: 'home', noRo: 1 },
  { t: '② 工單庫與專案', b: '轉好的工單依「主專案 → 語系」整理在清單裡；在工單庫可改主專案名稱、釘選或刪除。', sel: '#rows', go: 'home', noRo: 1 },
  { t: '③ 章節導覽', b: '上方 1–5 依序是總覽、分鏡、旁白字幕、素材、交付，照順序看就不會漏。也可按數字鍵快速切換。', sel: '.tabs', go: 'overview' },
  { t: '④ 編輯與鎖定', b: '每頁右上角可編輯內容；確認好的頁面可以鎖定，避免誤改。', sel: '.page .tools', go: 'board', noRo: 1 },
  { t: '⑤ 匯出給外部', b: '「匯出」可下載單檔 HTML、PDF 或 JSON，預設會遮蔽路徑、Email 等敏感內容。', sel: '.top [data-act=export],.top [data-act=print]', go: 'delivery' },
  { t: '⑥ 日曆與提醒', b: '「日曆與提醒」會把每份工單的交期放上日曆，也能自己新增提醒；快到期的項目會在按鈕上顯示紅色數字。', sel: '.rail .cal', go: 'cal', noRo: 1 },
  { t: '⑦ 資料管理與備份', b: '在工單庫按「資料管理」，可設定固定遮蔽字詞、品牌預設，並下載完整備份。', sel: '[data-act=safety]', go: 'home', noRo: 1 }
];
const tsteps = () => TOUR.filter(x => !(S.ro && x.noRo));
function tourDraw() {
  document.querySelectorAll('.tour-hl').forEach(x => x.classList.remove('tour-hl'));
  const p = $('#tour'), h = $('#help'); if (!p) return;
  h.hidden = T.open; p.hidden = !T.open; if (!T.open) return;
  const st = tsteps(), n = st.length; T.i = Math.min(T.i, n - 1); const x = st[T.i], el = x.sel && document.querySelector(x.sel);
  if (el) { el.classList.add('tour-hl'); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  p.innerHTML = `<h3><span>${x.t}</span><button type="button" class="x" data-act="tourClose" aria-label="關閉導覽" title="關閉導覽">✕</button></h3><p>${x.b}</p>${S.row?.demo && S.view === 'order' ? '<p class="sm mute">這是導覽用的示範工單，不會存進工單庫。</p>' : ''}<div class="dots" aria-hidden="true">${st.map((_, k) => `<i class="${k === T.i ? 'on' : ''}"></i>`).join('')}</div><div class="e"><button type="button" class="btn xs" data-act="tourGo" data-arg="-1"${T.i ? '' : ' disabled'}>上一步</button><span class="sm mute num">${T.i + 1} / ${n}</span>${T.i < n - 1 ? btn('tourGo', '下一步', 'xs go', 1) : btn('tourClose', '完成', 'xs go')}</div><button type="button" class="more3" data-act="about">說明與常見問題</button>`;
}

// 導覽換步時一起換畫面。還沒開工單就用示範工單（demo：不存檔）
const here = () => [S.view, S.view === 'order' ? S.row?.id : '', S.view === 'order' ? S.page : ''].join();
async function tourNav() {
  const to = tsteps()[T.i]?.go;
  if (!to) return tourDraw();
  await leave();
  T.from ||= { view: S.view, row: S.row, doc: S.doc, vi: S.vi, page: S.page };
  if (to === 'home' || to === 'cal') S.view = to;
  else {
    if (S.view !== 'order') {
      const f = T.from;
      if (f.view === 'order') Object.assign(S, { row: f.row, doc: f.doc, vi: f.vi });
      else { const doc = Safe.doc(SAMPLE); doc.videos.forEach(rebuild); Object.assign(S, { row: { ...rowOf('tour-demo', doc), demo: true }, doc, vi: 0 }); }
      S.view = 'order'; S.edit = false; S.page = to; histStart();
    }
    S.page = to;
  }
  render(); T.at = here();
}
// 結束導覽：回到開始前的畫面；中途自己跳去別處就留在原地
function tourBack() {
  const f = T.from, stay = here() !== T.at && !(S.view === 'order' && S.row?.demo);
  T.from = null;
  if (!f || stay) return tourDraw();
  Object.assign(S, f); S.edit = false;
  if (S.view === 'order') histStart();
  render();
}

/* ---------- 動作 ---------- */
const A = {
  go(a) { if (chap(a) !== chap(S.page)) endEdit(); S.page = a; render(); },
  view(a) { if (a === 'shot') S.page = 'shot:0'; else { S.bv = a; S.page = 'board'; Store.set('bv', a).catch(() => {}); } render(); },
  fold(k) { const b = [...document.querySelectorAll('[data-act=fold]')].find(x => x.dataset.arg === k); S.fold[k] = b?.getAttribute('aria-expanded') !== 'true'; render(true); },
  lf(a) { S.lf = a; render(true); },
  // 主專案改名：預設直接改文字；合併到已有專案是另一個選項
  editProj(k) {
    const others = [...tree(S.list).keys()].filter(x => x !== k);
    const d = dlg(`<h2>修改主專案名稱</h2><p class="sm mute">這個主專案底下的工單會一起改名。</p><label class="fl"><span>主專案名稱</span><input class="in" id="epn" value="${esc(k)}" maxlength="120"></label>${others.length ? `<details class="epm"><summary>或合併到已有的主專案</summary><div class="fl" role="group" aria-label="合併到"><span>合併到</span>${dd('epm', '', [['', '不合併'], ...others.map(x => [x, x])], { fixed: 1 })}</div><p class="sm mute">選了就以這裡為準，上面的名稱不用改。</p></details>` : ''}<div class="e">${btn('editProjGo', '儲存', 'go', k)}</div>`);
    d.querySelector('[data-act=close]').textContent = '取消';
    const i = $('#epn'); i.focus(); i.select();
  },
  async editProjGo(k) {
    const merge = $('#epm')?.value || '', n = merge || $('#epn').value.trim().replace(/\s+/g, ' ');
    if (!n) return toast('主專案名稱不能空白');
    if (n === k) { A.close(); return toast('名稱沒有變更'); }
    const rows = S.list.filter(r => proj(r).name === k), exists = [...tree(S.list).keys()].includes(n);
    if (exists && !await ask(`合併到「${n}」？`, `已經有叫「${n}」的主專案。「${k}」的 ${rows.length} 份工單會併進去，「${k}」不再單獨列出。`, '合併')) return;
    for (const r of rows) await setMeta(r.id, { project: n, lang: proj(r).lang });
    A.close(); render(true); toast(exists ? `已合併到「${n}」` : '已更新主專案名稱');
  },
  editOrder(id) { const r = S.list.find(x => x.id === id), p = proj(r); dlg(`<h2>編輯工單資料</h2><label>主專案名稱${projSel('ep', p.name)}</label><div class="fl" role="group" aria-label="語系"><span>語系</span>${dd('el', p.lang, Safe.LANGS, { fixed: 1 })}</div><label>工單名稱<input class="in" id="et" value="${esc(r.title)}"></label><div class="e">${btn('editOrderGo', '儲存', 'go', id)}</div>`); },
  async editOrderGo(id) { const project = readProj('ep'), batchTitle = $('#et').value.trim(); if (!project || !batchTitle) return toast('名稱不能空白'); await setMeta(id, { project, batchTitle, lang: $('#el').value }); A.close(); render(true); toast('已儲存'); },
  lock() { const v = V(), k = chap(S.page); endEdit(); v.locks = { ...v.locks, [k]: !v.locks?.[k] }; dirty(); render(true); toast(v.locks[k] ? '這一頁已鎖定' : '已解除鎖定'); },
  step(a) { const all = pages(V()), pg = S.show ? all : all.filter(p => isShot(p[0])), at = pg.findIndex(p => p[0] === S.page), q = pg[at + +a]; if (at >= 0 && q) { S.page = q[0]; render(); } },
  ratio(a) { V().ratio = a; dirty(); render(true); },
  video(a) { endEdit(); S.vi = +a; S.page = 'overview'; render(); },
  nar() { S.nar = !S.nar; render(true); },
  show() {
    S.show = !S.show;
    if (S.show) { endEdit(); S.back = { page: S.page, top: $('.stage .page')?.scrollTop || 0 }; document.documentElement.requestFullscreen?.().catch(() => {}); }
    else { if (document.fullscreenElement) document.exitFullscreen(); if (S.back) S.page = S.back.page; }
    render(true);
    if (!S.show && S.back) { const p = $('.stage .page'); if (p) p.scrollTop = S.back.top; S.back = null; }
  },
  edit() {
    const v = V();
    if (S.edit) endEdit();
    else if (S.page === 'assets' && lk(v, 'board')) return toast('素材是跟著分鏡走的，請先解除「分鏡」頁的鎖定');
    else { commit(); H.base = pack(S.doc); H.touched = false; S.edit = true; if (S.page === 'board') S.bv = 'table'; if (S.page === 'sound' && lk(v, 'board')) toast('「分鏡」頁已鎖定，逐鏡的旁白字幕不能改'); }
    render(true);
  },
  addAlert() { V().complianceAlerts.push({ level: 'critical', category: '提醒', text: '' }); dirty(); render(true); },
  rmAlert(i) { V().complianceAlerts.splice(+i, 1); dirty(); render(true); },
  unSkip(i) { V().unparsed.splice(+i, 1); S.unOpen = true; dirty(); render(true); },
  unNote(i) { const v = V(); v.notes.push(...v.unparsed.splice(+i, 1)); S.unOpen = true; dirty(); render(true); toast('已加到備註'); },
  unAll() { return unDrop(() => true, `清除全部 ${V().unparsed.length} 行？`); },
  unSeen() { const info = unreadInfo(S.doc, V()); return unDrop(i => info[i].dup, `清除疑似重複的 ${info.filter(x => x.dup).length} 行？`); },
  addLoc() { V().localizeTable.push({ source: '', target: '', note: '' }); dirty(); render(true); },
  rmLoc(i) { V().localizeTable.splice(+i, 1); dirty(); render(true); },
  newAsset() { const v = V(); v.assetsSummary.unshift({ assetId: 'N' + newId(), role: 'primary', tag: '素材檔案', label: '新素材 ' + (v.assetsSummary.length + 1), path: '', timeRange: '', note: '', timeRanges: [], usedInShots: [] }); dirty(); render(); },
  use(a) { const [id, i] = a.split('|'), v = V(), r = v.assetsSummary.find(x => x.assetId === id); v.storyboard[i].assets.push({ assetId: id, role: r.role, tag: r.tag, label: r.label, path: r.path, timeRange: '', note: '' }); dirty(); render(true); },
  unuse(a) { const [id, i] = a.split('|'), v = V(), s = v.storyboard[i]; s.assets = s.assets.filter(x => x.assetId !== id); if (!v.storyboard.some(x => x.assets.some(y => y.assetId === id))) v.assetsSummary.find(x => x.assetId === id).usedInShots = []; dirty(); render(true); },
  async delAsset(id) { const v = V(), r = v.assetsSummary.find(x => x.assetId === id); if (!await ask('移除這項素材？', `「${r.label || r.tag}」會從這支影片的所有分鏡移除，不會動到實際檔案。`, '移除')) return; for (const s of v.storyboard) s.assets = s.assets.filter(x => x.assetId !== id); v.assetsSummary = v.assetsSummary.filter(x => x !== r); dirty(); render(true); },
  async home() { await leave(); S.view = 'home'; render(); },
  async open(id) { await leave(); const doc = await getDoc(id); doc ? show({ row: S.list.find(r => r.id === id), doc }) : toast('找不到這份工單'); },
  import() { document.querySelector('dialog')?.close(); pick('.xlsx,.html,.htm,.pptx,.docx,.pdf,.txt,.md,.json,.png,.jpg,.jpeg,.webp,.gif,.bmp', true, importFiles); },
  async sample() { show(await addDoc(SAMPLE, true)); },
  aiPrompt() { return copy(aiPrompt()); },
  aiPromptHtml() { return copy(aiPromptHtml()); },
  aiFile() { download('影片工單_AI整理範本.md', '\uFEFF' + aiTemplate(), 'text/markdown'); },
  sampleFile() { download('燈塔守望者的第一個夜班.txt', '\uFEFF' + sampleText(), 'text/plain'); },
  paste() { dlg(`<h2>貼上文字工單</h2><input class="in" id="pt" placeholder="標題（可不填）"><textarea class="in" id="px" rows="10" style="field-sizing:fixed" placeholder="貼上 LINE、Slack、Notion、Google 文件的內容，或 AI 整理好的結果（純文字或 HTML 程式碼都可以）"></textarea><p class="sm mute">寫法很亂？先${btn('aiPrompt', '複製 AI 整理提示詞', 'xs')}請 AI 整理，再把結果貼到上面。有好幾支影片，或要連圖片一起帶進來時用${btn('aiPromptHtml', '複製 HTML 版提示詞', 'xs')}。</p><div class="e">${btn('pasteGo', '轉換', 'go')}</div>`); },
  async pasteGo() {
    const text = $('#px').value.trim(); if (!text) return toast('請先貼上內容');
    // AI 提示詞 HTML 版的回覆直接貼進來：拿掉程式碼框，當 HTML 判讀
    const body = (text.match(/```(?:html)?[ \t]*\r?\n(\s*<[\s\S]*?)\r?\n```/i) || [])[1] || text;
    const html = /<(section|table)\b[\s\S]*<\/(section|table)>/i.test(body);
    if (text.length > 2e6) { toast('內容較大，正在讀取圖片，請稍候…'); await new Promise(r => setTimeout(r, 60)); } // 讓提示先出現
    const r = await Parser.parseInput({ text: html ? body : text, fileName: ($('#pt').value.trim().replace(/[./\\]/g, ' ') || '貼上的工單') + (html ? '.html' : '.txt'), brands: S.brands });
    if (!r.doc.videos.some(v => v.storyboard.length)) return toast('沒有讀到可用的內容，請確認貼上的文字');
    // 貼上的 HTML 有內嵌圖片就一起放進分鏡；只寫檔名的不算漏掉，匯入結果會另外提示要補圖
    let imgs = null;
    if (html && /<img\b[^>]*\bsrc\s*=\s*["']data:/i.test(body)) {
      imgs = await Images.place(r.doc, await Images.collect('貼上.html', new TextEncoder().encode(body)), toJpeg);
      delete imgs.skipped['外部連結或本機路徑的圖片'];
      const over = overCap(imgs); if (over) r.doc.meta.warnings.push(over);
    }
    previewDlg(r, { title: $('#pt').value, text, imgs });
  },
  pasteBack() { const { title, text } = PV.input; A.paste(); $('#pt').value = title; $('#px').value = text; },
  async pasteSave() {
    if (!PV) return;
    const { imgs } = PV.input, doc = readPreview(); PV = null;
    await leave();
    const o = await addDoc(doc, true); A.close(); show(o); resultDlg([{ ...summaryOf('貼上的文字', o.doc), ...(imgs ? { imgs } : {}) }], [], []);
  },
  async openSub(a) { const [id, i] = a.split(','); await A.open(id); if (S.row?.id === id) { S.vi = +i; render(); } },
  // 批次改交期：照主專案列出每支影片，可整個主專案或整份工單一起勾
  dueBulk() {
    const vids = r => (r.kids?.length ? r.kids : [{ code: '', due: r.due }]);
    const groups = [...tree(S.list)].map(([k, g], pi) => {
      const rows = [...g.values()].flat();
      const items = rows.map((r, ri) => {
        const gid = `p${pi}o${ri}`, ks = vids(r), one = ks.length === 1;
        const line = (x, vi) => `<label class="o"><input type="checkbox" value="${r.id}|${vi}" data-in="p${pi} ${gid}"><span>${one ? `<b>${esc(nice(r.title))}</b>` : `<b>${esc(x.code || pad(vi + 1))}</b> ${esc(r.subs?.[vi] || '')}`}<br><span class="sm mute">目前交期：${esc(dueText(x.due) || '未填')}</span></span></label>`;
        return one ? line(ks[0], 0) : `<div class="bo"><label class="o"><input type="checkbox" data-grp="${gid}" data-in="p${pi}"><span><b>${esc(nice(r.title))}</b><br><span class="sm mute">整份 ${ks.length} 支影片</span></span></label><div class="bk">${ks.map(line).join('')}</div></div>`;
      }).join('');
      return `<fieldset class="bp"><legend><label><input type="checkbox" data-grp="p${pi}"> ${esc(k)}<span class="sm mute">（全選這個主專案）</span></label></legend>${items}</fieldset>`;
    }).join('');
    const d = dlg(`<h2>批次改交期</h2><p class="sm">勾選要改的影片，可以整個主專案或整份工單一起勾，再選新的交付日期。改完日曆會跟著更新，原本的「已完成 / 已移除」記號會取消。</p><div class="fl" role="group" aria-label="新的交付日期"><span>新的交付日期</span>${dpHtml('bd', '')}</div><div class="pickl bulk">${groups}</div><div class="e">${btn('dueBulkGo', '套用', 'go')}</div>`);
    d.classList.add('bulkd');
    d.addEventListener('change', e => {
      const t = e.target; if (t.type !== 'checkbox') return;
      if (t.dataset.grp) for (const x of d.querySelectorAll(`input[data-in~="${t.dataset.grp}"]`)) x.checked = t.checked;
      // 群組勾選框反映底下的狀態：全勾 / 部分（半勾）/ 沒勾
      for (const g of d.querySelectorAll('input[data-grp]')) { const xs = [...d.querySelectorAll(`input[value][data-in~="${g.dataset.grp}"]`)], n = xs.filter(x => x.checked).length; g.checked = n === xs.length; g.indeterminate = n > 0 && n < xs.length; }
    });
  },
  async dueBulkGo() {
    const date = $('#bd').value, picks = checked().filter(x => x.includes('|'));
    if (!date) return toast('請先選新的交付日期');
    if (!picks.length) return toast('請至少勾選一支影片');
    await flush();
    const by = new Map(); for (const p of picks) { const [id, vi] = p.split('|'); (by.get(id) || by.set(id, []).get(id)).push(+vi); }
    let done = 0, locked = 0;
    for (const [id, vis] of by) {
      const old = S.list.find(r => r.id === id), mine = S.row?.id === id, doc = mine ? S.doc : await getDoc(id); if (!old || !doc) continue;
      const was = new Set();
      for (const vi of vis) { const v = doc.videos[vi]; if (!v) continue; if (lk(v, 'delivery')) { locked++; continue; } was.add(vDue(v)); v.delivery.dueDate = { value: date, source: 'confirmed', note: '' }; done++; }
      const row = { ...rowOf(id, doc, old), at: old.at };
      for (const key of [id, ...[...was, date].map(x => id + '|' + x)]) { delete S.cfg.dueDone?.[key]; delete S.cfg.dueHide?.[key]; }
      S.list = S.list.map(r => r.id === id ? row : r); if (mine) { S.row = row; commit(); } // 開著的工單：算一步，可以復原
      await Store.save(row, doc);
    }
    await saveRem(); A.close(); render(true);
    toast(`已把 ${done} 支影片的交期改為 ${dueText(date)}${locked ? `；${locked} 支的交付頁已鎖定，沒有改` : ''}`);
  },
  mergeDlg() {
    dlg(`<h2>整併工單</h2><p class="sm">勾選要放在一起的工單（至少 2 份）。整併後變成一份工單，每支腳本是裡面的一個子分頁，之後可以再用「拆分」分開。</p><div class="pickl">${[...S.list].sort((a, b) => b.at - a.at).map(r => pickRow(r.id, nice(r.title), `${proj(r).name}，${r.n} 支影片`)).join('')}</div><label class="fl"><span>整併後的名稱（可不填，預設用第一份的名稱）</span><input class="in" id="mname" placeholder="例如：十週年尾牙影片"></label><div class="e">${btn('mergeGo', '整併', 'go')}</div>`);
  },
  async mergeGo() {
    const ids = checked(); if (ids.length < 2) return toast('請至少勾選 2 份工單');
    const name = $('#mname').value.trim();
    await leave();
    const rows = ids.map(id => S.list.find(r => r.id === id)), docs = [];
    for (const r of rows) { const d = await getDoc(r.id); if (!d) return toast(`找不到「${nice(r.title)}」，沒有整併`); docs.push(d); }
    if (docs.reduce((n, d) => n + d.videos.length, 0) > 200) return toast('一份工單最多 200 支影片，請少選幾份');
    let made;
    try { const m = mergeDocs(docs, name || nice(rows[0].title)); m.meta.lang = keepLang(rows); made = await addDoc(m); } catch (e) { return toast('整併失敗：' + e.message + '，原本的工單沒有變動'); }
    const { row } = made;
    if (rows.some(r => r.pin)) { row.pin = true; await Store.save(row); }
    moveDueFlags(rows, [row]);
    for (const x of S.rem) if (ids.includes(x.oid)) x.oid = row.id;
    await saveRem();
    // 新的一份存好了才移除原本的
    for (const id of ids) { await Store.del(id); await Store.set('ver:' + id, []); }
    S.list = S.list.filter(r => !ids.includes(r.id));
    if (ids.includes(S.row?.id)) S.row = S.doc = null;
    A.close(); render(); tick(); toast(`已整併成 1 份，共 ${row.n} 個子分頁`);
  },
  async splitDlg(id) {
    await leave();
    const doc = await getDoc(id); if (!doc) return toast('找不到這份工單');
    dlg(`<h2>拆分工單</h2><p class="sm">勾選要拆出去的子分頁，勾選的會一起搬到一份新工單，其餘留在原本這份。</p><div class="pickl">${doc.videos.map((v, i) => pickRow(i, `${pad(i + 1)}　${v.title}`, `${v.storyboard.length} 鏡`)).join('')}</div><label class="fl"><span>新工單的名稱（可不填，預設用拆出的第一支名稱）</span><input class="in" id="sname"></label><div class="e">${btn('splitGo', '拆出去', 'go', id)}</div>`);
  },
  async splitGo(id) {
    const picked = checked().map(Number), name = $('#sname').value.trim();
    const old = S.list.find(r => r.id === id), doc = await getDoc(id); if (!old || !doc) return toast('找不到這份工單');
    if (!picked.length) return toast('請勾選要拆出去的子分頁');
    if (picked.length === doc.videos.length) return toast('至少要留一個子分頁在原本的工單');
    const out = doc.videos.filter((v, i) => picked.includes(i));
    let made;
    try { made = await addDoc({ schemaVersion: '1.0', meta: { ...doc.meta, lang: keepLang([old]), batchTitle: name || out[0].title, warnings: [], unparsed: [] }, videos: structuredClone(out) }); } catch (e) { return toast('拆分失敗：' + e.message + '，原本的工單沒有變動'); }
    // 新的一份存好了才從原本的移除
    const rest = Safe.doc({ ...doc, videos: doc.videos.filter((v, i) => !picked.includes(i)) }), row = { ...rowOf(id, rest, old), at: old.at };
    await Store.save(row, rest);
    S.list = S.list.map(r => r.id === id ? row : r);
    moveDueFlags([old], [row, made.row]); await saveRem();
    if (S.row?.id === id) S.row = S.doc = null;
    A.close(); render(); tick(); toast(`已把 ${out.length} 個子分頁拆成新工單`);
  },
  async pin(a) { const r = S.list.find(x => x.id === a); r.pin = !r.pin; await Store.save(r); render(true); },
  async del(a) {
    const r = S.list.find(x => x.id === a);
    if (!await ask('刪除這份工單？', `「${nice(r.title)}」會從這台裝置永久刪除，無法復原。`, '刪除')) return;
    if (S.row?.id === a) { clearTimeout(timer); timer = 0; S.row = S.doc = null; }
    await Store.del(a); await Store.set('ver:' + a, []); S.list = S.list.filter(x => x.id !== a); render();
  },
  copy,
  copyAll(k) { const t = V().storyboard.filter(s => s[k].trim()).map(s => `${pad(s.index)} ${fmtTc(s.timecode)}\n${s[k]}`).join('\n\n'); t ? copy(t) : toast('這支影片沒有這類文字'); },
  ask() { const v = V(), d = v.delivery; copy(`【${v.code} ${v.title}】想確認交付格式：\n` + todo(v).map((k, i) => `${i + 1}. ${DL[k]}：${d[k].source === 'missing' ? '工單沒寫，請問要用哪個？' : '工單沒寫，是否沿用「' + Safe.text(d[k].value, S.words) + '」？'}`).join('\n')); },
  confirm(k) { V().delivery[k].source = 'confirmed'; dirty(); render(true); },
  addShot() { V().storyboard.push({ index: 0, segment: '新段落', timecode: '', sourceKind: 'tbd', visual: '', voiceoverText: '', subtitleText: '', audioCue: '', specialNote: '', aiPrompt: { firstFrame: '', img2vid: '' }, assets: [] }); rebuild(V()); dirty(); render(); $('.stage .page').scrollTop = 1e6; },
  async delShot(a) { if (lk(V(), 'sound', 'assets')) return toast('旁白字幕或素材頁已鎖定，請先解除再刪除分鏡'); if (!await ask('刪除這一鏡？', `第 ${+a + 1} 鏡的內容會刪除。刪錯時可以按「復原」救回。`, '刪除')) return; V().storyboard.splice(+a, 1); rebuild(V()); if (isShot(S.page)) S.page = 'board'; dirty(); render(true); },
  moveShot(a) { const [i, d] = a.split(',').map(Number), sb = V().storyboard, j = i + d; if (!sb[j]) return; [sb[i], sb[j]] = [sb[j], sb[i]]; rebuild(V()); if (isShot(S.page)) S.page = 'shot:' + j; dirty(); render(); },
  noop() {},
  skip() { const p = $('.stage .page'); if (p) { p.tabIndex = -1; p.focus(); } },
  undo() {
    if (S.ro) return;
    commit(); const prev = H.stack.pop(); if (!prev) return toast('沒有可以復原的變更');
    H.last = prev; S.doc = unpack(prev); S.vi = Math.min(S.vi, S.doc.videos.length - 1);
    clearTimeout(timer); timer = setTimeout(flush, 100); render(true); toast('已復原上一步');
  },
  async versions() {
    const list = (await Store.get('ver:' + S.row.id)) || [];
    dlg(`<h2>版本紀錄</h2><p class="sm mute">每次按「完成編輯」且內容有改，就會保留編輯前的版本，最多 10 個。只存在這台裝置，不包含在備份檔裡。</p>${list.length ? list.map((x, i) => `<div class="ver"><span><b>${new Date(x.at).toLocaleString('zh-TW', { hour12: false })}</b><br><span class="sm mute">${esc(x.label)}的內容</span></span>${btn('verRestore', '還原成這版', 'xs', i)}</div>`).join('') : '<p>還沒有舊版本。編輯並按「完成編輯」後會出現在這裡。</p>'}`);
  },
  async verRestore(i) {
    const pickV = ((await Store.get('ver:' + S.row.id)) || [])[+i]; if (!pickV) return;
    endEdit(); commit();
    await addVersion(S.row.id, pack(S.doc), '還原前');
    S.doc = Safe.syncDue(structuredClone(pickV.doc)); S.vi = Math.min(S.vi, S.doc.videos.length - 1);
    dirty(); commit(); A.close(); render(true); toast('已還原；按「復原」可以反悔');
  },
  dragShot(i, j) { const sb = V().storyboard; if (i === j || !sb[i] || !sb[j]) return; sb.splice(j, 0, ...sb.splice(i, 1)); rebuild(V()); dirty(); render(true); toast(`已把第 ${i + 1} 鏡移到第 ${j + 1} 鏡`); },
  addAsset(a) { V().storyboard[a].assets.push({ assetId: '', role: 'primary', tag: '素材檔案', label: '', path: '', timeRange: '', note: '' }); dirty(); render(true); },
  rmAsset(a) { const [i, j] = a.split(','); V().storyboard[i].assets.splice(+j, 1); dirty(); render(true); },
  addPics() { document.querySelector('dialog')?.remove(); pick('image/png,image/jpeg,image/webp,image/gif,image/bmp', true, addImages); },
  pickImg(a) { pick('image/png,image/jpeg,image/webp', false, f => setImage(+a, f[0])); },
  rmImg(a) { delete V().storyboard[a].image; dirty(); render(true); },
  delExtra(k) { V().extraImages.splice(+k, 1); dirty(); render(true); },
  export: exportDlg, brands: brandsDlg, safety: safetyDlg,
  ddOpen(_, t) { const d = t.closest('.dd'), l = d.querySelector('.ddl'); l.hidden = !l.hidden; t.setAttribute('aria-expanded', !l.hidden); },
  ddPick(a, t) { const { lib, grade, assign } = t.closest('.dd').querySelector('input').dataset; if (lib) { S.f[lib] = a; render(true); return; } if (grade) return setGrade(a); if (assign !== undefined) return assignImage(+assign, +a); const d = t.closest('.dd'), v = d.querySelector('input'), nw = t.classList.contains('nw'), n = d.nextElementSibling?.matches('.np') && d.nextElementSibling; v.value = nw ? '__new' : a; if (v.dataset.tp) tpSync(v.dataset.tp); d.querySelector('.ddb span').textContent = t.textContent; d.querySelectorAll('li').forEach(x => x.setAttribute('aria-selected', x === t && !nw)); if (n) n.hidden = !nw; if (nw) n.focus(); else { if (v.dataset.path) v.dispatchEvent(new Event('input', { bubbles: true })); if (v.dataset.rr) { render(true); return; } } A.ddOpen('', d.querySelector('.ddb')); if (!nw) d.querySelector('.ddb').focus(); },
  async cal() { await leave(); S.view = 'cal'; render(); },
  calGo(a) { if (a === 'today') { const n = new Date(); S.cm = { y: n.getFullYear(), m: n.getMonth() + 1 }; S.cd = todayS(); } else { const d = new Date(S.cm.y, S.cm.m - 1 + +a, 1); S.cm = { y: d.getFullYear(), m: d.getMonth() + 1 }; } render(true); },
  calPick(a) { S.cd = a; render(true); },
  remNew(a) { remDlg(a); },
  dpOpen(_, t) { const w = t.closest('.dp'), p = w.querySelector('.dpp'); p.hidden = !p.hidden; t.setAttribute('aria-expanded', !p.hidden); if (!p.hidden) dpDraw(w); },
  dpGo(a, t) { const w = t.closest('.dp'), d = new Date(+w.dataset.y, +w.dataset.m - 1 + +a, 1); w.dataset.y = d.getFullYear(); w.dataset.m = d.getMonth() + 1; dpDraw(w); },
  dpPick(a, t) { dpSet(t, a); },
  dpToday(_, t) { dpSet(t, todayS()); },
  dpClear(_, t) { dpSet(t, ''); },
  bannerClose() { $('#remind').hidden = true; },
  dateEdit(a) { const [k, id, od] = a.split('|'); if (k === 'd') { const r = S.list.find(x => x.id === id); dlg('<h2>修改交期</h2><p class="sm mute">' + esc(shortName(r)) + '。會同步更新這份工單交付頁的交付日期。</p><div class="fl" role="group" aria-label="交期"><span>交期</span>' + dpHtml('ed', od || parseDue(r.due)) + '</div><div class="e">' + btn('dateSave', '儲存', 'go', a) + '</div>'); } else { const r = S.rem.find(x => x.id === id); dlg('<h2>編輯提醒</h2><label class="fl"><span>提醒內容</span><input class="in" id="et2" value="' + esc(r.title) + '"></label><div class="fg" style="grid-template-columns:1fr 1fr"><div class="fl" role="group" aria-label="日期"><span>日期</span>' + dpHtml('ed', r.date) + '</div><div class="fl" role="group" aria-label="時間"><span>時間（選填）</span>' + tpHtml('etm', r.time || '') + '</div></div><div class="e">' + btn('dateSave', '儲存', 'go', a) + '</div>'); } },
  async dateSave(a) {
    const [k, id, od] = a.split('|'), date = $('#ed').value; if (!date) return toast('請選擇日期');
    if (k === 'd') { await flush(); const old = S.list.find(r => r.id === id), mine = S.row?.id === id, doc = mine ? S.doc : await getDoc(id); if (!doc) return; const from = od || vDue(doc.videos[0]); for (const v of doc.videos) if (vDue(v) === from) v.delivery.dueDate = { value: date, source: 'confirmed', note: '' }; for (const key of [id, id + '|' + from, id + '|' + date]) { delete S.cfg.dueDone?.[key]; delete S.cfg.dueHide?.[key]; } await saveRem(); const row = { ...rowOf(id, doc, old), at: old.at }; S.list = S.list.map(r => r.id === id ? row : r); if (mine) S.row = row; await Store.save(row, doc); }
    else { const r = S.rem.find(x => x.id === id), t = $('#et2').value.trim(); if (!r) return; if (!t) return toast('請填提醒內容'); r.title = t; r.date = date; r.time = $('#etm').value; tick.f?.delete(id); await saveRem(); }
    A.close(); S.cd = date; const [y, m] = date.split('-').map(Number); S.cm = { y, m }; render(true); tick(); toast('已更新日期');
  },
  async remSave() { const title = $('#rt').value.trim(), date = $('#rd').value; if (!title || !date) return toast('請填提醒內容和日期'); S.rem.push({ id: newId(), title, date, time: $('#rtm').value, oid: $('#ro').value, proj: $('#rp').value }); await saveRem(); A.close(); S.cd = date; const [y, m] = date.split('-').map(Number); S.cm = { y, m }; render(true); tick(); toast('已新增提醒'); },
  async remDone(a) { if (a.startsWith('due:')) { const id = a.slice(4); (S.cfg.dueDone ||= {})[id] = !S.cfg.dueDone[id]; await saveRem(); render(true); tick(); return; } const r = S.rem.find(x => x.id === a); if (r) { r.done = !r.done; await saveRem(); render(true); tick(); } },
  async remDel(a) { if (a.startsWith('due:')) { const id = a.slice(4); if (!await ask('從日曆移除這個交期？', '只會從日曆與提醒移除，不會刪除工單，也不會改工單內的交付日期。', '移除')) return; (S.cfg.dueHide ||= {})[id] = true; await saveRem(); render(true); tick(); return; } S.rem = S.rem.filter(x => x.id !== a); await saveRem(); render(true); tick(); },
  calCfg() { dlg('<h2>提醒設定</h2><div class="fl" role="group" aria-label="交期提前提醒"><span>工單交期提前多久開始提醒</span>' + dd('lead', String(S.cfg.lead), [['0', '當天'], ['1', '前 1 天'], ['2', '前 2 天'], ['3', '前 3 天'], ['7', '前 7 天']], { fixed: 1 }) + '</div><div class="fl" role="group" aria-label="提示音"><span>提示音（提醒到點時發出三聲短音）</span>' + dd('snd', S.cfg.sound ? '1' : '0', [['1', '開'], ['0', '關']], { fixed: 1 }) + '</div><div class="sm"><b>桌面通知</b><p class="mute">開啟後，這個頁面開著時，有時間的提醒到點會跳出系統通知。通知只在這台電腦本機產生，不會經過網路。目前狀態：' + (!('Notification' in window) ? '此瀏覽器不支援' : Notification.permission === 'granted' && S.cfg.notify ? '已開啟' : Notification.permission === 'denied' ? '已被瀏覽器封鎖，請到網址列的網站設定開啟' : '未開啟') + '</p>' + btn('notifyOn', S.cfg.notify ? '重新確認通知權限' : '開啟桌面通知', 'xs') + ' ' + btn('testNotify', '測試提示音與通知', 'xs') + '<p class="mute">收不到時請檢查：① 網址列的網站設定是否允許通知；② Windows「專注輔助／勿擾模式」是否關閉；③ 這個分頁沒有被關掉（可縮小但不能關）。用本機檔案（file://）開啟時，部分瀏覽器不允許通知，放到網站（https）上才穩定。</p></div>' + (Object.keys(S.cfg.dueHide || {}).length ? '<div class="sm"><b>已移除的交期</b><p class="mute">有 ' + Object.keys(S.cfg.dueHide).length + ' 個交期被從日曆移除。</p>' + btn('dueRestore', '全部還原', 'xs') + '</div>' : '') + '<p class="sm mute">提醒只會在你開著這個網頁時出現；關掉分頁就不會響。想要手機或行事曆 App 也提醒，請用「匯出 .ics」。</p><div class="e">' + btn('cfgSave', '儲存', 'go') + '</div>'); },
  async dueRestore() { S.cfg.dueHide = {}; await saveRem(); A.close(); render(true); tick(); toast('已還原交期'); },
  testNotify() {
    beep();
    if (!('Notification' in window)) return toast('已播放提示音；此瀏覽器不支援系統通知');
    if (Notification.permission !== 'granted') return toast('已播放提示音；尚未允許通知，請先按「開啟桌面通知」');
    try { new Notification('測試通知', { body: '看到這則代表通知正常' }); toast('已送出測試通知；沒看到請檢查 Windows 專注輔助與瀏覽器通知設定'); } catch (e) { toast('通知失敗：' + e.message); }
  },
  async cfgSave() { S.cfg.lead = +$('#lead').value; S.cfg.sound = $('#snd').value !== '0'; await saveRem(); A.close(); render(true); tick(); toast('已儲存'); },
  async notifyOn() { if (!('Notification' in window)) return toast('此瀏覽器不支援通知'); const p = await Notification.requestPermission(); S.cfg.notify = p === 'granted'; await saveRem(); toast(S.cfg.notify ? '已開啟桌面通知' : '沒有取得通知權限'); A.close(); A.calCfg(); },
  calIcs() {
    const e2 = x => String(x).replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\n/g, '\\n'), now = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Konjac Workorder//TW', 'CALSCALE:GREGORIAN'];
    for (const e of events()) {
      const d = e.date.replace(/-/g, '');
      out.push('BEGIN:VEVENT', 'UID:' + e.id + '@konjac', 'DTSTAMP:' + now, e.time ? 'DTSTART:' + d + 'T' + e.time.replace(':', '') + '00' : 'DTSTART;VALUE=DATE:' + d, ...(e.time ? [] : ['DTEND;VALUE=DATE:' + addDays(e.date, 1).replace(/-/g, '')]), 'SUMMARY:' + e2((e.k === 'due' ? '交期｜' : '') + e.title), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + e2(e.title), 'TRIGGER:' + (e.k === 'due' ? '-P1D' : '-PT0M'), 'END:VALARM', 'END:VEVENT');
    }
    out.push('END:VCALENDAR'); download('工單日曆.ics', out.join('\r\n'), 'text/calendar'); toast('已下載 .ics，可匯入 Google 日曆、Apple 日曆或 Outlook');
  },
  about() {
    const qa = [
      ['我的工單存在哪裡？', '只存在這台裝置、這個瀏覽器裡，沒有伺服器。換電腦或清除瀏覽資料就看不到，請定期在工單庫按「匯出全部工單」。'],
      ['支援哪些檔案？', '.xlsx、.pptx、.docx、.pdf、.html、.txt、.md（單檔上限 40 MB），以及本工具匯出的 .json（上限 300 MB）。舊版 .xls、.doc 請先另存成新格式。'],
      ['它是怎麼讀懂工單的？', '用固定規則比對，不是 AI。先找「標題、長度、尺寸、交付日期（交期、截止日）、版權、CTA」這類關鍵字，再依時間碼、表格欄名和段落切成分鏡，把畫面、旁白、字幕對到各鏡。每個人寫法不同，差很多時可能切錯或漏掉：沒讀到的欄位會標「待確認」，對不上的原文列在總覽，請對照原檔，用「編輯」修正。'],
      ['為什麼有些工單很難讀對？', '本工具照固定規則找欄位，遇到下面幾種寫法最容易出錯：① 一個檔案放好幾支影片，中間夾著規範、素材表、缺片處理等章節；② 欄名各寫各的（旁白寫成口播、沒有鏡號欄、口播和字幕擠在同一格）；③ 同一鏡有好幾種時間（成片時間、素材原檔區間、占用秒數）；④ 配音稿另外放，沒有寫在分鏡表裡；⑤ 交期、尾卡、LOGO、CTA 原文就寫「待提供」，只能列待確認。碰到這類工單，建議先用 AI 整理成一支一份再貼上匯入。'],
      ['一般提示詞和 HTML 版差在哪？', '一般版輸出純文字，一次整理一支影片。HTML 版讓 AI 輸出網頁程式碼，一次可以放好幾支影片，交付規格各支分開。兩種都是複製 AI 的回覆，按「貼上文字」貼上，確認欄位後匯入；HTML 版也可以存成 .html 檔再用「選擇檔案」匯入。一般版只記圖檔名稱。HTML 版會要求 AI 把原圖直接包進 HTML（base64），匯入就有圖；前提是你把原始工單檔案上傳給 AI，而且那個 AI 能讀附件、執行程式。AI 做不到時會改寫成圖檔名稱（&lt;img src="01.jpg"&gt;），照這個檔名存好圖檔，匯入後一次拖進工單頁就會自動配到那一鏡。'],
      ['怎麼切換深色模式？', '按側欄下方的「切換成深色模式」，手機是上方「？」旁邊的月亮按鈕。沒切換過時會跟著系統的深淺色設定。列印、PDF 一律是淺色。'],
      ['好幾份工單要一起延期怎麼改？', '工單庫的「批次改交期」：照主專案列出每支影片，勾「全選這個主專案」或整份工單，也可以只勾其中幾支，選好新的交付日期按「套用」。日曆會跟著更新，原本的「已完成 / 已移除」記號會取消；交付頁已鎖定的影片不會改。'],
      ['怎麼把圖片依鏡序整包帶走？', '工單頁的「匯出」→「下載圖片包 .zip」：每一鏡的圖照鏡序命名（01.jpg、02.jpg…，多支影片是 V1_01.jpg、V2_01.jpg），沒對應的圖叫「未對應_01.jpg」，另附「圖片清單.csv」列出檔名、影片、鏡號與時間碼。解壓縮後把圖檔拖進同一份或別份工單，會照檔名自動配回對應的鏡。'],
      ['可以直接把網址丟給 AI 嗎？', '可以試，但有三個限制：① 不是每個 AI 工具、每種方案都能打開網址，打不開時可能用猜的回答；② 網頁檔很大、圖片直接嵌在檔案裡時，AI 常只讀到一部分；③ 本網站沒有「用網址匯入」，AI 整理完仍要把文字貼回來，圖片也要另外用檔案加。適合公開網址、以文字為主的網頁。提示詞已要求 AI 先回報讀到哪些章節和幾鏡，請核對過再讓它整理。公司內部或未公開的工單不要放上公開網址。'],
      ['圖片可以和工單一起匯入嗎？', '可以。選檔案或拖進來時，把一份工單和圖檔一起選，圖檔照工單「分鏡圖」欄的檔名或鏡號（01.jpg、鏡2.png）放到分鏡，對不上的放「未對應圖片」。'],
      ['工單裡的圖片會匯入嗎？','會盡量。Word、PowerPoint、Excel：抓檔案裡內嵌的 PNG、JPG、GIF、BMP、WebP。PDF：JPG 與一般點陣圖，特殊壓縮格式和很小的圖示不匯入。HTML：只有直接嵌在檔案裡的圖，外部連結抓不到。文字檔沒有圖片。EMF、WMF、TIFF 不支援。依圖旁邊的鏡號、時間或文字對到分鏡，對不上的放在「素材」章的「未對應圖片」。圖片會縮到長邊 1280 像素存在瀏覽器，每份工單最多 80 張。'],
      ['貼上文字的工單怎麼放圖？', '純文字帶不了圖片；貼上的 HTML 程式碼裡有內嵌圖片（base64）時會一起匯入。其他情況：打開工單後，把多張圖檔一次拖進頁面（或到「素材」章按「編輯」→「批次加圖片」）。檔名和工單「分鏡圖」欄寫的一樣就放到那一鏡；沒寫分鏡圖時，檔名是鏡號（01.jpg、鏡2.png）也可以。對不上的放在「素材」章的「未對應圖片」。'],
      ['可以用 AI 先整理工單嗎？', '可以。在匯入頁按「複製 AI 整理提示詞」（提示詞已內含工單範本和示範），貼到任一 AI 工具、後面接上原始工單，再把回覆用「貼上文字」匯入。也可以按「下載 AI 整理範本」把範本檔連同原始工單交給 AI。想連圖片一起整理，用「HTML 版提示詞」並上傳原始工單檔案，見「一般提示詞和 HTML 版差在哪？」；純文字版只整理出圖檔名稱，圖片要另外加。交給 AI 的內容會傳到該服務，公司機密請先確認能不能外傳。'],
      ['匯入後內容切得不對？', '寫法差太多時，用「可以用 AI 先整理工單嗎？」的方法再匯一次通常最快。小錯就用各頁右上角的「編輯」修改。改錯可以按「復原」，或到「版本紀錄」回到編輯前。'],
      ['「待確認」「自動帶入」是什麼？', '「待確認」是工單沒寫；「自動帶入」是用品牌預設補上的，請向發單方確認後按「確認無誤」。'],
      ['掃描的 PDF 讀不到？', '掃描檔整頁是圖片、沒有文字，本工具沒有文字辨識（OCR）。請打開原稿複製文字，改用「貼上文字」；圖片可以在單格檢視用 Ctrl+V 貼上。'],
      ['怎麼交給別人？', '按「匯出」：單檔 HTML 給對方直接看，CSV 給對方用 Excel 對照修改。預設會遮蔽路徑與 Email 等內容。']
    ];
    const keys = [['Tab / Shift+Tab', '在按鈕與欄位間移動'], ['Enter / 空白鍵', '按下目前的按鈕；分鏡卡片按 Enter 開啟該鏡'], ['1 – 6', '切換章節'], ['← →', '單格檢視與簡報模式換頁'], ['F', '開關簡報模式'], ['Esc', '離開簡報、關閉對話框或導覽'], ['Ctrl+Z', '復原上一步（游標不在輸入欄時）'], ['方向鍵', '編輯模式中，游標在分鏡表、旁白表或卡片的拖拉點點上時，調整順序（單格檢視用「往前移 / 往後移」按鈕）'], ['Ctrl+V', '單格檢視貼上參考圖'], ['側欄分割線', '寬版面可左右拖移調整側欄寬度；用 Tab 選到分割線後按 ← → 微調，按 Enter 或雙擊恢復預設']];
    dlg(`<h2>說明與常見問題</h2>
      <h3>關於</h3><p class="sm">影片工單翻譯蒟蒻把各種格式的影片工單轉成統一的分鏡頁。所有處理都在瀏覽器裡完成，不會上傳。轉換結果是自動判讀的，製作前請對照原工單。</p>
      <h3>版本資訊</h3><p class="sm">版本 ${VERSION}（${UPDATED}）：修正從本工具匯出的 HTML 檔無法重新匯入；現在匯入會直接還原裡面的工單、圖片和編輯過的內容。1.16.0：分鏡的素材類型新增「拍攝」；編輯時可在下拉選單最下面按「＋ 新增素材類型…」自己加，加過的會留在選單裡，下次也能選。1.15.0：HTML 版提示詞改成請 AI 把原圖直接包進 HTML，匯入就有圖；「貼上文字」貼 HTML 時也會匯入內嵌圖片；分鏡圖欄的內嵌圖片直接放進那一鏡，不再靠文字猜。1.14.0：新增深色模式，預設跟著系統設定，也可以自己切換（電腦在側欄下方，手機在上方「？」旁邊的月亮／太陽按鈕），列印與 PDF 維持淺色；修正手機版提醒條被擠成直條、章節列掉成兩排；修正視窗較窄時日曆清單、交付規格表和分鏡表的文字被擠成直排；拆分、整併工單後會保留原本的語系。1.13.1：分章節的 HTML 工單判讀修正：日文腳本的市場語言標為日文；備註裡寫的各尺寸裁法與按鈕字樣會帶進交付規格；一鏡多張圖時，其餘的圖放到該支影片的「未對應圖片」；AI 提示詞放進引用它的分鏡。要重新匯入原檔才會套用。1.13.0：工單庫新增「批次改交期」：勾選多支影片（可整個主專案或整份工單一起勾），一次改成同一個交付日期，日曆跟著更新。1.12.0：「修改大專案名稱」改為「修改主專案名稱」，改名直接在文字框修改，和其他主專案同名時會先問要不要合併；HTML 版提示詞改用 &lt;img src="01.jpg"&gt; 標出每一鏡的圖檔，匯入後拖進同名圖檔就會配到那一鏡；匯出新增「下載圖片包 .zip」，圖片照鏡序命名並附圖片清單，可以再拖回工單。1.11.0：新增「HTML 版提示詞」，AI 給的程式碼直接貼上就能匯入，一次可以好幾支影片；首頁的 AI 整理說明改為可收合。1.10.0：貼上文字匯入前先逐鏡對照原文，可以改完再存；圖檔可以和工單一起選，照檔名放到分鏡；工單庫的子影片收進所屬工單的卡片，標出編號、交期和待確認數；分章節 HTML 的標題行與「起始畫面」不再列為沒判讀到；圖片超過上限會明講；AI 提示詞加上輸出前自我檢查，並說明貼網址的限制。1.9.0：AI 整理範本加上「分鏡圖」欄和圖片清單；打開工單後可以一次拖進多張圖片，照檔名放到分鏡；重複貼到的行只算一次並提醒，跳號照樣留空白鏡；工單頁的待確認清單會顯示沒判讀到的原因。1.8.0：新增 AI 整理提示詞與範本下載；時間碼、行內「旁白：」、「鏡頭三 / Shot 2 / 第三鏡」等寫法會放到正確欄位；新增分章節 HTML 工單的判讀；「疑似重複」只在真的找得到相同內容時標示。1.7.0：匯入時沒判讀到的原文可以逐行「忽略」或「加到備註」，也能整批清除，並計入待確認數量；修正編輯畫面的對齊。1.6.0：工單庫新增「整併工單」與「拆分」，多支腳本可以放在同一份工單的子分頁。1.5.1：分鏡「單格」換鏡時頁面停在原位，只有分鏡圖左右滑動。1.5.0：新增「五章工單」版型 PDF 的判讀（總覽、分鏡、旁白字幕、素材、交付）：每鏡以 SC01 加時間碼開頭，欄位、參考圖、素材清單與交付規格表會分別帶入對應章節。</p>
      <h3>常見問題</h3>${qa.map(([q, a]) => `<details><summary>${q}</summary><p class="sm">${a}</p></details>`).join('')}
      <h3>鍵盤操作與無障礙</h3><p class="sm">主要流程（匯入、切換章節、編輯、匯出）都能只用鍵盤完成；開頭按 Tab 可「跳到主要內容」。系統設定減少動態效果時，動畫會關閉。</p><table class="keys"><tbody>${keys.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>
      <div class="e">${btn('aboutTour', '開始新手導覽', 'go')}</div>`);
  },
  aboutTour() { A.close(); A.tourOpen(); },
  tourOpen() { T.open = true; T.i = 0; T.from = null; tourDraw(); },
  tourGo(a) { T.i = Math.max(0, Math.min(tsteps().length - 1, T.i + +a)); return tourNav(); },
  tourClose() { T.open = false; Store.set('tour', 'done').catch(() => {}); tourBack(); },
  theme() {
    const to = isDark() ? 'light' : 'dark'; themeSet = to === (sysDark.matches ? 'dark' : 'light') ? '' : to;
    try { if (themeSet) localStorage.setItem(THEME, themeSet); else localStorage.removeItem(THEME); } catch {}
    applyTheme();
  },
  close() { document.querySelector('dialog')?.close(); },
  xHtml() {
    const { doc, tag } = outDoc(), json = JSON.stringify(doc).replace(/</g, '\\u003c');
    const html = '<!DOCTYPE html>\n' + SHELL.replace(/(<script type="application\/json" id="embedded">)(<\/script>)/, (_, a, b) => a + json + b);
    if (download(nice(doc.meta.batchTitle) + tag + '.html', html, 'text/html')) A.close();
  },
  xCsvBoard() { csvExport('分鏡表', ['段落', '時間碼', '素材類型', '畫面', '旁白', '字幕 / 字卡', '音效 / BGM', '特別注意', '素材'], s => [s.segment, s.timecode, kindName(s.sourceKind), s.visual, s.voiceoverText, s.subtitleText, s.audioCue, s.specialNote, s.assets.map(a => [a.assetId, a.label || a.tag, a.path].filter(Boolean).join(' ')).join('\n')]); },
  xCsvScript() { csvExport('旁白字幕', ['段落', '時間碼', '旁白', '字幕 / 字卡', '音效 / BGM'], s => [s.segment, s.timecode, s.voiceoverText, s.subtitleText, s.audioCue]); },
  xPics() {
    const { doc, tag } = outDoc(), many = doc.videos.length > 1, files = [], rows = [['檔名', '影片', '鏡號', '時間碼', '畫面']];
    const add = (name, uri, row) => { const m = String(uri || '').match(/^data:image\/(png|jpe?g|webp|gif|bmp);base64,(.+)$/i); if (!m) return; const ext = m[1].toLowerCase().replace('jpeg', 'jpg'), file = `${name}.${ext}`; files.push([file, Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))]); rows.push([file, ...row]); };
    doc.videos.forEach((v, vi) => {
      const pre = many ? `V${vi + 1}_` : '', title = `${v.code} ${v.title}`.trim();
      v.storyboard.forEach((s, i) => add(pre + pad(i + 1), s.image, [title, i + 1, s.timecode, s.visual.split('\n')[0]]));
      (v.extraImages || []).forEach((x, i) => add(`${pre}未對應_${pad(i + 1)}`, x.image, [title, '', '', x.from || '']));
    });
    if (!files.length) return toast('這份工單還沒有圖片');
    files.push(['圖片清單.csv', new TextEncoder().encode('﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'))]);
    if (download(nice(doc.meta.batchTitle) + tag + '_圖片.zip', zipStore(files), 'application/zip')) A.close();
  },
  xJson() { const { doc, tag } = outDoc(); if (download(nice(doc.meta.batchTitle) + tag + '.json', JSON.stringify(doc, null, 1), 'application/json')) A.close(); },
  print() { fillPrint(outDoc().doc); A.close(); Promise.all([...document.querySelectorAll('#print img')].map(x => x.decode().catch(() => {}))).then(() => print()); },
  brImport() { pick('.json', false, async f => { try { const j = JSON.parse(await f[0].text()); if (!Array.isArray(j.brands)) throw new Error('檔案裡沒有品牌資料'); const n = await mergeBrands(j.brands); brandsDlg(); toast(`已匯入 ${n} 個品牌`); } catch (e) { toast('匯入失敗：' + e.message); } }); },
  async brAdd() { await mergeBrands([{ id: 'brand-' + newId(), name: '新品牌' }]); brandsDlg(); },
  brTemplate() { const x = Object.fromEntries(Object.entries(BPH).filter(([k]) => k.startsWith('defaults.')).map(([k, v]) => [k.slice(9), v.replace(/^例如：/, '')])); download('品牌預設_範本.json', JSON.stringify({ version: '1.0', brands: [{ id: 'brand-example', name: '範例遊戲', displayName: '《範例遊戲》繁體中文版', market: '台灣', keywords: ['範例遊戲', 'Example Game'], defaults: { ...x, copyrightMissingHint: '工單沒寫版權時，請向發單方確認' }, defaultCompliance: ['不得出現競品名稱'] }] }, null, 2), 'application/json'); toast('已下載範本，請改成自己的內容後匯入'); },
  brExport() { download('品牌預設_內部.json', JSON.stringify({ version: '1.0', brands: S.brands }, null, 2), 'application/json'); },
  async brDel(i) { if (!await ask('刪除品牌預設？', `「${S.brands[i].name}」的預設會刪除，已轉換的工單不受影響。`, '刪除')) return; S.brands.splice(+i, 1); await Store.set('brands', S.brands); brandsDlg(); },
  brApply(id) { const old = S.doc.videos.map(v => lk(v, 'delivery') && structuredClone(v.delivery)); S.doc = Safe.doc(Parser.applyBrand(S.doc, id, S.brands)); old.forEach((d, i) => { if (d) S.doc.videos[i].delivery = d; }); dirty(); A.close(); render(true); toast('已套用，請到交付頁確認'); },
  async backup() { if (S.doc) await leave(); const orders = []; for (const r of S.list) orders.push(await Store.doc(r.id)); const d = new Date(); if (!orders.length) return toast('目前沒有工單可以匯出'); download(`工單備份_內部_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`, JSON.stringify({ type: 'konjac-backup', version: 1, orders, brands: S.brands, words: S.words, reminders: S.rem }), 'application/json'); render(true); },
  async wipe() { if (!await ask('清除全部資料？', '這台裝置上的所有工單、圖片、品牌預設都會刪除，無法復原。', '全部清除')) return; clearTimeout(timer); timer = 0; await Store.wipe(); Object.assign(S, { view: 'home', row: null, doc: null, list: [], brands: [], words: [], rem: [], edit: false }); render(); toast('已清除'); }
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t || t.disabled) return;
  // 直接呼叫：開檔案選擇器必須發生在點擊事件當下
  const fail = x => toast('操作失敗：' + x.message);
  try { A[t.dataset.act](t.dataset.arg ?? '', t)?.catch?.(fail); } catch (x) { fail(x); }
});
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.path) {
    const ks = d.path.split('.'), last = ks.pop(); let o = S.doc; for (const k of ks) o = o[k];
    if (last === 'giftCodes') o[last] = t.value.split(/[、,，\s]+/).filter(Boolean); else if (Array.isArray(o[last])) o[last] = t.value.split('\n').map(x => x.trim()).filter(Boolean); else o[last] = t.value;
    if (ks.includes('delivery') && last === 'value') o.source = t.value.trim() ? 'confirmed' : 'missing';
    dirty();
  } else if (d.as) {
    const [id, k] = d.as.split('|'), v = V(), all = [...v.assetsSummary, ...v.storyboard.flatMap(s => s.assets)].filter(x => x.assetId === id);
    for (const x of all) { x[k] = t.value; if (k === 'path' && t.value.trim() && x.role === 'missing') { x.role = 'primary'; x.tag = '素材檔案'; } }
    dirty();
  } else if (d.brand) {
    const [i, ...k] = d.brand.split('.'), b = S.brands[i];
    if (k[0] === 'defaults') b.defaults[k[1]] = t.value; else b[k[0]] = k[0] === 'keywords' ? t.value.split(/[,，\n]+/).map(x => x.trim()).filter(Boolean) : k[0] === 'defaultCompliance' ? t.value.split('\n').filter(x => x.trim()) : t.value;
    Store.set('brands', S.brands);
  } else if (t.id === 'words') { S.words = t.value.split('\n').map(x => x.trim()).filter(Boolean); Store.set('words', S.words); }
  else if (d.rating !== undefined) writeRating(d.rating === '自訂' ? t.value : joinRating(d.rating, t.value));
  else if (t.id === 'q') { S.q = t.value; $('#rows').innerHTML = rowsHtml(); }
});
document.addEventListener('change', e => {
  if (e.target.dataset.opt) { const k = e.target.dataset.opt, v = e.target.value.trim(); if (v) { const l = S.opts[k] ||= []; if (!l.includes(v)) l.push(v); Store.set('opts', S.opts).catch(() => {}); } return; }
  if (e.target.id === 'jump' && e.target.value) return void A.open(e.target.value); if (e.target.matches('select[data-path]')) render(true); });
document.addEventListener('keydown', e => {
  if (document.querySelector('dialog') || S.view !== 'order' || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,textarea,select,.split')) return;
  const turn = S.show || isShot(S.page);
  if (turn && (e.key === 'ArrowRight' || e.key === 'PageDown')) { e.preventDefault(); A.step(1); }
  else if (turn && (e.key === 'ArrowLeft' || e.key === 'PageUp')) { e.preventDefault(); A.step(-1); }
  else if (/^[1-6]$/.test(e.key)) { const c = chapters(V())[e.key - 1]; if (c) A.go(c[0]); }
  else if (e.key === 'f' || e.key === 'F') A.show();
  else if (e.key === 'Escape' && S.show) A.show();
  else if (e.key === 'Enter' && e.target.matches('.card')) e.target.click();
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && S.view === 'order' && !S.ro && !S.show && !document.querySelector('dialog') && !e.target.matches('input,textarea')) { e.preventDefault(); A.undo(); }
  // 拖拉點點也能用方向鍵排序
  const g = e.target.closest?.('[data-grip]'), d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
  if (g && d) { e.preventDefault(); const i = +g.dataset.grip, j = i + d; if (V().storyboard[j]) { A.dragShot(i, j); $(`[data-grip="${j}"]`)?.focus(); } }
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S.show) A.show(); });
let tp;
document.addEventListener('touchstart', e => { tp = e.touches.length === 1 && e.target.closest('.page') && !e.target.closest('.wrap,input,textarea,select') ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
document.addEventListener('touchend', e => { if (!tp || S.view !== 'order' || S.edit) return; const x = e.changedTouches[0].clientX - tp[0], y = e.changedTouches[0].clientY - tp[1]; if (Math.abs(x) > 70 && Math.abs(x) > 2 * Math.abs(y)) A.step(x < 0 ? 1 : -1); });
// 側欄寬度：拖移分割線調整，記在 localStorage；上下限寫在 CSS（--rw），這裡讀實際寬度
const RAIL = 'konjac-rail';
const railW = () => parseFloat(getComputedStyle($('#app')).gridTemplateColumns);
function splitAria() { const s = $('.split'); if (!s || !s.offsetParent) return; s.setAttribute('aria-valuemin', 220); s.setAttribute('aria-valuemax', Math.round(Math.min(480, Math.max(288, innerWidth - 880)))); s.setAttribute('aria-valuenow', Math.round(railW())); }
function setRail(w) {
  const a = $('#app'); if (w) a.style.setProperty('--rail', Math.round(w) + 'px'); else a.style.removeProperty('--rail');
  splitAria();
}
function saveRail(reset) { try { if (reset) localStorage.removeItem(RAIL); else localStorage.setItem(RAIL, Math.round(railW())); } catch {} }
try { const w = +localStorage.getItem(RAIL); if (w > 0) setRail(w); } catch {}
let drag = null;
document.addEventListener('pointerdown', e => {
  const s = e.target.closest?.('.split'); if (!s || e.button) return;
  e.preventDefault(); s.focus({ preventScroll: true }); s.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, w: railW(), moved: false }; document.body.classList.add('resizing');
});
document.addEventListener('pointermove', e => { if (drag) { drag.moved ||= e.clientX !== drag.x; if (drag.moved) setRail(drag.w + e.clientX - drag.x); } });
const dragEnd = () => { if (!drag) return; if (drag.moved) { setRail(railW()); saveRail(); } drag = null; document.body.classList.remove('resizing'); };
document.addEventListener('pointerup', dragEnd); document.addEventListener('pointercancel', dragEnd);
document.addEventListener('dblclick', e => { if (e.target.closest?.('.split')) { setRail(0); saveRail(true); } });
document.addEventListener('keydown', e => {
  if (!e.target.matches?.('.split')) return;
  const d = { ArrowLeft: -16, ArrowRight: 16, Home: -999, End: 999 }[e.key];
  if (d) { e.preventDefault(); setRail(Math.max(1, railW() + d)); setRail(railW()); saveRail(); }
  else if (e.key === 'Enter') { e.preventDefault(); setRail(0); saveRail(true); }
});
addEventListener('resize', splitAria);
// 分鏡拖拉排序：用 pointer 事件，滑鼠與觸控都能用
let sort = null;
const sortOver = () => {
  const t = document.elementFromPoint(sort.x, sort.y)?.closest('[data-sort]');
  document.querySelectorAll('.sort-to').forEach(x => x.classList.remove('sort-to'));
  sort.to = t ? +t.dataset.sort : sort.from;
  if (sort.to !== sort.from) t.classList.add('sort-to');
};
const sortScroll = () => {
  if (!sort) return;
  const p = $('.stage .page'), r = p.getBoundingClientRect(), d = sort.y < r.top + 70 ? -12 : sort.y > r.bottom - 70 ? 12 : 0;
  if (d) { p.scrollTop += d; sortOver(); }
  requestAnimationFrame(sortScroll);
};
const sortEnd = ok => {
  if (!sort) return;
  const { from, to } = sort; sort = null;
  document.querySelectorAll('.sort-from,.sort-to').forEach(x => x.classList.remove('sort-from', 'sort-to'));
  if (ok) A.dragShot(from, to);
};
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('[data-grip]'); if (!g || e.button) return;
  e.preventDefault(); g.setPointerCapture(e.pointerId);
  sort = { from: +g.dataset.grip, to: +g.dataset.grip, x: e.clientX, y: e.clientY };
  g.closest('[data-sort]').classList.add('sort-from'); requestAnimationFrame(sortScroll);
});
document.addEventListener('pointermove', e => { if (sort) { sort.x = e.clientX; sort.y = e.clientY; sortOver(); } });
document.addEventListener('pointerup', () => sortEnd(true));
document.addEventListener('pointercancel', () => sortEnd(false));
const mark = el => { document.querySelectorAll('.drag').forEach(x => x.classList.remove('drag')); el?.classList.add('drag'); };
document.addEventListener('dragover', e => { e.preventDefault(); if (!S.ro) mark(e.target.closest?.('[data-img],[data-drop]')); });
document.addEventListener('drop', e => {
  e.preventDefault(); mark(); if (S.ro) return;
  const f = [...e.dataTransfer.files]; if (!f.length) return;
  const t = e.target.closest?.('[data-img]'), pics = f.filter(x => x.type.startsWith('image/')), docs = f.filter(x => !x.type.startsWith('image/'));
  // 工單和圖片一起拖進來：先匯入工單，圖片接著放進去
  if (docs.length) importFiles(f);
  else if (t && pics.length === 1) setImage(+t.dataset.img, pics[0]);
  else addImages(pics);
});
document.addEventListener('paste', e => {
  if (S.ro || S.view !== 'order' || !S.page.startsWith('shot:') || document.querySelector('dialog')) return;
  const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); setImage(+S.page.slice(5), f); }
});
document.addEventListener('click', e => { if (!e.composedPath().some(n => n.classList?.contains('dd'))) document.querySelectorAll('.ddl:not([hidden]),.dpp:not([hidden])').forEach(l => { l.hidden = true; l.parentNode.querySelector('.ddb').setAttribute('aria-expanded', false); }); });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ddl li,.cd')) { e.preventDefault(); e.target.click(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && T.open && !S.show && !document.querySelector('dialog')) A.tourClose(); });
addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

(async () => {
  const em = $('#embedded').textContent.trim();
  document.body.insertAdjacentHTML('beforeend', '<button type="button" id="help" data-act="tourOpen" aria-label="開啟新手導覽" title="新手導覽" hidden>？</button><aside id="tour" role="region" aria-label="新手導覽" hidden></aside><div id="remind" role="alert" hidden></div>');
  if (em) { S.ro = true; S.doc = Safe.doc(JSON.parse(em)); S.view = 'order'; document.title = nice(S.doc.meta.batchTitle); render(); return; }
  try { S.list = await Store.list(); S.brands = Safe.brands(await Store.get('brands')); S.words = (await Store.get('words')) || []; S.opts = (await Store.get('opts')) || {}; S.rem = (await Store.get('rem')) || []; S.cfg = { ...S.cfg, ...((await Store.get('remcfg')) || {}) }; if (await Store.get('bv') === 'table') S.bv = 'table'; } catch (e) { toast('讀取已存資料失敗：' + e.message); }
  render(); if (!S.ro) { tick(true); setInterval(() => tick(), 60000); backfillDues(); }
  try { if (await Store.get('tour') !== 'done') { T.open = true; tourDraw(); } else tourDraw(); } catch { tourDraw(); }
  if (Store.temp) toast('瀏覽器不允許儲存，關閉後資料不會保留');
})();
})();
