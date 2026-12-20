/**
 * adminStatsEmail.ts
 *
 * 後台統計報表 Email — 只在 server side 呼叫。
 * RESEND_API_KEY / EMAIL_FROM 只在伺服器讀取，不回傳前端、不印出完整金鑰。
 *
 * 與前台「宇宙通行碼」寄送流程完全分離，不共用、不影響。
 */
import {
  buildDailyReportSubject,
  formatDelta,
  type DailyReportData,
} from "./dailyEmailReport.ts";

// ── 型別 ──────────────────────────────────────────────────────────────────────

export type StatsEmailTotals = {
  visitors: number;
  pageViews: number;
  tarotDrawSuccess: number;
  tarotSingleSuccess: number;
  tarotThreeSuccess: number;
  freeSuccess: number;
  paidAttempts: number;
  paidSuccess: number;
  revenue: number;
  astroProfilePageViews: number;
  astroProfileFreeSuccess: number;
  astroProfileAttempts: number;
  astroProfilePaidSuccess: number;
  astroProfileRevenue: number;
};

export type StatsEmailDay = {
  date: string;
  visitors: number;
  pageViews: number;
  tarotSingleSuccess: number;
  tarotThreeSuccess: number;
  astroProfileSuccess: number;
  paidAttempts: number;
  paidSuccess: number;
  revenue: number;
};

export type StatsEmailFeatureRow = { label: string; count: number };

export type StatsEmailDiagnostics = {
  analyticsEventsRead: number;
  rateLimitsRead: number;
  tripleZodiacEventsRead: number;
  paymentOrdersRead: number;
  astroProfileOrdersRead: number;
  excludedAdminTest: number;
};

export type StatsEmailPayload = {
  dateFrom: string;
  dateTo: string;
  source: string; // "raw_events" | "manual_cache"
  totals: StatsEmailTotals;
  days: StatsEmailDay[];
  featureRanking: StatsEmailFeatureRow[];
  diagnostics: StatsEmailDiagnostics;
};

export type SendStatsEmailResult = {
  ok: boolean;
  messageId?: string;
  errorMsg?: string;
};

// ── 工具 ──────────────────────────────────────────────────────────────────────

function n(v: unknown): number {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
}
function fmt(v: unknown): string {
  return n(v).toLocaleString("zh-TW");
}
function money(v: unknown): string {
  return `NT$${Math.max(0, n(v)).toLocaleString("zh-TW")}`;
}
function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] ?? c));
}
function sourceLabel(source: string): string {
  if (source === "manual_cache") return "manual_cache（已保存統計）";
  return "raw_events（原始資料即時計算）";
}
function nowTaipei(): string {
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).format(new Date());
}

const FEATURE_ORDER = ["首頁", "塔羅抽牌", "四核心星座", "今日星座", "其他頁面"];

// ── 主旨 ──────────────────────────────────────────────────────────────────────

export function buildStatsEmailSubject(dateFrom: string, dateTo: string): string {
  return `宇宙偷偷話後台統計報表｜${dateFrom} ～ ${dateTo}`;
}

// ── HTML ──────────────────────────────────────────────────────────────────────

function kvTable(rows: [string, string][]): string {
  return `<table style="width:100%;border-collapse:collapse;margin:0 0 8px;">${rows
    .map(
      ([k, v], i) =>
        `<tr style="background:${i % 2 ? "#f6f4fb" : "#ffffff"};"><td style="padding:8px 12px;font-size:14px;color:#555;border:1px solid #e6e2f0;">${esc(k)}</td><td style="padding:8px 12px;font-size:14px;color:#1a1a2e;font-weight:600;text-align:right;border:1px solid #e6e2f0;">${esc(v)}</td></tr>`,
    )
    .join("")}</table>`;
}

function sectionTitle(title: string): string {
  return `<h2 style="font-size:15px;color:#5b4b9b;margin:24px 0 10px;border-left:4px solid #d8bd70;padding-left:10px;">${esc(title)}</h2>`;
}

export function buildStatsEmailHtml(p: StatsEmailPayload): string {
  const t = p.totals;

  const featureMap = new Map(p.featureRanking.map((r) => [r.label, r.count]));
  const featureRows: [string, string][] = FEATURE_ORDER.map((label) => [label, fmt(featureMap.get(label) ?? 0)]);

  const dailyHeader = ["日期", "訪客", "頁面瀏覽", "單張", "三張", "四核心星座", "付費嘗試", "付費成功", "收入"];
  const dailyRowsHtml = p.days
    .map((d, i) => {
      const cells = [
        d.date,
        fmt(d.visitors),
        fmt(d.pageViews),
        fmt(d.tarotSingleSuccess),
        fmt(d.tarotThreeSuccess),
        fmt(d.astroProfileSuccess),
        fmt(d.paidAttempts),
        fmt(d.paidSuccess),
        money(d.revenue),
      ];
      return `<tr style="background:${i % 2 ? "#f6f4fb" : "#ffffff"};">${cells
        .map((c, ci) => `<td style="padding:6px 8px;font-size:12px;color:#1a1a2e;border:1px solid #e6e2f0;text-align:${ci === 0 ? "left" : "right"};white-space:nowrap;">${esc(String(c))}</td>`)
        .join("")}</tr>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="zh-TW">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>後台統計報表</title></head>
