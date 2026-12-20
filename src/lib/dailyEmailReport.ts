/**
* 每日營運報表 Email — 純函式層（可單元測試；不讀寫 Firestore、不寄信）。
*
* 統計定義與後台 / 唯讀營運 API 完全共用：數據由 computeRawStats
* （src/lib/adminStatsFallback.ts）即時計算，再以 buildOpsSummary
* （src/lib/opsSummary.ts）彙總，本檔不建立第二套統計、不使用舊快取。
*
* 排程：Vercel Cron 每日 UTC 16:05（Asia/Taipei 00:05）觸發
* /api/cron/daily-email-report，結算前一天（台灣日期）數據。
* 注意：Vercel Hobby 方案 cron 於排程小時內觸發（非精確分鐘），
* 因此實際寄送可能落在台灣時間 00:00–00:59 之間；報表日期以執行時
* 台灣日期的前一天為準，不受觸發分鐘影響。
*
* 「營運改善」區塊整合於同一封報表（不另外寄信）：真實訪客與來源、
* 免費抽牌開始/完成率、漏斗流失、社群導流、新/回訪、付費轉換率、
* 前一天改善項目與結果（settings doc improvementNotes）。
* 無法取得一律標「未取得」（null），不填 0 / 0%。
*/
import { createHash, timingSafeEqual} from "node:crypto";
import { addTaipeiDays, buildOpsSummary, type OpsSummary} from "./opsSummary.ts";
import { isTestEvent, visitorKeyOf, type AnalyticsEventLike} from "./analyticsAggregate.ts";
import type { RawDayMetrics, RawStatsDiagnostics} from "./adminStatsFallback.ts";

export const DAILY_REPORT_DEFAULT_RECIPIENT = "ciut0000@gmail.com";
export const DAILY_REPORT_SEND_TIME_TAIPEI = "00:05";
export const DAILY_REPORT_CRON_SCHEDULE_UTC = "5 16 * * *";
export const DAILY_REPORT_MAX_SEND_ATTEMPTS = 3;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ── Cron 驗證（CRON_SECRET；未設定回 disabled，呼叫端回 503 不公開執行）────

export function verifyCronSecret(
authorizationHeader: string | null | undefined,
envValue: string | undefined | null,
): "disabled" | "unauthorized" | "ok" {
const secret = (envValue?? "").trim();
if (!secret) return "disabled";
const match = /^Bearer\s+(.+)$/i.exec((authorizationHeader?? "").trim());
if (!match) return "unauthorized";
const presented = createHash("sha256").update(match[1].trim(), "utf8").digest();
const expected = createHash("sha256").update(secret, "utf8").digest();
return timingSafeEqual(presented, expected)? "ok": "unauthorized";
}

// ── 設定（Firestore admin_email_report_settings/daily；無文件時用預設）──────

export type DailyReportSettings = {
enabled: boolean;
recipient: string;
};

export function normalizeDailyReportSettings(
raw: Record<string, unknown> | null | undefined,
): DailyReportSettings {
const recipient =
typeof raw?.recipient === "string" && EMAIL_RE.test(raw.recipient.trim())
? raw.recipient.trim()
: DAILY_REPORT_DEFAULT_RECIPIENT;
return {
// 預設開啟：部署後不需管理員先進後台設定即可自動寄送
enabled: raw?.enabled!== false,
recipient,
};
}

export function isValidReportRecipient(value: unknown): value is string {
return typeof value === "string" && EMAIL_RE.test(value.trim());
}

// ── 主旨 / 日期 ─────────────────────────────────────────────────────────────

/** 主旨：每日營運報表｜YYYY/MM/DD（報表日期＝前一天） */
export function buildDailyReportSubject(reportDate: string, isTest = false): string {
const label = DATE_RE.test(reportDate)? reportDate.replaceAll("-", "/"): reportDate;
return `${isTest? "": ""}每日營運報表｜${label}`;
}

/** 報表日期：執行日（台灣）的前一天 */
export function reportDateFor(todayTaipei: string): string {
return addTaipeiDays(todayTaipei, -1);
}

/** 報表需要的日期窗：報表日往前 7 天（含報表日與前一日比較） */
export function dailyReportDates(reportDate: string): string[] {
return Array.from({ length: 7}, (_, i) => addTaipeiDays(reportDate, i - 6));
}

