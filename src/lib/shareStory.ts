/**
 * 社群分享圖（IG 限動 1080×1920）程式合成。
 * 背景為預先生成的三款品牌模板，程式只合成牌面與文字，不消耗 AI 額度。
 *
 * 版型原則（退件重修版）：牌面是主視覺、文字退後。
 * - 牌明顯放大（三張各 312×468 並排佔寬 91%、單張 480×720），牌名正逆位只留小字單行。
 * - 摘要改為 25–45 字「收藏句」大字引言（58px），無框、僅極淡柔光襯底＋文字陰影，
 *   不再使用厚重半透明文字框，避免像占卜報表。
 * - 品牌只留底部小字落款；上下各約 250px 為 IG 安全區，不放重要內容。
 * 座標規格（供範例圖以相同座標合成）見各 generate 函數內常數與檔尾 LAYOUT 註解。
 */

export type ShareTemplateKey = "starry-night" | "cosmic-letter" | "moonlight-diary";

export const SHARE_TEMPLATES: {
  key: ShareTemplateKey;
  label: string;
  image: string;
  /** 主文字色 */
  text: string;
  /** 次要文字（日期、落款） */
  sub: string;
  /** 舊版引言底襯（保留相容；新版型僅以 wash 極淡柔光取代） */
  panel: string;
  panelBorder: string;
  /** 引言後極淡柔光襯底（橢圓漸層中心色，邊緣漸隱至透明） */
  wash: string;
  /** 四核心格子極淡底色 */
  cellFill: string;
  /** 格子／分隔細線 */
  hairline: string;
  /** 引言文字陰影（確保壓在插畫上仍可讀） */
  glow: string;
  /** 預覽小圖上是否為深色字 */
  darkText: boolean;
}[] = [
  {
    key: "starry-night",
    label: "深夜星語",
    image: "/images/brand/share-starry-night.webp",
    text: "#f6efdd",
    sub: "#dcc08d",
    panel: "rgba(13,18,38,0.52)",
    panelBorder: "rgba(201,168,106,0.45)",
    wash: "rgba(13,18,38,0.34)",
    cellFill: "rgba(13,18,38,0.16)",
    hairline: "rgba(201,168,106,0.32)",
    glow: "rgba(5,8,24,0.65)",
    darkText: false,
  },
  {
    key: "cosmic-letter",
    label: "宇宙來信",
    image: "/images/brand/share-cosmic-letter.webp",
    text: "#493c32",
    sub: "#8a6d3c",
    panel: "rgba(250,245,232,0.55)",
    panelBorder: "rgba(169,131,74,0.45)",
    wash: "rgba(250,245,232,0.42)",
    cellFill: "rgba(250,245,232,0.30)",
    hairline: "rgba(169,131,74,0.34)",
    glow: "rgba(255,250,238,0.85)",
    darkText: true,
  },
  {
    key: "moonlight-diary",
    label: "月光日記",
    image: "/images/brand/share-moonlight-diary.webp",
    text: "#fff7e8",
    sub: "#ecd9ab",
    panel: "rgba(58,44,88,0.45)",
    panelBorder: "rgba(220,192,141,0.5)",
    wash: "rgba(58,44,88,0.32)",
    cellFill: "rgba(58,44,88,0.16)",
    hairline: "rgba(220,192,141,0.34)",
    glow: "rgba(30,20,52,0.65)",
    darkText: false,
  },
];

export function getShareTemplate(key: ShareTemplateKey) {
  return SHARE_TEMPLATES.find((t) => t.key === key) ?? SHARE_TEMPLATES[0];
}

const FORMULAIC_PATTERNS = [
  /^對(這個|這段|這件)?(問題|感情|關係|工作|事情)?[，,：:]?\s*/,
  /^牌面(傾向|顯示|指出|提醒)(是|你)?[，,：:]?\s*/,
  /^這張牌(正在|想要)?(說|提醒你|告訴你)?[，,：:]?\s*/,
  /^宇宙(想對你說|正在提醒你|偷偷話)?[，,：:]?\s*/,
  /^(整體而言|總的來說|換句話說|也就是說)[，,：:]?\s*/,
  /^(首先|其次|最後|另外|此外)[，,：:]?\s*/,
  /^針對你的問題[，,：:]?\s*/,
  /^(結論是|一句話結論)[，,：:]?\s*/,
];

const CONCRETE_WORDS = [
  "先", "看", "做", "說", "問", "確認", "行動", "回應", "選擇", "決定",
  "靠近", "離開", "界線", "時間", "數字", "條件", "下一步", "這幾天", "今天",
];

const SOUP_PHRASES = [
  "宇宙提醒你", "宇宙想告訴你", "一切都會好", "相信自己", "慢慢來",
  "答案會慢慢", "把心收回來", "你值得", "歲月靜好", "順其自然",
];

/**
 * 從實際解讀擷取完整句子組合（保留相容；新版型收藏句優先用 composeCollectQuote，
 * 此函數僅作四核心 summary 備援與舊呼叫端使用）。
 */