<body style="background:#f0eef7;color:#1a1a2e;font-family:'Helvetica Neue',Arial,'PingFang TC','Microsoft JhengHei',sans-serif;margin:0;padding:0;">
  <div style="max-width:680px;margin:0 auto;padding:28px 18px;">
    <p style="font-size:11px;letter-spacing:0.28em;color:#9b8fd4;text-transform:uppercase;margin:0 0 6px;">宇宙偷偷話 · Admin</p>
    <h1 style="font-size:22px;font-weight:700;color:#2a2150;margin:0 0 4px;">後台統計報表</h1>
    <p style="font-size:13px;color:#7a6fa0;margin:0 0 18px;">${esc(p.dateFrom)} ～ ${esc(p.dateTo)}</p>

    ${kvTable([
      ["查詢日期區間", `${p.dateFrom} ～ ${p.dateTo}`],
      ["統計產生時間", `${nowTaipei()}（Asia/Taipei）`],
      ["資料來源", sourceLabel(p.source)],
    ])}

    ${sectionTitle("查詢區間摘要")}
    ${kvTable([
      ["訪客", fmt(t.visitors)],
      ["頁面瀏覽", fmt(t.pageViews)],
      ["完成抽牌", fmt(t.tarotDrawSuccess)],
      ["免費成功", fmt(t.freeSuccess)],
      ["付費嘗試", fmt(t.paidAttempts)],
      ["付費成功", fmt(t.paidSuccess)],
      ["收入", money(t.revenue)],
    ])}

    ${sectionTitle("免費功能使用")}
    ${kvTable([
      ["免費單張抽牌", fmt(t.tarotSingleSuccess)],
      ["免費三張抽牌", fmt(t.tarotThreeSuccess)],
      ["免費四核心星座解析", fmt(t.astroProfileFreeSuccess)],
    ])}

    ${sectionTitle("頁面瀏覽排行")}
    ${kvTable(featureRows)}

    ${sectionTitle("四核心星座統計")}
    ${kvTable([
      ["頁面瀏覽", fmt(t.astroProfilePageViews)],
      ["免費成功", fmt(t.astroProfileFreeSuccess)],
      ["付費嘗試", fmt(t.astroProfileAttempts)],
      ["付費成功", fmt(t.astroProfilePaidSuccess)],
      ["收入", money(t.astroProfileRevenue)],
    ])}

    ${sectionTitle("每日明細")}
    <div style="overflow-x:auto;">
      <table style="width:100%;border-collapse:collapse;">
        <thead><tr style="background:#2a2150;">${dailyHeader
          .map((h, i) => `<th style="padding:7px 8px;font-size:12px;color:#fff;border:1px solid #3a2f66;text-align:${i === 0 ? "left" : "right"};white-space:nowrap;">${esc(h)}</th>`)
          .join("")}</tr></thead>
        <tbody>${dailyRowsHtml || `<tr><td colspan="9" style="padding:10px;font-size:12px;color:#888;border:1px solid #e6e2f0;text-align:center;">查無原始資料</td></tr>`}</tbody>
      </table>
    </div>

    ${sectionTitle("統計診斷摘要")}
    ${kvTable([
      ["analytics_events 讀取筆數", fmt(p.diagnostics.analyticsEventsRead)],
      ["rate_limits 讀取筆數", fmt(p.diagnostics.rateLimitsRead)],
      ["triple_zodiac_events 讀取筆數", fmt(p.diagnostics.tripleZodiacEventsRead)],
      ["paymentOrders 讀取筆數", fmt(p.diagnostics.paymentOrdersRead)],
      ["astroProfileOrders 讀取筆數", fmt(p.diagnostics.astroProfileOrdersRead)],
      ["admin/test 排除筆數", fmt(p.diagnostics.excludedAdminTest)],
    ])}

    <p style="margin-top:28px;font-size:12px;color:#9088ab;text-align:center;border-top:1px solid #e0dcec;padding-top:16px;">
      宇宙偷偷話 · 管理後台統計報表<br/>此信件由後台手動觸發寄出，僅供管理用途。
    </p>
  </div>
