"use client";

import { forwardRef } from "react";

export type ShareStoryCardProps = {
  cardNameZh: string;
  cardNameEn: string;
  cardImageUrl: string;
  resultText: string;
  adviceText: string;
  siteUrl: string;
};

function summarizeText(text: string, minLength = 78, maxLength = 112) {
  const normalized = text
    .replace(/\*\*/g, "")
    .replace(/[🌙🔮🐈✨🌌🕯️💫]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return "宇宙正在把訊息慢慢整理成光。先深呼吸，把心放回自己身上，答案會用溫柔的方式靠近你。";
  }

  const sentences = normalized.match(/[^。！？!?]+[。！？!?]?/gu) ?? [normalized];
  let summary = "";

  for (const sentence of sentences) {
    const next = `${summary}${sentence}`.trim();
    if (next.length > maxLength) break;
    summary = next;
    if (summary.length >= minLength) break;
  }

  const source = summary || normalized;
  return source.length > maxLength ? `${source.slice(0, maxLength - 1)}...` : source;
}

function CornerStar({ className = "" }: { className?: string }) {
  return <span className={`absolute text-[#a9834a] ${className}`}>☾</span>;
}

export const ShareStoryCard = forwardRef<HTMLDivElement, ShareStoryCardProps>(function ShareStoryCard(
  { cardNameZh, cardNameEn, cardImageUrl, resultText, adviceText },
  ref,
) {
  const summaryText = summarizeText(resultText);
  const softAdvice = summarizeText(adviceText, 28, 58);

  return (
    <div
      ref={ref}
      className="relative mx-auto aspect-[9/16] w-full max-w-[390px] overflow-hidden bg-[#0d1226] text-[#f2ead8]"
    >
      <img
        src="/images/brand/hero-mobile.webp"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover"
        crossOrigin="anonymous"
      />

      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(13,18,38,0.72)_0%,rgba(13,18,38,0.25)_34%,rgba(13,18,38,0.55)_62%,rgba(13,18,38,0.94)_100%)]" />
      <div className="pointer-events-none absolute inset-3 border border-[#c9a86a]/45" />
      <div className="pointer-events-none absolute inset-4 border border-[#c9a86a]/22" />

      <header className="absolute left-0 top-0 z-10 flex h-[15%] w-full flex-col items-center justify-center text-center">
        <img src="/images/brand/logo-mark.webp" alt="" aria-hidden="true" crossOrigin="anonymous" className="h-11 w-11 rounded-full object-cover ring-1 ring-[#c9a86a]/60" />
        <h2 className="font-display mt-3 text-[2.08rem] font-semibold leading-none tracking-[0.16em] text-[#f2ead8]">
          宇宙偷偷話
        </h2>
        <p className="mt-3 text-[0.9rem] tracking-[0.22em] text-[#dcc08d]">有些心事，說不出口</p>
      </header>

      <section className="absolute left-0 top-[15%] z-10 h-[40%] w-full">
        <div className="absolute left-1/2 top-[2%] w-[43%] -translate-x-1/2 -rotate-[3deg]">
          
          <div className="plate-frame relative flex aspect-[2/3] items-center justify-center p-2">
            {cardImageUrl ? (
              <img
                src={cardImageUrl}
                alt={`${cardNameZh} ${cardNameEn}`}
                className="h-full w-full object-contain"
                crossOrigin="anonymous"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-[1.2rem] bg-[#16103a] text-5xl text-[#f7d987]">☾</div>
            )}
          </div>
        </div>
      </section>

      <section className="absolute left-1/2 top-[49.5%] z-10 w-[78%] -translate-x-1/2 text-center text-[#fff7e6]">
        <p className="font-display text-[2.25rem] font-semibold leading-none tracking-[0.12em] text-[#f2ead8]">
          {cardNameZh}
        </p>
        <p className="mt-2 text-[0.92rem] font-semibold tracking-[0.14em] text-[#fff7e6]/86 drop-shadow-[0_0_12px_rgba(7,9,29,0.7)]">
          {cardNameEn}
        </p>
      </section>

      <section className="absolute left-1/2 top-[57%] z-10 max-h-[260px] w-[82%] -translate-x-1/2 overflow-hidden border border-[#c9a86a]/60 bg-[#f2ead8]/96 px-7 py-5 text-center text-[#261936] shadow-[inset_0_0_0_3px_rgba(242,234,216,0),inset_0_0_0_4px_rgba(201,168,106,0.35),0_24px_70px_rgba(5,7,24,0.35)]">
        <CornerStar className="left-5 top-4 text-sm" />
        <CornerStar className="right-5 top-4 text-sm" />
        <div className="mx-auto mb-4 flex w-[72%] items-center gap-3">
          <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#bd944b]/60" />
          <span className="font-display text-[0.82rem] font-semibold tracking-[0.3em] text-[#8f713c]">宇宙的信</span>
          <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#bd944b]/60" />
        </div>
        <p className="line-clamp-5 text-[1rem] leading-[1.7] tracking-[0.06em] text-[#241937]">{summaryText}</p>
        <p className="mt-2 line-clamp-1 text-[0.74rem] leading-[1.5] tracking-[0.05em] text-[#6d5a7d]">{softAdvice}</p>
      </section>
    </div>
  );
});
