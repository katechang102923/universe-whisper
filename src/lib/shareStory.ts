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
export function extractShareQuote(text: string, fallback = ""): string {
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
      if (combo.length + sentences[j].length > 80) break;
      combo += sentences[j];
      comboScore += score(sentences[j]);
      if (combo.length >= 40 && comboScore > bestScore) {
        best = combo;
        bestScore = comboScore;
      }
    }
  }
  if (best) return best;

  // 全部句子都太短或太長：取分數最高的一句，必要時截到 80 字
  const top = [...sentences].sort((a, b) => score(b) - score(a))[0];
  return top.length > 80 ? `${top.slice(0, 79)}…` : top;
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
  ctx.font = `600 58px ${SERIF}`;
  ctx.fillStyle = tpl.text;
  const nameLine = options.card.orientationLabel
    ? `${options.card.nameZh} · ${options.card.orientationLabel}`
    : options.card.nameZh;
  ctx.fillText(nameLine.slice(0, 16), W / 2, 1216);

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
}): Promise<Blob> {
  const { canvas, ctx, tpl, W } = await drawBase(options.template, "三張牌", options.siteUrl);
  const imgs = await Promise.all(options.cards.slice(0, 3).map((c) => loadImage(c.image).catch(() => null)));
  const CW = 272, CH = 408, GAP = 34;
  const totalW = CW * 3 + GAP * 2;
  const startX = (W - totalW) / 2;
  const rotations = [-3, 0, 3];
  const defaults = ["過去", "現在", "未來"];
  for (let i = 0; i < 3; i += 1) {
    const x = startX + i * (CW + GAP);
    const y = 560 + (i === 1 ? -22 : 0);
    drawCard(ctx, imgs[i], x, y, CW, CH, rotations[i], tpl.panelBorder, options.cards[i]?.orientation === "reversed" || options.cards[i]?.orientationLabel === "逆位");
    ctx.textAlign = "center";
    ctx.font = `400 29px ${SERIF}`;
    ctx.fillStyle = tpl.sub;
    ctx.fillText(options.cards[i]?.position ?? defaults[i], x + CW / 2, y + CH + 58);
    ctx.font = `600 38px ${SERIF}`;
    ctx.fillStyle = tpl.text;
    ctx.fillText(`${options.cards[i]?.nameZh ?? ""}${options.cards[i]?.orientationLabel ? ` · ${options.cards[i].orientationLabel}` : ""}`.slice(0, 10), x + CW / 2, y + CH + 112);
  }
  const quote = extractShareQuote(
    options.readingText,
    "先把眼前最重要的事整理清楚，再慢慢走向下一步，時間會站在你這邊。",
  );
  drawQuote(ctx, tpl, quote, 1330);
  return toBlob(canvas);
}

/** 手機原生分享（檔案）；不支援時回傳 false，呼叫端改走下載。 */
export async function shareImageFile(blob: Blob, filename: string): Promise<boolean> {
  if (typeof navigator === "undefined" || !("share" in navigator)) return false;
  const file = new File([blob], filename, { type: blob.type || "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
  if (nav.canShare && !nav.canShare({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file], title: "宇宙偷偷話" });
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return true;
    return false;
  }
}