</body>
</html>`;
}

// ── 純文字版 ──────────────────────────────────────────────────────────────────

export function buildStatsEmailText(p: StatsEmailPayload): string {
  const t = p.totals;
  const featureMap = new Map(p.featureRanking.map((r) => [r.label, r.count]));
  const lines: string[] = [
    "宇宙偷偷話後台統計報表",
    `查詢日期區間：${p.dateFrom} ～ ${p.dateTo}`,
    `統計產生時間：${nowTaipei()}（Asia/Taipei）`,
    `資料來源：${sourceLabel(p.source)}`,
    "",
    "【查詢區間摘要】",
    `訪客：${fmt(t.visitors)}`,
    `頁面瀏覽：${fmt(t.pageViews)}`,
    `完成抽牌：${fmt(t.tarotDrawSuccess)}`,
    `免費成功：${fmt(t.freeSuccess)}`,
    `付費嘗試：${fmt(t.paidAttempts)}`,
    `付費成功：${fmt(t.paidSuccess)}`,
    `收入：${money(t.revenue)}`,
    "",
    "【免費功能使用】",
    `免費單張抽牌：${fmt(t.tarotSingleSuccess)}`,
    `免費三張抽牌：${fmt(t.tarotThreeSuccess)}`,
    `免費四核心星座解析：${fmt(t.astroProfileFreeSuccess)}`,
    "",
    "【頁面瀏覽排行】",
    ...FEATURE_ORDER.map((label) => `${label}：${fmt(featureMap.get(label) ?? 0)}`),
    "",
    "【四核心星座統計】",
    `頁面瀏覽：${fmt(t.astroProfilePageViews)}`,
    `免費成功：${fmt(t.astroProfileFreeSuccess)}`,
    `付費嘗試：${fmt(t.astroProfileAttempts)}`,
    `付費成功：${fmt(t.astroProfilePaidSuccess)}`,
    `收入：${money(t.astroProfileRevenue)}`,
    "",
    "【每日明細】日期 / 訪客 / 頁面瀏覽 / 單張 / 三張 / 四核心星座 / 付費嘗試 / 付費成功 / 收入",
    ...p.days.map(
      (d) =>
        `${d.date} | ${fmt(d.visitors)} | ${fmt(d.pageViews)} | ${fmt(d.tarotSingleSuccess)} | ${fmt(d.tarotThreeSuccess)} | ${fmt(d.astroProfileSuccess)} | ${fmt(d.paidAttempts)} | ${fmt(d.paidSuccess)} | ${money(d.revenue)}`,
    ),
    "",
    "【統計診斷摘要】",
    `analytics_events 讀取筆數：${fmt(p.diagnostics.analyticsEventsRead)}`,
    `rate_limits 讀取筆數：${fmt(p.diagnostics.rateLimitsRead)}`,
    `triple_zodiac_events 讀取筆數：${fmt(p.diagnostics.tripleZodiacEventsRead)}`,
    `paymentOrders 讀取筆數：${fmt(p.diagnostics.paymentOrdersRead)}`,
    `astroProfileOrders 讀取筆數：${fmt(p.diagnostics.astroProfileOrdersRead)}`,
    `admin/test 排除筆數：${fmt(p.diagnostics.excludedAdminTest)}`,
  ];
  return lines.join("\n");
}

// ── 寄送（Resend，server-only）────────────────────────────────────────────────

async function sendViaResend(opts: {
  to: string;
  subject: string;
  html: string;
  text: string;
  logLabel: string;
}): Promise<SendStatsEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromAddr = process.env.EMAIL_FROM || "宇宙偷偷話 <noreply@universewhisper.com>";

  if (!apiKey) {
    console.error("[AdminStatsEmail] Missing env RESEND_API_KEY", { hasApiKey: false });
    return { ok: false, errorMsg: "Email 服務尚未設定（缺少 RESEND_API_KEY）" };
  }

  const { subject, html, text } = opts;

  console.log("[AdminStatsEmail] send start", {
    to: opts.to,
    label: opts.logLabel,
    subject,
    keyPrefix: apiKey.slice(0, 4) + "…", // 只印前 4 碼
  });

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromAddr, to: [opts.to], subject, html, text }),
    });

    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as { id?: string };
      console.log("[AdminStatsEmail] success", { to: opts.to, id: json.id });
      return { ok: true, messageId: json.id };
    }

    const errText = await res.text().catch(() => "");
    let parsed: { message?: string } = {};
    try { parsed = JSON.parse(errText); } catch { /* ignore */ }
    console.error("[AdminStatsEmail] resend failed", { statusCode: res.status, message: parsed.message ?? errText.slice(0, 200) });
    return { ok: false, errorMsg: `Resend HTTP ${res.status}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[AdminStatsEmail] exception", { error: msg });
    return { ok: false, errorMsg: msg.slice(0, 200) };
  }
}

export async function sendStatsReportEmail(opts: {
to: string;
payload: StatsEmailPayload;
}): Promise<SendStatsEmailResult> {
return sendViaResend({
to: opts.to,
subject: buildStatsEmailSubject(opts.payload.dateFrom, opts.payload.dateTo),
html: buildStatsEmailHtml(opts.payload),
text: buildStatsEmailText(opts.payload),
logLabel: `manual ${opts.payload.dateFrom}~${opts.payload.dateTo} ${opts.payload.source}`,
});
}

// ── 每日營運報表（自動排程寄送；沿用上方品牌化版型）──────────────────────────
// 數據由 dailyEmailReport.buildDailyReportData 組裝，統計定義與後台 /
// 唯讀營運 API 共用（computeRawStats + buildOpsSummary），每次執行即時計算，
// 不使用手動保存的舊快取。無法取得的社群數據標「未取得」，不填 0。

