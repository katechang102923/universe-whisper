"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { readJsonResponse } from "@/lib/readJsonResponse";
import { trackEvent } from "@/lib/trackEvent";

// ── 型別 ──────────────────────────────────────────────────────────────────────

type OrderStatus  = "loading" | "pending" | "paid" | "failed" | "not_found" | "error";
type SyncStatus   = "idle" | "syncing" | "synced" | "still_pending" | "error";
type EmailStatus  = "idle" | "sending" | "sent" | "error";

type EmailErrorCode =
  | "MISSING_ENV"
  | "MISSING_REDEEM_CODE"
  | "MISSING_FIELD"
  | "INVALID_EMAIL"
  | "ORDER_NOT_FOUND"
  | "REDEEM_CODE_NOT_FOUND"
  | "RESEND_FAILED"
  | "UNKNOWN_ERROR";

interface CodeDetail {
  totalUses?:     number;
  remainingUses?: number;
  expiresAt?:     string | null;
  displayName?:   string;
}

interface OrderResult {
  status:          OrderStatus;
  merchantTradeNo: string;
  planName?:       string;
  amount?:         number;
  redeemCode?:     string | null;
  redeemCodeId?:   string | null;   // fallback：有些訂單只存 redeemCodeId
  paidAt?:         string | null;
  codeDetail?:     CodeDetail | null;
  /** 遮罩後的 email（僅供顯示，不可用於寄信） */
  buyerEmail?:     string | null;
  /** 是否有真實 buyerEmail（server side 查詢時使用） */
  hasBuyerEmail?:  boolean;
  emailSent?:      boolean;
  emailSentAt?:    string | null;
  emailError?:     string | null;
}

// ── 錯誤碼 → 友善訊息 ────────────────────────────────────────────────────────

function emailErrorMessage(code: EmailErrorCode | string | undefined): string {
  switch (code) {
    case "MISSING_ENV":
      return "Email 系統尚未設定完成，請先複製通行碼保存，或聯繫客服補寄。";
    case "MISSING_REDEEM_CODE":
    case "MISSING_FIELD":
      return "缺少通行碼，請重新整理頁面後再試。";
    case "INVALID_EMAIL":
      return "Email 格式不正確，請確認後再試。";
    case "ORDER_NOT_FOUND":
      return "找不到訂單資料，請複製通行碼並聯繫客服。";
    case "REDEEM_CODE_NOT_FOUND":
      return "找不到通行碼資料，請聯繫客服。";
    case "RESEND_FAILED":
      return "Email 備份寄送失敗，可能是寄信服務暫時異常。請先複製通行碼保存，稍後再試。";
    default:
      return "Email 備份寄送失敗，不影響通行碼使用。請先複製通行碼保存，或稍後再試。";
  }
}

// ── 輪詢參數 ──────────────────────────────────────────────────────────────────

const POLL_DELAYS_MS = [0, 2000, 5000];
const MAX_POLLS      = POLL_DELAYS_MS.length;
const PHASE_2_POLLS  = 2;

// ── 元件 ──────────────────────────────────────────────────────────────────────

