/**
 * 後台流量/轉換彙總（純函式，可單元測試；不讀寫 Firestore）。
 *
 * 口徑：
 * - 人數 = 不重複訪客（lineUserId → anonymousId → sessionId → ipHash 去重）
 * - 造訪次數 = session_start 事件數（session 去重）
 * - 事件次數 = 各漏斗事件計數
 * - 訂單筆數 = 訂單文件數（以 merchantTradeNo/文件 id 去重，避免重複計算）
 * - 成功付款 = 訂單 status paid 類；成功交付 = 已付款且有交付證據
 *   （塔羅：redeemCodeId；四核心：paid 即解鎖，無獨立交付欄位，以 paid 計並註明）
 * - 測試流量：isTest/isAdmin 標記者，includeTest=false 時排除
 */

import {
  classifyTraffic,
  attributionLevelOf,
  publishedAtFromUtmContent,
  TRAFFIC_PLATFORMS,
  type TrafficPlatform,
} from "./trafficSource.ts";

export type AnalyticsEventLike = {
  eventType?: string;
  sessionId?: string | null;
  anonymousId?: string | null;
  lineUserId?: string | null;
  ipHash?: string | null;
  path?: string;
  referrer?: string;
  url?: string;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  trafficPlatform?: string | null;
  trafficChannel?: string | null;
  source?: string;
  spread?: string | null;
  isTest?: boolean;
  isAdmin?: boolean;
};

export type OrderLike = {
  id?: string;
  merchantTradeNo?: string;
  status?: string;
  amount?: number;
  productKind: "tarot" | "astro";
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  trafficPlatform?: string | null;
  trafficChannel?: string | null;
  referrer?: string | null;
  redeemCodeId?: string | null;
  isTest?: boolean;
  isTestPayment?: boolean;
  /** 訂單建立日（台灣）與付款日（台灣），由呼叫端算好 */
  createdDay?: string | null;
  paidDay?: string | null;
};

export function visitorKeyOf(
  e: Pick<AnalyticsEventLike, "lineUserId" | "anonymousId" | "sessionId" | "ipHash">,
): string | null {
  if (e.lineUserId) return `line:${e.lineUserId}`;
  if (e.anonymousId) return `anon:${e.anonymousId}`;
  if (e.sessionId) return `sess:${e.sessionId}`;
  if (e.ipHash) return `ip:${e.ipHash}`;
  return null;
}

/**
 * 平台歸屬：寫入時定版的 trafficPlatform 原則上優先，但若定版結果是
 * 「未知來源／直接進站」而事件本身帶有可辨識的 UTM/referrer 證據
 * （例如舊版分類把自訂 utm_source 直接判未知），以即時重算的已知
 * 平台為準，歷史事件不回填也能正確歸因。已知平台之間不互相覆蓋。
 */
function preferKnownPlatform(
  stored: string | null | undefined,
  recomputed: TrafficPlatform,
): TrafficPlatform {
  const storedKnown =
    stored && (TRAFFIC_PLATFORMS as string[]).includes(stored)
      ? (stored as TrafficPlatform)
      : null;
  if (!storedKnown) return recomputed;
  if (
    (storedKnown === "未知來源" || storedKnown === "直接進站") &&
    recomputed !== "未知來源" &&
    recomputed !== "直接進站"
  ) {
    return recomputed;
  }
  return storedKnown;
}

export function platformOfEvent(e: AnalyticsEventLike): TrafficPlatform {
  return preferKnownPlatform(
    e.trafficPlatform,
    classifyTraffic({
      utmSource: e.utmSource,
      utmMedium: e.utmMedium,
      referrer: e.referrer,
      url: e.url,
    }).platform,
  );
}

export function platformOfOrder(o: OrderLike): TrafficPlatform {
  if (!o.trafficPlatform && !o.utmSource && !o.referrer) return "未知來源"; // 舊訂單無來源欄位，不推測
  return preferKnownPlatform(
    o.trafficPlatform,
    classifyTraffic({ utmSource: o.utmSource, utmMedium: o.utmMedium, referrer: o.referrer }).platform,
  );
}