export function extractShareQuote(text: string, fallback = "", minChars = 40, maxChars = 80): string {
  const clean = text
    .replace(/\*\*/g, "")
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return fallback;

  let sentences = (clean.match(/[^。！？!?]+[。！？!?]?/gu) ?? [clean])
    .map((s) => {
      let out = s.trim();
      for (const pattern of FORMULAIC_PATTERNS) out = out.replace(pattern, "");
      return out.trim();
    })
    .filter((s) => s.length >= 8 && !/^(牌名|正位|逆位|關鍵字|主題)[：:]/.test(s));

  if (!sentences.length) sentences = [clean];

  const score = (s: string) => {
    let value = 0;
    for (const word of CONCRETE_WORDS) if (s.includes(word)) value += 2;
    for (const phrase of SOUP_PHRASES) if (s.includes(phrase)) value -= 6;
    if (s.length >= 14 && s.length <= 42) value += 3;
    if (/你/.test(s)) value += 1;
    if (/應該|必須|一定要|保證|注定/.test(s)) value -= 3;
    return value;
  };

  let best = "";
  let bestScore = -Infinity;
  for (let i = 0; i < sentences.length; i += 1) {
    let combo = "";
    let comboScore = 0;
    for (let j = i; j < sentences.length; j += 1) {
      if (combo.length + sentences[j].length > maxChars) break;
      combo += sentences[j];
      comboScore += score(sentences[j]);
      if (combo.length >= minChars && comboScore > bestScore) {
        best = combo;
        bestScore = comboScore;
      }
    }
  }
  if (best) return best;

  const top = [...sentences].sort((a, b) => score(b) - score(a))[0];
  return top.length > maxChars ? `${top.slice(0, maxChars - 1)}…` : top;
}

/* ────────────────────────────────────────────────────────────────
 * 收藏句（25–45 字）：依牌義綜合整個牌陣新寫一句，不擷取解讀片段。
 *
 * 每張牌先解析成「母題」{ noun, clause, themes }：
 * - noun：可作目的地／狀態的名詞短語（如世界＝「完整的自己」、錢幣二＝「安穩的節奏」）
 * - clause：無主詞動詞短語（如星星＝「重新相信日子會亮」），可嵌入模板
 * - themes：方向／完成／希望等主題標籤，決定可用模板池
 * 大阿爾克那 22 張逐張建表；小牌 4 花色 × 14 階逐格建表（花色定領域、數字定階段）。
 * 模板以牌 id＋正逆位組合雜湊為種子選句：同一牌陣穩定、不同牌陣多變化。
 * 逆位改用「先停一停／還沒準備好」語氣池，不恐嚇、不宣稱預知、不雞湯。
 * ──────────────────────────────────────────────────────────────── */

export type ShareCardInput = {
  nameZh: string;
  orientationLabel?: string;
  orientation?: "upright" | "reversed";
  position?: string;
  image: string;
  /** 選填：牌 id（如 "the-world"、"pentacles-2"），有助收藏句種子與解析 */
  id?: string;
  /** 選填：花色 "major" | "wands" | "cups" | "swords" | "pentacles" */
  suit?: string;
  /** 選填：數字 1–10（宮廷牌改傳 court） */
  number?: number;
  /** 選填：宮廷階 "page" | "knight" | "queen" | "king" */
  court?: string;
  /** 選填：牌義關鍵字（目前僅作種子輔助，文案不直接拼貼關鍵字） */
  keywords?: string[];
};

/** 向後相容別名 */
type CardInput = ShareCardInput;

type Motif = { noun: string; clause: string; themes: string[] };

/** 大阿爾克那：牌名 → [noun, clause, themes] */
const MAJOR_MOTIFS: Record<string, [string, string, string[]]> = {
  愚者: ["新的開始", "帶著好奇往前走", ["direction", "begin"]],
  魔術師: ["成形的計畫", "把手邊的資源用起來", ["begin"]],
  女祭司: ["安靜裡的答案", "先聽聽自己真正的感受", ["inner"]],
  皇后: ["被好好照顧的自己", "讓喜歡的事慢慢生長", ["nurture"]],
  皇帝: ["站得穩的日子", "把界線和秩序立好", ["structure"]],
  教皇: ["值得相信的依靠", "向走過這條路的人學習", ["structure"]],
  戀人: ["真心想要的選擇", "誠實選自己願意承擔的", ["love", "choice"]],
  戰車: ["想去的方向", "握穩方向往前走", ["direction"]],
  力量: ["溫柔而堅定的自己", "用耐心安撫心裡的急", ["inner"]],
  隱者: ["安靜想清楚的時間", "先安靜下來想清楚", ["inner", "direction"]],
  命運之輪: ["新的循環", "順著變化換一個節奏", ["change"]],
  正義: ["心安理得的平衡", "誠實面對每個選擇", ["choice", "balance"]],
  吊人: ["換個角度的自己", "先停下來換個角度看", ["pause"]],
  死神: ["真正的新開始", "放下已經結束的", ["ending", "begin", "release"]],
  節制: ["剛剛好的節奏", "把生活調回剛剛好", ["balance"]],
  惡魔: ["拿回來的自由", "看清自己被什麼綁住", ["release"]],
  高塔: ["重建後的自己", "讓不穩的先倒下", ["change", "ending"]],
  星星: ["看得見方向的日子", "把日子一點一點過回來", ["hope", "direction"]],
  月亮: ["看清的自己", "在不安裡慢慢分辨真假", ["inner"]],
  太陽: ["明亮坦然的自己", "放心讓自己被看見", ["hope"]],
  審判: ["新的自己", "回應心裡真正的召喚", ["begin", "change"]],
  世界: ["好好收尾的自己", "把這段路好好收尾", ["completion", "direction"]],
};

