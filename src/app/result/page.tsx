import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { TarotCardFace, type TarotCardFaceData } from "@/components/TarotCardFace";
import { tarotCards } from "@/data/tarotCards";
import { PageNavActions } from "@/components/PageNavActions";

export const metadata: Metadata = {
  title: "塔羅結果",
  robots: { index: false, follow: false },
};

export default async function ResultPage({
  searchParams
}: {
  searchParams: Promise<{ cards?: string; topic?: string }>;
}) {
  const params = await searchParams;
  const cardIds = (params.cards ?? "").split(",").filter(Boolean);
  const cards = cardIds
    .map((id, index) => {
      const card = tarotCards.find((item) => item.id === id);
      if (!card) {
        return null;
      }

      return {
        ...card,
        orientation: "upright",
        orientationLabel: "正位",
        // 三張牌才標位置（過去／現在／未來）；單張不標
        position:
          cardIds.length >= 3
            ? (["過去", "現在", "未來"][index] as TarotCardFaceData["position"])
            : undefined,
        cosmicMessage: card.uprightMeaning
      } satisfies TarotCardFaceData;
    })
    .filter(Boolean) as TarotCardFaceData[];

  return (
    <AppShell>
      <section className="site-container py-5 sm:py-8">
        <PageNavActions className="mb-4" />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">塔羅結果</p>
            <h1 className="font-display mt-2 text-3xl font-semibold text-[#f2ead8] sm:text-[2.75rem]">宇宙給你的訊息</h1>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/daily" className="btn-secondary">看每日運勢</Link>
            <Link href="/tarot" className="btn-primary">再抽一次</Link>
          </div>
        </div>

        <div className={`mt-8 grid justify-items-center gap-8 ${cards.length > 1 ? "sm:grid-cols-2 lg:grid-cols-3" : ""}`}>
          {cards.length ? (
            cards.map((card, index) => (
              <article key={`${card.id}-${index}`} className="tarot-card-shell w-full max-w-[360px]">
                <TarotCardFace card={card} topic={params.topic ?? "塔羅"} />
              </article>
            ))
          ) : (
            <article className="state-empty w-full max-w-md p-6">
              這裡還沒有訊息。回到塔羅房間抽一張牌，今晚的訊息就會出現在這裡。
            </article>
          )}
        </div>

      </section>
    </AppShell>
  );
}
