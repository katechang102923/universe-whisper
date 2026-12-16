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
*/
import { createHash, timingSafeEqual} from "node:crypto";
import { addTaipeiDays, buildOpsSummary, type OpsSummary} from "./opsSummary.ts";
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
};

export function buildDailyReportData(
byDate: Map<string, RawDayMetrics>,
reportDate: string,
diagnostics?: Pick<RawStatsDiagnostics, "excludedAdminTest"> | null,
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
