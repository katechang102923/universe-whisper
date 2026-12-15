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
    ? new Date(result.expiresAt).toLocaleDateString("zh-TW", { year: "numeric", month: "long", day: "numeric" })
    : "";
  const lastUsedStr = result?.lastUsedAt
    ? new Date(result.lastUsedAt).toLocaleDateString("zh-TW", {
        year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit",
      })
    : null;

  return (
    <>
      {/* Input */}
      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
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
        <div className="glass-panel mt-6 rounded-md p-5 sm:p-6">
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
            <div className="rounded-md border border-[#c9a86a]/30 bg-[#10162e] p-4 text-center">
              <p className="text-sm text-[#f2ead8]/75">剩餘次數</p>
              <p className="mt-1 text-4xl font-bold text-[#f2ead8]">
                {result.remainingUses}
                <span className="ml-1 text-lg font-normal text-[#f2ead8]/75">/ {result.totalUses}</span>
              </p>
            </div>
            <div className="rounded-md border border-[#c9a86a]/30 bg-[#10162e] p-4 text-center">
              <p className="text-sm text-[#f2ead8]/75">到期日</p>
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
      <section className="reading-container py-10 sm:py-14">
        <PageNavActions className="mb-6" />
        <p className="eyebrow">宇宙通行碼</p>
        <h1 className="font-display mt-3 text-3xl font-semibold text-[#f2ead8] sm:text-4xl">查詢剩餘次數</h1>
        <p className="mt-3 text-base leading-8 text-[#f2ead8]/80">
          輸入你的宇宙通行碼，查看剩餘可用次數、有效期限與使用狀態。每日免費抽牌不使用通行碼次數；通行碼是用來解鎖完整／深度解讀的付費次數。
        </p>

        <Suspense fallback={<div className="state-loading mt-7" role="status"><span className="spinner" /> 正在準備查詢…</div>}>
          <RedeemCheckForm />
        </Suspense>

        {/* 使用說明 */}
        <div className="glass-panel mt-8 rounded-md p-5 text-base leading-8 text-[#f2ead8]/80">
          <p className="font-display mb-2 font-semibold text-[#f2ead8]">宇宙通行碼使用說明</p>
          <ul className="space-y-1.5">
            <li>· 免費版看牌面與基礎／摘要解讀；想看完整／深度解讀時，在結果頁輸入通行碼解鎖</li>
            <li>· 當今日免費次數用完，也可在塔羅頁輸入通行碼繼續抽牌並解鎖完整版</li>
            <li>· 每成功解鎖一次完整解讀，扣除 1 次；方案為 NT$49／1 次、NT$220／5 次、NT$350／10 次</li>
            <li>· 購買後 60 天內使用完畢</li>
            <li>· 不綁帳號，可分享給朋友共同使用</li>
            <li>· 次數用完或逾期後即失效</li>
          </ul>
        </div>

        <div className="mt-6 text-center">
          <Link href="/tarot" className="btn-secondary btn-sm">
            回到塔羅抽牌
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
