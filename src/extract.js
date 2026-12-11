'use strict';
/* 讀檔：全部在瀏覽器記憶體內完成，沒有任何網路傳輸 */
const Extract = (() => {
const MAX_TOTAL = 120 * 1024 * 1024; // 解壓上限，防壓縮炸彈

async function inflate(bytes, format, limit) {
  const ds = new DecompressionStream(format);
  const w = ds.writable.getWriter();
  w.write(bytes).catch(() => {});
  w.close().catch(() => {});
  const r = ds.readable.getReader();
  const parts = []; let n = 0;
  try {
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      n += value.length;
      if (n > limit) { r.cancel().catch(() => {}); throw new Error('檔案解壓後過大，已停止讀取'); }
      parts.push(value);
    }
  } catch (e) {
    if (/過大/.test(e.message) || !parts.length) throw e; // PDF 串流尾端常有多餘位元組，保留已解出的部分
  }
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function decodeText(bytes) {
  const u = new TextDecoder('utf-8').decode(bytes);
  if (!u.includes('\uFFFD')) return u;
  try { return new TextDecoder('big5', { fatal: true }).decode(bytes); } catch { return u; }
}

async function openZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let e = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('不是有效的 Office 檔案（若是舊版 .xls／.doc 或加密檔，請先另存成新格式）');
  const count = dv.getUint16(e + 10, true);
  let o = dv.getUint32(e + 16, true), total = 0;
  const files = new Map(), media = new Map();
  const td = new TextDecoder();
  for (let i = 0; i < count && o + 46 <= bytes.length && dv.getUint32(o, true) === 0x02014b50; i++) {
    const method = dv.getUint16(o + 10, true), size = dv.getUint32(o + 20, true);
    const nl = dv.getUint16(o + 28, true), xl = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true), lo = dv.getUint32(o + 42, true);
    const name = td.decode(bytes.subarray(o + 46, o + 46 + nl));
    o += 46 + nl + xl + cl;
    if (/\/media\/[^/]+\.\w+$/i.test(name)) media.set(name, { method, size, lo });
    if (!/\.(xml|rels)$/i.test(name) || lo + 30 > bytes.length) continue;
    const st = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    const raw = bytes.subarray(st, st + size);
    const data = method === 0 ? raw : method === 8 ? await inflate(raw, 'deflate-raw', MAX_TOTAL - total) : null;
    if (!data) continue;
    total += data.length;
    files.set(name, td.decode(data));
  }
  return { names: () => [...files.keys()], getText: n => files.get(n) ?? null, media: () => [...media.keys()],
    async getBytes(n) {
      const m = media.get(n); if (!m || m.lo + 30 > bytes.length) return null;
      const st = m.lo + 30 + dv.getUint16(m.lo + 26, true) + dv.getUint16(m.lo + 28, true), raw = bytes.subarray(st, st + m.size);
      const out = m.method === 0 ? raw : m.method === 8 ? await inflate(raw, 'deflate-raw', MAX_TOTAL - total) : null;
      if (out) total += out.length;
      return out;
    } };
}

/**
 * Decode XML / HTML entities cleanly.
 */
function decodeXmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(parseInt(dec, 10)); } catch { return ''; }
    })
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Convert Excel serial date number (e.g. 46303) to YYYY-MM-DD.
 */