/** 大牌 id → 牌名（呼叫端傳 id 時解析用） */
const MAJOR_ID_TO_NAME: Record<string, string> = {
  "the-fool": "愚者", "the-magician": "魔術師", "the-high-priestess": "女祭司",
  "the-empress": "皇后", "the-emperor": "皇帝", "the-hierophant": "教皇",
  "the-lovers": "戀人", "the-chariot": "戰車", strength: "力量",
  "the-hermit": "隱者", "wheel-of-fortune": "命運之輪", justice: "正義",
  "the-hanged-man": "吊人", death: "死神", temperance: "節制",
  "the-devil": "惡魔", "the-tower": "高塔", "the-star": "星星",
  "the-moon": "月亮", "the-sun": "太陽", judgement: "審判", "the-world": "世界",
};

/** 小牌階序（一→國王），與 MINOR_MOTIFS 每花色陣列同序 */
const MINOR_RANKS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "侍者", "騎士", "皇后", "國王"];
const RANK_THEMES: string[][] = [
  ["begin"], ["choice", "balance"], ["expand"], ["structure"], ["friction"],
  ["hope"], ["structure"], ["expand"], ["completion"], ["completion", "ending"],
  ["begin"], ["direction"], ["nurture"], ["structure"],
];

/** 小牌：花色 → 14 階 [noun, clause]（一、二、三、四、五、六、七、八、九、十、侍者、騎士、皇后、國王） */
const MINOR_MOTIFS: Record<string, [string, string][]> = {
  權杖: [
    ["新的火花", "點燃想做的事"], ["想去的遠方", "站在門口選方向"],
    ["等待的回音", "給努力一點抵達的時間"], ["安心的歸屬", "停下來慶祝小小的安定"],
    ["清楚的立場", "在碰撞裡說清自己要什麼"], ["被看見的自己", "收下應得的肯定"],
    ["守住的位置", "守住重要的界線"], ["快速的進展", "跟上事情流動的速度"],
    ["快抵達的終點", "帶著疲憊也走完最後一段"], ["放下重擔的自己", "把不屬於自己的重量放下"],
    ["好奇的新路", "帶著好奇試一試"], ["熱烈的出發", "熱烈地朝目標出發"],
    ["大方的自己", "大方展現自己的想法"], ["帶方向的自己", "用願景帶自己往前"],
  ],
  聖杯: [
    ["打開的心", "接受別人的好意"], ["互相靠近的關係", "和重要的人真心交換"],
    ["被支持的自己", "讓朋友的祝福靠近"], ["重新醒來的心", "重新看見眼前的禮物"],
    ["還在的溫柔", "回頭看見還沒失去的"], ["柔軟的回憶", "溫柔地回望走過的路"],
    ["真正想要的", "分辨夢想與誘惑"], ["更深的滿足", "離開不再滋養自己的地方"],
    ["心願靠近的日子", "好好享受努力後的成果"], ["安心的歸屬", "回到讓自己安心的地方"],
    ["柔軟的訊息", "保留真心與想像"], ["浪漫的邀約", "帶著真心靠近"],
    ["懂自己的心", "相信直覺也保護自己"], ["安穩的溫柔", "讓情緒流動而不失控"],
  ],
  寶劍: [
    ["清楚的真相", "誠實看清眼前的事"], ["僵住的選擇", "面對一直避開的選擇"],
    ["痛過之後的清醒", "承認痛並慢慢療傷"], ["好好休息的自己", "放下腦中的戰場休息"],
    ["放下的戰場", "離開不值得的爭執"], ["平靜的彼岸", "往更平靜的地方去"],
    ["誠實的自己", "把沒說全的話說清楚"], ["鬆開的自己", "鬆開恐懼打的結"],
    ["安穩的夜晚", "不把最壞的想像當真相"], ["結束後的黎明", "讓舊故事真正結束"],
    ["敏銳的自己", "先聽清楚再開口"], ["直接的突破", "勇敢說出真相"],
    ["清醒的自己", "清楚而溫柔地守住界線"], ["公正的判斷", "用清楚的頭腦做決定"],
  ],
  錢幣: [
    ["新的機會", "把機會落實成日常"], ["安穩的節奏", "在兩邊之間找平衡"],
    ["一起完成的事", "和別人一起把事做好"], ["握得住的安穩", "守住自己累積的"],
    ["被接住的自己", "在低潮時接受幫助"], ["互相照顧的關係", "在給與受之間找平衡"],
    ["等待收成的日子", "給努力時間長大"], ["練出來的本事", "一次次練習把事做熟"],
    ["自在的自己", "享受自己累積的成果"], ["長久的安穩", "把日子過成長久的安穩"],
    ["學新東西的自己", "踏實地學一件新事"], ["穩穩前進的日子", "一步一步把事推進"],
    ["被照顧好的日常", "把日常照顧得舒服安穩"], ["累積出來的安穩", "把資源用在值得的地方"],
  ],
};

const SUIT_ZH: Record<string, string> = { wands: "權杖", cups: "聖杯", swords: "寶劍", pentacles: "錢幣" };
const COURT_RANK: Record<string, string> = { page: "侍者", knight: "騎士", queen: "皇后", king: "國王" };

