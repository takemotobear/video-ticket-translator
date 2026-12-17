/* 資料安全：匯入清洗、匯出遮蔽 */
const Safe = (() => {
const str = (v, max = 20000) => (v == null || typeof v === 'object' ? '' : String(v)).slice(0, max);
const arr = v => (Array.isArray(v) ? v : []);
const strs = v => arr(v).map(x => str(x)).filter(Boolean);
const pick = (v, list, d) => (list.includes(v) ? v : d);
const FIELDS = ['rating', 'copyright', 'specs', 'resizeRule', 'logo', 'endcard', 'frame', 'cta', 'dueDate', 'namingRule'];
const LANGS = ['繁中', '日文', '簡中', '英文', '韓文', '其他'];
const KINDS = ['gameplay', 'ai', 'existing_video', 'graphic', 'endcard', 'mixed', 'tbd', 'shoot'];
const ROLES = ['primary', 'reference', 'self_made', 'ai_gen', 'missing'];

// 只收已知欄位，任何外來 JSON 都先過這裡
function doc(d) {
  if (!d || !Array.isArray(d.videos) || !d.videos.length) throw new Error('不是統一工單格式（找不到 videos）');
  const m = d.meta || {};
  return syncDue({
    schemaVersion: '1.0',
    meta: {
      batchTitle: str(m.batchTitle, 300) || '未命名工單', sourceFile: str(m.sourceFile, 300), sourceType: str(m.sourceType, 20),
      parserMode: str(m.parserMode, 20), convertedAt: str(m.convertedAt, 40), brandId: str(m.brandId, 80), gameName: str(m.gameName, 120),
      marketLanguage: str(m.marketLanguage, 120), campaign: str(m.campaign), dueDate: str(m.dueDate, 80),
      project: str(m.project, 120).trim(), lang: pick(m.lang, LANGS, ''), sharedNotes: strs(m.sharedNotes), warnings: strs(m.warnings), unparsed: strs(m.unparsed).slice(0, 80)
    },
    videos: d.videos.slice(0, 200).map(video)
  });
}
// 交期只存在各支影片；舊資料或解析結果只寫在整份工單時，補進沒填的影片
function syncDue(d) {
  // 沒判讀到的原文跟著子分頁走（整併、拆分才不會混在一起）；舊資料寫在整份工單時搬到第一支
  const left = d.meta?.unparsed;
  if (left?.length && d.videos[0]) d.videos[0].unparsed = [...(d.videos[0].unparsed || []), ...left];
  if (d.meta) delete d.meta.unparsed;
  const due = d.meta?.dueDate;
  if (!due) return d;
  for (const v of d.videos) if (!v.delivery.dueDate?.value) v.delivery.dueDate = { value: due, source: 'workorder', note: '' };
  d.meta.dueDate = '';
  return d;
}
function video(v, i) {
  v = v || {};
  const a = v.audioSubtitle || {}, dl = v.delivery || {};
  const out = {
    id: 'v' + (i + 1), code: str(v.code, 80), title: str(v.title, 300) || '影片 ' + (i + 1), priority: str(v.priority, 40) || '一般',
    productionType: str(v.productionType, 300), duration: str(v.duration, 300), summary: str(v.summary),
    audioSubtitle: {
      needsVoiceover: pick(a.needsVoiceover, ['yes', 'no', 'partial', 'game_vo_only', 'tbd'], 'tbd'), voiceoverDetail: str(a.voiceoverDetail),
      needsSubtitle: pick(a.needsSubtitle, ['yes', 'no', 'title_card_only', 'partial', 'localize_replace', 'tbd'], 'tbd'), subtitleDetail: str(a.subtitleDetail),
      bgmSfxNote: str(a.bgmSfxNote)
    },
    storyboard: arr(v.storyboard).slice(0, 300).map((s, j) => shot(s || {}, j)),
    assetsSummary: arr(v.assetsSummary).map(x => ({ ...asset(x || {}), timeRanges: strs(x?.timeRanges), usedInShots: strs(x?.usedInShots) })),
    delivery: { giftCodes: strs(dl.giftCodes) },
    localizeTitle: str(v.localizeTitle, 20), localizeCols: strs(v.localizeCols).slice(0, 2).map(x => x.slice(0, 20)),
    localizeTable: arr(v.localizeTable).map(r => ({ source: str(r?.source), target: str(r?.target), note: str(r?.note) })),
    specialRequirements: strs(v.specialRequirements),
    unparsed: strs(v.unparsed).slice(0, 80),
    extraImages: arr(v.extraImages).slice(0, 80).filter(x => image(x?.image)).map(x => ({ image: x.image, from: str(x.from, 120) })),
    complianceAlerts: arr(v.complianceAlerts).map(x => ({ level: pick(x?.level, ['critical', 'warning', 'info'], 'info'), category: str(x?.category, 80), text: str(x?.text) })).filter(x => x.text),
    notes: strs(v.notes)
  };
  if (['16:9', '9:16', '1:1', '4:5'].includes(v.ratio)) out.ratio = v.ratio;
  for (const k of ['overview', 'board', 'sound', 'assets', 'delivery', 'localize']) if (v.locks?.[k] === true) (out.locks ||= {})[k] = true;
  for (const k of FIELDS) {
    const f = dl[k] || {}, source = pick(f.source, ['workorder', 'brand_preset', 'missing', 'confirmed'], 'missing');
    out.delivery[k] = { value: source === 'missing' ? '' : str(f.value), source, note: str(f.note) };
  }
  // AI 產出的 JSON 可能只寫在總表，補回各鏡
  for (const r of out.assetsSummary) for (const u of r.usedInShots) {
    const s = out.storyboard[parseInt((u.match(/^#0*(\d+)/) || [])[1], 10) - 1];
    if (s && !s.assets.some(x => x.assetId === r.assetId || (x.label === r.label && x.path === r.path))) s.assets.push({ ...asset(r), timeRange: r.timeRanges[0] || '' });
  }
  return out;
}
function shot(s, j) {
  const p = s.aiPrompt || {};
  const o = {
    index: j + 1, segment: str(s.segment, 120), timecode: str(s.timecode, 60), sourceKind: KINDS.includes(s.sourceKind) ? s.sourceKind : str(s.sourceKind, 40).trim() || 'tbd', visual: str(s.visual),
    voiceoverText: str(s.voiceoverText), subtitleText: str(s.subtitleText), audioCue: str(s.audioCue), specialNote: str(s.specialNote),
    aiPrompt: { firstFrame: str(p.firstFrame), img2vid: str(p.img2vid) }, assets: arr(s.assets).map(x => asset(x || {}))
  };
  if (image(s.image)) o.image = s.image;
  return o;
}
const asset = a => ({ assetId: str(a.assetId, 20), role: pick(a.role, ROLES, 'primary'), tag: str(a.tag, 80), label: str(a.label, 400), path: str(a.path, 1000), timeRange: str(a.timeRange, 120), note: str(a.note), ...(a.inferred === true ? { inferred: true } : {}) });
const image = s => typeof s === 'string' && s.length < 6e6 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
function brands(list) {
  return arr(list).slice(0, 100).map((b, i) => ({
    id: str(b?.id, 80) || 'brand-' + i, name: str(b?.name, 120) || '未命名品牌', displayName: str(b?.displayName || b?.name, 120), market: str(b?.market, 120),
    keywords: strs(b?.keywords),
    defaults: Object.fromEntries([...FIELDS, 'copyrightMissingHint'].map(k => [k, str(b?.defaults?.[k])])),
    defaultCompliance: strs(b?.defaultCompliance)
  }));
}

/* ---- 遮蔽 ---- */
const RULES = [
  ['金鑰', /\b(?:AIza[\w-]{30,}|sk-[\w-]{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|xox[abpr]-[\w-]{10,}|AKIA[A-Z0-9]{16}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+)/g, () => '［已遮蔽金鑰］'],
  ['帳號密碼', /((?:密碼|帳號|账号|密码|password|passwd|pwd|token|api[\s_-]?key)\s*[：:=]\s*)[^\s，。；、]+/gi, (_, a) => a + '［已遮蔽］'],
  ['內部路徑', /file:\/\/[^\s"'<>]+/gi, () => '［內部路徑］'],
  // 從磁碟代號吃到該行最後一個反斜線，只留檔名；寧可多遮也不漏
  ['內部路徑', /(?:(?<![A-Za-z])[A-Za-z]:\\|\\\\(?=[^\s\\]))(?:[^\n]*\\)?([^\n\\、。；｜　（）()「」"<>|]*)/g, (_, f) => '［內部路徑］' + f.trim()],
  ['內部路徑', /(?<![A-Za-z])[A-Za-z]:\/(?!\/)(?:[^\n]*\/)?([^\n/、。；｜　（）()「」"<>|]*)|(?<![\w.])\/(?:Users|home|Volumes|mnt)\/[^\s、。；｜　（）"<>|]+/g, (_, f) => '［內部路徑］' + (f || '').trim()],
  // 被切斷的路徑殘段（沒有磁碟代號但有反斜線）
  ['內部路徑', /[^\s\\、。；｜　\[\]]+\\(?:[^\n]*\\)?([^\n\\、。；｜　（）()「」"<>|]*)/g, (_, f) => '［內部路徑］' + f.trim()],
  ['網址', /https?:\/\/[^\s"'<>）)、，。；]+/gi, () => '［連結已遮蔽］'],
  ['Email', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, () => '［Email］'],
  ['電話', /(?<!\d)(?:\+886[-\s]?|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3}(?!\d)/g, () => '［電話］'],
  ['內網位址', /(?<![\d.])(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?![\d.])/g, () => '［內網位址］']
];
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function text(s, words = [], count) {
  const bump = k => { if (count) count[k] = (count[k] || 0) + 1; };
  for (const [k, re, fn] of RULES) s = s.replace(re, (...a) => { bump(k); return fn(...a); });
  for (const w of words) if (w) s = s.replace(new RegExp(reEsc(w), 'gi'), () => { bump('自訂字詞'); return '＊＊＊'; });
  return s;
}
function mask(v, words, count) {
  if (typeof v === 'string') return image(v) ? v : text(v, words, count);
  if (Array.isArray(v)) return v.map(x => mask(x, words, count));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mask(x, words, count)]));
  return v;
}
return { doc, syncDue, brands, text, mask, strs, FIELDS, LANGS };
})();
