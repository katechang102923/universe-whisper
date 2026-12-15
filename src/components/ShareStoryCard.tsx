"use client";

import { forwardRef } from "react";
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
      <p className="text-base font-medium tracking-[0.12em] text-[#dcc08d]">選擇分享圖模板</p>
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
            <img src={tpl.image} alt="" aria-hidden="true" className="block aspect-[9/16] w-full object-cover" loading="lazy" />
            <span className={`block py-2 text-base font-medium ${value === tpl.key ? "text-[#dcc08d]" : "text-moon/80"}`}>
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
            <img src={cardImageUrl} alt={cardNameZh} className="block aspect-[2/3] w-full object-cover" crossOrigin="anonymous" />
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
