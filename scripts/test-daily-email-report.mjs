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
normalizeImprovementNotes,
improvementNotesFingerprint,
computeVisitorRetention,
rateOrNull,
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

// 7. 營運改善區塊：來源 / 開始完成率 / 流失 / 社群 / 新回訪 / 付費轉換 / 改善項目
const ev2 = (id, type, extra = {}) => ({ eventType: type, sessionId: `s-${id}`, anonymousId: id, path: "/tarot", ...extra});
const threadsUtm = { utmSource: "threads", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "20261216_1500_tarot01"};
const igUtm = { utmSource: "instagram", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "20261216_2000_ig01"};
const events2 = [
ev2("a1", "session_start", threadsUtm), ev2("a1", "page_view", threadsUtm),
ev2("a1", "draw_start", { source: "tarot", ...threadsUtm}),
ev2("a1", "free_draw", { source: "tarot", spread: "three", ...threadsUtm}),
ev2("a1", "paywall_click", { source: "tarot", ...threadsUtm}),
ev2("a1", "checkout_start", { source: "tarot", ...threadsUtm}),
ev2("a2", "session_start", threadsUtm), ev2("a2", "page_view", threadsUtm),
ev2("a3", "session_start", igUtm), ev2("a3", "page_view", igUtm),
ev2("a3", "draw_start", { source: "tarot", ...igUtm}),
ev2("a4", "session_start"), ev2("a4", "page_view"),
ev2("a4", "draw_start", { source: "tarot"}),
ev2("a4", "free_draw", { source: "tarot", spread: "single"}),
];
const orders2 = [
{ id: "o2", merchantTradeNo: "UWTEST2", status: "paid", amount: 49, productKind: "tarot", redeemCodeId: "code2", paidDay: "2026-12-16", createdDay: "2026-12-16", ...threadsUtm},
];
function improvementReport(extras) {
const byDate = new Map(dailyReportDates("2026-12-16").map((d) => [d, emptyDay()]));
byDate.set("2026-12-16", mockDay({
visitors: 4, pageViews: 4, tarotSingleSuccess: 1, tarotThreeSuccess: 1, freeSuccess: 2,
utmContentStats: buildUtmPostStats(events2, orders2, { includeTest: false}),
platformStats: buildPlatformStats(events2, orders2, { includeTest: false}),
funnelTarot: buildFunnel(events2, orders2, { product: "tarot", includeTest: false}),
funnelAstro: buildFunnel(events2, orders2, { product: "astro", includeTest: false}),
}));
return buildDailyReportData(byDate, "2026-12-16", { excludedAdminTest: 0}, extras);
}
const retention2 = computeVisitorRetention([
{ dateKey: "2026-12-10", eventType: "page_view", anonymousId: "a1", path: "/"},
{ dateKey: "2026-12-16", eventType: "page_view", anonymousId: "a1", path: "/tarot"},
{ dateKey: "2026-12-16", eventType: "page_view", anonymousId: "a2", path: "/tarot"},
{ dateKey: "2026-12-16", eventType: "page_view", anonymousId: "a3", path: "/tarot"},
{ dateKey: "2026-12-16", eventType: "page_view", anonymousId: "a4", path: "/tarot"},
], "2026-12-16");

