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

const SEARCH_HOSTS: Array<{ match: string; platform: TrafficPlatform }> = [
  { match: "google.", platform: "Google搜尋" },
  { match: "bing.com", platform: "其他搜尋引擎" },
  { match: "yahoo.", platform: "其他搜尋引擎" },
  { match: "duckduckgo.com", platform: "其他搜尋引擎" },
  { match: "baidu.com", platform: "其他搜尋引擎" },
  { match: "ecosia.org", platform: "其他搜尋引擎" },
  { match: "search.brave.com", platform: "其他搜尋引擎" },
  { match: "yandex.", platform: "其他搜尋引擎" },
];

function hostOf(raw: string): string {
  if (!raw) return "";
  try {
    return new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function platformFromUtmSource(source: string): TrafficPlatform | null {
  const s = source.trim().toLowerCase();
  if (!s) return null;
  if (s === "threads" || s.startsWith("threads_") || s.startsWith("threads-")) return "Threads";
  if (["instagram", "ig", "igshid"].includes(s) || s.startsWith("instagram_")) return "Instagram";
  if (["facebook", "fb", "meta", "fbad", "fbclid"].includes(s) || s.startsWith("facebook_")) return "Facebook";
  if (s === "line" || s.startsWith("line_")) return "LINE";
  if (s === "google" || s.startsWith("google_")) return "Google搜尋";
  if (["bing", "yahoo", "duckduckgo", "baidu", "ecosia"].includes(s)) return "其他搜尋引擎";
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
  for (const { match, platform } of SEARCH_HOSTS) {
    if (host.includes(match)) return platform;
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
  if (utmSource) {
    // 有 UTM 但來源不在已知清單：保留未知，不強制歸類
    return finish("未知來源", "unknown");
  }

  // 2) URL 點擊識別碼（社群 App 常不給 referrer）
  const urlLower = url.toLowerCase();
  if (urlLower.includes("fbclid=")) return finish("Facebook", "organic_social");
  if (urlLower.includes("igshid=")) return finish("Instagram", "organic_social");
  if (urlLower.includes("gclid=")) return finish("Google搜尋", "paid_ad");

  // 3) Referrer
  if (referrerHost) {
    const siteHost = (input.siteHost ?? "universe-whisper.vercel.app").toLowerCase().replace(/^www\./, "");
    if (referrerHost === siteHost) return finish("未知來源", "unknown");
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

  // 4) 無 UTM、無 referrer：直接進站（社群 App 內建瀏覽器也可能落在此類，
  //    無法區分時誠實標示，不推測）
  return finish("直接進站", "direct");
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