function dailyTable(headers: string[], rows: string[][]): string {
const head = headers
.map(
(h, i) =>
`<th style="padding:7px 8px;font-size:12px;color:#fff;border:1px solid #3a2f66;text-align:${i === 0? "left": "right"};white-space:nowrap;">${esc(h)}</th>`,
)
.join("");
const body = rows.length
? rows
.map(
(cells, ri) =>
`<tr style="background:${ri % 2? "#f6f4fb": "#ffffff"};">${cells
.map(
(c, ci) =>
`<td style="padding:6px 8px;font-size:12px;color:#1a1a2e;border:1px solid #e6e2f0;text-align:${ci === 0? "left": "right"};white-space:nowrap;">${esc(c)}</td>`,
)
.join("")}</tr>`,
)
.join("")
: `<tr><td colspan="${headers.length}" style="padding:10px;font-size:12px;color:#888;border:1px solid #e6e2f0;text-align:center;">無紀錄</td></tr>`;
return `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;"><thead><tr style="background:#2a2150;">${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function socialCell(v: number | null | undefined): string {
return v === null || v === undefined? "未取得": fmt(v);
}

/** 比率 / 計數無法取得（null）一律標「未取得」，不填 0 / 0% */
function rateCell(v: string | null | undefined): string {
return v === null || v === undefined? "未取得": v;
}
function countCell(v: number | null | undefined): string {
return v === null || v === undefined? "未取得": fmt(v);
}

function subTitle(title: string): string {
return `<h3 style="font-size:13px;color:#2a2150;margin:16px 0 8px;">${esc(title)}</h3>`;
}
function noteLine(text: string): string {
return `<p style="font-size:12px;color:#7a6fa0;margin:6px 0 0;">${esc(text)}</p>`;
}

const IMPROVEMENT_FILL_HINT =
"填寫方式：Firestore 文件 admin_email_report_settings/daily 的 improvementNotes 欄位，每行一項「項目｜結果」，另填 improvementNotesDate（執行日期 YYYY-MM-DD）；自動寄送成功後系統會清空並標記寄出日期。";

/** 營運改善區塊（HTML）：判讀層，數字沿用既有統計定義 */
function improvementHtml(report: DailyReportData): string {
const imp = report.improvement;
const churnRows = (stages: typeof imp.churn.tarot) =>
stages.map((s) => [
s.label,
fmt(s.count),
countCell(s.dropFromPrev),
rateCell(s.dropRate),
rateCell(s.retentionRate),
]);
const notesHtml =
imp.notes.status === "available"
? `${noteLine(`執行日期：${imp.notes.date?? report.reportDate}`)}<ul style="margin:8px 0;padding-left:20px;">${imp.notes.items
.map(
(n) =>
`<li style="font-size:13px;color:#1a1a2e;margin:4px 0;">${esc(n.item)} — 結果：${esc(n.result?? "未取得")}</li>`,
)
.join("")}</ul>`
: `${kvTable([["前一天改善項目與結果", `未取得（${imp.notes.reason?? "尚未填寫改善項目"}）`]])}${noteLine(IMPROVEMENT_FILL_HINT)}`;

return `${sectionTitle("營運改善")}
${subTitle("真實訪客與來源")}
${kvTable([
["真實訪客（排除 QA／管理員測試）", report.hasRawData? fmt(imp.visitors.total): "未取得（查無原始資料）"],
])}
${dailyTable(
["來源", "訪客", "占比"],
imp.visitors.sources.map((s) => [s.platform, fmt(s.visitors), rateCell(s.share)]),
)}
${noteLine("占比分母為各平台訪客加總（同一訪客同日可歸入多個平台），與不重複訪客總數口徑不同。")}

${subTitle("免費抽牌開始率與完成率")}
${kvTable([
["開始抽牌", countCell(imp.freeDraw.drawStarts)],
["完成免費抽牌", countCell(imp.freeDraw.completed)],
["開始率（開始／訪客）", rateCell(imp.freeDraw.startRate)],
["完成率（完成／開始）", rateCell(imp.freeDraw.completionRate)],
])}
${imp.freeDraw.note? noteLine(imp.freeDraw.note): ""}

${subTitle("使用者流失階段（塔羅漏斗）")}
${dailyTable(["階段", "數量", "流失數", "流失率", "留存率"], churnRows(imp.churn.tarot))}
${subTitle("使用者流失階段（四核心漏斗）")}
${dailyTable(["階段", "數量", "流失數", "流失率", "留存率"], churnRows(imp.churn.astro))}
${noteLine("四核心漏斗首階段為全站訪客，首段流失含未進入四核心者；最大流失階段以塔羅主漏斗判定。")}
${kvTable([
[
"最大流失階段",
imp.churn.biggestDrop
? `${imp.churn.biggestDrop.product}：${imp.churn.biggestDrop.fromLabel} → ${imp.churn.biggestDrop.toLabel}，流失 ${fmt(imp.churn.biggestDrop.drop)}（${imp.churn.biggestDrop.dropRate}）`
: "未取得",
],
])}
${imp.churn.note? noteLine(imp.churn.note): ""}

${subTitle("社群導流成效（各平台）")}
${dailyTable(
["平台", "訪客", "完成抽牌", "抽牌率", "成功付款", "付款率", "營收"],
imp.social.platforms.map((r) => [
r.platform,
fmt(r.visitors),
fmt(r.freeDraws),
rateCell(r.drawRate),
fmt(r.paidOrders),
rateCell(r.paidRate),
money(r.revenue),
]),
)}
${subTitle("社群導流成效（各篇貼文）")}
${dailyTable(
["平台｜貼文編號", "社群瀏覽", "導入訪客", "完成抽牌", "抽牌率", "成功訂單", "營收"],
imp.social.posts.map((r) => [
`${r.platform}｜${r.utmContent || "（無編號）"}${r.attributionLevel === "platform"? "（平台層級）": ""}`,
socialCell(r.socialViews),
fmt(r.visitors),
fmt(r.freeDraws),
rateCell(r.drawRate),
fmt(r.paidOrders),
money(r.revenue),
]),
)}
${noteLine("社群瀏覽／按讚／留言／分享無平台授權串接，標「未取得」；無 UTM 導流紀錄時貼文表為空。")}

${subTitle("新訪客與回訪率")}
${
imp.retention
? kvTable([
[`新訪客（近 ${imp.retention.lookbackDays} 天內首次出現）`, `${fmt(imp.retention.newVisitors)}（${rateCell(imp.retention.newRate)}）`],
[`回訪客（近 ${imp.retention.lookbackDays} 天內曾出現）`, `${fmt(imp.retention.returningVisitors)}（${rateCell(imp.retention.returningRate)}）`],
])
: kvTable([["新訪客與回訪率", "未取得（訪客歷史查詢未取得）"]])
}
${noteLine("以既有訪客識別判定（LINE／匿名 ID 優先）；無持久匿名 ID 者可能高估新訪客。")}

${subTitle("付費轉換率")}
${kvTable([
["訪客→付費", rateCell(imp.paidConversion.visitorToPaid)],
["免費抽牌完成→付費", rateCell(imp.paidConversion.freeDrawToPaid)],
["付費點擊→結帳", rateCell(imp.paidConversion.paywallClickToCheckout)],
["結帳→成功付款", rateCell(imp.paidConversion.checkoutToPaid)],
])}

${subTitle("前一天改善項目與結果")}
${notesHtml}`;
}

/** 營運改善區塊（純文字版） */
function improvementTextLines(report: DailyReportData): string[] {
const imp = report.improvement;
const churnLine = (label: string, stages: typeof imp.churn.tarot) =>
stages.length
? `${label}：${stages
.map((s, i) =>
i === 0
? `${s.label} ${fmt(s.count)}`
: `${s.label} ${fmt(s.count)}（流失 ${countCell(s.dropFromPrev)}，${rateCell(s.dropRate)}）`,
)
.join(" → ")}`
: `${label}：未取得`;
return [
"營運改善",
"真實訪客與來源",
`真實訪客（排除 QA／管理員測試）：${report.hasRawData? fmt(imp.visitors.total): "未取得（查無原始資料）"}`,
`訪客來源：${imp.visitors.sources.length? imp.visitors.sources.map((s) => `${s.platform} ${fmt(s.visitors)}（${rateCell(s.share)}）`).join("、"): "未取得"}`,
"（占比分母為各平台訪客加總，同一訪客同日可歸入多個平台）",
"免費抽牌開始率與完成率",
`免費抽牌開始率：${rateCell(imp.freeDraw.startRate)}（開始 ${countCell(imp.freeDraw.drawStarts)}／訪客 ${fmt(imp.freeDraw.visitors)}）`,
`免費抽牌完成率：${rateCell(imp.freeDraw.completionRate)}（完成 ${countCell(imp.freeDraw.completed)}／開始 ${countCell(imp.freeDraw.drawStarts)}）`,
...(imp.freeDraw.note? [`（${imp.freeDraw.note}）`]: []),
churnLine("使用者流失階段（塔羅）", imp.churn.tarot),
churnLine("使用者流失階段（四核心）", imp.churn.astro),
"（四核心漏斗首階段為全站訪客，首段流失含未進入四核心者；最大流失階段以塔羅主漏斗判定）",
`最大流失階段：${imp.churn.biggestDrop? `${imp.churn.biggestDrop.product}：${imp.churn.biggestDrop.fromLabel} → ${imp.churn.biggestDrop.toLabel}，流失 ${fmt(imp.churn.biggestDrop.drop)}（${imp.churn.biggestDrop.dropRate}）`: "未取得"}`,
...(imp.churn.note? [`（${imp.churn.note}）`]: []),
"社群導流成效（各平台）｜平台 | 訪客 | 完成抽牌 | 抽牌率 | 成功付款 | 付款率 | 營收",
...imp.social.platforms.map(
(r) =>
`${r.platform} | ${fmt(r.visitors)} | ${fmt(r.freeDraws)} | ${rateCell(r.drawRate)} | ${fmt(r.paidOrders)} | ${rateCell(r.paidRate)} | ${money(r.revenue)}`,
),
"社群導流成效（各篇貼文）｜平台｜貼文編號 | 社群瀏覽 | 導入訪客 | 完成抽牌 | 抽牌率 | 成功訂單 | 營收",
...(imp.social.posts.length
? imp.social.posts.map(
(r) =>
`${r.platform}｜${r.utmContent || "（無編號）"}${r.attributionLevel === "platform"? "（平台層級）": ""} | ${socialCell(r.socialViews)} | ${fmt(r.visitors)} | ${fmt(r.freeDraws)} | ${rateCell(r.drawRate)} | ${fmt(r.paidOrders)} | ${money(r.revenue)}`,
)
: ["無 UTM 導流紀錄"]),
"社群瀏覽／按讚／留言／分享無平台授權串接，標「未取得」。",
imp.retention
? `新訪客與回訪率：新訪客 ${fmt(imp.retention.newVisitors)}（${rateCell(imp.retention.newRate)}）｜回訪客 ${fmt(imp.retention.returningVisitors)}（${rateCell(imp.retention.returningRate)}）（近 ${imp.retention.lookbackDays} 天內首次／曾出現）`
: "新訪客與回訪率：未取得（訪客歷史查詢未取得）",
`付費轉換率：訪客→付費 ${rateCell(imp.paidConversion.visitorToPaid)}｜免費抽牌完成→付費 ${rateCell(imp.paidConversion.freeDrawToPaid)}｜付費點擊→結帳 ${rateCell(imp.paidConversion.paywallClickToCheckout)}｜結帳→成功付款 ${rateCell(imp.paidConversion.checkoutToPaid)}`,
"前一天改善項目與結果",
...(imp.notes.status === "available"
? [
`執行日期：${imp.notes.date?? report.reportDate}`,
...imp.notes.items.map((n) => `- ${n.item} — 結果：${n.result?? "未取得"}`),
]
: [`未取得（${imp.notes.reason?? "尚未填寫改善項目"}）`, IMPROVEMENT_FILL_HINT]),
];
}

export function buildDailyReportEmailHtml(report: DailyReportData, isTest = false): string {
const t = report.summary.totals;
const prev = report.prevTotals;
const platforms = report.summary.platforms.filter(
(r) => r.visitors > 0 || r.pageViews > 0 || r.paidOrders > 0 || r.revenue > 0,
);
const posts = report.summary.posts.slice(0, 20);

const platformRows = platforms.map((r) => [
r.platform,
fmt(r.visitors),
fmt(r.sessions),
fmt(r.freeDraws),
fmt(r.astroQueries),
fmt(r.paywallClicks),
fmt(r.checkoutStarts),
fmt(r.paidOrders),
money(r.revenue),
r.drawConversionRate,
r.paymentConversionRate,
]);
const postRows = posts.map((r) => [
`${r.platform}｜${r.utmContent || "（無編號）"}${r.attributionLevel === "platform"? "（平台層級）": ""}`,
socialCell(r.socialViews),
fmt(r.visitors),
fmt(r.freeDraws),
fmt(r.astroQueries),
fmt(r.paywallClicks),
fmt(r.paidOrders),
money(r.revenue),
]);
const funnelRows = (steps: { label: string; count: number; rateFromPrev: string}[]) =>
steps.map((s) => [s.label, fmt(s.count), s.rateFromPrev]);
const trendRows = report.trend.map((d) => [
d.date,
fmt(d.visitors),
fmt(d.pageViews),
fmt(d.freeDraws),
fmt(d.astroQueries),
fmt(d.paidOrders),
money(d.revenue),
]);

return `<!DOCTYPE html>
<html lang="zh-TW">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>每日營運報表</title></head>
<body style="background:#f0eef7;color:#1a1a2e;font-family:'Helvetica Neue',Arial,'PingFang TC','Microsoft JhengHei',sans-serif;margin:0;padding:0;">
<div style="max-width:680px;margin:0 auto;padding:28px 18px;">
<p style="font-size:11px;letter-spacing:0.28em;color:#9b8fd4;text-transform:uppercase;margin:0 0 6px;">宇宙偷偷話 · Daily Report</p>
<h1 style="font-size:22px;font-weight:700;color:#2a2150;margin:0 0 4px;">每日營運報表${isTest? "（測試）": ""}</h1>
<p style="font-size:13px;color:#7a6fa0;margin:0 0 18px;">${esc(report.reportDate)}（Asia/Taipei）</p>

${kvTable([
["報表日期", report.reportDate],
["統計產生時間", `${nowTaipei()}（Asia/Taipei）`],
["資料來源", "raw_events（原始資料即時計算，與後台／唯讀 API 相同定義）"],
["QA／管理員測試排除（近 7 天）", report.excludedAdminTest7d === null? "未取得": `${fmt(report.excludedAdminTest7d)} 筆`],
])}

${sectionTitle("昨日摘要（與前一日比較）")}
${kvTable([
["不重複訪客", `${fmt(t.visitors)}（${formatDelta(t.visitors, prev.visitors)}）`],
["頁面瀏覽", `${fmt(t.pageViews)}（${formatDelta(t.pageViews, prev.pageViews)}）`],
["免費抽牌完成", `${fmt(t.freeDrawsCompleted)}（${formatDelta(t.freeDrawsCompleted, prev.freeDrawsCompleted)}）`],
["免費單張／三張", `${fmt(t.singleDraws)}／${fmt(t.threeDraws)}`],
["四核心查詢", `${fmt(t.astroQueries)}（${formatDelta(t.astroQueries, prev.astroQueries)}）`],
["四核心免費完成", fmt(t.astroFreeComplete)],
["付費按鈕點擊", `${fmt(t.paywallClicks)}（${formatDelta(t.paywallClicks, prev.paywallClicks)}）`],
["綠界結帳啟動", `${fmt(t.checkoutStarts)}（${formatDelta(t.checkoutStarts, prev.checkoutStarts)}）`],
["建立訂單（含未付款）", fmt(report.paidAttempts)],
["成功付款（訂單）", `${fmt(t.paidOrders)}（${formatDelta(t.paidOrders, prev.paidOrders)}）`],
["成功交付（訂單）", fmt(t.deliveredOrders)],
["實際營收", `${money(t.revenue)}（${formatDelta(t.revenue, prev.revenue)}）`],
])}

${sectionTitle("各商品收入")}
${kvTable(
report.productRevenue.length
? report.productRevenue.map(
(r) => [r.label, `${fmt(r.count)} 筆 · ${money(r.revenue)}`] as [string, string],
)
: [["各商品收入", "無成功付款紀錄"]],
)}

${improvementHtml(report)}

${sectionTitle("訪客來源與各平台轉換")}
${dailyTable(
["平台", "訪客", "造訪", "免費抽牌", "四核心", "付費點擊", "結帳啟動", "成功付款", "營收", "抽牌轉換率", "付款轉換率"],
platformRows,
)}

${sectionTitle("各篇社群貼文 UTM 導流")}
${dailyTable(
["平台｜貼文編號", "社群瀏覽", "導入訪客", "完成抽牌", "四核心", "付費點擊", "成功訂單", "營收"],
postRows,
)}
<p style="font-size:12px;color:#7a6fa0;margin:6px 0 0;">社群瀏覽／按讚／留言／分享無平台授權串接，標「未取得」；標示平台層級者為 bio 等共用連結，無法歸因至單篇。</p>

${sectionTitle("消費轉換漏斗（塔羅）")}
${dailyTable(["階段", "數量", "與前一階段"], funnelRows(report.summary.funnelTarot.steps))}

${sectionTitle("消費轉換漏斗（四核心）")}
${dailyTable(["階段", "數量", "與前一階段"], funnelRows(report.summary.funnelAstro.steps))}

${sectionTitle("整體轉換率")}
${kvTable([
["訪客→抽牌", t.conversionRates.visitorToDraw],
["抽牌→付費", t.conversionRates.drawToPaid],
["訪客→付費", t.conversionRates.visitorToPaid],
["付費點擊→結帳", t.conversionRates.paywallClickToCheckout],
["結帳→成功付款", t.conversionRates.checkoutToPaid],
])}

${sectionTitle("最近 7 天趨勢")}
${dailyTable(["日期", "訪客", "頁面瀏覽", "免費抽牌", "四核心查詢", "成功付款", "營收"], trendRows)}

<p style="margin-top:28px;font-size:12px;color:#9088ab;text-align:center;border-top:1px solid #e0dcec;padding-top:16px;">
宇宙偷偷話 · 每日營運報表<br/>此信件由排程自動寄出（台灣時間每日 00:05 結算前一天），僅供管理用途。
</p>
</div>
</body>
</html>`;
}

export function buildDailyReportEmailText(report: DailyReportData, isTest = false): string {
const t = report.summary.totals;
const prev = report.prevTotals;
const platforms = report.summary.platforms.filter(
(r) => r.visitors > 0 || r.pageViews > 0 || r.paidOrders > 0 || r.revenue > 0,
);
const lines: string[] = [
`宇宙偷偷話每日營運報表${isTest? "（測試）": ""}`,
`報表日期：${report.reportDate}（Asia/Taipei）`,
`統計產生時間：${nowTaipei()}（Asia/Taipei）`,
"資料來源：raw_events（原始資料即時計算，與後台／唯讀 API 相同定義）",
`QA／管理員測試排除（近 7 天）：${report.excludedAdminTest7d === null? "未取得": `${fmt(report.excludedAdminTest7d)} 筆`}`,
"",
"昨日摘要（與前一日比較）",
`不重複訪客：${fmt(t.visitors)}（${formatDelta(t.visitors, prev.visitors)}）`,
`頁面瀏覽：${fmt(t.pageViews)}（${formatDelta(t.pageViews, prev.pageViews)}）`,
`免費抽牌完成：${fmt(t.freeDrawsCompleted)}（${formatDelta(t.freeDrawsCompleted, prev.freeDrawsCompleted)}）`,
`免費單張／三張：${fmt(t.singleDraws)}／${fmt(t.threeDraws)}`,
`四核心查詢：${fmt(t.astroQueries)}（${formatDelta(t.astroQueries, prev.astroQueries)}）`,
`四核心免費完成：${fmt(t.astroFreeComplete)}`,
`付費按鈕點擊：${fmt(t.paywallClicks)}（${formatDelta(t.paywallClicks, prev.paywallClicks)}）`,
`綠界結帳啟動：${fmt(t.checkoutStarts)}（${formatDelta(t.checkoutStarts, prev.checkoutStarts)}）`,
`建立訂單（含未付款）：${fmt(report.paidAttempts)}`,
`成功付款（訂單）：${fmt(t.paidOrders)}（${formatDelta(t.paidOrders, prev.paidOrders)}）`,
`成功交付（訂單）：${fmt(t.deliveredOrders)}`,
`實際營收：${money(t.revenue)}（${formatDelta(t.revenue, prev.revenue)}）`,
"",
"各商品收入",
...(report.productRevenue.length
? report.productRevenue.map((r) => `${r.label}：${fmt(r.count)} 筆 · ${money(r.revenue)}`)
: ["無成功付款紀錄"]),
"",
...improvementTextLines(report),
"",
"訪客來源與各平台轉換｜平台 | 訪客 | 造訪 | 免費抽牌 | 四核心 | 付費點擊 | 結帳啟動 | 成功付款 | 營收 | 抽牌轉換率 | 付款轉換率",
...(platforms.length
? platforms.map(
(r) =>
`${r.platform} | ${fmt(r.visitors)} | ${fmt(r.sessions)} | ${fmt(r.freeDraws)} | ${fmt(r.astroQueries)} | ${fmt(r.paywallClicks)} | ${fmt(r.checkoutStarts)} | ${fmt(r.paidOrders)} | ${money(r.revenue)} | ${r.drawConversionRate} | ${r.paymentConversionRate}`,
)
: ["無平台導入紀錄"]),
"",
"各篇社群貼文 UTM 導流｜平台｜貼文編號 | 社群瀏覽 | 導入訪客 | 完成抽牌 | 四核心 | 付費點擊 | 成功訂單 | 營收",
...(report.summary.posts.length
? report.summary.posts
.slice(0, 20)
.map(
(r) =>
`${r.platform}｜${r.utmContent || "（無編號）"}${r.attributionLevel === "platform"? "（平台層級）": ""} | ${socialCell(r.socialViews)} | ${fmt(r.visitors)} | ${fmt(r.freeDraws)} | ${fmt(r.astroQueries)} | ${fmt(r.paywallClicks)} | ${fmt(r.paidOrders)} | ${money(r.revenue)}`,
)
: ["無 UTM 導流紀錄"]),
"社群瀏覽／按讚／留言／分享無平台授權串接，標「未取得」。",
"",
"消費轉換漏斗（塔羅）",
...report.summary.funnelTarot.steps.map((s) => `${s.label}：${fmt(s.count)}（${s.rateFromPrev}）`),
"",
"消費轉換漏斗（四核心）",
...report.summary.funnelAstro.steps.map((s) => `${s.label}：${fmt(s.count)}（${s.rateFromPrev}）`),
"",
"整體轉換率",
`訪客→抽牌：${t.conversionRates.visitorToDraw}`,
`抽牌→付費：${t.conversionRates.drawToPaid}`,
`訪客→付費：${t.conversionRates.visitorToPaid}`,
`付費點擊→結帳：${t.conversionRates.paywallClickToCheckout}`,
`結帳→成功付款：${t.conversionRates.checkoutToPaid}`,
"",
"最近 7 天趨勢｜日期 | 訪客 | 頁面瀏覽 | 免費抽牌 | 四核心查詢 | 成功付款 | 營收",
...report.trend.map(
(d) =>
`${d.date} | ${fmt(d.visitors)} | ${fmt(d.pageViews)} | ${fmt(d.freeDraws)} | ${fmt(d.astroQueries)} | ${fmt(d.paidOrders)} | ${money(d.revenue)}`,
),
];
return lines.join("\n");
}

export async function sendDailyReportEmail(opts: {
to: string;
report: DailyReportData;
isTest?: boolean;
}): Promise<SendStatsEmailResult> {
return sendViaResend({
to: opts.to,
subject: buildDailyReportSubject(opts.report.reportDate, opts.isTest === true),
html: buildDailyReportEmailHtml(opts.report, opts.isTest === true),
text: buildDailyReportEmailText(opts.report, opts.isTest === true),
logLabel: `daily-report ${opts.report.reportDate}${opts.isTest? " test": ""}`,
});
}