const PAID_STATUSES = new Set(["paid", "success", "completed", "succeeded"]);
export function isPaidOrder(o: OrderLike): boolean {
  return typeof o.status === "string" && PAID_STATUSES.has(o.status.toLowerCase());
}
export function isDeliveredOrder(o: OrderLike): boolean {
  if (!isPaidOrder(o)) return false;
  if (o.productKind === "tarot") return Boolean(o.redeemCodeId);
  return true; // 四核心付款成功即解鎖（無獨立交付欄位）
}
export function isTestEvent(e: AnalyticsEventLike): boolean {
  return e.isTest === true || e.isAdmin === true;
}
export function isTestOrderLike(o: OrderLike): boolean {
  // 嚴格 === true：Boolean("false") 為 true，字串型別的舊資料會誤排正式訂單
  return o.isTest === true || o.isTestPayment === true;
}

/** 訂單去重：同一 merchantTradeNo 只計一次。 */
export function dedupeOrders(orders: OrderLike[]): OrderLike[] {
  const seen = new Map<string, OrderLike>();
  for (const o of orders) {
    const key = o.merchantTradeNo || o.id || "";
    if (!key) {
      seen.set(`__nokey_${seen.size}`, o);
      continue;
    }
    const prev = seen.get(key);
    // 保留資訊較完整者（已付款優先）
    if (!prev || (isPaidOrder(o) && !isPaidOrder(prev))) seen.set(key, o);
  }
  return Array.from(seen.values());
}

export type PlatformStatsRow = {
  platform: TrafficPlatform;
  visitors: number;
  sessions: number;
  pageViews: number;
  freeDraws: number;
  singleDraws: number;
  threeDraws: number;
  astroQueries: number;
  astroFreeComplete: number;
  drawStarts: number;
  paywallClicks: number;
  checkoutStarts: number;
  paidOrders: number;
  deliveredOrders: number;
  revenue: number;
  drawConversionRate: string;
  paymentConversionRate: string;
};

function ratio(n: number, d: number): string {
  if (!d) return "0%";
  return `${Math.round((n / d) * 1000) / 10}%`;
}

export function buildPlatformStats(
  events: AnalyticsEventLike[],
  orders: OrderLike[],
  opts: { includeTest?: boolean } = {},
): PlatformStatsRow[] {
  const includeTest = opts.includeTest === true;
  type Acc = Omit<PlatformStatsRow, "visitors" | "sessions" | "drawConversionRate" | "paymentConversionRate"> & {
    visitorSet: Set<string>;
    sessionSet: Set<string>;
  };
  const rows = new Map<TrafficPlatform, Acc>();
  const ensure = (platform: TrafficPlatform): Acc => {
    let row = rows.get(platform);
    if (!row) {
      row = {
        platform, pageViews: 0, freeDraws: 0, singleDraws: 0, threeDraws: 0,
        astroQueries: 0, astroFreeComplete: 0, drawStarts: 0, paywallClicks: 0, checkoutStarts: 0,
        paidOrders: 0, deliveredOrders: 0, revenue: 0,
        visitorSet: new Set(), sessionSet: new Set(),
      };
      rows.set(platform, row);
    }
    return row;
  };
  for (const p of TRAFFIC_PLATFORMS) ensure(p);

  for (const e of events) {
    if (!includeTest && isTestEvent(e)) continue;
    const row = ensure(platformOfEvent(e));
    const uid = visitorKeyOf(e);
    if (uid && (e.eventType === "session_start" || e.eventType === "page_view")) row.visitorSet.add(uid);
    if (e.sessionId && e.eventType === "session_start") row.sessionSet.add(e.sessionId);
    switch (e.eventType) {
      case "page_view": row.pageViews += 1; break;
      case "free_draw":
        row.freeDraws += 1;
        if (e.spread === "single") row.singleDraws += 1;
        if (e.spread === "three") row.threeDraws += 1;
        break;
      case "astro_query": row.astroQueries += 1; break;
      case "astro_free_complete": row.astroFreeComplete += 1; break;
      case "draw_start": row.drawStarts += 1; break;
      case "paywall_click": row.paywallClicks += 1; break;
      case "checkout_start": row.checkoutStarts += 1; break;
    }
  }

  for (const o of dedupeOrders(orders)) {
    if (!includeTest && isTestOrderLike(o)) continue;
    if (!isPaidOrder(o)) continue;
    const row = ensure(platformOfOrder(o));
    row.paidOrders += 1;
    if (isDeliveredOrder(o)) row.deliveredOrders += 1;
    row.revenue += typeof o.amount === "number" && o.amount > 0 ? o.amount : 0;
  }

  return TRAFFIC_PLATFORMS.map((p) => {
    const r = rows.get(p) as Acc;
    const visitors = r.visitorSet.size;
    return {
      platform: p,
      visitors,
      sessions: r.sessionSet.size,
      pageViews: r.pageViews,
      freeDraws: r.freeDraws,
      singleDraws: r.singleDraws,
      threeDraws: r.threeDraws,
      astroQueries: r.astroQueries,
      astroFreeComplete: r.astroFreeComplete,
      drawStarts: r.drawStarts,
      paywallClicks: r.paywallClicks,
      checkoutStarts: r.checkoutStarts,
      paidOrders: r.paidOrders,
      deliveredOrders: r.deliveredOrders,
      revenue: r.revenue,
      drawConversionRate: ratio(r.freeDraws + r.astroQueries, visitors),
      paymentConversionRate: ratio(r.paidOrders, visitors),
    };
  });
}

