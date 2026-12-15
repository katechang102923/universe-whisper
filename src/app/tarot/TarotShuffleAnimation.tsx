"use client";

import Image from "next/image";

import { useEffect, useRef, useState } from "react";
import { TarotCardBack, TarotCardFace, type TarotCardFaceData } from "@/components/TarotCardFace";

type RitualStage = "drawing" | "selecting" | "revealing";

// ─── TarotShuffleAnimation ─────────────────────────────────────────────────────

/**
 * drawing   → riffle shuffle (CSS keyframes in globals.css)
 * selecting → 3×3 grid; user picks 1 or 3 cards
 * revealing → existing ritual-reveal-card flip CSS
 *
 * Grid parameters:
 *   Desktop: card width ~140px, gap 16px, container max 460px
 *   Mobile:  card width ~95px,  gap 12px, container max 320px
 *   Touch area: card itself (≥ 88×132 px) — no invisible overlapping stems
 */
export function TarotShuffleAnimation({
  stage,
  cardCount,
  selectedIndex: _selectedIndex,
  revealedCards,
  topic,
  onSelect,
  onSkip,
}: {
  stage: RitualStage;
  cardCount: number;
  selectedIndex: number | null;
  revealedCards: TarotCardFaceData[];
  topic: string;
  onSelect: (index: number) => void;
  onSkip: () => void;
}) {
  // ─── Grid pick state ─────────────────────────────────────────────────────
  const [pickedIndices, setPickedIndices] = useState<number[]>([]);
  const selectCalledRef = useRef(false);

  useEffect(() => {
    if (stage !== "selecting") return;
    selectCalledRef.current = false;
    // 延後到 microtask 再清空已選牌，避免在 effect body 內同步 setState（行為不變）
    queueMicrotask(() => setPickedIndices([]));
  }, [stage]);

  function handleGridPick(idx: number) {
    if (selectCalledRef.current) return;
    if (pickedIndices.includes(idx)) return;
    const next = [...pickedIndices, idx];
    setPickedIndices(next);
    if (next.length >= cardCount) {
      selectCalledRef.current = true;
      window.setTimeout(() => onSelect(0), 600);
    }
  }

  // ─── Derived text ────────────────────────────────────────────────────────
  const headingText =
    stage === "drawing"    ? "宇宙正在為你寫信"
    : stage === "selecting"
      ? cardCount === 1    ? "選一封屬於你的信"
                           : `選三封信，慢慢拆（${pickedIndices.length} / 3）`
    : "信，正在拆開";

  const subText =
    stage === "selecting"
      ? cardCount === 1 ? "不用想太多，選最先讓你停下來的那一封"
                        : "依序點選三封，過去、現在與接下來，會一封一封打開"
      : null;

  const ritualLines = [
    "把心裡那件事，輕輕放在這裡就好。",
    "不用說得很完整，星星聽得懂。",
  ];

  // ─── Render ──────────────────────────────────────────────────────────────
  return (
    <section className="gold-panel relative z-10 mt-7 overflow-hidden rounded-[10px] p-4 text-center sm:p-7 lg:p-9">


      {/* Skip button */}
      <button
        type="button"
        onClick={onSkip}
        className="absolute right-4 top-4 z-10 min-h-[44px] rounded-[6px] border border-[#c9a86a]/40 bg-[#10162e]/70 px-4 py-2 text-xs font-medium tracking-[0.14em] text-[#f2ead8]/80 transition hover:border-[#c9a86a]/70 hover:text-[#f2ead8] active:scale-95"
      >
        略過動畫
      </button>

      {/* Header */}
      <div className="relative z-10 mx-auto max-w-2xl pt-8 sm:pt-4">
        <p className="text-xs tracking-[0.3em] text-[#c9a86a]/85">來自宇宙的秘密信件</p>
        <h3 className="font-display mt-3 text-2xl font-bold text-moon sm:text-3xl">{headingText}</h3>
        {stage === "drawing" && (
          <div className="mt-4 space-y-2">
            {ritualLines.map((line, i) => (
              <p key={line} className="ritual-line-fade text-base leading-7 text-moon/72"
                style={{ animationDelay: `${i * 0.8}s` }}>
                {line}
              </p>
            ))}
          </div>
        )}
        {subText && <p className="mt-3 text-sm text-moon/56">{subText}</p>}
      </div>

      {/* ── Stage: drawing — riffle shuffle ─────────────────────────────── */}
      {stage === "drawing" && (
        <div className="relative z-10 mx-auto mt-8 h-[260px] max-w-[520px] sm:h-[300px]">
          {Array.from({ length: 6 }).map((_, i) => {
            const n = i + 1;
            const isLeft = n % 2 === 1;
            return (
              <div key={i} className={`riffle-card riffle-card-${n} ${isLeft ? "riffle-card-left" : "riffle-card-right"}`}>
                <TarotCardBack compact />
              </div>
            );
          })}
        </div>
      )}

      {/* ── Stage: selecting — 3×3 grid ─────────────────────────────────── */}
      {stage === "selecting" && (
        <div className="relative z-10 mx-auto mt-6 w-full max-w-[340px] sm:max-w-[500px] lg:max-w-[560px]">
          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            {Array.from({ length: 9 }).map((_, idx) => {
              const isPicked = pickedIndices.includes(idx);
              const isExhausted = pickedIndices.length >= cardCount && !isPicked;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleGridPick(idx)}
                  disabled={isExhausted}
                  aria-label={`選擇第 ${idx + 1} 張牌`}
                  className={[
                    "relative rounded-[10px] outline-none",
                    "transition-all duration-200",
                    "focus-visible:ring-2 focus-visible:ring-[#d8bd70]/70",
                    isPicked
                      ? "scale-[1.05] ring-2 ring-[#c9a86a]"
                      : isExhausted
                      ? "cursor-not-allowed opacity-30"
                      : "cursor-pointer hover:scale-[1.03] active:scale-[1.05]",
                  ].join(" ")}
                  style={{ minHeight: 132 }}
                >
                  {isPicked && (
                    <>
                      <div className="pointer-events-none absolute inset-0 z-10 rounded-[10px] ring-1 ring-[#c9a86a]/70" />
                      <span className="wax-stamp pointer-events-none absolute -right-1.5 -top-1.5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#a9834a,#7d5f2e_72%)] text-sm font-bold text-[#f6ecd2] shadow-[inset_0_0_0_1px_rgba(255,248,225,0.45)]" aria-hidden="true">✓</span>
                    </>
                  )}
                  <TarotCardBack compact />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Stage: revealing — flip reveal ──────────────────────────────── */}
      {stage === "revealing" && (
        <>
        <figure className="relative z-10 mx-auto mt-6 w-full max-w-[420px]">
          <span aria-hidden="true" className="wax-seal-pulse pointer-events-none absolute left-1/2 top-[46%] z-10 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#a9834a,#7d5f2e_72%)] font-display text-lg text-[#f6ecd2] shadow-[inset_0_0_0_1px_rgba(255,248,225,0.45),0_4px_14px_rgba(3,5,16,0.5)]">☾</span>
          <Image
            src="/images/brand/envelope.webp"
            alt="手繪插畫：封著古金火漆印章的宇宙秘密信件"
            width={1000}
            height={667}
            className="envelope-open block h-auto w-full rounded-[6px] ring-1 ring-[#c9a86a]/35"
          />
        </figure>
        <div className="relative z-10 mt-8 grid grid-cols-1 items-start gap-8 md:grid-cols-2 xl:grid-cols-3">
          {(revealedCards.length ? revealedCards : [null]).map((card, i) => (
            <article key={card ? `${card.id}-${i}` : i}
              className="ritual-reveal-card tarot-card-shell mx-auto w-full max-w-[420px]">
              <div className="ritual-stardust" />
              {card ? <TarotCardFace card={card} topic={topic} /> : <TarotCardBack />}
            </article>
          ))}
        </div>
        </>
      )}
    </section>
  );
}
