import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";
import "../../astro-profile/brand-scope.css";

export const metadata: Metadata = {
  title: "四核心星座是什麼｜太陽、月亮、上升與金星星座解析",
  description:
    "四核心星座指的是太陽、月亮、上升與金星星座。這篇用白話說明它們分別代表什麼，幫你不只看太陽星座，更完整地了解自己。",
  alternates: { canonical: "/astrology/four-core" },
  openGraph: {
    title: "四核心星座是什麼｜太陽、月亮、上升、金星",
    description: "用白話說明太陽、月亮、上升與金星四核心星座分別代表什麼。",
  },
};

const sections = [
  {
    glyph: "☀",
    heading: "太陽星座：你想成為的樣子",
    body: "太陽星座是大家最熟悉的星座，代表你的核心個性，以及你希望活出來的方向。它就像你給自己設定的主旋律。只憑出生日期就能判斷，剛好在星座交界日出生時才需要時間確認。",
  },
  {
    glyph: "☽",
    heading: "月亮星座：你私底下的情感需求",
    body: "月亮星座代表你在放鬆、脆弱或獨處時真正的感受，也反映你需要什麼樣的安全感。月亮約兩天半換一個星座，出生當天就可能換座，所以沒有出生時間時，月亮星座不一定準。",
  },
  {
    glyph: "↑",
    heading: "上升星座：別人第一眼看見的你",
    body: "上升星座是你給人的第一印象與外在氣質，也影響你面對新環境時自然展現的樣子。它約每兩小時換一個星座，必須有出生時間與出生城市才能算出；不知道時間時，我們不會用假時間硬算。",
  },
  {
    glyph: "♀",
    heading: "金星星座：你在感情裡的樣子",
    body: "金星星座透露你在感情與喜歡的事物上會被什麼吸引、又會怎麼表達好感。金星移動較慢，多數日子不看出生時間也能判斷，接近換座交界時就不準。",
  },
];

export default function FourCorePage() {
  return (
    <AppShell>
      <section className="uw-scope mx-auto w-full max-w-3xl py-8 sm:py-12">
        <PageNavActions className="mb-6" />

        <header className="flex items-start justify-between gap-5">
          <div className="min-w-0">
            <p className="eyebrow">四核心星座</p>
            <h1 className="font-display mt-3 text-4xl font-semibold leading-tight text-[#f2ead8] sm:text-5xl">
              四核心星座是什麼
            </h1>
            <p className="mt-4 text-base leading-8 text-[#f2ead8]/86 sm:text-lg sm:leading-9">
              很多人只知道自己的太陽星座，但其實影響一個人的，還有月亮、上升與金星。我們把這四個放在一起，稱為「四核心星座」。把它們一起看，會比只看太陽星座更貼近真實的你。
            </p>
          </div>
          <div className="plate-frame hidden shrink-0 rounded-lg p-1.5 sm:block">
            <Image
              src="/images/brand/astro-core.webp"
              alt=""
              width={480}
              height={480}
              className="h-28 w-28 rounded-md object-cover lg:h-36 lg:w-36"
            />
          </div>
        </header>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {sections.map((section) => (
            <article key={section.heading} className="glass-panel rounded-lg p-5 sm:p-6">
              <p className="text-2xl leading-none text-[#dcc08d]" aria-hidden="true">
                {section.glyph}
              </p>
              <h2 className="font-display mt-3 text-xl font-semibold text-[#f2ead8]">
                {section.heading}
              </h2>
              <p className="mt-2 text-base leading-8 text-[#f2ead8]/84">{section.body}</p>
            </article>
          ))}
        </div>

        <div className="paper-panel mt-8 rounded-md p-5 sm:p-6">
          <h2 className="font-display text-2xl font-semibold text-[#33241a]">查查你的四核心</h2>
          <p className="mt-2 text-base leading-8 text-[#3d2c1e]">
            填入出生日期、時間與城市，免費產生太陽、月亮、上升與金星星座。不知道出生時間也沒關係，查詢頁會先告訴你哪些算得準、哪些無法提供，不會假裝精確。
          </p>
          <Link href="/astro-profile" className="btn-primary mt-5 w-full text-base sm:w-auto">
            免費查詢我的四核心星座
          </Link>
          <p className="mt-4 text-sm leading-6 text-[#6b543c]">
            內容僅供娛樂與自我探索參考，星座解析不代表絕對命定，也不構成任何專業建議。
          </p>
        </div>

        <nav className="mt-8 border-t border-[#c9a86a]/25 pt-6" aria-label="延伸閱讀">
          <p className="text-sm tracking-[0.18em] text-[#c9bce4]">延伸閱讀</p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            <Link
              href="/astro-profile"
              className="inline-flex min-h-[44px] items-center text-base text-[#dcc08d] underline underline-offset-4 hover:text-[#f2ead8]"
            >
              四核心星座查詢
            </Link>
            <Link
              href="/daily"
              className="inline-flex min-h-[44px] items-center text-base text-[#dcc08d] underline underline-offset-4 hover:text-[#f2ead8]"
            >
              今日星座運勢
            </Link>
          </div>
        </nav>
      </section>
    </AppShell>
  );
}
