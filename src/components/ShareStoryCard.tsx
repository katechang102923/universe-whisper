"use client";

import { forwardRef } from "react";

export type ShareStoryCardProps = {
  cardNameZh: string;
  cardNameEn: string;
  cardImageUrl: string;
  resultText: string;
  adviceText: string;
  siteUrl: string;
  topic?: string;
};

function summarizeText(text: string, maxLength = 96) {
  const normalized = text
    .replace(/\*\*/g, "")
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return "宇宙正在把訊息慢慢整理好。先深呼吸，把心放回自己身上，答案會用溫柔的方式靠近你。";
  const sentences = normalized.match(/[^。！？!?]+[。！？!?]?/gu) ?? [normalized];
  let summary = "";
  for (const sentence of sentences) {
    const next = `${summary}${sentence}`.trim();
    if (next.length > maxLength) break;
    summary = next;
    if (summary.length >= 60) break;
  }
  const source = summary || normalized;
  return source.length > maxLength ? `${source.slice(0, maxLength - 1)}…` : source;
}

/**
 * 分享圖模板（1080×1920 下載版由 canvas 同版式繪製）。
 * 上方 Logo＋日期＋主題；中間牌圖與牌名；下方奶油白信紙摘要；底部落款＋網址。
 * 文字只放在純色背景與信紙上，不疊插畫。
 */
export const ShareStoryCard = forwardRef<HTMLDivElement, ShareStoryCardProps>(function ShareStoryCard(
  { cardNameZh, cardNameEn, cardImageUrl, resultText, siteUrl, topic },
  ref,
) {
  const summaryText = summarizeText(resultText);
  const today = new Date();
  const dateText = `${today.getFullYear()} 年 ${today.getMonth() + 1} 月 ${today.getDate()} 日`;

  return (
    <div
      ref={ref}
      className="relative mx-auto flex aspect-[9/16] w-full max-w-[390px] flex-col overflow-hidden bg-[#0d1226] px-8 py-9 text-[#f2ead8]"
    >
      <div className="pointer-events-none absolute inset-3 border border-[#c9a86a]/40" />
      <header className="relative text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/brand/logo-mark.webp"
          alt=""
          aria-hidden="true"
          crossOrigin="anonymous"
          className="mx-auto h-12 w-12 rounded-full object-cover ring-1 ring-[#c9a86a]/60"
        />
        <h2 className="font-display mt-3 text-[1.7rem] font-semibold leading-none tracking-[0.14em]">宇宙偷偷話</h2>
        <p className="mt-2.5 text-[0.82rem] tracking-[0.18em] text-[#dcc08d]">
          {dateText}{topic ? ` · ${topic}` : ""}
        </p>
      </header>

      <section className="relative mt-6 flex flex-col items-center">
        <div className="w-[46%] border border-[#c9a86a]/55 p-1.5">
          {cardImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cardImageUrl}
              alt={`${cardNameZh} ${cardNameEn}`}
              className="block aspect-[2/3] w-full object-cover"
              crossOrigin="anonymous"
            />
          ) : (
            <div className="flex aspect-[2/3] w-full items-center justify-center bg-[#141a33] text-4xl text-[#c9a86a]">☾</div>
          )}
        </div>
        <p className="font-display mt-4 text-[1.65rem] font-semibold leading-tight tracking-[0.1em]">{cardNameZh}</p>
        <p className="mt-1 text-[0.8rem] tracking-[0.14em] text-[#dcc08d]">{cardNameEn}</p>
      </section>

      <section className="relative mt-6 flex-1 bg-[#f6efdd] px-6 py-5 text-left text-[#3d2c1e] shadow-[inset_0_0_0_3px_#f6efdd,inset_0_0_0_4px_rgba(169,131,74,0.3)]">
        <p className="text-[0.78rem] font-semibold tracking-[0.3em] text-[#7a5c2c]">宇宙的信</p>
        <p className="mt-3 text-[1.02rem] leading-[1.85]">{summaryText}</p>
      </section>

      <footer className="relative mt-6 text-center">
        <p className="text-[0.85rem] tracking-[0.2em] text-[#dcc08d]">有些心事，說不出口</p>
        <p className="mt-1.5 text-[0.78rem] tracking-[0.08em] text-[#f2ead8]/70">
          {siteUrl.replace(/^https?:\/\//, "")}
        </p>
      </footer>
    </div>
  );
});
