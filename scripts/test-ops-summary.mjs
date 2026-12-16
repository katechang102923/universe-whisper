// 唯讀營運數據 API 驗收（mock 資料，不碰 Firestore）
// 執行：node scripts/test-ops-summary.mjs
import assert from "node:assert";
import {
  verifyOpsToken,
  parseOpsTokens,
  resolveOpsRange,
  buildOpsSummary,
  createRateLimiter,
} from "../src/lib/opsSummary.ts";
import {
  buildPlatformStats,
  buildUtmPostStats,
  buildFunnel,
} from "../src/lib/analyticsAggregate.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`PASS ${name}`); };

// 1. 權杖：未設定 → disabled（503）；錯誤/缺漏 → unauthorized（401）；正確 → ok
check("env 未設定回 disabled，不公開", () => {
  assert.equal(verifyOpsToken("Bearer anything-long-enough", undefined), "disabled");
  assert.equal(verifyOpsToken("Bearer anything-long-enough", ""), "disabled");
  assert.equal(verifyOpsToken(null, "short"), "disabled"); // 過短權杖視為未設定
});
check("未授權拒絕", () => {
  const env = "test-token-0123456789abcdef";
  assert.equal(verifyOpsToken(null, env), "unauthorized");
  assert.equal(verifyOpsToken("Bearer wrong-token-0123456789", env), "unauthorized");
  assert.equal(verifyOpsToken("test-token-0123456789abcdef", env), "unauthorized"); // 缺 Bearer
});
check("授權通過＋多權杖輪替", () => {
  const env = "old-token-0123456789abcdef, new-token-0123456789abcdef";
  assert.equal(verifyOpsToken("Bearer old-token-0123456789abcdef", env), "ok");
  assert.equal(verifyOpsToken("Bearer new-token-0123456789abcdef", env), "ok");
  assert.deepEqual(parseOpsTokens(env).length, 2);
});

// 2. 日期範圍（台灣時間，today 注入）
check("range 解析", () => {
  const today = "2026-12-17";
  assert.deepEqual(resolveOpsRange({ range: "today" }, today).dates, ["2026-12-17"]);
  assert.deepEqual(resolveOpsRange({ range: "yesterday" }, today).dates, ["2026-12-16"]);
  const w = resolveOpsRange({ range: "7d" }, today);
  assert.equal(w.start, "2026-12-11"); assert.equal(w.end, "2026-12-17"); assert.equal(w.dates.length, 7);
  assert.equal(resolveOpsRange({ range: "14d" }, today).dates.length, 14);
  assert.equal(resolveOpsRange({ range: "30d" }, today).dates.length, 30);
  assert.equal(resolveOpsRange({}, today).range, "today"); // 預設今天
});
check("自訂日期與錯誤輸入", () => {
  const c = resolveOpsRange({ from: "2026-12-10", to: "2026-12-12" }, "2026-12-17");
  assert.equal(c.range, "custom"); assert.equal(c.dates.length, 3);
  assert.equal(resolveOpsRange({ from: "2026/12/10", to: "2026-12-12" }, "2026-12-17").ok, false);
  assert.equal(resolveOpsRange({ range: "90d" }, "2026-12-17").ok, false);
  assert.equal(resolveOpsRange({ from: "2026-11-01", to: "2026-12-17" }, "2026-12-17").ok, false); // >31 天
});

// 3. 限流
check("rate limit", () => {
  const limiter = createRateLimiter(3, 60_000);
  assert.equal(limiter.allow("1.2.3.4", 0), true);
  assert.equal(limiter.allow("1.2.3.4", 1), true);
  assert.equal(limiter.allow("1.2.3.4", 2), true);
  assert.equal(limiter.allow("1.2.3.4", 3), false);
  assert.equal(limiter.allow("5.6.7.8", 3), true); // 不同 IP 不受影響
  assert.equal(limiter.allow("1.2.3.4", 61_000), true); // 視窗過後恢復
});

