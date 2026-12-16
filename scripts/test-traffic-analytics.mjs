// 後台流量來源/社群轉換分析驗收（mock 資料，不碰 Firestore）
// 執行：node scripts/test-traffic-analytics.mjs
import assert from "node:assert";
import { classifyTraffic, attributionLevelOf } from "../src/lib/trafficSource.ts";
import {
  buildPlatformStats,
  buildUtmPostStats,
  buildFunnel,
  dedupeOrders,
} from "../src/lib/analyticsAggregate.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`PASS ${name}`); };

// 1. 來源分類：UTM 優先
check("UTM threads 自然社群", () => {
  const c = classifyTraffic({ utmSource: "threads", utmMedium: "organic_social", referrer: "https://www.google.com/" });
  assert.equal(c.platform, "Threads");
  assert.equal(c.channel, "organic_social");
  assert.equal(c.isPaid, false);
});
check("UTM 付費廣告區分", () => {
  const c = classifyTraffic({ utmSource: "instagram", utmMedium: "paid_social" });
  assert.equal(c.platform, "Instagram");
  assert.equal(c.channel, "paid_ad");
  assert.match(c.label, /付費廣告/);
});
check("Referrer 分類", () => {
  assert.equal(classifyTraffic({ referrer: "https://www.threads.net/@x" }).platform, "Threads");
  assert.equal(classifyTraffic({ referrer: "https://l.instagram.com/?u=x" }).platform, "Instagram");
  assert.equal(classifyTraffic({ referrer: "https://www.facebook.com/" }).platform, "Facebook");
  assert.equal(classifyTraffic({ referrer: "https://liff.line.me/123" }).platform, "LINE");
  assert.equal(classifyTraffic({ referrer: "https://www.google.com.tw/search" }).platform, "Google搜尋");
  assert.equal(classifyTraffic({ referrer: "https://www.bing.com/search" }).platform, "其他搜尋引擎");
  assert.equal(classifyTraffic({ referrer: "https://some-blog.example/post" }).platform, "其他網站推薦");
});
check("直接進站與未知不強制歸類", () => {
  assert.equal(classifyTraffic({}).platform, "直接進站");
  assert.equal(classifyTraffic({ utmSource: "somepartner" }).platform, "未知來源");
  assert.equal(classifyTraffic({ referrer: "https://universe-whisper.vercel.app/tarot" }).platform, "未知來源");
});
check("歸因層級", () => {
  assert.equal(attributionLevelOf("20261216_1230_tarot01"), "post");
  assert.equal(attributionLevelOf("bio"), "platform");
});

