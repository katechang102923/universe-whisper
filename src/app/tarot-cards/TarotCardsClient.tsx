"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { TarotCard } from "@/data/tarotCards";

const suitOrder = ["major", "wands", "cups", "swords", "pentacles"] as const;
type SuitFilter = "all" | (typeof suitOrder)[number];

const filters: { key: SuitFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "major", label: "大阿爾克那" },
  { key: "wands", label: "權杖" },
  { key: "cups", label: "聖杯" },
  { key: "swords", label: "寶劍" },
  { key: "pentacles", label: "錢幣" },
];

const groupLabels: Record<(typeof suitOrder)[number], string> = {
  major: "大阿爾克那",
  wands: "權杖",
  cups: "聖杯",
  swords: "寶劍",
  pentacles: "錢幣",
};

function classification(card: TarotCard) {
  return card.suit === "major" ? card.arcana : `${card.arcana}・${card.suitLabel}`;
}

function PlaceholderCard() {
  return (
    <div className="flex h-full items-center justify-center bg-[#151b36] text-4xl text-[#dcc08d]">
      ☾
    </div>
  );
}

function DetailBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="border-t border-[#c9a86a]/35 pt-4">
      <h3 className="border-b border-[#c9a86a]/25 pb-2 text-base font-semibold tracking-[0.14em] text-[#dcc08d]">
        {title}
      </h3>
      <p className="mt-3 whitespace-pre-line text-base leading-8 text-[#f2ead8]/88">{children}</p>
    </article>
  );
}

