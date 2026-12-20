/**
 * 訪客來源分類（純函式，前後台共用）。
 *
 * 優先序：UTM 參數 > Referrer > 直接進站。
 * 無法辨識的流量保留「未知來源」，不強制歸類、不推測歷史資料。
 * 自然社群 vs 付費廣告以 utm_medium 判斷（cpc/paid 等視為付費）。
 */

export type TrafficPlatform =
  | "Threads"
  | "Instagram"
  | "Facebook"
  | "LINE"
  | "Google搜尋"
  | "其他搜尋引擎"
  | "其他網站推薦"
  | "直接進站"
  | "未知來源";

export type TrafficChannel =
  | "organic_social"
  | "paid_ad"
  | "search"
  | "referral"
  | "direct"
  | "unknown";

export type TrafficClassification = {
  platform: TrafficPlatform;
  channel: TrafficChannel;
  /** 後台顯示標籤：付費廣告會標註，如「Threads（付費廣告）」 */
  label: string;
  isPaid: boolean;
  referrerHost: string;
};

export const TRAFFIC_PLATFORMS: TrafficPlatform[] = [
  "Threads",
  "Instagram",
  "Facebook",
  "LINE",
  "Google搜尋",
  "其他搜尋引擎",
  "其他網站推薦",
  "直接進站",
  "未知來源",
];

const PAID_MEDIUMS = new Set([
  "cpc", "ppc", "paid", "paid_social", "paid-social", "paidsocial",
  "display", "banner", "cpm", "cpv", "ads", "ad", "sponsored",
]);

/**
 * 搜尋引擎 host 比對：以 DNS label 為單位，避免 "fakegoogle.com"、
 * "google.evil.example" 這類子字串誤判為 Google。
 * - exact：host 本身或其子網域
 * - secondLevel：google.com / google.com.tw / www.google.co.jp 等
 *   （倒數第二或第三個 label 為該名稱）
 */
const SEARCH_HOSTS: Array<{
  exact?: string;
  secondLevel?: string;
  platform: TrafficPlatform;
}> = [
  { secondLevel: "google", platform: "Google搜尋" },
  { exact: "bing.com", platform: "其他搜尋引擎" },
  { secondLevel: "yahoo", platform: "其他搜尋引擎" },
  { exact: "duckduckgo.com", platform: "其他搜尋引擎" },
  { exact: "baidu.com", platform: "其他搜尋引擎" },
  { exact: "ecosia.org", platform: "其他搜尋引擎" },
  { exact: "search.brave.com", platform: "其他搜尋引擎" },
  { secondLevel: "yandex", platform: "其他搜尋引擎" },
];

