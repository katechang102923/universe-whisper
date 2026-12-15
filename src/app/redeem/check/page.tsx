"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";
import { readJsonResponse } from "@/lib/readJsonResponse";

type CheckResult = {
  code: string;
  planName: string;
  displayName: string;
  totalUses: number;
  remainingUses: number;
  status: string;
  statusLabel: string;
  expiresAt: string;
  usedCount: number;
  lastUsedAt: string | null;
};

const STATUS_STYLE: Record<string, string> = {
  active:   "status-badge",
  used_up:  "status-badge status-badge--error",
  expired:  "status-badge status-badge--muted",
  disabled: "status-badge status-badge--muted",
};

function RedeemCheckForm() {
  const searchParams = useSearchParams();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<CheckResult | null>(null);

  // Auto-fill and check if ?code= is in URL
  useEffect(() => {
    const paramCode = searchParams.get("code");
    if (!paramCode) return;
    const upper = paramCode.toUpperCase();
    // 延後到 microtask 再更新狀態，避免在 effect body 內同步 setState（行為不變）
    queueMicrotask(() => {
      setCode(upper);
      void doCheck(upper);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function doCheck(codeToCheck: string) {
    const trimmed = codeToCheck.trim().toUpperCase();
    if (!trimmed) { setError("請輸入宇宙通行碼"); return; }
    setLoading(true);
    setError("");
    setResult(null);

    try {
      const res = await fetch("/api/redeem/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmed }),
      });
      const data = await readJsonResponse<{ ok: boolean; error?: string } & Partial<CheckResult>>(res, { ok: false });
      if (!res.ok || !data.ok) {
        setError(data.error ?? "查詢失敗，請稍後再試");
        return;
      }
      setResult(data as CheckResult);
    } catch {
      setError("網路錯誤，請稍後再試");
    } finally {
      setLoading(false);
    }
  }

  function handleCheck() {
    void doCheck(code);
  }

  const expiryStr = result
    ? new Date(result.expiresAt).toLocaleDateString("zh-TW", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Taipei" })
    : "";
  const lastUsedStr = result?.lastUsedAt
    ? new Date(result.lastUsedAt).toLocaleDateString("zh-TW", {
        year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Taipei" })
    : null;

  return (
    <>
      {/* Input */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          type="text"
          value={code}
          onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(""); setResult(null); }}
          onKeyDown={(e) => e.key === "Enter" && !loading && handleCheck()}
          placeholder="UW-XXXX-XXXX"
          maxLength={12}
          className="field-input flex-1 font-mono tracking-[0.14em]"
          disabled={loading}
          aria-label="宇宙通行碼"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={Boolean(error)}
        />
        <button
          onClick={handleCheck}
          disabled={loading || !code.trim()}
          className="btn-primary sm:whitespace-nowrap"
        >
          {loading ? "查詢中…" : "查詢通行碼"}
        </button>
      </div>

      {error && (
        <p className="state-error mt-3" role="alert">{error}。請確認通行碼格式（UW-XXXX-XXXX）後再試一次。</p>
      )}

      {!result && !error && !loading && (
        <p className="state-empty mt-6">尚未查詢。輸入通行碼後，這裡會顯示剩餘次數、到期日與使用狀態。</p>
      )}

      {/* Result card */}
      {result && (
        <div className="mt-6 border-t border-[#c9a86a]/35 pt-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="break-all font-mono text-xl font-bold tracking-[0.16em] text-[#dcc08d]">{result.code}</p>
              <p className="mt-0.5 text-sm leading-7 text-[#f2ead8]/80">{result.displayName}</p>
            </div>
            <span className={STATUS_STYLE[result.status] ?? "status-badge status-badge--muted"}>
              {result.statusLabel}
            </span>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="border-t border-[#c9a86a]/30 py-3 text-center">
              <p className="text-sm text-[#f2ead8]/78">剩餘次數</p>
              <p className="mt-1 text-4xl font-bold text-[#f2ead8]">
                {result.remainingUses}
                <span className="ml-1 text-lg font-normal text-[#f2ead8]/75">/ {result.totalUses}</span>
              </p>
            </div>
            <div className="border-t border-[#c9a86a]/30 py-3 text-center">
              <p className="text-sm text-[#f2ead8]/78">到期日</p>
              <p className="mt-1 text-base font-semibold leading-7 text-[#f2ead8]">{expiryStr}</p>
            </div>
          </div>

          <div className="mt-4 space-y-2 text-sm leading-7 text-[#f2ead8]/80">
            <div className="flex justify-between">
              <span>已使用次數</span>
              <span className="text-[#f2ead8]">{result.usedCount} 次</span>
            </div>
            {lastUsedStr && (
              <div className="flex justify-between">
                <span>最近使用</span>
                <span className="text-[#f2ead8]">{lastUsedStr}</span>
              </div>
            )}
          </div>

          {result.status === "active" && result.remainingUses > 0 && (
            <p className="state-success mt-4">
              ✓ 此通行碼有效，可在塔羅頁或結果頁輸入通行碼，解鎖完整／深度解讀。
            </p>
          )}
        </div>
      )}
    </>
  );
}

export default function RedeemCheckPage() {
  return (
    <AppShell>
      <section className="mx-auto w-full max-w-[1120px] py-5 sm:py-8">
        <PageNavActions className="mb-4" />
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_560px] lg:gap-14">
          <div className="min-w-0">
            <p className="eyebrow">宇宙通行碼</p>
            <h1 className="font-display mt-2 text-3xl font-semibold text-[#f2ead8] sm:text-[2.75rem]">查詢剩餘次數</h1>
            <p className="mt-3 max-w-xl text-base leading-8 text-[#f2ead8]/84">
              輸入你的宇宙通行碼，查看剩餘可用次數、有效期限與使用狀態。每日免費抽牌不使用通行碼次數；通行碼是用來解鎖完整／深度解讀的付費次數。
            </p>
          </div>
          <div className="min-w-0 border-t-2 border-[#c9a86a]/60 bg-[#121830] p-5 sm:p-6">

        <Suspense fallback={<div className="state-loading" role="status"><span className="spinner" /> 正在準備查詢…</div>}>
          <RedeemCheckForm />
        </Suspense>
          </div>
        </div>

        {/* 使用說明 */}
        <div className="book-section mt-10 text-base leading-8 text-[#f2ead8]/84">
          <h2 className="font-display mb-3 text-xl font-semibold text-[#f2ead8]">宇宙通行碼使用說明</h2>
          <ul className="grid gap-x-10 gap-y-2 md:grid-cols-2">
            <li>· 免費版看牌面與基礎／摘要解讀；想看完整／深度解讀時，在結果頁輸入通行碼解鎖</li>
            <li>· 當今日免費次數用完，也可在塔羅頁輸入通行碼繼續抽牌並解鎖完整版</li>
            <li>· 每成功解鎖一次完整解讀，扣除 1 次；方案為 NT$49／1 次、NT$220／5 次、NT$350／10 次</li>
            <li>· 購買後 60 天內使用完畢</li>
            <li>· 不綁帳號，可分享給朋友共同使用</li>
            <li>· 次數用完或逾期後即失效</li>
          </ul>
        </div>

        <div className="mt-8">
          <Link href="/tarot" className="btn-secondary btn-sm">
            回到塔羅抽牌
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
