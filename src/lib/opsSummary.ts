/**
 * 唯讀營運數據 API 的純函式層（可單元測試；不讀寫 Firestore、不含個資）。
 *
 * 統計定義與後台 /api/admin/stats 完全共用：兩者都以 computeRawStats
 * （src/lib/adminStatsFallback.ts）為唯一數據來源，本檔只做區間合併與
 * 權杖驗證、日期範圍解析、限流，不建立第二套統計。
 *
 * 安全：
 * - 權杖來自伺服器環境變數 OPS_READONLY_TOKEN（逗號分隔多權杖供輪替，
 *   改 env 即撤銷）；未設定時 API 回 503 未啟用，絕不公開。
 * - timing-safe 比較；回應只含彙總數字與 utm_content 編號，
 *   不含 Email / 出生資料 / 私人問題 / 通行碼 / 訂單明細。
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { RawDayMetrics } from "./adminStatsFallback.ts";
import type {
  PlatformStatsRow,
  UtmPostStatsRow,
  FunnelResult,
} from "./analyticsAggregate.ts";

export const OPS_MAX_RANGE_DAYS = 31;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ── 權杖驗證 ────────────────────────────────────────────────────────────────

/** 解析環境變數中的權杖清單（逗號分隔，忽略空白與過短權杖）。 */
export function parseOpsTokens(envValue: string | undefined | null): string[] {
  return (envValue ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length >= 16);
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * 驗證 Authorization: Bearer <token>。
 * 回傳 "disabled"（env 未設定）/ "unauthorized" / "ok"。
 * 先雜湊再 timingSafeEqual，避免長度與內容的時序洩漏。
 */
export function verifyOpsToken(
  authorizationHeader: string | null | undefined,
  envValue: string | undefined | null,
): "disabled" | "unauthorized" | "ok" {
  const tokens = parseOpsTokens(envValue);
  if (tokens.length === 0) return "disabled";
  const match = /^Bearer\s+(.+)$/i.exec((authorizationHeader ?? "").trim());
  if (!match) return "unauthorized";
  const presented = sha256(match[1].trim());
  let ok = false;
  for (const token of tokens) {
    // 不提早 break：每個權杖都比對，避免洩漏命中位置
    if (timingSafeEqual(presented, sha256(token))) ok = true;
  }
  return ok ? "ok" : "unauthorized";
}

// ── 限流（in-memory，單一 serverless 實例內；唯讀彙總的合理保護）──────────

export type RateLimiter = {
  /** 回傳 true = 允許；false = 超限 */
  allow: (key: string, nowMs?: number) => boolean;
};

export function createRateLimiter(limit: number, windowMs: number): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    allow(key: string, nowMs: number = Date.now()): boolean {
      const cutoff = nowMs - windowMs;
      const recent = (hits.get(key) ?? []).filter((t) => t > cutoff);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(nowMs);
      hits.set(key, recent);
      // 避免 Map 無限成長
      if (hits.size > 1000) {
        for (const [k, v] of hits) {
          if (v.every((t) => t <= cutoff)) hits.delete(k);
        }
      }
      return true;
    },
  };
}

// ── 日期範圍（Asia/Taipei）──────────────────────────────────────────────────

export function addTaipeiDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + days, 4));
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export type OpsRangeResult =
  | { ok: true; start: string; end: string; dates: string[]; range: string }
  | { ok: false; error: string };

/**
 * 解析 range=today|yesterday|7d|14d|30d 或 from/to 自訂（YYYY-MM-DD，台灣日期）。
 * today 由呼叫端以 getTaipeiDate() 提供，方便測試。
 */
export function resolveOpsRange(
  params: { range?: string | null; from?: string | null; to?: string | null },
  today: string,
): OpsRangeResult {
  const from = params.from?.trim() ?? "";
  const to = params.to?.trim() ?? "";
  let start: string;
  let end: string;
  let rangeLabel: string;

  if (from || to) {
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return { ok: false, error: "INVALID_DATE: from/to 需為 YYYY-MM-DD" };
    }
    start = from <= to ? from : to;
    end = from <= to ? to : from;
    rangeLabel = "custom";
  } else {
    const range = (params.range?.trim() || "today").toLowerCase();
    switch (range) {
      case "today":
        start = end = today;
        break;
      case "yesterday":
        start = end = addTaipeiDays(today, -1);
        break;
      case "7d":
        start = addTaipeiDays(today, -6);
        end = today;
        break;
      case "14d":
        start = addTaipeiDays(today, -13);
        end = today;
        break;
      case "30d":
        start = addTaipeiDays(today, -29);
        end = today;
        break;
      default:
        return { ok: false, error: "INVALID_RANGE: range 需為 today|yesterday|7d|14d|30d 或提供 from/to" };
    }
    rangeLabel = range;
  }

  const dates: string[] = [];
  let cursor = start;
  for (let i = 0; i < OPS_MAX_RANGE_DAYS; i++) {
    dates.push(cursor);
    if (cursor === end) return { ok: true, start, end, dates, range: rangeLabel };
    cursor = addTaipeiDays(cursor, 1);
  }
  return { ok: false, error: `RANGE_TOO_LARGE: 單次最多查詢 ${OPS_MAX_RANGE_DAYS} 天` };
}