/**
* 下次預計寄送時間（台灣時間每日 00:05）。
* 回傳台灣時間字串 "YYYY-MM-DD 00:05"；now 注入方便測試。
*/
export function nextDailyReportSendTaipei(now: Date = new Date()): string {
const parts = new Intl.DateTimeFormat("en-CA", {
timeZone: "Asia/Taipei",
year: "numeric",
month: "2-digit",
day: "2-digit",
hour: "2-digit",
minute: "2-digit",
hour12: false,
}).formatToParts(now);
const get = (type: string) => parts.find((p) => p.type === type)?.value?? "00";
const today = `${get("year")}-${get("month")}-${get("day")}`;
const minutes = Number(get("hour")) * 60 + Number(get("minute"));
const sendMinutes = 5; // 00:05
const date = minutes < sendMinutes? today: addTaipeiDays(today, 1);
return `${date} ${DAILY_REPORT_SEND_TIME_TAIPEI}`;
}

// ── 防重複 / 重試決策（純函式；Firestore 交易在 server 層執行）──────────────

export type DailyReportLogStatus =
| "sending"
| "sent"
| "failed"
| "skipped_disabled";

export type DailyReportClaimDecision =
| { action: "send"}
| { action: "skip"; reason: "already_sent" | "in_progress"};

/**
* 同一天防重複：已寄送成功不重寄；寄送中（15 分鐘內 claim）不重複執行；
* 失敗 / 已略過（開關關閉）/ claim 逾時可重新執行（有限重試由寄送迴圈控制）。
*/
export function decideDailyReportClaim(
existing: { status?: string; claimedAtMs?: number | null} | null | undefined,
nowMs: number,
): DailyReportClaimDecision {
if (!existing) return { action: "send"};
if (existing.status === "sent") return { action: "skip", reason: "already_sent"};
if (
existing.status === "sending" &&
typeof existing.claimedAtMs === "number" &&
nowMs - existing.claimedAtMs < 15 * 60_000
) {
return { action: "skip", reason: "in_progress"};
}
return { action: "send"};
}

export type SendAttemptResult = { ok: boolean; messageId?: string; errorMsg?: string};

/**
* 有限次數重試寄送（預設最多 3 次，退避 1s / 3s）。
* send / sleep 注入方便測試；任一次成功即停。
*/
export async function sendWithRetry(
send: (attempt: number) => Promise<SendAttemptResult>,
opts: {
maxAttempts?: number;
sleep?: (ms: number) => Promise<void>;
} = {},
): Promise<SendAttemptResult & { attempts: number}> {
const maxAttempts = Math.max(1, opts.maxAttempts?? DAILY_REPORT_MAX_SEND_ATTEMPTS);
const sleep = opts.sleep?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
let last: SendAttemptResult = { ok: false, errorMsg: "尚未寄送"};
for (let attempt = 1; attempt <= maxAttempts; attempt++) {
try {
last = await send(attempt);
} catch (err) {
last = { ok: false, errorMsg: err instanceof Error? err.message: String(err)};
}
if (last.ok) return {...last, attempts: attempt};
if (attempt < maxAttempts) await sleep(attempt === 1? 1000: 3000);
}
return {...last, attempts: maxAttempts};
}

// ── 營運改善：前一天改善項目（Firestore settings doc 最小填寫機制）────────────
//
// 填寫方式（後台 UI 未接上前，可直接編輯 Firestore 文件
// admin_email_report_settings/daily，或經 updateDailyReportSettings 寫入）：
//   improvementNotes:     字串，每行一項，格式「項目｜結果」（結果可省略）
//                         亦接受陣列：["項目｜結果", { item, result }]
//   improvementNotesDate: "YYYY-MM-DD" 改善項目執行日期（可省略＝報表日）
// 自動寄送成功後 server 層會清空 improvementNotes 並寫入
// improvementNotesReportedFor=<報表日>（內容在寄送期間被改寫則不清，留待次日）；
// 測試寄送不清。無資料 / 日期為未來 / 已寄出過 → 報表標「未取得」，不捏造。

export type ImprovementNoteItem = { item: string; result: string | null};

export type ImprovementNotes = {
status: "available" | "missing";
items: ImprovementNoteItem[];
/** 改善項目執行日期（improvementNotesDate）；未填為 null（視為報表日） */
date: string | null;
/** status=missing 時的原因（顯示於報表「未取得」之後） */
reason: string | null;
};

const IMPROVEMENT_MAX_ITEMS = 20;
const IMPROVEMENT_MAX_CHARS = 500;