function excelSerialToDate(serial) {
  const num = Number(serial);
  if (!Number.isFinite(num) || num < 30000 || num > 70000) return null;
  const ms = Date.UTC(1899, 11, 30) + Math.round(num) * 86400000;
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function colLettersToIndex(letters) {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function extractXmlTagText(xmlFragment, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'g');
  const parts = [];
  let m;
  while ((m = re.exec(xmlFragment)) !== null) {
    parts.push(decodeXmlEntities(m[1]));
  }
  return parts.join('');
}

/**
 * Extract XLSX sheets, rows, cells, and raw text.
 */
async function xlsx(buffer) {
  const zip = await openZip(buffer);
  const sharedStrings = [];
  const ssXml = zip.getText('xl/sharedStrings.xml');
  if (ssXml) {
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRe.exec(ssXml)) !== null) {
      // Remove phonetic runs <rPh>...</rPh> if any, then join all <t> elements
      const cleaned = m[1].replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, '');
      sharedStrings.push(extractXmlTagText(cleaned, 't'));
    }
  }

  const wbXml = zip.getText('xl/workbook.xml') || '';
  const relsXml = zip.getText('xl/_rels/workbook.xml.rels') || '';
  const relMap = {};
  const relRe = /<Relationship\b([^>]*)\/?>/g;
  let rm;
  while ((rm = relRe.exec(relsXml)) !== null) {
    const attrs = rm[1];
    const id = (attrs.match(/\bId="([^"]+)"/) || [])[1];
    const target = (attrs.match(/\bTarget="([^"]+)"/) || [])[1];
    if (id && target) relMap[id] = target;
  }

  const sheets = [];
  const sheetRe = /<sheet\b([^>]*)\/?>/g;
  let sm;
  while ((sm = sheetRe.exec(wbXml)) !== null) {
    const attrs = sm[1];
    const name = decodeXmlEntities((attrs.match(/\bname="([^"]+)"/) || [])[1] || `Sheet${sheets.length + 1}`);
    const rid = (attrs.match(/\br:id="([^"]+)"/) || [])[1];
    const targetRel = relMap[rid] || '';
    const targetPath = targetRel.startsWith('/') ? targetRel.slice(1) : (targetRel.startsWith('xl/') ? targetRel : `xl/${targetRel}`);
    const shXml = zip.getText(targetPath);
    if (!shXml) continue;

    // Optional sheet hyperlinks
    const sheetBase = targetPath.split('/').pop();
    const shRelsXml = zip.getText(`xl/worksheets/_rels/${sheetBase}.rels`) || '';
    const linkTargets = {};
    let lrm;
    const lRe = /<Relationship\b([^>]*)\/?>/g;
    while ((lrm = lRe.exec(shRelsXml)) !== null) {
      const id = (lrm[1].match(/\bId="([^"]+)"/) || [])[1];
      const tgt = (lrm[1].match(/\bTarget="([^"]+)"/) || [])[1];
      if (id && tgt) linkTargets[id] = decodeXmlEntities(tgt);
    }
    const cellLinks = {};
    const hlRe = /<hyperlink\b([^>]*)\/?>/g;
    let hlm;
    while ((hlm = hlRe.exec(shXml)) !== null) {
      const ref = (hlm[1].match(/\bref="([^"]+)"/) || [])[1];
      const hrid = (hlm[1].match(/\br:id="([^"]+)"/) || [])[1];
      if (ref && hrid && linkTargets[hrid]) cellLinks[ref] = linkTargets[hrid];
    }

    const rows = [];
    const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
    let rowM;
    while ((rowM = rowRe.exec(shXml)) !== null) {
      const rowNum = parseInt((rowM[1].match(/\br="(\d+)"/) || [])[1] || '0', 10);
      const rowBody = rowM[2];
      const cells = {};
      const values = [];

      const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cM;
      while ((cM = cellRe.exec(rowBody)) !== null) {
        const cAttrs = cM[1];
        const cBody = cM[2] || '';
        const ref = (cAttrs.match(/\br="([A-Z]+\d+)"/) || [])[1];
        if (!ref) continue;
        const colLetters = ref.replace(/\d+$/, '');
        const colIdx = colLettersToIndex(colLetters);
        const type = (cAttrs.match(/\bt="([^"]+)"/) || [])[1] || '';

        let val = '';
        if (type === 's') {
          const vMatch = cBody.match(/<v>([\s\S]*?)<\/v>/);
          if (vMatch) {
            const idx = parseInt(vMatch[1].trim(), 10);
            val = sharedStrings[idx] != null ? sharedStrings[idx] : '';
          }
        } else if (type === 'inlineStr') {
          val = extractXmlTagText(cBody, 't');
        } else {
          const vMatch = cBody.match(/<v>([\s\S]*?)<\/v>/);
          if (vMatch) val = decodeXmlEntities(vMatch[1]);
        }

        val = val.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
        if (cellLinks[ref] && !val.includes(cellLinks[ref])) {
          val = val ? `${val}\n${cellLinks[ref]}` : cellLinks[ref];
        }
        if (val !== '') {
          cells[colLetters] = val;
          values[colIdx] = val;
        }
      }

      if (Object.keys(cells).length > 0) {
        // Convert Excel serial date when label indicates a date
        const aVal = cells.A || '';
        if (/日期|交付|截止|交期|due|deadline/i.test(aVal) && cells.B && /^\d{5}(\.\d+)?$/.test(cells.B.trim())) {
          const converted = excelSerialToDate(cells.B.trim());
          if (converted) {
            cells.B = converted;
            values[1] = converted;
          }
        }
        rows.push({ rowNum, cells, values });
      }
    }

    sheets.push({ name, rows, path: targetPath });
  }

  const rawText = sheets.map(s => {
    const header = `=== 工作表：${s.name} ===`;
    const body = s.rows.map(r => {
      const pairs = Object.entries(r.cells).map(([k, v]) => `[${k}] ${v}`);
      return `R${r.rowNum}: ${pairs.join(' | ')}`;
    }).join('\n');
    return `${header}\n${body}`;
  }).join('\n\n');

  return { type: 'xlsx', sheets, rawText };
}

/**
 * Extract PPTX slides, text frames, tables, and speaker notes.
 */
