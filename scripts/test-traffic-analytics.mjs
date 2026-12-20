// 後台流量來源/社群轉換分析驗收（mock 資料，不碰 Firestore）
// 執行：node scripts/test-traffic-analytics.mjs
import assert from "node:assert";
import { classifyTraffic, attributionLevelOf, isTestTraffic } from "../src/lib/trafficSource.ts";
import {
  buildPlatformStats,
  buildUtmPostStats,
  buildFunnel,
  dedupeOrders,
  isTestEvent,
  isTestOrderLike,
  platformOfEvent,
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

// 4. 流量救援查核：正式訪客不得被 QA 排除（保守排除，寧可少排不可誤排）
const PROD_HOST = "universe-whisper.vercel.app";
const REAL_UAS = {
  // iPhone Safari
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  // Threads App 內建瀏覽器（Barcelona）
  threadsInApp:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Barcelona 360.0.0.0.0",
  // Instagram App 內建瀏覽器
  igInApp:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.0.0",
  // LINE App 內建瀏覽器
  lineInApp:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Line/14.20.0",
  // Android Chrome
  androidChrome:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  // Facebook App 內建瀏覽器
  fbInApp:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.0.0]",
};

check("正式訪客 UA 不被排除（社群 in-app / iPhone Safari / Android）", () => {
  for (const [name, userAgent] of Object.entries(REAL_UAS)) {
    assert.equal(
      isTestTraffic({ host: PROD_HOST, userAgent }),
      false,
      `${name} 不應被判為測試流量`,
    );
    // 帶正式社群 UTM 也不排除
    assert.equal(
      isTestTraffic({
        host: PROD_HOST,
        userAgent,
        utmSource: "threads",
        utmCampaign: "launch_202612",
        utmContent: "20261216_1230_tarot01",
      }),
      false,
      `${name} 帶正式 UTM 不應被排除`,
    );
  }
});

check("直接進站／Google referrer 訪客不被排除且正確分類", () => {
  // 無 UTM、無 referrer（直接輸入網址、書籤、社群 App 內建瀏覽器常見）
  assert.equal(isTestTraffic({ host: PROD_HOST, userAgent: REAL_UAS.lineInApp }), false);
  assert.equal(classifyTraffic({}).platform, "直接進站");
  assert.equal(classifyTraffic({ referrer: "" }).channel, "direct");
  // Google 搜尋進站
  assert.equal(
    isTestTraffic({ host: PROD_HOST, userAgent: REAL_UAS.iphoneSafari, utmSource: "google" }),
    false,
  );
  assert.equal(classifyTraffic({ referrer: "https://www.google.com.tw/search?q=塔羅" }).platform, "Google搜尋");
  // 正式活動 campaign 含 test 字串不誤排（A/B 測試活動）
  assert.equal(
    isTestTraffic({ host: PROD_HOST, userAgent: REAL_UAS.iphoneSafari, utmCampaign: "test_launch" }),
    false,
  );
  assert.equal(
    isTestTraffic({ host: PROD_HOST, userAgent: REAL_UAS.iphoneSafari, utmCampaign: "testimonial_202612" }),
    false,
  );
  assert.equal(
    isTestTraffic({ host: PROD_HOST, userAgent: REAL_UAS.iphoneSafari, utmContent: "latest_post" }),
    false,
  );
});

check("明確 QA 訊號仍排除", () => {
  assert.equal(isTestTraffic({ bodyIsTest: true, host: PROD_HOST, userAgent: REAL_UAS.iphoneSafari }), true);
  assert.equal(isTestTraffic({ host: "localhost:3000", userAgent: REAL_UAS.iphoneSafari }), true);
  assert.equal(isTestTraffic({ host: "127.0.0.1:3000", userAgent: REAL_UAS.iphoneSafari }), true);
  assert.equal(
    isTestTraffic({
      host: PROD_HOST,
      userAgent:
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
    }),
    true,
  );
  assert.equal(isTestTraffic({ host: PROD_HOST, userAgent: "Playwright/1.49" }), true);
  assert.equal(isTestTraffic({ host: PROD_HOST, utmSource: "qa", utmCampaign: "launch_202612" }), true);
  assert.equal(isTestTraffic({ host: PROD_HOST, utmCampaign: "qa_20261216" }), true);
  assert.equal(isTestTraffic({ host: PROD_HOST, utmContent: "test-e2e-check" }), true);
  // host 子字串不誤判：正式網域含 localhost 字樣時不排除（精確比對）
  assert.equal(isTestTraffic({ host: "localhost.example.com", userAgent: REAL_UAS.iphoneSafari }), false);
});