// 4. 彙總一致性：用與後台相同的彙總函式組 mock 每日資料，API 彙總數字須一致
const utm = { utmSource: "threads", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "20261216_1230_tarot01" };
const events = [
  { eventType: "session_start", sessionId: "s1", anonymousId: "a1", path: "/tarot", ...utm },
  { eventType: "page_view", sessionId: "s1", anonymousId: "a1", path: "/tarot", ...utm },
  { eventType: "draw_start", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot", ...utm },
  { eventType: "free_draw", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot", spread: "three", ...utm },
  { eventType: "paywall_click", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot", ...utm },
  { eventType: "checkout_start", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot", ...utm },
  // QA 測試事件（應排除）
  { eventType: "session_start", sessionId: "sq", anonymousId: "aq", path: "/tarot", isTest: true, utmSource: "threads", utmMedium: "organic_social", utmCampaign: "qa-test", utmContent: "qa_20261216" },
  { eventType: "page_view", sessionId: "sq", anonymousId: "aq", path: "/tarot", isTest: true, utmSource: "threads", utmMedium: "organic_social", utmCampaign: "qa-test", utmContent: "qa_20261216" },
];
const orders = [
  { id: "o1", merchantTradeNo: "UWTEST1", status: "paid", amount: 49, productKind: "tarot", redeemCodeId: "code1", paidDay: "2026-12-16", createdDay: "2026-12-16", ...utm },
  { id: "o1dup", merchantTradeNo: "UWTEST1", status: "paid", amount: 49, productKind: "tarot", redeemCodeId: "code1", paidDay: "2026-12-16", createdDay: "2026-12-16", ...utm }, // 重複訂單去重
];

function mockDay(includeTest) {
  return {
    visitors: 1, pageViews: 1, tarotSingleSuccess: 0, tarotThreeSuccess: 1, freeSuccess: 1,
    paidAttempts: 1, paidSuccess: 1, tarotDrawSuccess: 2, revenue: 49,
    astroProfilePageViews: 0, astroProfileFreeSuccess: 0, astroProfileAttempts: 0,
    astroProfilePaidSuccess: 0, astroProfileSuccess: 0, astroProfileRevenue: 0,
    hasRawData: true, sourceStats: [], popularFeatureStats: [], paymentSourceStats: [],
    utmContentStats: buildUtmPostStats(events, orders, { includeTest }),
    platformStats: buildPlatformStats(events, orders, { includeTest }),
    funnelTarot: buildFunnel(events, orders, { product: "tarot", includeTest }),
    funnelAstro: buildFunnel(events, orders, { product: "astro", includeTest }),
  };
}

check("彙總數字與後台彙總函式一致、訂單去重", () => {
  const byDate = new Map([["2026-12-16", mockDay(false)]]);
  const s = buildOpsSummary(byDate, { range: "yesterday", start: "2026-12-16", end: "2026-12-16", dates: ["2026-12-16"], includeTest: false });
  assert.equal(s.totals.visitors, 1);
  assert.equal(s.totals.freeDrawsCompleted, 1);
  assert.equal(s.totals.threeDraws, 1);
  assert.equal(s.totals.paywallClicks, 1);
  assert.equal(s.totals.checkoutStarts, 1);
  assert.equal(s.totals.paidOrders, 1);
  assert.equal(s.totals.deliveredOrders, 1);
  assert.equal(s.totals.revenue, 49);
  const threads = s.platforms.find((p) => p.platform === "Threads");
  assert.equal(threads.visitors, 1); // QA 訪客已排除
  assert.equal(threads.paidOrders, 1);
  assert.equal(s.posts.length, 1); // qa-test 貼文已排除
  assert.equal(s.posts[0].utmContent, "20261216_1230_tarot01");
  assert.equal(s.posts[0].paidOrders, 1);
  assert.equal(s.posts[0].socialViews, null); // 未取得不填 0
  const paidStep = s.funnelTarot.steps.find((x) => x.key === "paid");
  assert.equal(paidStep.count, 1);
});

check("includeTest=1 才包含測試資料", () => {
  const byDate = new Map([["2026-12-16", mockDay(true)]]);
  const s = buildOpsSummary(byDate, { range: "yesterday", start: "2026-12-16", end: "2026-12-16", dates: ["2026-12-16"], includeTest: true });
  const threads = s.platforms.find((p) => p.platform === "Threads");
  assert.equal(threads.visitors, 2);
  assert.equal(s.posts.length, 2);
});

// 5. 回應無個資欄位
check("回應不含個資欄位", () => {
  const byDate = new Map([["2026-12-16", mockDay(false)]]);
  const s = buildOpsSummary(byDate, { range: "yesterday", start: "2026-12-16", end: "2026-12-16", dates: ["2026-12-16"], includeTest: false });
  const json = JSON.stringify(s);
  for (const banned of ["buyerEmail", "email", "birth", "redeemCode", "merchantTradeNo", "anonymousId", "sessionId", "lineUserId", "ipHash", "question"]) {
    assert.ok(!json.includes(`"${banned}"`), `回應不應含 ${banned}`);
  }
});

console.log(`\n全部 ${passed} 項 PASS`);
