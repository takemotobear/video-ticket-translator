/* 虛構範例：公開網站上只放這份，不含任何真實專案資料 */
// 可下載的範例匯入檔：和內建範例同一支影片，寫成一般人打工單的文字格式
function sampleText() {
  const v = SAMPLE.videos[0], d = v.delivery, cell = t => String(t || '').replace(/\s*\n\s*/g, ' ');
  return [v.title, '交付日期：' + d.dueDate.value, '影片規格：' + d.specs.value, 'Resize：' + d.resizeRule.value, 'LOGO：' + d.logo.value, '尾卡：' + d.endcard.value, '影片框：' + d.frame.value, 'CTA：' + d.cta.value, '',
    '鏡號 | 秒數 | 畫面 | 旁白 | 字幕 | 音效',
    ...v.storyboard.map(s => [s.segment, s.timecode, cell(s.visual), cell(s.voiceoverText), cell(s.subtitleText), cell(s.audioCue)].join(' | '))].join('\r\n');
}
const SAMPLE = {
  schemaVersion: '1.0',
  meta: { batchTitle: '範例｜《星港物語》新角色登場 1 支', sourceFile: '範例', gameName: '《星港物語》（虛構）', marketLanguage: '繁體中文', sharedNotes: ['先出 16:9 監修，確認後再做其他尺寸。'] },
  videos: [{
    code: 'DEMO-01', title: '燈塔守望者的第一個夜班', priority: '★ 優先製作', productionType: 'AI 劇情＋實機剪輯', duration: '約 22 秒',
    summary: '新人守望者手忙腳亂點亮燈塔，光束掃過海面後切入實機戰鬥。',
    audioSubtitle: { needsVoiceover: 'partial', voiceoverDetail: '只有實機段要女聲旁白，前段劇情不配音。', needsSubtitle: 'yes', subtitleDetail: '旁白逐句上字幕，前段用大字卡。', bgmSfxNote: '燈塔亮起對準 BGM 重拍' },
    storyboard: [
      { segment: '開場', timecode: '0–3s', sourceKind: 'ai', visual: '暴風雨夜，守望者抱著一疊說明書衝進漆黑的燈塔，鏡頭從背後跟拍。', subtitleText: '上班第一天\n就停電？', audioCue: '雷聲、急促腳步', assets: [{ role: 'ai_gen', tag: 'AI 生成', label: 'AI 圖生影片：燈塔夜景', path: 'D:\\範例素材\\燈塔夜景_AI.mp4' }], aiPrompt: { firstFrame: '雨夜燈塔入口，角色背影，動畫風格', img2vid: '鏡頭跟隨角色向前跑入門內' } },
      { segment: '劇情', timecode: '3–8s', sourceKind: 'ai', visual: '她胡亂拉下拉桿，巨大的光束亮起，海面上浮出巨鯨的輪廓。', audioCue: 'BGM 重拍', specialNote: '巨鯨只露輪廓，不要露出正面。', assets: [{ role: 'ai_gen', tag: 'AI 生成', label: 'AI 圖生影片：燈塔夜景', path: 'D:\\範例素材\\燈塔夜景_AI.mp4' }, { role: 'reference', tag: '參考素材', label: '角色立繪', path: 'D:\\範例素材\\守望者_立繪.png' }] },
      { segment: '實機', timecode: '8–15s', sourceKind: 'gameplay', visual: '實機戰鬥：守望者施放大招，光束掃過全場。', voiceoverText: '別怕黑，你就是那道光。', subtitleText: '別怕黑，你就是那道光。', assets: [{ role: 'primary', tag: '實機錄屏', label: '戰鬥錄影 01', path: 'D:\\範例素材\\戰鬥錄影_01.mp4', timeRange: '0:42–0:49' }] },
      { segment: 'CTA', timecode: '15–19s', sourceKind: 'gameplay', visual: '召喚介面，守望者登場動畫。', voiceoverText: '現在登入，直接帶她回家。', subtitleText: '現在登入，直接帶她回家。', assets: [{ role: 'primary', tag: '實機錄屏', label: '戰鬥錄影 01', path: 'D:\\範例素材\\戰鬥錄影_01.mp4', timeRange: '2:10–2:14' }] },
      { segment: '尾卡', timecode: '19–22s', sourceKind: 'endcard', visual: 'LOGO 動態尾卡＋下載鈕。', assets: [{ role: 'primary', tag: 'LOGO / 尾卡', label: '尾卡動態', path: 'D:\\範例素材\\尾卡.mov' }] }
    ],
    assetsSummary: [{ role: 'primary', tag: '影片框', label: '直式影片框', path: 'D:\\範例素材\\影片框.png', usedInShots: ['全片共用'] }],
    delivery: {
      specs: { value: '1920×1080（16:9）、1080×1920（9:16）、1080×1080（1:1）', source: 'workorder' }, rating: { value: '輔12，右下角常駐，尾卡除外', source: 'brand_preset' }, copyright: { source: 'missing' },
      logo: { value: '中文版 LOGO', source: 'workorder' }, endcard: { value: '動態尾卡 3 秒', source: 'workorder' }, frame: { value: '直式影片框', source: 'workorder' }, cta: { value: '立即下載', source: 'workorder' },
      resizeRule: { value: '9:16 與 1:1 套影片框', source: 'workorder' }, dueDate: { value: '2026-12-13', source: 'workorder' }, namingRule: { value: '遊戲_標題_寬X高.mp4', source: 'brand_preset' }, giftCodes: ['HARBOR88']
    },
    complianceAlerts: [{ level: 'critical', category: 'AI', text: 'AI 畫面不要生成中文字，字卡一律後製。' }]
  }]
};