async function pptx(buffer) {
  const zip = await openZip(buffer);
  const slideNames = zip.names()
    .filter(n => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)/i)[1], 10);
      const nb = parseInt(b.match(/slide(\d+)/i)[1], 10);
      return na - nb;
    });

  const slides = [];
  for (const sName of slideNames) {
    const idx = parseInt(sName.match(/slide(\d+)/i)[1], 10);
    const xml = zip.getText(sName) || '';

    const fullText = f => [...f.matchAll(/<a:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/a:p>)/g)].map(m => extractXmlTagText((m[1] || '').replace(/<a:br\b[^>]*?(?:\/>|>[\s\S]*?<\/a:br>)/g, '<a:t>\n</a:t>'), 'a:t')).join('\n');
    const frames = [...xml.matchAll(/<p:graphicFrame\b[\s\S]*?<\/p:graphicFrame>/g)].filter(m => /<a:tbl\b/.test(m[0])).map(m => +((m[0].match(/<a:off x="(-?\d+)"/) || [])[1] || 0));

    // Extract tables first
    const tables = [];
    const tblRe = /<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/g;
    let tm;
    for (let ti = 0; (tm = tblRe.exec(xml)) !== null; ti++) {
      const rows = [];
      rows.full = [...tm[1].matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g)].map(r => [...r[1].matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g)].map(c => fullText(c[1])));
      rows.x = [frames[ti] || 0]; for (const g of tm[1].matchAll(/<a:gridCol w="(\d+)"/g)) rows.x.push(rows.x[rows.x.length - 1] + +g[1]);
      const trRe = /<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g;
      let trm;
      while ((trm = trRe.exec(tm[1])) !== null) {
        const row = [];
        const tcRe = /<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g;
        let tcm;
        while ((tcm = tcRe.exec(trm[1])) !== null) {
          const paras = [];
          const pRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
          let pm;
          while ((pm = pRe.exec(tcm[1])) !== null) {
            const txt = extractXmlTagText(pm[1], 'a:t').trim();
            if (txt) paras.push(txt);
          }
          row.push(paras.join('\n'));
        }
        if (row.some(Boolean)) rows.push(row);
      }
      if (rows.length > 0) tables.push(rows);
    }

    // Extract non-table text shapes
    const xmlWithoutTables = xml.replace(/<a:tbl\b[^>]*>[\s\S]*?<\/a:tbl>/g, '');
    const texts = [], full = [];
    const spRe = /<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/g;
    let spm;
    while ((spm = spRe.exec(xmlWithoutTables)) !== null) {
      const paras = [];
      const pRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
      let pm;
      while ((pm = pRe.exec(spm[1])) !== null) {
        const txt = extractXmlTagText(pm[1], 'a:t').trim();
        if (txt) paras.push(txt);
      }
      if (paras.length > 0) { texts.push(paras.join('\n')); full.push(fullText(spm[1])); }
    }

    // 圖片（位置用來對應到表格的哪一欄）
    const rel = new Map([...(zip.getText(`ppt/slides/_rels/slide${idx}.xml.rels`) || '').matchAll(/<Relationship\b[^>]*>/g)].map(m => [(m[0].match(/\bId="([^"]+)"/) || [])[1], (m[0].match(/\bTarget="([^"]+)"/) || [])[1]]));
    const pics = [];
    if (tables.length) for (const m of xml.matchAll(/<p:pic\b[\s\S]*?<\/p:pic>/g)) {
      const t = rel.get((m[0].match(/r:embed="([^"]+)"/) || [])[1]), p = m[0].match(/<a:off x="(-?\d+)"[^>]*\/>\s*<a:ext cx="(\d+)"/);
      if (!t || !p) continue;
      const data = await zip.getBytes('ppt/' + t.replace(/^\.\.\//, '').replace(/^\/ppt\//, '')).catch(() => null), e = t.split('.').pop().toLowerCase();
      if (data) pics.push({ x: +p[1] + p[2] / 2, bytes: data, type: 'image/' + (e === 'jpg' ? 'jpeg' : e) });
    }

    // Speaker notes
    const notesXml = zip.getText(`ppt/notesSlides/notesSlide${idx}.xml`) || '';
    const noteParas = [];
    if (notesXml) {
      const npRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
      let npm;
      while ((npm = npRe.exec(notesXml)) !== null) {
        const txt = extractXmlTagText(npm[1], 'a:t').trim();
        if (txt && !/^\d+$/.test(txt)) noteParas.push(txt);
      }
    }

    const title = texts[0] ? texts[0].split('\n')[0].trim() : `第 ${idx} 頁`;
    slides.push({
      index: idx,
      title,
      texts,
      full,
      pics,
      tables,
      notes: noteParas.join('\n')
    });
  }

  const rawText = slides.map(s => {
    const parts = [`=== 投影片 #${s.index}：${s.title} ===`];
    if (s.texts.length) parts.push(s.texts.join('\n'));
    for (const tbl of s.tables) {
      parts.push('[表格]\n' + tbl.map(r => r.join(' | ')).join('\n'));
    }
    if (s.notes) parts.push(`[備忘稿]\n${s.notes}`);
    return parts.join('\n');
  }).join('\n\n');

  return { type: 'pptx', slides, rawText };
}

/**
 * Extract DOCX paragraphs and tables in document order.
 */
async function docx(buffer) {
  const zip = await openZip(buffer);
  const xml = zip.getText('word/document.xml') || '';
  const bodyMatch = xml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/);
  const body = bodyMatch ? bodyMatch[1] : xml;

  const blocks = [];
  // Scan top-level paragraphs and tables by balancing depth
  let pos = 0;
  while (pos < body.length) {
    const nextP = body.indexOf('<w:p', pos);
    const nextTbl = body.indexOf('<w:tbl', pos);
    if (nextP === -1 && nextTbl === -1) break;

    const isTbl = nextTbl !== -1 && (nextP === -1 || nextTbl < nextP);
    if (isTbl) {
      const endTbl = findMatchingClose(body, nextTbl, 'w:tbl');
      if (endTbl === -1) break;
      const tblXml = body.slice(nextTbl, endTbl);
      const rows = [];
      const trRe = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
      let trm;
      while ((trm = trRe.exec(tblXml)) !== null) {
        const row = [];
        const tcRe = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
        let tcm;
        while ((tcm = tcRe.exec(trm[1])) !== null) {
          const paras = [];
          const pRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
          let pm;
          while ((pm = pRe.exec(tcm[1])) !== null) {
            const t = extractDocxParagraphText(pm[1]).trim();
            if (t) paras.push(t);
          }
          row.push(paras.join('\n'));
        }
        if (row.some(Boolean)) rows.push(row);
      }
      if (rows.length) blocks.push({ type: 'table', rows });
      pos = endTbl;
    } else {
      // Ensure tag boundary (<w:p> or <w:p ...>, not <w:pPr>)
      const charAfter = body[nextP + 4];
      if (charAfter !== '>' && charAfter !== ' ' && charAfter !== '/') {
        pos = nextP + 4;
        continue;
      }
      const endP = findMatchingClose(body, nextP, 'w:p');
      if (endP === -1) break;
      const pXml = body.slice(nextP, endP);
      const text = extractDocxParagraphText(pXml).trim();
      const isHeading = /<w:pStyle\b[^>]*w:val="(?:Heading|標題|Title)/i.test(pXml);
      if (text) blocks.push({ type: isHeading ? 'heading' : 'paragraph', text });
      pos = endP;
    }
  }

  const rawText = blocks.map(b => {
    if (b.type === 'table') return '[表格]\n' + b.rows.map(r => r.join(' | ')).join('\n');
    return b.type === 'heading' ? `## ${b.text}` : b.text;
  }).join('\n\n');

  return { type: 'docx', blocks, rawText };
}

