/**
 * GA4 預留（opt-in）。
 *
 * 只有在環境變數 NEXT_PUBLIC_GA_MEASUREMENT_ID 設定為合法的 GA4
 * Measurement ID（格式 G-XXXXXXXXXX）時才會載入 gtag.js 並送出事件；
 * 未設定（或格式不符）時完全不載入任何 script、也不送任何事件，
 * 既有的 Firestore analytics（/api/analytics/events）不受影響。
 *
 * 啟用方式：在部署環境（Vercel）設定
 *   NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX
 * 後重新部署即可，不需改程式碼。
 */

const RAW_GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() ?? "";

/** 合法的 GA4 Measurement ID；未設定或格式不符時為空字串（= 停用 GA4）。 */
export const GA_MEASUREMENT_ID = /^G-[A-Z0-9]+$/i.test(RAW_GA_MEASUREMENT_ID)
  ? RAW_GA_MEASUREMENT_ID.toUpperCase()
  : "";

export const isGaEnabled = GA_MEASUREMENT_ID.length > 0;

/**
 * 會同步送到 GA4 的轉換／漏斗事件。
 * session_start / session_heartbeat 不送（GA4 自有 session 概念）；
 * page_view 由 GoogleAnalytics 元件在路由變化時送出，不經此處，
 * 避免與 gtag config 的自動 page_view 重複計算。
 */
const GA_CONVERSION_EVENTS = new Set([
  "draw_start",
  "free_draw",
  "tarot_draw_complete",
  "paywall_view",
  "paywall_click",
  "checkout_start",
  "ecpay_redirect",
  "payment_success",
  "payment_failed",
  "payment_cancelled",
  "generation_start",
  "generation_failed",
  "reading_delivered",
  "full_reading_click",
  "free_unlock",
  "line_save",
  "share_image_download_click",
]);

type GtagParams = Record<string, string | number | boolean>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * 確保 window.gtag 佇列函式存在（與官方 snippet 相同：把 arguments
 * 推入 dataLayer）。gtag.js 載入後會依序處理佇列中的指令，因此在
 * script 載入完成前送出的事件也不會遺失。
 */
function ensureGtagQueue(): boolean {
  if (!isGaEnabled) return false;
  if (typeof window === "undefined") return false;
  window.dataLayer = window.dataLayer ?? [];
  if (typeof window.gtag !== "function") {
    window.gtag = function gtag() {
      window.dataLayer?.push(arguments);
    } as (...args: unknown[]) => void;
  }
  return true;
}

/**
 * 將轉換事件同步送到 GA4。未啟用 GA4、事件不在白名單、或在 server 端
 * 執行時皆為 no-op。
 */
export function sendGaEvent(eventType: string, params: GtagParams = {}) {
  if (!GA_CONVERSION_EVENTS.has(eventType)) return;
  try {
    if (!ensureGtagQueue()) return;
    window.gtag?.("event", eventType, params);
  } catch {
    // GA 為 best-effort，失敗不影響站內 analytics 與使用者流程。
  }
}

function sanitizedPageLocation(): string {
  try {
    const url = new URL(window.location.href);
    const utm = url.searchParams.get("utm_source");
    url.search = utm ? `?utm_source=${encodeURIComponent(utm.slice(0, 64))}` : "";
    url.hash = "";
    return url.toString();
  } catch {
    return window.location.origin + window.location.pathname;
  }
}

/** SPA 路由變化時的手動 page_view（config 已關閉自動 page_view）。 */
export function sendGaPageView(path: string) {
  try {
    if (!ensureGtagQueue()) return;
    window.gtag?.("event", "page_view", {
      page_path: path,
      // 不送完整 query：網址可能帶通行碼（?code=）等私人參數，只保留 utm_source
      page_location: sanitizedPageLocation(),
      page_title: document.title,
    });
  } catch {
    // best-effort
  }
}
