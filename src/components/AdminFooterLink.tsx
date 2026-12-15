"use client";

/**
 * Footer 低調管理員入口（所有訪客都看得到，含未登入）。
 * - 未登入／載入中：「管理員登入」→ /admin/usage，由該頁伺服器端
 *   checkAdminSession 驗證，未通過只顯示 AdminGate 登入閘門、不洩漏資料。
 * - 已登入管理員：「管理後台 · 登出」。
 * - 已登入非管理員：「管理員登入 · 登出」（登出後可改用管理員帳號）。
 * 僅為入口連結，不做任何權限放寬；權限一律由伺服器端驗證。
 */
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";

const linkClass =
  "inline-flex min-h-[44px] items-center text-xs text-[#f2ead8]/45 transition hover:text-[#f2ead8]/80";

export function AdminFooterLink() {
  const { user, isAdmin, loading, signOut } = useAuth();

  if (!loading && user && isAdmin) {
    return (
      <span className="inline-flex items-center gap-2">
        <Link href="/admin/usage" className={linkClass} title="進入管理後台">
          管理後台
        </Link>
        <span aria-hidden="true" className="text-xs text-[#f2ead8]/25">·</span>
        <button
          type="button"
          onClick={() => void signOut()}
          className={linkClass}
          title="管理員登出"
        >
          登出
        </button>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Link href="/admin/usage" className={linkClass} title="管理員登入">
        管理員登入
      </Link>
      {!loading && user && !isAdmin ? (
        <>
          <span aria-hidden="true" className="text-xs text-[#f2ead8]/25">·</span>
          <button
            type="button"
            onClick={() => void signOut()}
            className={linkClass}
            title="登出目前帳號"
          >
            登出
          </button>
        </>
      ) : null}
    </span>
  );
}
