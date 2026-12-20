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
    images: [{ url: "/images/brand/og-cover.jpg", width: 1200, height: 630, alt: "宇宙偷偷話：深夜魔法小店櫥窗，星月、塔羅牌與封緘的信" }],
    title: "四核心星座是什麼｜太陽、月亮、上升、金星",
    description: "用白話說明太陽、月亮、上升與金星四核心星座分別代表什麼。",
  },
};

type CoreKey = "sun" | "moon" | "rising" | "venus";

/** 四核心小星象圖案：簡潔 SVG 線條，非 emoji */
function CoreGlyph({ core }: { core: CoreKey }) {
  const common = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6,
    strokeLinecap: "round" as const, className: "h-7 w-7 text-[#dcc08d]", "aria-hidden": true };
  if (core === "sun") return (<svg {...common}><circle cx="12" cy="12" r="4" />
    {Array.from({ length: 8 }).map((_, i) => { const a = (i / 8) * Math.PI * 2;
      return <line key={i} x1={12 + Math.cos(a) * 6.5} y1={12 + Math.sin(a) * 6.5} x2={12 + Math.cos(a) * 9.5} y2={12 + Math.sin(a) * 9.5} />; })}</svg>);
  if (core === "moon") return (<svg {...common}><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" /></svg>);
  if (core === "rising") return (<svg {...common}><path d="M3 19h18" /><path d="M12 19V6" /><path d="M6.5 11.5 12 6l5.5 5.5" /></svg>);
  return (<svg {...common}><circle cx="12" cy="8.5" r="5" /><path d="M12 13.5V21" /><path d="M8.5 17.5h7" /></svg>);
}

const sections: { core: CoreKey; heading: string; body: string }[] = [
  {
    core: "sun",
    heading: "太陽星座：你想成為的樣子",
    body: "太陽星座是大家最熟悉的星座，代表你的核心個性，以及你希望活出來的方向。它就像你給自己設定的主旋律。只憑出生日期就能判斷，剛好在星座交界日出生時才需要時間確認。",
  },
  {
    core: "moon",
    heading: "月亮星座：你私底下的情感需求",
    body: "月亮星座代表你在放鬆、脆弱或獨處時真正的感受，也反映你需要什麼樣的安全感。月亮約兩天半換一個星座，出生當天就可能換座，所以沒有出生時間時，月亮星座不一定準。",
  },
  {
    core: "rising",
    heading: "上升星座：別人第一眼看見的你",
    body: "上升星座是你給人的第一印象與外在氣質，也影響你面對新環境時自然展現的樣子。它約每兩小時換一個星座，必須有出生時間與出生城市才能算出；不知道時間時，我們不會用假時間硬算。",
  },
  {
    core: "venus",
    heading: "金星星座：你在感情裡的樣子",
    body: "金星星座透露你在感情與喜歡的事物上會被什麼吸引、又會怎麼表達好感。金星移動較慢，多數日子不看出生時間也能判斷，接近換座交界時就不準。",
  },
];

export default function FourCorePage() {
  return (
    <AppShell>
      <section className="uw-scope mx-auto w-full max-w-[1120px] py-5 sm:py-8">
        <PageNavActions className="mb-4" />

        <header className="flex items-start justify-between gap-5">
          <div className="min-w-0">
            <p className="eyebrow">四核心星座</p>
            <h1 className="font-display mt-2 text-3xl font-semibold leading-tight text-[#f2ead8] sm:text-[2.75rem]">
              四核心星座是什麼
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-8 text-[#f2ead8]/86 sm:text-lg sm:leading-9">
              很多人只知道自己的太陽星座，但其實影響一個人的，還有月亮、上升與金星。我們把這四個放在一起，稱為「四核心星座」。把它們一起看，會比只看太陽星座更貼近真實的你。
            </p>
            <div className="mt-6">
              <Link href="/astro-profile" className="btn-primary w-full sm:w-auto">
                免費查詢我的四核心星座
              </Link>
              <p className="mt-3 text-base leading-7 text-[#f2ead8]/78">
                太陽、月亮、上升與金星免費產生；想看五章完整解析，再決定是否以 NT$149 解鎖。
              </p>
            </div>
          </div>
          <div className="plate-frame shrink-0 rounded-md p-1">
            <Image
              src="/images/brand/astro-core.webp"
              alt=""
              width={480}
              height={480}
              className="h-20 w-20 rounded-sm object-cover sm:h-28 sm:w-28 lg:h-40 lg:w-40"
            />
          </div>
        </header>

        <div className="mt-8 grid gap-x-12 gap-y-7 sm:grid-cols-2">
          {sections.map((section) => (
            <article key={section.heading} className="border-t border-[#c9a86a]/35 pt-4">
              <CoreGlyph core={section.core} />
              <h2 className="font-display mt-3 text-xl font-semibold text-[#f2ead8]">
                {section.heading}
              </h2>
              <p className="mt-2 text-base leading-8 text-[#f2ead8]/84">{section.body}</p>
            </article>
          ))}
        </div>

        <div className="paper-panel mt-10 rounded-md p-5 sm:p-7 lg:flex lg:flex-wrap lg:items-center lg:gap-x-10">
          <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl font-semibold text-[#33241a]">查查你的四核心</h2>
          <p className="mt-2 text-base leading-8 text-[#3d2c1e]">
            填入出生日期、時間與城市，免費產生太陽、月亮、上升與金星星座。不知道出生時間也沒關係，查詢頁會先告訴你哪些算得準、哪些無法提供，不會假裝精確。
          </p>
          </div>
          <Link href="/astro-profile" className="btn-primary mt-5 w-full shrink-0 text-base sm:w-auto lg:mt-0">
            免費查詢我的四核心星座
          </Link>
          <p className="mt-3 w-full text-sm leading-6 text-[#6b543c] lg:order-3">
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
