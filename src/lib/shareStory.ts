/**
 * 社群分享圖（IG 限動 1080×1920）程式合成。
 * 背景為預先生成的三款品牌模板，程式只合成牌面與文字，不消耗 AI 額度。
 * 版面避開 IG 上下介面安全區（約上 250px／下 250px 不放重要內容）。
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
  /** 引言底襯（半透明，確保不與插畫重疊難讀） */
  panel: string;
  panelBorder: string;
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

const EMOTIONAL_WORDS = [
  "心", "等", "放下", "勇氣", "溫柔", "自己", "時間", "答案", "靠近", "離開",
  "想念", "害怕", "相信", "慢慢", "今晚", "星星", "月亮", "光", "路", "選擇",
  "值得", "不必", "不用", "允許", "休息", "呼吸", "感受", "在乎", "真心",
];

/**
 * 從實際解讀擷取 40–80 字最有情緒共鳴的完整句子組合。
 * 過濾制式 AI 開頭，優先挑有情感詞、長度適中的句子，不改寫原意。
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
    for (const word of EMOTIONAL_WORDS) if (s.includes(word)) value += 2;
    if (s.length >= 14 && s.length <= 42) value += 3;
    if (/你/.test(s)) value += 1;
    if (/應該|必須|一定要|保證|注定/.test(s)) value -= 3;
    return value;
  };

  // 以每個句子為起點，組出 40–80 字的連續組合，取分數最高者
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

  // 全部句子都太短或太長：取分數最高的一句，必要時截到 80 字
  const top = [...sentences].sort((a, b) => score(b) - score(a))[0];
  return top.length > maxChars ? `${top.slice(0, maxChars - 1)}…` : top;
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
        document.fonts.load(`600 56px ${SERIF}`),
        document.fonts.load(`400 44px ${SERIF}`),
      ]),
      new Promise((resolve) => window.setTimeout(resolve, 1500)),
    ]);
  } catch { /* 字體載入失敗時用 serif fallback，中文仍可顯示 */ }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const char of text) {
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

type CardInput = { nameZh: string; orientationLabel?: string; orientation?: "upright" | "reversed"; position?: string; image: string };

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

  // 小 Logo＋名稱（安全區下方，不搶焦點）
  ctx.textAlign = "center";
  try {
    const logo = await loadImage("/images/brand/logo-mark.webp");
    ctx.save();
    ctx.beginPath(); ctx.arc(W / 2, 322, 34, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(logo, W / 2 - 34, 288, 68, 68);
    ctx.restore();
    ctx.strokeStyle = tpl.panelBorder; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(W / 2, 322, 34, 0, Math.PI * 2); ctx.stroke();
  } catch { /* logo optional */ }
  ctx.font = `600 42px ${SERIF}`;
  ctx.fillStyle = tpl.text;
  ctx.fillText("宇 宙 偷 偷 話", W / 2, 412);
  const now = new Date();
  ctx.font = `400 29px ${SERIF}`;
  ctx.fillStyle = tpl.sub;
  ctx.fillText(
    `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}${topicLabel ? ` · ${topicLabel}` : ""}`,
    W / 2, 458,
  );

  // 底部網址（下安全區上方，低調可辨）
  ctx.font = `400 30px ${SERIF}`;
  ctx.fillStyle = tpl.sub;
  ctx.fillText(siteUrl.replace(/^https?:\/\//, ""), W / 2, 1632);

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
  // 逆位：牌面本身旋轉 180°（再疊加版式微傾），與結果頁正逆位一致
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

function drawQuote(
  ctx: CanvasRenderingContext2D,
  tpl: ReturnType<typeof getShareTemplate>,
  quote: string,
  centerY: number,
) {
  const W = 1080;
  ctx.font = `400 45px ${SERIF}`;
  const lines = wrapText(ctx, quote, 740, 4);
  const lineHeight = 76;
  const panelH = lines.length * lineHeight + 72;
  const panelX = 120, panelW = W - 240, panelY = centerY - panelH / 2;
  ctx.fillStyle = tpl.panel;
  ctx.beginPath();
  ctx.roundRect(panelX, panelY, panelW, panelH, 18);
  ctx.fill();
  ctx.strokeStyle = tpl.panelBorder; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(panelX + 10, panelY + 10, panelW - 20, panelH - 20, 12);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = tpl.text;
  lines.forEach((line, i) => {
    ctx.fillText(line, W / 2, panelY + 84 + i * lineHeight);
  });
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("分享圖產生失敗，請稍後再試。"))),
      "image/png",
    );
  });
}

export async function generateShareStoryImage(options: {
  template: ShareTemplateKey;
  card: CardInput;
  readingText: string;
  siteUrl: string;
  topicLabel?: string;
}): Promise<Blob> {
  const { canvas, ctx, tpl, W } = await drawBase(options.template, options.topicLabel ?? "", options.siteUrl);
  const cardImg = await loadImage(options.card.image).catch(() => null);
  const CARD_W = 400, CARD_H = 600;
  drawCard(ctx, cardImg, (W - CARD_W) / 2, 520, CARD_W, CARD_H, -2, tpl.panelBorder, options.card.orientation === "reversed" || options.card.orientationLabel === "逆位");

  ctx.textAlign = "center";
  ctx.fillStyle = tpl.text;
  const nameLine = options.card.orientationLabel
    ? `${options.card.nameZh} · ${options.card.orientationLabel}`
    : options.card.nameZh;
  fitFont(ctx, nameLine, 820, 58);
  ctx.fillText(nameLine, W / 2, 1216);

  const quote = extractShareQuote(
    options.readingText,
    "先深呼吸，把心放回自己身上。今晚的答案，會用溫柔的方式靠近你。",
  );
  drawQuote(ctx, tpl, quote, 1408);
  return toBlob(canvas);
}

