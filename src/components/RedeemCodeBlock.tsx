"use client";

import { useEffect, useRef, useState } from "react";
import { getRedeemErrorMessage, type RedeemErrorCode } from "@/lib/redeemCodes";
import { readJsonResponseStrict } from "@/lib/readJsonResponse";
import { classifyRedeemOutcome, REDEEM_PENDING_MESSAGE } from "@/lib/redeemRetry";
import { trackEvent } from "@/lib/trackEvent";

interface Props {
  resultId: string;
  onUnlocked: (fullText: string, remainingUses: number, recovered?: boolean) => void;
  /** 解鎖產生中通知父層停用其他付款／重抽入口 */
  onBusyChange?: (busy: boolean) => void;
}

export default function RedeemCodeBlock({ resultId, onUnlocked, onBusyChange }: Props) {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [networkPending, setNetworkPending] = useState(false);
  const pendingRef = useRef<HTMLDivElement | null>(null);
  const retryButtonRef = useRef<HTMLButtonElement | null>(null);

  // 待確認提示出現時帶進視窗並移入焦點，避免手機上藏在畫面下方看不到
  useEffect(() => {
    if (!networkPending) return;
    const timer = window.setTimeout(() => {
      pendingRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      retryButtonRef.current?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [networkPending]);

  async function handleRedeem() {
    if (loading) return; // 防連點／Enter 重複送出，避免重複扣次
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setError("請輸入通行碼");
      return;
    }

    trackEvent("generation_start");
    setLoading(true);
    onBusyChange?.(true);
    setError("");
    setSuccess("");
    setNetworkPending(false);

    try {
      const res = await fetch("/api/redeem/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmed, resultId }),
      });

      // 回應傳到一半中斷（截斷 JSON）與未收到回應同屬「狀態待確認」，
      // 統一顯示同筆重試，不走一般錯誤分支。
      const parsed = await readJsonResponseStrict<{
        ok: boolean;
        recovered?: boolean;
        remainingUses?: number;
        fullText?: string;
        errorCode?: string;
      }>(res);
      const outcome = classifyRedeemOutcome({
        parseFailed: !parsed.ok,
        httpOk: res.ok,
        data: parsed.ok ? parsed.data : null,
      });

      if (outcome.kind === "uncertain") {
        trackEvent("generation_failed");
        setNetworkPending(true);
        setError(REDEEM_PENDING_MESSAGE);
        return;
      }
      if (outcome.kind === "business_error") {
        trackEvent("generation_failed");
        setError(getRedeemErrorMessage(outcome.errorCode as RedeemErrorCode));
        return;
      }

      trackEvent("reading_delivered");
      setSuccess(
        outcome.recovered
          ? `已取回原來信，這次沒有再扣次。剩餘 ${outcome.remainingUses} 次。`
          : `解鎖成功，本通行碼剩餘 ${outcome.remainingUses} 次。`,
      );
      onUnlocked(outcome.fullText, outcome.remainingUses, outcome.recovered);
    } catch {
      // 網路中斷時無法確認交易是否已完成：保留原 resultId 與通行碼供同筆重試，
      // 不保證未扣次，也不叫使用者重新購買。
      trackEvent("generation_failed");
      setNetworkPending(true);
      setError(REDEEM_PENDING_MESSAGE);
    } finally {
      setLoading(false);
      onBusyChange?.(false);
    }
  }

  if (success) {
    return (
      <div className="state-success mt-6" role="status">
        <p className="font-medium">✓ {success}</p>
      </div>
    );
  }

  return (
    <div className="glass-panel mt-6 rounded-md p-5 sm:p-6">
      <p className="font-display text-base font-semibold tracking-[0.08em] text-[#f2ead8]">
        已有宇宙通行碼？
      </p>
      <p className="mt-1.5 text-base leading-8 text-[#f2ead8]/80">
        已購買次數方案時，輸入宇宙通行碼即可解鎖本次完整／深度解讀，每成功解鎖一次扣除 1 次。免費摘要不扣次數；若你剛完成單次付款，系統會自動解鎖，不必再輸入通行碼，這裡是備援方式。
      </p>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="text"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            setError("");
          }}
          onKeyDown={(e) => e.key === "Enter" && !loading && handleRedeem()}
          placeholder="請輸入你的宇宙通行碼"
          maxLength={12}
          className="field-input font-mono tracking-[0.12em] sm:flex-1"
          disabled={loading}
          aria-label="宇宙通行碼"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={Boolean(error)}
        />
        <button
          onClick={handleRedeem}
          disabled={loading || !code.trim()}
          className="btn-primary w-full sm:w-auto sm:whitespace-nowrap"
        >
          {loading ? "正在撰寫完整解讀，請稍候…" : "使用通行碼解鎖完整版"}
        </button>
      </div>

      {error && (
        <div
          ref={networkPending ? pendingRef : undefined}
          className="state-error mt-3 scroll-mt-24"
          role="alert"
        >
          <p>
            {networkPending
              ? error
              : `${error}。請確認通行碼是否正確、是否仍有剩餘次數，或稍後再試；若剛才連線中斷，請用同一組通行碼重試這一筆，先確認是否已解鎖，暫時不用重新購買。`}
          </p>
          {networkPending && (
            <button
              ref={retryButtonRef}
              type="button"
              onClick={handleRedeem}
              disabled={loading}
              className="btn-primary mt-3 w-full sm:w-auto"
            >
              {loading ? "確認中，請稍候…" : "重試這一筆"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
