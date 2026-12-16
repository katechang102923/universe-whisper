"use client";

import { useCallback, useEffect, useState } from "react";
import { readJsonResponse } from "@/lib/readJsonResponse";

// ── 原始資料計算版本 ────────────────────────────────────────────────────────────
// 進頁不自動查詢、不讀快照、不自動重新整理。管理員手動選日期區間並按「查詢」後，
// 才呼叫 /api/admin/stats（從原始 collection 即時彙整，不使用 daily_admin_stats 快照）。
// 單次最多 31 天；不使用 onSnapshot / 即時監聽 / 自動輪詢。

type BreakdownRow = { label: string; count: number; ratio: string };
type PaymentBreakdownRow = { label: string; count: number; ratio: string; revenue: number };
type UtmContentRow = {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  platform?: string;
  attributionLevel?: "post" | "platform";
  publishedAt?: string | null;
  socialViews?: number | null;
  socialLikes?: number | null;
  socialComments?: number | null;
  socialShares?: number | null;
  socialSaves?: number | null;
  visitors: number;
  sessions: number;
  pageViews: number;
  freeDraws: number;
  astroQueries?: number;
  astroProfilePageViews: number;
  paywallClicks: number;
  checkoutStarts: number;
  paymentSuccess: number;
  paidOrders?: number;
  revenue?: number;
};
type PlatformRow = {
  platform: string; visitors: number; sessions: number; pageViews: number;
  freeDraws: number; singleDraws: number; threeDraws: number;
  astroQueries: number; astroFreeComplete: number; drawStarts: number;
  paywallClicks: number; checkoutStarts: number;
  paidOrders: number; deliveredOrders: number; revenue: number;
  drawConversionRate: string; paymentConversionRate: string;
};
type FunnelData = { product: string; steps: { key: string; label: string; count: number; rateFromPrev: string }[] };
type ConversionRates = { visitorToDraw: string; drawToPaid: string; visitorToPaid: string };

type DayMetrics = {
  date: string;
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
  astroProfileAttempts: number;
  astroProfileSuccess: number;
  astroProfileFreeSuccess: number;
  astroProfilePaidSuccess: number;
  astroProfileRevenue: number;
  conversionRates: ConversionRates;
  sourceStats: BreakdownRow[];
  popularFeatureStats: BreakdownRow[];
  paymentSourceStats: PaymentBreakdownRow[];
  utmContentStats?: UtmContentRow[];
  platformStats?: PlatformRow[];
  funnelTarot?: FunnelData;
  funnelAstro?: FunnelData;
};

type DayResult = { date: string; isToday: boolean; hasRawData: boolean; metrics: DayMetrics | null };

type Totals = {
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
  astroProfileAttempts: number;
  astroProfileSuccess: number;
  astroProfileFreeSuccess: number;
  astroProfilePaidSuccess: number;
  astroProfileRevenue: number;
  conversionRates: ConversionRates;
};

type Diagnostics = {
  start: string;
  end: string;
  days: number;
  timezone: string;
  analyticsEventsRead: number;
  pageViewCount: number;
  sessionStartCount: number;
  rateLimitsRead: number;
  tripleZodiacEventsRead: number;
  paymentOrdersRead: number;
  astroProfileOrdersRead: number;
  pendingOrders: number;
  paidOrders: number;
  excludedAdminTest: number;
  includeTest?: boolean;
  source: string;
};

type StatsResponse = {
  ok: true;
  today: string;
  needsSelection?: boolean;
  source?: string;
  start?: string;
  end?: string;
  days?: DayResult[];
  totals: Totals;
  diagnostics?: Diagnostics;
};
type StatsApiResponse = StatsResponse | { ok: false; error?: string };

type DailyEmailStatus = {
  ok: true;
  settings: { enabled: boolean; recipient: string };
  sendTimeTaipei: string;
  nextSendTaipei: string;
  lastSuccessAt: string | null;
  lastReportDate: string | null;
  lastStatus: string | null;
  lastError: string | null;
  lastAttemptAt: string | null;
};

interface UsageOverviewProps {
  today: string;
  fetchError: boolean;
  /** 預設收件 Email（管理員），可為空字串 */
  defaultEmail?: string;
}

const MAX_RANGE_DAYS = 31;

function formatMoney(value: number) {
  return `NT$${Math.max(0, value || 0).toLocaleString("zh-TW")}`;
}

/** 以 Asia/Taipei 計算日期位移（中午對齊，避免 UTC 切日錯位）*/
function addDays(dateKey: string, days: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + days, 4));
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** [start, end] 含端點的天數；start > end 回 0 */
function dayCount(start: string, end: string): number {
  if (start > end) return 0;
  let cursor = start;
  let n = 1;
  while (cursor !== end) {
    cursor = addDays(cursor, 1);
    n += 1;
    if (n > 400) return n; // 安全上限，避免無窮迴圈
  }
  return n;
}

/** 將多天的 breakdown 合併（加總 count），重算百分比 */
function mergeBreakdown(daysMetrics: DayMetrics[], pick: (m: DayMetrics) => BreakdownRow[]): BreakdownRow[] {
  const counts = new Map<string, number>();
  for (const m of daysMetrics) {
    for (const row of pick(m)) counts.set(row.label, (counts.get(row.label) ?? 0) + row.count);
  }
  const total = Array.from(counts.values()).reduce((s, n) => s + n, 0);
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count, ratio: total ? `${Math.round((count / total) * 1000) / 10}%` : "0%" }))
    .sort((a, b) => b.count - a.count);
}