check("營運改善：真實訪客與來源占比", () => {
const imp = improvementReport({ retention: retention2}).improvement;
assert.equal(imp.visitors.total, 4);
assert.deepEqual(
imp.visitors.sources.map((s) => [s.platform, s.visitors, s.share]),
[["Threads", 2, "50%"], ["Instagram", 1, "25%"], ["直接進站", 1, "25%"]],
);
});
check("營運改善：免費抽牌開始率與完成率", () => {
const imp = improvementReport({}).improvement;
assert.equal(imp.freeDraw.drawStarts, 3);
assert.equal(imp.freeDraw.completed, 2);
assert.equal(imp.freeDraw.startRate, "75%");
assert.equal(imp.freeDraw.completionRate, "66.7%");
});
check("營運改善：漏斗各階段流失數/率與最大流失", () => {
const imp = improvementReport({}).improvement;
assert.deepEqual(
imp.churn.tarot.map((s) => [s.count, s.dropFromPrev, s.dropRate]),
[[4, null, null], [3, 1, "25%"], [2, 1, "33.3%"], [1, 1, "50%"], [1, 0, "0%"], [1, 0, "0%"], [1, 0, "0%"]],
);
assert.equal(imp.churn.biggestDrop.drop, 1);
assert.equal(imp.churn.biggestDrop.product, "塔羅");
});
check("營運改善：社群導流各平台與各篇貼文", () => {
const imp = improvementReport({}).improvement;
const threads = imp.social.platforms.find((r) => r.platform === "Threads");
assert.deepEqual([threads.visitors, threads.freeDraws, threads.drawRate, threads.paidOrders, threads.paidRate], [2, 1, "50%", 1, "50%"]);
const fb = imp.social.platforms.find((r) => r.platform === "Facebook");
assert.equal(fb.visitors, 0);
assert.equal(fb.drawRate, null); // 分母 0 未取得，不填 0%
const post = imp.social.posts.find((r) => r.utmContent === "20261216_1500_tarot01");
assert.equal(post.visitors, 2);
assert.equal(post.socialViews, null); // 社群瀏覽未取得
assert.equal(post.drawRate, "50%");
});
check("營運改善：新訪客與回訪率、付費轉換率", () => {
const imp = improvementReport({ retention: retention2}).improvement;
assert.deepEqual(
[imp.retention.visitors, imp.retention.newVisitors, imp.retention.returningVisitors, imp.retention.newRate, imp.retention.returningRate],
[4, 3, 1, "75%", "25%"],
);
assert.deepEqual(imp.paidConversion, {
visitorToPaid: "25%",
freeDrawToPaid: "50%",
paywallClickToCheckout: "100%",
checkoutToPaid: "100%",
});
});
check("營運改善：改善項目進 Email（HTML 與純文字）", () => {
const report = improvementReport({
retention: retention2,
settingsRaw: {
improvementNotes: "首頁免費抽牌入口放大｜開始率待觀察\n- Threads 貼文統一加 UTM",
improvementNotesDate: "2026-12-16",
},
});
assert.equal(report.improvement.notes.status, "available");
assert.deepEqual(report.improvement.notes.items, [
{ item: "首頁免費抽牌入口放大", result: "開始率待觀察"},
{ item: "Threads 貼文統一加 UTM", result: null},
]);
const html = buildDailyReportEmailHtml(report);
const text = buildDailyReportEmailText(report);
for (const s of ["營運改善", "真實訪客與來源", "免費抽牌開始率", "使用者流失", "社群導流成效", "新訪客與回訪", "付費轉換率", "前一天改善項目與結果", "首頁免費抽牌入口放大", "結果：開始率待觀察", "結果：未取得", "最大流失階段"]) {
assert.ok(html.includes(s), `HTML 應含 ${s}`);
assert.ok(text.includes(s), `純文字應含 ${s}`);
}
});

// 8. 未取得標示：分母 0 / 事件缺漏 / 無改善項目，不填 0
check("無資料時營運改善全標未取得不填 0%", () => {
const byDate = new Map(dailyReportDates("2026-12-16").map((d) => [d, emptyDay()]));
const report = buildDailyReportData(byDate, "2026-12-16", null);
const imp = report.improvement;
assert.equal(imp.freeDraw.startRate, null);
assert.equal(imp.freeDraw.completionRate, null);
assert.equal(imp.retention, null);
assert.equal(imp.notes.status, "missing");
assert.deepEqual(Object.values(imp.paidConversion), [null, null, null, null]);
const text = buildDailyReportEmailText(report);
assert.ok(text.includes("免費抽牌開始率：未取得"));
assert.ok(text.includes("新訪客與回訪率：未取得"));
assert.ok(text.includes("訪客→付費 未取得"));
assert.ok(text.includes("未取得（尚未填寫改善項目）"));
assert.ok(text.includes("improvementNotes")); // 填寫方式提示
const html = buildDailyReportEmailHtml(report);
assert.ok(html.includes("營運改善") && html.includes("未取得（尚未填寫改善項目）"));
});
check("draw_start 未記錄時開始/完成率未取得、流失不呈負數", () => {
const byDate = new Map(dailyReportDates("2026-12-16").map((d) => [d, emptyDay()]));
byDate.set("2026-12-16", mockDay({
funnelTarot: { product: "tarot", steps: [
{ key: "visitors", label: "網站訪客（人）", count: 5, rateFromPrev: "—"},
{ key: "started", label: "開始抽牌／四核心查詢", count: 0, rateFromPrev: "0%"},
{ key: "free_done", label: "完成免費體驗", count: 3, rateFromPrev: "0%"},
]},
}));
const imp = buildDailyReportData(byDate, "2026-12-16", null).improvement;
assert.equal(imp.freeDraw.startRate, null);
assert.equal(imp.freeDraw.completionRate, null);
assert.ok(imp.freeDraw.note.includes("draw_start"));
assert.equal(imp.churn.tarot[2].dropFromPrev, null); // 後段大於前段
assert.ok(imp.churn.note.includes("未取得"));
});
check("rateOrNull 分母 0 回 null", () => {
assert.equal(rateOrNull(0, 0), null);
assert.equal(rateOrNull(1, 0), null);
assert.equal(rateOrNull(0, 5), "0%");
});

