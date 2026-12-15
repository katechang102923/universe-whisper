"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { GA_MEASUREMENT_ID, isGaEnabled, sendGaPageView } from "@/lib/ga";

/**
 * GA4 載入元件（預留，opt-in）。
 *
 * - 未設定 NEXT_PUBLIC_GA_MEASUREMENT_ID（或格式不符）時回傳 null，
 *   不載入任何 script、不送任何事件。
 * - 有設定時載入 gtag.js，並以 send_page_view: false 初始化，
 *   改由本元件在每次路由變化時手動送 page_view（SPA 換頁才不會漏計，
 *   也不會與 config 的自動 page_view 重複）。
 * - 後台（/admin）與 API 路徑不送 page_view，避免污染 GA4 報表；
 *   轉換事件則由 TrafficAnalyticsTracker 透過 sendGaEvent 同步送出。
 */
export function GoogleAnalytics() {
  const pathname = usePathname();
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!isGaEnabled) return;

    const gaWindow = window as Window & { __uwGaInitialized?: boolean };
    if (!initializedRef.current && !gaWindow.__uwGaInitialized) {
      initializedRef.current = true;
      gaWindow.__uwGaInitialized = true;
      window.dataLayer = window.dataLayer ?? [];
      if (typeof window.gtag !== "function") {
        window.gtag = function gtag() {
          window.dataLayer?.push(arguments);
        } as (...args: unknown[]) => void;
      }
      window.gtag("js", new Date());
      window.gtag("config", GA_MEASUREMENT_ID, { send_page_view: false });
    }

    if (!pathname) return;
    if (pathname.startsWith("/admin") || pathname.startsWith("/api/")) return;
    sendGaPageView(pathname);
  }, [pathname]);

  if (!isGaEnabled) return null;

  return (
    <Script
      src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
      strategy="afterInteractive"
    />
  );
}
