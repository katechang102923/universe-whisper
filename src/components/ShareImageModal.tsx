"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  canShareImageFiles,
  downloadImageBlob,
  shareImageFile,
  type ShareTemplateKey,
} from "@/lib/shareStory";
import { ShareTemplatePicker } from "@/components/ShareStoryCard";

/**
 * 統一分享彈窗（單張塔羅／三張塔羅／四核心星座共用）。
 * 預覽顯示的就是實際生成的 1080×1920 圖片本身（同一 Blob），
 * 與下載／分享完全一致，不受手機 viewport 影響，也不會有 DOM 預覽溢出問題。
 * iPhone 優先走 Web Share API 檔案分享；不支援時可長按預覽圖儲存至照片，
 * 「下載原圖」為備用。不強迫 Google Drive 或登入。
 */
export function ShareImageModal({
  open,
  onClose,
  title,
  filename,
  note,
  generate,
  onGenerated,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  filename: string;
  note?: string;
  /** 依模板產生 1080×1920 圖片 Blob */
  generate: (template: ShareTemplateKey) => Promise<Blob>;
  onGenerated?: () => void;
}) {
  const [template, setTemplate] = useState<ShareTemplateKey>("starry-night");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "working" | "ready" | "error">("idle");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [canShare] = useState(() => canShareImageFiles());
  const blobRef = useRef<Blob | null>(null);
  const generateRef = useRef(generate);
  useEffect(() => {
    generateRef.current = generate;
  }, [generate]);
  const seqRef = useRef(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const runGenerate = useCallback(async (tpl: ShareTemplateKey) => {
    const seq = ++seqRef.current;
    setStatus("working");
    setError("");
    setNotice("");
    try {
      const blob = await generateRef.current(tpl);
      if (seq !== seqRef.current) return;
      blobRef.current = blob;
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
      setStatus("ready");
    } catch (err) {
      if (seq !== seqRef.current) return;
      setStatus("error");
      setError(err instanceof Error ? err.message : "圖片產生失敗，請稍後再試。");
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    // 開啟彈窗即生成實際圖片（外部系統：Canvas）
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void runGenerate(template);
    // 開啟時生成；模板切換由下方 effect 處理（避免重複）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const firstTemplateRef = useRef(true);
  useEffect(() => {
    if (!open) return;
    if (firstTemplateRef.current) {
      firstTemplateRef.current = false;
      return;
    }
    void runGenerate(template);
  }, [template, open, runGenerate]);

  useEffect(() => {
    if (!open) {
      firstTemplateRef.current = true;
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // 開啟後焦點進入視窗，Tab 在視窗內循環，不跳到背景連結
    const focusTimer = window.setTimeout(() => {
      dialogRef.current
        ?.querySelector<HTMLElement>('button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])')
        ?.focus();
    }, 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    // 只在卸載時釋放
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!open || typeof document === "undefined") return null;

  const handleShare = async () => {
    const blob = blobRef.current;
    if (!blob) return;
    const result = await shareImageFile(blob, filename);
    if (result === "shared") {
      onGenerated?.();
      setNotice("已開啟分享選單，可以存到照片或傳到 IG／Threads。");
    } else if (result === "cancelled") {
      setNotice("");
    } else {
      setNotice("這個瀏覽器不支援直接分享，請長按上方圖片儲存，或使用下載原圖。");
    }
  };

  const handleDownload = () => {
    const blob = blobRef.current;
    if (!blob) return;
    downloadImageBlob(blob, filename);
    onGenerated?.();
    setNotice("原圖下載已開始。手機上也可以長按上方圖片，直接儲存至照片。");
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="flex max-h-[96dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[10px] border border-[#c9a86a]/35 bg-[#10162e] sm:rounded-[10px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 固定標題列 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 sm:px-5">
          <h3 className="font-display text-lg font-semibold tracking-[0.12em] text-moon">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉分享圖"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] border border-white/15 text-base text-moon/85 transition hover:border-[#c9a86a]/60"
          >
            ✕
          </button>
        </div>

        {/* 可獨立捲動內容 */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          <ShareTemplatePicker value={template} onChange={setTemplate} />

          <div className="mx-auto mt-4 w-full max-w-[300px]">
            {previewUrl ? (
              // 實際生成的 1080×1920 圖本身；長按可儲存至照片（iOS Safari）
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="分享圖預覽（長按可儲存至照片）"
                className={`block aspect-[9/16] w-full select-none object-cover shadow-[0_14px_34px_rgba(5,8,24,0.5)] ring-1 ring-[#c9a86a]/50 ${
                  status === "working" ? "opacity-60" : ""
                }`}
                draggable={false}
              />
            ) : (
              <div className="flex aspect-[9/16] w-full items-center justify-center bg-[#141a33] text-base text-moon/70 ring-1 ring-[#c9a86a]/40">
                {status === "error" ? "產生失敗" : "正在產生圖片…"}
              </div>
            )}
          </div>

          <p className="mt-3 text-center text-sm leading-6 text-moon/70">
            {note ?? "分享圖只放牌面與一句共鳴文案，不會放你的私人問題。"}
          </p>
          {!canShare ? (
            <p className="mt-1 text-center text-sm leading-6 text-moon/70">
              小提示：長按上方圖片，即可儲存至照片。
            </p>
          ) : null}
          {status === "error" ? (
            <p className="mt-2 text-center text-base text-[#ffb4b4]">{error}</p>
          ) : null}
          {notice ? <p className="mt-2 text-center text-base text-moon/85">{notice}</p> : null}
        </div>

        {/* 固定底部操作（安全區） */}
        <div
          className="shrink-0 border-t border-white/10 px-4 pt-3 sm:px-5"
          style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
        >
          <div className="flex flex-col gap-2.5">
            {canShare ? (
              <button
                type="button"
                onClick={handleShare}
                disabled={status !== "ready"}
                className="btn-primary w-full disabled:cursor-wait disabled:opacity-70"
              >
                {status === "working" ? "正在產生圖片…" : "分享／儲存圖片"}
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleDownload}
              disabled={status !== "ready"}
              className={`${canShare ? "btn-ghost" : "btn-primary"} w-full disabled:cursor-wait disabled:opacity-70`}
            >
              {status === "working" && !canShare ? "正在產生圖片…" : "下載原圖"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] w-full rounded-[6px] border border-white/15 px-5 py-2.5 text-base text-moon/85 transition hover:border-[#c9a86a]/60"
            >
              返回
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
