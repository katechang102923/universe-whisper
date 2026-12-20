import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { TarotModeClient } from "./TarotModeClient";

export const metadata: Metadata = {
  title: "免費塔羅抽牌｜線上塔羅占卜、三張牌與每日一抽",
  description:
    "免費線上塔羅抽牌，每日可抽一張牌，也可以選擇三張牌占卜，查看感情、工作、財運與生活方向。",
  alternates: { canonical: "/tarot" },
  openGraph: {
    title: "免費塔羅抽牌｜線上塔羅占卜、三張牌與每日一抽",
    description: "免費線上塔羅抽牌，每日可抽一張牌，也可以選擇三張牌占卜，查看感情、工作、財運與生活方向。",
    url: "/tarot",
    images: [
      {
        url: "/images/brand/og-cover.jpg",
        width: 1200,
        height: 630,
        alt: "宇宙偷偷話：深夜魔法小店櫥窗，星月、塔羅牌與封緘的信",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "免費塔羅抽牌｜線上塔羅占卜、三張牌與每日一抽",
    description: "免費線上塔羅抽牌，每日可抽一張牌，也可以選擇三張牌占卜，查看感情、工作、財運與生活方向。",
    images: ["/images/brand/og-cover.jpg"],
  },
};

/** 主題頁帶入的主題參數，對應抽牌區的主題選項 */
const TOPIC_BY_PARAM = {
  love: "愛情",
  work: "工作",
  money: "財運",
  life: "生活",
} as const;

export default async function TarotPage({
  searchParams,
}: {
  searchParams: Promise<{ spread?: string; topic?: string }>;
}) {
  const params = await searchParams;
  const spread = params.spread === "three" ? "three" : "single";
  const topic =
    params.topic && params.topic in TOPIC_BY_PARAM
      ? TOPIC_BY_PARAM[params.topic as keyof typeof TOPIC_BY_PARAM]
      : undefined;

  return (
    <AppShell>
      <section className="mx-auto w-full max-w-6xl py-5 sm:py-8">
        {/* SEO 標題區：穩定的 H1 與說明，給搜尋引擎理解頁面用途 */}
        <header className="mb-4">
          <p className="text-sm font-semibold tracking-[0.18em] text-[#dcc08d]">星夜牌陣</p>
          <h1 className="font-display mt-2 text-3xl font-bold leading-tight text-moon sm:text-4xl">
            免費塔羅抽牌，<span className="gold-text">聽宇宙偷偷說</span>
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-8 text-moon/80">
            每日免費抽牌一次（台灣時間午夜重置）：選主題或直接抽，翻牌就看牌面與基礎解讀，不需註冊、不用先填問題。
          </p>
        </header>

        <TarotModeClient initialSpread={spread} initialTopic={topic} />

        {/* SEO 說明文字（自然描述，放在操作區下方） */}
        <section className="book-section mt-12">
          <h2 className="font-display text-xl font-bold text-moon">關於免費塔羅抽牌</h2>
          <p className="mt-3 max-w-3xl text-base leading-8 text-moon/75">
            「宇宙偷偷話」的免費塔羅抽牌是一種線上塔羅占卜的方式。你可以針對心裡的問題免費抽一張牌，每日都能再回來抽一次；想看得更完整時，也可以選擇三張牌占卜，從過去、現在到接下來的脈絡來理解狀況。不論是感情、工作、財運，還是日常生活的方向，都可以抽一張牌幫自己沉澱與整理心情。塔羅內容僅供娛樂與自我探索參考，不代表保證結果。
          </p>
        </section>
      </section>
    </AppShell>
  );
}
