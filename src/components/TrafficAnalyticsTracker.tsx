"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { sendGaEvent } from "@/lib/ga";
import {
  captureUtmParams,
  currentAnalyticsUrl,
  readStoredUtmParams,
  sanitizedAnalyticsUrl,
} from "@/lib/utm";

const ANON_ID_KEY = "cosmic_anon_id";
const SESSION_KEY = "uw_traffic_session";
const LAST_ACTIVITY_KEY = "uw_traffic_last_activity";
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const HEARTBEAT_MS = 60000;
const ANALYTICS_THROTTLE_PREFIX = "uw_analytics_sent:";

type StoredSession = {
  sessionId: string;
  startedAt: number;
};

function createId(prefix: string) {
  const randomPart =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}_${randomPart}`;
}

function getOrCreateAnonymousId() {
  try {
    const existing = window.localStorage.getItem(ANON_ID_KEY);
    if (existing) return existing;
    const next = createId("anon");
    window.localStorage.setItem(ANON_ID_KEY, next);
    return next;
  } catch {
    return createId("anon");
  }
}

function getSession(now: number) {
  try {
    const lastActivity = Number(window.localStorage.getItem(LAST_ACTIVITY_KEY) ?? "0");
    const raw = window.localStorage.getItem(SESSION_KEY);
    const existing = raw ? (JSON.parse(raw) as Partial<StoredSession>) : null;
    if (
      existing?.sessionId &&
      existing.startedAt &&
      lastActivity &&
      now - lastActivity < SESSION_TIMEOUT_MS
    ) {
      window.localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      return { session: existing as StoredSession, isNew: false };
    }
  } catch {
    // Storage may be unavailable in private browsing.
  }

  const session = { sessionId: createId("sess"), startedAt: now };
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    window.localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
  } catch {
    // Ignore storage failures; the server still receives an event.
  }
  return { session, isNew: true };
}

function isFrontendPath(path: string) {
  return !(
    path.startsWith("/admin") ||
    path.startsWith("/api/admin") ||
    path.startsWith("/api/") ||
    path.startsWith("/line/connect")
  );
}

/** 分析用 URL 見 @/lib/utm：只保留四個 UTM 參數，其餘 query/hash 移除。 */

function throttleWindowMs(eventType: string) {
  if (eventType === "session_heartbeat") return 55000;
  if (eventType === "page_view") return 30000;
  if (eventType === "session_start") return SESSION_TIMEOUT_MS;
  if (eventType === "tarot_draw_complete") return 5000;
  if (eventType === "free_draw") return 5000;
  if (eventType === "payment_success") return SESSION_TIMEOUT_MS;
  if (eventType === "payment_failed") return SESSION_TIMEOUT_MS;
  // paywall_view / paywall_click / checkout_start 使用預設 10 秒節流：
  // 同一 session 同一頁短時間內重複觸發（捲動進出、取消後重按）只計一次。
  return 10000;
}

function shouldSendAnalytics(payload: Record<string, unknown>) {
  const eventType = typeof payload.eventType === "string" ? payload.eventType : "";
  const path = typeof payload.path === "string" ? payload.path : "";
  const sessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
  if (!eventType) return false;

  const key = `${ANALYTICS_THROTTLE_PREFIX}${eventType}:${sessionId}:${path}`;
  const now = Date.now();
  try {
    const lastSentAt = Number(window.sessionStorage.getItem(key) ?? "0");
    if (lastSentAt && now - lastSentAt < throttleWindowMs(eventType)) return false;
    window.sessionStorage.setItem(key, String(now));
  } catch {
    // Storage may be unavailable; keep analytics best-effort.
  }
  return true;
}

function sendAnalytics(payload: Record<string, unknown>, beacon = false) {
  if (!shouldSendAnalytics(payload)) return;
  // 所有事件統一附帶含 UTM 的分析 URL：漏斗事件（free_draw、paywall_click、
  // checkout_start 等）原本不帶 url，後台無法依社群來源/貼文編號歸因。
  // URL 僅保留四個 UTM 參數，通行碼等私人參數不會被記錄。
  const rawUrl = typeof payload.url === "string" ? payload.url : "";
  const enrichedPayload = {
    ...payload,
    url: rawUrl ? sanitizedAnalyticsUrl(rawUrl) : currentAnalyticsUrl(),
  };
  // 轉換事件同步送 GA4（未設定 NEXT_PUBLIC_GA_MEASUREMENT_ID 時為 no-op；
  // 非轉換事件如 heartbeat 會被 sendGaEvent 的白名單擋下）。
  // 只在通過本站節流、確定要送出時才同步，兩邊計數口徑一致。
  const eventType = typeof payload.eventType === "string" ? payload.eventType : "";
  const path = typeof payload.path === "string" ? payload.path : "";
  const source = typeof payload.source === "string" ? payload.source : "";
  const utm = readStoredUtmParams();
  sendGaEvent(eventType, {
    page_path: path,
    ...(source ? { funnel_source: source } : {}),
    ...(utm.utm_source ? { utm_source: utm.utm_source } : {}),
    ...(utm.utm_medium ? { utm_medium: utm.utm_medium } : {}),
    ...(utm.utm_campaign ? { utm_campaign: utm.utm_campaign } : {}),
    ...(utm.utm_content ? { utm_content: utm.utm_content } : {}),
  });
  const body = JSON.stringify(enrichedPayload);
  if (beacon && typeof navigator !== "undefined" && "sendBeacon" in navigator) {
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon("/api/analytics/events", blob)) return;
  }
  void fetch("/api/analytics/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: beacon,
  }).catch(() => undefined);
}

function elementText(element: Element | null) {
  return element?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

function textIncludes(target: EventTarget | null, keywords: string[]) {
  const element = target instanceof Element ? target.closest("button,a") : null;
  const text = elementText(element);
  return keywords.some((keyword) => text.includes(keyword));
}

/** 漏斗事件來源標記，用來區分塔羅付費牆與三重星座付費牆。 */
function sourceForPath(path: string) {
  if (path.startsWith("/astro-profile")) return "astro_profile";
  if (path === "/tarot" || path.startsWith("/tarot/")) return "tarot";
  return "";
}

function isPaywallPath(path: string) {
  return sourceForPath(path) !== "";
}

/**
 * 付費牆 CTA 按鈕文字（開啟付款視窗／方案選擇）。
 * 涵蓋新舊文案：「NT$49 解鎖完整解讀」「NT$49，看完整解讀」
 * 「解鎖完整星盤人格解析 NT$149」。
 * 注意排除已付款後的動作：「使用通行碼解鎖完整版」是兌換、
 * 「寄送完整解讀到 Email」是收藏，都不是付費牆點擊。
 */
function isPaywallCtaText(text: string) {
  if (text.includes("使用通行碼") || text.includes("寄送") || text.includes("送出")) return false;
  if (/(解鎖|看|查看|開啟).{0,4}完整(解讀|星盤|來信|版)/.test(text)) return true;
  if (text.includes("購買宇宙通行碼")) return true;
  // 通行碼方案按鈕：「宇宙通行碼 單次 49 元 …」等
  if (text.includes("宇宙通行碼") && /(單次|五次|十次)/.test(text)) return true;
  return false;
}

/** 前往金流結帳的按鈕文字（按下後導向綠界付款頁）。 */
function isCheckoutCtaText(text: string) {
  return ["前往綠界", "確認付款", "前往付款", "立即付款", "前往結帳"].some((keyword) =>
    text.includes(keyword),
  );
}

/** 可用 data-analytics 屬性直接標記的點擊事件（優先於文字偵測）。 */
const DATA_ANALYTICS_CLICK_EVENTS = new Set([
  "paywall_click",
  "checkout_start",
  "full_reading_click",
  "free_unlock",
  "line_save",
  "share_image_download_click",
]);

/**
 * 分類一次點擊要送出的漏斗事件（可同時送多個）：
 * - 元素或其祖先有 data-analytics="<事件名>" 時以屬性為準，不做文字猜測。
 * - 否則用按鈕文字偵測：付費牆 CTA = paywall_click；
 *   前往綠界／確認付款 = checkout_start；
 *   三重星座的「解鎖完整星盤…NT$149」按下即直接建立訂單導向綠界，
 *   因此同時計 paywall_click 與 checkout_start，漏斗才不會斷裂。
 * - 文字偵測的 paywall_click 只限塔羅／三重星座頁，避免首頁
 *   「抽牌後解鎖完整解讀」等導流連結灌水（首頁價格對照卡也不是付費牆）。
 */
function classifyFunnelClick(target: EventTarget | null, path: string): string[] {
  if (!(target instanceof Element)) return [];

  const marked = target.closest("[data-analytics]")?.getAttribute("data-analytics") ?? "";
  if (DATA_ANALYTICS_CLICK_EVENTS.has(marked)) return [marked];

  const element = target.closest("button,a");
  const text = elementText(element);
  if (!text) return [];

  const events: string[] = [];
  if (isPaywallPath(path) && isPaywallCtaText(text)) events.push("paywall_click");
  if (isCheckoutCtaText(text) || (isPaywallPath(path) && text.includes("解鎖完整星盤"))) {
    events.push("checkout_start");
  }
  return events;
}

export function TrafficAnalyticsTracker() {
  const pathname = usePathname();
  const activeSecondsRef = useRef(0);
  const pageActiveSecondsRef = useRef(0);
  const sessionStartedAtRef = useRef(0);
  const lastTickRef = useRef(0);
  const sessionIdRef = useRef("");
  const anonymousIdRef = useRef("");
  const currentPathRef = useRef(pathname || "/");

  useEffect(() => {
    if (!pathname || !isFrontendPath(pathname)) return;

    const now = Date.now();
    const anonymousId = getOrCreateAnonymousId();
    const { session, isNew } = getSession(now);
    anonymousIdRef.current = anonymousId;
    sessionIdRef.current = session.sessionId;
    sessionStartedAtRef.current = session.startedAt;
    currentPathRef.current = pathname;
    pageActiveSecondsRef.current = 0;
    lastTickRef.current = now;

    // 進站帶 UTM 時保存到 session，之後換頁的漏斗事件仍可歸因到該貼文
    captureUtmParams();

    const basePayload = {
      sessionId: session.sessionId,
      anonymousId,
      path: pathname,
      // referrer 是外部來源 URL，不併入本站 UTM，避免誤植
      referrer: sanitizedAnalyticsUrl(document.referrer || "", false),
      url: sanitizedAnalyticsUrl(window.location.href),
    };

    if (isNew) {
      sendAnalytics({
        eventType: "session_start",
        ...basePayload,
        landingPath: pathname,
      });
    }

    sendAnalytics({
      eventType: "page_view",
      ...basePayload,
    });
  }, [pathname]);

  useEffect(() => {
    // 在 effect 內初始化時間戳（避免在 render 期間呼叫 Date.now()）；
    // 若 pathname effect 已先設定則保留其值，行為與原本一致。
    const mountNow = Date.now();
    if (!sessionStartedAtRef.current) sessionStartedAtRef.current = mountNow;
    if (!lastTickRef.current) lastTickRef.current = mountNow;

    const tick = (beacon = false) => {
      const now = Date.now();
      const elapsed = Math.max(0, now - lastTickRef.current);
      lastTickRef.current = now;
      if (document.visibilityState === "visible") {
        const seconds = elapsed / 1000;
        activeSecondsRef.current += seconds;
        pageActiveSecondsRef.current += seconds;
      }
      try {
        window.localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {
        // Ignore storage failures.
      }
      if (!sessionIdRef.current || !anonymousIdRef.current || !isFrontendPath(currentPathRef.current)) return;
      sendAnalytics(
        {
          eventType: "session_heartbeat",
          sessionId: sessionIdRef.current,
          anonymousId: anonymousIdRef.current,
          path: currentPathRef.current,
          activeSeconds: Math.min(Math.round(activeSecondsRef.current), 7200),
          pageActiveSeconds: Math.min(Math.round(pageActiveSecondsRef.current), 7200),
          totalSeconds: Math.min(Math.round((now - sessionStartedAtRef.current) / 1000), 7200),
          lastActiveAt: new Date(now).toISOString(),
        },
        beacon,
      );
    };

    const interval = window.setInterval(() => tick(false), HEARTBEAT_MS);
    const flush = () => tick(true);
    const handleVisibility = () => {
      tick(document.visibilityState === "hidden");
    };

    const handleClick = (event: MouseEvent) => {
      if (!sessionIdRef.current || !anonymousIdRef.current) return;
      // 既有事件維持原口徑（同一點擊只計一個、後符合者優先），避免歷史序列斷裂；
      // 例如「NT$49 解鎖完整解讀」仍計 full_reading_click，同時加計 paywall_click。
      let legacyEventType = "";
      if (textIncludes(event.target, ["完整版", "完整解讀"])) legacyEventType = "full_reading_click";
      if (textIncludes(event.target, ["Facebook 解鎖", "分享 Facebook"])) legacyEventType = "free_unlock";
      if (textIncludes(event.target, ["LINE 收藏", "LINE 看我的結果", "LINE 保存", "加入 LINE 好友"])) legacyEventType = "line_save";
      if (textIncludes(event.target, ["下載限動圖片", "下載分享圖", "下載原圖", "下載今日運勢圖", "分享／儲存圖片"])) legacyEventType = "share_image_download_click";

      const eventTypes = classifyFunnelClick(event.target, currentPathRef.current);
      if (legacyEventType && !eventTypes.includes(legacyEventType)) eventTypes.push(legacyEventType);
      if (!eventTypes.length) return;

      const source = sourceForPath(currentPathRef.current);
      for (const eventType of eventTypes) {
        sendAnalytics({
          eventType,
          sessionId: sessionIdRef.current,
          anonymousId: anonymousIdRef.current,
          path: currentPathRef.current,
          ...(source ? { source } : {}),
        });
      }
    };

    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init);
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!response.ok || !sessionIdRef.current || !anonymousIdRef.current) return response;

      if (url.includes("/api/tarot/draw")) {
        // tarot_draw_complete 維持既有口徑（所有抽牌完成）；
        // free_draw 只計免費抽牌：請求 body 的 paidMode 為 true 時是付費抽牌，不計。
        let paidMode = false;
        let spread = "";
        try {
          if (typeof init?.body === "string") {
            const parsed = JSON.parse(init.body) as { paidMode?: unknown; mode?: unknown };
            paidMode = parsed.paidMode === true;
            // 單張/三張使用數依平台統計需要 spread（不含問題內容）
            if (parsed.mode === "three_card") spread = "three";
            else if (parsed.mode === "single_tarot" || parsed.mode === "single") spread = "single";
          }
        } catch {
          // body 非 JSON 時視為免費抽牌（與前端預設 paidMode=false 一致）
        }
        sendAnalytics({
          eventType: "tarot_draw_complete",
          sessionId: sessionIdRef.current,
          anonymousId: anonymousIdRef.current,
          path: currentPathRef.current,
          ...(spread ? { spread } : {}),
        });
        if (!paidMode) {
          sendAnalytics({
            eventType: "free_draw",
            sessionId: sessionIdRef.current,
            anonymousId: anonymousIdRef.current,
            path: currentPathRef.current,
            source: "tarot",
            ...(spread ? { spread } : {}),
          });
        }
      }

      // 建立綠界訂單成功 = 即將導向綠界付款頁，作為 checkout_start 的備援觸發：
      // 正常情況下點擊「前往綠界」已先送出，會被 10 秒節流擋下不重複計；
      // 若按鈕文案日後改版導致文字偵測漏接，這裡仍能補上。
      if (url.includes("/api/ecpay/create-order") || url.includes("/api/astro-profile/create-order")) {
        sendAnalytics({
          eventType: "checkout_start",
          sessionId: sessionIdRef.current,
          anonymousId: anonymousIdRef.current,
          path: currentPathRef.current,
          source: url.includes("/api/astro-profile/") ? "astro_profile" : "tarot",
        });
      }
      return response;
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("click", handleClick);

    return () => {
      window.clearInterval(interval);
      window.fetch = originalFetch;
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("click", handleClick);
    };
  }, []);

  // 付款成功／失敗改由付款結果頁與四核心頁依訂單狀態明確送出
  // （trackEvent payment_success / payment_failed），不再用畫面文案輪詢猜測，
  // 避免自動跳轉時漏計、也避免與明確事件重複計算。

  // 付費牆曝光（paywall_view）：付費牆區塊實際進入畫面才計一次。
  // 候選元素優先序：data-analytics="paywall" 標記 > 塔羅頁 .paywall-card
  // > 付費牆 CTA 按鈕文字（解鎖完整解讀／解鎖完整星盤／通行碼方案）。
  // 首頁的 .paywall-card 是價格對照卡、不是抽牌後付費牆，故文字/class
  // 偵測只限塔羅與三重星座頁；data-analytics 標記則任何前台頁都認。
  // 同一個付費牆實例只計一次；付費牆消失（解鎖或離開結果）後重置，
  // 下一次抽牌再出現時可再計。
  useEffect(() => {
    if (!pathname || !isFrontendPath(pathname)) return;
    if (typeof IntersectionObserver === "undefined") return;

    let sentForCurrentPaywall = false;
    const observed = new WeakSet<Element>();

    const collectCandidates = (): Element[] => {
      const candidates = new Set<Element>(
        document.querySelectorAll('[data-analytics="paywall"], [data-analytics="paywall_view"]'),
      );
      if (isPaywallPath(pathname)) {
        if (sourceForPath(pathname) === "tarot") {
          document.querySelectorAll(".paywall-card").forEach((el) => candidates.add(el));
        }
        document.querySelectorAll("button,a").forEach((el) => {
          if (isPaywallCtaText(elementText(el))) candidates.add(el);
        });
      }
      return Array.from(candidates);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (sentForCurrentPaywall) return;
        const visible = entries.some(
          (entry) =>
            entry.isIntersecting &&
            (entry.intersectionRatio >= 0.2 ||
              // 付費牆比畫面高時，填滿畫面也算看見
              entry.boundingClientRect.height > window.innerHeight),
        );
        if (!visible) return;
        if (!sessionIdRef.current || !anonymousIdRef.current) return;
        sentForCurrentPaywall = true;
        const source = sourceForPath(pathname);
        sendAnalytics({
          eventType: "paywall_view",
          sessionId: sessionIdRef.current,
          anonymousId: anonymousIdRef.current,
          path: pathname,
          ...(source ? { source } : {}),
        });
      },
      { threshold: [0.2, 0.5] },
    );

    let scanTimer: number | undefined;
    const scan = () => {
      const candidates = collectCandidates();
      if (!candidates.length) {
        // 付費牆已消失，重置後下一個付費牆實例可再計一次
        sentForCurrentPaywall = false;
        return;
      }
      for (const el of candidates) {
        if (!observed.has(el)) {
          observed.add(el);
          observer.observe(el);
        }
      }
    };
    const scheduleScan = () => {
      window.clearTimeout(scanTimer);
      scanTimer = window.setTimeout(scan, 250);
    };

    scan();
    // 抽牌結果／付費牆是互動後才掛載，用 MutationObserver 追蹤新節點
    const mutationObserver =
      typeof MutationObserver !== "undefined" ? new MutationObserver(scheduleScan) : null;
    mutationObserver?.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.clearTimeout(scanTimer);
      mutationObserver?.disconnect();
      observer.disconnect();
    };
  }, [pathname]);

  return null;
}