export async function generateThreeCardShareStoryImage(options: {
  template: ShareTemplateKey;
  cards: CardInput[];
  readingText: string;
  siteUrl: string;
  topicLabel?: string;
}): Promise<Blob> {
  // 三張牌獨立版面：位置標示在牌上方、牌名正逆位在下方兩行、綜合文案 40–60 字
  const { canvas, ctx, tpl, W } = await drawBase(options.template, options.topicLabel ?? "三張牌", options.siteUrl);
  const imgs = await Promise.all(options.cards.slice(0, 3).map((c) => loadImage(c.image).catch(() => null)));
  const CW = 264, CH = 396, GAP = 42;
  const totalW = CW * 3 + GAP * 2;
  const startX = (W - totalW) / 2;
  const defaults = ["過去", "現在", "未來"];
  const cardY = 600;
  for (let i = 0; i < 3; i += 1) {
    const x = startX + i * (CW + GAP);
    const cx = x + CW / 2;
    ctx.textAlign = "center";
    // 牌陣位置（牌上方，小型古金標示）
    const position = options.cards[i]?.position ?? defaults[i];
    ctx.fillStyle = tpl.sub;
    fitFont(ctx, position, CW + 20, 32, 400, 24);
    ctx.fillText(position, cx, cardY - 34);
    drawCard(ctx, imgs[i], x, cardY, CW, CH, 0, tpl.panelBorder, options.cards[i]?.orientation === "reversed" || options.cards[i]?.orientationLabel === "逆位");
    // 中文牌名（測寬縮字）＋正逆位獨立一行
    ctx.fillStyle = tpl.text;
    const name = options.cards[i]?.nameZh ?? "";
    fitFont(ctx, name, CW + 24, 42, 600, 28);
    ctx.fillText(name, cx, cardY + CH + 66);
    if (options.cards[i]?.orientationLabel) {
      ctx.fillStyle = tpl.sub;
      ctx.font = `400 32px ${SERIF}`;
      ctx.fillText(options.cards[i].orientationLabel!, cx, cardY + CH + 118);
    }
  }
  const quote = extractShareQuote(
    options.readingText,
    "先把眼前最重要的事整理清楚，再慢慢走向下一步，時間會站在你這邊。",
    40, 60,
  );
  drawQuote(ctx, tpl, quote, 1372);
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
 * 四核心「我的星座人格」收藏小卡：沿用三款品牌背景，2×2 排列。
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
  fitFont(ctx, "我的星座人格", 760, 66);
  ctx.fillText("我的星座人格", W / 2, 548);

  const cellW = 380, cellH = 300, gapX = 36, gapY = 30;
  const gridW = cellW * 2 + gapX;
  const startX = (W - gridW) / 2;
  const startY = 612;
  options.cores.slice(0, 4).forEach((core, i) => {
    const x = startX + (i % 2) * (cellW + gapX);
    const y = startY + Math.floor(i / 2) * (cellH + gapY);
    ctx.fillStyle = tpl.panel;
    ctx.beginPath(); ctx.roundRect(x, y, cellW, cellH, 16); ctx.fill();
    ctx.strokeStyle = tpl.panelBorder; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x + 8, y + 8, cellW - 16, cellH - 16, 12); ctx.stroke();
    const cx = x + cellW / 2;
    ctx.textAlign = "center";
    // 星象符號
    ctx.fillStyle = tpl.sub;
    ctx.font = `400 54px ${SERIF}`;
    ctx.fillText(core.symbol || "☾", cx, y + 84);
    // 太陽 · 我的核心個性
    ctx.fillStyle = tpl.sub;
    const labelLine = `${core.label} · ${core.subtitle}`;
    fitFont(ctx, labelLine, cellW - 56, 30, 400, 24);
    ctx.fillText(labelLine, cx, y + 138);
    // 星座名（無法精確判定时誠實標示）
    ctx.fillStyle = tpl.text;
    const signLine = core.sign ?? "待出生時間確認";
    fitFont(ctx, signLine, cellW - 56, core.sign ? 52 : 36, 600, 28);
    ctx.fillText(signLine, cx, y + 206);
    // 簡短特色（測寬換行，最多兩行）
    if (core.trait) {
      ctx.fillStyle = tpl.text;
      ctx.font = `400 30px ${SERIF}`;
      const lines = wrapText(ctx, core.trait, cellW - 72, 2);
      lines.forEach((line, li) => ctx.fillText(line, cx, y + 256 + li * 40 - (lines.length - 1) * 20));
    }
  });

  const quote = extractShareQuote(
    options.summary,
    "外表有自己的步調，心裡也有柔軟的角落。這就是我，慢慢成為喜歡的樣子。",
    36, 64,
  );
  drawQuote(ctx, tpl, quote, 1452);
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