function parseImprovementLine(line: string): ImprovementNoteItem | null {
const cleaned = line.trim().replace(/^[-•*]\s*/, "").replace(/^\d+[.、)]\s*/, "");
if (!cleaned) return null;
const sep = cleaned.search(/[｜|]/);
if (sep < 0) return { item: cleaned.slice(0, IMPROVEMENT_MAX_CHARS), result: null};
const item = cleaned.slice(0, sep).trim();
const result = cleaned.slice(sep + 1).trim().replace(/^結果[:：]\s*/, "");
if (!item) return null;
return {
item: item.slice(0, IMPROVEMENT_MAX_CHARS),
result: result? result.slice(0, IMPROVEMENT_MAX_CHARS): null,
};
}

function parseImprovementItems(raw: unknown): ImprovementNoteItem[] {
const items: ImprovementNoteItem[] = [];
const push = (entry: ImprovementNoteItem | null) => {
if (entry && items.length < IMPROVEMENT_MAX_ITEMS) items.push(entry);
};
if (typeof raw === "string") {
for (const line of raw.split(/\r?\n/)) push(parseImprovementLine(line));
} else if (Array.isArray(raw)) {
for (const entry of raw) {
if (typeof entry === "string") {
push(parseImprovementLine(entry));
} else if (entry && typeof entry === "object") {
const obj = entry as Record<string, unknown>;
const itemRaw = obj.item?? obj.title?? obj.text?? obj.name;
const resultRaw = obj.result?? obj.outcome;
if (typeof itemRaw === "string" && itemRaw.trim()) {
push({
item: itemRaw.trim().slice(0, IMPROVEMENT_MAX_CHARS),
result:
typeof resultRaw === "string" && resultRaw.trim()
? resultRaw.trim().slice(0, IMPROVEMENT_MAX_CHARS)
: null,
});
}
}
}
}
return items;
}

function validDateOrNull(v: unknown): string | null {
return typeof v === "string" && DATE_RE.test(v.trim())? v.trim(): null;
}

/**
* 解析 settings doc 的改善項目欄位，判斷是否屬於本次報表。
* 日期晚於報表日（未來項目）或該日期已寄出過（improvementNotesReportedFor）
* 視為未取得；日期早於報表日但尚未寄出（晚填）仍顯示並標明日期。
*/
export function normalizeImprovementNotes(
settingsRaw: Record<string, unknown> | null | undefined,
reportDate: string,
): ImprovementNotes {
const date = validDateOrNull(settingsRaw?.improvementNotesDate);
const items = parseImprovementItems(
settingsRaw?.improvementNotes?? settingsRaw?.improvementItems,
);
if (!items.length) {
return { status: "missing", items: [], date, reason: "尚未填寫改善項目"};
}
if (date && date > reportDate) {
return {
status: "missing",
items: [],
date,
reason: `改善項目日期 ${date} 晚於報表日，待該日結算`,
};
}
const reportedFor = validDateOrNull(settingsRaw?.improvementNotesReportedFor);
if (date && reportedFor && date <= reportedFor) {
return {
status: "missing",
items: [],
date,
reason: `${date} 改善項目已於 ${reportedFor} 報表寄出`,
};
}
return { status: "available", items, date, reason: null};
}

/**
* 改善項目內容指紋：寄送成功後清空前比對，避免清掉寄送期間新填的項目。
*/
export function improvementNotesFingerprint(
settingsRaw: Record<string, unknown> | null | undefined,
): string {
return JSON.stringify({
notes: settingsRaw?.improvementNotes?? settingsRaw?.improvementItems?? null,
date: settingsRaw?.improvementNotesDate?? null,
});
}

// ── 營運改善：新訪客與回訪（沿用既有訪客識別 visitorKeyOf）──────────────────
//
// 回訪＝報表日訪客在往前 lookbackDays 天內曾出現（同 computeRawStats 口徑：
// lineUserId → anonymousId → sessionId → ipHash 去重，排除 QA/管理員測試與
// /admin、/api 頁面）。標示為「近 N 天內首次出現」，不宣稱為終身新訪客；
// 無持久匿名 ID 者（僅 session 識別）可能高估新訪客，報表附註說明。
// 查詢失敗 / 資料截斷由 server 層傳 null，報表標「未取得」不填 0。

export const RETENTION_LOOKBACK_DAYS = 30;

export type VisitorRetention = {
lookbackDays: number;
/** 報表日不重複訪客（與 summary.totals.visitors 同口徑） */
visitors: number;
/** 近 lookbackDays 天內首次出現 */
newVisitors: number;
/** 近 lookbackDays 天內曾出現 */
returningVisitors: number;
newRate: string | null;
returningRate: string | null;
};