function isReversed(card: ShareCardInput): boolean {
  return card.orientation === "reversed" || card.orientationLabel === "逆位";
}

/** 將一張牌解析為母題；解析不到時回傳中性母題（不讓文案開天窗）。 */
function resolveMotif(card: ShareCardInput): Motif {
  const name = (card.nameZh ?? "").trim();
  const majorName = MAJOR_MOTIFS[name] ? name : card.id ? MAJOR_ID_TO_NAME[card.id] : undefined;
  if (majorName && MAJOR_MOTIFS[majorName]) {
    const [noun, clause, themes] = MAJOR_MOTIFS[majorName];
    return { noun, clause, themes };
  }
  // 小牌：先由牌名拆花色＋階，再退到 id／suit+number/court
  let suitZh: string | undefined;
  let rank: string | undefined;
  const nameMatch = name.match(/^(權杖|聖杯|寶劍|錢幣)(一|二|三|四|五|六|七|八|九|十|侍者|騎士|皇后|國王)$/);
  if (nameMatch) { suitZh = nameMatch[1]; rank = nameMatch[2]; }
  if (!suitZh && card.id) {
    const idMatch = card.id.match(/^(wands|cups|swords|pentacles)-(ace|\d+|page|knight|queen|king)$/);
    if (idMatch) {
      suitZh = SUIT_ZH[idMatch[1]];
      rank = idMatch[2] === "ace" ? "一" : COURT_RANK[idMatch[2]] ?? MINOR_RANKS[Number(idMatch[2]) - 1];
    }
  }
  if (!suitZh && card.suit && SUIT_ZH[card.suit]) {
    suitZh = SUIT_ZH[card.suit];
    rank = card.court ? COURT_RANK[card.court] : card.number ? MINOR_RANKS[card.number - 1] : undefined;
  }
  if (suitZh && rank) {
    const idx = MINOR_RANKS.indexOf(rank);
    const entry = MINOR_MOTIFS[suitZh]?.[idx];
    if (entry) return { noun: entry[0], clause: entry[1], themes: RANK_THEMES[idx] ?? [] };
  }
  return { noun: "自己的節奏", clause: "把心放回自己身上", themes: ["inner"] };
}