function findMatchingClose(xml, startIdx, tagName) {
  const openTag = `<${tagName}`;
  const closeTag = `</${tagName}>`;
  // Check self-closing
  const firstGt = xml.indexOf('>', startIdx);
  if (firstGt === -1) return -1;
  if (xml[firstGt - 1] === '/') return firstGt + 1;

  let depth = 1;
  let i = firstGt + 1;
  while (i < xml.length && depth > 0) {
    const nextOpen = xml.indexOf(openTag, i);
    const nextClose = xml.indexOf(closeTag, i);
    if (nextClose === -1) return -1;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      const ch = xml[nextOpen + openTag.length];
      if (ch === '>' || ch === ' ' || ch === '/') {
        const gt = xml.indexOf('>', nextOpen);
        if (gt !== -1 && xml[gt - 1] !== '/') depth++;
        i = gt === -1 ? nextOpen + openTag.length : gt + 1;
      } else {
        i = nextOpen + openTag.length;
      }
    } else {
      depth--;
      i = nextClose + closeTag.length;
    }
  }
  return depth === 0 ? i : -1;
}

function extractDocxParagraphText(pXml) {
  return decodeXmlEntities(
    pXml
      .replace(/<w:br\b[^>]*\/>/g, '\n')
      .replace(/<w:tab\b[^>]*\/>/g, '\t')
      .replace(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g, '\u0000$1\u0001')
      .replace(/<[^>]+>/g, '')
      .replace(/[^\u0000\u0001\n\t]+/g, (seg, idx, full) => {
        // Keep only text inside markers or newlines
        return seg;
      })
  ).replace(/[\u0000\u0001]/g, '');
}

/* ---------- PDF：照座標還原每一行與欄位，附帶 JPEG 圖片 ---------- */
const RAD = Object.fromEntries('⻑長⻝食⺠民⻩黃⻘青⻓长⻔门⻅见⻋车⻚页⻛风⻜飞⻢马⻣骨⻥鱼⻦鸟⻨麦⻬齐⻰龙⻄西⻆角⺟母⻫齊⻭齒⻯竜⻱龜⻲龟⼾戶⺩王⺼月⻌辶⻤鬼'.match(/../gu).map(p => [p[0], p[1]]));
const unRad = t => t.replace(/[\u2E80-\u2FDF\uF900-\uFAFF]/g, c => RAD[c] || c.normalize('NFKC'));
const bin = a => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); return s; };