export type RetentionEventLike = AnalyticsEventLike & { dateKey?: string | null};

function isPublicEventPath(path?: string | null): boolean {
if (!path) return true;
let pathname = path;
try {
pathname = new URL(path, "https://example.com").pathname;
} catch {
pathname = path.startsWith("/")? path: `/${path}`;
}
return !pathname.startsWith("/admin") && !pathname.startsWith("/api/");
}

/** 分母為 0 / 不適用回 null（報表標「未取得」），不填 0% */
export function rateOrNull(numerator: number, denominator: number): string | null {
if (!denominator || denominator <= 0) return null;
return `${Math.round((numerator / denominator) * 1000) / 10}%`;
}

export function computeVisitorRetention(
events: RetentionEventLike[],
reportDate: string,
lookbackDays: number = RETENTION_LOOKBACK_DAYS,
): VisitorRetention {
const windowStart = addTaipeiDays(reportDate, -lookbackDays);
const seenBefore = new Set<string>();
const todayVisitors = new Set<string>();
for (const e of events) {
if (isTestEvent(e)) continue;
if (e.eventType!== "session_start" && e.eventType!== "page_view") continue;
if (!isPublicEventPath(e.path)) continue;
const dateKey = typeof e.dateKey === "string"? e.dateKey: "";
if (dateKey < windowStart || dateKey > reportDate) continue;
const uid = visitorKeyOf(e);
if (!uid) continue;
if (dateKey === reportDate) todayVisitors.add(uid);
else seenBefore.add(uid);
}
let returningVisitors = 0;
todayVisitors.forEach((uid) => {
if (seenBefore.has(uid)) returningVisitors += 1;
});
const visitors = todayVisitors.size;
const newVisitors = visitors - returningVisitors;
return {
lookbackDays,
visitors,
newVisitors,
returningVisitors,
newRate: rateOrNull(newVisitors, visitors),
returningRate: rateOrNull(returningVisitors, visitors),
};
}

// ── 營運改善區塊組裝（判讀層：只用 buildOpsSummary 既有數字，不建第二套統計）──

export type ChurnStage = {
label: string;
count: number;
/** 與前一階段流失數；首階段 / 計數口徑不一致（後段大於前段）為 null */
dropFromPrev: number | null;
dropRate: string | null;
retentionRate: string | null;
};

export type OpsImprovementSection = {
/** 真實訪客（已排除 QA/管理員測試）與來源占比（分母＝各平台訪客加總） */
visitors: {
total: number;
sources: Array<{ platform: string; visitors: number; share: string | null}>;
};
/** 免費抽牌開始率（開始/訪客）與完成率（完成/開始）；事件缺漏時 null */
freeDraw: {
visitors: number;
drawStarts: number | null;
completed: number | null;
startRate: string | null;
completionRate: string | null;
note: string | null;
};
/** 漏斗各階段流失（塔羅 / 四核心）與最大流失階段 */
churn: {
tarot: ChurnStage[];
astro: ChurnStage[];
biggestDrop: { product: string; fromLabel: string; toLabel: string; drop: number; dropRate: string} | null;
note: string | null;
};
/** 社群導流：各社群平台與各篇貼文（社群瀏覽等無串接為 null＝未取得） */
social: {
platforms: Array<{
platform: string;
visitors: number;
freeDraws: number;
paidOrders: number;
revenue: number;
drawRate: string | null;
paidRate: string | null;
}>;
posts: Array<{
platform: string;
utmContent: string;
attributionLevel: "post" | "platform";
socialViews: number | null;
visitors: number;
freeDraws: number;
paidOrders: number;
revenue: number;
drawRate: string | null;
}>;
};
/** 新訪客與回訪；null＝查詢未取得 */
retention: VisitorRetention | null;
/** 付費轉換率（分母 0 為 null＝未取得，不填 0%） */
paidConversion: {
visitorToPaid: string | null;
freeDrawToPaid: string | null;
paywallClickToCheckout: string | null;
checkoutToPaid: string | null;
};
/** 前一天改善項目與結果 */
notes: ImprovementNotes;
};

const SOCIAL_PLATFORMS = ["Threads", "Instagram", "Facebook", "LINE"];

