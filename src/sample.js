/* 虛構範例：公開網站上只放這份，不含任何真實專案資料 */
// 可下載的範例匯入檔：和內建範例同一支影片，寫成一般人打工單的文字格式
function sampleText() {
  const v = SAMPLE.videos[0], d = v.delivery, cell = t => String(t || '').replace(/\s*\n\s*/g, ' ');
  return [v.title, '交付日期：' + d.dueDate.value, '影片規格：' + d.specs.value, 'Resize：' + d.resizeRule.value, 'LOGO：' + d.logo.value, '尾卡：' + d.endcard.value, '影片框：' + d.frame.value, 'CTA：' + d.cta.value, '',
    '鏡號 | 秒數 | 畫面 | 旁白 | 字幕 | 音效',
    ...v.storyboard.map(s => [s.segment, s.timecode, cell(s.visual), cell(s.voiceoverText), cell(s.subtitleText), cell(s.audioCue)].join(' | '))].join('\r\n');
}
// AI 整理包：給寫法很不一樣的工單，先請任一 AI 工具改成下面的格式再匯入。欄名要和判讀規則一致
const AI_FIELDS = [['標題', '影片名稱', '夏日活動 15 秒投放片'], ['專案', '專案或活動名稱', '夏日活動'], ['客戶', '發單方', '晨星工作室'], ['交付日期', '西元年-月-日', '2026-12-20'], ['片長', '成片秒數', '15 秒'], ['影片規格', '尺寸與比例', '1920×1080（16:9）、1080×1920（9:16）'], ['Resize', '其他尺寸怎麼做', '9:16 套影片框'], ['分級', '分級標章與擺放位置', '普遍級，右下角'], ['版權 CR', '版權宣告文字', '© 2026 晨星工作室'], ['LOGO', '用哪個 LOGO', '中文版 LOGO'], ['尾卡', '尾卡內容與長度', '動態尾卡 3 秒'], ['影片框', '要不要套框、用哪個', '直式影片框'], ['CTA', '行動呼籲文字', '立即下載'], ['檔名規則', '交付檔名格式', '夏日活動_寬x高.mp4'], ['聯絡窗口', '有問題找誰', '企劃 小林'], ['備註', '放不進其他欄位的內容，可以寫多行「備註：」', '先出 16:9 給客戶確認']];
const AI_HEAD = '鏡號｜時間｜畫面｜畫面敘述｜旁白｜字幕／字卡｜音效／BGM｜本鏡素材｜分鏡圖';
const AI_BLANK = [...AI_FIELDS.map(([k]) => k + '：待確認'), '', AI_HEAD, '1｜00:00 - 00:03｜待確認｜待確認｜待確認｜待確認｜待確認｜待確認｜待確認', '', '圖片清單', '圖片：待確認.jpg｜鏡 1｜待確認'].join('\n');
const AI_DEMO = [...AI_FIELDS.map(([k, , v]) => k + '：' + v), '', AI_HEAD,
  '1｜00:00 - 00:03｜海灘開場｜鏡頭從天空往下，帶到角色奔向海邊｜夏天到了！｜夏日活動開跑｜海浪聲、輕快 BGM｜海灘背景圖｜01.jpg',
  '2｜00:03 - 00:11｜實機戰鬥｜角色施放大招，畫面放慢｜限定角色登場，一擊清場。｜限定角色登場｜爆擊音效｜戰鬥錄影 01｜02.jpg',
  '3｜00:11 - 00:15｜尾卡｜LOGO 與下載按鈕彈出｜現在就下載！｜立即下載｜按鈕音、BGM 收尾｜尾卡動態｜03.jpg',
  '', '圖片清單', '圖片：01.jpg｜鏡 1｜海灘開場參考', '圖片：02.jpg｜鏡 2｜大招定格畫面', '圖片：03.jpg｜鏡 3｜尾卡排版示意'].join('\n');