// 2. Mock 事件：Threads 貼文導入 → 換頁（UTM 保存）→ 抽牌 → 付費點擊 → 結帳
const utm = { utmSource: "threads", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "20261216_1230_tarot01" };
const events = [
  { eventType: "session_start", sessionId: "s1", anonymousId: "a1", path: "/tarot", ...utm },
  { eventType: "page_view", sessionId: "s1", anonymousId: "a1", path: "/tarot", ...utm },
  { eventType: "page_view", sessionId: "s1", anonymousId: "a1", path: "/tarot/three-card", ...utm }, // 換頁 UTM 不遺失
  { eventType: "draw_start", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot", ...utm },
  { eventType: "free_draw", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot", spread: "three", ...utm },
  { eventType: "paywall_click", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot", ...utm },
  { eventType: "checkout_start", sessionId: "s1", anonymousId: "a1", path: "/tarot", source: "tarot", ...utm },
  // IG bio 平台層級
  { eventType: "session_start", sessionId: "s2", anonymousId: "a2", path: "/tarot", utmSource: "instagram", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "bio" },
  { eventType: "page_view", sessionId: "s2", anonymousId: "a2", path: "/tarot", utmSource: "instagram", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "bio" },
  { eventType: "astro_query", sessionId: "s2", anonymousId: "a2", path: "/astro-profile", source: "astro_profile", utmSource: "instagram", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "bio" },
  { eventType: "astro_free_complete", sessionId: "s2", anonymousId: "a2", path: "/astro-profile", source: "astro_profile", utmSource: "instagram", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "bio" },
  // QA 測試事件（應排除）
  { eventType: "session_start", sessionId: "sq", anonymousId: "aq", path: "/tarot", isTest: true, ...utm },
  { eventType: "free_draw", sessionId: "sq", anonymousId: "aq", path: "/tarot", isTest: true, spread: "single", ...utm },
];

// 3. 訂單：建立時保存 UTM；同一訂單重複文件不重複計算；舊訂單無來源→未知
const orders = [
  { id: "o1", merchantTradeNo: "T1", status: "paid", amount: 49, productKind: "tarot", redeemCodeId: "code1", ...utm },
  { id: "o1dup", merchantTradeNo: "T1", status: "paid", amount: 49, productKind: "tarot", redeemCodeId: "code1", ...utm },
  { id: "o2", merchantTradeNo: "T2", status: "paid", amount: 149, productKind: "astro", utmSource: "instagram", utmMedium: "organic_social", utmCampaign: "launch_202612", utmContent: "bio" },
  { id: "o3", merchantTradeNo: "T3", status: "paid", amount: 220, productKind: "tarot", redeemCodeId: "code3" }, // 舊訂單
  { id: "o4", merchantTradeNo: "T4", status: "paid", amount: 49, productKind: "tarot", redeemCodeId: "code4", isTest: true, ...utm },
];

check("訂單去重", () => assert.equal(dedupeOrders(orders).length, 4));

check("平台統計與原始事件一致、測試排除", () => {
  const rows = buildPlatformStats(events, orders);
  const threads = rows.find((r) => r.platform === "Threads");
  assert.equal(threads.visitors, 1);
  assert.equal(threads.sessions, 1);
  assert.equal(threads.freeDraws, 1);
  assert.equal(threads.threeDraws, 1);
  assert.equal(threads.singleDraws, 0); // QA 單張已排除
  assert.equal(threads.paywallClicks, 1);
  assert.equal(threads.checkoutStarts, 1);
  assert.equal(threads.paidOrders, 1); // 去重 + 測試訂單排除
  assert.equal(threads.deliveredOrders, 1);
  assert.equal(threads.revenue, 49);
  const ig = rows.find((r) => r.platform === "Instagram");
  assert.equal(ig.visitors, 1);
  assert.equal(ig.astroQueries, 1);
  assert.equal(ig.paidOrders, 1);
  assert.equal(ig.revenue, 149);
  const unknown = rows.find((r) => r.platform === "未知來源");
  assert.equal(unknown.paidOrders, 1); // 舊訂單不推測
  assert.equal(unknown.revenue, 220);
});

check("includeTest 切換含測試資料", () => {
  const rows = buildPlatformStats(events, orders, { includeTest: true });
  const threads = rows.find((r) => r.platform === "Threads");
  assert.equal(threads.visitors, 2);
  assert.equal(threads.freeDraws, 2);
  assert.equal(threads.paidOrders, 2);
});

check("貼文明細：單篇 vs 平台層級、社群數據未取得", () => {
  const rows = buildUtmPostStats(events, orders);
  const post = rows.find((r) => r.utmContent === "20261216_1230_tarot01");
  assert.equal(post.attributionLevel, "post");
  assert.equal(post.publishedAt, "2026-12-16 12:30");
  assert.equal(post.visitors, 1);
  assert.equal(post.freeDraws, 1);
  assert.equal(post.paidOrders, 1);
  assert.equal(post.revenue, 49);
  assert.equal(post.socialViews, null); // 未取得，不填 0
  const bio = rows.find((r) => r.utmContent === "bio");
  assert.equal(bio.attributionLevel, "platform");
  assert.equal(bio.astroQueries, 1);
  assert.equal(bio.paidOrders, 1);
});

check("漏斗塔羅/四核心分開、平台篩選", () => {
  const tarot = buildFunnel(events, orders, { product: "tarot" });
  const byKey = Object.fromEntries(tarot.steps.map((s) => [s.key, s.count]));
  assert.equal(byKey.visitors, 2);
  assert.equal(byKey.started, 1);
  assert.equal(byKey.free_done, 1);
  assert.equal(byKey.paid, 2); // T1 + 舊訂單 T3（塔羅）
  assert.equal(byKey.delivered, 2);
  const astro = buildFunnel(events, orders, { product: "astro", platform: "Instagram" });
  const a = Object.fromEntries(astro.steps.map((s) => [s.key, s.count]));
  assert.equal(a.visitors, 1);
  assert.equal(a.started, 1);
  assert.equal(a.free_done, 1);
  assert.equal(a.paid, 1);
  const post = buildFunnel(events, orders, { utmContent: "20261216_1230_tarot01" });
  assert.equal(Object.fromEntries(post.steps.map((s) => [s.key, s.count])).paid, 1);
});

console.log(`\nAll ${passed} checks passed.`);