function hostOf(raw: string): string {
  if (!raw) return "";
  try {
    return new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** host header 可能帶 port / IPv6 中括號，統一成純 hostname。 */
export function normalizeHost(raw: string | null | undefined): string {
  const h = (raw ?? "").trim().toLowerCase();
  if (!h) return "";
  if (h.startsWith("[")) return h.slice(1, h.indexOf("]") > 0 ? h.indexOf("]") : undefined);
  return h.split(":")[0].replace(/^www\./, "");
}

function platformFromUtmSource(source: string): TrafficPlatform | null {
  const s = source.trim().toLowerCase().replace(/^www\./, "");
  if (!s) return null;
  // 網域型 utm_source（threads.net / instagram.com / line.me / google.com.tw）
  // 取可辨識的 label，避免整串比對漏接而落入「未知來源」。
  const labels = s.split(/[._/-]+/).filter(Boolean);
  const has = (...names: string[]) => names.some((n) => labels.includes(n));
  if (has("threads")) return "Threads";
  if (has("instagram", "ig", "igshid")) return "Instagram";
  if (has("facebook", "fb", "meta", "fbad", "fbclid")) return "Facebook";
  if (has("line")) return "LINE";
  if (has("google")) return "Google搜尋";
  if (has("bing", "yahoo", "duckduckgo", "baidu", "ecosia", "yandex")) return "其他搜尋引擎";
  return null;
}

function platformFromReferrerHost(host: string): TrafficPlatform | null {
  if (!host) return null;
  if (host === "threads.net" || host === "threads.com" || host.endsWith(".threads.net") || host.endsWith(".threads.com")) return "Threads";
  if (host === "instagram.com" || host.endsWith(".instagram.com") || host === "l.instagram.com") return "Instagram";
  if (
    host === "facebook.com" || host.endsWith(".facebook.com") ||
    host === "fb.com" || host === "m.facebook.com" || host === "l.facebook.com" ||
    host === "lm.facebook.com"
  ) return "Facebook";
  if (host === "line.me" || host.endsWith(".line.me") || host === "liff.line.me") return "LINE";
  const labels = host.split(".").filter(Boolean);
  for (const { exact, secondLevel, platform } of SEARCH_HOSTS) {
    if (exact && (host === exact || host.endsWith(`.${exact}`))) return platform;
    if (secondLevel) {
      // google.com / mail.google.com：倒數第二 label
      if (labels[labels.length - 2] === secondLevel) return platform;
      // google.com.tw / google.co.jp：倒數第三 label + 二級網域 + 國碼
      const mid = labels[labels.length - 2] ?? "";
      const tld = labels[labels.length - 1] ?? "";
      if (
        labels[labels.length - 3] === secondLevel &&
        ["com", "co", "net", "org", "ac", "gov"].includes(mid) &&
        tld.length === 2
      ) {
        return platform;
      }
    }
  }
  return null;
}

const SOCIAL_PLATFORMS = new Set<TrafficPlatform>(["Threads", "Instagram", "Facebook", "LINE"]);

export function classifyTraffic(input: {
  utmSource?: string | null;
  utmMedium?: string | null;
  referrer?: string | null;
  url?: string | null;
  /** 本站 host（referrer 為本站時視為站內跳轉，不歸因） */
  siteHost?: string;
}): TrafficClassification {
  const utmSource = (input.utmSource ?? "").trim();
  const utmMedium = (input.utmMedium ?? "").trim().toLowerCase();
  const referrer = (input.referrer ?? "").trim();
  const url = (input.url ?? "").trim();
  const referrerHost = hostOf(referrer);
  const isPaid = PAID_MEDIUMS.has(utmMedium);

  const finish = (platform: TrafficPlatform, channel: TrafficChannel): TrafficClassification => ({
    platform,
    channel: isPaid && channel !== "unknown" ? "paid_ad" : channel,
    label: isPaid ? `${platform}（付費廣告）` : platform,
    isPaid,
    referrerHost,
  });

  // 1) UTM 優先
  const fromUtm = platformFromUtmSource(utmSource);
  if (fromUtm) {
    const channel: TrafficChannel = SOCIAL_PLATFORMS.has(fromUtm)
      ? "organic_social"
      : fromUtm === "Google搜尋" || fromUtm === "其他搜尋引擎"
        ? "search"
        : "referral";
    return finish(fromUtm, channel);
  }
  // 有 UTM 但來源不在已知清單（自訂合作來源等）：先不下結論，
  // 繼續看點擊識別碼 / referrer；都辨識不出才保留「未知來源」。
  // （舊版在此直接回未知，帶自訂 utm_source 的 Google/社群訪客會被誤歸未知。）

  // 2) URL 點擊識別碼（社群 App 常不給 referrer）。
  //    以 query 參數名為準，避免 utm_content 內含 "fbclid=" 字串誤判。
  let clickParams: URLSearchParams | null = null;
  try {
    clickParams = new URL(url).searchParams;
  } catch {
    clickParams = null;
  }
  if (clickParams?.has("fbclid")) return finish("Facebook", "organic_social");
  if (clickParams?.has("igshid")) return finish("Instagram", "organic_social");
  if (clickParams?.has("gclid")) return finish("Google搜尋", "paid_ad");

  // 3) Referrer
  if (referrerHost) {
    const siteHost = normalizeHost(input.siteHost ?? "universe-whisper.vercel.app");
    if (referrerHost === siteHost) {
      // 站內跳轉：有自訂 UTM 時維持未知（不推測），無 UTM 亦維持未知；
      // 直接進站的判定在呼叫端（route）已排除 fetch 自帶的同站 Referer。
      return finish("未知來源", "unknown");
    }
    const fromRef = platformFromReferrerHost(referrerHost);
    if (fromRef) {
      const channel: TrafficChannel = SOCIAL_PLATFORMS.has(fromRef)
        ? "organic_social"
        : fromRef === "Google搜尋" || fromRef === "其他搜尋引擎"
          ? "search"
          : "referral";
      return finish(fromRef, channel);
    }
    return finish("其他網站推薦", "referral");
  }

  // 4) 有自訂 UTM 但無其他證據：未知來源，不強制歸類
  if (utmSource) return finish("未知來源", "unknown");

  // 5) 無 UTM、無 referrer：直接進站（社群 App 內建瀏覽器也可能落在此類，
  //    無法區分時誠實標示，不推測）
  return finish("直接進站", "direct");
}

/**
 * QA／自動化測試流量判定（保守排除：寧可少排，不可誤排真人）。
 *
 * 只認「明確」訊號，任何一項都不應出現在正式訪客身上：
 * - 前端／QA 腳本明確送 isTest === true
 * - 本機 host（localhost / *.localhost / 127.0.0.1 / ::1，精確比對，
 *   不是子字串 includes）
 * - 自動化瀏覽器 UA token（HeadlessChrome / Playwright / Puppeteer /
 *   Selenium / PhantomJS）。刻意不含 bot/crawler/spider 等泛用字：
 *   社群 App 內建瀏覽器（Threads/IG/LINE）與 iPhone Safari 的 UA
 *   不含上述 token，必須通過（見 scripts/test-traffic-analytics.mjs）。
 * - 明確 QA UTM：utm_source=qa|test|internal，或 campaign/content 以
 *   qa[-_] 開頭，或 test[-_](qa|e2e|smoke|internal|automation) 開頭。
 *   單獨的 test_xxx（如正式 A/B 測試活動 test_launch）不再排除，
 *   避免活動連結被誤排；QA 連結請用 qa_ 前綴或 utm_source=qa。
 *
 * 不以 referrer、anonymousId、IP、裝置類型判定測試流量。
 */
export function isTestTraffic(input: {
  bodyIsTest?: unknown;
  host?: string | null;
  userAgent?: string | null;
  utmSource?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
}): boolean {
  if (input.bodyIsTest === true) return true;

  const host = normalizeHost(input.host);
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host === "::1"
  ) {
    return true;
  }

  const ua = (input.userAgent ?? "").toLowerCase();
  if (/(headless|playwright|puppeteer|selenium|phantomjs)/.test(ua)) return true;

  const utmSource = (input.utmSource ?? "").trim().toLowerCase();
  if (["qa", "test", "internal"].includes(utmSource)) return true;
  const qaMarker = /^(qa[-_]|test[-_](qa|e2e|smoke|internal|automation)([-_]|$)|qa$|test$)/i;
  if (qaMarker.test((input.utmCampaign ?? "").trim())) return true;
  if (qaMarker.test((input.utmContent ?? "").trim())) return true;

  return false;
}

/** utm_content 是否為單篇貼文編號（YYYYMMDD_HHMM_code），bio 等為平台層級。 */
export function attributionLevelOf(utmContent?: string | null): "post" | "platform" {
  const c = (utmContent ?? "").trim();
  return /^\d{8}_\d{4}_.+/.test(c) ? "post" : "platform";
}

/** 從 utm_content 解析貼文發布時間（台灣時間字串），非貼文編號回 null。 */
export function publishedAtFromUtmContent(utmContent?: string | null): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})_/.exec((utmContent ?? "").trim());
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
}