/** FNV-1a 雜湊：牌陣種子（同牌陣同句、不同牌陣換句） */
function seedOf(parts: string[]): number {
  let hash = 0x811c9dc5;
  const text = parts.join("|");
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

const charLen = (s: string) => [...s].length;

/** 從候選句中以種子挑一句 25–45 字者；全不合長度時回傳最接近者。 */
function pickQuote(candidates: string[], seed: number): string {
  const inRange = candidates.filter((s) => charLen(s) >= 25 && charLen(s) <= 45);
  const pool = inRange.length ? inRange : candidates;
  return pool[seed % pool.length];
}

/**
 * 綜合整個牌陣寫一句 25–45 字收藏句（單張／三張共用）。
 * 不擷取解讀原文、不拼貼關鍵字；逆位整體語氣轉為「先停一停、還沒準備好也沒關係」。
 */
export function composeCollectQuote(cards: ShareCardInput[]): string {
  const list = cards.filter(Boolean).slice(0, 3);
  if (!list.length) return "先把最在意的那件事寫下來，分清能控制和不能控制的部分，再決定下一步。";
  const motifs = list.map(resolveMotif);
  const reversedCount = list.filter(isReversed).length;
  // 種子只用牌名＋正逆位：呼叫端有無傳 id 都選到同一句
  const seed = seedOf([...list.map((c) => `${c.nameZh}:${isReversed(c) ? "r" : "u"}`), "v3"]);
  const [m1, m2, m3] = [motifs[0], motifs[1] ?? motifs[0], motifs[2] ?? motifs[motifs.length - 1]];
  const themes = new Set(motifs.flatMap((m) => m.themes));

  if (list.length === 1) {
    const m = m1;
    const candidates = reversedCount
      ? [
          `${m.noun}還沒準備好，先停一停看卡在哪一環，站穩了再${m.clause}。`,
          `不用急著把${m.noun}想清楚，先確認手邊的條件，缺的那一塊補上再走。`,
          `這張牌逆位提醒你：${m.clause}之前，先看清是什麼在拖住你。`,
          `先把速度放下來，${m.noun}不會因為你休息一晚就消失，明天再處理也來得及。`,
        ]
      : [
          `${m.clause}，不用等到完全準備好，先做今天做得到的那一步。`,
          `你想要的${m.noun}，從你決定${m.clause}那一刻就開始有進度了。`,
          `這張牌的重點很清楚：${m.clause}，方向對了就不用一直回頭確認。`,
          `把${m.noun}放在心上，這幾天先${m.clause}，看實際變化再調整。`,
        ];
    return pickQuote(candidates, seed);
  }

  if (reversedCount >= 2) {
    return pickQuote(
      [
        `兩張逆位先別硬推：把卡點拆開看，${m2.noun}這一環先處理就好。`,
        `還沒準備好的部分不少，先${m2.clause}，其餘的等站穩了再想。`,
        `這組牌要你先停下來確認條件，${m3.noun}不會因為晚一點就跑掉。`,
        `不用把所有事一次想通，先處理現在卡住的那一環，再談${m3.clause}。`,
      ],
      seed,
    );
  }

  if (reversedCount === 1) {
    const upright = motifs[list.findIndex((c) => !isReversed(c))] ?? m2;
    return pickQuote(
      [
        `還沒準備好的部分先放著，${upright.clause}這件事，已經可以開始了。`,
        `有一環還卡著，先${m3.clause}，方向在你站穩之後會比較清楚。`,
        `不用催全部一起好，你先${upright.clause}，進度就開始累積了。`,
        `從${m1.noun}走到${m3.noun}，中間那個卡點先拆小，一次處理一環。`,
      ],
      seed,
    );
  }

  const candidates = [
    `一邊${m1.clause}，一邊${m2.clause}，你其實一直在往${m3.noun}靠近。`,
    `從${m1.noun}走到${m3.noun}，關鍵不是忍耐，而是學會${m2.clause}。`,
    `${m1.clause}並不容易，但${m3.clause}這件事，已經可以開始了。`,
    `改變看起來不快，但你已經開始${m2.clause}，也準備好${m3.clause}。`,
    `${m1.noun}還沒完全過去，${m2.noun}卻提醒你：先${m3.clause}再說。`,
    `你想要的不只是${m3.noun}，還要能${m2.clause}，也安心${m3.clause}。`,
    `先${m2.clause}，${m3.noun}就會在接下來的日子裡一點一點成形。`,
    `把${m1.noun}放回身後，${m3.clause}會比你想像中更接近自己。`,
  ];
  // 方向／完成／希望主題的牌陣，加入「走錯路」意象的收藏句（與牌義綁定，非通用雞湯）
  if (themes.has("direction") && (themes.has("completion") || themes.has("hope") || themes.has("begin"))) {
    candidates.unshift("有些改變，不是因為走錯了路，而是你終於知道自己想去哪裡。");
    candidates.push(`路還沒走完，先${m3.clause}，方向會在實際行動裡變清楚。`);
  }
  if (themes.has("release") || themes.has("ending")) {
    candidates.push(`放下不是失去，${m3.clause}之後，空出來的時間可以留給更重要的事。`);
  }
  if (themes.has("love")) {
    candidates.push(`真心不用用力證明，先${m2.clause}，再看對方實際怎麼回應你。`);
  }
  return pickQuote(candidates, seed);
}

/** 星座母題：星座名 → [noun, clause] */
const SIGN_MOTIFS: Record<string, [string, string]> = {
  牡羊座: ["往前衝的熱", "直接朝想要的走"], 金牛座: ["慢慢累積的安穩", "把日子過得踏實舒服"],
  雙子座: ["停不下來的好奇", "對世界保持好奇"], 巨蟹座: ["被好好保護的心", "把在乎的人放在心上"],
  獅子座: ["被看見的光", "大方展現自己的光"], 處女座: ["把事情做好的認真", "把細節整理得剛剛好"],
  天秤座: ["舒服的平衡", "讓關係保持舒服平衡"], 天蠍座: ["看得很深的心", "看清事情真正的樣子"],
  射手座: ["想去的遠方", "朝更遠的地方走"], 摩羯座: ["一步步的踏實", "一步一步往目標走"],
  水瓶座: ["自己的節奏", "用自己的方式過日子"], 雙魚座: ["柔軟的想像", "保留柔軟與想像"],
};

/**
 * 四核心收藏句（25–45 字）：優先依太陽／月亮／上升／金星組合新寫；
 * 星座不足時才從 summary 擷取並縮短去制式。
 */
export function composeAstroCollectQuote(cores: AstroShareCore[], summary = ""): string {
  const byLabel = (label: string) => cores.find((c) => c.label === label)?.sign ?? null;
  const sun = byLabel("太陽");
  const moon = byLabel("月亮");
  const rising = byLabel("上升");
  const venus = byLabel("金星");
  const motifOf = (sign: string | null) => (sign ? SIGN_MOTIFS[sign] : undefined);
  const seed = seedOf(cores.map((c) => `${c.label}:${c.sign ?? "?"}`));
  const candidates: string[] = [];
  const s = motifOf(sun), mo = motifOf(moon), r = motifOf(rising), v = motifOf(venus);
  if (s && mo) candidates.push(`外表${s[1]}，心裡卻藏著${mo[0]}；兩邊都要顧到，才是我。`);
  if (s && r) candidates.push(`別人看見的是${r[0]}，我自己知道，心裡一直想${s[1]}。`);
  if (mo && v) candidates.push(`藏在心裡的是${mo[0]}，愛人的時候，我選擇${v[1]}。`);
  if (s && v) candidates.push(`我想${s[1]}，也想在愛裡${v[1]}；兩件事，我都想好好做到。`);
  if (s) candidates.push(`有自己的步調，也想${s[1]}；先把自己過好，再談其他。`);
  if (candidates.length) return pickQuote(candidates, seed);
  const fromSummary = extractShareQuote(summary, "", 25, 45);
  if (fromSummary && charLen(fromSummary) >= 20) return fromSummary;
  return "外表有自己的步調，心裡也有柔軟的角落；兩邊都顧到，才是我。";
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = window.setTimeout(() => reject(new Error("圖片載入逾時，請稍後再試。")), 10000);
    img.onload = () => { window.clearTimeout(timer); resolve(img); };
    img.onerror = () => { window.clearTimeout(timer); reject(new Error(`圖片載入失敗：${src}`)); };
    img.src = src;
  });
}