// ── 區間彙總（與後台相同定義，只合併 computeRawStats 的每日結果）────────────

function ratio(n: number, d: number): string {
  if (!d || d <= 0) return "0%";
  return `${Math.round((n / d) * 1000) / 10}%`;
}

function mergePlatformStats(days: RawDayMetrics[]): PlatformStatsRow[] {
  const map = new Map<string, PlatformStatsRow>();
  for (const day of days) {
    for (const row of day.platformStats) {
      const cur = map.get(row.platform);
      if (!cur) {
        map.set(row.platform, { ...row });
        continue;
      }
      cur.visitors += row.visitors;
      cur.sessions += row.sessions;
      cur.pageViews += row.pageViews;
      cur.freeDraws += row.freeDraws;
      cur.singleDraws += row.singleDraws;
      cur.threeDraws += row.threeDraws;
      cur.astroQueries += row.astroQueries;
      cur.astroFreeComplete += row.astroFreeComplete;
      cur.drawStarts += row.drawStarts;
      cur.paywallClicks += row.paywallClicks;
      cur.checkoutStarts += row.checkoutStarts;
      cur.paidOrders += row.paidOrders;
      cur.deliveredOrders += row.deliveredOrders;
      cur.revenue += row.revenue;
    }
  }
  return Array.from(map.values()).map((r) => ({
    ...r,
    drawConversionRate: ratio(r.freeDraws + r.astroQueries, r.visitors),
    paymentConversionRate: ratio(r.paidOrders, r.visitors),
  }));
}

