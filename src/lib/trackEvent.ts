"use client";

import { sendGaEvent } from "@/lib/ga";
import { captureUtmParams, currentAnalyticsUrl } from "@/lib/utm";

/**
 * 漏斗事件（Firestore analytics + GA4 同步）。
 * 只送事件名稱、路徑與來源標記；不收集占卜問題、出生資料等私人內容。
 */
export function trackEvent(
  eventType:
    | "draw_start"
    | "ecpay_redirect"
    | "payment_cancelled"
    | "generation_start"
    | "generation_failed"
    | "reading_delivered"
    | "payment_success"
    | "payment_failed",
  source = "tarot",
) {
  try {
    const path = window.location.pathname;
    const utm = captureUtmParams();
    sendGaEvent(eventType, {
      page_path: path,
      funnel_source: source,
      ...(utm.utm_source ? { utm_source: utm.utm_source } : {}),
      ...(utm.utm_medium ? { utm_medium: utm.utm_medium } : {}),
      ...(utm.utm_campaign ? { utm_campaign: utm.utm_campaign } : {}),
      ...(utm.utm_content ? { utm_content: utm.utm_content } : {}),
    });
    const anonymousId = window.localStorage.getItem("cosmic_anon_id") ?? "";
    let sessionId = "";
    try {
      const raw = window.localStorage.getItem("uw_traffic_session");
      sessionId = raw ? (JSON.parse(raw) as { sessionId?: string }).sessionId ?? "" : "";
    } catch {
      sessionId = "";
    }
    void fetch("/api/analytics/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType,
        path,
        source,
        anonymousId,
        sessionId,
        // 只保留四個 UTM 參數（付款成功/失敗也要能歸因到社群貼文），
        // 其餘 query（如通行碼）一律移除
        url: currentAnalyticsUrl(),
        referrer: "",
        userAgent: navigator.userAgent,
      }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // analytics 為 best-effort，不影響使用者流程
  }
}