const AI_RULES = [
  '照「工單範本」的欄名與順序輸出，欄名不要改、不要增減。',
  '分鏡表一鏡一行，欄位用全形直線「｜」分隔；格子裡不要換行，也不要在內容裡用「｜」。',
  '鏡號用 1、2、3…；時間一律寫成「MM:SS - MM:SS」，例如 00:03 - 00:11。',
  '原文沒有的資訊寫「待確認」，不要自己編。',
  '旁白（要唸出來的）、字幕／字卡（畫面上的字）、音效／BGM 分開三欄，不要合併。',
  '畫面欄寫這一鏡是什麼（一句話），畫面敘述欄寫鏡頭、動作和注意事項。',
  '聯絡資訊放「聯絡窗口」，其他放不進欄位的內容放「備註：」，不要丟掉任何原文資訊。',
  '分鏡圖欄寫這一鏡對應的圖片檔名，多張用「、」分開，沒有圖寫「無」。原工單的圖片沒有檔名時，依鏡號命名成 01.jpg、02.jpg。',
  '分鏡表後面列「圖片清單」，一張一行：「圖片：檔名｜鏡 N｜圖說」。沒有任何圖片就整段省略。',
  '不要把圖片轉成編碼或用文字假裝已經放進去，這裡只記檔名和對應的鏡號。',
  '只輸出整理好的內容（純文字），不要開場白、解說或程式碼框。',
  '原始工單有好幾支影片時，一次只整理一支，其餘先列出片名問我要不要繼續。',
  '輸出前自己檢查一次，有錯先改好：鏡數和原始工單一樣、沒有漏鏡或併鏡；分鏡表每一行剛好 9 欄；時間都是「MM:SS - MM:SS」；要唸出來的旁白在旁白欄，沒有併進字幕欄；分鏡圖欄的檔名和圖片清單對得上。',
  '如果我給你的是網址而不是工單文字：先只回覆你實際讀到哪些章節、幾支影片、幾鏡，等我確認再整理（這次回覆不用照上面的格式）。打不開、讀不完整或內容被截斷就直接說，不要用猜的補。'
];
const aiPrompt = () => ['你是影片工單整理助手。請把最下面的「原始工單」整理成指定的「工單範本」格式，讓我可以匯入分鏡工具。', '', '規則：', ...AI_RULES.map((r, i) => `${i + 1}. ${r}`), '', '=== 工單範本 ===', AI_BLANK, '', '=== 填好的示範（只是格式參考，內容不要抄） ===', AI_DEMO, '', '=== 原始工單（貼在這行下面） ===', ''].join('\n');
// HTML 版：一次可以放好幾支影片。結構要和 parser 的分章節 HTML 判讀一致
const AI_HTML_INFO = AI_FIELDS.filter(([k]) => !['標題', '客戶', '聯絡窗口', '備註'].includes(k)).map(([k]) => k);
const AI_HTML_DEMO = ['<h1>夏日活動投放片</h1>', '<section>', '<h2>夏日活動 15 秒投放片</h2>', '<dl>',
  ...AI_FIELDS.filter(([k]) => k !== '標題').map(([k, , v]) => `<dt>${k}</dt><dd>${v}</dd>`),
  '</dl>', '<table>', '<tr>' + ['時間', '畫面', '畫面敘述', '旁白', '字幕／字卡', '音效／BGM', '本鏡素材', '分鏡圖', '特別注意'].map(x => `<th>${x}</th>`).join('') + '</tr>',
  '<tr>' + ['00:00 - 00:03', '海灘開場', '鏡頭從天空往下，帶到角色奔向海邊', '夏天到了！', '夏日活動開跑', '海浪聲、輕快 BGM', '海灘背景圖', '<img src="01.jpg" alt="海灘開場參考">', ''].map(x => `<td>${x}</td>`).join('') + '</tr>',
  '<tr>' + ['00:03 - 00:11', '實機戰鬥', '角色施放大招，畫面放慢', '限定角色登場，一擊清場。', '限定角色登場', '爆擊音效', '戰鬥錄影 01', '<img src="02.jpg" alt="大招定格畫面">', '大招特效不要裁到'].map(x => `<td>${x}</td>`).join('') + '</tr>',
  '</table>', '</section>'].join('\n');