export type UtmPostStatsRow = {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  platform: TrafficPlatform;
  attributionLevel: "post" | "platform";
  publishedAt: string | null;
  /** 社群平台數據：無授權串接時為 null，後台顯示「未取得」 */
  socialViews: number | null;
  socialLikes: number | null;
  socialComments: number | null;
  socialShares: number | null;
  socialSaves: number | null;
  visitors: number;
  sessions: number;
  pageViews: number;
  freeDraws: number;
  astroQueries: number;
  astroProfilePageViews: number;
  paywallClicks: number;
  checkoutStarts: number;
  paymentSuccess: number;
  paidOrders: number;
  revenue: number;
};

export function buildUtmPostStats(
  events: AnalyticsEventLike[],
  orders: OrderLike[] = [],
  opts: { includeTest?: boolean } = {},
): UtmPostStatsRow[] {
  const includeTest = opts.includeTest === true;
  type Acc = Omit<UtmPostStatsRow, "visitors" | "sessions"> & {
    visitorSet: Set<string>;
    sessionSet: Set<string>;
  };
  const groups = new Map<string, Acc>();
  const ensure = (utmSource: string, utmMedium: string, utmCampaign: string, utmContent: string): Acc => {
    const key = [utmSource, utmMedium, utmCampaign, utmContent].join("|");
    let row = groups.get(key);
    if (!row) {
      row = {
        utmSource, utmMedium, utmCampaign, utmContent,
        platform: classifyTraffic({ utmSource, utmMedium }).platform,
        attributionLevel: attributionLevelOf(utmContent),
        publishedAt: publishedAtFromUtmContent(utmContent),
        socialViews: null, socialLikes: null, socialComments: null,
        socialShares: null, socialSaves: null,
        pageViews: 0, freeDraws: 0, astroQueries: 0, astroProfilePageViews: 0,
        paywallClicks: 0, checkoutStarts: 0, paymentSuccess: 0,
        paidOrders: 0, revenue: 0,
        visitorSet: new Set(), sessionSet: new Set(),
      };
      groups.set(key, row);
    }
    return row;
  };

  for (const e of events) {
    if (!includeTest && isTestEvent(e)) continue;
    const utmSource = (e.utmSource ?? "").trim();
    const utmContent = (e.utmContent ?? "").trim();
    if (!utmSource && !utmContent) continue;
    const row = ensure(utmSource, (e.utmMedium ?? "").trim(), (e.utmCampaign ?? "").trim(), utmContent);
    const uid = visitorKeyOf(e);
    if (uid && (e.eventType === "session_start" || e.eventType === "page_view")) row.visitorSet.add(uid);
    if (e.sessionId && e.eventType === "session_start") row.sessionSet.add(e.sessionId);
    if (e.eventType === "page_view") {
      row.pageViews += 1;
      if ((e.path ?? "").startsWith("/astro-profile")) row.astroProfilePageViews += 1;
    }
    if (e.eventType === "free_draw") row.freeDraws += 1;
    if (e.eventType === "astro_query") row.astroQueries += 1;
    if (e.eventType === "paywall_click") row.paywallClicks += 1;
    if (e.eventType === "checkout_start") row.checkoutStarts += 1;
    if (e.eventType === "payment_success") row.paymentSuccess += 1;
  }

  // 訂單歸因以建立時保存的 UTM 為準（不依賴付款返回網址）
  for (const o of dedupeOrders(orders)) {
    if (!includeTest && isTestOrderLike(o)) continue;
    if (!isPaidOrder(o)) continue;
    const utmSource = (o.utmSource ?? "").trim();
    const utmContent = (o.utmContent ?? "").trim();
    if (!utmSource && !utmContent) continue;
    const row = ensure(utmSource, (o.utmMedium ?? "").trim(), (o.utmCampaign ?? "").trim(), utmContent);
    row.paidOrders += 1;
    row.revenue += typeof o.amount === "number" && o.amount > 0 ? o.amount : 0;
  }

  return Array.from(groups.values())
    .map(({ visitorSet, sessionSet, ...row }) => ({
      ...row,
      visitors: visitorSet.size,
      sessions: sessionSet.size,
    }))
    .sort((a, b) => b.visitors - a.visitors || b.pageViews - a.pageViews)
    .slice(0, 100);
}