check("彙總層只排除 isTest/isAdmin 明確標記", () => {
  assert.equal(isTestEvent({ isTest: true }), true);
  assert.equal(isTestEvent({ isAdmin: true }), true);
  assert.equal(isTestEvent({}), false);
  assert.equal(isTestEvent({ isTest: false, isAdmin: false }), false);
  // 字串 "false" 不得誤排正式訂單（Boolean("false") === true 的舊 bug）
  assert.equal(isTestOrderLike({ isTest: "false" }), false);
  assert.equal(isTestOrderLike({ isTest: true }), true);
  // 直接進站 + 社群 in-app（無 UTM/referrer）訪客計入平台統計
  const realEvents = [
    { eventType: "session_start", sessionId: "r1", anonymousId: "ra1", path: "/" },
    { eventType: "page_view", sessionId: "r1", anonymousId: "ra1", path: "/" },
    { eventType: "page_view", sessionId: "r2", anonymousId: "ra2", path: "/tarot", referrer: "https://www.google.com.tw/search" },
    { eventType: "session_start", sessionId: "r2", anonymousId: "ra2", path: "/tarot", referrer: "https://www.google.com.tw/search" },
  ];
  const rows = buildPlatformStats(realEvents, []);
  assert.equal(rows.find((r) => r.platform === "直接進站").visitors, 1);
  assert.equal(rows.find((r) => r.platform === "Google搜尋").visitors, 1);
});

check("UTM 完整性：網域型 source、自訂 source 退回 referrer、點擊識別碼", () => {
  assert.equal(classifyTraffic({ utmSource: "threads.net" }).platform, "Threads");
  assert.equal(classifyTraffic({ utmSource: "instagram.com" }).platform, "Instagram");
  assert.equal(classifyTraffic({ utmSource: "line.me" }).platform, "LINE");
  assert.equal(classifyTraffic({ utmSource: "google.com.tw" }).platform, "Google搜尋");
  assert.equal(classifyTraffic({ utmSource: "online" }).platform, "未知來源"); // 不因含 line 誤判
  // 自訂 utm_source + 已知 referrer：以 referrer 歸因，不落未知
  assert.equal(
    classifyTraffic({ utmSource: "partner-x", referrer: "https://www.google.com/search" }).platform,
    "Google搜尋",
  );
  assert.equal(classifyTraffic({ utmSource: "partner-x" }).platform, "未知來源");
  // 點擊識別碼以 query 參數名為準
  assert.equal(
    classifyTraffic({ url: "https://universe-whisper.vercel.app/tarot?fbclid=abc" }).platform,
    "Facebook",
  );
  assert.equal(
    classifyTraffic({ url: "https://universe-whisper.vercel.app/tarot?utm_content=fbclid=abc" }).platform,
    "直接進站",
  );
  // 搜尋 host label 比對：仿冒網域不誤判 Google
  assert.equal(classifyTraffic({ referrer: "https://fakegoogle.com/" }).platform, "其他網站推薦");
  assert.equal(classifyTraffic({ referrer: "https://google.evil.example/" }).platform, "其他網站推薦");
  // 歷史事件定版未知但帶 UTM 證據：彙總時重算歸因
  assert.equal(
    platformOfEvent({ trafficPlatform: "未知來源", utmSource: "threads", utmMedium: "organic_social" }),
    "Threads",
  );
  assert.equal(
    platformOfEvent({ trafficPlatform: "Threads", utmSource: "instagram" }),
    "Threads", // 已知平台不被覆蓋
  );
});

console.log(`\nAll ${passed} checks passed.`);
