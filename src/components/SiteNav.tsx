"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

// ── Google Auth 區塊（桌機） ────────────────────────────────────────────────

function GoogleAuthDesktop() {
  const {
    user,
    isAdmin,
    loading,
    sessionPending,
    signInError,
    firebaseConfigured,
    signIn,
    signOut,
    clearSignInError,
  } = useAuth();
  const [busy, setBusy] = useState(false);

  if (loading || !user) return null;

  if (!firebaseConfigured) {
    return (
      <span className="hidden text-sm text-[#f0b4a8] md:block">
        Google 登入尚未設定
      </span>
    );
  }

  if (user) {
    return (
      <div className="hidden items-center gap-2 md:flex">
        {isAdmin && (
          <Link
            href="/admin/usage"
            className="inline-flex min-h-[44px] items-center rounded-md border border-[#c9a86a]/45 px-3 text-sm font-medium text-[#f2ead8] transition hover:bg-[#9a8bb8]/15"
          >
            管理後台
          </Link>
        )}
        <div className="flex min-h-[44px] items-center gap-1.5 rounded-md border border-[#c9a86a]/30 bg-[#10162e] px-3 text-sm text-[#f2ead8]/80">
          <GoogleIcon />
          <span className="max-w-[160px] truncate">
            {sessionPending ? "建立 Session…" : user.email ?? "已登入"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="inline-flex min-h-[44px] items-center rounded-md border border-[#c9a86a]/30 px-3 text-sm text-[#f2ead8]/80 transition hover:bg-[#9a8bb8]/15 hover:text-[#f2ead8]"
        >
          登出
        </button>
      </div>
    );
  }

  return (
    <div className="hidden flex-col items-end gap-1 md:flex">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          clearSignInError();
          setBusy(true);
          try {
            await signIn();
          } finally {
            setBusy(false);
          }
        }}
        className="flex min-h-[44px] items-center gap-1.5 rounded-md border border-[#c9a86a]/35 bg-[#10162e] px-3 text-sm text-[#f2ead8]/85 transition hover:bg-[#9a8bb8]/15 hover:text-[#f2ead8] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <GoogleIcon />
        {busy ? "登入中…" : "使用 Google 登入"}
      </button>

      {signInError && (
        <p className="max-w-[280px] text-right text-sm leading-6 text-[#f0b4a8]">
          {signInError}
        </p>
      )}
    </div>
  );
}

// ── Google Auth 區塊（手機選單） ─────────────────────────────────────────────

function GoogleAuthMobile({ onClose }: { onClose: () => void }) {
  const {
    user,
    isAdmin,
    loading,
    sessionPending,
    signInError,
    firebaseConfigured,
    signIn,
    signOut,
    clearSignInError,
  } = useAuth();
  const [busy, setBusy] = useState(false);

  if (loading || !user) return null;

  if (!firebaseConfigured) {
    return (
      <p className="px-4 py-2 text-sm text-[#f0b4a8]">Google 登入尚未設定</p>
    );
  }

  if (user) {
    return (
      <>
        <div className="max-w-full truncate px-4 py-2 text-sm text-[#f2ead8]/75">
          {sessionPending ? "建立 Session…" : user.email ?? "已登入"}
        </div>
        {isAdmin && (
          <Link
            href="/admin/usage"
            onClick={onClose}
            className="flex min-h-[44px] items-center rounded-md px-4 py-3 text-[#dcc08d] transition hover:bg-[#9a8bb8]/15"
          >
            管理後台
          </Link>
        )}
        <button
          type="button"
          onClick={() => {
            void signOut();
            onClose();
          }}
          className="flex min-h-[44px] w-full items-center rounded-md px-4 py-3 text-left text-[#f2ead8]/80 transition hover:bg-[#9a8bb8]/15"
        >
          登出
        </button>
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          clearSignInError();
          setBusy(true);
          try {
            await signIn();
          } finally {
            setBusy(false);
            onClose();
          }
        }}
        className="flex min-h-[44px] w-full items-center gap-2 rounded-md px-4 py-3 text-left transition hover:bg-[#9a8bb8]/15 disabled:opacity-50"
      >
        <GoogleIcon />
        {busy ? "登入中…" : "使用 Google 登入"}
      </button>

      {signInError && (
        <p className="px-4 pb-2 text-sm leading-6 text-[#f0b4a8]">
          {signInError}
        </p>
      )}
    </>
  );
}