function churnStages(steps: Array<{ label: string; count: number}>): ChurnStage[] {
return steps.map((step, i) => {
if (i === 0) {
return { label: step.label, count: step.count, dropFromPrev: null, dropRate: null, retentionRate: null};
}
const prev = steps[i - 1].count;
// 後段計數大於前段：事件缺漏或口徑不同（如 draw_start 未記錄），
// 流失無法判定，標未取得，不呈現負流失 / 超過 100% 留存
if (step.count > prev) {
return { label: step.label, count: step.count, dropFromPrev: null, dropRate: null, retentionRate: null};
}
const drop = prev - step.count;
return {
label: step.label,
count: step.count,
dropFromPrev: drop,
dropRate: rateOrNull(drop, prev),
retentionRate: rateOrNull(step.count, prev),
};
});
}

export function buildOpsImprovementSection(
summary: OpsSummary,
extras: {
settingsRaw?: Record<string, unknown> | null;
retention?: VisitorRetention | null;
} = {},
): OpsImprovementSection {
const t = summary.totals;
const reportDate = summary.end;

// 來源占比：同一訪客同日可歸入多個平台，分母用各平台訪客加總並於報表註明
const sourceRows = summary.platforms
.filter((r) => r.visitors > 0)
.sort((a, b) => b.visitors - a.visitors);
const sourceTotal = sourceRows.reduce((s, r) => s + r.visitors, 0);

// 免費抽牌開始/完成：沿用塔羅漏斗 started / free_done 計數
const tarotSteps = summary.funnelTarot.steps;
const stepCount = (key: string): number | null =>
tarotSteps.find((s) => s.key === key)?.count?? null;
const drawStarts = stepCount("started");
const completed = stepCount("free_done");
let freeDrawNote: string | null = null;
let startRate: string | null = null;
let completionRate: string | null = null;
if (drawStarts === null || completed === null) {
freeDrawNote = "漏斗事件未取得";
} else if (drawStarts === 0 && completed > 0) {
freeDrawNote = "draw_start 事件未記錄，開始率與完成率無法判定";
} else if (completed > drawStarts) {
freeDrawNote = "完成數大於開始數（draw_start 記錄不完整），完成率無法判定";
startRate = rateOrNull(drawStarts, t.visitors);
} else {
startRate = rateOrNull(drawStarts, t.visitors);
completionRate = rateOrNull(completed, drawStarts);
}

const tarotChurn = churnStages(tarotSteps);
const astroChurn = churnStages(summary.funnelAstro.steps);
// 最大流失只看塔羅主漏斗：四核心漏斗首階段為全站訪客，
// 與塔羅跨產品比較流失數會失真（四核心各段流失仍於表中呈現）
let biggestDrop: OpsImprovementSection["churn"]["biggestDrop"] = null;
tarotChurn.forEach((stage, i) => {
if (i === 0 || stage.dropFromPrev === null || stage.dropRate === null) return;
if (!biggestDrop || stage.dropFromPrev > biggestDrop.drop) {
biggestDrop = {
product: "塔羅",
fromLabel: tarotChurn[i - 1].label,
toLabel: stage.label,
drop: stage.dropFromPrev,
dropRate: stage.dropRate,
};
}
});
const hasInconsistentStage = [tarotChurn, astroChurn].some((stages) =>
stages.some((s, i) => i > 0 && s.count > stages[i - 1].count),
);

return {
visitors: {
total: t.visitors,
sources: sourceRows.map((r) => ({
platform: r.platform,
visitors: r.visitors,
share: rateOrNull(r.visitors, sourceTotal),
})),
},
freeDraw: {
visitors: t.visitors,
drawStarts,
completed,
startRate,
completionRate,
note: freeDrawNote,
},
churn: {
tarot: tarotChurn,
astro: astroChurn,
biggestDrop,
note: hasInconsistentStage
? "部分階段後段計數大於前段（事件缺漏或口徑不同），該段流失標未取得"
: null,
},
social: {
platforms: SOCIAL_PLATFORMS.map((platform) => {
const row = summary.platforms.find((r) => r.platform === platform);
const visitors = row?.visitors?? 0;
const freeDraws = row?.freeDraws?? 0;
const paidOrders = row?.paidOrders?? 0;
return {
platform,
visitors,
freeDraws,
paidOrders,
revenue: row?.revenue?? 0,
drawRate: rateOrNull(freeDraws, visitors),
paidRate: rateOrNull(paidOrders, visitors),
};
}),
posts: summary.posts.slice(0, 10).map((r) => ({
platform: r.platform,
utmContent: r.utmContent,
attributionLevel: r.attributionLevel,
socialViews: r.socialViews,
visitors: r.visitors,
freeDraws: r.freeDraws,
paidOrders: r.paidOrders,
revenue: r.revenue,
drawRate: rateOrNull(r.freeDraws, r.visitors),
})),
},
retention: extras.retention?? null,
paidConversion: {
visitorToPaid: rateOrNull(t.paidOrders, t.visitors),
freeDrawToPaid: rateOrNull(t.paidOrders, t.freeDrawsCompleted),
paywallClickToCheckout: rateOrNull(t.checkoutStarts, t.paywallClicks),
checkoutToPaid: rateOrNull(t.paidOrders, t.checkoutStarts),
},
notes: normalizeImprovementNotes(extras.settingsRaw, reportDate),
};
}

