/**
 * 三重星座（astro-profile）前台行為事件追蹤 — best-effort，純儀表化。
 *
 * 設計原則：
 *  - fire-and-forget：不回傳 Promise 給呼叫端 await，不阻擋任何 UI 流程。
 *  - 完全包在 try/catch，任何錯誤都靜默吞掉，絕不影響表單 / 付款 / LINE / Email。
 *  - 只送行為事件與非敏感欄位（不含出生日期 / 時間 / 城市 / 解析內容）。
 */

export type TripleZodiacEventType =
  | "triple_zodiac_page_view"
  | "triple_zodiac_started"
  | "triple_zodiac_generated"
  | "triple_zodiac_free_success"
  | "triple_zodiac_line_sent"
  | "triple_zodiac_email_sent"
  | "triple_zodiac_story_downloaded";

type TrackExtra = {
  sessionId?: string | null;
  isPaid?: boolean;
  source?: string | null;
};

export function trackTripleZodiac(eventType: TripleZodiacEventType, extra: TrackExtra = {}): void {
  try {
    if (typeof window === "undefined") return;

    // 同步鏡射到 analytics_events，讓後台平台/貼文漏斗能計四核心查詢與免費完成
    // （帶 UTM 分析 URL；不含出生資料）。best-effort，失敗不影響原事件。
    if (eventType === "triple_zodiac_started" || eventType === "triple_zodiac_free_success") {
      try {
        void import("@/lib/utm").then(({ currentAnalyticsUrl }) => {
          let sessionId = "";
          try {
            const raw = window.localStorage.getItem("uw_traffic_session");
            sessionId = raw ? (JSON.parse(raw) as { sessionId?: string }).sessionId ?? "" : "";
          } catch { sessionId = ""; }
          void fetch("/api/analytics/events", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              eventType: eventType === "triple_zodiac_started" ? "astro_query" : "astro_free_complete",
              path: "/astro-profile",
              source: "astro_profile",
              anonymousId: window.localStorage.getItem("cosmic_anon_id") ?? "",
              sessionId,
              url: currentAnalyticsUrl(),
              referrer: "",
              userAgent: navigator.userAgent,
            }),
            keepalive: true,
          }).catch(() => undefined);
        }).catch(() => undefined);
      } catch { /* 鏡射失敗忽略 */ }
    }

    const payload = JSON.stringify({
      eventType,
      sessionId: extra.sessionId ?? null,
      isPaid: extra.isPaid === true,
      source: extra.source ?? null,
      pagePath: window.location?.pathname ?? "/astro-profile",
    });

    if (typeof navigator !== "undefined" && "sendBeacon" in navigator) {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon("/api/astro-profile/track", blob)) return;
    }

    void fetch("/api/astro-profile/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // 永遠靜默 — 追蹤失敗不可影響前台行為
  }
}