function mergeUtmPostStats(days: RawDayMetrics[]): UtmPostStatsRow[] {
  const map = new Map<string, UtmPostStatsRow>();
  for (const day of days) {
    for (const row of day.utmContentStats) {
      const key = [row.utmSource, row.utmMedium, row.utmCampaign, row.utmContent].join("|");
      const cur = map.get(key);
      if (!cur) {
        map.set(key, { ...row });
        continue;
      }
      cur.visitors += row.visitors;
      cur.sessions += row.sessions;
      cur.pageViews += row.pageViews;
      cur.freeDraws += row.freeDraws;
      cur.astroQueries += row.astroQueries;
      cur.astroProfilePageViews += row.astroProfilePageViews;
      cur.paywallClicks += row.paywallClicks;
      cur.checkoutStarts += row.checkoutStarts;
      cur.paymentSuccess += row.paymentSuccess;
      cur.paidOrders += row.paidOrders;
      cur.revenue += row.revenue;
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => b.visitors - a.visitors || b.pageViews - a.pageViews,
  );
}

function mergeFunnel(days: RawDayMetrics[], pick: (d: RawDayMetrics) => FunnelResult): FunnelResult {
  const first = days.map(pick).find((f) => f.steps.length > 0);
  if (!first) return { product: "all", steps: [] };
  const steps = first.steps.map((step) => ({
    key: step.key,
    label: step.label,
    count: days.reduce(
      (sum, d) => sum + (pick(d).steps.find((s) => s.key === step.key)?.count ?? 0),
      0,
    ),
    rateFromPrev: "—",
  }));
  steps.forEach((step, i) => {
    step.rateFromPrev = i === 0 ? "—" : ratio(step.count, steps[i - 1].count);
  });
  return { product: first.product, steps };
}

export type OpsSummary = {
  range: string;
  start: string;
  end: string;
  timezone: "Asia/Taipei";
  includeTest: boolean;
  totals: {
    /** 不重複訪客（各日去重後加總，與後台口徑一致；跨日同訪客重複計） */
    visitors: number;
    pageViews: number;
    freeDrawsCompleted: number;
    singleDraws: number;
    threeDraws: number;
    astroQueries: number;
    astroFreeComplete: number;
    paywallClicks: number;
    checkoutStarts: number;
    paidOrders: number;
    deliveredOrders: number;
    revenue: number;
    conversionRates: {
      visitorToDraw: string;
      drawToPaid: string;
      visitorToPaid: string;
      paywallClickToCheckout: string;
      checkoutToPaid: string;
    };
  };
  platforms: PlatformStatsRow[];
  posts: UtmPostStatsRow[];
  funnelTarot: FunnelResult;
  funnelAstro: FunnelResult;
  daily: Array<{
    date: string;
    visitors: number;
    freeDrawsCompleted: number;
    astroQueries: number;
    paidOrders: number;
    revenue: number;
  }>;
  notes: string[];
};

export function buildOpsSummary(
  byDate: Map<string, RawDayMetrics>,
  meta: { range: string; start: string; end: string; dates: string[]; includeTest: boolean },
): OpsSummary {
  const days = meta.dates
    .map((date) => byDate.get(date))
    .filter((d): d is RawDayMetrics => Boolean(d));

  const platforms = mergePlatformStats(days);
  const sumPlatform = (pick: (r: PlatformStatsRow) => number) =>
    platforms.reduce((s, r) => s + pick(r), 0);
  const sumDay = (pick: (d: RawDayMetrics) => number) => days.reduce((s, d) => s + pick(d), 0);

  const visitors = sumDay((d) => d.visitors);
  const freeDrawsCompleted = sumDay((d) => d.freeSuccess);
  const paidOrders = sumDay((d) => d.paidSuccess);
  const paywallClicks = sumPlatform((r) => r.paywallClicks);
  const checkoutStarts = sumPlatform((r) => r.checkoutStarts);

  return {
    range: meta.range,
    start: meta.start,
    end: meta.end,
    timezone: "Asia/Taipei",
    includeTest: meta.includeTest,
    totals: {
      visitors,
      pageViews: sumDay((d) => d.pageViews),
      freeDrawsCompleted,
      singleDraws: sumDay((d) => d.tarotSingleSuccess),
      threeDraws: sumDay((d) => d.tarotThreeSuccess),
      astroQueries: sumPlatform((r) => r.astroQueries),
      astroFreeComplete: sumPlatform((r) => r.astroFreeComplete),
      paywallClicks,
      checkoutStarts,
      paidOrders,
      deliveredOrders: sumPlatform((r) => r.deliveredOrders),
      revenue: sumDay((d) => d.revenue),
      conversionRates: {
        visitorToDraw: ratio(sumDay((d) => d.tarotDrawSuccess), visitors),
        drawToPaid: ratio(paidOrders, sumDay((d) => d.tarotDrawSuccess)),
        visitorToPaid: ratio(paidOrders, visitors),
        paywallClickToCheckout: ratio(checkoutStarts, paywallClicks),
        checkoutToPaid: ratio(paidOrders, checkoutStarts),
      },
    },
    platforms,
    posts: mergeUtmPostStats(days),
    funnelTarot: mergeFunnel(days, (d) => d.funnelTarot),
    funnelAstro: mergeFunnel(days, (d) => d.funnelAstro),
    daily: meta.dates.map((date) => {
      const d = byDate.get(date);
      return {
        date,
        visitors: d?.visitors ?? 0,
        freeDrawsCompleted: d?.freeSuccess ?? 0,
        astroQueries: (d?.platformStats ?? []).reduce((s, r) => s + r.astroQueries, 0),
        paidOrders: d?.paidSuccess ?? 0,
        revenue: d?.revenue ?? 0,
      };
    }),
    notes: [
      "統計定義與管理後台相同（computeRawStats 原始事件彙整）；訪客為各日去重加總，跨日同訪客重複計。",
      "預設排除 QA/管理員測試資料（includeTest=1 可包含）。後台診斷的 excludedAdminTest 為事件層級筆數（含每分鐘 session_heartbeat、triple_zodiac 事件與訂單），不是訪客人數，不可與 visitors 直接相減解讀。",
      "platforms 各平台 visitors 為平台內去重，同一訪客跨平台會重複計，平台加總可能大於 totals.visitors（全站去重）。",
      "posts 社群瀏覽/按讚/留言/分享/收藏無平台授權串接，null = 未取得，不得視為 0。",
      "attributionLevel=platform 為平台層級歸因（如 bio 連結），非單篇貼文。",
    ],
  };
}