// 通用語法分析器：名稱→'/X'、參照→{r}、字串→{s}、運算子→{op}
function pdfReader(src, pos = 0) {
  const WS = /[\s\0]/, DELIM = /[\s\0()<>[\]{}/%]/;
  const skip = () => { for (;;) { while (pos < src.length && WS.test(src[pos])) pos++; if (src[pos] !== '%') return; while (pos < src.length && !/[\r\n]/.test(src[pos])) pos++; } };
  const word = () => { const a = pos; while (pos < src.length && !DELIM.test(src[pos])) pos++; return src.slice(a, pos); };
  function next(depth = 0) {
    skip(); if (pos >= src.length || depth > 60) return undefined;
    const c = src[pos];
    if (c === '/') { pos++; return '/' + word().replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))); }
    if (c === '(') {
      let d = 1, a = ++pos;
      while (pos < src.length && d) { const k = src[pos++]; if (k === '\\') pos++; else if (k === '(') d++; else if (k === ')') d--; }
      return { s: src.slice(a, pos - 1).replace(/\\(\r\n|[0-7]{1,3}|[\s\S])/g, (_, e) => /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8) & 255) : /^[\r\n]/.test(e) ? '' : ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' })[e] ?? e) };
    }
    if (c === '<' && src[pos + 1] === '<') {
      pos += 2; const o = {};
      for (;;) { skip(); if (pos >= src.length) return o; if (src.startsWith('>>', pos)) { pos += 2; return o; } const k = next(depth + 1); if (typeof k !== 'string') continue; o[k] = next(depth + 1); }
    }
    if (c === '<') { const e = src.indexOf('>', pos), h = src.slice(pos + 1, e < 0 ? undefined : e).replace(/[^0-9a-f]/gi, ''); pos = e < 0 ? src.length : e + 1; return { s: (h.match(/..?/g) || []).map(x => String.fromCharCode(parseInt(x.padEnd(2, '0'), 16))).join('') }; }
    if (c === '[') { pos++; const a = []; for (;;) { skip(); if (pos >= src.length) return a; if (src[pos] === ']') { pos++; return a; } a.push(next(depth + 1)); } }
    if (/[)>\]{}]/.test(c)) { pos++; return next(depth); }
    const w = word();
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) {
      if (/^\d+$/.test(w)) { const m = /^\s+\d+\s+R(?![A-Za-z])/.exec(src.slice(pos, pos + 24)); if (m) { pos += m[0].length; return { r: +w }; } }
      return +w;
    }
    return { op: w };
  }
  return { next, get pos() { return pos; }, set pos(v) { pos = v; } };
}
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];