export default function PaymentResultClient() {
  const searchParams    = useSearchParams();
  const merchantTradeNo = searchParams.get("merchantTradeNo") ?? "";

  const [order,       setOrder]       = useState<OrderResult>({ status: "loading", merchantTradeNo });
  const [pollCount,   setPollCount]   = useState(0);
  const [pollStopped, setPollStopped] = useState(false);

  // Email 備份
  const [email,       setEmail]       = useState("");
  const [emailStatus, setEmailStatus] = useState<EmailStatus>("idle");
  const [emailMsg,    setEmailMsg]    = useState("");

  // 複製
  const [codeCopied,    setCodeCopied]    = useState(false);
  const [tradeNoCopied, setTradeNoCopied] = useState(false);

  // 保存狀態
  const [codeSaved,   setCodeSaved]   = useState(false);
  const [showUnsaved, setShowUnsaved] = useState(false);

  // 單次付款塔羅接續流程
  const [pendingTarot, setPendingTarot] = useState<{
    paymentPurpose: "tarot_single_draw" | "tarot_unlock_full";
    mode?: string;
  } | null>(null);

  // 同步
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [syncMsg,    setSyncMsg]    = useState("");
  const autoSyncedRef = useRef(false);

  // ── 輪詢 order-status ─────────────────────────────────────────────────────

  const fetchOrder = useCallback(async () => {
    if (!merchantTradeNo) return;
    try {
      const res  = await fetch(
        `/api/ecpay/order-status?merchantTradeNo=${encodeURIComponent(merchantTradeNo)}`,
      );
      const data = await readJsonResponse<{
        ok:               boolean;
        productType?:     string;
        redirectTo?:      string;
        status?:          string;
        merchantTradeNo?: string;
        planName?:        string;
        amount?:          number;
        redeemCode?:      string | null;
        redeemCodeId?:    string | null;
        paidAt?:          string | null;
        codeDetail?:      CodeDetail | null;
        buyerEmail?:      string | null;
        hasBuyerEmail?:   boolean;
        emailSent?:       boolean;
        emailSentAt?:     string | null;
        emailError?:      string | null;
      }>(res, { ok: false });

      // 若這其實是 NT$149 四核心星座訂單（非通行碼），導回 astro-profile 流程，
      // 不要在通行碼結果頁顯示通行碼 UI。
      if (data.ok && data.productType === "astro_profile" && data.redirectTo) {
        window.location.replace(data.redirectTo);
        return;
      }

      if (!res.ok || !data.ok) {
        setOrder((prev) => ({ ...prev, status: "not_found" }));
        return;
      }

      setOrder({
        status:          data.status as OrderStatus,
        merchantTradeNo: data.merchantTradeNo ?? merchantTradeNo,
        planName:        data.planName,
        amount:          data.amount,
        redeemCode:      data.redeemCode,
        redeemCodeId:    data.redeemCodeId,
        paidAt:          data.paidAt,
        codeDetail:      data.codeDetail,
        buyerEmail:      data.buyerEmail ?? null,       // 遮罩後，僅顯示用
        hasBuyerEmail:   data.hasBuyerEmail ?? false,  // API server 查真實 email 時用
        emailSent:       data.emailSent,
        emailSentAt:     data.emailSentAt,
        emailError:      data.emailError,
      });

      // ★ 不把遮罩 email 填入 input！
      //   input 用於使用者自行輸入或留空（留空時 API 用 buyerEmail）
      if (data.emailSent) setCodeSaved(true);
    } catch {
      setOrder((prev) => ({ ...prev, status: "error" }));
    }
  }, [merchantTradeNo]);

  useEffect(() => {
    if (!merchantTradeNo) {
      queueMicrotask(() => setOrder({ status: "not_found", merchantTradeNo: "" }));
      return;
    }
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    POLL_DELAYS_MS.forEach((delay, i) => {
      const t = setTimeout(async () => {
        if (cancelled) return;
        setPollCount(i + 1);
        await fetchOrder();
        if (i === POLL_DELAYS_MS.length - 1) setPollStopped(true);
      }, delay);
      timers.push(t);
    });
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merchantTradeNo]);

  useEffect(() => {
    const code = order.redeemCode ?? order.redeemCodeId ?? null;
    if ((order.status === "paid" && code) || order.status === "failed") {
      queueMicrotask(() => {
        setPollStopped(true);
        setPollCount(MAX_POLLS);
      });
    }
  }, [order.status, order.redeemCode, order.redeemCodeId]);

  useEffect(() => {
    if (order.emailSent) queueMicrotask(() => setCodeSaved(true));
  }, [order.emailSent]);

  // 付款結果明確追蹤（依訂單狀態，不靠畫面文案猜測；同一訂單只送一次）
  const trackedPaymentRef = useRef("");
  useEffect(() => {
    if (order.status !== "paid" && order.status !== "failed") return;
    const key = `${merchantTradeNo}:${order.status}`;
    if (trackedPaymentRef.current === key) return;
    trackedPaymentRef.current = key;
    trackEvent(order.status === "paid" ? "payment_success" : "payment_failed");
  }, [order.status, merchantTradeNo]);

  // 付款成功且是解鎖本次結果：自動回到抽牌頁解鎖生成，不必先保存/輸入通行碼（通行碼僅備援，已寄 Email 備份）
  const autoRedirectedRef = useRef(false);
  useEffect(() => {
    const code = order.redeemCode ?? order.redeemCodeId ?? null;
    if (autoRedirectedRef.current) return;
    if (order.status !== "paid" || !code) return;
    if (pendingTarot?.paymentPurpose !== "tarot_unlock_full") return;
    autoRedirectedRef.current = true;
    const t = window.setTimeout(() => {
      window.location.replace(
        `/tarot?code=${encodeURIComponent(code)}${pendingTarot.mode === "three_card" ? "&spread=three" : ""}`,
      );
    }, 1200);
    return () => window.clearTimeout(t);
  }, [order.status, order.redeemCode, order.redeemCodeId, pendingTarot]);

  // 讀取塔羅抽牌暫存（單次付款接續流程用）
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("tarotPendingPayment");
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        paymentPurpose: "tarot_single_draw" | "tarot_unlock_full";
        mode?: string;
        createdAt?: number;
      };
      if (parsed.createdAt && Date.now() - parsed.createdAt > 2 * 60 * 60 * 1000) return;
      queueMicrotask(() => setPendingTarot(parsed));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const code = order.redeemCode ?? order.redeemCodeId ?? null;
    if (pollStopped && !code && !autoSyncedRef.current) {
      autoSyncedRef.current = true;
      void handleSync();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollStopped, order.redeemCode, order.redeemCodeId]);

  // ── 同步 sync-order ───────────────────────────────────────────────────────

  async function handleSync() {
    if (syncStatus === "syncing") return;
    setSyncStatus("syncing");
    setSyncMsg("");
    try {
      const res  = await fetch("/api/ecpay/sync-order", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ merchantTradeNo }),
      });
      const data = await readJsonResponse<{
        ok: boolean; status?: string; redeemCode?: string | null;
        codeDetail?: CodeDetail | null; message?: string; error?: string;
      }>(res, { ok: false });
      if (data.ok && data.status === "paid" && data.redeemCode) {
        setSyncStatus("synced");
        setOrder((prev) => ({
          ...prev,
          status:     "paid",
          redeemCode: data.redeemCode ?? prev.redeemCode,
          codeDetail: data.codeDetail ?? prev.codeDetail,
        }));
        await fetchOrder();
      } else if (data.ok && data.status === "pending") {
        setSyncStatus("still_pending");
        setSyncMsg("尚未收到綠界付款確認，通常需要 1～3 分鐘。請稍候片刻再按一次「重新同步付款狀態」；若已扣款且超過 5 分鐘仍未成功，請複製訂單編號聯繫客服。");
      } else {
        setSyncStatus("error");
        setSyncMsg(
          data.error === "SYNC_LIMIT_EXCEEDED"
            ? "查詢次數已達上限，請聯繫客服並提供訂單編號。"
            : data.message ?? "同步失敗，請聯繫客服並提供訂單編號。",
        );
      }
    } catch {
      setSyncStatus("error");
      setSyncMsg("網路錯誤，請稍後再試。");
    }
  }

  // ── 複製 ─────────────────────────────────────────────────────────────────

  function handleCopyCode() {
    const displayRedeemCode = order.redeemCode ?? order.redeemCodeId ?? null;
    if (!displayRedeemCode) return;
    void navigator.clipboard.writeText(displayRedeemCode).then(() => {
      setCodeCopied(true);
      setCodeSaved(true);
      setTimeout(() => setCodeCopied(false), 2500);
    });
  }

  function handleCopyTradeNo() {
    void navigator.clipboard.writeText(merchantTradeNo).then(() => {
      setTradeNoCopied(true);
      setTimeout(() => setTradeNoCopied(false), 2000);
    });
  }

  // ── 寄送 Email ────────────────────────────────────────────────────────────

  async function handleSendEmail() {
    if (emailStatus === "sending") return;
    const trimmed = email.trim();

    // 有填 email 才驗格式；沒填表示要用 buyerEmail（server side 查）
    if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailMsg("Email 格式不正確，請確認後再試。");
      return;
    }
    // 沒填 email 且也沒有 buyerEmail → 提示輸入
    if (!trimmed && !order.hasBuyerEmail) {
      setEmailMsg("請輸入要接收備份的 Email。");
      return;
    }

    // displayRedeemCode：優先 redeemCode，fallback redeemCodeId
    const displayRedeemCode = order.redeemCode ?? order.redeemCodeId ?? null;

    if (!displayRedeemCode) {
      setEmailMsg("缺少通行碼，請重新整理頁面後再試。");
      return;
    }

    setEmailStatus("sending");
    setEmailMsg("");

    try {
      const body: Record<string, string> = {
        redeemCode: displayRedeemCode,   // 畫面上顯示的通行碼，必帶
      };
      if (merchantTradeNo) body.merchantTradeNo = merchantTradeNo;
      if (trimmed)         body.email = trimmed;


      const res  = await fetch("/api/redeem-codes/send-email", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(body),
      });
      const data = await readJsonResponse<{
        ok: boolean; message?: string; errorCode?: string;
      }>(res, { ok: false });

      if (data.ok) {
        setEmailStatus("sent");
        setCodeSaved(true);
        setEmailMsg(data.message ?? "已寄出通行碼，請到信箱確認。");
        await fetchOrder();
      } else {
        setEmailStatus("error");
        setEmailMsg(emailErrorMessage(data.errorCode as EmailErrorCode));
      }
    } catch {
      setEmailStatus("error");
      setEmailMsg("網路錯誤，請稍後再試。");
    }
  }

  // ── 離開前確認 ────────────────────────────────────────────────────────────

  function handleGoDrawClick(e: React.MouseEvent) {
    if (!codeSaved) { e.preventDefault(); setShowUnsaved(true); }
  }

  function fmtExpiry(iso: string | null | undefined): string {
    if (!iso) return "—";
    return new Date(iso).toLocaleDateString("zh-TW", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Taipei" });
  }

  // ── Loading / Pending ─────────────────────────────────────────────────────

  const isPaidNoCode   = order.status === "paid" && !(order.redeemCode ?? order.redeemCodeId);
  const isStillWaiting = ((order.status === "loading" || order.status === "pending" || isPaidNoCode) && !pollStopped);

  if (isStillWaiting) {
    return (
      <AppShell>
        <section className="mx-auto w-full max-w-md py-20 text-center">
          <div className="spinner mx-auto mb-6 !h-10 !w-10" role="status" aria-label="付款確認中" />
          <h1 className="font-display text-2xl font-semibold text-[#f2ead8]">付款確認中</h1>
          <p className="mt-3 text-base leading-8 text-[#f2ead8]/80">
            {pollCount >= PHASE_2_POLLS ? "正在向綠界確認付款結果，請稍候…" : "付款結果確認中，請稍候。"}
          </p>
        </section>
      </AppShell>
    );
  }

  // ── 補救畫面 ──────────────────────────────────────────────────────────────

  if ((order.status === "loading" || order.status === "pending" || isPaidNoCode) && pollStopped) {
    const isPaid = isPaidNoCode;
    return (
      <AppShell>
        <section className="mx-auto w-full max-w-md py-12">
          <div className="text-center">
            <p className="font-display text-4xl text-[#dcc08d]" aria-hidden="true">☾</p>
            <h1 className="mt-4 font-display text-2xl font-semibold text-[#f2ead8]">
              {isPaid ? "付款已確認，通行碼產生中" : "確認付款狀態中"}
            </h1>
            <p className="mt-3 text-base leading-8 text-[#f2ead8]/80">
              {isPaid
                ? <>系統已收到付款，正在產生通行碼。<br/>請點下方按鈕立即同步。</>
                : <>付款確認同步中，綠界通知可能需要 1～3 分鐘。<br/>請點下方按鈕重新同步付款狀態。</>}
            </p>
          </div>

          <div className="mt-6 glass-panel rounded-md p-5 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-[#f2ead8]/75">訂單編號</p>
                <p className="mt-0.5 font-mono text-[#f2ead8]/90 break-all">{merchantTradeNo || "—"}</p>
              </div>
              {order.planName && <div><p className="text-xs text-[#f2ead8]/75">方案</p><p className="mt-0.5 break-words text-[#f2ead8]">{order.planName}</p></div>}
              {order.amount != null && <div><p className="text-xs text-[#f2ead8]/75">金額</p><p className="mt-0.5 break-words text-[#f2ead8]">NT${order.amount}</p></div>}
            </div>
          </div>

          {syncMsg && (
            <div className={syncStatus === "error" || syncStatus === "still_pending" ? "state-error mt-4" : "state-success mt-4"} role="alert">
              {syncMsg}
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button onClick={() => void handleSync()} disabled={syncStatus === "syncing"}
              className="btn-primary w-full">
              {syncStatus === "syncing" ? <><span className="spinner" />同步中…</> : "重新同步付款狀態"}
            </button>
            <button onClick={() => void fetchOrder()}
              className="btn-secondary w-full">
              重新查詢
            </button>
            <button onClick={handleCopyTradeNo}
              className="btn-secondary btn-sm w-full">
              {tradeNoCopied ? "✓ 已複製訂單編號" : "複製訂單編號"}
            </button>
            <a href={`mailto:ciut0000@gmail.com?subject=付款成功但未收到通行碼&body=訂單編號：${merchantTradeNo}`}
              className="btn-secondary btn-sm w-full">
              聯繫客服
            </a>
          </div>
        </section>
      </AppShell>
    );
  }

  // ── 付款失敗 ──────────────────────────────────────────────────────────────

  if (order.status === "failed") {
    return (
      <AppShell>
        <section className="mx-auto w-full max-w-md py-20 text-center">
          <p className="font-display text-5xl text-[#f0b4a8]" aria-hidden="true">✕</p>
          <h1 className="mt-4 font-display text-2xl font-semibold text-[#f2ead8]">付款未成功</h1>
          <p className="mt-3 text-base leading-8 text-[#f2ead8]/80">此次付款未能完成，你的帳戶不會被收費。可以回到塔羅頁重新選擇方案再試一次；若已收到扣款通知，請保留訂單資訊並聯繫客服，不要重複付款。</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link href="/tarot" className="btn-primary">回到塔羅頁</Link>
          </div>
        </section>
      </AppShell>
    );
  }

  // ── 找不到 / 錯誤 ─────────────────────────────────────────────────────────

  if (order.status === "not_found" || order.status === "error") {
    const isError = order.status === "error";
    return (
      <AppShell>
        <section className="mx-auto w-full max-w-md py-16 text-center">
          <p className="font-display text-4xl text-[#dcc08d]" aria-hidden="true">☾</p>
          <h1 className="mt-4 font-display text-2xl font-semibold text-[#f2ead8]">
            {isError ? "查詢時發生錯誤" : "查不到此訂單"}
          </h1>
          <p className="mt-3 text-base leading-8 text-[#f2ead8]/80">
            {isError
              ? <>查詢付款狀態時發生暫時性錯誤。<br/>請稍後再試或重新整理頁面。</>
              : <>查不到此訂單，請確認訂單編號或聯繫客服。<br/>若你剛完成付款，綠界通知可能需要 1～3 分鐘，請稍候再查詢。</>}
          </p>

          {merchantTradeNo && (
            <div className="mt-6 glass-panel rounded-md p-5 text-sm">
              <p className="text-xs text-[#f2ead8]/75">查詢的訂單編號</p>
              <p className="mt-0.5 font-mono text-[#f2ead8]/90 break-all">{merchantTradeNo}</p>
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button onClick={() => void fetchOrder()}
              className="btn-secondary w-full">
              重新查詢
            </button>
            {merchantTradeNo && (
              <button onClick={handleCopyTradeNo}
                className="btn-secondary btn-sm w-full">
                {tradeNoCopied ? "✓ 已複製訂單編號" : "複製訂單編號"}
              </button>
            )}
            <a href={`mailto:ciut0000@gmail.com?subject=查不到付款訂單&body=訂單編號：${merchantTradeNo}`}
              className="btn-secondary btn-sm w-full">
              聯繫客服
            </a>
            <Link href="/tarot" className="btn-secondary w-full">回到塔羅頁</Link>
          </div>
        </section>
      </AppShell>
    );
  }

  // ── 付款成功 ──────────────────────────────────────────────────────────────

  // 統一的通行碼變數：畫面顯示與寄信都使用同一來源
  const displayRedeemCode = order.redeemCode ?? order.redeemCodeId ?? null;

  const hasBuyerEmail = Boolean(order.hasBuyerEmail);

  // Email 狀態 Banner
  const emailBanner = (() => {
    if (order.emailSent) {
      return (
        <div className="state-success">
          ✓ 已自動寄出通行碼到{order.buyerEmail ? ` ${order.buyerEmail}` : "你的信箱"}，請到信箱確認。
        </div>
      );
    }
    if (order.emailError && !order.emailSent) {
      return (
        <div className="state-loading">
          Email 備份寄送失敗，不影響通行碼使用。請先複製通行碼保存，或稍後再試。
        </div>
      );
    }
    return (
      <div className="state-empty text-left">
        你可以輸入 Email，將通行碼寄到信箱備份。
      </div>
    );
  })();

  return (
    <AppShell>
      <section className="mx-auto w-full max-w-md py-12">

        {/* 未保存警告彈窗 */}
        {showUnsaved && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="unsaved-code-title">
            <div className="modal-panel">
              <p className="font-display text-base font-semibold text-[#f2ead8]">你還沒有保存通行碼</p>
              <p className="mt-2 text-sm leading-7 text-[#f2ead8]/85">
                之後查詢剩餘次數或再次抽牌會需要這組通行碼。建議先複製或寄到 Email 備份。
              </p>
              <div className="mt-4 flex gap-2">
                <button onClick={() => setShowUnsaved(false)}
                  className="btn-secondary btn-sm flex-1">
                  返回保存
                </button>
                <Link href="/tarot"
                  className="btn-secondary btn-sm flex-1">
                  確定開始抽牌
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="text-center">
          <p className="font-display text-5xl text-[#dcc08d]" aria-hidden="true">☾</p>
          <h1 className="mt-4 font-display text-3xl font-semibold text-[#f2ead8]">購買成功！</h1>
          <p className="mt-2 text-base leading-8 text-[#f2ead8]/80">
            {pendingTarot?.paymentPurpose === "tarot_unlock_full"
              ? "付款成功，正在自動回到抽牌頁解鎖完整／深度解讀，不必另外輸入通行碼。下方通行碼是備援保存，之後查詢次數或再次抽牌會用到。"
              : "你的宇宙通行碼已準備好，請妥善保存。之後在結果頁輸入通行碼即可解鎖完整／深度解讀，每解鎖一次扣除 1 次。"}
          </p>
        </div>

        {/* 通行碼卡片 */}
        <div className="mt-8 glass-panel rounded-md px-6 py-6 text-center">
          <p className="eyebrow">宇宙通行碼</p>
          <p className="mt-3 font-mono break-all text-2xl font-bold tracking-[0.14em] text-[#dcc08d] select-all sm:text-3xl sm:tracking-[0.22em]">
            {displayRedeemCode ?? "—"}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3 text-left text-sm">
            <div>
              <p className="text-xs text-[#f2ead8]/75">方案</p>
              <p className="mt-0.5 break-words text-[#f2ead8]">{order.codeDetail?.displayName ?? order.planName ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-[#f2ead8]/75">費用</p>
              <p className="mt-0.5 break-words text-[#f2ead8]">NT${order.amount ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-[#f2ead8]/75">剩餘次數</p>
              <p className="mt-0.5 break-words text-[#f2ead8]">{order.codeDetail?.remainingUses ?? "—"} 次</p>
            </div>
            <div>
              <p className="text-xs text-[#f2ead8]/75">有效期至</p>
              <p className="mt-0.5 break-words text-[#f2ead8]">{fmtExpiry(order.codeDetail?.expiresAt)}</p>
            </div>
          </div>
        </div>

        <p className="mt-3 text-center text-sm leading-7 text-[#f2ead8]/75">
          請先保存此通行碼。此通行碼不綁帳號，可自行使用，也可分享給朋友共同使用。
        </p>

        {/* 複製按鈕 */}
        <button onClick={handleCopyCode}
          className="btn-secondary mt-4 w-full">
          {codeCopied ? "✓ 已複製通行碼，請妥善保存。" : "複製通行碼"}
        </button>

        {/* Email 備份區塊 */}
        <div className="mt-5 glass-panel rounded-md p-5">
          <p className="font-display text-base font-semibold text-[#f2ead8]">備份通行碼到 Email</p>
          <p className="mt-1 text-sm leading-7 text-[#f2ead8]/80">
            建議將通行碼寄到信箱備份，之後查詢剩餘次數或再次抽牌時會用到。
          </p>

          {/* Email 狀態 banner */}
          <div className="mt-3">{emailBanner}</div>

          {/* 輸入框 + 按鈕（寄送成功後隱藏） */}
          {emailStatus !== "sent" && (
            <div className="mt-4 space-y-2">
              <div className="space-y-1">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); if (emailMsg) setEmailMsg(""); }}
                  onKeyDown={(e) => e.key === "Enter" && void handleSendEmail()}
                  placeholder="請輸入要接收備份的 Email"
                  className="field-input"
                  disabled={emailStatus === "sending"}
                  autoComplete="email"
                  inputMode="email"
                  aria-label="接收通行碼備份的 Email"
                />
                {/* 如果有 buyerEmail → 顯示提示說明（不顯示遮罩 email 作為 placeholder 或 value） */}
                {hasBuyerEmail && (
                  <p className="text-xs text-[#f2ead8]/75">
                    已帶入付款時填寫的 Email，你也可以改成其他信箱。
                  </p>
                )}
              </div>

              {emailMsg && (
                <p className="state-error" role="alert">{emailMsg}</p>
              )}

              <button
                onClick={() => void handleSendEmail()}
                disabled={emailStatus === "sending" || (!email.trim() && !hasBuyerEmail)}
                className="btn-primary w-full"
              >
                {emailStatus === "sending" ? (
                  <><span className="spinner" />寄送中…</>
                ) : (
                  hasBuyerEmail && !email.trim()
                    ? "寄送通行碼到付款 Email"
                    : "寄送通行碼到 Email 備份"
                )}
              </button>
            </div>
          )}

          {emailStatus === "sent" && (
            <p className="state-success mt-3">✓ {emailMsg || "已寄出通行碼，請到信箱確認。"}</p>
          )}
        </div>

        {/* 行動 CTA */}
        {(() => {
          const isSinglePlan = (order.codeDetail?.totalUses ?? 0) === 1;
          const hasPendingTarot = isSinglePlan && Boolean(pendingTarot) && Boolean(displayRedeemCode);
          const tarotReturnHref = displayRedeemCode
            ? `/tarot?code=${encodeURIComponent(displayRedeemCode)}${pendingTarot?.mode === "three_card" ? "&spread=three" : ""}`
            : "/tarot";

          if (hasPendingTarot) {
            return (
              <div className="mt-6 space-y-3">
                <Link href={tarotReturnHref}
                  className="btn-primary w-full">
                  {pendingTarot!.paymentPurpose === "tarot_unlock_full"
                    ? "立即查看完整解讀"
                    : "立即使用此通行碼抽牌"}
                </Link>
                <button onClick={handleCopyCode}
                  className="btn-secondary w-full">
                  {codeCopied ? "✓ 已複製通行碼" : "複製通行碼"}
                </button>
                <Link href={`/redeem/check?code=${encodeURIComponent(displayRedeemCode ?? "")}`}
                  className="btn-secondary btn-sm w-full">
                  查詢剩餘次數
                </Link>
              </div>
            );
          }

          return (
            <div className="mt-6 space-y-3">
              <Link href="/tarot" onClick={handleGoDrawClick}
                className="btn-primary w-full">
                我已保存通行碼，立即抽牌
              </Link>
              <Link href={`/redeem/check?code=${encodeURIComponent(displayRedeemCode ?? "")}`}
                className="btn-secondary w-full">
                查詢剩餘次數
              </Link>
            </div>
          );
        })()}

        <p className="mt-8 text-center text-xs text-[#f2ead8]/70">
          通行碼可用來查詢剩餘次數與再次抽牌。<br/>
          如有問題請透過網站聯絡客服。
        </p>
      </section>
    </AppShell>
  );
}
