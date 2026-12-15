import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { TarotCardFace, type TarotCardFaceData } from "@/components/TarotCardFace";
import { tarotCards } from "@/data/tarotCards";
import { PageNavActions } from "@/components/PageNavActions";

export default async function ResultPage({
  searchParams
}: {
  searchParams: Promise<{ cards?: string; topic?: string }>;
}) {
  const params = await searchParams;
  const cards = (params.cards ?? "")
    .split(",")
    .filter(Boolean)
    .map((id, index) => {
      const card = tarotCards.find((item) => item.id === id);
      if (!card) {
        return null;
      }

      return {
        ...card,
        orientation: "upright",
        orientationLabel: "正位",
        position: index === 0 ? undefined : (["過去", "現在", "未來"][index] as TarotCardFaceData["position"]),
        cosmicMessage: card.uprightMeaning
      } satisfies TarotCardFaceData;
    })
    .filter(Boolean) as TarotCardFaceData[];

  return (
    <AppShell>
      <section className="site-container py-8 sm:py-12">
        <PageNavActions className="mb-6" />
        <p className="eyebrow">塔羅結果</p>
        <h1 className="font-display mt-3 text-4xl font-semibold text-[#f2ead8] sm:text-5xl">宇宙給你的訊息</h1>

        <div className="mt-8 grid justify-items-center gap-8 lg:grid-cols-3">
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

        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/daily" className="btn-secondary">
            看每日運勢
          </Link>
          <Link href="/tarot" className="btn-primary">
            再抽一次
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
