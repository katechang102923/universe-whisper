// 每日營運報表 Email 自動寄送驗收（mock 資料，不碰 Firestore、不真實寄信）
// 執行：node scripts/test-daily-email-report.mjs
import assert from "node:assert";
import {
verifyCronSecret,
normalizeDailyReportSettings,
buildDailyReportSubject,
reportDateFor,
dailyReportDates,
nextDailyReportSendTaipei,
decideDailyReportClaim,
sendWithRetry,
buildDailyReportData,
formatDelta,
} from "../src/lib/dailyEmailReport.ts";
import { buildOpsSummary} from "../src/lib/opsSummary.ts";
import {
buildPlatformStats,
buildUtmPostStats,
buildFunnel,
} from "../src/lib/analyticsAggregate.ts";
import {
buildDailyReportEmailHtml,
buildDailyReportEmailText,
} from "../src/lib/adminStatsEmail.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`PASS ${name}`);};
const checkAsync = async (name, fn) => { await fn(); passed += 1; console.log(`PASS ${name}`);};

// 1. Cron 驗證：未設定 CRON_SECRET → disabled（503）；錯誤 → unauthorized；正確 → ok
check("CRON_SECRET 未設定拒絕執行（不公開觸發）", () => {
assert.equal(verifyCronSecret(`Bearer ${"cron-secret-value"}`, undefined), "disabled");
assert.equal(verifyCronSecret(`Bearer ${"cron-secret-value"}`, ""), "disabled");
});
check("未授權拒絕", () => {
assert.equal(verifyCronSecret(null, "cron-secret-value"), "unauthorized");
  assert.equal(verifyCronSecret("Bearer wrong-secret", "cron-secret-value"), "unauthorized");
assert.equal(verifyCronSecret("cron-secret-value", "cron-secret-value"), "unauthorized"); // 缺 Bearer
});
check("授權通過", () => {
assert.equal(verifyCronSecret(`Bearer ${"cron-secret-value"}`, "cron-secret-value"), "ok");
});

// 2. 設定預設：無文件時開啟、寄預設信箱；開關關閉不寄（enabled=false）
check("設定預設開啟與預設收件信箱", () => {
const s = normalizeDailyReportSettings(null);
assert.equal(s.enabled, true);
assert.equal(s.recipient, "ciut0000@gmail.com");
});
check("開關關閉與自訂收件信箱", () => {
const s = normalizeDailyReportSettings({ enabled: false, recipient: "ops@example.com"});
assert.equal(s.enabled, false); // cron 讀到 false 即跳過寄送
assert.equal(s.recipient, "ops@example.com");
// 無效信箱回退預設，不寄到錯誤地址
assert.equal(normalizeDailyReportSettings({ recipient: "not-an-email"}).recipient, "ciut0000@gmail.com");
});

// 3. 主旨與日期（前一天、台灣時間）
check("主旨格式", () => {
assert.equal(buildDailyReportSubject("2026-12-16"), "每日營運報表｜2026/12/16");
assert.equal(buildDailyReportSubject("2026-12-16", true), "每日營運報表｜2026/12/16");
});
check("報表日期與 7 天窗", () => {
assert.equal(reportDateFor("2026-12-17"), "2026-12-16");
assert.equal(reportDateFor("2027-01-01"), "2026-12-31");
const dates = dailyReportDates("2026-12-16");
assert.equal(dates.length, 7);
assert.equal(dates[0], "2026-12-10");
assert.equal(dates[6], "2026-12-16");
});
check("下次預計寄送（台灣 00:05）", () => {
// 台灣 2026-12-17 06:53（UTC 12-16 22:53）→ 下次 12-18 00:05
assert.equal(nextDailyReportSendTaipei(new Date("2026-12-16T22:53:00Z")), "2026-12-18 00:05");
// 台灣 2026-12-17 00:01（UTC 12-16 16:01）→ 今天 00:05
assert.equal(nextDailyReportSendTaipei(new Date("2026-12-16T16:01:00Z")), "2026-12-17 00:05");
});

// 4. 防重複 claim
check("同一天防重複寄送", () => {
const now = Date.parse("2026-12-17T00:05:00+08:00");
assert.equal(decideDailyReportClaim(null, now).action, "send");
assert.deepEqual(decideDailyReportClaim({ status: "sent"}, now), { action: "skip", reason: "already_sent"});
assert.deepEqual(
decideDailyReportClaim({ status: "sending", claimedAtMs: now - 60_000}, now),
{ action: "skip", reason: "in_progress"},
);
// 失敗 / 開關曾關閉 / claim 逾時可重跑
assert.equal(decideDailyReportClaim({ status: "failed"}, now).action, "send");
assert.equal(decideDailyReportClaim({ status: "skipped_disabled"}, now).action, "send");
assert.equal(decideDailyReportClaim({ status: "sending", claimedAtMs: now - 16 * 60_000}, now).action, "send");
});

// 5. 有限重試
await checkAsync("寄送失敗有限重試後成功", async () => {
let calls = 0;
const result = await sendWithRetry(
async () => (++calls < 3? { ok: false, errorMsg: "Resend HTTP 500"}: { ok: true, messageId: "m1"}),
{ sleep: async () => {}},
);
assert.equal(result.ok, true);
assert.equal(result.attempts, 3);
assert.equal(calls, 3);
});
await checkAsync("重試上限不無限寄送", async () => {
let calls = 0;
const result = await sendWithRetry(
async () => { calls += 1; return { ok: false, errorMsg: "down"};},
{ sleep: async () => {}},
);
assert.equal(result.ok, false);
assert.equal(result.attempts, 3);
assert.equal(calls, 3);
});