const SERIF = "'Noto Serif TC', 'Songti TC', 'PMingLiU', serif";

async function ensureFonts() {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load(`600 58px ${SERIF}`),
        document.fonts.load(`400 32px ${SERIF}`),
      ]),
      new Promise((resolve) => window.setTimeout(resolve, 1500)),
    ]);
  } catch { /* 字體載入失敗時用 serif fallback，中文仍可顯示 */ }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const char of text) {
    // 標點不孤立到下一行：句號等直接併入上一行
    if ("。，、；：！？）」』".includes(char) && current) { current += char; continue; }
    if (ctx.measureText(current + char).width > maxWidth && current) {
      lines.push(current);
      current = char;
      if (lines.length === maxLines) break;
    } else {
      current += char;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (lines.length === maxLines) {
    const joined = lines.join("");
    if (joined.length < text.length) {
      let last = lines[maxLines - 1];
      while (last.length > 0 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = `${last}…`;
    }
  }
  return lines;
}

/** 依實際寬度縮小字級直到放得下（訪客長文字不溢出的關鍵）。回傳實際字級。 */
function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, baseSize: number, weight = 600, minSize = 26): number {
  let size = baseSize;
  ctx.font = `${weight} ${size}px ${SERIF}`;
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${SERIF}`;
  }
  return size;
}

/**
 * 共用底圖：背景圖＋頂部小字日期/主題＋底部品牌落款。
 * 不再放 Logo 與大字品牌名（牌面才是焦點）；落款單行小字置於下安全區上方。
 */
async function drawBase(
  templateKey: ShareTemplateKey,
  topicLabel: string,
  siteUrl: string,
) {
  const W = 1080, H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable.");
  const tpl = getShareTemplate(templateKey);
  await ensureFonts();

  try {
    const bg = await loadImage(tpl.image);
    ctx.drawImage(bg, 0, 0, W, H);
  } catch {
    ctx.fillStyle = tpl.darkText ? "#f2ead8" : "#0d1226";
    ctx.fillRect(0, 0, W, H);
  }

  // 頂部小字：日期 · 主題（baseline y=308，字級 26，置中）
  ctx.textAlign = "center";
  const now = new Date();
  ctx.font = `400 26px ${SERIF}`;
  ctx.fillStyle = tpl.sub;
  ctx.fillText(
    `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}${topicLabel ? ` · ${topicLabel}` : ""}`,
    W / 2, 308,
  );

  // 底部落款：品牌＋網址單行小字（baseline y=1642，字級 26，低調可辨）
  const host = siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  ctx.font = `400 26px ${SERIF}`;
  ctx.fillStyle = tpl.sub;
  ctx.fillText(host ? `宇宙偷偷話 · ${host}` : "宇宙偷偷話", W / 2, 1642);

  return { canvas, ctx, tpl, W, H };
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number, y: number, w: number, h: number,
  rotateDeg: number,
  borderColor: string,
  reversed = false,
) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  // 逆位：牌面本身旋轉 180°（再疊加版式微傾），與結果頁正逆位一致；牌面等比不變形
  ctx.rotate(((rotateDeg + (reversed ? 180 : 0)) * Math.PI) / 180);
  ctx.shadowColor = "rgba(5,8,24,0.45)";
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#141a33";
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.shadowColor = "transparent";
  if (img) ctx.drawImage(img, -w / 2, -h / 2, w, h);
  else {
    ctx.font = "72px serif"; ctx.fillStyle = "#c9a86a"; ctx.textAlign = "center";
    ctx.fillText("☾", 0, 26);
  }
  ctx.strokeStyle = borderColor; ctx.lineWidth = 3;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = "rgba(201,168,106,0.35)"; ctx.lineWidth = 1.5;
  ctx.strokeRect(-w / 2 + 9, -h / 2 + 9, w - 18, h - 18);
  ctx.restore();
}

/**
 * 收藏句引言：無框大字（58px／行高 92／最大寬 880／最多 3 行），
 * 背後僅一層橢圓極淡柔光襯底（wash 色中心→邊緣透明），文字加柔光陰影確保對比。
 * washBox 為襯底橢圓的外接框；文字以 centerY 為垂直中心。
 */
function drawCollectQuote(
  ctx: CanvasRenderingContext2D,
  tpl: ReturnType<typeof getShareTemplate>,
  quote: string,
  centerY: number,
  washBox: { x: number; y: number; w: number; h: number },
) {
  const W = 1080;
  // 極淡柔光襯底（橢圓徑向漸層，無邊框）
  ctx.save();
  ctx.translate(washBox.x + washBox.w / 2, washBox.y + washBox.h / 2);
  ctx.scale(1, washBox.h / washBox.w);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, washBox.w / 2);
  grad.addColorStop(0, tpl.wash);
  grad.addColorStop(0.72, tpl.wash);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, washBox.w / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.font = `600 58px ${SERIF}`;
  const lines = wrapText(ctx, quote, 880, 3);
  const lineHeight = 92;
  ctx.textAlign = "center";
  ctx.fillStyle = tpl.text;
  ctx.shadowColor = tpl.glow;
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 3;
  const firstBaseline = centerY - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, W / 2, firstBaseline + i * lineHeight);
  });
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

/** 引言上方小分隔飾：細線—菱形—細線（寬 2×120，菱形 12×12） */
function drawOrnament(ctx: CanvasRenderingContext2D, tpl: ReturnType<typeof getShareTemplate>, y: number) {
  const cx = 540;
  ctx.strokeStyle = tpl.hairline;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(cx - 150, y); ctx.lineTo(cx - 30, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx + 30, y); ctx.lineTo(cx + 150, y); ctx.stroke();
  ctx.fillStyle = tpl.sub;
  ctx.beginPath();
  ctx.moveTo(cx, y - 7); ctx.lineTo(cx + 7, y); ctx.lineTo(cx, y + 7); ctx.lineTo(cx - 7, y);
  ctx.closePath(); ctx.fill();
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("分享圖產生失敗，請稍後再試。"))),
      "image/png",
    );
  });
}

/**
 * 單張版型座標（1080×1920）：
 * 頂部日期/主題 baseline (540,308) 26px；牌 x=300 y=380 w=480 h=720 微傾 -2°（逆位再 +180°）；
 * 牌名·正逆位單行 baseline (540,1168) 34px；分隔飾 y=1228；
 * 收藏句中心 y=1408（58px/行高92/寬880/≤3行），柔光襯底外接框 x=70 y=1243 w=940 h=330；
 * 落款 baseline (540,1642) 26px。
 */
export async function generateShareStoryImage(options: {
  template: ShareTemplateKey;
  card: CardInput;
  readingText: string;
  siteUrl: string;
  topicLabel?: string;
}): Promise<Blob> {
  const { canvas, ctx, tpl, W } = await drawBase(options.template, options.topicLabel ?? "", options.siteUrl);
  const cardImg = await loadImage(options.card.image).catch(() => null);
  drawCard(ctx, cardImg, 300, 380, 480, 720, -2, tpl.panelBorder, isReversed(options.card));

  ctx.textAlign = "center";
  ctx.fillStyle = tpl.text;
  const nameLine = options.card.orientationLabel
    ? `${options.card.nameZh} · ${options.card.orientationLabel}`
    : options.card.nameZh;
  fitFont(ctx, nameLine, 820, 34, 600, 26);
  ctx.fillText(nameLine, W / 2, 1168);

  drawOrnament(ctx, tpl, 1228);
  // 收藏句依牌義新寫，不擷取解讀片段（readingText 保留參數相容，不再作引言來源）
  const quote = composeCollectQuote([options.card]);
  drawCollectQuote(ctx, tpl, quote, 1408, { x: 70, y: 1243, w: 940, h: 330 });
  return toBlob(canvas);
}

/**
 * 三張版型座標（1080×1920）：
 * 頂部日期/主題 baseline (540,308) 26px；
 * 位置標示 baseline y=420、28px，置於各牌中心 x=204/540/876（字間加空格如「過 去」）；
 * 牌 w=312 h=468、gap=24、x=48/384/720（總寬 984＝畫面寬 91%）、y=440..908，不傾斜（逆位 180°）；
 * 牌名·正逆位單行 baseline y=958、32px（測寬上限 336，縮至 ≥24）；
 * 分隔飾 y=1032；收藏句中心 y=1280（58px/行高92/寬880/≤3行），
 * 柔光襯底外接框 x=70 y=1095 w=940 h=370；落款 baseline (540,1642) 26px。
 */
export async function generateThreeCardShareStoryImage(options: {
  template: ShareTemplateKey;
  cards: CardInput[];
  readingText: string;
  siteUrl: string;
  topicLabel?: string;
}): Promise<Blob> {
  const { canvas, ctx, tpl } = await drawBase(options.template, options.topicLabel ?? "三張牌", options.siteUrl);
  const cards = options.cards.slice(0, 3);
  const imgs = await Promise.all(cards.map((c) => loadImage(c.image).catch(() => null)));
  const CW = 312, CH = 468, GAP = 24, CARD_Y = 440;
  const startX = 48;
  const defaults = ["過去", "現在", "未來"];
  for (let i = 0; i < 3; i += 1) {
    const x = startX + i * (CW + GAP);
    const cx = x + CW / 2;
    ctx.textAlign = "center";
    // 牌陣位置（牌上方小字，字間加空格拉開呼吸感）
    const position = cards[i]?.position ?? defaults[i];
    ctx.fillStyle = tpl.sub;
    fitFont(ctx, position, CW, 28, 400, 22);
    ctx.fillText([...position].join(" "), cx, 420);
    drawCard(ctx, imgs[i], x, CARD_Y, CW, CH, 0, tpl.panelBorder, cards[i] ? isReversed(cards[i]) : false);
    // 牌名 · 正逆位合併單行小字
    if (cards[i]) {
      ctx.fillStyle = tpl.text;
      const nameLine = cards[i].orientationLabel
        ? `${cards[i].nameZh} · ${cards[i].orientationLabel}`
        : cards[i].nameZh;
      fitFont(ctx, nameLine, CW + 24, 32, 600, 24);
      ctx.fillText(nameLine, cx, 958);
    }
  }
  drawOrnament(ctx, tpl, 1032);
  // 收藏句綜合三張牌義新寫，不擷取解讀片段
  const quote = composeCollectQuote(cards);
  drawCollectQuote(ctx, tpl, quote, 1280, { x: 70, y: 1095, w: 940, h: 370 });
  return toBlob(canvas);
}

export type AstroShareCore = {
  /** 太陽／月亮／上升／金星 */
  label: string;
  /** 我的核心個性 等 */
  subtitle: string;
  /** 星座名稱；無法精確判定时傳 null，顯示「待出生時間確認」 */
  sign: string | null;
  /** 星象符號 ♈ 等 */
  symbol?: string;
  /** 簡短人格特色（≤14 字為佳，程式會測寬換行） */
  trait?: string;
};

/**
 * 四核心「我的星座人格」收藏小卡：沿用三款品牌背景，2×2 排列，無厚框。
 * 座標：標題 baseline (540,400) 54px；格子 w=428 h=330、gapX=28 gapY=28、
 * x=98/554、y=452/810（總寬 884）；格內符號 baseline y+78（48px）、
 * 標籤·副標 y+128（27px）、星座名 y+202（56px）、特色 ≤2 行 30px/行高42
 * （1 行 baseline y+272；2 行 y+252、y+294）；
 * 分隔飾 y=1204；收藏句中心 y=1380，柔光襯底外接框 x=70 y=1215 w=940 h=330；
 * 落款 baseline (540,1642) 26px。
 * 不放出生年月日／時間／城市／Email／完整報告；無 QR Code。
 */
export async function generateAstroShareImage(options: {
  template: ShareTemplateKey;
  cores: AstroShareCore[];
  summary: string;
  siteUrl: string;
}): Promise<Blob> {
  const { canvas, ctx, tpl, W } = await drawBase(options.template, "", options.siteUrl);
  ctx.textAlign = "center";
  ctx.fillStyle = tpl.text;
  fitFont(ctx, "我的星座人格", 760, 54);
  ctx.fillText("我的星座人格", W / 2, 400);

  const cellW = 428, cellH = 330, gapX = 28, gapY = 28;
  const startX = 98, startY = 452;
  options.cores.slice(0, 4).forEach((core, i) => {
    const x = startX + (i % 2) * (cellW + gapX);
    const y = startY + Math.floor(i / 2) * (cellH + gapY);
    // 極淡底＋單層細線（去厚框：無內框、無粗邊）
    ctx.fillStyle = tpl.cellFill;
    ctx.beginPath(); ctx.roundRect(x, y, cellW, cellH, 20); ctx.fill();
    ctx.strokeStyle = tpl.hairline; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, cellW, cellH, 20); ctx.stroke();
    const cx = x + cellW / 2;
    ctx.textAlign = "center";
    ctx.fillStyle = tpl.sub;
    ctx.font = `400 48px ${SERIF}`;
    ctx.fillText(core.symbol || "☾", cx, y + 78);
    ctx.fillStyle = tpl.sub;
    const labelLine = `${core.label} · ${core.subtitle}`;
    fitFont(ctx, labelLine, cellW - 56, 27, 400, 22);
    ctx.fillText(labelLine, cx, y + 128);
    ctx.fillStyle = tpl.text;
    const signLine = core.sign ?? "待出生時間確認";
    fitFont(ctx, signLine, cellW - 56, core.sign ? 56 : 36, 600, 28);
    ctx.fillText(signLine, cx, y + 202);
    if (core.trait) {
      ctx.fillStyle = tpl.text;
      ctx.font = `400 30px ${SERIF}`;
      const lines = wrapText(ctx, core.trait, cellW - 72, 2);
      lines.forEach((line, li) =>
        ctx.fillText(line, cx, lines.length === 1 ? y + 272 : y + 252 + li * 42));
    }
  });

  drawOrnament(ctx, tpl, 1204);
  const quote = composeAstroCollectQuote(options.cores, options.summary);
  drawCollectQuote(ctx, tpl, quote, 1380, { x: 70, y: 1215, w: 940, h: 330 });
  return toBlob(canvas);
}

export type ShareFileResult = "shared" | "cancelled" | "unsupported";

/** 裝置是否支援圖片檔案原生分享（iPhone Safari 15+ 等）。 */
export function canShareImageFiles(): boolean {
  if (typeof navigator === "undefined" || !("share" in navigator)) return false;
  const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
  if (!nav.canShare) return false;
  try {
    const probe = new File([new Blob(["x"], { type: "image/png" })], "probe.png", { type: "image/png" });
    return nav.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/**
 * 手機原生分享（檔案）：開啟系統分享選單，可存到照片／傳 IG／Threads。
 * 使用者取消回 "cancelled"（不視為錯誤）；不支援回 "unsupported"，呼叫端改長按儲存或下載。
 * 注意：分享完成不代表已存入相簿，不可宣稱已儲存。
 */
export async function shareImageFile(blob: Blob, filename: string): Promise<ShareFileResult> {
  if (typeof navigator === "undefined" || !("share" in navigator)) return "unsupported";
  const file = new File([blob], filename, { type: blob.type || "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
  if (nav.canShare && !nav.canShare({ files: [file] })) return "unsupported";
  try {
    await navigator.share({ files: [file], title: "宇宙偷偷話" });
    return "shared";
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
    return "unsupported";
  }
}

/** 下載原圖（備用）。iPhone Safari 會走檔案下載，故僅作備用。 */
export function downloadImageBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