// ── 報表數據組裝（共用 buildOpsSummary，與後台/API 相同定義）────────────────

export type DailyReportTrendDay = {
date: string;
visitors: number;
pageViews: number;
freeDraws: number;
astroQueries: number;
paidOrders: number;
revenue: number;
};

export type DailyReportData = {
reportDate: string;
prevDate: string;
/** 報表日彙總（平台/貼文/漏斗/轉換率，與唯讀 API 相同結構） */
summary: OpsSummary;
/** 前一日 totals（比較用） */
prevTotals: OpsSummary["totals"];
/** 最近 7 天趨勢（含報表日） */
trend: DailyReportTrendDay[];
/** 各商品收入（付款日歸屬；塔羅抽牌/四核心星座/今日星座/其他） */
productRevenue: Array<{ label: string; count: number; revenue: number}>;
/** 當天建立訂單數（綠界結帳嘗試，含未付款） */
paidAttempts: number;
astroProfilePageViews: number;
astroProfileFreeSuccess: number;
/** 近 7 天 QA/管理員測試排除筆數（diagnostics 為查詢窗彙總） */
excludedAdminTest7d: number | null;
hasRawData: boolean;
/** 營運改善區塊（來源/開始完成率/流失/社群/新回訪/付費轉換/改善項目） */
improvement: OpsImprovementSection;
};

export function buildDailyReportData(
byDate: Map<string, RawDayMetrics>,
reportDate: string,
diagnostics?: Pick<RawStatsDiagnostics, "excludedAdminTest"> | null,
extras?: {
settingsRaw?: Record<string, unknown> | null;
retention?: VisitorRetention | null;
},
): DailyReportData {
const dates = dailyReportDates(reportDate);
const prevDate = addTaipeiDays(reportDate, -1);

const summary = buildOpsSummary(byDate, {
range: "yesterday",
start: reportDate,
end: reportDate,
dates: [reportDate],
includeTest: false,
});
const prev = buildOpsSummary(byDate, {
range: "custom",
start: prevDate,
end: prevDate,
dates: [prevDate],
includeTest: false,
});

const trend: DailyReportTrendDay[] = dates.map((date) => {
const day = byDate.get(date);
return {
date,
visitors: day?.visitors?? 0,
pageViews: day?.pageViews?? 0,
freeDraws: day?.freeSuccess?? 0,
astroQueries: (day?.platformStats?? []).reduce((s, r) => s + r.astroQueries, 0),
paidOrders: day?.paidSuccess?? 0,
revenue: day?.revenue?? 0,
};
});

const raw = byDate.get(reportDate);
return {
reportDate,
prevDate,
summary,
prevTotals: prev.totals,
trend,
productRevenue: (raw?.paymentSourceStats?? []).map((r) => ({
label: r.label,
count: r.count,
revenue: r.revenue,
})),
paidAttempts: raw?.paidAttempts?? 0,
astroProfilePageViews: raw?.astroProfilePageViews?? 0,
astroProfileFreeSuccess: raw?.astroProfileFreeSuccess?? 0,
excludedAdminTest7d:
diagnostics && typeof diagnostics.excludedAdminTest === "number"
? diagnostics.excludedAdminTest
: null,
hasRawData: raw?.hasRawData?? false,
improvement: buildOpsImprovementSection(summary, extras),
};
}

/** 與前一日比較文字：+3（+50%）；前日為 0 時百分比不適用，不捏造 */
export function formatDelta(current: number, previous: number): string {
const diff = current - previous;
const sign = diff > 0? `+${diff}`: `${diff}`;
if (previous === 0) return diff === 0? "±0": `${sign}（前日為 0）`;
const pct = Math.round((diff / previous) * 1000) / 10;
return `${sign}（${pct > 0? "+": ""}${pct}%）`;
}