async function pdf(bytes) {
  const src = new TextDecoder('x-user-defined').decode(bytes).replace(/[\uF780-\uF7FF]/g, c => String.fromCharCode(c.charCodeAt(0) & 255));
  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(src)) throw new Error('這份 PDF 有加密，請先另存成沒有密碼的 PDF，或改用「貼上文字」');
  const objs = new Map(); let total = 0, m;
  const get = v => { for (let i = 0; i < 20 && v && v.r != null; i++) v = objs.get(v.r)?.d; return v; };
  const re = /(?:^|[\s>])(\d+)\s+\d+\s+obj\b/g;
  while ((m = re.exec(src))) {
    const rd = pdfReader(src, re.lastIndex), d = rd.next(), tail = /^\s*stream\r?\n?/.exec(src.slice(rd.pos, rd.pos + 40));
    const o = { d }; re.lastIndex = rd.pos;
    if (tail) {
      o.a = rd.pos + tail[0].length;
      const L = d && d['/Length']; let e = typeof L === 'number' && /^\s*endstream/.test(src.slice(o.a + L, o.a + L + 14)) ? o.a + L : src.indexOf('endstream', o.a);
      o.b = e < 0 ? src.length : e; re.lastIndex = o.b;
    }
    objs.set(+m[1], o);
  }
  const filters = d => [].concat(get(d['/Filter']) || []).map(get);
  async function data(o) {
    let b = bytes.subarray(o.a, o.b);
    for (const f of filters(o.d)) {
      if (f !== '/FlateDecode') return null;
      try { b = await inflate(b, 'deflate', MAX_TOTAL - total); } catch (e) { if (/過大/.test(e.message)) throw e; return null; }
      total += b.length;
    }
    return b;
  }
  for (const o of [...objs.values()]) if (o.a && o.d?.['/Type'] === '/ObjStm') {
    const b = await data(o); if (!b) continue;
    const s = bin(b), first = get(o.d['/First']), head = pdfReader(s.slice(0, first));
    for (let i = 0; i < get(o.d['/N']); i++) { const n = head.next(), off = head.next(); if (typeof off !== 'number') break; if (!objs.has(n)) objs.set(n, { d: pdfReader(s, first + off).next() }); }
  }

  const hex = s => { let n = 0; for (const c of s) n = n * 256 + c.charCodeAt(0); return n; };
  const u16 = s => { let o = ''; for (let i = 0; i + 1 < s.length; i += 2) o += String.fromCharCode(hex(s.slice(i, i + 2))); return s.length === 1 ? s : o; };
  const fonts = new Map();
  async function font(d) {
    if (!d) return null;
    if (fonts.has(d)) return fonts.get(d);
    const wide = d['/Subtype'] === '/Type0', map = new Map(), w = new Map(), enc = String(get(d['/Encoding']) || '');
    const f = { n: wide ? 2 : 1, map, w, dw: wide ? 1000 : 500, k: .001, utf16: /UTF16|UCS2/.test(enc) };
    fonts.set(d, f);
    const tu = objs.get(d['/ToUnicode']?.r), tb = tu?.a && await data(tu);
    if (tb) {
      const rd = pdfReader(bin(tb)); let args = [], t;
      while ((t = rd.next()) !== undefined) {
        if (!t.op) { args.push(t); continue; }
        if (t.op === 'endbfchar') for (let i = 0; i + 1 < args.length; i += 2) { if (args[i].s != null && args[i + 1].s != null) map.set(hex(args[i].s), u16(args[i + 1].s)); }
        if (t.op === 'endbfrange') for (let i = 0; i + 2 < args.length; i += 3) {
          const a = hex(args[i].s || ''), b = hex(args[i + 1].s || ''), to = args[i + 2];
          for (let c = a; c <= b && c - a < 65536; c++) if (Array.isArray(to)) { if (to[c - a]?.s != null) map.set(c, u16(to[c - a].s)); } else if (to.s != null) { const t0 = u16(to.s); map.set(c, t0.slice(0, -1) + String.fromCharCode(t0.charCodeAt(t0.length - 1) + c - a)); }
        }
        args = [];
      }
    }
    if (wide) {
      const c = get((get(d['/DescendantFonts']) || [])[0]) || {}, W = get(c['/W']) || []; f.dw = get(c['/DW']) ?? 1000;
      for (let i = 0; i < W.length;) { const a = get(W[i]), b = get(W[i + 1]); if (Array.isArray(b)) { b.forEach((x, j) => w.set(a + j, get(x))); i += 2; } else { for (let j = a; j <= b && j - a < 65536; j++) w.set(j, get(W[i + 2])); i += 3; } }
    } else {
      (get(d['/Widths']) || []).forEach((x, i) => w.set((get(d['/FirstChar']) || 0) + i, get(x)));
      if (d['/Subtype'] === '/Type3') f.k = Math.abs((get(d['/FontMatrix']) || [.001])[0]);
    }
    return f;
  }

  const pages = []; const seen = new Set();
  (function walk(v, res) {
    const d = get(v); if (!d || seen.has(d) || pages.length >= 300) return; seen.add(d);
    res = get(d['/Resources']) || res;
    const kids = get(d['/Kids']); if (Array.isArray(kids)) kids.forEach(k => walk(k, res)); else pages.push({ d, res });
  })([...objs.values()].map(o => o.d).filter(d => d?.['/Type'] === '/Catalog').pop()?.['/Pages']);

  const lines = [], pics = []; let bad = 0, chars = 0;
  const images = [], imageSkips = {}, done = new Set();
  const skipImg = why => { imageSkips[why] = (imageSkips[why] || 0) + 1; };
  async function grab(o, p) {
    if (done.has(o)) return; done.add(o); // 同一張圖每頁重複出現只算一次
    const d = o.d, w = get(d['/Width']), h = get(d['/Height']);
    if (get(d['/ImageMask']) || w < 48 || h < 48) return skipImg('小圖示或遮罩');
    if (images.length >= 80) return skipImg('超過 80 張上限');
    const fl = filters(d);
    try {
      if (fl[fl.length - 1] === '/DCTDecode' && fl.slice(0, -1).every(f => f === '/FlateDecode')) {
        let b = bytes.slice(o.a, o.b); for (let i = 0; i < fl.length - 1; i++) b = await inflate(b, 'deflate', MAX_TOTAL - total);
        return images.push({ ...p, bytes: b, type: 'image/jpeg' });
      }
      let cs = get(d['/ColorSpace']); if (Array.isArray(cs) && get(cs[0]) === '/ICCBased') cs = { 1: '/DeviceGray', 3: '/DeviceRGB' }[get(objs.get(cs[1]?.r)?.d?.['/N'])];
      const n = cs === '/DeviceRGB' ? 3 : cs === '/DeviceGray' ? 1 : 0;
      if (!n || get(d['/BitsPerComponent']) !== 8 || fl.some(f => f !== '/FlateDecode') || w * h > 25e6) return skipImg('特殊壓縮或色彩格式');
      let b = await data(o); if (!b) return skipImg('特殊壓縮或色彩格式');
      const parms = get([].concat(get(d['/DecodeParms']) || [])[0]) || {}, line = w * n;
      if (get(parms['/Predictor']) >= 10) b = unpredict(b, line, n, h);
      if (b.length < line * h) return skipImg('圖片資料不完整');
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) { rgba[i * 4] = b[i * n]; rgba[i * 4 + 1] = b[i * n + (n > 1 ? 1 : 0)]; rgba[i * 4 + 2] = b[i * n + (n > 1 ? 2 : 0)]; rgba[i * 4 + 3] = 255; }
      images.push({ ...p, imageData: new ImageData(rgba, w, h) });
    } catch { skipImg('圖片解不開'); }
  }
  for (const [pi, pg] of pages.entries()) {
    const items = [], shown = []; let steps = 0;
    const box = get(pg.d['/CropBox']) || get(pg.d['/MediaBox']) || [0, 0, 595, 842], H = get(box[3]), area = (get(box[2]) - get(box[0])) * (H - get(box[1]));
    let code = '';
    for (const c of [].concat(Array.isArray(get(pg.d['/Contents'])) ? get(pg.d['/Contents']) : pg.d['/Contents'] || [])) { const o = objs.get(c.r), b = o?.a && await data(o); if (b) code += bin(b) + '\n'; }
    async function run(code, res, ctm, depth) {
      const rd = pdfReader(code), st = []; let g = { m: ctm, f: null, z: 1, tc: 0, tw: 0, tl: 0, th: 1, clip: null }, pt = [], cut = false, tm = [1, 0, 0, 1, 0, 0], lm = tm, args = [], t;
      const move = (x, y) => { tm = lm = mul([1, 0, 0, 1, x, y], lm); };
      const pts = a => { for (let i = 0; i + 1 < a.length; i += 2) pt.push([a[i] * g.m[0] + a[i + 1] * g.m[2] + g.m[4], a[i] * g.m[1] + a[i + 1] * g.m[3] + g.m[5]]); };
      const put = list => {
        if (!g.f) return;
        let cur = null;
        const end = () => { if (cur && cur.text.trim()) items.push(cur); cur = null; };
        for (const e of list) {
          if (typeof e === 'number') { tm = mul([1, 0, 0, 1, -e / 1000 * g.z * g.th, 0], tm); if (e < -700) end(); continue; }
          if (!e || e.s == null) continue;
          for (let i = 0; i + g.f.n <= e.s.length; i += g.f.n) {
            const raw = e.s.slice(i, i + g.f.n), c = hex(raw);
            let ch = g.f.map.get(c); if (ch === undefined) ch = g.f.utf16 ? u16(raw) : g.f.n === 1 && !g.f.map.size ? raw : '\uFFFD';
            chars++; if (ch === '\uFFFD') { bad++; ch = ''; }
            const a = mul(tm, g.m), size = Math.hypot(a[2], a[3]) * g.z, adv = ((g.f.w.get(c) ?? g.f.dw) * g.f.k * g.z + g.tc + (raw === ' ' ? g.tw : 0)) * g.th;
            tm = mul([1, 0, 0, 1, adv, 0], tm);
            const b = mul(tm, g.m);
            if (!cur) cur = { x: a[4], y: H - a[5], size, text: '', r: 0 };
            cur.text += ch.replace(/[\0\u00AD\u200B]/g, ''); cur.r = b[4];
          }
        }
        end();
      };
      while ((t = rd.next()) !== undefined) {
        if (!t.op) { args.push(t); if (args.length > 200) args.shift(); continue; }
        if (++steps > 2e6) return;
        const A = args; args = [];
        switch (t.op) {
          case 'q': st.push({ ...g }); break;
          case 'Q': if (st.length) g = st.pop(); break;
          case 'cm': g.m = mul(A, g.m); break;
          case 'm': case 'l': case 'c': case 'v': case 'y': pts(A); break;
          case 're': pts([A[0], A[1], A[0] + A[2], A[1], A[0], A[1] + A[3], A[0] + A[2], A[1] + A[3]]); break;
          case 'W': case 'W*': cut = true; break;
          case 'n': case 'f': case 'F': case 'f*': case 'S': case 's': case 'B': case 'B*': case 'b': case 'b*':
            if (cut && pt.length) { const X = pt.map(p => p[0]), Y = pt.map(p => p[1]), k = g.clip || [-1e9, -1e9, 1e9, 1e9]; g.clip = [X.reduce((a, b) => Math.min(a, b), k[2]), Y.reduce((a, b) => Math.min(a, b), k[3]), X.reduce((a, b) => Math.max(a, b), k[0]), Y.reduce((a, b) => Math.max(a, b), k[1])]; g.clip = [Math.max(k[0], g.clip[0]), Math.max(k[1], g.clip[1]), Math.min(k[2], g.clip[2]), Math.min(k[3], g.clip[3])]; }
            pt = []; cut = false; break;
          case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break;
          case 'Tf': g.f = await font(get((get(res?.['/Font']) || {})[A[0]])); g.z = A[1]; break;
          case 'Tm': tm = lm = A; break;
          case 'Td': move(A[0], A[1]); break;
          case 'TD': g.tl = -A[1]; move(A[0], A[1]); break;
          case 'TL': g.tl = A[0]; break;
          case 'Tc': g.tc = A[0]; break;
          case 'Tw': g.tw = A[0]; break;
          case 'Tz': g.th = A[0] / 100; break;
          case 'T*': move(0, -g.tl); break;
          case 'Tj': put(A); break;
          case 'TJ': put(A[0] || []); break;
          case "'": move(0, -g.tl); put(A); break;
          case '"': g.tw = A[0]; g.tc = A[1]; move(0, -g.tl); put([A[2]]); break;
          case 'ID': { const e = /\sEI(?=\s)/g; e.lastIndex = rd.pos; const k = e.exec(code); rd.pos = k ? k.index + 3 : code.length; break; }
          case 'Do': {
            const o = objs.get((get(res?.['/XObject']) || {})[A[0]]?.r), d = o?.d; if (!o?.a) break;
            if (d['/Subtype'] === '/Form' && depth < 8) { const b = await data(o); if (b) await run(bin(b), get(d['/Resources']) || res, mul((get(d['/Matrix']) || [1, 0, 0, 1, 0, 0]).map(get), g.m), depth + 1); }
            else if (d['/Subtype'] === '/Image') {
              const k = g.clip || [-1e9, -1e9, 1e9, 1e9], M = g.m, x0 = Math.max(k[0], M[4] + Math.min(0, M[0]) + Math.min(0, M[2])), x1 = Math.min(k[2], M[4] + Math.max(0, M[0]) + Math.max(0, M[2])), y0 = Math.max(k[1], M[5] + Math.min(0, M[1]) + Math.min(0, M[3])), y1 = Math.min(k[3], M[5] + Math.max(0, M[1]) + Math.max(0, M[3]));
              const w = x1 - x0, h = y1 - y0, p = { page: pi, x: x0, y: H - y1, w, h };
              await grab(o, p);
              if (w < 60 || h < 40 || w * h > area * .85) break;
              shown.push(p); const fl = filters(d);
              if (fl.length === 1 && fl[0] === '/DCTDecode' && pics.length < 60) pics.push({ ...p, bytes: bytes.slice(o.a, o.b), type: 'image/jpeg' });
            }
          }
        }
      }
    }
    await run(code, pg.res, [1, 0, 0, 1, 0, 0], 0);
    // 疊在圖片上的短字（來源網址、張數）不是工單內容
    const keep = items.filter(i => i.text.trim().length > 40 || !shown.some(p => i.x >= p.x && i.r <= p.x + p.w + 2 && i.y >= p.y && i.y <= p.y + p.h));
    keep.sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const i of keep) { const r = rows[rows.length - 1]; if (r && Math.abs(r.y - i.y) < Math.max(2, Math.min(r.size, i.size) * .45)) { r.it.push(i); r.size = Math.max(r.size, i.size); } else rows.push({ page: pi, y: i.y, size: i.size, it: [i] }); }
    const right = Math.max(0, ...keep.map(i => i.r));
    let prev = null;
    for (const r of rows) {
      const cells = []; let c = null;
      for (const i of r.it.sort((a, b) => a.x - b.x)) {
        if (c && Math.abs(i.x - c.lx) < .6 && i.text === c.lt) continue; // 假粗體會重畫一次
        const gap = c ? i.x - c.r : 0;
        if (!c || gap > r.size * 1.3) { c = { x: i.x, text: i.text }; cells.push(c); } else c.text += (gap > r.size * .16 && !/\s$/.test(c.text) && !/^\s/.test(i.text) ? ' ' : '') + i.text;
        c.r = i.r; c.lx = i.x; c.lt = i.text;
      }
      let list = cells.map(k => ({ x: k.x, text: unRad(k.text).replace(/\s+/g, ' ').trim() })).filter(k => k.text);
      if (list.length > 1 && /^([•●○◦▪‧·*-]|\d{1,2}[.、])$/.test(list[0].text)) { list[1].text = list[0].text + ' ' + list[1].text; list.shift(); }
      if (!list.length) continue;
      const line = { page: pi, y: r.y, x: list[0].x, size: r.size, cells: list, r: cells[cells.length - 1].r, text: list.map(k => k.text).join('\t') };
      // 自動換行的段落接回同一行
      if (prev && list.length === 1 && prev.cells.length === 1 && prev.r > right - r.size * 1.8 && Math.abs(prev.size - r.size) < .5 && line.y - prev.y0 < r.size * 2.2 && Math.abs(line.x - prev.x) < 2 && !/[。！？!?：:」]$/.test(prev.text)) { prev.text = prev.cells[0].text += line.text; prev.r = line.r; prev.y0 = line.y; continue; }
      line.y0 = line.y; lines.push(prev = line);
    }
  }
  const rawText = lines.map(l => l.text).join('\n').trim();
  // 沒有文字層（掃描檔）或字型沒有對照表：寧可擋下，不要產生錯的分鏡
  if (rawText.length < 20 || bad > chars * .1) throw new Error('這份 PDF 的文字無法正確讀取（可能是掃描檔）。請打開 PDF 全選複製，改用「貼上文字」');
  // 圖片旁的文字：同高度的那幾行，沒有就取正上方最近的一行
  for (const p of images) {
    const on = lines.filter(l => l.page === p.page), side = on.filter(l => l.y >= p.y - 6 && l.y <= p.y + p.h + 6), above = on.filter(l => l.y < p.y).slice(-1);
    p.near = (side.length && side.length <= 3 ? side : above).map(l => l.text).join(' '); p.from = `PDF 第 ${p.page + 1} 頁`;
  }
  return { type: 'pdf', rawText, lines, pics, images, imageSkips, warning: 'PDF 沒有段落與表格標記，內容是依文字位置還原的，請對照原檔確認。' };
}

// PNG 預測器還原
function unpredict(src, line, bpp, rows) {
  const out = new Uint8Array(line * rows);
  for (let y = 0, i = 0; y < rows && i < src.length; y++) {
    const f = src[i++];
    for (let x = 0; x < line; x++, i++) {
      const o = y * line + x, a = x >= bpp ? out[o - bpp] : 0, b = y ? out[o - line] : 0, c = y && x >= bpp ? out[o - line - bpp] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[o] = (src[i] || 0) + p;
    }
  }
  return out;
}

/**
 * Clean HTML tag stripping while keeping <br> as newline.
 */
function stripHtml(html) {
  if (!html) return '';
  return decodeXmlEntities(
    String(html)
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/t[dh]>/gi, ' ')
      .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

return { xlsx, pptx, docx, pdf, stripHtml, decodeText, openZip };
})();
