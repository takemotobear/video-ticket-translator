'use strict';
/* 工單解析（純文字規則，不執行、不插入任何來自工單的 HTML） */
const Parser = (() => {
const path = {
  extname: f => (String(f).match(/\.[^.\\/]+$/) || [''])[0],
  basename: (f, ext) => { const b = String(f).split(/[\\/]/).pop(); return ext && b.toLowerCase().endsWith(ext.toLowerCase()) ? b.slice(0, -ext.length) : b; }
};
const { stripHtml } = Extract;

function detectBrand(text, brands, forcedBrandId) {
  if (forcedBrandId && forcedBrandId !== 'auto') {
    if (forcedBrandId === 'none') return null;
    return brands.find(b => b.id === forcedBrandId) || null;
  }
  const haystack = String(text || '');
  let best = null;
  let bestScore = 0;
  for (const b of brands) {
    let score = 0;
    for (const kw of b.keywords || []) {
      if (!kw) continue;
      if (haystack.includes(kw)) {
        score += kw.length >= 4 ? 3 : 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return bestScore > 0 ? best : null;
}

function makeField(workorderVal, brandDefault, missingHint, extraNote) {
  const cleanWo = (workorderVal || '').trim();
  if (cleanWo) {
    return { value: cleanWo, source: 'workorder', note: extraNote || '' };
  }
  const cleanBrand = (brandDefault || '').trim();
  if (cleanBrand) {
    return {
      value: cleanBrand,
      source: 'brand_preset',
      note: extraNote || '原始工單未明確記載，已依品牌預設自動帶入，開工前請確認'
    };
  }
  return {
    value: '工單未寫 / 待確認',
    source: 'missing',
    note: missingHint || extraNote || '原始工單未提供此規格，請向發單方 / PM 確認'
  };
}

function extractGiftCodes(text) {
  if (!text) return [];
  const codes = new Set();
  const re = /(?:禮包碼|輸入|序號)[：:\s]*([A-Z0-9][A-Z0-9、,，\s\/\-]{3,})/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const tokens = m[1].match(/\b[A-Z]{2,}[0-9]{2,}[A-Z0-9]*\b/g) || [];
    for (const t of tokens) codes.add(t);
  }
  const standalone = text.match(/\b(?:SUPER|DATE|VIP|GIFT|HERO|NEW|OPEN)[A-Z]*[0-9]{2,4}\b/g) || [];
  for (const s of standalone) codes.add(s);
  return Array.from(codes);
}

function extractComplianceAlerts(text, extraCritical) {
  const alerts = [];
  const seen = new Set();
  const addAlert = (level, category, body) => {
    const clean = (body || '').trim();
    if (!clean) return;
    const key = `${category}:${clean.slice(0, 40)}`;
    if (seen.has(key)) return;
    seen.add(key);
    alerts.push({ level, category, text: clean });
  };

  if (extraCritical && extraCritical.trim()) {
    addAlert('critical', '尺度遮擋（必看）', extraCritical.trim());
  }

  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    const bracketM = line.match(/^【([^】]+)】\s*(.*)$/);
    if (bracketM) {
      const cat = bracketM[1].trim();
      const body = bracketM[2].trim();
      const isCrit = /尺度|遮擋|版權|IP|重要|必看|和諧|禁止|肖像/i.test(cat + body);
      addAlert(isCrit ? 'critical' : 'warning', cat, body || line);
      continue;
    }
    if (/^※/.test(line)) {
      addAlert('warning', '製作注意', line.replace(/^※\s*/, ''));
    } else if (/不可出現|不得出現|不可使用|禁止|肖像權|不小於\s*45|不要露出|一律遮擋/i.test(line)) {
      addAlert('critical', '合規限制', line);
    } else if (/用語[：:]|簡轉繁|譯名|日版\s*copyright/i.test(line)) {
      addAlert('warning', '用語 / 版權規範', line);
    }
  }

  return alerts;
}

function normalizeTimecode(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/～|~/g, '–')
    .replace(/(\d+)\s*秒(?!版)/g, '$1s')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPathsFromText(text) {
  if (!text) return [];
  const results = [];
  const lines = String(text).split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    // Windows drive path (supports spaces inside folder/file names up to parenthetical note or timecode)
    const winLineMatch = line.match(/([A-Z]:\\(?:(?:(?!\s[A-Z]:\\)[^\r\n<>|"])*\\)?[^\r\n<>|"\\]*?)(?=\s+(?:約?\s*\d+:\d+|[（(])|[（(]|$)/i);
    if (winLineMatch) {
      const cleaned = winLineMatch[1].replace(/[。，；、）)\s]+$/, '').trim();
      if (cleaned.length > 3) results.push(cleaned);
    }
    // URLs
    const urlMatches = line.match(/https?:\/\/[^\s"'<>)]+/gi);
    if (urlMatches) {
      for (const u of urlMatches) results.push(u.trim());
    }
  }
  return Array.from(new Set(results));
}

function buildAssetsSummaryFromStoryboard(storyboard, extraAssets) {
  const map = new Map();
  let autoId = 1;

  const upsert = (asset, shotTag) => {
    const normPath = (asset.path || '').trim();
    const normLabel = (asset.label || '').trim();
    const key = normPath
      ? `p:${normPath.toLowerCase()}`
      : `l:${asset.role || 'primary'}:${normLabel.toLowerCase()}`;
    if (!map.has(key)) {
      const id = asset.assetId || `A${String(autoId++).padStart(2, '0')}`;
      map.set(key, {
        assetId: id,
        role: asset.role || 'primary',
        tag: asset.tag || inferAssetTag(normPath, normLabel, asset.role),
        label: normLabel || shortenPathLabel(normPath),
        path: normPath,
        timeRanges: asset.timeRange ? [asset.timeRange] : [],
        usedInShots: shotTag ? [shotTag] : [],
        note: asset.note || ''
      });
    } else {
      const existing = map.get(key);
      if (asset.timeRange && !existing.timeRanges.includes(asset.timeRange)) {
        existing.timeRanges.push(asset.timeRange);
      }
      if (shotTag && !existing.usedInShots.includes(shotTag)) {
        existing.usedInShots.push(shotTag);
      }
      if (asset.note && !existing.note.includes(asset.note)) {
        existing.note = existing.note ? `${existing.note}；${asset.note}` : asset.note;
      }
    }
    return map.get(key).assetId;
  };

  for (const shot of storyboard) {
    const shotTag = `#${String(shot.index).padStart(2, '0')} ${shot.timecode || shot.segment || ''}`.trim();
    if (!Array.isArray(shot.assets)) shot.assets = [];
    for (const a of shot.assets) {
      a.assetId = upsert(a, shotTag);
    }
  }

  for (const ea of extraAssets || []) {
    upsert(ea, ea.usedInDefault || '全片共用 / 參考');
  }

  return Array.from(map.values());
}

function shortenPathLabel(p) {
  if (!p) return '未命名素材';
  if (/^https?:\/\//i.test(p)) {
    const parts = p.split('/').filter(Boolean);
    return parts[parts.length - 1] || p;
  }
  const parts = p.split(/[\\/]/).filter(Boolean);
  if (parts.length >= 2) return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  return parts[0] || p;
}

function inferAssetTag(p, label, role) {
  const s = `${p} ${label}`;
  if (role === 'missing') return '缺漏待補';
  if (role === 'self_made') return '影像自製';
  if (role === 'ai_gen') return 'AI 生成';
  if (role === 'reference') return '參考素材';
  if (/影片框|投放框|resize/i.test(s)) return '影片框';
  if (/立繪|立绘|原皮|皮肤/i.test(s)) return '原廠立繪';
  if (/尾卡|LOGO/i.test(s)) return 'LOGO / 尾卡';
  if (/AI重製|AI優化/i.test(s)) return 'AI 重製版';
  if (/日本|日版|JP/i.test(s)) return '日版素材';
  if (/錄屏|錄影|戰鬥|實機/i.test(s)) return '實機錄屏';
  if (/立繪|立绘|原皮|皮肤/i.test(s)) return '原廠立繪';
  if (/動態|视频|Spine/i.test(s)) return '角色動態';
  return '素材檔案';
}

function analyzeAudioSubtitle(rawRule, storyboard, extraFlags) {
  const txt = `${rawRule || ''} ${extraFlags || ''}`.trim();
  // Remove removal-notes like "若純淨版含日文旁白，改用分軌檔案的純影像＋BGM 軌" so they don't false-trigger VO
  const sanitizedForVo = txt.replace(/若[^。;\n]*含[^。;\n]*(?:旁白|人聲)[^。;\n]*(?:改用|ONLY\s*BGM|純影像)[^。;\n]*/gi, '');
  const hasExplicitNoVo = /無旁白|不用配音|不配音|不用\s*AI\s*語音|全片無旁白|純影像＋BGM|ONLY\s*BGM/i.test(txt);
  const hasGameVo = /遊戲錄影中.*語音|角色語音/i.test(sanitizedForVo);
  const hasPartialVo = /實機段[：:].*(?:旁白|語音)|後段.*(?:旁白|語音)/i.test(sanitizedForVo) && /AI劇情段[：:].*字卡|前段.*字卡/i.test(sanitizedForVo);
  const hasVo = /AI\s*旁白|AI\s*語音|旁白|口播|配音|對嘴|男聲|女聲/i.test(sanitizedForVo);

  let needsVoiceover = 'tbd';
  let voiceoverLabel = '旁白待確認';
  const cleanDetail = (rawRule || '').trim();
  let voiceoverDetail = cleanDetail || '原始工單未明確說明是否需要旁白 / 配音';

  if (hasPartialVo) {
    needsVoiceover = 'partial';
    voiceoverLabel = '部分段落旁白（僅後段 / 實機段）';
    voiceoverDetail = cleanDetail || txt;
  } else if (hasExplicitNoVo && hasGameVo) {
    needsVoiceover = 'game_vo_only';
    voiceoverLabel = '無旁白（僅用遊戲角色原音）';
    voiceoverDetail = cleanDetail || txt;
  } else if (hasExplicitNoVo) {
    needsVoiceover = 'no';
    voiceoverLabel = '不用配音（無旁白）';
    voiceoverDetail = cleanDetail || '不用配音，純字幕 / 字卡';
  } else if (hasVo) {
    needsVoiceover = 'yes';
    voiceoverLabel = '需要旁白 / AI 語音';
    voiceoverDetail = cleanDetail || txt;
  } else {
    // Check storyboard content
    const anyVoShot = storyboard.some(s => (s.voiceoverText || '').trim().length > 0);
    const anySubShot = storyboard.some(s => (s.subtitleText || '').trim().length > 0);
    if (anyVoShot) {
      needsVoiceover = 'yes';
      voiceoverLabel = '需要旁白 / 口播（依分鏡推斷）';
      voiceoverDetail = cleanDetail || '分鏡中含有旁白 / 口播台詞，請確認語速與聲線設定';
    } else if (/純字幕|｜字幕|｜字卡|字幕（後製）/.test(txt) || anySubShot) {
      needsVoiceover = 'no';
      voiceoverLabel = '無旁白（純字幕 / 字卡）';
      voiceoverDetail = cleanDetail || '工單僅列字幕 / 字卡，未安排旁白（如需額外配音請確認）';
    }
  }

  let needsSubtitle = 'tbd';
  let subtitleLabel = '字幕待確認';
  let subtitleDetail = '';

  const isLocalize = /日版改編|繁化|日文→繁體/.test(txt);
  if (isLocalize) {
    needsSubtitle = 'localize_replace';
    subtitleLabel = '繁體化改字 / 字幕';
    subtitleDetail = '依日文→繁體對照表替換字卡或疊加繁中字幕';
  } else if (/全片逐句字幕|全段上字幕|及字幕|字幕（後製）|純字幕|｜字幕/i.test(txt)) {
    needsSubtitle = 'yes';
    subtitleLabel = '需要繁體字幕';
    subtitleDetail = /大字卡|字卡/.test(txt)
      ? '全片逐句字幕＋重點反應金句 / 段落字卡（後製疊上）'
      : '繁體中文字幕（後製疊上，請逐句核對避免錯字）';
  } else if (/字卡|標題|標籤|｜字卡/i.test(txt)) {
    needsSubtitle = 'title_card_only';
    subtitleLabel = '僅字卡 / 畫面文字';
    subtitleDetail = '依分鏡於畫面壓上字卡 / 標籤文字';
  } else if (storyboard.some(s => (s.subtitleText || '').trim().length > 0)) {
    needsSubtitle = 'yes';
    subtitleLabel = '需要字幕 / 字卡';
    subtitleDetail = '分鏡包含字幕或字卡文案，一律後製疊上';
  }

  // Extract BGM / SFX hints cleanly without leaking extra text
  const bgmHints = [];
  if (/BGM\s*重拍|重拍/i.test(txt)) bgmHints.push('換場 / 換裝瞬間對準 BGM 重拍');
  else if (/BGM/i.test(txt)) bgmHints.push('配搭 BGM');
  if (/音效/i.test(cleanDetail || txt)) bgmHints.push('需搭互動 / 轉場音效');
  if (/對嘴/i.test(txt)) bgmHints.push('角色需與語音對嘴');
  const speedM = (cleanDetail + ' ' + (extraFlags || '')).match(/語速[^；;。\n）)]+/);
  if (speedM) bgmHints.push(speedM[0].trim());

  return {
    needsVoiceover,
    voiceoverLabel,
    voiceoverDetail,
    needsSubtitle,
    subtitleLabel,
    subtitleDetail,
    bgmSfxNote: bgmHints.join('｜') || '依分鏡與畫面節奏配搭 BGM / 音效',
    rawRule: rawRule || ''
  };
}

/* ============================================================================
 * PARSER 1: Structured Excel Work Orders
 * ========================================================================== */
function parseStructuredXlsx(extracted, fileName, brands, forcedBrandId) {
  const brand = detectBrand(`${fileName}\n${extracted.rawText}`, brands, forcedBrandId);
  const videos = [];
  let gameName = brand ? brand.displayName : '';
  let marketLanguage = brand ? brand.market : '';
  let campaign = '';
  let batchDueDate = '';

  extracted.sheets.forEach((sheet, sheetIdx) => {
    const rows = sheet.rows || [];
    if (!rows.length) return;

    const info = {};
    let titleLine = '';
    let reqCode = '';
    let scriptHeaderRowIdx = -1;
    let deliveryStartIdx = -1;
    let assetsRaw = '';
    let assetsSideNote = '';
    let ctaRaw = '';
    let dueDate = '';
    let censorRaw = '';
    let remarkRaw = '';

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const a = (r.cells.A || '').trim();
      const b = (r.cells.B || '').trim();
      const d = (r.cells.D || '').trim();

      if (i <= 2 && a && !a.startsWith('▍') && a !== '影片需求工單') {
        titleLine = a;
        const codeM = a.match(/需求編號[：:]\s*([A-Za-z0-9\-_]+)/);
        if (codeM) reqCode = codeM[1];
      }
      if (/^▍?腳本內容/.test(a)) {
        scriptHeaderRowIdx = i + 1;
        continue;
      }
      if (/^▍?素材與交付/.test(a)) {
        deliveryStartIdx = i;
        continue;
      }

      if (scriptHeaderRowIdx === -1) {
        // Basic info section
        if (a && b) info[a.replace(/\s+/g, '')] = b;
      } else if (deliveryStartIdx !== -1 && i > deliveryStartIdx) {
        const key = a.replace(/\s+/g, '');
        if (/素材清單/.test(key)) {
          assetsRaw = b;
          if (d) assetsSideNote = d;
        } else if (/CTA|結尾/.test(key)) {
          ctaRaw = b;
        } else if (/交付日期|日期/.test(key)) {
          dueDate = b;
        } else if (/尺度|遮擋/.test(key)) {
          censorRaw = b;
        } else if (/備註/.test(key)) {
          remarkRaw = b;
        } else if (b) {
          remarkRaw = remarkRaw ? `${remarkRaw}\n${a}：${b}` : `${a}：${b}`;
        }
      }
    }

    if (info['遊戲名稱'] && !gameName) gameName = info['遊戲名稱'];
    if (info['目標市場/語言'] && !marketLanguage) marketLanguage = info['目標市場/語言'];
    if (info['版本/活動'] && !campaign) campaign = info['版本/活動'];
    if (dueDate && !batchDueDate) batchDueDate = dueDate;

    // Parse storyboard rows
    const storyboard = [];
    if (scriptHeaderRowIdx !== -1) {
      const headerRow = rows[scriptHeaderRowIdx] || { cells: {} };
      const colBHeader = (headerRow.cells.B || '').trim();
      const endIdx = deliveryStartIdx !== -1 ? deliveryStartIdx : rows.length;

      let shotIdx = 1;
      for (let i = scriptHeaderRowIdx + 1; i < endIdx; i++) {
        const r = rows[i];
        const segRaw = (r.cells.A || '').trim();
        const textRaw = (r.cells.B || '').trim();
        const visualRaw = (r.cells.C || '').trim();
        if (!segRaw && !textRaw && !visualRaw) continue;
        if (/^▍/.test(segRaw)) break;

        // Split segment & timecode
        const segLines = segRaw.split('\n').map(s => s.trim()).filter(Boolean);
        let segment = segLines[0] || `段落 ${shotIdx}`;
        let timecode = '';
        if (segLines.length >= 2 && /\d+\s*[～~\-–]\s*\d+\s*秒?/.test(segLines[1])) {
          timecode = normalizeTimecode(segLines[1]);
        } else if (/^\d+\s*[～~\-–]\s*\d+\s*秒?$/.test(segment)) {
          timecode = normalizeTimecode(segment);
          segment = `段落 ${shotIdx}`;
        } else if (segLines.length >= 2) {
          segment = segLines.join(' ');
        }

        // Split voiceover / subtitle / audioCue from col B
        const parsedB = splitExcelScriptColumnB(textRaw, colBHeader, info['是否需要AI語音及字幕'] || '');

        // Infer source kind
        const combo = `${segment} ${visualRaw} ${textRaw}`;
        let sourceKind = 'gameplay';
        if (/尾卡/.test(segment)) sourceKind = 'endcard';
        else if (/^AI|（AI）|\(AI\)|AI生成/i.test(segment) || /AI生成/.test(visualRaw)) sourceKind = 'ai';
        else if (/字卡/.test(visualRaw) && !/錄屏|實機|動態|介面/.test(visualRaw)) sourceKind = 'graphic';
        else if (/小窗|資料卡|放大鏡/.test(combo)) sourceKind = 'mixed';
        else if (/現成角色動態|角色動態/.test(visualRaw)) sourceKind = 'existing_video';

        storyboard.push({
          index: shotIdx++,
          segment,
          timecode,
          sourceKind,
          visual: visualRaw,
          voiceoverText: parsedB.voiceoverText,
          subtitleText: parsedB.subtitleText,
          audioCue: parsedB.audioCue,
          aiPrompt: { firstFrame: '', img2vid: '' },
          assets: [],
          specialNote: ''
        });
      }
    } else {
      // Fallback: generic Excel sheet with a table
      const fallbackShots = parseGenericTableRows(rows.map(r => Array.from(r.values, x => x || '')));
      storyboard.push(...fallbackShots);
    }

    // Parse asset blocks from R26 (assetsRaw) + ctaRaw + assetsSideNote and link to storyboard!
    const parsedAssets = parseExcelAssetBlocks(assetsRaw, ctaRaw, assetsSideNote);
    linkExcelAssetsToStoryboard(storyboard, parsedAssets);
    const extraUnlinked = parsedAssets.filter(a => !a._linked);
    const assetsSummary = buildAssetsSummaryFromStoryboard(storyboard, extraUnlinked);

    // Build Audio/Subtitle summary
    const audioRule = info['是否需要AI語音及字幕'] || '';
    const extraAudioHints = [info['影片長度'] || '', remarkRaw].join(' ');
    const audioSubtitle = analyzeAudioSubtitle(audioRule, storyboard, extraAudioHints);

    // Extract Frame & Endcard paths from ctaRaw
    const frameMatch = ctaRaw.match(/影片框[^：:]*[：:]\s*([^\n]+)/);
    const endcardMatch = ctaRaw.match(/尾卡[^：:]*[：:]\s*([^\n]+)/);
    const specsRaw = info['影片規格'] || '';
    const resizeMatch = specsRaw.match(/[／/](.+)$/);
    const allSheetText = `${titleLine}\n${JSON.stringify(info)}\n${assetsRaw}\n${assetsSideNote}\n${ctaRaw}\n${censorRaw}\n${remarkRaw}\n${storyboard.map(s => `${s.voiceoverText} ${s.subtitleText} ${s.visual}`).join('\n')}`;

    // Check if workorder mentions rating or CR explicitly
    const ratingM = allSheetText.match(/(?:分級標[識章]|遊戲分級)[：:]\s*([^\n]+)/);
    const crM = allSheetText.match(/(?:CR|版權宣告|copyright)[：:]\s*([^\n]+)/i);
    const logoM = allSheetText.match(/(?:^|\n)LOGO[：:]\s*([^\n]+)/);

    const bDef = (brand && brand.defaults) || {};
    const delivery = {
      specs: makeField(specsRaw, bDef.specs),
      resizeRule: makeField(resizeMatch ? resizeMatch[1].trim() : '', bDef.resizeRule),
      rating: makeField(ratingM ? ratingM[1].trim() : '', bDef.rating),
      copyright: makeField(crM ? crM[1].trim() : '', bDef.copyright, bDef.copyrightMissingHint),
      logo: makeField(logoM ? logoM[1].trim() : (endcardMatch ? endcardMatch[1].trim() : ''), bDef.logo),
      endcard: makeField(endcardMatch ? endcardMatch[1].trim() : '', bDef.endcard),
      frame: makeField(frameMatch ? frameMatch[1].trim() : '', bDef.frame),
      cta: makeField(
        storyboard.find(s => /尾卡|收尾/.test(s.segment))?.visual || '',
        bDef.cta
      ),
      giftCodes: extractGiftCodes(allSheetText),
      dueDate: makeField(dueDate, '', '原始工單未填交付日期，請確認交期'),
      namingRule: makeField('', bDef.namingRule)
    };

    const complianceAlerts = extractComplianceAlerts(remarkRaw, censorRaw);
    if (brand && Array.isArray(brand.defaultCompliance)) {
      for (const dc of brand.defaultCompliance) {
        if (!complianceAlerts.some(a => a.text.includes(dc.slice(0, 10)))) {
          complianceAlerts.push({ level: 'info', category: '品牌常規提醒', text: dc });
        }
      }
    }

    const specialReqs = [];
    if (assetsSideNote) specialReqs.push(assetsSideNote);

    const cleanTitle = (info['腳本方向'] || titleLine || sheet.name)
      .replace(/\s*需求編號[：:].*$/, '')
      .trim();

    videos.push({
      id: `v${sheetIdx + 1}`,
      code: reqCode || sheet.name,
      title: cleanTitle,
      priority: /優先製作|★|主推/.test(remarkRaw + titleLine) ? '★ 優先製作' : '一般',
      productionType: info['製作類型'] || '未標註',
      duration: info['影片長度'] || '未標註',
      summary: info['版本/活動']
        ? `${info['腳本方向'] || cleanTitle}｜活動：${info['版本/活動']}`
        : cleanTitle,
      audioSubtitle,
      storyboard,
      assetsSummary,
      delivery,
      localizeTable: [],
      specialRequirements: specialReqs,
      complianceAlerts,
      notes: remarkRaw ? remarkRaw.split('\n').map(l => l.trim()).filter(Boolean) : []
    });
  });

  const warnings = [];
  if (!brand) warnings.push('未自動偵測到已知遊戲品牌，交付格式中缺少項目已標註為「待確認」，可在「工單庫 → 資料管理 → 品牌預設」匯入或新增。');

  return {
    schemaVersion: '1.0',
    meta: {
      batchTitle: path.basename(fileName, path.extname(fileName)),
      sourceFile: fileName,
      sourceType: 'xlsx',
      parserMode: 'rule',
      convertedAt: new Date().toISOString(),
      brandId: brand ? brand.id : 'unknown',
      gameName: gameName || '未標註遊戲',
      marketLanguage: marketLanguage || '繁體中文',
      campaign,
      dueDate: batchDueDate,
      sharedNotes: [],
      warnings
    },
    videos
  };
}

function splitExcelScriptColumnB(raw, colHeader, audioRule) {
  let voiceoverText = '';
  let subtitleText = '';
  let audioCue = '';
  if (!raw) return { voiceoverText, subtitleText, audioCue };

  const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
  const voLines = [];
  const subLines = [];
  const cueLines = [];

  const isAllVoSub = /台詞|KOL|VTuber|口播/i.test(colHeader) && /逐句字幕|全段上字幕|全片/.test(colHeader + audioRule);
  const isNoVo = /無旁白|不用AI語音|不用配音/i.test(audioRule);

  for (const line of lines) {
    if (/^反應方向[：:]/.test(line) || /^（只出聲/.test(line) || /^\(只出聲/.test(line)) {
      cueLines.push(line);
    } else if (/^[（(]無字/.test(line)) {
      const inner = line.replace(/^[（(]無字[，,、\s]*/, '').replace(/[）)]$/, '').trim();
      if (inner) cueLines.push(inner);
    } else if (/^BGM|^角色語音/i.test(line)) {
      cueLines.push(line);
    } else if (/^旁白[：:]/.test(line)) {
      const t = line.replace(/^旁白[：:]\s*/, '').replace(/^[「『]|[」』]$/g, '');
      voLines.push(t);
      if (/字幕/.test(audioRule)) subLines.push(t);
    } else if (/^字卡[：:]?/.test(line)) {
      const t = line.replace(/^字卡[：:]?\s*/, '').replace(/^[「『]|[」』]$/g, '');
      subLines.push(t);
    } else if (/^(?:標題|標籤|禮包碼)[：:]/.test(line)) {
      subLines.push(line);
    } else if (isAllVoSub) {
      const t = line.replace(/^[「『]|[」』]$/g, '');
      voLines.push(t);
      subLines.push(t);
    } else if (isNoVo) {
      // Split out ＋BGM 重拍 if attached
      const parts = line.split(/[＋+](?=BGM|音效|剪斷)/i);
      subLines.push(parts[0].replace(/^[「『]|[」』]$/g, '').trim());
      if (parts[1]) cueLines.push(parts.slice(1).join('＋').trim());
    } else {
      // Quoted text in mixed AI/gameplay script -> title card / subtitle
      const t = line.replace(/^[「『]|[」』]$/g, '');
      subLines.push(t);
    }
  }

  voiceoverText = voLines.join('\n');
  subtitleText = subLines.join('\n');
  audioCue = cueLines.join('｜');
  return { voiceoverText, subtitleText, audioCue };
}

function parseExcelAssetBlocks(assetsRaw, ctaRaw, sideNote) {
  const blocks = [];
  const rawSections = String(assetsRaw || '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);

  for (const sec of rawSections) {
    const lines = sec.split('\n').map(l => l.trim()).filter(Boolean);
    const heading = lines[0] || '';
    const paths = extractPathsFromText(sec);
    const timeHints = lines.filter(l => /^[・•\-]?\s*\d+:\d+/.test(l));

    if (/由\s*AI\s*生成/i.test(sec) && paths.length === 0) {
      blocks.push({
        role: 'ai_gen',
        tag: 'AI 生成',
        label: heading.replace(/[：:]\s*$/, ''),
        path: '',
        timeRange: '',
        note: lines.slice(1).join('；'),
        _heading: heading,
        _timeHints: []
      });
      continue;
    }

    if (paths.length > 0) {
      const cleanHeading = heading.replace(/[：:]\s*$/, '').trim();
      const isGenericHeading = /^(?:素材路徑|素材清單|參考素材|路徑)$/i.test(cleanHeading);
      for (const p of paths) {
        blocks.push({
          role: 'primary',
          tag: inferAssetTag(p, cleanHeading, 'primary'),
          label: isGenericHeading ? shortenPathLabel(p) : cleanHeading.slice(0, 48),
          path: p,
          timeRange: '',
          note: timeHints.join('；'),
          _heading: cleanHeading,
          _timeHints: timeHints
        });
      }
    } else if (heading) {
      blocks.push({
        role: 'primary',
        tag: inferAssetTag('', heading, 'primary'),
        label: heading,
        path: '',
        timeRange: '',
        note: lines.slice(1).join('；'),
        _heading: heading,
        _timeHints: timeHints
      });
    }
  }

  // CTA / Frame / Endcard
  for (const line of String(ctaRaw || '').split('\n').map(l => l.trim()).filter(Boolean)) {
    const ps = extractPathsFromText(line);
    const lbl = line.split(/[：:]/)[0].trim();
    if (ps.length > 0) {
      blocks.push({
        role: 'primary',
        tag: /框/.test(lbl) ? '影片框' : 'LOGO / 尾卡',
        label: lbl,
        path: ps[0],
        timeRange: '',
        note: '',
        _heading: lbl,
        _timeHints: []
      });
    }
  }

  // Reference video in sideNote (Column D)
  if (sideNote && /參考影片|參考素材/.test(sideNote)) {
    const ps = extractPathsFromText(sideNote);
    const fileNote = (sideNote.match(/檔名[「『]([^」』]+)[」』]/) || [])[1] || '';
    blocks.push({
      role: 'reference',
      tag: '參考影片',
      label: fileNote ? `參考影片：${fileNote}` : '參考影片',
      path: ps[0] || '',
      timeRange: '',
      note: sideNote.replace(/\n+/g, ' ').slice(0, 140),
      _heading: '參考影片',
      _timeHints: [],
      usedInDefault: '全片版型參考'
    });
  }

  return blocks;
}

function linkExcelAssetsToStoryboard(storyboard, assets) {
  const recAssets = assets.filter(a => /錄屏|錄影/.test(`${a.tag} ${a._heading} ${a.path}`));
  const motionAssets = assets.filter(
    a => /角色動態|動態|视频/.test(`${a.tag} ${a._heading} ${a.path}`) && !/LOGO|尾卡|影片框/.test(`${a.tag} ${a._heading} ${a.path}`)
  );
  const artAssets = assets.filter(a => /立繪|立绘|原皮|皮肤|美術/.test(`${a.tag} ${a._heading} ${a.path}`) && !/動態/.test(a._heading));
  const aiAssets = assets.filter(a => a.role === 'ai_gen');
  const endcardAssets = assets.filter(a => /尾卡/.test(`${a.tag} ${a._heading}`));
  const vtuberAssets = assets.filter(a => /VTuber|實況主|KOL/i.test(a._heading));

  for (const shot of storyboard) {
    const seg = shot.segment || '';
    const vis = shot.visual || '';
    const cue = shot.audioCue || '';
    const combo = `${seg} ${vis} ${cue}`;

    // Extract inline recording timecodes like (1:37～1:59) or (2:20) or (約 4:09、5:57)
    const tcMatches = vis.match(/[（(](?:約\s*)?\d+:\d+[^）)]*[）)]/g) || [];
    const inlineTc = tcMatches.map(s => s.replace(/^[（(]|[）)]$/g, '')).join('、');

    if (/尾卡|收尾/.test(seg)) {
      for (const e of endcardAssets) {
        shot.assets.push({ role: 'primary', tag: e.tag, label: e.label, path: e.path, timeRange: '', note: '' });
        e._linked = true;
      }
      if (/立繪/.test(vis)) {
        for (const a of artAssets.filter(x => /尾卡|和諧|立繪|立绘/.test(`${x._heading} ${x.path}`))) {
          shot.assets.push({ role: 'primary', tag: a.tag, label: a.label, path: a.path, timeRange: '', note: '' });
          a._linked = true;
        }
      }
      continue;
    }

    if (shot.sourceKind === 'ai' || /^AI|（AI）|\(AI\)/i.test(seg)) {
      if (aiAssets.length) {
        for (const a of aiAssets) {
          shot.assets.push({ role: 'ai_gen', tag: 'AI 生成', label: a.label, path: a.path, timeRange: '', note: 'AI 劇情生成' });
          a._linked = true;
        }
      } else {
        shot.assets.push({ role: 'ai_gen', tag: 'AI 生成', label: 'AI 圖生影片', path: '', timeRange: '', note: '以官方立繪為參考圖生成' });
      }
      // Also attach reference art if AI uses official art
      for (const a of artAssets) {
        shot.assets.push({ role: 'reference', tag: 'AI 參考立繪', inferred: true, label: a.label, path: a.path, timeRange: '', note: '官方立繪參考' });
        a._linked = true;
      }
      continue;
    }

    // Recording / gameplay matched by timecode or keywords
    if (inlineTc || /實機|錄影|錄屏|戰鬥|介面|名卡|外觀|換裝|MVP/i.test(combo)) {
      for (const r of recAssets) {
        shot.assets.push({
          role: 'primary',
          tag: '實機錄屏',
          label: shortenPathLabel(r.path) || r.label,
          path: r.path,
          timeRange: inlineTc, inferred: !inlineTc || recAssets.length > 1,
          note: ''
        });
        r._linked = true;
      }
    }

    // Character motion / Live2D / Spine video
    if (/角色動態|現成角色|資料卡|放大鏡|局部特寫|慢推|全身/.test(combo) && motionAssets.length) {
      for (const m of motionAssets) {
        shot.assets.push({ role: 'primary', tag: '角色動態', inferred: true, label: m.label, path: m.path, timeRange: '', note: '' });
        m._linked = true;
      }
    }

    // Game character voice from recording
    if (/角色語音/.test(cue) && recAssets.length && !shot.assets.some(x => x.tag === '實機錄屏')) {
      for (const r of recAssets) {
        shot.assets.push({ role: 'primary', tag: '錄影角色語音', inferred: true, label: r.label, path: r.path, timeRange: '', note: '擷取角色語音' });
        r._linked = true;
      }
    }

    // VTuber / small window presenter
    if (/小窗|表情[：:]/.test(combo) && vtuberAssets.length) {
      for (const v of vtuberAssets) {
        shot.assets.push({ role: 'primary', tag: 'VTuber 形象', label: v.label, path: v.path, timeRange: '', note: '右下角半身小窗' });
        v._linked = true;
      }
    }
  }
}

/* ============================================================================
 * PARSER 2: HTML Scripts (全AI 類實機 HTML, generic HTML)
 * ========================================================================== */
function parseHtmlWorkOrder(htmlText, fileName, brands, forcedBrandId) {
  const plain = stripHtml(htmlText);
  const brand = detectBrand(`${fileName}\n${plain}`, brands, forcedBrandId);

  // Detect 全AI 類實機 style (has tr.refrow and 5-col table with 首幀圖指令)
  if (/class=["']refrow["']/.test(htmlText) && /首幀圖指令/.test(htmlText)) {
    return parseFullAiHtml(htmlText, fileName, brand);
  }

  const wrapped = wrapSections(htmlText);
  if (isSectionHtml(wrapped)) return parseSectionHtml(wrapped, fileName, brand);

  // Detect multi-video HTML style (h2 per video + h3 1. 內容大綱 / 2. 字幕 / 口播)
  if (/<h2\b[^>]*>[\s\S]*?<\/h2>/i.test(htmlText) && /<table\b/i.test(htmlText)) {
    return parseBatchBatchHtml(htmlText, fileName, brand);
  }

  // Generic HTML fallback -> treat as structured text
  return parseFreeformText(plain, fileName, 'html', brands, forcedBrandId);
}

/* ---- 分章節的 HTML 工單：每支影片一個 <section>，裡面是資料欄（dl）加一到多張分鏡表 ---- */
const tableKinds = t => (parseHtmlTable(t)[0]?.cells || []).map(c => colKind(c.text));
const isBoardTable = t => { const k = tableKinds(t); return k.includes('tc') && (k.includes('vis') || k.includes('desc')) && k.some(x => ['script', 'vo', 'sub', 'snd'].includes(x)); };
const isSectionHtml = h => /<section\b/i.test(h) && (h.match(/<table\b[\s\S]*?<\/table>/gi) || []).some(isBoardTable);
// AI 照 HTML 版提示詞整理、卻漏了 <section>：有 <dl> 資料欄和分鏡表時，每個 <h2> 補成一支影片
const wrapSections = h => {
  if (/<section\b/i.test(h) || !/<dl\b[\s\S]*?<dt\b/i.test(h) || !(h.match(/<table\b[\s\S]*?<\/table>/gi) || []).some(isBoardTable)) return h;
  const parts = h.split(/(?=<h2\b)/i);
  if (parts.length < 2) return h.replace(/(<\/h1>)([\s\S]*?)(<\/body>|$)/i, (m, a, b, c) => `${a}<section>${b}</section>${c}`);
  return parts[0] + parts.slice(1).map(p => { const m = p.match(/^([\s\S]*?)(<\/body>[\s\S]*)?$/i); return `<section>${m[1]}</section>${m[2] || ''}`; }).join('');
};
// 去掉只有操作用途的東西（按鈕、目錄、開啟本機檔案的連結）
const cleanHtml = h => h.replace(/<(script|style|nav|button|title)\b[\s\S]*?<\/\1>/gi, '').replace(/<a\b[^>]*href=["']file:[^>]*>\s*開啟[^<]*<\/a>/gi, '');
// 供「沒判讀到」比對用的原文：每個儲存格、欄名、行內區塊各自分開
const sectionRaw = h => stripHtml(cleanHtml(h).replace(/<(thead|h2|dt|th)\b[\s\S]*?<\/\1>/gi, '\n').replace(/<\/(?:td|th|dt|dd|summary|figcaption|code|a|b|span|h4)>/gi, '$&\t').replace(/<(?:code|div|ul|pre)\b/gi, '\n$&'));
const oneLine = h => stripHtml(h).replace(/\s*\n\s*/g, ' ').trim();
const textLines = h => stripHtml(h.replace(/<\/(?:b|span|code|a|summary|figcaption|h4|dt)>/gi, '$& ').replace(/<\/(?:td|th|dd|summary|figcaption|pre|ul|figure|table)>/gi, '$&\n')).split('\n').map(l => l.trim()).filter(Boolean);
const dataBytes = uri => { const m = uri.match(/^data:(image\/(?:png|jpe?g|gif|bmp|webp));base64,([A-Za-z0-9+/=\s]+)$/i); if (!m) return null; try { return { type: m[1].toLowerCase(), bytes: Uint8Array.from(atob(m[2].replace(/\s/g, '')), c => c.charCodeAt(0)) }; } catch { return null; } };

function sectionAssets(cellHtml, names, nextId) {
  const blocks = cellHtml.split(/(?=<div\s+class=["']mat["'])/i).filter(b => oneLine(b));
  return blocks.flatMap(b => {
    if (!/^<div\s+class=["']mat["']/i.test(b)) return textLines(b).map(label => ({ assetId: nextId(), role: 'self_made', tag: '素材說明', label, path: '', timeRange: '', note: '' }));
    const id = (b.match(/>\s*([A-Z]\d{2})\s*<\/a>/) || [])[1] || '';
    const path = oneLine((b.match(/<code>([\s\S]*?)<\/code>/i) || [])[1] || '');
    const timeRange = oneLine((b.match(/<b>([^<]*\d:\d{2}[^<]*)<\/b>/i) || [])[1] || '');
    const note = oneLine(b.replace(/<code>[\s\S]*?<\/code>/gi, '').replace(/<b>[^<]*\d:\d{2}[^<]*<\/b>/i, '').replace(/<a\b[^>]*>\s*[A-Z]\d{2}\s*<\/a>/i, ''));
    const label = [id, names[id] || (path ? shortenPathLabel(path) : '')].filter(Boolean).join(' ') || note || '素材';
    return [{ assetId: id || nextId(), role: path ? 'primary' : 'reference', tag: path ? inferAssetTag(path, label, 'primary') : '素材說明', label, path, timeRange, note }];
  });
}

// 同一鏡用同一個檔案好幾段時合成一筆，時間區間並列
function mergeSame(list) {
  const out = [];
  for (const a of list) {
    const o = a.path && out.find(x => x.path === a.path);
    if (!o) { out.push(a); continue; }
    o.timeRange = [o.timeRange, a.timeRange].filter(Boolean).join('、');
    o.note = [o.note, a.note].filter(Boolean).join('；');
  }
  return out;
}

// 「AI 指示」章節裡帶編號（id）的卡片或表格列 → 提示詞。分鏡裡連到 #編號 時放進那一鏡
const promptsIn = h => [...h.matchAll(/<div\s+class=["']prompt["'][\s\S]*?<b>([\s\S]*?)<\/b>\s*<pre\b[^>]*>([\s\S]*?)<\/pre>/gi)].map(m => ({ label: oneLine(m[1]), slot: /靜幀|首幀|圖生圖/.test(oneLine(m[1])) ? 'firstFrame' : 'img2vid', text: stripHtml(m[2]).trim() }));
function promptMap(sections) {
  const map = {};
  for (const sec of sections) {
    const common = promptsIn(sec).filter(p => /通用/.test(p.label));
    for (const chunk of sec.split(/(?=<(?:div|tr)\b[^>]*\bid=["'])/i)) {
      const m = chunk.match(/^<(div|tr)\b[^>]*\bid=["']([^"']+)["']/i);
      if (!m) continue;
      // 卡片到下一個小標為止（卡片自己的小標算在內）
      const own = m[1].toLowerCase() === 'tr' ? common : promptsIn(chunk.split(/(?=<h3\b)/i).slice(0, 2).join(''));
      if (own.length) map[m[2]] = own;
    }
  }
  return map;
}
function addPrompts(shot, list) {
  for (const p of list) if (p.text && !shot.aiPrompt[p.slot].includes(p.text)) shot.aiPrompt[p.slot] = [shot.aiPrompt[p.slot], p.text].filter(Boolean).join('\n\n');
}
// 沒有 Resize 欄位時，撿出提到其他尺寸要怎麼裁、怎麼排的句子
const resizeLines = lines => [...new Set(lines.flatMap(t => String(t).split(/(?<=。)|\n/)).map(t => t.trim()).filter(t => /9:16|16:9|1:1|4:5|直式|橫式|其他尺寸/.test(t) && /裁切|加框|套框|滿版|版型|延伸背景|沿用[^。]*結構/.test(t) && /[。，；]/.test(t)))].join('\n');
// 分鏡備註裡寫的按鈕字樣
const ctaWords = shots => [...new Set(shots.flatMap(s => [...(s.visual + '\n' + s.specialNote).matchAll(/(?:按鈕|CTA)\s*(?:字樣|文字|文案)\s*[「『]([^」』]+)[」』]/g)].map(m => m[1])))].join('、');
function boardType(shots, text) {
  const kinds = shots.map(s => s.sourceKind);
  if (kinds.includes('ai')) return kinds.includes('gameplay') ? 'AI 創意＋實機剪輯' : inferProductionType(text);
  return kinds.includes('gameplay') ? '實機錄屏剪輯' : inferProductionType(text);
}

function parseSectionHtml(htmlText, fileName, brand) {
  const bDef = (brand && brand.defaults) || {};
  const html = cleanHtml(htmlText);
  const title = oneLine((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '') || oneLine((htmlText.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') || path.basename(fileName, path.extname(fileName));
  const sections = (html.match(/<section\b[\s\S]*?<\/section>/gi) || []);
  const names = {}; // 素材代號 → 名稱
  for (const m of html.matchAll(/<details\b[^>]*id=["']([A-Z]\d{2})["'][^>]*>\s*<summary>([\s\S]*?)<\/summary>/gi))
    names[m[1]] = oneLine(m[2].replace(/<span\b[\s\S]*?<\/span>/gi, ''));
  const header = (html.match(/<header\b[\s\S]*?<\/header>/i) || [])[0];
  const heading = s => oneLine(((s.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i) || [])[1] || '').replace(/<span\b[\s\S]*?<\/span>/gi, ''));
  const hasBoard = s => (s.match(/<table\b[\s\S]*?<\/table>/gi) || []).some(isBoardTable);
  const aiCards = promptMap(sections.filter(s => !hasBoard(s)));

  // 不是影片的章節：共通規格、清單、指示。整理成共通備註，認得的欄名帶進交付規格
  const sharedNotes = [], shared = {}, rules = [];
  for (const sec of sections.filter(s => !hasBoard(s))) {
    const name = heading(sec) || '共通說明';
    let body = sec.replace(/<h2\b[^>]*>[\s\S]*?<\/h2>/i, '');
    body = body.replace(/<table\b[^>]*class=["']spec["'][\s\S]*?<\/table>/gi, t => {
      for (const row of parseHtmlTable(t)) {
        if (row.cells.length < 2) continue;
        const key = row.cells[0].text.replace(/^[★☆]?\s*\d*[.、]?\s*/, '').trim(), value = textLines(row.cells[1].html).join('\n');
        if (/注意事項/.test(key)) for (const li of row.cells[1].html.match(/<li\b[\s\S]*?<\/li>/gi) || []) rules.push(oneLine(li));
        const k = /尺寸/.test(key) ? 'specs' : /^CR|版權/.test(key) ? 'copyright' : /交件|交付日|交期|截止/.test(key) ? 'dueDate' : /^LOGO/i.test(key) ? 'logo' : /^尾卡/.test(key) ? 'endcard' : /分級/.test(key) ? 'rating' : /^CTA/i.test(key) ? 'cta' : '';
        if (k) shared[k] ||= value;
        sharedNotes.push(`${row.cells[0].text}：${value}`);
      }
      return '';
    });
    body = body.replace(/<table\b[\s\S]*?<\/table>/gi, t => {
      for (const row of parseHtmlTable(t)) if (row.cells.some(c => c.tag === 'td')) sharedNotes.push(`${name}｜${row.cells.map(c => oneLine(c.html)).filter(Boolean).join('｜')}`);
      return '';
    });
    const rest = textLines(body);
    if (rest.length) sharedNotes.push(`${name}\n${rest.join('\n')}`);
  }

  if (header) sharedNotes.unshift(textLines(header.replace(/<\/h1>/i, '$&\n')).join('\n'));
  let extraId = 0, project = '';
  const nextId = () => 'X' + String(++extraId).padStart(2, '0');
  const videos = sections.filter(hasBoard).map((sec, vi) => {
    const rawHead = (sec.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i) || [])[1] || '';
    const tags = [...rawHead.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)].map(m => oneLine(m[1])).filter(Boolean);
    const head = heading(sec) || `影片 ${vi + 1}`;
    const cm = head.match(/^([A-Za-z]{0,3}\d{1,3})(?=[\s｜|【\-:：])[\s｜|\-:：]*(.*)$/);
    const info = {}, notes = tags.length ? ['狀態：' + tags.join('、')] : [], specialRequirements = [], storyboard = [];
    let body = sec.replace(/^<section\b[^>]*>|<\/section>$/gi, '').replace(/<h2\b[^>]*>[\s\S]*?<\/h2>/i, '');
    body = body.replace(/<dl\b[\s\S]*?<\/dl>/gi, dl => {
      for (const m of dl.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)) info[oneLine(m[1])] = textLines(m[2].replace(/<br\s*\/?>/gi, '\n')).join('\n');
      return '';
    });
    const take = re => { const k = Object.keys(info).find(x => re.test(x)); if (!k) return ''; const v = info[k]; delete info[k]; return v; };
    const duration = take(/秒數|片長|長度/), specs = take(/輸出尺寸|影片規格|^尺寸/), naming = take(/檔名/), name = take(/工單名稱|影片名稱|標題/);
    const due = take(/交件|交付日|交期|截止/);
    // 資料欄裡直接寫的交付規格（AI 提示詞 HTML 版就是這樣給）
    const own = { rating: take(/^分級(標章)?$/), copyright: take(/^(版權(\s*CR)?|CR)$/i), logo: take(/^LOGO$/i), endcard: take(/^尾卡$/), cta: take(/^CTA$/i), frame: take(/^影片框$/), resizeRule: take(/^Resize$/i) };
    for (const k in own) own[k] = blankCell(own[k]);
    const proj = blankCell(take(/^專案(名稱)?$/));
    project ||= proj;
    for (const k in info) if (!blankCell(info[k])) delete info[k];
    for (const [k, v] of Object.entries(info)) notes.push(`${k}：${v}`);
    if (name) notes.unshift('工單名稱：' + name);

    let group = '', voScript = [];
    for (const part of body.split(/(<h3\b[\s\S]*?<\/h3>|<table\b[\s\S]*?<\/table>|<div\s+class=["']todo["'][\s\S]*?<\/div>)/i)) {
      if (/^<h3/i.test(part)) { group = oneLine(part); notes.push(group); continue; }
      if (/^<div\s+class=["']todo["']/i.test(part)) { specialRequirements.push(...textLines(part)); continue; }
      if (!/^<table/i.test(part)) {
        const t = textLines(part); if (t.length) notes.push(t.join('\n'));
        // 分鏡表外另放的配音稿（<pre>，一行「時間　台詞」），給沒有口播欄的表格用
        if (/(配音|口播|旁白)稿/.test(part)) voScript = [...part.matchAll(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi)].flatMap(m => stripHtml(m[1]).split('\n')).map(l => { const x = l.trim().match(TIME_LEAD); return x && { time: timeText(x[1]), text: l.trim().slice(x[0].length).replace(/^[\s：:]+/, '') }; }).filter(x => x && x.text);
        continue;
      }
      if (!isBoardTable(part)) { for (const row of parseHtmlTable(part)) notes.push(row.cells.map(c => oneLine(c.html)).filter(Boolean).join('｜')); continue; }
      const rows = parseHtmlTable(part), kinds = rows[0].cells.map(c => colKind(c.text)), heads = rows[0].cells.map(c => c.text), from = storyboard.length;
      for (const row of rows.slice(1)) {
        const cells = k => row.cells.filter((c, i) => kinds[i] === k);
        const get = k => cells(k).map(c => textLines(c.html).join('\n')).filter(t => blankCell(t) && !/^[（(]無字?[）)]$/.test(t)).join('\n');
        const script = splitScript(get('script'));
        const assets = mergeSame(cells('mat').flatMap(c => sectionAssets(c.html, names, nextId))).filter(a => blankCell(a.label));
        // 「分鏡圖」欄只記檔名，圖片另外加
        // <img src="01.jpg"> 也算：記下檔名，圖片之後拖進來照檔名配；data: 內嵌圖直接放進這一鏡，data-name 是它原本的檔名（圖壞掉時還能照檔名補）
        const srcs = cells('img').flatMap(c => [...c.html.matchAll(/<img\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/gi)].map(m => m[1])).concat(cells('img').flatMap(c => [...c.html.matchAll(/<img\b[^>]*?\bdata-name\s*=\s*["']([^"']+)/gi)].map(m => m[1]))).filter(x => !/^data:/i.test(x)).map(x => { try { x = decodeURIComponent(x); } catch {} return x.split(/[?#]/)[0].split(/[\\/]/).pop() || ''; });
        for (const n of [...new Set([...get('img').split(/[、；;,，\n]/), ...srcs].map(blankCell))].filter(x => x && !/^(無圖|沒有)$/.test(x))) assets.push({ ...picAsset(n), assetId: nextId() });
        // 認不得的欄位帶著欄名放到特別注意，不丟掉
        const other = row.cells.map((c, i) => (!kinds[i] && oneLine(c.html) ? `${heads[i] || '其他'}：${oneLine(c.html)}` : '')).filter(Boolean);
        const tc = get('tc'), visual = [get('vis'), get('desc')].filter(Boolean).join('\n');
        const timed = tc.match(TIME_ANY) || tc.match(TIME_LEAD);
        const pics = cells('img').concat(cells('mat'), cells('vis')).flatMap(c => [...c.html.matchAll(/<img\b[^>]*\bsrc=["'](data:[^"']+)["']/gi)].map(m => dataBytes(m[1]))).filter(Boolean);
        const kindText = visual + get('note') + assets.map(a => a.label).join(' ');
        const starts = cells('mat').flatMap(c => oneLine(c.html).match(/起始畫面\s*[A-Z]\d{2}(?:\s*\d{1,2}:\d{2})?/g) || []);
        storyboard.push({
          index: storyboard.length + 1, segment: group || `分鏡 ${storyboard.length + 1}`, timecode: timed ? timeText(timed[1]) : tc,
          src: row.cells.map(c => oneLine(c.html)).filter(Boolean).join('｜'),
          sourceKind: /尾卡|LOGO/i.test(visual) ? 'endcard' : /(?<![A-Za-z])AI(?![A-Za-z])/.test(kindText) ? 'ai' : assets.some(a => a.path) ? 'gameplay' : 'tbd',
          visual, voiceoverText: [get('vo'), script.vo].filter(Boolean).join('\n'), subtitleText: [get('sub'), script.sub].filter(Boolean).join('\n'),
          audioCue: get('snd'), specialNote: [get('note'), script.zh, ...starts, ...other].filter(Boolean).join('\n'),
          aiPrompt: { firstFrame: '', img2vid: '' }, assets, ...(pics.length ? { pic: pics[0] } : {}), ...(pics.length > 1 ? { morePics: pics.slice(1) } : {})
        });
        for (const m of row.cells.map(c => c.html).join('').matchAll(/href=["']#([^"']+)["']/gi)) if (aiCards[m[1]]) addPrompts(storyboard[storyboard.length - 1], aiCards[m[1]]);
      }
      const added = storyboard.slice(from), flat = t => String(t).replace(/[\s秒s]/gi, '').replace(/[–—‒~～]/g, '-');
      if (added.every(s => !s.voiceoverText)) for (const s of added) s.voiceoverText = voScript.find(x => flat(x.time) === flat(s.timecode))?.text || '';
      voScript = [];
    }

    // 影片章節裡直接寫的 AI 提示詞：小標有秒數範圍（0–7.6s）時，放進範圍內的 AI 鏡
    for (const block of body.split(/(?=<h3\b)/i)) {
      const range = oneLine((block.match(/<h3\b[\s\S]*?<\/h3>/i) || [''])[0]).match(/(\d+(?:\.\d+)?)\s*[–—\-~～]\s*(\d+(?:\.\d+)?)\s*(?:s|秒)/i);
      if (!range) continue;
      const list = promptsIn(block);
      for (const s of storyboard) { const at = parseFloat(s.timecode); if (s.sourceKind === 'ai' && at >= +range[1] && at < +range[2]) addPrompts(s, list); }
    }
    const ratio = resizeLines([...specialRequirements, ...notes]);
    const dueRaw = blankCell(due) || shared.dueDate || '', date = dueRaw.match(/(20\d\d)\s*[\/.\-年]\s*(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/);
    const delivery = {
      ...buildGenericDelivery('', bDef),
      specs: makeField(blankCell(specs) || shared.specs, bDef.specs), namingRule: makeField(blankCell(naming), bDef.namingRule),
      rating: makeField(own.rating || shared.rating, bDef.rating), copyright: makeField(own.copyright || shared.copyright, bDef.copyright, bDef.copyrightMissingHint),
      logo: makeField(own.logo || shared.logo, bDef.logo), endcard: makeField(own.endcard || shared.endcard, bDef.endcard), cta: makeField(own.cta || shared.cta || ctaWords(storyboard), bDef.cta),
      ...(own.frame && { frame: makeField(own.frame) }), ...((own.resizeRule || ratio) && { resizeRule: makeField(own.resizeRule || ratio) }),
      dueDate: date ? makeField(`${date[1]}-${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}`) : makeField('', '', dueRaw ? '工單寫：' + dueRaw : '原始工單未填交付日期，請確認')
    };
    const audioSubtitle = analyzeAudioSubtitle(/無口播|無旁白/.test(head) ? '無旁白' : '', storyboard, '');
    return {
      id: `v${vi + 1}`, code: cm ? cm[1] : `V${vi + 1}`, title: cm && cm[2] ? cm[2] : head, priority: /★/.test(head) ? '★ 頭部優先' : '一般',
      productionType: boardType(storyboard, sec), duration: duration || '未標註', summary: name || head, audioSubtitle, storyboard,
      assetsSummary: buildAssetsSummaryFromStoryboard(storyboard, []), delivery, localizeTable: [], specialRequirements,
      complianceAlerts: rules.map(text => ({ level: 'warning', category: '注意事項', text })), notes
    };
  });

  const script = videos.flatMap(v => v.storyboard.map(s => s.voiceoverText + s.subtitleText)).join('');
  const japanese = (script.match(/[\u3040-\u30ff]/g) || []).length > script.length * 0.2;

  return {
    schemaVersion: '1.0',
    meta: {
      batchTitle: title, project, sourceFile: fileName, sourceType: 'html', parserMode: 'rule', convertedAt: new Date().toISOString(), brandId: brand ? brand.id : 'unknown',
      gameName: brand ? brand.displayName : '未標註', marketLanguage: brand ? brand.market : japanese ? '日文' : '繁體中文', campaign: '', dueDate: '', sharedNotes, warnings: []
    },
    videos
  };
}

function parseHtmlTable(tableHtml) {
  const rows = [];
  const trRe = /<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi;
  let trm;
  while ((trm = trRe.exec(tableHtml)) !== null) {
    const trClass = (trm[1].match(/class=["']([^"']+)["']/i) || [])[1] || '';
    const cells = [];
    const cellRe = /<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let cm;
    while ((cm = cellRe.exec(trm[2])) !== null) {
      cells.push({
        tag: cm[1].toLowerCase(),
        attrs: cm[2],
        html: cm[3],
        text: stripHtml(cm[3])
      });
    }
    if (cells.length) rows.push({ trClass, cells });
  }
  return rows;
}

function extractSharedSpecsFromText(text) {
  const s = String(text || '');
  const pick = (re) => {
    const m = s.match(re);
    return m ? m[1].trim() : '';
  };
  return {
    specs: pick(/(?:^|[・•\n])尺寸[：:]\s*([^\n]+)/),
    frame: pick(/(?:^|[・•\n])影片框[：:]\s*([^\n。]+)/),
    endcard: pick(/尾卡[：:]\s*([^\n]+)/),
    logo: pick(/LOGO[：:]\s*([^\n　]+)/),
    rating: pick(/分級標[識章][：:]\s*([^\n　]+(?:\([^)]+\)|（[^）]+）)?)/),
    copyright: pick(/CR[：:]\s*([^\n]+)/),
    terms: pick(/用語[：:]\s*([^\n]+)/)
  };
}

function parseBatchBatchHtml(htmlText, fileName, brand) {
  const h1 = stripHtml((htmlText.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '');
  const topSpec = stripHtml((htmlText.match(/<h1\b[^>]*>[\s\S]*?<\/h1>\s*<p\b[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || '');
  const boxHtml = (htmlText.match(/<div\s+class=["']box["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '';
  const boxText = stripHtml(boxHtml);
  const shared = extractSharedSpecsFromText(boxText);
  const sharedNotes = boxText.split('\n').map(l => l.trim()).filter(l => l && l !== '共通規格');

  // Split by <h2>
  const h2Parts = htmlText.split(/(?=<h2\b[^>]*>)/i).slice(1);
  const bDef = (brand && brand.defaults) || {};
  const videos = [];

  h2Parts.forEach((sec, idx) => {
    const h2Match = sec.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
    const h2Text = stripHtml(h2Match ? h2Match[1] : `影片 ${idx + 1}`);
    const body = sec.replace(/<h2\b[^>]*>[\s\S]*?<\/h2>/i, '');

    const codeParts = h2Text.split(/[｜|]/).map(s => s.trim());
    const code = codeParts[0] || String(idx + 1);
    const title = codeParts.slice(1).join('｜') || h2Text;
    const isPriority = /★/.test(h2Text);

    const specLine = stripHtml((body.match(/<p\s+class=["']spec["'][^>]*>([\s\S]*?)<\/p>/i) || [])[1] || '');
    const novoBanner = stripHtml((body.match(/<div\s+class=["']novo["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '');
    const specPieces = specLine.split(/[｜|]/).map(s => s.trim());
    const duration = specPieces[0] || '未標註';

    // Summary under h3 1. 內容大綱
    const sumM = body.match(/<h3[^>]*>[^<]*大綱[^<]*<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/i);
    const summary = stripHtml(sumM ? sumM[1] : '');

    // Tables inside this video section
    const tables = [];
    const tblRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
    let tm;
    while ((tm = tblRe.exec(body)) !== null) {
      tables.push(parseHtmlTable(tm[0]));
    }

    const storyboard = [];
    const localizeTable = [];

    for (const tbl of tables) {
      const headers = (tbl[0]?.cells || []).map(c => c.text);
      const headerJoined = headers.join('|');
      if (/日文原文|原文/.test(headerJoined) && /繁體/.test(headerJoined)) {
        for (let r = 1; r < tbl.length; r++) {
          const cs = tbl[r].cells;
          localizeTable.push({
            source: cs[0]?.text || '',
            target: cs[1]?.text || '',
            note: cs[2]?.text || ''
          });
        }
        continue;
      }

      if (/秒數|畫面/.test(headerJoined)) {
        let sIdx = 1;
        for (let r = 1; r < tbl.length; r++) {
          const cs = tbl[r].cells;
          const timecode = normalizeTimecode(cs[0]?.text || '');
          const visualHtml = cs[1]?.html || '';
          const visual = cs[1]?.text || '';
          const textCol = cs[2]?.text || '';
          const assetCol = cs[3]?.text || '';

          // Detect red highlighted phrases in visual column
          const redHighlights = [];
          const redRe = /<span\s+class=["']red["'][^>]*>([\s\S]*?)<\/span>/gi;
          let rm;
          while ((rm = redRe.exec(visualHtml)) !== null) {
            redHighlights.push(stripHtml(rm[1]));
          }

          // Split subtitle/VO column
          let voiceoverText = '';
          let subtitleText = '';
          if (textCol && textCol !== '—' && textCol !== '-' && textCol !== '（無字）') {
            if (/^旁白[：:]|^口播[：:]/.test(textCol)) {
              voiceoverText = textCol.replace(/^(?:旁白|口播)[：:]\s*/, '');
              subtitleText = voiceoverText;
            } else {
              subtitleText = textCol.replace(/^(?:字卡|字幕)[：:]\s*/gm, '');
            }
          }

          // Parse assets cell (can have multiple lines with paths + timecodes)
          const shotAssets = parseBatchAssetCell(assetCol);

          // Source kind
          let sourceKind = 'gameplay';
          if (/尾卡/.test(visual + assetCol)) sourceKind = 'endcard';
          else if (/自行生成|字卡（/.test(assetCol)) sourceKind = 'graphic';
          else if (/AI重製/.test(assetCol + visual)) sourceKind = 'ai';
          else if (/日本|日版/.test(assetCol + h2Text)) sourceKind = 'existing_video';

          storyboard.push({
            index: sIdx++,
            segment: /尾卡/.test(visual) ? '尾卡' : (sIdx === 2 ? '開場鉤子' : `分鏡 ${sIdx - 1}`),
            timecode,
            sourceKind,
            visual,
            voiceoverText,
            subtitleText,
            audioCue: '',
            aiPrompt: { firstFrame: '', img2vid: '' },
            assets: shotAssets,
            specialNote: redHighlights.length ? `紅字重點：${redHighlights.join('、')}` : ''
          });
        }
      }
    }

    // Special shot boxes (.shot)
    const specialReqs = [];
    const shotRe = /<div\s+class=["']shot["'][^>]*>([\s\S]*?)<\/div>/gi;
    let shm;
    while ((shm = shotRe.exec(body)) !== null) {
      const txt = stripHtml(shm[1]);
      if (txt) {
        specialReqs.push(txt);
        // Attach to matching storyboard shots if timecode matches
        for (const s of storyboard) {
          if (s.timecode && txt.includes(s.timecode.replace(/–/g, '–')) || (s.timecode && txt.includes(s.timecode.replace(/–/g, '-')))) {
            s.specialNote = s.specialNote ? `${s.specialNote}\n${txt}` : txt;
          }
        }
      }
    }

    // Muted notes
    const notes = [];
    const noteRe = /<p\s+class=["']muted["'][^>]*>([\s\S]*?)<\/p>/gi;
    let nm;
    while ((nm = noteRe.exec(body)) !== null) {
      const t = stripHtml(nm[1]);
      if (t && !/^沒有特別指定/.test(t)) notes.push(t);
    }

    const assetsSummary = buildAssetsSummaryFromStoryboard(storyboard, []);
    const isLocalize = localizeTable.length > 0 || /日版改編|繁化/.test(h2Text);
    const audioSubtitle = analyzeAudioSubtitle(
      [novoBanner, specLine, summary, isLocalize ? '日版改編 繁化' : ''].filter(Boolean).join('｜'),
      storyboard,
      notes.join(' ')
    );

    const videoAllText = `${boxText}\n${h2Text}\n${specLine}\n${summary}\n${notes.join('\n')}`;
    const delivery = {
      specs: makeField(shared.specs || specPieces[1] || '', bDef.specs),
      resizeRule: makeField('', bDef.resizeRule),
      rating: makeField(shared.rating, bDef.rating),
      copyright: makeField(shared.copyright, bDef.copyright),
      logo: makeField(shared.logo, bDef.logo),
      endcard: makeField(shared.endcard, bDef.endcard),
      frame: makeField(shared.frame, bDef.frame),
      cta: makeField(
        /立即下載/.test(videoAllText) ? '立即下載（做在尾卡前最後一個畫面；尾卡純 LOGO 不加文案）' : '',
        bDef.cta
      ),
      giftCodes: extractGiftCodes(videoAllText),
      dueDate: makeField('', '', '原始腳本未填交付日期，請向發單方確認'),
      namingRule: makeField('', bDef.namingRule)
    };

    const complianceAlerts = extractComplianceAlerts(`${boxText}\n${notes.join('\n')}`, '');
    if (isLocalize) {
      complianceAlerts.unshift({
        level: 'warning',
        category: '日版繁化注意',
        text: '日版 copyright 務必換成台版；換字前檢查日文字型是否有繁體缺字。'
      });
    }

    videos.push({
      id: `v${idx + 1}`,
      code,
      title,
      priority: isPriority ? '★ 頭部優先' : '一般',
      productionType: isLocalize ? '日版改編 / 繁化' : (/AI 重製/.test(h2Text) ? 'AI 重製成片加字' : '既有素材剪輯'),
      duration,
      summary: summary || title,
      audioSubtitle,
      storyboard,
      assetsSummary,
      delivery,
      localizeTable,
      specialRequirements: specialReqs,
      complianceAlerts,
      notes
    });
  });

  return {
    schemaVersion: '1.0',
    meta: {
      batchTitle: h1 || path.basename(fileName, '.html'),
      sourceFile: fileName,
      sourceType: 'html',
      parserMode: 'rule',
      convertedAt: new Date().toISOString(),
      brandId: brand ? brand.id : 'unknown',
      gameName: brand ? brand.displayName : (h1.split(/[｜|]/)[0] || '未標註'),
      marketLanguage: brand ? brand.market : '繁體中文',
      campaign: topSpec,
      dueDate: '',
      sharedNotes,
      warnings: []
    },
    videos
  };
}

function parseBatchAssetCell(assetText) {
  const assets = [];
  const lines = String(assetText || '').split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (/影像自行生成|字卡（影像自行生成）/.test(line)) {
      assets.push({
        role: 'self_made',
        tag: '影像自製',
        label: line,
        path: '',
        timeRange: '',
        note: '由影像端自行製作介面示意或字卡'
      });
      continue;
    }

    // Check Windows path inside line
    const pathMatch = line.match(/([A-Z]:\\(?:(?:(?!\s[A-Z]:\\)[^\n])*\\)?[^\s（(\\]+(?:\s+[^\s（(\\]+\.(?:mp4|mov|png|jpg|psd|aep))?)/i);
    if (pathMatch) {
      const p = pathMatch[1].trim();
      const after = line.slice(line.indexOf(p) + p.length).trim();
      const before = line.slice(0, line.indexOf(p)).replace(/[：:]\s*$/, '').trim();
      const tcM = after.match(/(約?\s*\d+:\d+(?:[–\-~～]\d+:\d+)?)/);
      const timeRange = tcM ? tcM[1].trim() : '';
      const note = after.replace(timeRange, '').replace(/^[（(]|[）)]$/g, '').trim();
      assets.push({
        role: 'primary',
        tag: inferAssetTag(p, before, 'primary'),
        label: before ? `${before}｜${shortenPathLabel(p)}` : shortenPathLabel(p),
        path: p,
        timeRange,
        note
      });
    } else {
      assets.push({
        role: /尾卡/.test(line) ? 'primary' : 'self_made',
        tag: /尾卡/.test(line) ? 'LOGO / 尾卡' : '素材說明',
        label: line,
        path: '',
        timeRange: '',
        note: ''
      });
    }
  }
  return assets;
}

function parseFullAiHtml(htmlText, fileName, brand) {
  const h1 = stripHtml((htmlText.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '');
  const introP = stripHtml((htmlText.match(/<h1\b[^>]*>[\s\S]*?<\/h1>\s*<p[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || '');
  const specUlM = htmlText.match(/<h2[^>]*>共通規格<\/h2>\s*<ul[^>]*>([\s\S]*?)<\/ul>/i);
  const sharedNotes = [];
  if (specUlM) {
    const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let lim;
    while ((lim = liRe.exec(specUlM[1])) !== null) {
      sharedNotes.push(stripHtml(lim[1]));
    }
  }
  const sharedText = sharedNotes.join('\n');
  const bDef = (brand && brand.defaults) || {};

  // Split by <h2> to track group context (A｜捏臉, B｜換職業) and then <h3> for each video
  const h2Sections = htmlText.split(/(?=<h2\b[^>]*>)/i);
  const videos = [];
  let vCounter = 1;

  for (const h2Sec of h2Sections) {
    const h2M = h2Sec.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
    const groupTitle = stripHtml(h2M ? h2M[1] : '');
    if (/共通規格|現有素材參考|參考影片看法/.test(groupTitle)) continue;
    if (!/<h3\b[^>]*>/i.test(h2Sec)) continue;

    const groupIntro = stripHtml(
      (h2Sec.replace(/<h2\b[^>]*>[\s\S]*?<\/h2>/i, '').split(/<h3\b/i)[0] || '')
    );

    const h3Sections = h2Sec.split(/(?=<h3\b[^>]*>)/i).slice(1);
    for (const h3Sec of h3Sections) {
      const h3M = h3Sec.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
      const h3Title = stripHtml(h3M ? h3M[1] : `影片 ${vCounter}`);
      const h3Body = h3Sec.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/i, '');
      const descP = stripHtml((h3Body.match(/^\s*<p[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || '');
      const tblM = h3Body.match(/<table\b[^>]*>([\s\S]*?)<\/table>/i);
      if (!tblM) continue;

      const rows = parseHtmlTable(tblM[0]);
      const storyboard = [];
      let sIdx = 1;

      for (let r = 1; r < rows.length; r++) {
        const row = rows[r];
        if (row.trClass.includes('refrow')) {
          // Attach reference videos & missing gaps to the immediately preceding shot!
          const prevShot = storyboard[storyboard.length - 1];
          if (prevShot && row.cells[0]) {
            const refHtml = row.cells[0].html;
            const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi;
            let lm;
            while ((lm = liRe.exec(refHtml)) !== null) {
              const liHtml = lm[1];
              const tag = stripHtml((liHtml.match(/<span\s+class=["']tag[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) || [])[1] || '參考');
              const tc = stripHtml((liHtml.match(/<b[^>]*>([\s\S]*?)<\/b>/i) || [])[1] || '');
              const p = stripHtml((liHtml.match(/<div\s+class=["']path["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '');
              const desc = stripHtml(
                liHtml
                  .replace(/<span\s+class=["']tag[^"']*["'][^>]*>[\s\S]*?<\/span>/gi, '')
                  .replace(/<b[^>]*>[\s\S]*?<\/b>/gi, '')
                  .replace(/<div\s+class=["']path["'][^>]*>[\s\S]*?<\/div>/gi, '')
              ).trim();

              prevShot.assets.push({
                role: 'reference',
                tag: `參考・${tag}`,
                label: desc || shortenPathLabel(p),
                path: p,
                timeRange: tc,
                note: desc
              });
            }
            const gapM = refHtml.match(/<div\s+class=["']gap["'][^>]*>([\s\S]*?)<\/div>/i);
            if (gapM) {
              const gapText = stripHtml(gapM[1]);
              prevShot.assets.push({
                role: 'missing',
                tag: '缺漏畫面',
                label: gapText,
                path: '',
                timeRange: '',
                note: '參考素材庫無此動作 / 版型，AI 生成時需特別留意'
              });
              prevShot.specialNote = prevShot.specialNote ? `${prevShot.specialNote}\n${gapText}` : gapText;
            }
          }
          continue;
        }

        const cs = row.cells;
        const timecode = normalizeTimecode(cs[0]?.text || '');
        const visual = cs[1]?.text || '';
        const subRaw = cs[2]?.text || '';
        const firstFrame = cs[3]?.text || '';
        const img2vid = cs[4]?.text || '';

        const subtitleText = (subRaw === '—' || subRaw === '（不上字）') ? '' : subRaw;
        const isEndcard = /尾卡/.test(visual + firstFrame);
        const isCta = /^CTA/.test(visual);
        const shotAssets = [];
        if (isEndcard) {
          shotAssets.push({
            role: 'primary',
            tag: 'LOGO / 尾卡',
            label: firstFrame || '純 LOGO 尾卡',
            path: bDef.logo || '',
            timeRange: '',
            note: '後製疊上正式尾卡'
          });
        } else if (!isCta) {
          shotAssets.push({
            role: 'ai_gen',
            tag: 'AI 生成',
            label: `首幀圖＋圖生影片（${timecode}）`,
            path: '',
            timeRange: timecode,
            note: '先出首幀圖確認畫風與角色一致，再做圖生影片'
          });
        }

        storyboard.push({
          index: sIdx++,
          segment: isEndcard ? '尾卡' : (isCta ? 'CTA' : `分鏡 ${sIdx - 1}`),
          timecode,
          sourceKind: isEndcard ? 'endcard' : (isCta ? 'graphic' : 'ai'),
          visual,
          voiceoverText: '',
          subtitleText,
          audioCue: '',
          aiPrompt: { firstFrame, img2vid },
          assets: shotAssets,
          specialNote: ''
        });
      }

      const assetsSummary = buildAssetsSummaryFromStoryboard(storyboard, []);
      const codeM = h3Title.match(/^([A-Z]\d+)\s*(.*)$/);
      const code = codeM ? codeM[1] : `V${vCounter}`;
      const cleanTitle = codeM ? `${groupTitle.split('（')[0]}｜${codeM[2]}` : h3Title;

      const audioSubtitle = {
        needsVoiceover: 'no',
        voiceoverLabel: '無旁白（僅後製字幕）',
        voiceoverDetail: '全 AI 類實機分鏡僅規劃後製繁中字幕，未安排旁白（如需配音請再確認）',
        needsSubtitle: 'yes',
        subtitleLabel: '需要繁體字幕（一律後製疊上）',
        subtitleDetail: '字幕為腳本草稿，繁中字幕、聊天泡泡、介面文字一律後製疊上，避免 AI 生成錯字',
        bgmSfxNote: '配搭遊戲風格 BGM 與點擊 / 轉職 / 戰鬥音效',
        rawRule: '字幕（後製）'
      };

      const delivery = {
        specs: makeField(
          (sharedText.match(/尺寸[：:]\s*([^\n]+)/) || [])[1] || '',
          bDef.specs
        ),
        resizeRule: makeField((sharedText.match(/[^\n。]*(?:直式|裁切|套框)[^\n。]*/) || [])[0] || '', bDef.resizeRule),
        rating: makeField((sharedText.match(/分級標[識章][（(：:]\s*([^）)\n、。]+)/) || [])[1] || '', bDef.rating),
        copyright: makeField((sharedText.match(/CR[（(：:]\s*([^）)\n]+)/) || [])[1] || '', bDef.copyright),
        logo: makeField('', bDef.logo),
        endcard: makeField((sharedText.match(/尾卡\s*\d+\s*秒/) || [])[0] || '', bDef.endcard),
        frame: makeField('', bDef.frame),
        cta: makeField((storyboard.find(s => s.segment === 'CTA') || {}).visual || '', bDef.cta),
        giftCodes: extractGiftCodes(sharedText + h3Body),
        dueDate: makeField('', '', '原始腳本未填交付日期，請向發單方確認'),
        namingRule: makeField('', bDef.namingRule)
      };

      const complianceAlerts = [
        { level: 'critical', category: 'AI 產製規範', text: '先生首幀圖（附實機截圖當參考），確認像遊戲、角色一致後再圖生影片；單支影片內畫風須一致。' },
        { level: 'critical', category: '後製疊字防錯字', text: '繁中字幕、聊天泡泡、介面文字、影片框、LOGO 尾卡、分級、CR 一律後製疊上，參考圖截給 AI 前先裁掉 / 塗掉舊字幕與標識。' },
        { level: 'warning', category: '仿實機事實邊界', text: '不演遊戲裡沒有的功能、職業、造型或戰果；職業外觀、武器、介面版型須比對實機截圖。' }
      ];

      videos.push({
        id: `v${vCounter++}`,
        code,
        title: cleanTitle,
        priority: /主推|★/.test(h3Title) ? '★ 主推優先' : '一般',
        productionType: '全 AI 生成（類實機分鏡）',
        duration: (sharedText.match(/長度\s*([^\n。]+)/) || [])[1] || '20 秒',
        summary: [descP, groupIntro].filter(Boolean).join('｜'),
        audioSubtitle,
        storyboard,
        assetsSummary,
        delivery,
        localizeTable: [],
        specialRequirements: groupIntro ? [groupIntro] : [],
        complianceAlerts,
        notes: []
      });
    }
  }

  return {
    schemaVersion: '1.0',
    meta: {
      batchTitle: h1 || path.basename(fileName, '.html'),
      sourceFile: fileName,
      sourceType: 'html',
      parserMode: 'rule',
      convertedAt: new Date().toISOString(),
      brandId: brand ? brand.id : 'unknown',
      gameName: brand ? brand.displayName : '未標註',
      marketLanguage: brand ? brand.market : '繁體中文',
      campaign: introP,
      dueDate: '',
      sharedNotes,
      warnings: []
    },
    videos
  };
}

/* ============================================================================
 * PARSER 3: Generic PPTX / DOCX / PDF / Freeform Pasted Text
 * ========================================================================== */
function parseGenericTableRows(rows) {
  if (!rows || !rows.length) return [];
  const storyboard = [];
  // Find header row
  let headerIdx = 0;
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const joined = rows[i].join('|');
    if (/秒數|時間|段落|鏡號|畫面|字幕|旁白|台詞|素材/.test(joined)) {
      headerIdx = i;
      break;
    }
  }
  const headers = (rows[headerIdx] || []).map(h => String(h || '').trim());
  const findCol = (re) => headers.findIndex(h => re.test(h));
  const cTime = findCol(/秒數|時間|time|sec/i);
  const cSeg = findCol(/段落|鏡號|場次|shot|scene/i);
  const cVis = findCol(/畫面|分鏡|影像|視覺|動作|visual/i);
  const cVo = findCol(/旁白|口播|配音|台詞|voice|vo/i);
  const cSub = findCol(/字幕|字卡|文案|subtitle|copy/i);
  const cAsset = findCol(/素材|路徑|檔案|參考|asset/i);
  const cNote = findCol(/備註|音效|BGM|特別|note/i);

  let idx = 1;
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.some(c => String(c || '').trim())) continue;
    const get = (ci) => (ci >= 0 && row[ci] != null ? String(row[ci]).trim() : '');
    const timecode = normalizeTimecode(get(cTime));
    const segment = get(cSeg) || `分鏡 ${idx}`;
    const visual = get(cVis) || (cVis === -1 ? row.filter((_, i) => i !== cTime && i !== cSeg).join('｜') : '');
    const vo = get(cVo);
    const sub = get(cSub); // 同一欄寫「旁白 / 字幕」時兩者都帶入
    const assetTxt = get(cAsset);
    const note = get(cNote);

    const shotAssets = [];
    for (const p of extractPathsFromText(`${assetTxt}\n${visual}\n${note}`)) {
      shotAssets.push({ role: 'primary', tag: inferAssetTag(p, assetTxt, 'primary'), label: shortenPathLabel(p), path: p, timeRange: '', note: '' });
    }
    if (!shotAssets.length && assetTxt) {
      shotAssets.push({ role: /AI/i.test(assetTxt) ? 'ai_gen' : 'primary', tag: inferAssetTag('', assetTxt, 'primary'), label: assetTxt, path: '', timeRange: '', note: '' });
    }

    storyboard.push({
      index: idx++,
      segment,
      timecode,
      sourceKind: /尾卡/.test(segment + visual) ? 'endcard' : (/AI/i.test(segment + visual) ? 'ai' : 'gameplay'),
      visual,
      voiceoverText: vo,
      subtitleText: sub,
      audioCue: note,
      aiPrompt: { firstFrame: '', img2vid: '' },
      assets: shotAssets,
      specialNote: ''
    });
  }
  return storyboard;
}

/* 橫向分鏡簡報：表格每一欄是一鏡，列為「畫面 / 上字 / 備註」；沒有表格的頁面是共同需求 */
const isColumnTable = t => { const h = t.full.map(r => r[0].trim()); return h.includes('畫面') && h.some(x => /^(上字|字幕|字卡)$/.test(x)); };
function parseColumnPptx(x, fileName, brands, forcedBrandId) {
  let brand = detectBrand(`${fileName}\n${x.rawText}`, brands, forcedBrandId);
  const warnings = [], JP = /日本|日版/.test(fileName) && brand && !/日本|日文/.test(brand.market), game = brand ? brand.displayName : '';
  if (JP) { warnings.push(`檔名寫「日本」，所以沒有套用「${game}」的品牌預設（分級、LOGO、影片框等）。`); brand = null; }
  const bDef = (brand && brand.defaults) || {};
  const isPath = l => /^[A-Za-z]:\\|^\\\\/.test(l);
  const spec = x.slides.filter(s => !s.tables.some(isColumnTable)).flatMap(s => s.full).filter(t => t.length > 12).join('\n').split('\n').map(l => l.trim()).filter(Boolean);
  const bare = l => l.replace(/^[-－‧・•]\s*/, ''), find = re => spec.findIndex(l => re.test(l));

  const size = ((spec.find(l => /尺寸[：:]/.test(l)) || '').match(/尺寸[：:]\s*(.+)/) || [])[1] || '';
  const ci = find(/©|\(C\)/i), copyright = ci < 0 ? '' : spec[ci] + (/CR/.test(spec[ci - 1] || '') ? `（${bare(spec[ci - 1])}）` : '');
  const ei = spec.findIndex(l => /尾卡/.test(l) && !/^[-－]?\s*(橫|直|方)版/.test(l)), endPath = ei >= 0 && isPath(spec[ei + 1] || '') ? spec[ei + 1] : '';
  const ri = find(/^[-－]?\s*(橫|直|方)版/), stop = spec.findIndex((l, i) => i > ri && /素材位置|[A-Za-z]:\\/.test(l));
  const layout = ri < 0 ? '' : spec.slice(ri, stop < 0 ? undefined : stop).map(bare).join('\n');
  const logo = spec.filter(l => /LOGO/i.test(l) && !isPath(l)).map(bare).join('；');
  const risk = spec.filter(l => /裸露|尺度/.test(l)).map(bare);
  const foot = spec.map(l => l.match(/^(.*素材.*?)[：:]\s*((?:[A-Za-z]:\\|\\\\).+)$/)).find(Boolean);
  const asset = (label, p, tag) => ({ role: 'primary', tag, label, path: p, timeRange: '', note: '' });
  const noText = /橫版[^\n]*不(?:需要|用|須)[^\n]*字/.test(layout), kol = /KOL|實況主|VTuber/i.test(fileName + spec.join());
  const sec = t => t.split(':').reduce((a, b) => a * 60 + +b, 0), T = /(\d{1,3}:\d{2})\s*[~～\-–—]\s*(\d{1,3}:\d{2})/;

  // 儲存格 → 一句一句的「時間碼＋文字」，空行之後的文字視為備註
  const cues = cell => {
    const list = [], extra = []; let cur = null;
    for (const l of cell.split('\n').map(t => t.trim())) {
      const m = l.match(T);
      if (!l) { if (cur && cur.text) cur = null; }
      else if (m && !/開始/.test(l)) { cur = { a: m[1], b: m[2], text: l.replace(T, '').trim() }; list.push(cur); }
      else if (cur) cur.text += (cur.text ? '\n' : '') + l;
      else extra.push(l);
    }
    return { list, extra };
  };
  const videos = [];
  for (const s of x.slides) for (const t of s.tables.filter(isColumnTable)) {
    const row = re => t.full.find(r => re.test(r[0].trim())) || [], text = row(/^(上字|字幕|字卡)$/), note = row(/^(備註|說明)$/), pic = row(/^畫面$/), voice = row(/^(旁白|口白|配音)$/);
    const n = Math.max(text.length, note.length, pic.length) - 1, vnotes = [], alerts = risk.map(r => ({ level: 'critical', category: '尺度', text: r }));
    const io = note.join('\n').match(/(\d{1,3}:\d{2})\s*開始\s*[~～\-–—]\s*(\d{1,3}:\d{2})\s*結束/), lo = io ? sec(io[1]) : 0, hi = io ? sec(io[2]) : Infinity;
    const sb = [];
    for (let c = 1; c <= n; c++) {
      const cell = cues(text[c] || ''), memo = cues(note[c] || ''), special = [], times = [];
      for (const q of cell.list) {
        const a = sec(q.a), b = sec(q.b);
        for (const [k, w] of [[a, q.a], [b, q.b]]) if (k >= lo && k <= hi) times.push([k, w]);
        if (b <= a || a < lo || b > hi) special.push(`時間碼 ${q.a}~${q.b} 疑似寫錯，請向發單方確認`);
      }
      times.sort((p, q) => p[0] - q[0]);
      for (const l of memo.extra) { if (/開始.*結束/.test(l)) continue; (/上字幕是從/.test(l) ? vnotes : special).push(l); }
      const join = l => l.length > 1 ? l.map(q => `${q.a}–${q.b}　${q.text}`).join('\n') : l.map(q => q.text).join('');
      const first = times[0], last = times[times.length - 1], tc = !first ? '' : first[0] === last[0] ? `${first[1]} 起` : `${first[1]}–${last[1]}`;
      special.filter(z => /疑似寫錯/.test(z)).forEach(z => alerts.push({ level: 'critical', category: `第 ${c} 鏡`, text: z }));
      const p = s.pics.find(q => t.x && q.x >= t.x[c] && q.x < t.x[c + 1]);
      sb.push({
        index: c, segment: `片段 ${c}`, timecode: tc, sourceKind: 'existing_video',
        visual: [pic[c], memo.list.length ? '中文對照：\n' + join(memo.list) : ''].filter(z => z && z.trim()).join('\n'),
        voiceoverText: voice[c] || '', subtitleText: cell.list.length ? join(cell.list) + (cell.extra.length ? '\n' + cell.extra.join('\n') : '') : cell.extra.join('\n'),
        audioCue: '', specialNote: special.join('\n'), aiPrompt: { firstFrame: '', img2vid: '' },
        assets: foot ? [{ ...asset(foot[1], foot[2], '母片素材'), timeRange: tc }] : [], pic: p
      });
    }
    if (ei >= 0) sb.push({ index: sb.length + 1, segment: '尾卡', timecode: '', sourceKind: 'endcard', visual: bare(spec[ei]), voiceoverText: '', subtitleText: '', audioCue: '', specialNote: '', aiPrompt: { firstFrame: '', img2vid: '' }, assets: endPath ? [asset('尾卡來源', endPath, 'LOGO / 尾卡')] : [] });
    const title = s.texts[0] ? s.texts[0].split('\n')[0].replace(/\s+/g, ' ').trim() : `第 ${s.index} 頁`;
    const gd = buildGenericDelivery(spec.join('\n'), bDef), f = makeField;
    videos.push({
      id: `v${videos.length + 1}`, code: '', title, priority: '一般', productionType: kol ? 'KOL 素材剪輯' : inferProductionType(spec.join('\n')),
      duration: io ? `${hi - lo} 秒（母片 ${io[1]}–${io[2]}）` : '未標註', summary: io ? `取母片 ${io[1]}–${io[2]}${vnotes.length ? '，' + vnotes.join('，') : ''}` : '',
      audioSubtitle: {
        needsVoiceover: sb.some(q => q.voiceoverText.trim()) ? 'yes' : kol ? 'no' : 'tbd', voiceoverDetail: kol ? '工單沒有要求配音，沿用 KOL 原片聲音' : '',
        needsSubtitle: noText ? 'partial' : 'yes', subtitleDetail: noText ? '直版、方版照分鏡上字；橫版不上字' : '', bgmSfxNote: ''
      },
      storyboard: sb, assetsSummary: buildAssetsSummaryFromStoryboard(sb, []),
      delivery: { ...gd, specs: f(size, bDef.specs), copyright: f(copyright, bDef.copyright, bDef.copyrightMissingHint), endcard: f(ei >= 0 ? bare(spec[ei]) + (endPath ? '\n' + endPath : '') : '', bDef.endcard), logo: f(logo, bDef.logo), resizeRule: f(layout, bDef.resizeRule) },
      localizeTable: [], specialRequirements: s.notes ? [`備忘稿：${s.notes}`] : [], complianceAlerts: alerts, notes: []
    });
  }
  // 每頁標題開頭都一樣（例如 KOL 名字）就移到製作類型，標題只留重點
  const head = videos[0].title.split(' ')[0];
  if (videos.length > 1 && videos.every(v => v.title.startsWith(head + ' '))) for (const v of videos) {
    const m = v.title.slice(head.length).trim().match(/^(\d{1,3})?[\s.、]*(.+)$/);
    v.code = m[1] || ''; v.title = m[2]; v.productionType += `（${head}）`;
  }
  const skip = new Set([ci, ei, endPath ? ei + 1 : -1]);
  return {
    schemaVersion: '1.0',
    meta: {
      batchTitle: path.basename(fileName, '.pptx'), sourceFile: fileName, sourceType: 'pptx', parserMode: 'rule', convertedAt: new Date().toISOString(), brandId: brand ? brand.id : 'unknown',
      gameName: JP ? game.replace(/繁體|台版|台灣/, '日本') : game || '未標註', marketLanguage: JP ? '日本' : brand ? brand.market : '', campaign: '', dueDate: '',
      sharedNotes: spec.filter((l, i) => !skip.has(i) && !isPath(l) && !/^需求[：:]?$|尺寸[：:]|素材位置/.test(l)).map(bare), warnings
    },
    videos
  };
}

function parsePptxWorkOrder(extracted, fileName, brands, forcedBrandId) {
  if (extracted.slides.some(s => s.tables.some(isColumnTable))) return parseColumnPptx(extracted, fileName, brands, forcedBrandId);
  const brand = detectBrand(`${fileName}\n${extracted.rawText}`, brands, forcedBrandId);
  const bDef = (brand && brand.defaults) || {};
  const sharedNotes = [];
  const videos = [];
  let vIdx = 1;

  for (const slide of extracted.slides) {
    const slideText = `${slide.texts.join('\n')}\n${slide.notes || ''}`;
    const isSpecSlide = slide.index <= 2 && /共通|規格|需求總覽|專案背景|分級|交付/i.test(slideText) && slide.tables.length === 0;
    if (isSpecSlide) {
      sharedNotes.push(`【第 ${slide.index} 頁｜${slide.title}】${slideText.replace(/\n+/g, ' / ')}`);
      continue;
    }

    let storyboard = [];
    for (const tbl of slide.tables) {
      storyboard.push(...parseGenericTableRows(tbl));
    }
    if (!storyboard.length) {
      storyboard = parseTextLinesToStoryboard(slideText);
    }

    const extraPaths = extractPathsFromText(slideText).map(p => ({
      role: 'primary',
      tag: inferAssetTag(p, slide.title, 'primary'),
      label: shortenPathLabel(p),
      path: p,
      timeRange: '',
      note: `第 ${slide.index} 頁提及`
    }));

    const assetsSummary = buildAssetsSummaryFromStoryboard(storyboard, extraPaths);
    const fullContext = `${sharedNotes.join('\n')}\n${slideText}`;
    const delivery = buildGenericDelivery(fullContext, bDef);

    videos.push({
      id: `v${vIdx++}`,
      code: `P${String(slide.index).padStart(2, '0')}`,
      title: slide.title || `投影片 ${slide.index}`,
      priority: /★|主推|優先/.test(slideText) ? '★ 優先' : '一般',
      productionType: inferProductionType(slideText),
      duration: (slideText.match(/(?:約?\s*\d+(?:[～~\-–]\d+)?\s*秒)/) || [])[0] || '未標註',
      summary: slide.texts.slice(0, 2).join('｜').slice(0, 180),
      audioSubtitle: analyzeAudioSubtitle(slideText, storyboard, ''),
      storyboard,
      assetsSummary,
      delivery,
      localizeTable: [],
      specialRequirements: slide.notes ? [`備忘稿：${slide.notes}`] : [],
      complianceAlerts: extractComplianceAlerts(fullContext, ''),
      notes: slide.notes ? [slide.notes] : []
    });
  }

  if (!videos.length) {
    return parseFreeformText(extracted.rawText, fileName, 'pptx', brands, forcedBrandId);
  }

  return {
    schemaVersion: '1.0',
    meta: {
      batchTitle: path.basename(fileName, '.pptx'),
      sourceFile: fileName,
      sourceType: 'pptx',
      parserMode: 'rule',
      convertedAt: new Date().toISOString(),
      brandId: brand ? brand.id : 'unknown',
      gameName: brand ? brand.displayName : '未標註',
      marketLanguage: brand ? brand.market : '繁體中文',
      campaign: '',
      dueDate: '',
      sharedNotes,
      warnings: ['PPTX 簡報版型多變，已自動依每頁 / 表格抽取分鏡；若多頁屬於同一支影片，請用編輯功能調整。']
    },
    videos
  };
}

function parseDocxWorkOrder(extracted, fileName, brands, forcedBrandId) {
  const brand = detectBrand(`${fileName}\n${extracted.rawText}`, brands, forcedBrandId);
  const bDef = (brand && brand.defaults) || {};
  const tables = extracted.blocks.filter(b => b.type === 'table');
  // 照 AI 整理範本做的 Word 檔（表格有「分鏡圖」欄）：和貼上文字用同一套判讀，欄位才不會掉
  if (tables.some(t => (t.rows[0] || []).some(c => colKind(c) === 'img'))) {
    const cell = c => String(c ?? '').replace(/\s*\n\s*/g, ' ').replace(/[|｜]/g, '／');
    const text = extracted.blocks.flatMap(b => (b.type === 'table' ? b.rows.map(r => r.map(cell).join('｜')) : [b.text])).join('\n');
    const doc = parseFreeformText(text, fileName, 'docx', brands, forcedBrandId);
    extracted.rawText = text;
    return doc;
  }
  if (tables.length > 0) {
    const videos = [];
    tables.forEach((t, idx) => {
      const sb = parseGenericTableRows(t.rows);
      if (!sb.length) return;
      const assetsSummary = buildAssetsSummaryFromStoryboard(sb, []);
      videos.push({
        id: `v${idx + 1}`,
        code: `DOC-${idx + 1}`,
        title: `${path.basename(fileName, '.docx')}（表格 ${idx + 1}）`,
        priority: '一般',
        productionType: inferProductionType(extracted.rawText),
        duration: (extracted.rawText.match(/(?:約?\s*\d+(?:[～~\-–]\d+)?\s*秒)/) || [])[0] || '未標註',
        summary: extracted.blocks.filter(b => b.type !== 'table').slice(0, 3).map(b => b.text).join('｜').slice(0, 200),
        audioSubtitle: analyzeAudioSubtitle(extracted.rawText, sb, ''),
        storyboard: sb,
        assetsSummary,
        delivery: buildGenericDelivery(extracted.rawText, bDef),
        localizeTable: [],
        specialRequirements: [],
        complianceAlerts: extractComplianceAlerts(extracted.rawText, ''),
        notes: []
      });
    });
    if (videos.length) {
      return {
        schemaVersion: '1.0',
        meta: {
          batchTitle: path.basename(fileName, '.docx'),
          sourceFile: fileName,
          sourceType: 'docx',
          parserMode: 'rule',
          convertedAt: new Date().toISOString(),
          brandId: brand ? brand.id : 'unknown',
          gameName: brand ? brand.displayName : '未標註',
          marketLanguage: brand ? brand.market : '繁體中文',
          campaign: '',
          dueDate: '',
          sharedNotes: [],
          warnings: ['已從 Word 文件中的表格抽取分鏡，若有段落補充說明請確認。']
        },
        videos
      };
    }
  }
  return parseFreeformText(extracted.rawText, fileName, 'docx', brands, forcedBrandId);
}

/* ---- 一行一鏡的文字／表格判讀。原則：認不出來就留給「待確認」，不要塞到別的欄位 ---- */
const CN_NUM = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function toNum(s) {
  if (/^\d+$/.test(s)) return +s;
  const m = String(s).match(/^([一二兩三四五六七八九])?(十)?([一二三四五六七八九])?$/);
  if (!m || (!m[2] && m[1] && m[3])) return 0;
  return m[2] ? (CN_NUM[m[1]] || 1) * 10 + (CN_NUM[m[3]] || 0) : CN_NUM[m[1] || m[3]] || 0;
}
// 鏡頭三、鏡3、分鏡 4、Shot 2、SC02、第三鏡
const SHOT_NO = /^[\[【(（]?\s*(?:(?:分鏡|鏡頭|鏡號|鏡次|鏡|shot|scene|sc|cut)\s*[#＃.\-]?\s*(\d{1,3}|[一二兩三四五六七八九十]{1,3})|第\s*(\d{1,3}|[一二兩三四五六七八九十]{1,3})\s*個?(?:分鏡|鏡頭|鏡|幕|景|格))\s*[\]】)）]?(?=$|[\s:：.、|｜,，\-–—~～])/i;
// 00:10-00:15、00:10–00:15、10-15s、10秒到15秒
const TIME_ANY = /(?<![\d:.\-\/])(\d{1,2}:\d{2}(?:\.\d+)?\s*(?:[–—‒\-~～]|至|到)\s*\d{1,2}:\d{2}(?:\.\d+)?|\d{1,3}(?:\.\d+)?\s*(?:s|秒)?\s*(?:[–—‒\-~～]|至|到)\s*\d{1,3}(?:\.\d+)?\s*(?:s(?![a-z])|秒))(?![\d:\-\/])/i;
// 寫在行首時，秒數可以不加單位（0-3：…）
const TIME_LEAD = /^(?!20\d\d[\-\/])(\d+(?::\d+)?(?:\.\d+)?\s*(?:s|秒)?\s*(?:[–—‒\-~～]|至|到)\s*\d+(?::\d+)?(?:\.\d+)?\s*(?:s|秒)?)(?![\d:\-\/])/i;
const timeText = t => normalizeTimecode(String(t).replace(/\s*(?:至|到|‒|—)\s*/, '–'));
// 欄名 → 欄位
function colKind(h) {
  const c = String(h || '').replace(/[*\s]/g, '').replace(/[（(].*?[）)]/g, '');
  if (!c || c.length > 16) return '';
  if (/^(分鏡圖|圖片|圖檔|參考圖)(檔名?|編號)?$/.test(c)) return 'img';
  if (/素材|原檔/.test(c)) return 'mat';
  if (/^(成片)?(秒數|時間碼?|時間軸|時長)/.test(c)) return 'tc';
  if (/^(鏡號|鏡頭|分鏡|鏡|編號|#|序號|段落)$/.test(c)) return 'seg';
  if (/敘述|描述/.test(c)) return 'desc';
  if (/^(畫面|內容)/.test(c)) return 'vis';
  if (/^(旁白|口播|口白|台詞|配音|日文口播)/.test(c)) return /字幕/.test(c) ? 'script' : 'vo';
  if (/^(字幕|字卡|上字)/.test(c)) return 'sub';
  if (/^(音效|音樂|配樂|BGM)/i.test(c)) return 'snd';
  if (/^(特別注意|注意事項|備註|剪輯處理)/.test(c)) return 'note';
  return '';
}
const LABEL_KEY = t => (/^(字幕|字卡)/.test(t) ? 'sub' : /^(旁白|口播|口白|配音|台詞)/.test(t) ? 'vo' : /^(音效|音樂|配樂|BGM)/i.test(t) ? 'snd' : /^(特別注意|備註)/.test(t) ? 'note' : 'vis');
const LABEL_WORD = '旁白|口播|口白|配音|台詞|字幕\\s*[\\/／]\\s*字卡|字幕|字卡|音效\\s*[\\/／]\\s*BGM|音效|音樂|配樂|BGM|畫面敘述|畫面內容|畫面|特別注意|備註';
const unquote = t => t.trim().replace(/^[「『"]([\s\S]*)[」』"]$/, '$1').trim();
// 「產品特寫，旁白：這是產品介紹」→ 畫面：產品特寫／旁白：這是產品介紹
function splitLabels(text) {
  const t = String(text || '').replace(new RegExp(`[\\[【]\\s*(${LABEL_WORD})\\s*[\\]】]\\s*[：:]?`, 'gi'), '$1：');
  const re = new RegExp(`(^|[\\s，,。；;、｜|／/（(！!？?」』])(${LABEL_WORD})\\s*[：:]\\s*`, 'gi');
  const hits = [...t.matchAll(re)], out = { plain: '', vis: '', vo: '', sub: '', snd: '', note: '' };
  const tidy = s => s.replace(/^[\s，,；;、｜|：:\-–—]+|[\s，,；;、｜|（(／/]+$/g, '');
  out.plain = tidy(hits.length ? t.slice(0, hits[0].index + hits[0][1].length) : t);
  hits.forEach((h, i) => {
    const end = i + 1 < hits.length ? hits[i + 1].index + hits[i + 1][1].length : t.length;
    const k = LABEL_KEY(h[2]), v = unquote(tidy(t.slice(h.index + h[0].length, end)));
    out[k] = [out[k], v].filter(Boolean).join('\n');
  });
  return out;
}
// 圖片清單的一行：圖片：02.jpg｜鏡 2｜圖說
const IMG_EXT = 'jpe?g|png|webp|gif|bmp';
const IMG_LINE = new RegExp(`^(?:圖片|圖檔)\\s*\\d*\\s*[：:]\\s*([^｜|]+?\\.(?:${IMG_EXT}))\\s*(?:[｜|]\\s*(?:對應)?(?:鏡號|鏡頭|分鏡|鏡)?\\s*0*(\\d{1,3})\\s*鏡?\\s*)?(?:[｜|]\\s*(.*))?$`, 'i');
const picAsset = (label, note = '') => ({ role: 'reference', tag: '分鏡圖', label, path: '', timeRange: '', note });
const blankCell = t => (/^(待確認|無|—|-|–|N\/?A)$/i.test(String(t || '').trim()) ? '' : String(t || '').trim());
function makeShot(f, raw) {
  const paths = extractPathsFromText(raw);
  const assets = paths.map(p => ({ role: 'primary', tag: inferAssetTag(p, '', 'primary'), label: shortenPathLabel(p), path: p, timeRange: '', note: '' }));
  // 「本鏡素材」欄寫的是名稱而不是路徑時也要留著
  for (const name of String(f.mat || '').split(/[、；;\n]/).map(blankCell).filter(Boolean)) if (!paths.some(p => name.includes(p))) assets.push({ role: 'reference', tag: '素材說明', label: name, path: '', timeRange: '', note: '' });
  // 「分鏡圖」欄只記檔名；圖片本身要另外加進來
  for (const name of String(f.img || '').split(/[、；;,，\n]/).map(blankCell).filter(x => x && !/^(無圖|沒有)$/.test(x))) assets.push(picAsset(name));
  return {
    raw, src: raw, no: f.no || 0, segment: f.segment || '', timecode: f.timecode || '',
    sourceKind: /尾卡/.test(raw) ? 'endcard' : (/(?<![A-Za-z])AI(?![A-Za-z])/i.test(raw) ? 'ai' : 'gameplay'),
    visual: f.visual || '', voiceoverText: f.vo || '', subtitleText: f.sub || '', audioCue: f.snd || '',
    aiPrompt: { firstFrame: '', img2vid: '' }, assets, specialNote: f.note || ''
  };
}

function parseTextLinesToStoryboard(text) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const shots = [], pics = [];
  let colMap = null;
  for (const raw of lines) {
    const line = raw.replace(/^(?:#{1,6}\s+|[-*•・]\s+)/, '').replace(/\*\*/g, '').trim();
    if (/^[\s|｜:\-]+$/.test(line)) continue; // Markdown 表格分隔線
    const pic = line.replace(/^[|｜]\s*|\s*[|｜]$/g, '').match(IMG_LINE);
    if (pic) { if (!/^待確認/.test(pic[1])) pics.push({ name: pic[1].trim(), no: +(pic[2] || 0), note: blankCell(pic[3]), line }); continue; }
    if (/^圖片清單\s*[：:]?$/.test(line)) { colMap = null; continue; }
    const piped = (line.match(/[|｜\t]/g) || []).length >= 2;
    const cols = (piped ? line.replace(/^[|｜]|[|｜]$/g, '') : line).split(/\t|\s*[|｜]\s*/).map(c => c.trim());

    // 表頭
    if (piped) {
      const kinds = cols.map(colKind);
      if (kinds.filter(Boolean).length >= 2 && kinds.some(k => k === 'tc' || k === 'vis' || k === 'desc') && !cols.some(c => TIME_ANY.test(c))) { colMap = kinds; continue; }
    }

    // 有表頭的表格列
    if (colMap && piped) {
      const at = k => colMap.map((x, i) => (x === k ? blankCell(cols[i]) : '')).filter(Boolean).join('\n');
      const seg = at('seg'), label = seg.match(SHOT_NO);
      const no = label ? toNum(label[1] || label[2]) : /^0*\d{1,3}$/.test(seg) ? +seg : 0;
      let tc = at('tc'), vis = at('vis'), desc = at('desc');
      let time = (tc.match(TIME_ANY) || tc.match(TIME_LEAD) || [])[1];
      if (!time) { // 時間寫錯欄時搬回時間
        for (const t of [vis, desc, seg]) { const m = t.match(TIME_ANY); if (m) { time = m[1]; vis = vis.replace(m[0], '').trim(); desc = desc.replace(m[0], '').trim(); break; } }
      }
      const a = splitLabels(vis), b = splitLabels(desc), script = splitScript(at('script'));
      const join = (...x) => [...new Set(x.filter(Boolean))].join('\n');
      const visual = join(a.plain, a.vis, b.plain, b.vis);
      if (!visual && !time && !at('vo') && !at('sub') && !at('script')) continue;
      shots.push(makeShot({
        no, segment: no ? `分鏡 ${no}` : seg, timecode: time ? timeText(time) : '', visual,
        vo: join(at('vo'), script.vo, a.vo, b.vo), sub: join(at('sub'), script.sub, a.sub, b.sub), snd: join(at('snd'), a.snd, b.snd),
        note: join(at('note'), a.note, b.note, script.zh), mat: at('mat'), img: at('img')
      }, line));
      continue;
    }

    // 「鏡頭三 …」「00:00-00:03 …」「1. 0-3s …」開頭的行
    const label = line.match(SHOT_NO);
    let rest = label ? line.slice(label[0].length) : line, no = label ? toNum(label[1] || label[2]) : 0, time = '';
    if (!label) {
      const n = rest.match(/^(\d{1,3})(?:[.、)]\s*|\s+)(?=\d)/);
      if (n && TIME_LEAD.test(rest.slice(n[0].length))) { no = +n[1]; rest = rest.slice(n[0].length); }
      const t = rest.replace(/^[\[(（【]\s*/, '').match(TIME_LEAD);
      if (t) { time = t[1]; rest = rest.replace(/^[\[(（【]\s*/, '').slice(t[0].length).replace(/^\s*[\])）】]/, ''); }
    }
    // 編號開頭的表格列（沒有表頭）：1 | 畫面 | 字幕
    const numbered = !label && !time && piped && /^0*\d{1,3}$/.test(cols[0]) && cols.length >= 3;
    if (numbered) { no = +cols[0]; rest = cols.slice(1).join(' | '); }
    // 時間不在行首的表格列：段落 | 00:10-00:15 | 畫面
    const midTime = !label && !time && piped && cols.some(c => TIME_ANY.test(c) && c.replace(TIME_ANY, '').trim().length < 3);

    if (label || time || numbered || midTime) {
      if (!time) { const m = rest.match(TIME_ANY); if (m) { time = m[1]; rest = rest.replace(m[0], ' '); } }
      const parts = rest.split(/\t|\s*[|｜]\s*/).map(c => c.replace(/^[\s：:.、,，\-–—()（）\[\]【】]+(?=\S)/, '').trim()).filter(c => c && !/^[\s：:.、,，()（）\[\]【】]+$/.test(c));
      const found = parts.map(splitLabels), get = k => found.map(x => x[k]).filter(Boolean).join('\n');
      let plain = found.map(x => x.plain).filter(Boolean), segment = no ? `分鏡 ${no}` : '';
      if (midTime && plain.length > 1 && plain[0].length <= 8) segment = plain.shift();
      // 沒表頭的直線分隔列，依慣例是「時間｜畫面｜字幕」
      const guessSub = piped && !found.some(x => x.vo || x.sub) && plain.length > 1;
      const visual = [piped ? plain[0] : plain.join(' '), get('vis')].filter(Boolean).join('\n');
      shots.push(makeShot({
        no, segment, timecode: time ? timeText(time) : '', visual, vo: get('vo'), sub: guessSub ? plain[1] : get('sub'), snd: get('snd'),
        note: [get('note'), ...(piped ? plain.slice(guessSub ? 2 : 1) : [])].filter(Boolean).join('\n')
      }, line));
      continue;
    }

    // 接在某一鏡下面的「旁白：…」「[字幕] …」「時間：…」
    if (!colMap && shots.length && !piped) {
      const s = shots[shots.length - 1], when = line.match(/^(?:時間碼?|秒數)\s*[：:]\s*(.+)$/);
      if (when && !s.timecode && TIME_LEAD.test(when[1])) { s.timecode = timeText(when[1].match(TIME_LEAD)[1]); s.src += '\n' + line; continue; }
      const more = splitLabels(line);
      if (!more.plain && (more.vis || more.vo || more.sub || more.snd || more.note)) {
        s.src += '\n' + line;
        for (const [from, to] of [['vis', 'visual'], ['vo', 'voiceoverText'], ['sub', 'subtitleText'], ['snd', 'audioCue'], ['note', 'specialNote']]) if (more[from]) s[to] = [s[to], more[from]].filter(Boolean).join('\n');
      }
    }
  }

  if (!shots.length && lines.length) {
    // 完全認不出分鏡時整段保留，讓使用者看得到內容
    const chunkSize = Math.max(1, Math.ceil(lines.length / Math.min(lines.length, 6)));
    for (let i = 0; i < lines.length; i += chunkSize) {
      const chunk = lines.slice(i, i + chunkSize).join('\n');
      shots.push({ ...makeShot({ segment: `段落 ${shots.length + 1}`, visual: chunk }, chunk), sourceKind: 'tbd' });
    }
  }

  const out = orderShots(shots);
  for (const p of pics) {
    const had = out.flatMap(s => s.assets).find(a => a.tag === '分鏡圖' && a.label.toLowerCase() === p.name.toLowerCase());
    if (had) had.note ||= p.note;
    else if (out[p.no - 1]) out[p.no - 1].assets.push(picAsset(p.name, p.note));
    else out.rejected.push(p.line);
  }
  return out;
}

// 先去掉重複的行，再照鏡號排；跳號的位置放空白鏡，鏡序才不會跑掉
function orderShots(shots) {
  const body = x => norm([x.timecode, x.visual, x.voiceoverText, x.subtitleText, x.audioCue, x.specialNote].join('|'));
  const byNo = new Map(), plain = new Set(), same = [], clash = [];
  let list = shots.filter(x => {
    if (!x.no) { // 沒鏡號的行：時間和內容都一樣才算重複
      if (!x.timecode) return true;
      if (plain.has(body(x))) { same.push(x); return false; }
      plain.add(body(x)); return true;
    }
    const first = byNo.get(x.no);
    if (!first) { byNo.set(x.no, x); return true; }
    (body(first) === body(x) ? same : clash).push(x); return false;
  });
  // 重複很多通常是好幾段各自從 1 編號，不是貼重複，全部照原文順序保留
  const restart = same.length + clash.length > Math.max(1, Math.floor((byNo.size || plain.size) / 3));
  if (restart) list = shots;
  const nos = list.map(x => x.no), top = Math.max(0, ...nos), gaps = [];
  let out = list;
  if (list.length && nos.every(n => n > 0) && new Set(nos).size === nos.length && top <= list.length + 10) {
    out = Array.from({ length: top }, (_, i) => list.find(x => x.no === i + 1) || (gaps.push(i + 1), { ...makeShot({ segment: `分鏡 ${i + 1}` }, ''), sourceKind: 'tbd' }));
  }
  const shifted = out.some((x, i) => x.no && x.no !== i + 1);
  out.forEach((x, i) => { x.index = i + 1; x.segment ||= `分鏡 ${i + 1}`; });
  out.gaps = gaps;
  out.same = restart ? [] : same.map(x => x.no || out.findIndex(y => body(y) === body(x)) + 1);
  out.rejected = restart ? [] : clash.map(x => x.raw);
  out.clash = restart ? [] : clash.map(x => x.no);
  out.shifted = shifted;
  out.forEach(x => { delete x.no; delete x.raw; });
  return out;
}

// 一格裡同時寫口播和字幕（各自一行標題，或「旁白：」前綴）
function splitScript(text) {
  const out = { vo: [], sub: [], zh: [] };
  let key = 'vo';
  for (const l of String(text || '').split('\n').map(x => x.trim()).filter(Boolean)) {
    const head = l.match(/^(口播|旁白|配音|台詞|字幕|字卡)\s*(?:[：:]\s*(.*))?$/);
    if (head) { key = /字/.test(head[1]) ? 'sub' : 'vo'; if (head[2]) out[key].push(head[2]); continue; }
    if (/^中\s*[：:]/.test(l)) out.zh.push('中譯：' + l.replace(/^中\s*[：:]\s*/, ''));
    else if (!/^(—|-|無|[（(]無字?[）)])$/.test(l)) out[key].push(l);
  }
  return { vo: out.vo.join('\n'), sub: out.sub.join('\n'), zh: out.zh.join('\n') };
}

function inferProductionType(text) {
  if (/日版改編|繁化/.test(text)) return '日版繁化';
  if (/全\s*AI|類實機/i.test(text)) return '全 AI 生成';
  if (/AI/i.test(text) && /實機|錄屏/.test(text)) return 'AI 創意＋實機剪輯';
  if (/錄屏|實機/.test(text)) return '實機錄屏剪輯';
  return '待確認';
}

function buildGenericDelivery(text, bDef) {
  const s = String(text || '');
  const pick = (re) => {
    const m = s.match(re), v = m ? m[1].trim() : '';
    return /^(待確認|待定|無|—|-)$/.test(v) ? '' : v;
  };
  return {
    specs: makeField(pick(/(?:影片規格|輸出規格|輸出尺寸|影片尺寸|畫面比例|尺寸)[：:]\s*([^\n]+)/), bDef.specs),
    resizeRule: makeField(pick(/(?:套框|Resize)[：:]\s*([^\n]+)/i), bDef.resizeRule),
    rating: makeField(pick(/(?:分級標[識章示]|遊戲分級|分級)[：:]\s*([^\n]+)/), bDef.rating),
    copyright: makeField(pick(/(?:CR|版權宣告|版權聲明|版權標示|版權|copyright)[：:]\s*([^\n]+)/i), bDef.copyright, bDef.copyrightMissingHint),
    logo: makeField(pick(/LOGO[：:]\s*([^\n]+)/i), bDef.logo),
    endcard: makeField(pick(/尾卡[：:]\s*([^\n]+)/), bDef.endcard),
    frame: makeField(pick(/影片框[：:]\s*([^\n]+)/), bDef.frame),
    cta: makeField(pick(/(?:CTA|行動呼籲)[：:]\s*([^\n]+)/i), bDef.cta),
    giftCodes: extractGiftCodes(s),
    dueDate: makeField(pick(/(?:交付日期|交付時間|交期|交件日期?|繳交日期?|截稿日期?|截止日期?|完成日期|到期日|Deadline|Due\s*date)[：:]\s*([^\n]+)/i), '', '原始工單未填交付日期，請確認'),
    namingRule: makeField(pick(/(?:檔名規則|交付檔名|檔案命名|檔名)[：:]\s*([^\n]+)/), bDef.namingRule)
  };
}

/* 企劃腳本：一張時間分鏡表＋「第一幕、第二幕…」的細節與旁白＋素材清單（常見於活動影片、AI 對話匯出的 PDF） */
const plainLines = text => String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map((text, i) => ({ page: 0, y: i, text, cells: text.replace(/^\||\|$/g, '').split(/\t|\s*\|\s*/).map(t => ({ text: t.trim() })) }));
const TC = /^\d{1,2}:\d{2}\s*[–—\-~～]\s*\d{1,2}:\d{2}$/;
function sceneTable(lines) {
  const at = lines.findIndex(l => l.cells.length >= 3 && l.cells.some(c => /^(時間|秒數|時間碼)/.test(c.text)) && l.cells.some(c => /^畫面/.test(c.text)));
  if (at < 0) return null;
  const head = lines[at].cells, col = re => head.findIndex(c => re.test(c.text)), rows = [];
  let i = at + 1;
  for (; i < lines.length; i++) {
    const c = lines[i].cells;
    if (c.length === head.length && TC.test(c[0].text)) rows.push(c.map(k => k.text));
    else if (rows.length && head.every(h => h.x != null) && c.length < head.length && c.every(k => k.x > head[0].x + 5 && head.some(h => Math.abs(h.x - k.x) < 4))) c.forEach(k => { rows[rows.length - 1][head.findIndex(h => Math.abs(h.x - k.x) < 4)] += k.text; });
    else if (c.length > 1 && /^:?-{2,}/.test(c[0].text)) continue;
    else break;
  }
  return rows.length < 2 || col(/^(時間|秒數)/) ? null : { at, end: i, rows, seg: col(/段落|章節|場景/), vis: col(/^畫面/), snd: col(/音樂|音效|效果|BGM/i), vo: col(/旁白|口白/), sub: col(/字幕|字卡/) };
}
const grams = t => new Set([...(String(t).match(/[\u4e00-\u9fff]+/g) || []).flatMap(w => [...w].slice(1).map((c, i) => w[i] + c)), ...(String(t).toLowerCase().match(/[a-z]{3,}|\d{4}/g) || [])]);
const alike = (a, b) => { let n = 0; for (const g of a) if (b.has(g)) n++; return n; };

function parseSceneScript(lines, tb, fileName, sourceType, pics, brands, forced) {
  const all = lines.map(l => l.text).join('\n'), brand = detectBrand(`${fileName}\n${all}`, brands, forced), bDef = (brand && brand.defaults) || {};
  // 切成大段（一、二、三…）與幕（第一幕…）
  const secs = [{ title: '', lines: [], acts: [] }];
  lines.forEach((l, i) => {
    if (i >= tb.at && i < tb.end) return;
    const s = secs[secs.length - 1], act = l.cells.length === 1 && l.text.length < 40 && l.text.match(/^第[一二三四五六七八九十\d]+[幕場段][｜|：:\s]\s*(.+)$/);
    if (/^[一二三四五六七八九十]+、/.test(l.text) && l.cells.length === 1 && l.text.length < 40) secs.push({ title: l.text, pos: l, lines: [], acts: [] });
    else if (act) s.acts.push({ title: l.text, pos: l, lines: [] });
    else (s.acts.length ? s.acts[s.acts.length - 1] : s).lines.push(l.text);
  });
  const sec = re => secs.find(s => re.test(s.title)), END = /口號|片尾|最後\s*\d+\s*秒/;
  const acts = secs.flatMap(s => [...s.acts, ...(END.test(s.title) ? [{ ...s, end: true }] : [])]);
  const LABEL = [['visual', /^畫面(安排|內容)?[：:]?$/], ['voice', /^(旁白|口白)[：:]?$/], ['sub', /^(字幕|字卡)[：:]?$/], ['shoot', /^拍攝(方式|指示)[：:]?$/], ['chant', /^(建議)?口號[：:]?$/]];
  for (const a of acts) {
    Object.assign(a, { note: [], visual: [], voice: [], sub: [], shoot: [], chant: [] }); let k = 'note';
    for (const t of a.lines) { const l = LABEL.find(x => x[1].test(t)); if (l) k = l[0]; else a[k === 'chant' && /。$/.test(t) ? 'shoot' : k].push(t.replace(/^[•●○◦▪‧·]\s*/, '')); }
    a.voice = a.voice.map(t => t.replace(/^「|」$/g, ''));
  }
  // 「完整旁白」是定稿，段數對得上就以它為準
  const full = sec(/完整旁白|旁白.*最終|旁白稿/), blocks = [];
  for (const t of full ? full.lines : []) if (/^【.+】$/.test(t)) blocks.push([]); else if (blocks.length) blocks[blocks.length - 1].push(t);
  if (blocks.length === acts.length) acts.forEach((a, i) => { a.voice = blocks[i]; });
  const asSub = /字幕稿/.test(full ? full.lines.join() : '');
  // 圖片歸到所在的幕
  const at = p => p.page * 1e5 + p.y, marks = [...secs, ...secs.flatMap(s => s.acts)].filter(s => s.pos).sort((a, b) => at(a.pos) - at(b.pos));
  for (const p of pics || []) { const o = marks.filter(s => at(s.pos) <= at(p)).pop(), a = o && acts.find(z => z.pos === o.pos); if (a) (a.pics ||= []).push(p); }

  // 分鏡表的列 ↔ 幕：順序不變、每一幕至少一列，取文字最相近的分法
  const R = tb.rows, N = R.length, M = acts.length, own = Array(N).fill(-1);
  if (M && M <= N) {
    const rg = R.map(r => grams(r.slice(1).join('、'))), ag = acts.map(a => grams([a.title, ...a.lines, ...a.voice].join('、')));
    const best = R.map(() => Array(M).fill(-Infinity)), from = R.map(() => Array(M).fill(0));
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const stay = i ? best[i - 1][j] : j ? -Infinity : 0, step = i && j ? best[i - 1][j - 1] : -Infinity;
      best[i][j] = Math.max(stay, step) + alike(rg[i], ag[j]); from[i][j] = step > stay ? j - 1 : j;
    }
    for (let i = N - 1, j = M - 1; i >= 0; j = from[i][j], i--) own[i] = j;
  }
  // 一幕橫跨好幾列時，旁白依各列秒數比例拆開，免得後面的鏡頭看起來沒有旁白
  const len = t => { const [a, b] = t.split(/[–—\-~～]/).map(x => x.trim().split(':').reduce((n, k) => n * 60 + +k, 0)); return Math.max(1, b - a); }, say = R.map(() => []);
  acts.forEach((a, j) => {
    const rs = own.map((o, i) => (o === j ? i : -1)).filter(i => i >= 0); if (!rs.length) return;
    const T = rs.reduce((n, i) => n + len(R[i][0]), 0), C = a.voice.join('').length; let c = 0;
    for (const t of a.voice) { const f = (c + t.length / 2) / C; let x = 0; say[rs.find(i => (x += len(R[i][0]) / T) >= f) ?? rs[rs.length - 1]].push(t); c += t.length; }
  });
  const cell = (r, k) => (k >= 0 ? r[k] || '' : '');
  const look = sec(/主視覺|視覺建議|風格/), li = look ? look.lines.findIndex(t => /畫面.*[：:]$/.test(t)) : -1;
  let card = li < 0 ? [] : look.lines.slice(li + 1); const ce = card.findIndex(t => /。|[：:]/.test(t)); if (ce >= 0) card = card.slice(0, ce);

  const sb = R.map((r, i) => {
    const a = acts[own[i]], k = own.slice(0, i).filter(x => x === own[i]).length, head = a && !k, last = i === N - 1;
    const vis = cell(r, tb.vis), still = /照片|合照|片段|紀錄/.test(vis), make = /動畫|字樣|黑幕|字卡|Logo|喊|拍/i.test(vis);
    const detail = head ? a.visual.map((t, n) => (/^\d+[.、]/.test(t) ? t : '・' + t)).join('\n') : '', voice = [...say[i], ...(head && a.chant.length ? ['（全體喊口號）', ...a.chant] : [])].join('\n');
    return {
      index: i + 1, segment: cell(r, tb.seg) || `段落 ${i + 1}`, timecode: r[0].replace(/\s*[—\-~～]\s*/, '–'), sourceKind: make ? (still || /Logo/i.test(vis) ? 'mixed' : 'graphic') : 'existing_video',
      visual: [vis, detail].filter(Boolean).join('\n'), voiceoverText: cell(r, tb.vo) || voice,
      subtitleText: cell(r, tb.sub) || [head && a.sub.join('\n'), asSub && say[i].join('\n'), last && card.length ? '結尾字卡：\n' + card.join('\n') : ''].filter(Boolean).join('\n'),
      audioCue: cell(r, tb.snd),
      specialNote: [head && a.note.join('\n'), head && a.shoot.join('\n')].filter(Boolean).join('\n'),
      aiPrompt: { firstFrame: '', img2vid: '' }, assets: [], pic: a && (a.pics || [])[k]
    };
  });

  // 素材清單：還沒收到的素材，依文字推測用在哪一鏡
  const list = sec(/素材/), need = (list ? list.lines : []).filter(t => !/進度|\t|[。：:]$/.test(t) && t.length < 60).map(t => t.replace(/^([•●○◦▪‧·☐□]|\[ ?\])\s*/, ''));
  const common = grams('公司照片年活動重要歷年'), shotG = sb.map(s => grams(s.segment + '、' + s.visual)), extra = [];
  for (const t of need) {
    const g = grams(t), yr = t.match(/(20\d\d)\s*[〜~～–—\-]\s*(20\d\d)/), a = { role: 'missing', tag: '待收集', label: t, path: '', timeRange: '', note: '', inferred: true };
    const sc = shotG.map(x => [...g].filter(w => x.has(w)).reduce((n, w) => n + (common.has(w) ? .5 : 1), 0) + (yr && /歷年/.test([...x].join()) ? 1 : 0)), top = Math.max(0, ...sc);
    if (top >= 1.5) sb[sc.indexOf(top)].assets.push(a); else extra.push(a);
  }

  const event = /尾牙|春酒|週年|周年|年會|婚禮|畢業/.test(all) && !/投放|買量|廣告/.test(all), NA = { value: '不需要（內部活動影片，非廣告）', source: 'brand_preset', note: '依工單內容推測，請確認' };
  const gd = buildGenericDelivery(all.replace(/\t/g, ' '), bDef), f = makeField, ratio = (all.match(/(?:橫式|直式|方形)?\s*(?:16[:：]9|9[:：]16|1[:：]1|4[:：]5)/) || [''])[0].trim();
  const delivery = { ...gd };
  if (gd.specs.source !== 'workorder') delivery.specs = f(ratio, bDef.specs);
  if (event) for (const k of ['rating', 'copyright', 'frame', 'cta', 'resizeRule']) if (gd[k].source === 'missing') delivery[k] = { ...NA };
  const logo = need.find(t => /logo/i.test(t)), lastVis = cell(R[N - 1], tb.vis);
  if (logo && gd.logo.source === 'missing') delivery.logo = f(`${logo}（待收集）`);
  if (gd.endcard.source === 'missing' && /logo|定格|結尾/i.test(lastVis)) delivery.endcard = f([lastVis, card.length ? '字卡：' + card.join(' / ') : ''].filter(Boolean).join('\n'));

  const jobs = secs.filter(s => /分配|分工/.test(s.title)).flatMap(s => s.lines).filter(t => t.includes('\t') && !/^工作項目/.test(t)).map(t => t.split('\t')), rec = jobs.find(j => /旁白|配音/.test(j[0]));
  const ti = secs[0].lines.findIndex(t => /^《.+》$/.test(t)), name = ti >= 0 ? secs[0].lines[ti].slice(1, -1) : path.basename(fileName || '', path.extname(fileName || '')) || '貼上文字工單', tag = ti >= 0 && (secs[0].lines[ti + 1] || '').length < 40 ? secs[0].lines[ti + 1] || '' : '';
  const mi = secs[0].lines.findIndex(t => /(核心情緒|主軸|目標|調性)[：:]$/.test(t)), mood = []; if (mi >= 0) for (const t of secs[0].lines.slice(mi + 1)) { if (!/^[^，]{1,6}[：:]/.test(t)) break; mood.push(t); }
  const alerts = [...extractComplianceAlerts(all.replace(/^【.+】$/gm, ''), ''), ...lines.filter(l => /應該說.*(而不是|不要)|重要細節/.test(l.text)).map(l => ({ level: 'critical', category: '文案', text: l.text }))];
  const rule = look ? look.lines.slice(0, li < 0 ? undefined : li) : [], dur = (all.match(/(?:預計)?片長[：:\s]*((?:約\s*)?\d+\s*分(?:\s*\d+\s*秒)?|(?:約\s*)?\d+\s*秒)/) || [])[1] || '';
  return {
    schemaVersion: '1.0',
    meta: {
      batchTitle: path.basename(fileName || '', path.extname(fileName || '')) || name, sourceFile: fileName || '手動貼上文字', sourceType, parserMode: 'rule', convertedAt: new Date().toISOString(), brandId: brand ? brand.id : 'unknown',
      gameName: brand ? brand.displayName : '未標註', marketLanguage: brand ? brand.market : '繁體中文', campaign: '', dueDate: '', lang: brand || /[\u3040-\u30ff]{2}/.test(all) ? '' : '繁中', sharedNotes: [...mood, ...rule, ...jobs.map(j => `工作分配｜${j.join('：')}`)],
      warnings: M ? ['各幕的旁白分段、畫面細節和參考圖，是依內容推測對應到分鏡表，請核對。'] : []
    },
    videos: [{
      id: 'v1', code: '', title: name, priority: '一般', productionType: event ? '活動影片' : inferProductionType(all), duration: dur || '未標註', summary: tag,
      audioSubtitle: {
        needsVoiceover: sb.some(s => s.voiceoverText) ? 'yes' : 'tbd', voiceoverDetail: rec ? rec.join('：') : '', needsSubtitle: sb.some(s => s.subtitleText) || /字幕/.test(all) ? 'yes' : 'tbd', subtitleDetail: asSub ? '工單註明旁白稿可直接當字幕稿' : '',
        bgmSfxNote: ''
      },
      storyboard: sb, assetsSummary: buildAssetsSummaryFromStoryboard(sb, extra), delivery, localizeTable: [], specialRequirements: [], complianceAlerts: alerts, notes: []
    }]
  };
}

function parseFreeformText(text, fileName, sourceType, brands, forcedBrandId, extraWarning) {
  const brand = detectBrand(`${fileName}\n${text}`, brands, forcedBrandId);
  const bDef = (brand && brand.defaults) || {};
  const storyboard = parseTextLinesToStoryboard(text);
  const allPaths = extractPathsFromText(text).map(p => ({
    role: 'primary',
    tag: inferAssetTag(p, '', 'primary'),
    label: shortenPathLabel(p),
    path: p,
    timeRange: '',
    note: ''
  }));
  const assetsSummary = buildAssetsSummaryFromStoryboard(storyboard, allPaths);
  const head = re => { const m = String(text || '').match(new RegExp('^[#>*\\-\\s]*(?:' + re + ')\\**\\s*[：:]\\s*\\**(.+?)\\**\\s*$', 'm')); return m && !/^(待確認|無|—|-)$/.test(m[1].trim()) ? m[1].trim() : ''; };
  const title = head('影片標題|標題|片名|工單名稱|影片名稱') || (fileName ? path.basename(fileName, path.extname(fileName)) : '貼上文字工單');
  const code = head('影片編號'), length = head('片長|影片長度|成片秒數'), summary = head('摘要|影片摘要'), client = head('客戶(?:名稱)?'), game = head('遊戲名稱|產品名稱');
  const notes = String(text || '').split(/\r?\n/).map(l => l.replace(/^[#>*\-\s]+|\*\*/g, '').trim()).filter(l => /^(備註|聯絡[^：:]{0,6}|窗口|聯繫[^：:]{0,6})\s*[：:]\s*(?!待確認\s*$)\S/.test(l));
  const warnings = [
    '此工單屬於自由文字或非制式排版，規則解析已盡力切分段落；請用編輯功能調整。'
  ];
  if (extraWarning) warnings.unshift(extraWarning);
  if (storyboard.shifted) warnings.unshift('原文的鏡號有重複或沒有全部標號，畫面上的鏡號是照順序排的，請對照原文。');
  if (storyboard.clash?.length) warnings.unshift(`第 ${[...new Set(storyboard.clash)].join('、')} 鏡的鏡號出現兩次而且內容不同，後面那行沒有放進分鏡，列在待確認。`);
  if (storyboard.same?.length) warnings.unshift(`有 ${storyboard.same.length} 行疑似重複（和第 ${[...new Set(storyboard.same)].join('、')} 鏡完全相同），只算一次。`);
  if (storyboard.gaps?.length) warnings.unshift(`工單的鏡號有跳號：第 ${storyboard.gaps.join('、')} 鏡沒有讀到內容，先留空白鏡，請對照原文。`);

  return {
    schemaVersion: '1.0',
    meta: {
      batchTitle: title,
      project: head('專案(?:名稱)?'),
      sourceFile: fileName || '手動貼上文字',
      sourceType: sourceType || 'text',
      parserMode: 'rule',
      convertedAt: new Date().toISOString(),
      brandId: brand ? brand.id : 'unknown',
      gameName: brand ? brand.displayName : game || '未標註',
      marketLanguage: brand ? brand.market : '繁體中文',
      campaign: '',
      dueDate: '',
      sharedNotes: client ? ['客戶：' + client] : [],
      rejected: storyboard.rejected || [],
      warnings
    },
    videos: [
      {
        id: 'v1',
        code: code || 'V01',
        title,
        priority: '一般',
        productionType: inferProductionType(text),
        duration: length || (text.match(/(?:約?\s*\d+(?:[～~\-–]\d+)?\s*秒)/) || [])[0] || '未標註',
        summary: summary || String(text || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 2).join('｜').slice(0, 180),
        audioSubtitle: analyzeAudioSubtitle(text, storyboard, ''),
        storyboard,
        assetsSummary,
        delivery: buildGenericDelivery(text, bDef),
        localizeTable: [],
        specialRequirements: [],
        complianceAlerts: extractComplianceAlerts(text, ''),
        notes
      }
    ]
  };
}

/**
 * Apply or re-apply a brand preset onto an existing unified WorkOrder JSON.
 */
function applyBrandPresetToWorkOrder(doc, brandId, brands) {
  const brand = brands.find(b => b.id === brandId) || null;
  const bDef = (brand && brand.defaults) || {};
  doc.meta.brandId = brand ? brand.id : 'unknown';
  if (brand && (!doc.meta.gameName || doc.meta.gameName === '未標註')) {
    doc.meta.gameName = brand.displayName;
  }

  for (const v of doc.videos || []) {
    if (!v.delivery) continue;
    const keys = ['specs', 'resizeRule', 'rating', 'copyright', 'logo', 'endcard', 'frame', 'cta', 'namingRule'];
    for (const k of keys) {
      const f = v.delivery[k];
      if (!f || !['workorder', 'confirmed'].includes(f.source)) {
        const hint = k === 'copyright' ? bDef.copyrightMissingHint : '';
        v.delivery[k] = makeField('', bDef[k] || '', hint);
      }
    }
  }
  return doc;
}




/* ---- 「RE 說明」型 Excel：需求1／需求2 ＋ 時間點表（日化 PV、繁化＋Resize 商店影片） ---- */
function isReXlsx(x) {
  return (x.sheets || []).some(sh => {
    const a = (sh.rows || []).map(r => (r.cells.A || '').trim());
    return a.some(t => /^需求\s*\d+\s*[-－–]/.test(t)) && a.some(t => /^需求時間|^簡體影片參考|^檔案位置/.test(t));
  });
}
function parseReXlsx(x, fileName, brands, forced) {
  const sheet = x.sheets[0], rows = sheet.rows || [], P2 = n => String(n).padStart(2, '0');
  const brand = detectBrand(fileName + '\n' + x.rawText, brands, forced), bDef = (brand && brand.defaults) || {};
  const mmss = t => { const d = String(t).replace(/\D/g, '').padStart(4, '0'); return d.slice(0, -2) + ':' + d.slice(-2); };
  const toSec = t => { const [m, s] = t.split(':').map(Number); return m * 60 + s; };
  const fromSec = n => P2(Math.floor(n / 60)) + ':' + P2(Math.floor(n % 60));
  const dayFmt = f => { const t = Number(f) * 86400; return Number.isFinite(t) ? P2(Math.floor(t / 60)) + ':' + (t % 60).toFixed(1).padStart(4, '0') : ''; };
  const cell = (r, c) => ((r.cells[c] || '') + '').trim();
  const A = r => cell(r, 'A');
  const title = A(rows[0] || { cells: {} }) || path.basename(fileName, path.extname(fileName));
  const toJa = /日化|日版|日文/.test(title + fileName);
  const needs = rows.filter(r => /^需求\s*\d+\s*[-－–]/.test(A(r))).map(r => ({ label: A(r), text: cell(r, 'B') }));
  const lines = needs.flatMap(n => n.text.split('\n').map(l => l.trim()).filter(Boolean));
  const num = l => l.replace(/^[（(]\d+[）)]\s*/, '');
  const dueRow = rows.find(r => /^需求時間/.test(A(r))), serial = dueRow && cell(dueRow, 'B');
  let due = ''; if (/^\d{5}(\.\d+)?$/.test(serial || '')) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(+serial) * 86400000); due = d.getUTCFullYear() + '-' + P2(d.getUTCMonth() + 1) + '-' + P2(d.getUTCDate()); }

  // 素材：參考片、檔案位置、影片圖
  const assets = [], seen = new Set(), addAsset = (tag, label, p, note) => { const k = (p || label).toLowerCase(); if (!k || seen.has(k)) return; seen.add(k); assets.push({ role: 'reference', tag, label: label || '', path: p || '', timeRange: '', note: note || '', usedInDefault: '全片共用 / 參考' }); };
  for (const r of rows) {
    const a = A(r), b = cell(r, 'B');
    if (/^(簡體影片參考|檔案位置|過往.*參考)/.test(a) && b) { const ps = extractPathsFromText(b); addAsset(a, ps.length ? '' : b, ps[0] || '', ''); if (ps.length) { const lbl = b.replace(ps[0], '').replace(/[（()）\s]+$/g, '').replace(/[（(]\s*$/, '').trim(); if (lbl) assets[assets.length - 1].label = lbl; } }
  }
  for (const n of needs) for (const p of extractPathsFromText(n.text)) addAsset(/影片圖/.test(n.text) ? '影片圖' : '需求附件', '', p);

  // 時間點表
  const hi = rows.findIndex(r => /^時間點/.test(A(r)));
  const items = [], notes = [], loc = [];
  const uiCols = rows.slice(Math.max(0, hi - 1), hi + 1).some(r => /UI、背景文字/.test(cell(r, 'D') + cell(r, 'B') + A(r))) && !toJa;
  if (hi >= 0) for (const r of rows.slice(hi + 1)) {
    const a = A(r);
    if (/^\d{3,4}(\s*[、,，]\s*\d{3,4})*$/.test(a)) {
      const tc = a.split(/[、,，]/).map(mmss).join('、');
      const cs = ['B', 'C', 'D', 'E', 'F'].map(c => [c, cell(r, c)]).filter(c => c[1]);
      if (toJa) {
        const pairs = []; for (const [, t] of cs) { const m = t.split(/\n\s*↓\s*\n/); if (m.length >= 2) pairs.push([m[0].trim(), m.slice(1).join(' ').trim()]); else notes.push(tc + '　' + t.replace(/\n/g, ' ')); }
        if (pairs.length) { items.push({ sec: toSec(tc.split('、')[0]), tc, kind: '文字日化', visual: pairs.map(p => p[0] + ' → ' + p[1]).join('\n'), text: pairs.map(p => p[1]).join('\n') }); for (const p of pairs) loc.push({ source: p[0], target: p[1], note: tc }); }
      } else if (cell(r, 'B')) items.push({ sec: toSec(tc.split('、')[0]), tc, kind: '字幕', visual: '', text: cell(r, 'B') });
    }
    if (uiCols) { // 右側「UI、背景文字」：C 欄是秒數、E 欄是內容
      const sec = cell(r, 'C'), t = cell(r, 'E');
      if (/^\d{1,4}$/.test(sec) && t && !/[：:]$|拔掉|即可/.test(t)) items.push({ sec: +sec, tc: fromSec(+sec), kind: 'UI / 背景文字', visual: '', text: t });
      else if (t && !/^內容$/.test(t)) { const p = extractPathsFromText(cell(r, 'F'))[0]; notes.push(t + (cell(r, 'F') ? '　' + cell(r, 'F') : '')); if (p) addAsset(t.replace(/[：:]$/, ''), '', p); }
    }
  }
  items.sort((p, q) => p.sec - q.sec);
  const blank = { sourceKind: 'existing_video', voiceoverText: '', audioCue: '', specialNote: '', aiPrompt: { firstFrame: '', img2vid: '' }, assets: [] };
  const storyboard = items.map((it, i) => ({ ...blank, index: i + 1, segment: it.kind, timecode: it.tc, visual: it.visual || '', subtitleText: it.text }));

  // 第二張工作表：簡體原文 ／ 繁體中文 對照
  for (const sh of x.sheets.slice(1)) {
    const hr = sh.rows.findIndex(r => /簡體原文/.test(cell(r, 'D')));
    if (hr < 0) continue;
    for (const r of sh.rows.slice(hr + 1)) if (cell(r, 'D') || cell(r, 'E')) loc.push({ source: cell(r, 'D'), target: cell(r, 'E'), note: [dayFmt(cell(r, 'B')), dayFmt(cell(r, 'C'))].filter(Boolean).join(' – ') });
  }

  const find = re => (lines.find(l => re.test(l)) || '');
  const sizes = [...new Set((needs.map(n => n.text).join(' ').match(/\d{3,4}\s*[*×xX]\s*\d{3,4}/g) || []).map(z => z.replace(/\s/g, '').replace(/[*xX]/, '×')))];
  const resize = find(/RESE?IZE|Resize|resize/i);
  const game = brand ? brand.displayName : ((x.rawText.match(/原廠美術素材\\\d+_([^\\\n]+)/) || [])[1] || '未標註遊戲');
  const specialReqs = [...lines.map(num), ...notes];
  return {
    schemaVersion: '1.0',
    meta: { batchTitle: path.basename(fileName, path.extname(fileName)), sourceFile: fileName, sourceType: 'xlsx', parserMode: 'rule', convertedAt: new Date().toISOString(), brandId: brand ? brand.id : 'unknown', gameName: game, marketLanguage: toJa ? '日文' : '繁體中文', campaign: '', dueDate: due, lang: toJa ? '日文' : '繁中', sharedNotes: [],
      warnings: [brand ? '' : '未自動偵測到已知遊戲品牌，缺少的交付項目已標為「待確認」。', '這是「RE 說明」格式：每個時間點會列成一鏡，文字對照另列在「' + (toJa ? '簡日' : '簡繁') + '對照」頁。'].filter(Boolean) },
    videos: [{
      id: 'v1', code: (path.basename(fileName).match(/^\d{6}/) || [''])[0], title, priority: '一般', productionType: toJa ? '影片日化（簡中→日文）' : '影片繁化＋Resize', duration: '未標註',
      summary: needs.map(n => n.label + '：' + n.text.split('\n')[0].replace(/^[（(]\d+[）)]\s*/, '')).join('；'),
      audioSubtitle: { needsVoiceover: 'tbd', voiceoverDetail: '', needsSubtitle: toJa ? 'localize_replace' : 'yes', subtitleDetail: toJa ? find(/日化|字幕/) : find(/繁化/), bgmSfxNote: '' },
      storyboard, assetsSummary: buildAssetsSummaryFromStoryboard(storyboard, assets),
      delivery: {
        specs: makeField(sizes.join('、'), bDef.specs), resizeRule: makeField(resize ? num(resize).replace(/[：:]\s*$/, '') : '', bDef.resizeRule), rating: makeField('', bDef.rating), copyright: makeField('', bDef.copyright, bDef.copyrightMissingHint),
        logo: makeField(num(find(/LOGO/i)), bDef.logo), endcard: makeField(num(find(/尾卡/)), bDef.endcard), frame: makeField('', bDef.frame), cta: makeField('', bDef.cta),
        giftCodes: [], dueDate: makeField(due, '', '工單沒寫交期，請確認'), namingRule: makeField('', bDef.namingRule)
      },
      localizeTable: loc, localizeTitle: loc.length ? (toJa ? '簡日對照' : '簡繁對照') : '', localizeCols: toJa ? ['簡體原文', '日文'] : ['簡體原文', '繁體中文'],
      specialRequirements: specialReqs, complianceAlerts: [], notes: []
    }]
  };
}

/* ---- 「五章工單」型 PDF：每鏡一塊（SC01 標題＋時間碼），左欄是參考圖、右欄是欄位；另有素材清單與交付規格表 ---- */
const SPEC_HEAD = /^(SC\s*\d{1,2})\s+(.+?)\t(\d{1,2}:\d{2})\s*[‒–—\-~～]\s*(\d{1,2}:\d{2})\s*[·・]\s*(.*)$/;
const SPEC_LABEL = /^(段落|畫面內容|特別注意|旁白(?:\s*\/\s*訪談\s*\/\s*致詞)?|字幕\s*[\/∕]\s*字卡|音效\s*[\/∕]\s*BGM|本鏡素材|這鏡用的素材)(?:\s*[：:]\s*|\t|$)(.*)$/;
const SPEC_DL = { 交付日期: 'dueDate', 分級標章: 'rating', '版權 CR': 'copyright', 輸出尺寸: 'specs', LOGO: 'logo', 尾卡: 'endcard', 影片框: 'frame', Resize: 'resizeRule', CTA: 'cta', 檔名規則: 'namingRule' };
const isSpecSheet = lines => lines.filter(l => SPEC_HEAD.test(l.text)).length >= 2 && lines.some(l => /畫面內容/.test(l.text));
// PDF 自動換行的句子接回去；新的時間段落另起一行
function specJoin(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (/^\d{1,2}:\d{2}/.test(b) || (/[。」]$/.test(a) && /^(旁白|訪談|致詞|全體|備選)/.test(b))) return a + '\n' + b;
  return a + (/[A-Za-z0-9,.!?]$/.test(a) && /^[A-Za-z0-9]/.test(b) ? ' ' : '') + b;
}
// 同一欄往下的接續行
function specMore(lines, i, x) {
  let out = '';
  for (let j = i + 1, y = lines[i].y; j < lines.length; j++) {
    const l = lines[j];
    if (l.page !== lines[i].page || l.cells.length !== 1 || Math.abs(l.x - x) > 3 || l.y - y > l.size * 2.6) break;
    out = specJoin(out, l.text); y = l.y;
  }
  return out;
}
// 「欄名　內容」的值（同一行可能有兩組）
function specValue(lines, key) {
  for (let i = 0; i < lines.length; i++) {
    const c = lines[i].cells, k = c.findIndex(x => x.text === key);
    if (k >= 0 && c[k + 1]) return specJoin(c[k + 1].text, specMore(lines, i, c[k + 1].x));
  }
  // 欄名自己一行、內容在下面
  const i = lines.findIndex(l => l.text === key), n = lines[i + 1];
  return i >= 0 && n && n.cells.length === 1 && n.text.length > 20 ? specJoin(n.text, specMore(lines, i + 1, n.x)) : '';
}
function specAssets(lines) {
  const map = new Map();
  lines.forEach((l, i) => {
    const c = l.cells;
    if (c.length < 5 || !/^A\d{2}$/.test(c[0].text)) return;
    const t = c.findIndex(x => /^\d{1,2}:\d{2}\s*[‒–—\-~～]/.test(x.text));
    if (t < 2) return;
    let label = c[1].text, tag = c.slice(2, t).map(x => x.text).join(' ');
    for (let j = i + 1; j < lines.length && lines[j].page === l.page && lines[j].y - l.y < l.size * 4; j++) {
      const m = lines[j].cells;
      if (/^A\d{2}$/.test(m[0].text) || m.length > 2 || m[0].x < c[1].x - 3) break;
      for (const x of m) if (Math.abs(x.x - c[1].x) < 4) label = specJoin(label, x.text); else if (c[2] && Math.abs(x.x - c[2].x) < 4) tag = specJoin(tag, x.text);
    }
    const status = c[c.length - 1].text, p = c.slice(t + 1, -1).map(x => x.text).find(x => /[\\/]|\.\w{2,4}$/.test(x)) || '';
    map.set(c[0].text, { assetId: c[0].text, role: p || /已取得/.test(status) ? 'primary' : 'missing', tag: tag || status, label, path: p, timeRange: c[t].text.replace(/\s*[‒—\-~～]\s*/, '–'), note: status });
  });
  return map;
}
function specDelivery(lines, bDef) {
  const out = {};
  lines.forEach((l, i) => {
    const c = l.cells, k = SPEC_DL[c[0].text];
    if (!k || c.length < 3 || !/^(工單指定|自動帶入|工單沒寫|已確認|-)$/.test(c[2].text)) return;
    let value = c[1].text;
    for (let j = i + 1; j < lines.length && lines[j].page === l.page && lines[j].y - l.y < l.size * 4; j++) {
      const m = lines[j].cells;
      if (SPEC_DL[m[0].text] || m[0].x < c[1].x - 3) break;
      for (const x of m) if (Math.abs(x.x - c[1].x) < 4) value = specJoin(value, x.text);
    }
    if (c[2].text === '工單沒寫') out[k] = { value: '', source: 'missing', note: '工單寫：' + value };
    else if (k === 'dueDate') {
      const d = value.match(/(20\d\d)\s*[\/.\-年]\s*(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/);
      out[k] = d ? { value: `${d[1]}-${d[2].padStart(2, '0')}-${d[3].padStart(2, '0')}`, source: 'workorder', note: '工單寫：' + value } : { value: '', source: 'missing', note: '工單寫：' + value };
    } else out[k] = { value, source: c[2].text === '自動帶入' ? 'brand_preset' : 'workorder', note: '' };
  });
  const base = buildGenericDelivery('', bDef);
  return { ...base, ...out };
}
function specAlerts(lines) {
  const out = [];
  lines.forEach((l, i) => {
    const m = l.cells.length === 2 && l.cells[0].text.match(/^提醒\s*[-－–]\s*(.+)$/);
    if (m) out.push({ level: 'warning', category: m[1], text: specJoin(l.cells[1].text, specMore(lines, i, l.cells[1].x)) });
  });
  const head = lines.findIndex(l => l.text === '類別\t內容');
  for (let j = head + 1; head >= 0 && j < lines.length && lines[j].page === lines[head].page; j++) {
    const c = lines[j].cells;
    if (c.length === 2 && c[0].text.length <= 6) out.push({ level: 'warning', category: c[0].text, text: c[1].text });
    else if (c.length === 1 && out.length && c[0].x > lines[head].x + 20) out[out.length - 1].text = specJoin(out[out.length - 1].text, c[0].text);
    else break;
  }
  return out;
}
function parseSpecSheet(x, fileName, brands, forced) {
  const lines = x.lines, brand = detectBrand(`${fileName}\n${x.rawText}`, brands, forced), bDef = (brand && brand.defaults) || {};
  const assets = specAssets(lines);
  const heads = lines.map((l, i) => (SPEC_HEAD.test(l.text) ? i : -1)).filter(i => i >= 0);
  const sb = heads.map((h, n) => {
    const head = lines[h], [, no, title, from, to, rest] = head.text.match(SPEC_HEAD);
    const pic = (x.pics || []).filter(p => p.page === head.page && p.y > head.y - 5 && p.y < head.y + 120).sort((a, b) => a.y - b.y)[0];
    const first = lines.slice(h + 1, h + 4).find(l => l.cells.some(c => SPEC_LABEL.test(c.text)));
    const col = pic ? pic.x + pic.w - 2 : first ? first.cells.find(c => SPEC_LABEL.test(c.text)).x - 2 : 0;
    const f = {}; let key = '';
    for (let j = h + 1; j < lines.length && lines[j].page === head.page && !SPEC_HEAD.test(lines[j].text); j++) {
      const l = lines[j], cells = l.cells.filter(c => c.x >= col), left = l.cells[0].x < col;
      if (key === '素材' && (left || !cells.length)) break; // 素材是每一鏡的最後一欄
      if (!cells.length) continue;
      if (left && /^\d+(\s*\/\s*\d+)?$/.test(cells[cells.length - 1].text)) break; // 頁尾頁碼
      const t = cells.map(c => c.text).join('\t'), m = t.match(SPEC_LABEL);
      if (m) key = /素材$/.test(m[1]) ? '素材' : m[1].startsWith('旁白') ? '旁白' : m[1].startsWith('字幕') ? '字幕' : m[1].startsWith('音效') ? '音效' : m[1];
      if (key) f[key] = specJoin(f[key], (m ? m[2] : t).replace(/\t/g, ' '));
    }
    const [seg, type = ''] = (f['段落'] || '').split(/素材類型\s*[：:]/), kindText = type || rest;
    const kind = /混合|實拍|拍攝/.test(kindText) ? 'mixed' : /既有/.test(kindText) ? 'existing_video' : /AI/i.test(kindText) ? 'ai' : /尾卡/.test(kindText) ? 'endcard' : /字卡/.test(kindText) ? 'graphic' : 'tbd';
    const ids = [...new Set((f['素材'] || '').match(/A\d{2}/g) || [])];
    return {
      index: n + 1, segment: [`${no.replace(/\s/g, '')} ${title}`, seg.trim()].filter(Boolean).join('｜'), timecode: `${from}–${to}`, sourceKind: kind,
      visual: [f['畫面內容'], type && '素材類型：' + type.trim()].filter(Boolean).join('\n'), voiceoverText: (f['旁白'] || '').replace(/^旁白\s*[：:]\s*/, ''), subtitleText: (f['字幕'] || '').replace(/^字幕\s*[：:]\s*/, ''), audioCue: f['音效'] || '', specialNote: f['特別注意'] || '',
      aiPrompt: { firstFrame: '', img2vid: '' },
      assets: ids.map(id => { const a = assets.get(id); return a ? { ...a } : { assetId: id, role: 'missing', tag: '待收集', label: (f['素材'].match(new RegExp(id + '\\s*([^、（(]+)')) || [])[1] || id, path: '', timeRange: '', note: '' }; }),
      pic
    };
  });
  const base = path.basename(fileName || '', path.extname(fileName || ''));
  const title = specValue(lines, '標題') || base, length = specValue(lines, '片長'), prio = specValue(lines, '優先順序');
  const used = new Set(sb.flatMap(s => s.assets.map(a => a.assetId)));
  const delivery = specDelivery(lines, bDef), due = delivery.dueDate.note;
  return {
    schemaVersion: '1.0',
    meta: {
      batchTitle: title, sourceFile: fileName, sourceType: 'pdf', parserMode: 'rule', convertedAt: new Date().toISOString(), brandId: brand ? brand.id : 'unknown',
      gameName: brand ? brand.displayName : '未標註', marketLanguage: brand ? brand.market : '繁體中文', campaign: '', dueDate: '', lang: '繁中', sharedNotes: [],
      warnings: ['依「五章工單」版型判讀（分鏡、素材清單、交付規格表），PDF 換行處可能有誤，請對照原檔。', ...(/待確認/.test(due) ? ['交付日期在工單上仍註明待確認。' + due] : [])]
    },
    videos: [{
      id: 'v1', code: specValue(lines, '影片編號').split(/[（(]/)[0].trim(), title, priority: /^(高|急|一般|低)/.test(prio) ? prio.split(/\s/)[0] : '一般',
      productionType: specValue(lines, '製作類型') || '待確認', duration: (length.match(/(?:約\s*)?\d+\s*分鐘?(?:\s*\d+\s*秒)?|(?:約\s*)?\d+\s*秒/) || [length || '未標註'])[0], summary: specValue(lines, '摘要'),
      audioSubtitle: {
        needsVoiceover: sb.some(s => s.voiceoverText) ? 'yes' : 'tbd', voiceoverDetail: specValue(lines, '旁白錄製說明'),
        needsSubtitle: sb.some(s => s.subtitleText) ? 'yes' : 'tbd', subtitleDetail: specValue(lines, '字幕說明'), bgmSfxNote: specValue(lines, '整體配樂')
      },
      storyboard: sb, assetsSummary: buildAssetsSummaryFromStoryboard(sb, [...assets.values()].filter(a => !used.has(a.assetId))), delivery, localizeTable: [],
      specialRequirements: [specValue(lines, '特殊需求')].filter(Boolean), complianceAlerts: specAlerts(lines), notes: [specValue(lines, '備註')].filter(Boolean)
    }]
  };
}

async function parseInput({ bytes, text, fileName, brands, forced = 'auto' }) {
  const ext = path.extname(fileName).toLowerCase();
  const str = () => (text != null ? text : Extract.decodeText(bytes));
  let x, doc;
  if (ext === '.xlsx') { x = await Extract.xlsx(bytes); doc = isReXlsx(x) ? parseReXlsx(x, fileName, brands, forced) : parseStructuredXlsx(x, fileName, brands, forced); }
  else if (ext === '.pptx') { x = await Extract.pptx(bytes); doc = parsePptxWorkOrder(x, fileName, brands, forced); }
  else if (ext === '.docx') { x = await Extract.docx(bytes); doc = parseDocxWorkOrder(x, fileName, brands, forced); }
  else if (ext === '.pdf') { x = await Extract.pdf(bytes); const t = !isSpecSheet(x.lines) && sceneTable(x.lines); doc = isSpecSheet(x.lines) ? parseSpecSheet(x, fileName, brands, forced) : t ? parseSceneScript(x.lines, t, fileName, 'pdf', x.pics, brands, forced) : parseFreeformText(x.rawText.replace(/\t/g, ' | '), fileName, 'pdf', brands, forced, x.warning); }
  else if (ext === '.html' || ext === '.htm') { const h = str(); doc = parseHtmlWorkOrder(h, fileName, brands, forced); }
  else if (['.txt', '.md', ''].includes(ext)) { const l = plainLines(str()), t = sceneTable(l); doc = t ? parseSceneScript(l, t, fileName, 'text', [], brands, forced) : parseFreeformText(str(), fileName, 'text', brands, forced); }
  else throw new Error('不支援 ' + ext + ' 檔');
  const isHtml = ext === '.html' || ext === '.htm';
  const rejected = doc.meta.rejected || [];
  delete doc.meta.rejected;
  // 每一鏡是從哪幾行讀來的：只給匯入前預覽對照，不存進工單（要在比對「沒判讀到」之前拿掉）
  const sources = doc.videos.map(v => v.storyboard.map(s => s.src || ''));
  for (const v of doc.videos) for (const s of v.storyboard) delete s.src;
  const left = unread(doc, x ? x.rawText : isHtml ? (isSectionHtml(wrapSections(str())) ? sectionRaw(wrapSections(str())) : Extract.stripHtml(str())) : str());
  // 沒放進分鏡的行一定要列出來，不能因為字詞在別處出現過就當成讀到了
  doc.meta.unparsed = [...new Set([...rejected.map(t => t.slice(0, 200)), ...left.filter(t => !rejected.some(r => norm(r).includes(norm(t))))])].slice(0, 80);
  return { doc, sources };
}
// 原文裡有、但轉出來的工單任何欄位都找不到的行：保留下來給使用者核對，不默默丟掉
const norm = t => String(t).toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const HEAD = /^(鏡號|鏡頭|秒數|時間碼?|畫面|旁白|口白|配音|字幕|字卡|音效|音樂|備註|段落|素材|說明|項目|內容)/;
// 一行拆開放進好幾個欄位時（鏡號、時間、畫面、旁白…），每一段都找得到才算讀到
function placed(c, hay) {
  const body = c.replace(SHOT_NO, ' ').replace(TIME_ANY, ' ').replace(/^[\s：:.、,，\-–—]+/, '');
  const x = splitLabels(body);
  // 沒有鏡號、時間，也沒有「旁白：」這類標籤的整句，不用拆開比對
  if (body === c && !(x.vis || x.vo || x.sub || x.snd || x.note)) return false;
  const parts = Object.values(x).flatMap(v => v.split('\n')).map(norm).filter(Boolean);
  return parts.length > 0 && parts.every(p => hay.includes(p));
}
function unread(doc, raw) {
  const all = [];
  JSON.stringify(doc, (k, v) => { if (typeof v === 'string' && k !== 'image') all.push(v); return ['pic', 'summary', 'audioSubtitle'].includes(k) ? undefined : v; });
  const hay = norm(all.join('\n')), out = [];
  for (let line of String(raw || '').split(/\r?\n/)) {
    line = line.trim().replace(/^R\d+:\s*/, '');
    if (!line || /^(===|\[表格\]|\[備忘稿\])/.test(line) || /^圖片清單\s*[：:]?$|^圖片\s*[：:]\s*待確認/.test(line)) continue;
    const miss = line.split(/\t|\s\|\s|\||｜/).map(c => c.replace(/^\s*\[[A-Z]+\]\s*/, '').trim()).filter(c => {
      if ((c.length <= 8 && HEAD.test(c)) || (c.length <= 10 && colKind(c))) return false;
      c = c.replace(/^(?:(?:鏡|分鏡|Shot|Scene)\s*\d+[：:.、\s]+)?\d+(?::\d+)?\s*[–\-~～]\s*\d+(?::\d+)?\s*(?:s|秒)?[：:\s]*/i, ''); // 時間碼另存欄位
      const n = norm(c.replace(/^[^：:]{1,10}[：:]/, ''));
      return n.length >= 4 && !hay.includes(n) && !hay.includes(norm(c)) && !placed(c, hay);
    });
    // 有鏡號或時間碼的行整行列出，畫面上寫的原因才對得上原文
    if (miss.length) { const t = (SHOT_NO.test(line) || TIME_ANY.test(line) ? line : miss.join('｜')).slice(0, 200); if (!out.includes(t)) out.push(t); }
    if (out.length >= 80) break;
  }
  return out;
}
// 給「待確認」清單用：這行寫了第幾鏡、有沒有時間碼、扣掉這兩樣後剩哪些內容
function readLine(t) {
  const text = String(t).replace(/^(?:#{1,6}\s+|[-*•・|｜]\s*)/, '').replace(/\*\*/g, '');
  const cells = text.split(/\t|\s*[|｜]\s*/).map(c => c.trim()).filter(Boolean);
  const label = text.match(SHOT_NO), time = TIME_ANY.test(text);
  const no = label ? toNum(label[1] || label[2]) : cells.length > 2 && /^0*\d{1,3}$/.test(cells[0]) ? +cells.shift() : 0;
  const parts = cells.flatMap(c => Object.values(splitLabels(c.replace(SHOT_NO, ' ').replace(TIME_ANY, ' ').replace(/^[\s：:.、,，\-–—]+/, ''))).flatMap(v => v.split('\n'))).map(norm).filter(Boolean);
  return { no, time, parts };
}
return { readLine, parseInput, applyBrand: applyBrandPresetToWorkOrder, buildAssets: buildAssetsSummaryFromStoryboard };
})();