// 6. 統計共用：報表數字與唯讀 API buildOpsSummary 一致
const utm = { utmSource: "threads", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "20261216_1230_tarot01"};
const events = [
{ eventType: "session_start", sessionId: "s1", anonymousId: "a1", path: "/tarot",...utm},
{ eventType: "page_view", sessionId: "s1", anonymousId: "a1", path: "/tarot",...utm},
{ eventType: "draw_start", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot",...utm},
{ eventType: "free_draw", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot", spread: "three",...utm},
{ eventType: "paywall_click", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot",...utm},
{ eventType: "checkout_start", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot",...utm},
{ eventType: "session_start", sessionId: "sq", anonymousId: "aq", path: "/tarot", isTest: true, utmSource: "threads", utmMedium: "organic_social", utmCampaign: "qa-test", utmContent: "qa_20261216"},
];
const orders = [
{ id: "o1", merchantTradeNo: "UWTEST1", status: "paid", amount: 49, productKind: "tarot", redeemCodeId: "code1", paidDay: "2026-12-16", createdDay: "2026-12-16",...utm},
];
function mockDay(overrides = {}) {
return {
visitors: 1, pageViews: 1, tarotSingleSuccess: 0, tarotThreeSuccess: 1, freeSuccess: 1,
paidAttempts: 1, paidSuccess: 1, tarotDrawSuccess: 2, revenue: 49,
astroProfilePageViews: 0, astroProfileFreeSuccess: 0, astroProfileAttempts: 0,
astroProfilePaidSuccess: 0, astroProfileSuccess: 0, astroProfileRevenue: 0,
hasRawData: true, sourceStats: [], popularFeatureStats: [],
paymentSourceStats: [{ label: "塔羅抽牌", count: 1, ratio: "100%", revenue: 49}],
utmContentStats: buildUtmPostStats(events, orders, { includeTest: false}),
platformStats: buildPlatformStats(events, orders, { includeTest: false}),
funnelTarot: buildFunnel(events, orders, { product: "tarot", includeTest: false}),
funnelAstro: buildFunnel(events, orders, { product: "astro", includeTest: false}),
...overrides,
};
}
const emptyDay = () => mockDay({
visitors: 0, pageViews: 0, tarotThreeSuccess: 0, freeSuccess: 0, paidAttempts: 0,
paidSuccess: 0, tarotDrawSuccess: 0, revenue: 0, hasRawData: false,
paymentSourceStats: [],
utmContentStats: [], platformStats: buildPlatformStats([], [], {}),
funnelTarot: buildFunnel([], [], { product: "tarot"}),
funnelAstro: buildFunnel([], [], { product: "astro"}),
});

check("報表統計與後台/API 共用定義一致", () => {
const byDate = new Map(dailyReportDates("2026-12-16").map((d) => [d, emptyDay()]));
byDate.set("2026-12-16", mockDay());
const report = buildDailyReportData(byDate, "2026-12-16", { excludedAdminTest: 5});
const api = buildOpsSummary(byDate, {
range: "yesterday", start: "2026-12-16", end: "2026-12-16",
dates: ["2026-12-16"], includeTest: false,
});
assert.deepEqual(report.summary.totals, api.totals);
assert.deepEqual(report.summary.platforms, api.platforms);
assert.deepEqual(report.summary.posts, api.posts);
assert.equal(report.summary.totals.visitors, 1); // QA 訪客已排除
assert.equal(report.summary.totals.paidOrders, 1);
assert.equal(report.summary.totals.revenue, 49);
assert.equal(report.productRevenue[0].label, "塔羅抽牌");
assert.equal(report.excludedAdminTest7d, 5);
assert.equal(report.trend.length, 7);
assert.equal(report.trend[6].date, "2026-12-16");
assert.equal(report.prevTotals.visitors, 0);
});

check("無訪客無營收仍可組裝報表", () => {
const byDate = new Map(dailyReportDates("2026-12-16").map((d) => [d, emptyDay()]));
const report = buildDailyReportData(byDate, "2026-12-16", null);
assert.equal(report.summary.totals.visitors, 0);
assert.equal(report.summary.totals.revenue, 0);
assert.equal(report.excludedAdminTest7d, null); // 未取得不填 0
const html = buildDailyReportEmailHtml(report);
assert.ok(html.includes("每日營運報表"));
assert.ok(html.includes("未取得")); // QA 排除未取得
});

check("Email 內容含必要區塊且社群數據標未取得", () => {
const byDate = new Map(dailyReportDates("2026-12-16").map((d) => [d, emptyDay()]));
byDate.set("2026-12-16", mockDay());
const report = buildDailyReportData(byDate, "2026-12-16", { excludedAdminTest: 5});
const html = buildDailyReportEmailHtml(report);
const text = buildDailyReportEmailText(report);
for (const section of ["昨日摘要", "各商品收入", "訪客來源與各平台轉換", "各篇社群貼文 UTM 導流", "消費轉換漏斗（塔羅）", "消費轉換漏斗（四核心）", "最近 7 天趨勢", "未取得", "Threads", "20261216_1230_tarot01"]) {
assert.ok(html.includes(section), `HTML 應含 ${section}`);
assert.ok(text.includes(section), `純文字應含 ${section}`);
}
// 不含個資/金鑰欄位
for (const banned of ["buyerEmail", "redeemCode", "merchantTradeNo", "RESEND_API_KEY", "CRON_SECRET"]) {
assert.ok(!html.includes(banned) &&!text.includes(banned), `不應含 ${banned}`);
}
});

check("前一日比較格式", () => {
assert.equal(formatDelta(3, 2), "+1（+50%）");
assert.equal(formatDelta(1, 2), "-1（-50%）");
assert.equal(formatDelta(0, 0), "±0");
assert.equal(formatDelta(2, 0), "+2（前日為 0）");
});

console.log(`\n全部 ${passed} 項 PASS`);