const AI_HTML_RULES = [
  '只輸出一個 HTML 程式碼區塊，不要解說。結構照下面的示範，標籤和欄名不要改。',
  '最上面一個 <h1> 寫整份工單的標題。每支影片一個 <section>，用 <h2> 寫影片名稱；原始工單有幾支就放幾個 <section>，全部整理完，不要省略。',
  `每支影片的資料放在 <dl>，一項一組 <dt>欄名</dt><dd>內容</dd>。欄名用：${AI_HTML_INFO.join('、')}、客戶、聯絡窗口、備註。全部影片共用的資料也要在每支裡各寫一次。`,
  '每支影片一張分鏡 <table>，第一列是 <th> 欄名，一鏡一個 <tr>，每列剛好 9 個 <td>。沒有內容的格子留空。',
  '時間一律寫成「MM:SS - MM:SS」。旁白（要唸出來的）、字幕／字卡（畫面上的字）、音效／BGM 分開三欄，不要合併。',
  '一格裡要分行用 <br>。本鏡素材有多個時用 <br> 分開。',
  '分鏡圖欄放 <img src="檔名" alt="圖說">，一張圖一個 <img>。檔名用原工單的圖片檔名；原工單沒有檔名就依鏡號命名：只有一支影片寫 01.jpg、02.jpg，好幾支影片寫 V1_01.jpg、V2_01.jpg（V 後面是第幾支）。src 只寫檔名，不要用網址，也不要把圖片轉成編碼（base64）。這一鏡沒有圖就留空。',
  '每支影片的分鏡表下面（同一個 <section> 裡）加一段 <p>，開頭寫「圖片對照：」，列出這支用到的每個圖檔名稱對應原工單的哪一張圖（第幾頁、第幾張或圖說），方便我照這份清單把原圖存成同樣的檔名。',
  '原文沒有的資訊寫「待確認」或留空，不要自己編；放不進欄位的內容寫在「備註」，不要丟掉。',
  '輸出前自己檢查一次：影片數和鏡數跟原始工單一樣、每列 9 格、旁白沒有併進字幕欄。',
  '如果我給你的是網址而不是工單文字：先只回覆你實際讀到哪些章節、幾支影片、幾鏡，等我確認再整理。打不開或讀不完整就直接說，不要用猜的補。'
];
const aiPromptHtml = () => ['你是影片工單整理助手。請把最下面的「原始工單」整理成指定的 HTML 格式，讓我可以匯入分鏡工具。', '', '規則：', ...AI_HTML_RULES.map((r, i) => `${i + 1}. ${r}`), '', '=== 示範（只是格式參考，內容不要抄） ===', AI_HTML_DEMO, '', '=== 原始工單（貼在這行下面） ===', ''].join('\n');
const aiTemplate = () => ['# 影片工單範本（給 AI 整理用）', '', '## 怎麼用', '1. 把這個檔案和你的原始工單一起交給 AI（ChatGPT、Claude、Gemini 等），請它照「空白範本」整理。', '2. 把 AI 整理好的內容整段複製，回到「影片工單翻譯蒟蒻」按「貼上文字」。（不要匯入這個說明檔本身。）', '3. 圖片帶不進文字裡：把圖檔照「分鏡圖」欄的名稱命名，匯入後一次拖進工單頁。', '', '## 整理規則', ...AI_RULES.map(r => '- ' + r), '', '## 每個欄位填什麼', ...AI_FIELDS.map(([k, d, v]) => `- ${k}：${d}。例：${v}`), '- 分鏡表的「本鏡素材」：這一鏡用到的素材名稱或檔案路徑，多個用「、」分開', '- 分鏡表的「分鏡圖」：這一鏡要放的圖片檔名。例：02.jpg', '- 圖片清單：每張圖一行「圖片：檔名｜鏡 N｜圖說」', '', '## 空白範本', '', AI_BLANK, '', '## 填好的示範', '', AI_DEMO, ''].join('\r\n');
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
