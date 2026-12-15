"use client";

import { forwardRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  SHARE_TEMPLATES,
  extractShareQuote,
  getShareTemplate,
  type ShareTemplateKey,
} from "@/lib/shareStory";

export type { ShareTemplateKey };

export type ShareStoryCardProps = {
  cardNameZh: string;
  orientationLabel?: string;
  cardImageUrl: string;
  resultText: string;
  siteUrl: string;
  topic?: string;
  template?: ShareTemplateKey;
};

/** 三款分享模板小圖預覽選擇器（全部免費，預設深夜星語）。 */
export function ShareTemplatePicker({
  value,
  onChange,
}: {
  value: ShareTemplateKey;
  onChange: (key: ShareTemplateKey) => void;
}) {
  return (
    <div>
      <p className="text-sm font-medium tracking-[0.12em] text-[#dcc08d]">選擇模板</p>
      <div className="mt-3 grid grid-cols-3 gap-3" role="radiogroup" aria-label="分享圖模板">
        {SHARE_TEMPLATES.map((tpl) => (
          <button
            key={tpl.key}
            type="button"
            role="radio"
            aria-checked={value === tpl.key}
            onClick={() => onChange(tpl.key)}
            className={`min-h-[44px] overflow-hidden rounded-[8px] border-2 text-center transition active:scale-95 ${
              value === tpl.key ? "border-[#c9a86a]" : "border-white/15 hover:border-[#c9a86a]/60"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={tpl.image} alt="" aria-hidden="true" className="block h-16 w-full object-cover sm:h-20" loading="lazy" />
            <span className={`block py-1.5 text-sm font-medium ${value === tpl.key ? "text-[#dcc08d]" : "text-moon/80"}`}>
              {tpl.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * 分享圖預覽（與 1080×1920 下載版同版式）。
 * 背景為品牌模板插畫，牌面微傾融入，引言擷取 40–80 字共鳴句。
 * 上下預留 IG 介面安全區，重要內容集中中段。
 */
export const ShareStoryCard = forwardRef<HTMLDivElement, ShareStoryCardProps>(function ShareStoryCard(
  { cardNameZh, orientationLabel, cardImageUrl, resultText, siteUrl, topic, template = "starry-night" },
  ref,
) {
  const tpl = getShareTemplate(template);
  const quote = extractShareQuote(
    resultText,
    "先深呼吸，把心放回自己身上。今晚的答案，會用溫柔的方式靠近你。",
  );
  const today = new Date();
  const dateText = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, "0")}.${String(today.getDate()).padStart(2, "0")}`;

  return (
    <div
      ref={ref}
      className="relative mx-auto aspect-[9/16] w-full max-w-[390px] overflow-hidden"
      style={{ color: tpl.text }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={tpl.image} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
      <div className="relative flex h-full flex-col items-center px-10 pb-[13%] pt-[15%] text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/brand/logo-mark.webp"
          alt=""
          aria-hidden="true"
          className="h-9 w-9 rounded-full object-cover ring-1 ring-[#c9a86a]/70"
        />
        <p className="font-display mt-2 text-lg font-semibold tracking-[0.3em]">宇宙偷偷話</p>
        <p className="mt-1 text-sm tracking-[0.14em]" style={{ color: tpl.sub }}>
          {dateText}{topic ? ` · ${topic}` : ""}
        </p>

        <div className="mt-[7%] w-[42%] -rotate-2 shadow-[0_14px_30px_rgba(5,8,24,0.45)] ring-1 ring-[#c9a86a]/70">
          {cardImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cardImageUrl} alt={cardNameZh} className={`block aspect-[2/3] w-full object-cover ${orientationLabel === "逆位" ? "rotate-180" : ""}`} crossOrigin="anonymous" />
          ) : (
            <div className="flex aspect-[2/3] w-full items-center justify-center bg-[#141a33] text-4xl text-[#c9a86a]">☾</div>
          )}
        </div>
        <p className="font-display mt-[6%] text-2xl font-semibold tracking-[0.12em]">
          {cardNameZh}{orientationLabel ? ` · ${orientationLabel}` : ""}
        </p>

        <div
          className="mt-[6%] w-full rounded-[10px] border px-5 py-4"
          style={{ background: tpl.panel, borderColor: tpl.panelBorder }}
        >
          <p className="font-display text-[1.05rem] leading-[1.85]">{quote}</p>
        </div>

        <p className="mt-auto text-sm tracking-[0.08em]" style={{ color: tpl.sub }}>
          {siteUrl.replace(/^https?:\/\//, "")}
        </p>
      </div>
    </div>
  );
});

export type ShareStoryModalCard = {
  nameZh: string;
  orientationLabel?: string;
  orientation?: "upright" | "reversed";
  position?: string;
  image: string;
};

/**
 * 製作分享圖彈窗：小模板選擇＋即時預覽＋下載／原生分享＋關閉返回。
 * 結果頁只放「製作分享圖」按鈕，不再直接放大預覽拉長頁面。
 * 分享圖只放牌面與 40–80 字共鳴文案，不放私人問題。
 */
export function ShareStoryModal({
  open,
  onClose,
  template,
  onTemplateChange,
  cards,
  resultText,
  siteUrl,
  topic,
  status,
  error,
  onDownload,
  onShare,
}: {
  open: boolean;
  onClose: () => void;
  template: ShareTemplateKey;
  onTemplateChange: (key: ShareTemplateKey) => void;
  cards: ShareStoryModalCard[];
  resultText: string;
  siteUrl: string;
  topic?: string;
  status: "idle" | "working" | "done" | "error";
  error?: string;
  onDownload: () => void;
  onShare: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const tpl = getShareTemplate(template);
  const quote = extractShareQuote(
    resultText,
    "先深呼吸，把心放回自己身上。今晚的答案，會用溫柔的方式靠近你。",
  );
  const isThree = cards.length > 1;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="製作分享圖"
      onClick={onClose}
    >
      <div
        className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-[10px] border border-[#c9a86a]/35 bg-[#10162e] p-4 pb-6 sm:rounded-[10px] sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold tracking-[0.12em] text-moon">製作分享圖</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉分享圖"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] border border-white/15 text-base text-moon/85 transition hover:border-[#c9a86a]/60"
          >
            ✕
          </button>
        </div>

        <div className="mt-3">
          <ShareTemplatePicker value={template} onChange={onTemplateChange} />
        </div>

        {/* 即時預覽（縮小版，與下載的 1080×1920 同版式） */}
        <div className="mx-auto mt-4 w-full max-w-[300px]">
          {isThree ? (
            <div className="relative aspect-[9/16] w-full overflow-hidden" style={{ color: tpl.text }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={tpl.image} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
              <div className="relative flex h-full flex-col items-center px-5 pb-[12%] pt-[14%] text-center">
                <p className="font-display text-base font-semibold tracking-[0.3em]">宇宙偷偷話</p>
                <p className="mt-1 text-xs tracking-[0.14em]" style={{ color: tpl.sub }}>三張牌</p>
                <div className="mt-[8%] grid w-full grid-cols-3 gap-2">
                  {cards.slice(0, 3).map((card, i) => (
                    <figure key={`${card.nameZh}-${i}`} className={i === 1 ? "-translate-y-1.5" : ""}>
                      <div className={`overflow-hidden shadow-[0_10px_22px_rgba(5,8,24,0.45)] ring-1 ring-[#c9a86a]/70 ${i === 0 ? "-rotate-3" : i === 2 ? "rotate-3" : ""}`}>
                        {card.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={card.image}
                            alt={card.nameZh}
                            className={`block aspect-[2/3] w-full object-cover ${card.orientation === "reversed" || card.orientationLabel === "逆位" ? "rotate-180" : ""}`}
                            crossOrigin="anonymous"
                          />
                        ) : (
                          <div className="flex aspect-[2/3] w-full items-center justify-center bg-[#141a33] text-2xl text-[#c9a86a]">☾</div>
                        )}
                      </div>
                      <figcaption className="mt-1.5 text-[11px] leading-tight" style={{ color: tpl.sub }}>
                        {card.position ?? ["過去", "現在", "未來"][i]}
                      </figcaption>
                      <p className="text-xs font-semibold leading-tight">
                        {card.nameZh}{card.orientationLabel ? ` · ${card.orientationLabel}` : ""}
                      </p>
                    </figure>
                  ))}
                </div>
                <div
                  className="mt-[8%] w-full rounded-[8px] border px-4 py-3"
                  style={{ background: tpl.panel, borderColor: tpl.panelBorder }}
                >
                  <p className="font-display text-sm leading-[1.8]">{quote}</p>
                </div>
                <p className="mt-auto text-xs tracking-[0.08em]" style={{ color: tpl.sub }}>
                  {siteUrl.replace(/^https?:\/\//, "")}
                </p>
              </div>
            </div>
          ) : cards[0] ? (
            <ShareStoryCard
              cardNameZh={cards[0].nameZh}
              orientationLabel={cards[0].orientationLabel}
              cardImageUrl={cards[0].image}
              resultText={resultText}
              siteUrl={siteUrl}
              topic={topic}
              template={template}
            />
          ) : null}
        </div>

        <p className="mt-3 text-center text-sm leading-6 text-moon/70">
          分享圖只放牌面與一句共鳴文案，不會放你的私人問題。
        </p>

        <div className="mt-4 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onDownload}
            disabled={status === "working"}
            className="btn-primary w-full disabled:cursor-wait disabled:opacity-70"
          >
            {status === "working" ? "正在產生圖片…" : "下載分享圖"}
          </button>
          <button
            type="button"
            onClick={onShare}
            disabled={status === "working"}
            className="btn-ghost w-full disabled:cursor-wait disabled:opacity-70"
          >
            分享圖片
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] w-full rounded-[6px] border border-white/15 px-5 py-2.5 text-base text-moon/85 transition hover:border-[#c9a86a]/60"
          >
            返回結果
          </button>
          {status === "done" ? (
            <p className="text-center text-base text-moon/80">圖片已準備好，可以分享到限動。</p>
          ) : null}
          {status === "error" ? (
            <p className="text-center text-base text-[#ffb4b4]">{error || "圖片產生失敗，請稍後再試。"}</p>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