export function TarotCardsClient({ cards }: { cards: TarotCard[] }) {
  const [selectedCard, setSelectedCard] = useState<TarotCard | null>(null);
  const [filter, setFilter] = useState<SuitFilter>("all");
  const [query, setQuery] = useState("");

  const visibleCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((card) => {
      if (filter !== "all" && card.suit !== filter) return false;
      if (!q) return true;
      return (
        card.nameZh.toLowerCase().includes(q) ||
        card.nameEn.toLowerCase().includes(q) ||
        card.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [cards, filter, query]);

  useEffect(() => {
    if (!selectedCard) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedCard(null);
    };

    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [selectedCard]);

  return (
    <>
      <section className="book-section mt-12" aria-label="塔羅牌圖鑑">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">牌義圖鑑</p>
            <h2 className="font-display mt-2 text-3xl font-semibold text-[#f2ead8]">
              七十八張牌，慢慢翻
            </h2>
          </div>
          <p className="text-base text-[#c9bce4]" aria-live="polite">
            顯示 {visibleCards.length} / {cards.length} 張
          </p>
        </div>

        {/* 分類與搜尋 */}
        <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="依牌組分類">
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={[
                  "min-h-[44px] rounded-md border px-4 py-2 text-base transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dcc08d]",
                  filter === f.key
                    ? "border-[#8f713c] bg-[#c3a468] font-semibold text-[#241d33]"
                    : "border-[#c9a86a]/35 bg-[#121830] text-[#f2ead8] hover:border-[#c9a86a]/65",
                ].join(" ")}
              >
                {f.label}
              </button>
            ))}
          </div>
          <label className="block lg:w-80 lg:shrink-0">
            <span className="sr-only">搜尋牌名（中文或英文）</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋牌名，例如：愚者、The Fool、星星"
              className="min-h-[52px] w-full rounded-md border border-[#c9a86a]/45 bg-[#0d1226] px-4 text-base text-[#f2ead8] outline-none focus:border-[#dcc08d]"
            />
          </label>
        </div>

        {visibleCards.length === 0 ? (
          <div className="mt-6 border-y border-[#c9a86a]/30 px-4 py-8 text-center">
            <p className="font-display text-xl text-[#f2ead8]">找不到符合的牌</p>
            <p className="mx-auto mt-2 max-w-md text-base leading-8 text-[#f2ead8]/82">
              換個牌名試試，或清除搜尋回到全部七十八張。
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
              className="btn-ghost mt-5 min-h-[48px] px-6 py-2.5 text-base"
            >
              清除搜尋與分類
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-3 min-[480px]:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {visibleCards.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => setSelectedCard(card)}
                aria-label={`查看${card.nameZh}完整牌義`}
                className="group min-w-0 rounded-lg border border-[#c9a86a]/30 bg-[#121830] p-2 text-left transition-colors [content-visibility:auto] [contain-intrinsic-size:auto_320px] hover:border-[#c9a86a]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dcc08d] sm:p-2.5"
              >
                <span className="relative block aspect-[2/3] overflow-hidden rounded-md border border-[#c9a86a]/25 bg-[#0d1226]">
                  {card.image ? (
                    <Image
                      src={card.image}
                      alt={`${card.nameZh} ${card.nameEn}`}
                      fill
                      loading="lazy"
                      sizes="(max-width: 479px) 44vw, (max-width: 1023px) 30vw, (max-width: 1279px) 22vw, 190px"
                      className="object-contain p-1"
                    />
                  ) : (
                    <PlaceholderCard />
                  )}
                </span>
                <span className="block px-1 pb-1 pt-2.5">
                  <span className="font-display block truncate text-base font-semibold leading-snug text-[#f2ead8]">
                    {card.nameZh}
                  </span>
                  <span className="mt-0.5 block truncate text-sm leading-snug text-[#c9bce4]">
                    {card.nameEn}
                  </span>
                  <span className="mt-1 block text-sm text-[#dcc08d]">
                    {groupLabels[card.suit]}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {selectedCard ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:px-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedCard(null);
          }}
        >
          <button
            type="button"
            aria-label="關閉塔羅牌介紹"
            onClick={() => setSelectedCard(null)}
            className="fixed right-4 z-[70] flex h-11 w-11 items-center justify-center rounded-md border border-[#c9a86a]/50 bg-[#0d1226] text-xl text-[#f2ead8] transition-colors hover:bg-[#151b36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dcc08d]"
            style={{ top: "calc(env(safe-area-inset-top, 0px) + 16px)" }}
          >
            ×
          </button>

          <section
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedCard.nameZh}牌義`}
            className="relative max-h-[100svh] w-full overflow-y-auto border border-[#c9a86a]/45 bg-[#121830] sm:max-h-[92vh] sm:max-w-5xl sm:rounded-md"
          >
            <div className="grid gap-7 p-5 pb-8 pt-16 sm:p-8 sm:pt-8 lg:grid-cols-[minmax(240px,320px)_1fr] lg:gap-10">
              <div>
                <div className="plate-frame mx-auto max-w-[340px] rounded-lg p-2">
                  <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-[#0d1226]">
                    {selectedCard.image ? (
                      <Image
                        src={selectedCard.image}
                        alt={`${selectedCard.nameZh} ${selectedCard.nameEn}`}
                        fill
                        sizes="(max-width: 640px) 80vw, 340px"
                        className="object-contain p-1"
                        priority
                      />
                    ) : (
                      <PlaceholderCard />
                    )}
                  </div>
                </div>
              </div>

              <div className="min-w-0 space-y-5">
                <div>
                  <p className="text-sm tracking-[0.2em] text-[#dcc08d]">
                    {classification(selectedCard)}
                  </p>
                  <h2 className="font-display mt-2 text-4xl font-semibold text-[#f2ead8]">
                    {selectedCard.nameZh}
                  </h2>
                  <p className="mt-1 text-lg text-[#c9bce4]">{selectedCard.nameEn}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {selectedCard.keywords.map((keyword) => (
                    <span key={keyword} className="chip">
                      {keyword}
                    </span>
                  ))}
                </div>

                <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
                  <DetailBlock title="正位意思">{selectedCard.upright}</DetailBlock>
                  <DetailBlock title="逆位意思">{selectedCard.reversed}</DetailBlock>
                </div>

                <DetailBlock title="牌卡象徵">{selectedCard.symbolism}</DetailBlock>

                {(selectedCard.love || selectedCard.career || selectedCard.advice) && (
                  <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
                    {selectedCard.love && (
                      <DetailBlock title="愛情面向">{selectedCard.love}</DetailBlock>
                    )}
                    {selectedCard.career && (
                      <DetailBlock title="工作面向">{selectedCard.career}</DetailBlock>
                    )}
                    {selectedCard.money && (
                      <DetailBlock title="金錢面向">{selectedCard.money}</DetailBlock>
                    )}
                    {selectedCard.advice && (
                      <DetailBlock title="行動提醒">{selectedCard.advice}</DetailBlock>
                    )}
                  </div>
                )}

                <div className="paper-panel rounded-md p-5 sm:p-6">
                  <h3 className="text-sm font-semibold tracking-[0.18em] text-[#7a5c2c]">
                    宇宙提醒
                  </h3>
                  <p className="mt-2 text-lg leading-9 text-[#33241a]">
                    {selectedCard.universeMessage}
                  </p>
                </div>

                <Link href="/tarot" className="btn-primary w-full sm:w-auto">
                  抽一組專屬宇宙訊息
                </Link>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