// ── Google SVG Icon ─────────────────────────────────────────────────────────

function GoogleIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

// ── Main SiteNav ────────────────────────────────────────────────────────────

/** 點「立即抽牌」時：若已在 /tarot 則平滑捲動到模式選擇區，否則讓 Link 正常導向 */
function useTarotNavClick(onAfterNavigate?: () => void) {
  const pathname = usePathname();

  return function handleClick(e: React.MouseEvent) {
    if (pathname === "/tarot") {
      e.preventDefault();
      document.getElementById("tarot-mode-select")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
    onAfterNavigate?.();
  };
}

export function SiteNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const isTarotActive = pathname === "/tarot";
  const tarotNavClick = useTarotNavClick();
  const tarotNavClickMobile = useTarotNavClick(() => setOpen(false));

  return (
    <div className="relative flex items-center gap-2">
      {/* Nav links — 桌機 */}
      <nav className="hidden items-center gap-1 text-sm text-[#f2ead8]/80 md:flex" aria-label="主要導覽">
        {/* 主 CTA：立即抽牌 → /tarot#tarot-mode-select */}
        <Link
          href="/tarot#tarot-mode-select"
          onClick={tarotNavClick}
          className={[
            "flex min-h-[44px] items-center gap-1.5 rounded-md border border-[#8f713c] px-4 py-2 font-display text-sm font-semibold tracking-[0.06em] transition",
            isTarotActive
              ? "bg-[#c3a468] text-[#241d33]"
              : "bg-[#bfa066] text-[#241d33] hover:bg-[#cbb07a]",
          ].join(" ")}
        >
          <span aria-hidden="true">✦</span>
          立即抽牌
        </Link>

        {/* 查詢次數 */}
        <Link
          href="/redeem/check"
          className={[
            "inline-flex min-h-[44px] items-center rounded-md px-3 py-2 text-sm transition",
            pathname === "/redeem/check"
              ? "border border-[#c9a86a]/45 text-[#dcc08d]"
              : "hover:bg-[#9a8bb8]/15 hover:text-[#f2ead8]",
          ].join(" ")}
        >
          查詢次數
        </Link>

        {/* 今日運勢 */}
        <Link
          href="/daily"
          className={[
            "inline-flex min-h-[44px] items-center rounded-md px-3 py-2 transition",
            pathname === "/daily"
              ? "border border-[#c9a86a]/45 text-[#dcc08d]"
              : "hover:bg-[#9a8bb8]/15 hover:text-[#f2ead8]",
          ].join(" ")}
        >
          今日運勢
        </Link>

        {/* 塔羅牌介紹 */}
        <Link
          href="/tarot-cards"
          className={[
            "inline-flex min-h-[44px] items-center rounded-md px-3 py-2 transition",
            pathname === "/tarot-cards"
              ? "border border-[#c9a86a]/45 text-[#dcc08d]"
              : "hover:bg-[#9a8bb8]/15 hover:text-[#f2ead8]",
          ].join(" ")}
        >
          塔羅牌介紹
        </Link>

        {/* 四核心星座 */}
        <Link
          href="/astro-profile"
          className={[
            "inline-flex min-h-[44px] items-center rounded-md px-3 py-2 transition",
            pathname === "/astro-profile"
              ? "border border-[#c9a86a]/45 text-[#dcc08d]"
              : "hover:bg-[#9a8bb8]/15 hover:text-[#f2ead8]",
          ].join(" ")}
        >
          四核心星座
        </Link>
      </nav>

      <GoogleAuthDesktop />

      {/* Hamburger — 手機 */}
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? "關閉導覽選單" : "開啟導覽選單"}
        onClick={() => setOpen((c) => !c)}
        className="flex h-11 w-11 items-center justify-center rounded-md border border-[#c9a86a]/40 bg-[#10162e] text-[#f2ead8] transition hover:bg-[#9a8bb8]/15 md:hidden"
      >
        <span className="relative h-4 w-5">
          <span
            className={`absolute left-0 top-0 h-px w-5 bg-current transition ${open ? "translate-y-2 rotate-45" : ""}`}
          />
          <span
            className={`absolute left-0 top-2 h-px w-5 bg-current transition ${open ? "opacity-0" : ""}`}
          />
          <span
            className={`absolute left-0 top-4 h-px w-5 bg-current transition ${open ? "-translate-y-2 -rotate-45" : ""}`}
          />
        </span>
      </button>

      {/* 下拉選單 — 手機 */}
      {open && (
        <nav className="absolute right-0 top-[52px] z-30 w-60 rounded-md border border-[#c9a86a]/40 bg-[#10162e] p-2 text-base text-[#f2ead8] shadow-[0_18px_44px_rgba(3,5,16,0.45)] md:hidden" aria-label="手機導覽">
          {/* 主 CTA */}
          <Link
            href="/tarot#tarot-mode-select"
            onClick={tarotNavClickMobile}
            className={[
              "mb-1 flex min-h-[48px] items-center gap-2 rounded-md border border-[#8f713c] px-4 py-3 font-display font-semibold tracking-[0.06em] transition",
              isTarotActive
                ? "bg-[#c3a468] text-[#241d33]"
                : "bg-[#bfa066] text-[#241d33] hover:bg-[#cbb07a]",
            ].join(" ")}
          >
            <span aria-hidden="true">✦</span>
            立即抽牌
          </Link>

          {/* 查詢次數 */}
          <Link
            href="/redeem/check"
            onClick={() => setOpen(false)}
            className={[
              "flex min-h-[48px] items-center rounded-md px-4 py-3 transition",
              pathname === "/redeem/check"
                ? "text-[#dcc08d]"
                : "hover:bg-[#9a8bb8]/15",
            ].join(" ")}
          >
            查詢次數
          </Link>

          {/* 今日運勢 */}
          <Link
            href="/daily"
            onClick={() => setOpen(false)}
            className={[
              "flex min-h-[48px] items-center rounded-md px-4 py-3 transition",
              pathname === "/daily" ? "border border-[#c9a86a]/45 text-[#dcc08d]" : "hover:bg-[#9a8bb8]/15",
            ].join(" ")}
          >
            今日運勢
          </Link>

          {/* 塔羅牌介紹 */}
          <Link
            href="/tarot-cards"
            onClick={() => setOpen(false)}
            className={[
              "flex min-h-[48px] items-center rounded-md px-4 py-3 transition",
              pathname === "/tarot-cards" ? "border border-[#c9a86a]/45 text-[#dcc08d]" : "hover:bg-[#9a8bb8]/15",
            ].join(" ")}
          >
            塔羅牌介紹
          </Link>

          {/* 四核心星座 */}
          <Link
            href="/astro-profile"
            onClick={() => setOpen(false)}
            className={[
              "flex min-h-[48px] items-center rounded-md px-4 py-3 transition",
              pathname === "/astro-profile" ? "border border-[#c9a86a]/45 text-[#dcc08d]" : "hover:bg-[#9a8bb8]/15",
            ].join(" ")}
          >
            四核心星座
          </Link>

          <GoogleAuthMobile onClose={() => setOpen(false)} />
        </nav>
      )}
    </div>
  );
}