function SummaryCards({ cards }: { cards: { label: string; value: string | number; highlight?: boolean }[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className={[
            "rounded-2xl border p-4",
            card.highlight ? "border-[#d8bd70]/35 bg-[#d8bd70]/10" : "border-white/10 bg-midnight/62",
          ].join(" ")}
        >
          <p className={`text-xs uppercase tracking-[0.22em] ${card.highlight ? "text-[#d8bd70]/70" : "text-moon/48"}`}>{card.label}</p>
          <p className={`mt-1.5 text-3xl font-semibold ${card.highlight ? "text-[#d8bd70]" : "text-moon"}`}>{card.value}</p>
        </div>
      ))}
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-midnight/70 p-4 shadow-[0_18px_60px_rgba(0,0,0,0.2)] sm:p-5">
      <div className="mb-4">
        <p className="text-xs uppercase tracking-[0.24em] text-[#d8bd70]/70">{title}</p>
        <p className="mt-1 text-sm text-moon/48">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

function EmptyBox({ text = "尚無資料" }: { text?: string }) {
  return <div className="rounded-2xl border border-white/10 bg-midnight/50 p-5 text-center text-sm text-moon/42">{text}</div>;
}

function BreakdownTable({ rows, countLabel }: { rows: BreakdownRow[]; countLabel: string }) {
  const visible = rows.filter((row) => row.count > 0);
  if (!visible.length) return <EmptyBox />;
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-midnight/50">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-white/8 text-left">
              {["項目", countLabel, "百分比"].map((h) => (
                <th key={h} className="whitespace-nowrap px-4 py-3 text-xs font-medium uppercase tracking-wider text-moon/42">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.label} className="border-b border-white/6 last:border-b-0">
                <td className="whitespace-nowrap px-4 py-3 font-medium text-moon">{row.label}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.count}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.ratio}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PaymentTable({ rows }: { rows: PaymentBreakdownRow[] }) {
  const visible = rows.filter((row) => row.count > 0 || row.revenue > 0);
  if (!visible.length) return <EmptyBox />;
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-midnight/50">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-white/8 text-left">
              {["來源", "付費筆數", "佔比", "收入"].map((h) => (
                <th key={h} className="whitespace-nowrap px-4 py-3 text-xs font-medium uppercase tracking-wider text-moon/42">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.label} className="border-b border-white/6 last:border-b-0">
                <td className="whitespace-nowrap px-4 py-3 font-medium text-moon">{row.label}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.count}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.ratio}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{formatMoney(row.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function UtmContentTable({ rows }: { rows: UtmContentRow[] }) {
  if (!rows.length) return <EmptyBox text="此區間沒有 UTM 導入資料" />;
  const headers = ["貼文編號 (utm_content)", "平台", "歸因層級", "發布時間", "社群瀏覽/按讚/留言/分享/收藏", "導入訪客", "完成抽牌", "四核心查詢", "付費點擊", "結帳啟動", "成功訂單", "營收"];
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-midnight/50">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-white/8 text-left">
              {headers.map((h) => (
                <th key={h} className="whitespace-nowrap px-4 py-3 text-xs font-medium uppercase tracking-wider text-moon/42">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={[row.utmSource, row.utmMedium, row.utmCampaign, row.utmContent].join("|")}
                className="border-b border-white/6 last:border-b-0"
              >
                <td className="whitespace-nowrap px-4 py-3 font-medium text-moon">{row.utmContent || "（無編號）"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.platform || row.utmSource || "—"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.attributionLevel === "post" ? "單篇貼文" : "平台層級"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.publishedAt ?? "未取得"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">未取得</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.visitors}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.freeDraws}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.astroQueries ?? 0}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.paywallClicks}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.checkoutStarts}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{row.paidOrders ?? 0}</td>
                <td className="whitespace-nowrap px-4 py-3 text-moon/75">{formatMoney(row.revenue ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DayTable({ days }: { days: DayResult[] }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-midnight/50">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-white/8 text-left">
              {["日期", "訪客", "完成抽牌", "單張", "三張", "免費成功", "付費嘗試", "付費成功", "收入", "狀態"].map((h) => (
                <th key={h} className="whitespace-nowrap px-4 py-3 text-xs font-medium uppercase tracking-wider text-moon/42">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((day) => {
              const m = day.metrics;
              const hasData = Boolean(m && day.hasRawData);
              return (
                <tr key={day.date} className="border-b border-white/6 last:border-b-0">
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-moon">{day.date}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-moon/75">{m ? m.visitors : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-moon/75">{m ? m.tarotDrawSuccess : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-moon/75">{m ? m.tarotSingleSuccess : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-moon/75">{m ? m.tarotThreeSuccess : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-moon/75">{m ? m.freeSuccess : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-moon/75">{m ? m.paidAttempts : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-moon/75">{m ? m.paidSuccess : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-moon/75">{m ? formatMoney(m.revenue) : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">
                    {hasData ? (
                      <span className="text-aurora/80">原始資料計算</span>
                    ) : (
                      <span className="text-moon/40">查無原始資料</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DiagnosticsPanel({ diag }: { diag: Diagnostics }) {
  const [open, setOpen] = useState(false);
  const rows: [string, string | number][] = [
    ["查詢日期區間", `${diag.start} ～ ${diag.end}（${diag.days} 天）`],
    ["使用時區", diag.timezone],
    ["analytics_events 讀取", diag.analyticsEventsRead],
    ["page_view", diag.pageViewCount],
    ["session_start", diag.sessionStartCount],
    ["rate_limits 讀取", diag.rateLimitsRead],
    ["triple_zodiac_events 讀取", diag.tripleZodiacEventsRead],
    ["paymentOrders（建立）", diag.paymentOrdersRead],
    ["astroProfileOrders（建立）", diag.astroProfileOrdersRead],
    ["pending / unpaid 訂單", diag.pendingOrders],
    ["paid / success 訂單", diag.paidOrders],
    ["被 admin / test 排除", diag.excludedAdminTest],
    ["最終採用來源", diag.source],
  ];
  return (
    <section className="rounded-3xl border border-white/10 bg-midnight/70 p-4 sm:p-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-left"
      >
        <span className="text-xs uppercase tracking-[0.24em] text-lavender/70">統計診斷（raw_events）</span>
        <span className="text-sm text-moon/50">{open ? "收合 ▲" : "展開 ▼"}</span>
      </button>
      {open ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between rounded-xl border border-white/8 bg-midnight/50 px-4 py-2.5 text-sm">
              <span className="text-moon/55">{label}</span>
              <span className="font-mono text-moon/85">{value}</span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function StatsOverviewClient(props: UsageOverviewProps) {
  const today = props.today;
  const yesterday = addDays(today, -1);

  const [mode, setMode] = useState<"single" | "range">("single");
  const [singleDate, setSingleDate] = useState(yesterday);
  const [startDate, setStartDate] = useState(addDays(today, -7));
  const [endDate, setEndDate] = useState(yesterday);

  const [data, setData] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasQueried, setHasQueried] = useState(false);
  const [includeTest, setIncludeTest] = useState(false);
  const [funnelProduct, setFunnelProduct] = useState<"tarot" | "astro">("tarot");
  const [funnelPlatform, setFunnelPlatform] = useState<string>("all");
  const [funnelPost, setFunnelPost] = useState<string>("all");

  // 保存 / Email 備份（僅後台管理員）
  const [email, setEmail] = useState(props.defaultEmail ?? "");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveMsg, setSaveMsg] = useState("");
  const [emailStatus, setEmailStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [emailMsg, setEmailMsg] = useState("");

  // 每日自動寄送設定（Vercel Cron 台灣時間 00:05 寄前一天報表）
  const [dailyEmail, setDailyEmail] = useState<DailyEmailStatus | null>(null);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [autoRecipient, setAutoRecipient] = useState("");
  const [autoMsg, setAutoMsg] = useState("");
  const [autoBusy, setAutoBusy] = useState<"idle" | "saving" | "testing">("idle");

  const loadDailyEmail = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/stats/daily-email");
      const json = await readJsonResponse<DailyEmailStatus | { ok: false }>(res, { ok: false });
      if (json.ok) {
        setDailyEmail(json);
        setAutoEnabled(json.settings.enabled);
        setAutoRecipient(json.settings.recipient);
      }
    } catch { /* 設定讀取失敗不阻擋統計查詢 */ }
  }, []);

  useEffect(() => { queueMicrotask(() => void loadDailyEmail()); }, [loadDailyEmail]);

  async function handleSaveDailyEmail() {
    setAutoBusy("saving");
    setAutoMsg("");
    try {
      const res = await fetch("/api/admin/stats/daily-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update", enabled: autoEnabled, recipient: autoRecipient.trim() }),
      });
      const json = await readJsonResponse<DailyEmailStatus | { ok: false; message?: string }>(res, { ok: false });
      if (json.ok) {
        setDailyEmail(json);
        setAutoMsg("自動寄送設定已保存。");
      } else {
        setAutoMsg(json.message ?? "設定保存失敗，請稍後再試。");
      }
    } catch {
      setAutoMsg("設定保存失敗，請稍後再試。");
    } finally {
      setAutoBusy("idle");
    }
  }

  async function handleTestDailyEmail() {
    setAutoBusy("testing");
    setAutoMsg("");
    try {
      const res = await fetch("/api/admin/stats/daily-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", recipient: autoRecipient.trim() || undefined }),
      });
      const json = await readJsonResponse<{ ok: boolean; message?: string }>(res, { ok: false });
      setAutoMsg(json.message ?? (json.ok ? "測試報表已寄出。" : "測試報表寄送失敗，請稍後再試。"));
      if (json.ok) void loadDailyEmail();
    } catch {
      setAutoMsg("測試報表寄送失敗，請稍後再試。");
    } finally {
      setAutoBusy("idle");
    }
  }

  const runQuery = useCallback(async (start: string, end: string, withTest = includeTest) => {
    setError("");
    // 每次新查詢都重置保存 / 寄送狀態
    setSaveStatus("idle"); setSaveMsg("");
    setEmailStatus("idle"); setEmailMsg("");
    const lo = start <= end ? start : end;
    const hi = start <= end ? end : start;

    // 單次最多 31 天（前端先擋，後端也會再驗證）
    if (dayCount(lo, hi) > MAX_RANGE_DAYS) {
      setData(null);
      setHasQueried(true);
      setError(`為避免 Firebase 讀取過量，單次最多查詢 ${MAX_RANGE_DAYS} 天。`);
      return;
    }

    setLoading(true);
    setHasQueried(true);
    try {
      const res = await fetch(`/api/admin/stats?start=${encodeURIComponent(lo)}&end=${encodeURIComponent(hi)}${withTest ? "&includeTest=1" : ""}`);
      const json = await readJsonResponse<StatsApiResponse>(res, { ok: false });
      if (!json.ok) {
        setError(json.error ?? "讀取統計資料失敗");
        setData(null);
        return;
      }
      setData(json as StatsResponse);
    } catch {
      setError("讀取統計資料失敗，請稍後再試。");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [includeTest]);

  const onQuery = () => {
    if (mode === "single") void runQuery(singleDate, singleDate);
    else void runQuery(startDate, endDate);
  };

  const quick = (start: string, end: string) => {
    setMode("range");
    setStartDate(start);
    setEndDate(end);
    void runQuery(start, end);
  };

  const monthStart = `${today.slice(0, 7)}-01`;

  const days = data?.days ?? [];
  const withMetrics = days.filter((d) => d.metrics).map((d) => d.metrics as DayMetrics);

  // 查詢區間的合併排行（跨多天加總）
  const mergedSources = mergeBreakdown(withMetrics, (m) => m.sourceStats);
  const mergedFeatures = mergeBreakdown(withMetrics, (m) => m.popularFeatureStats);
  const mergedPayments = (() => {
    const counts = new Map<string, { count: number; revenue: number }>();
    for (const m of withMetrics) {
      for (const row of m.paymentSourceStats) {
        const cur = counts.get(row.label) ?? { count: 0, revenue: 0 };
        cur.count += row.count;
        cur.revenue += row.revenue;
        counts.set(row.label, cur);
      }
    }
    const total = Array.from(counts.values()).reduce((s, r) => s + r.count, 0);
    return Array.from(counts.entries())
      .map(([label, r]) => ({ label, count: r.count, ratio: total ? `${Math.round((r.count / total) * 1000) / 10}%` : "0%", revenue: r.revenue }))
      .sort((a, b) => b.count - a.count);
  })();

  // UTM 貼文明細跨日合併（訪客為各日去重後加總，跨日同一訪客可能重複計）
  const mergedUtmContent = (() => {
    const rows = new Map<string, UtmContentRow>();
    for (const m of withMetrics) {
      for (const row of m.utmContentStats ?? []) {
        const key = [row.utmSource, row.utmMedium, row.utmCampaign, row.utmContent].join("|");
        const cur = rows.get(key);
        if (!cur) {
          rows.set(key, { ...row });
        } else {
          cur.visitors += row.visitors;
          cur.sessions += row.sessions;
          cur.pageViews += row.pageViews;
          cur.freeDraws += row.freeDraws;
          cur.astroQueries = (cur.astroQueries ?? 0) + (row.astroQueries ?? 0);
          cur.paidOrders = (cur.paidOrders ?? 0) + (row.paidOrders ?? 0);
          cur.revenue = (cur.revenue ?? 0) + (row.revenue ?? 0);
          cur.astroProfilePageViews += row.astroProfilePageViews;
          cur.paywallClicks += row.paywallClicks;
          cur.checkoutStarts += row.checkoutStarts;
          cur.paymentSuccess += row.paymentSuccess;
        }
      }
    }
    return Array.from(rows.values()).sort((a, b) => b.visitors - a.visitors || b.pageViews - a.pageViews);
  })();

  const mergedPlatforms = (() => {
    const rows = new Map<string, PlatformRow>();
    for (const m of withMetrics) {
      for (const r of m.platformStats ?? []) {
        const cur = rows.get(r.platform);
        if (!cur) rows.set(r.platform, { ...r });
        else {
          cur.visitors += r.visitors; cur.sessions += r.sessions; cur.pageViews += r.pageViews;
          cur.freeDraws += r.freeDraws; cur.singleDraws += r.singleDraws; cur.threeDraws += r.threeDraws;
          cur.astroQueries += r.astroQueries; cur.astroFreeComplete += r.astroFreeComplete;
          cur.drawStarts += r.drawStarts; cur.paywallClicks += r.paywallClicks;
          cur.checkoutStarts += r.checkoutStarts; cur.paidOrders += r.paidOrders;
          cur.deliveredOrders += r.deliveredOrders; cur.revenue += r.revenue;
        }
      }
    }
    const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 1000) / 10}%` : "0%");
    return Array.from(rows.values())
      .map((r) => ({
        ...r,
        drawConversionRate: pct(r.freeDraws + r.astroQueries, r.visitors),
        paymentConversionRate: pct(r.paidOrders, r.visitors),
      }))
      .sort((a, b) => b.visitors - a.visitors);
  })();

  // 漏斗：依產品/平台/貼文篩選（平台與貼文以彙總列組裝，人數/事件/訂單分開標示）
  const funnelSteps = (() => {
    const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 1000) / 10}%` : "0%");
    let vals: [string, number][];
    if (funnelPost !== "all") {
      const r = mergedUtmContent.find((x) => x.utmContent === funnelPost);
      vals = [
        ["網站訪客（人）", r?.visitors ?? 0],
        ["開始抽牌／四核心查詢", (r?.freeDraws ?? 0) + (r?.astroQueries ?? 0)],
        ["完成免費體驗", (r?.freeDraws ?? 0) + (r?.astroQueries ?? 0)],
        ["付費按鈕點擊", r?.paywallClicks ?? 0],
        ["綠界結帳啟動", r?.checkoutStarts ?? 0],
        ["成功付款（訂單）", r?.paidOrders ?? 0],
        ["成功交付（訂單）", r?.paidOrders ?? 0],
      ];
    } else if (funnelPlatform !== "all") {
      const r = mergedPlatforms.find((x) => x.platform === funnelPlatform);
      const tarot = funnelProduct === "tarot";
      vals = [
        ["網站訪客（人）", r?.visitors ?? 0],
        [tarot ? "開始抽牌" : "開始四核心查詢", tarot ? r?.drawStarts ?? 0 : r?.astroQueries ?? 0],
        ["完成免費體驗", tarot ? r?.freeDraws ?? 0 : r?.astroFreeComplete ?? 0],
        ["付費按鈕點擊", r?.paywallClicks ?? 0],
        ["綠界結帳啟動", r?.checkoutStarts ?? 0],
        ["成功付款（訂單）", r?.paidOrders ?? 0],
        ["成功交付（訂單）", r?.deliveredOrders ?? 0],
      ];
    } else {
      const merged = new Map<string, { label: string; count: number }>();
      for (const m of withMetrics) {
        const f = funnelProduct === "tarot" ? m.funnelTarot : m.funnelAstro;
        for (const step of f?.steps ?? []) {
          const cur = merged.get(step.key) ?? { label: step.label, count: 0 };
          cur.count += step.count;
          merged.set(step.key, cur);
        }
      }
      vals = Array.from(merged.values()).map((v) => [v.label, v.count] as [string, number]);
    }
    return vals.map(([label, count], i) => ({
      label, count, rate: i === 0 ? "—" : pct(count, vals[i - 1][1]),
    }));
  })();

  // 組裝保存 / Email 用的統計結果（與畫面一致）
  const buildStatsResult = () => ({
    totals: data?.totals,
    days: withMetrics.map((m) => ({
      date: m.date,
      visitors: m.visitors,
      pageViews: m.pageViews,
      tarotSingleSuccess: m.tarotSingleSuccess,
      tarotThreeSuccess: m.tarotThreeSuccess,
      astroProfileSuccess: m.astroProfileSuccess,
      paidAttempts: m.paidAttempts,
      paidSuccess: m.paidSuccess,
      revenue: m.revenue,
    })),
    featureRanking: mergedFeatures.map((r) => ({ label: r.label, count: r.count })),
  });

  async function handleSave() {
    if (!data || !data.days) return;
    setSaveStatus("saving");
    setSaveMsg("");
    try {
      const res = await fetch("/api/admin/stats/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start: data.start,
          end: data.end,
          source: data.source ?? "raw_events",
          statsResult: buildStatsResult(),
          diagnostics: data.diagnostics ?? null,
        }),
      });
      const json = await readJsonResponse<{ ok: boolean }>(res, { ok: false });
      if (json.ok) {
        setSaveStatus("saved");
        setSaveMsg("已保存本次統計結果。");
      } else {
        setSaveStatus("error");
        setSaveMsg("保存失敗，請稍後再試。");
      }
    } catch {
      setSaveStatus("error");
      setSaveMsg("保存失敗，請稍後再試。");
    }
  }

  async function handleSendEmail() {
    if (!data || !data.days) return;
    const to = email.trim();
    if (!to) {
      setEmailStatus("error");
      setEmailMsg("請輸入收件 Email。");
      return;
    }
    setEmailStatus("sending");
    setEmailMsg("");
    try {
      const res = await fetch("/api/admin/stats/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: to,
          dateFrom: data.start,
          dateTo: data.end,
          source: saveStatus === "saved" ? "manual_cache" : "raw_events",
          statsResult: buildStatsResult(),
          diagnostics: data.diagnostics ?? {},
        }),
      });
      const json = await readJsonResponse<{ ok: boolean; message?: string }>(res, { ok: false });
      if (json.ok) {
        setEmailStatus("sent");
        setEmailMsg(`Email 已寄出至 ${to}`);
      } else {
        setEmailStatus("error");
        setEmailMsg(json.message ?? "Email 寄送失敗，請稍後再試。");
      }
    } catch {
      setEmailStatus("error");
      setEmailMsg("Email 寄送失敗，請稍後再試。");
    }
  }

  return (
    <div className="space-y-4">
      {/* 說明 + 查詢區 */}
      <section className="rounded-3xl border border-white/10 bg-midnight/72 p-4 sm:p-5">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-lavender/70">Admin Statistics（raw events）</p>
          <h2 className="mt-1 text-xl font-semibold text-moon">後台使用統計</h2>
          <p className="mt-1 text-xs leading-6 text-moon/48">
            請選擇日期區間後查詢。系統會從原始資料重新計算，不使用快照作為主要統計來源。單次最多查詢 {MAX_RANGE_DAYS} 天。
          </p>
        </div>

        {/* 模式切換 */}
        <div className="mt-4 inline-flex rounded-full border border-white/12 bg-midnight/50 p-1 text-sm">
          {(["single", "range"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-full px-4 py-1.5 transition ${mode === m ? "bg-lavender/20 text-lavender" : "text-moon/55 hover:text-moon"}`}
            >
              {m === "single" ? "單日查詢" : "日期區間"}
            </button>
          ))}
        </div>

        {/* 日期輸入 */}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          {mode === "single" ? (
            <label className="text-sm text-moon/60">
              <span className="mb-1 block text-xs text-moon/45">日期</span>
              <input
                type="date"
                value={singleDate}
                max={today}
                onChange={(e) => setSingleDate(e.target.value)}
                className="rounded-xl border border-white/12 bg-midnight/60 px-3 py-2 text-moon"
              />
            </label>
          ) : (
            <>
              <label className="text-sm text-moon/60">
                <span className="mb-1 block text-xs text-moon/45">開始日期</span>
                <input
                  type="date"
                  value={startDate}
                  max={today}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded-xl border border-white/12 bg-midnight/60 px-3 py-2 text-moon"
                />
              </label>
              <label className="text-sm text-moon/60">
                <span className="mb-1 block text-xs text-moon/45">結束日期</span>
                <input
                  type="date"
                  value={endDate}
                  max={today}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded-xl border border-white/12 bg-midnight/60 px-3 py-2 text-moon"
                />
              </label>
            </>
          )}
          <button
            type="button"
            onClick={onQuery}
            disabled={loading}
            className="rounded-full border border-[#d8bd70]/35 bg-[#d8bd70] px-6 py-2.5 text-sm font-semibold text-midnight transition hover:bg-moon disabled:cursor-wait disabled:opacity-70"
          >
            {loading ? "查詢中..." : "查詢"}
          </button>
        </div>

        {/* 快捷 */}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => { setMode("single"); setSingleDate(yesterday); void runQuery(yesterday, yesterday); }}
            className="rounded-full border border-white/12 bg-white/6 px-4 py-1.5 text-xs text-moon/75 transition hover:bg-white/12">昨日</button>
          <button type="button" onClick={() => { setMode("single"); setSingleDate(today); void runQuery(today, today); }}
            className="rounded-full border border-white/12 bg-white/6 px-4 py-1.5 text-xs text-moon/75 transition hover:bg-white/12">今日</button>
          <button type="button" onClick={() => quick(addDays(today, -7), yesterday)}
            className="rounded-full border border-white/12 bg-white/6 px-4 py-1.5 text-xs text-moon/75 transition hover:bg-white/12">最近 7 天</button>
          <button type="button" onClick={() => quick(addDays(today, -14), yesterday)}
            className="rounded-full border border-white/12 bg-white/6 px-4 py-1.5 text-xs text-moon/75 transition hover:bg-white/12">最近 14 天</button>
          <button type="button" onClick={() => quick(addDays(today, -30), yesterday)}
            className="rounded-full border border-white/12 bg-white/6 px-4 py-1.5 text-xs text-moon/75 transition hover:bg-white/12">最近 30 天</button>
          <button type="button" onClick={() => quick(monthStart, monthStart > yesterday ? monthStart : yesterday)}
            className="rounded-full border border-white/12 bg-white/6 px-4 py-1.5 text-xs text-moon/75 transition hover:bg-white/12">本月</button>
          <label className="ml-2 inline-flex cursor-pointer items-center gap-2 text-xs text-moon/65">
            <input type="checkbox" checked={includeTest} onChange={(e) => setIncludeTest(e.target.checked)} />
            包含測試資料（預設只顯示真實營運）
          </label>
        </div>
      </section>

      {props.fetchError ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
          Firestore 讀取失敗，請確認 Firebase 環境變數設定。
        </div>
      ) : null}

      {!hasQueried ? (
        <div className="rounded-2xl border border-white/10 bg-midnight/50 p-6 text-center text-sm text-moon/55">
          請選擇日期區間後查詢統計資料。
        </div>
      ) : null}

          {/* 保存 + Email 備份（僅後台管理員；手動寄送保留，另有每日自動寄送） */}
          <section className="rounded-3xl border border-[#d8bd70]/25 bg-[#d8bd70]/6 p-4 sm:p-5">
            <p className="text-xs uppercase tracking-[0.24em] text-[#d8bd70]/70">保存與 Email 備份</p>
            <p className="mt-1 text-sm text-moon/55">
              {saveStatus === "saved"
                ? "已保存本次統計，可寄送已保存統計到 Email。"
                : "可保存本次統計結果，或手動寄送到 Email 備份；每日營運報表另由排程自動寄送（見下方設定）。"}
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="text-sm text-moon/60">
                <span className="mb-1 block text-xs text-moon/45">收件 Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); if (emailMsg) setEmailMsg(""); }}
                  placeholder="輸入收件 Email"
                  className="w-72 max-w-full rounded-xl border border-white/12 bg-midnight/60 px-3 py-2 text-moon"
                />
              </label>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saveStatus === "saving" || !data?.days}
                className="rounded-full border border-white/15 bg-white/8 px-5 py-2.5 text-sm font-medium text-moon transition hover:bg-white/14 disabled:opacity-60"
              >
                {saveStatus === "saving" ? "保存中..." : saveStatus === "saved" ? "✓ 已保存統計" : "保存本次統計結果"}
              </button>
              <button
                type="button"
                onClick={() => void handleSendEmail()}
                disabled={emailStatus === "sending" || !data?.days}
                className="rounded-full border border-[#d8bd70]/35 bg-[#d8bd70] px-5 py-2.5 text-sm font-semibold text-midnight transition hover:bg-moon disabled:cursor-wait disabled:opacity-70"
              >
                {emailStatus === "sending"
                  ? "寄送中..."
                  : saveStatus === "saved"
                    ? "寄送已保存統計到 Email"
                    : "寄送統計到 Email"}
              </button>
            </div>
            {saveMsg ? (
              <p className={`mt-2 text-xs ${saveStatus === "error" ? "text-red-300" : "text-aurora"}`}>{saveMsg}</p>
            ) : null}
            {emailMsg ? (
              <p className={`mt-1 text-xs ${emailStatus === "error" ? "text-red-300" : "text-aurora"}`}>{emailMsg}</p>
            ) : null}

            {/* 每日自動寄送設定 */}
            <div className="mt-5 border-t border-white/10 pt-4">
              <p className="text-sm font-medium text-moon">每日自動寄送</p>
              <p className="mt-1 text-xs leading-6 text-moon/48">
                台灣時間每日 00:05 自動結算前一天並寄送完整營運報表，不需登入後台。
                排程由 Vercel Cron 觸發（UTC 16:05）；免費方案於排程小時內執行，實際可能落在 00:00–00:59。
              </p>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <label className="flex items-center gap-2 text-sm text-moon/70">
                  <input
                    type="checkbox"
                    checked={autoEnabled}
                    onChange={(e) => setAutoEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#d8bd70]"
                  />
                  啟用每日自動寄送
                </label>
                <label className="text-sm text-moon/60">
                  <span className="mb-1 block text-xs text-moon/45">自動寄送收件 Email</span>
                  <input
                    type="email"
                    value={autoRecipient}
                    onChange={(e) => setAutoRecipient(e.target.value)}
                    placeholder="輸入收件 Email"
                    className="w-72 max-w-full rounded-xl border border-white/12 bg-midnight/60 px-3 py-2 text-moon"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleSaveDailyEmail()}
                  disabled={autoBusy !== "idle"}
                  className="rounded-full border border-white/15 bg-white/8 px-5 py-2.5 text-sm font-medium text-moon transition hover:bg-white/14 disabled:opacity-60"
                >
                  {autoBusy === "saving" ? "保存中..." : "保存自動寄送設定"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleTestDailyEmail()}
                  disabled={autoBusy !== "idle"}
                  className="rounded-full border border-[#d8bd70]/35 bg-[#d8bd70] px-5 py-2.5 text-sm font-semibold text-midnight transition hover:bg-moon disabled:cursor-wait disabled:opacity-70"
                >
                  {autoBusy === "testing" ? "寄送中..." : "立即寄送測試報表"}
                </button>
              </div>
              <div className="mt-3 grid gap-1 text-xs leading-6 text-moon/55 sm:grid-cols-2">
                <span>自動寄送時間：每日 {dailyEmail?.sendTimeTaipei ?? "00:05"}（Asia/Taipei）</span>
                <span>下次預計寄送：{dailyEmail?.nextSendTaipei ?? "未取得"}</span>
                <span>最後成功寄送：{dailyEmail?.lastSuccessAt ? new Date(dailyEmail.lastSuccessAt).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" }) : "尚無紀錄"}</span>
                <span>寄送狀態：{dailyEmail?.lastStatus ?? "尚無紀錄"}{dailyEmail?.lastReportDate ? `（報表日期 ${dailyEmail.lastReportDate}）` : ""}</span>
                {dailyEmail?.lastError ? <span className="text-red-300">失敗原因：{dailyEmail.lastError}</span> : null}
              </div>
              {autoMsg ? <p className="mt-2 text-xs text-aurora">{autoMsg}</p> : null}
            </div>
          </section>

      {loading ? (
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-midnight/40 p-5 text-sm text-moon/50">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-lavender/30 border-t-lavender" />
          從原始資料計算中...
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-red-400/20 bg-red-400/8 px-4 py-3 text-sm text-red-300">{error}</div>
      ) : null}

      {!loading && data && data.days ? (
        <>

          <Panel
            title="1. 查詢區間摘要"
            subtitle={`${data.start} ～ ${data.end}（共 ${data.days.length} 天 · 原始資料計算）`}
          >
            <SummaryCards
              cards={[
                { label: "訪客", value: data.totals.visitors },
                { label: "頁面瀏覽", value: data.totals.pageViews },
                { label: "完成抽牌", value: data.totals.tarotDrawSuccess },
                { label: "免費成功", value: data.totals.freeSuccess },
                { label: "付費嘗試", value: data.totals.paidAttempts },
                { label: "付費成功", value: data.totals.paidSuccess, highlight: data.totals.paidSuccess > 0 },
                { label: "收入", value: formatMoney(data.totals.revenue), highlight: data.totals.revenue > 0 },
              ]}
            />
            <div className="mt-3 grid gap-2 text-xs text-moon/55 sm:grid-cols-3">
              <span>訪客→抽牌：{data.totals.conversionRates?.visitorToDraw ?? "0%"}</span>
              <span>抽牌→付費：{data.totals.conversionRates?.drawToPaid ?? "0%"}</span>
              <span>訪客→付費：{data.totals.conversionRates?.visitorToPaid ?? "0%"}</span>
            </div>
          </Panel>

          <Panel title="2. 免費功能使用" subtitle="免費單張抽牌｜免費三張抽牌｜免費四核心星座解析">
            <SummaryCards
              cards={[
                { label: "免費單張抽牌", value: data.totals.tarotSingleSuccess },
                { label: "免費三張抽牌", value: data.totals.tarotThreeSuccess },
                { label: "免費四核心星座解析", value: data.totals.astroProfileFreeSuccess },
              ]}
            />
          </Panel>

          <Panel title="3. 頁面瀏覽排行" subtitle="首頁｜塔羅抽牌｜四核心星座｜今日星座｜其他頁面">
            <BreakdownTable rows={mergedFeatures} countLabel="瀏覽次數" />
          </Panel>

          <Panel title="4. 四核心星座" subtitle="頁面瀏覽｜成功產出｜免費成功｜付費嘗試｜付費成功｜收入">
            <SummaryCards
              cards={[
                { label: "頁面瀏覽", value: data.totals.astroProfilePageViews },
                { label: "成功產出", value: data.totals.astroProfileSuccess },
                { label: "免費成功", value: data.totals.astroProfileFreeSuccess },
                { label: "付費嘗試", value: data.totals.astroProfileAttempts },
                { label: "付費成功", value: data.totals.astroProfilePaidSuccess, highlight: data.totals.astroProfilePaidSuccess > 0 },
                { label: "收入", value: formatMoney(data.totals.astroProfileRevenue), highlight: data.totals.astroProfileRevenue > 0 },
              ]}
            />
          </Panel>

          <Panel title="5. 每日明細" subtitle="狀態欄：原始資料計算 / 查無原始資料">
            {days.length ? <DayTable days={days} /> : <EmptyBox text="此區間沒有任何日期" />}
          </Panel>

          {mergedSources.some((r) => r.count > 0) ? (
            <Panel title="6. 訪客來源" subtitle={`${data.start} ～ ${data.end}`}>
              <BreakdownTable rows={mergedSources} countLabel="訪客" />
            </Panel>
          ) : null}

          {mergedPayments.some((r) => r.count > 0 || r.revenue > 0) ? (
            <Panel title="7. 付費來源排行" subtitle={`${data.start} ～ ${data.end}`}>
              <PaymentTable rows={mergedPayments} />
            </Panel>
          ) : null}

          {mergedUtmContent.length ? (
            <Panel title="8. UTM 貼文明細" subtitle="依 utm_source + utm_content（貼文編號）彙整社群導入與漏斗">
              <UtmContentTable rows={mergedUtmContent} />
            </Panel>
          ) : null}

          {mergedPlatforms.length ? (
            <Panel title="9. 各平台轉換" subtitle="人數（不重複訪客）／造訪（session）／事件／訂單分開計；未知來源不強制歸類">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-midnight/50">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-max text-sm">
                    <thead>
                      <tr className="border-b border-white/8 text-left">
                        {["平台", "訪客(人)", "造訪", "免費抽牌", "單張", "三張", "四核心查詢", "付費點擊", "結帳啟動", "成功付款(訂單)", "成功交付", "營收", "抽牌轉換率", "付款轉換率"].map((h) => (
                          <th key={h} className="whitespace-nowrap px-4 py-3 text-xs font-medium uppercase tracking-wider text-moon/42">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {mergedPlatforms.map((r) => (
                        <tr key={r.platform} className="border-b border-white/6 last:border-b-0">
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-moon">{r.platform}</td>
                          {[r.visitors, r.sessions, r.freeDraws, r.singleDraws, r.threeDraws, r.astroQueries, r.paywallClicks, r.checkoutStarts, r.paidOrders, r.deliveredOrders].map((v, i) => (
                            <td key={i} className="whitespace-nowrap px-4 py-3 text-moon/75">{v}</td>
                          ))}
                          <td className="whitespace-nowrap px-4 py-3 text-moon/75">{formatMoney(r.revenue)}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-moon/75">{r.drawConversionRate}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-moon/75">{r.paymentConversionRate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Panel>
          ) : null}

          <Panel title="10. 轉換漏斗" subtitle="可依產品／平台／貼文篩選；付款與交付以訂單計（去重）">
            <div className="mb-4 flex flex-wrap gap-3 text-sm">
              <select value={funnelProduct} onChange={(e) => setFunnelProduct(e.target.value as "tarot" | "astro")}
                className="rounded-xl border border-white/12 bg-midnight/60 px-3 py-2 text-moon">
                <option value="tarot">塔羅</option>
                <option value="astro">四核心</option>
              </select>
              <select value={funnelPlatform} onChange={(e) => { setFunnelPlatform(e.target.value); setFunnelPost("all"); }}
                className="rounded-xl border border-white/12 bg-midnight/60 px-3 py-2 text-moon">
                <option value="all">全部平台</option>
                {mergedPlatforms.map((r) => <option key={r.platform} value={r.platform}>{r.platform}</option>)}
              </select>
              <select value={funnelPost} onChange={(e) => setFunnelPost(e.target.value)}
                className="rounded-xl border border-white/12 bg-midnight/60 px-3 py-2 text-moon">
                <option value="all">全部貼文</option>
                {mergedUtmContent.filter((r) => r.utmContent).map((r) => (
                  <option key={r.utmContent} value={r.utmContent}>{r.utmContent}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              {funnelSteps.map((step) => (
                <div key={step.label} className="flex items-center justify-between rounded-xl border border-white/8 bg-midnight/50 px-4 py-2.5 text-sm">
                  <span className="text-moon/70">{step.label}</span>
                  <span className="font-mono text-moon/90">{step.count} <span className="text-moon/45">({step.rate})</span></span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="11. 廣告分析（預留）" subtitle="目前無付費廣告花費">
            <SummaryCards cards={[
              { label: "廣告花費", value: "不適用" },
              { label: "每位訪客成本", value: "不適用" },
              { label: "每筆訂單取得成本", value: "不適用" },
              { label: "ROAS", value: "不適用" },
            ]} />
          </Panel>

          {data.diagnostics ? <DiagnosticsPanel diag={data.diagnostics} /> : null}
        </>
      ) : null}
    </div>
  );
}