export type FunnelStep = { key: string; label: string; count: number; rateFromPrev: string };
export type FunnelResult = { product: "tarot" | "astro" | "all"; steps: FunnelStep[] };

/**
 * 轉換漏斗。filter 可依平台或貼文（utmContent）篩選事件與訂單。
 * 付款/交付以訂單為準（去重），其餘以事件為準。
 */
export function buildFunnel(
  events: AnalyticsEventLike[],
  orders: OrderLike[],
  opts: {
    product?: "tarot" | "astro" | "all";
    platform?: TrafficPlatform | "all";
    utmContent?: string;
    includeTest?: boolean;
  } = {},
): FunnelResult {
  const product = opts.product ?? "all";
  const includeTest = opts.includeTest === true;
  const matchPlatform = (p: TrafficPlatform) => !opts.platform || opts.platform === "all" || p === opts.platform;
  const matchPost = (content?: string | null) =>
    !opts.utmContent || (content ?? "").trim() === opts.utmContent;

  const ev = events.filter(
    (e) =>
      (includeTest || !isTestEvent(e)) &&
      matchPlatform(platformOfEvent(e)) &&
      matchPost(e.utmContent),
  );
  const ord = dedupeOrders(orders).filter(
    (o) =>
      (includeTest || !isTestOrderLike(o)) &&
      matchPlatform(platformOfOrder(o)) &&
      matchPost(o.utmContent) &&
      (product === "all" || o.productKind === product),
  );

  const visitors = new Set<string>();
  let started = 0;
  let freeDone = 0;
  let paywallClicks = 0;
  let checkoutStarts = 0;
  for (const e of ev) {
    const uid = visitorKeyOf(e);
    if (uid && (e.eventType === "session_start" || e.eventType === "page_view")) visitors.add(uid);
    const isAstro = e.source === "astro_profile" || (e.path ?? "").startsWith("/astro-profile");
    if (product === "tarot" && isAstro && e.eventType !== "free_draw") continue;
    if (product === "astro" && !isAstro && e.eventType !== "astro_query" && e.eventType !== "astro_free_complete") continue;
    if (e.eventType === "draw_start" || e.eventType === "astro_query") started += 1;
    if (e.eventType === "free_draw" || e.eventType === "astro_free_complete") freeDone += 1;
    if (e.eventType === "paywall_click") paywallClicks += 1;
    if (e.eventType === "checkout_start") checkoutStarts += 1;
  }
  const paid = ord.filter(isPaidOrder);
  const delivered = ord.filter(isDeliveredOrder);

  const raw: Array<[string, string, number]> = [
    ["visitors", "網站訪客（人）", visitors.size],
    ["started", product === "astro" ? "開始四核心查詢" : "開始抽牌／四核心查詢", started],
    ["free_done", "完成免費體驗", freeDone],
    ["paywall_click", "付費按鈕點擊", paywallClicks],
    ["checkout", "綠界結帳啟動", checkoutStarts],
    ["paid", "成功付款（訂單）", paid.length],
    ["delivered", "成功交付（訂單）", delivered.length],
  ];
  const steps: FunnelStep[] = raw.map(([key, label, count], i) => ({
    key,
    label,
    count,
    rateFromPrev: i === 0 ? "—" : ratio(count, raw[i - 1][2]),
  }));
  return { product, steps };
}