// 9. 改善項目解析與日期規則
check("改善項目格式：字串 / 陣列 / 物件", () => {
assert.deepEqual(
normalizeImprovementNotes({ improvementNotes: ["項目A｜結果：有效", { item: "項目B", outcome: "無效"}, "項目C"]}, "2026-12-16").items,
[
{ item: "項目A", result: "有效"},
{ item: "項目B", result: "無效"},
{ item: "項目C", result: null},
],
);
assert.equal(normalizeImprovementNotes(null, "2026-12-16").status, "missing");
assert.equal(normalizeImprovementNotes({ improvementNotes: "  \n "}, "2026-12-16").status, "missing");
});
check("改善項目日期：未來 / 已寄出標未取得，晚填仍顯示", () => {
const future = normalizeImprovementNotes(
{ improvementNotes: "明日項目", improvementNotesDate: "2026-12-17"}, "2026-12-16");
assert.equal(future.status, "missing");
assert.ok(future.reason.includes("晚於報表日"));
const reported = normalizeImprovementNotes(
{ improvementNotes: "舊項目", improvementNotesDate: "2026-12-15", improvementNotesReportedFor: "2026-12-15"},
"2026-12-16");
assert.equal(reported.status, "missing");
assert.ok(reported.reason.includes("已於"));
const late = normalizeImprovementNotes(
{ improvementNotes: "晚填項目｜已上線", improvementNotesDate: "2026-12-15"}, "2026-12-16");
assert.equal(late.status, "available");
assert.equal(late.date, "2026-12-15");
// 寄送後新填（無日期）不受 reportedFor 影響
const fresh = normalizeImprovementNotes(
{ improvementNotes: "新項目", improvementNotesReportedFor: "2026-12-16"}, "2026-12-17");
assert.equal(fresh.status, "available");
});
check("改善項目指紋：內容變更可偵測（清空保護）", () => {
const a = { improvementNotes: "項目A", improvementNotesDate: "2026-12-16"};
assert.equal(improvementNotesFingerprint(a), improvementNotesFingerprint({ ...a}));
assert.notEqual(
improvementNotesFingerprint(a),
improvementNotesFingerprint({ improvementNotes: "項目B", improvementNotesDate: "2026-12-16"}),
);
});

// 10. 新/回訪判定口徑
check("新/回訪：窗口邊界與 QA/管理員頁面排除", () => {
const r = computeVisitorRetention([
{ dateKey: "2026-11-16", eventType: "page_view", anonymousId: "edge", path: "/"}, // 往前 30 天邊界，算曾出現
{ dateKey: "2026-11-15", eventType: "page_view", anonymousId: "old", path: "/"}, // 窗口外
{ dateKey: "2026-12-16", eventType: "page_view", anonymousId: "edge", path: "/"},
{ dateKey: "2026-12-16", eventType: "page_view", anonymousId: "old", path: "/"},
{ dateKey: "2026-12-16", eventType: "page_view", anonymousId: "qa", path: "/", isTest: true},
{ dateKey: "2026-12-16", eventType: "page_view", anonymousId: "admin", path: "/admin/usage"},
{ dateKey: "2026-12-16", eventType: "draw_start", anonymousId: "drawonly", path: "/tarot"},
], "2026-12-16");
assert.deepEqual([r.visitors, r.newVisitors, r.returningVisitors], [2, 1, 1]);
const none = computeVisitorRetention([], "2026-12-16");
assert.deepEqual([none.visitors, none.newRate, none.returningRate], [0, null, null]);
});

console.log(`\n全部 ${passed} 項 PASS`);
