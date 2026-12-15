"use client";

import { useRouter } from "next/navigation";

/**
 * Provides a single "← 返回" action.
 * 首頁入口統一由 Header Logo 提供，不再重複放「⌂ 首頁」按鈕。
 *
 * Back logic:
 *   1. If the user arrived from within the same site (document.referrer same origin),
 *      call router.back() — no visible flash.
 *   2. If history.length > 1, also try router.back() (handles in-app SPA navigation).
 *   3. Fallback: navigate to "/" so the user is never stranded.
 *
 * Style: design-system .page-nav-link（深夜藍、古金細邊、小圓角）。
 * Touch target is min-h-[44px] to comply with mobile accessibility guidelines.
 */
export function PageNavActions({ className }: { className?: string }) {
  const router = useRouter();

  function handleBack() {
    try {
      const ref = typeof document !== "undefined" ? document.referrer : "";
      const sameOrigin = ref && new URL(ref).origin === window.location.origin;
      if (sameOrigin || window.history.length > 1) {
        router.back();
      } else {
        router.push("/");
      }
    } catch {
      router.push("/");
    }
  }

  return (
    <div className={`page-nav ${className ?? ""}`}>
      <button
        type="button"
        onClick={handleBack}
        className="page-nav-link"
        aria-label="返回上一頁"
      >
        ← 返回
      </button>
    </div>
  );
}
