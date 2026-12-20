import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: { absolute: "宇宙偷偷話｜免費塔羅抽牌、每日運勢與四核心星座" },
  description:
    "宇宙偷偷話提供每日免費塔羅抽牌、三張牌占卜、今日星座運勢與四核心星座解析。感情、工作、財運、生活問題，都可以抽一張牌看方向。",
  keywords: [
    "宇宙偷偷話",
    "免費塔羅",
    "塔羅抽牌",
    "每日塔羅",
    "三張牌占卜",
    "今日星座運勢",
    "四核心星座",
    "太陽星座",
    "月亮星座",
    "上升星座",
    "金星星座",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    title: "宇宙偷偷話｜免費塔羅抽牌、每日運勢與四核心星座",
    description:
      "每日免費抽一張塔羅牌，查看感情、工作、財運與生活方向，也可以查看今日星座運勢與四核心星座解析。",
    url: "https://universe-whisper.vercel.app/",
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
    title: "宇宙偷偷話｜免費塔羅抽牌、每日運勢與四核心星座",
    description: "每日免費塔羅抽牌、三張牌占卜、今日星座運勢與四核心星座解析。",
    images: ["/images/brand/og-cover.jpg"],
  },
};

const cosmicMessages = [
  "你已經在等一個答案很久了，今晚先讓心靜下來。",
  "有些感受不需要被解釋，只需要被好好接住。",
  "你不是太敏感，你只是太認真在乎了。",
  "今晚，宇宙想偷偷告訴你一句話——你已經夠了。",
  "讓答案慢慢靠近，不必用力追。",
];

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "宇宙偷偷話 Universe Whisper",
  url: "https://universe-whisper.vercel.app/",
  description: "免費塔羅抽牌、每日運勢與四核心星座解析網站。",
  inLanguage: "zh-Hant",
};

/* 感情／工作／財運：復古塔羅牌式的插畫入口 */
const topics = [
  {
    href: "/tarot/love",
    title: "感情",
    line: "他怎麼想我？下一步往哪走？",
    img: "/images/brand/topic-love.webp",
    alt: "手繪插畫：雙鳥、玫瑰與月亮",
    rotate: "-rotate-1",
  },
  {
    href: "/tarot/work",
    title: "工作",
    line: "該留下，還是該離開？",
    img: "/images/brand/topic-work.webp",
    alt: "手繪插畫：羅盤、書籍與星辰",
    rotate: "rotate-1",
  },
  {
    href: "/tarot?topic=life",
    title: "生活",
    line: "最近睡不著的那件事？",
    img: "/images/brand/daily-fortune.webp",
    alt: "手繪插畫：太陽、月亮與星座",
    rotate: "rotate-1",
  },
  {
    href: "/tarot/money",
    title: "財運",
    line: "最近的錢運，要注意什麼？",
    img: "/images/brand/topic-wealth.webp",
    alt: "手繪插畫：古金錢幣、植物與星幣",
    rotate: "-rotate-1",
  },
];

/* 每日功能入口：小型原創手繪插畫 */
const dailyEntries = [
  {
    href: "/daily",
    title: "今日星座運勢",
    line: "今天宇宙想提醒你什麼",
    img: "/images/brand/daily-fortune.webp",
    alt: "手繪插畫：太陽、月亮與星座",
    external: false,
  },
  {
    href: "/astro-profile",
    title: "四核心星座",
    line: "免費看太陽、月亮、上升、金星",
    img: "/images/brand/astro-core.webp",
    alt: "手繪插畫：星盤與四核心星座",
    external: false,
  },
  {
    href: "/tarot",
    title: "LINE 收藏",
    line: "先抽一張牌，再把結果收進 LINE",
    img: "/images/brand/line-save.webp",
    alt: "手繪插畫：封緘的信件與火漆印章",
    external: false,
  },
  {
    href: "/tarot-cards",
    title: "塔羅牌庫",
    line: "慢慢翻閱 78 張牌義",
    img: "/images/brand/card-library.webp",
    alt: "手繪插畫：塔羅牌與舊書",
    external: false,
  },
];

export default function Home() {
  const todayMessage =
    cosmicMessages[new Date().getDate() % cosmicMessages.length];

  return (
    <AppShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />

      {/* ── 主視覺：保留插畫與標題，高度縮減，遮罩只集中在文字區 ── */}
      <section className="relative -mx-5 overflow-hidden bg-[#0d1226] sm:-mx-6 lg:mx-0">
        <Image
          src="/images/brand/hero-mobile.webp"
          alt="手繪插畫：深夜魔法小店的櫥窗，星月、花卉與一封封緘的信"
          width={900}
          height={1350}
          priority
          className="hero-blend pointer-events-none absolute inset-0 h-full w-full object-cover object-[center_24%] lg:hidden"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1226] via-[#0d1226]/62 via-42% to-transparent lg:hidden" />
        <Image
          src="/images/brand/hero-desktop.webp"
          alt="手繪插畫：深夜魔法小店的櫥窗，星月、花卉與一封封緘的信"
          width={1600}
          height={900}
          priority
          className="hero-blend pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-[74%_center] lg:block"
        />
        <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-[#0d1226]/92 via-[#0d1226]/58 via-38% to-transparent to-62% lg:block" />
        <div className="relative flex min-h-[64svh] flex-col justify-end px-5 pb-8 pt-16 sm:px-6 lg:block lg:min-h-0 lg:px-0 lg:pb-16 lg:pt-16">
          <div className="relative min-w-0 lg:max-w-[46%]">
            <h1 className="font-display max-w-[11em] text-[2.45rem] font-semibold leading-[1.32] text-[#f2ead8] [text-shadow:0_2px_18px_rgba(6,8,24,0.65)] sm:text-6xl sm:leading-[1.3] lg:[text-shadow:none]">
              有些心事，
              <br />
              說不出口。
            </h1>
            <p className="font-display mt-3 text-xl leading-relaxed text-[#e3c98f] [text-shadow:0_1px_12px_rgba(6,8,24,0.7)] sm:text-2xl lg:mt-5 lg:text-[#dcc08d] lg:[text-shadow:none]">
              那就交給今晚的星星吧。
            </p>
            <p className="mt-4 max-w-[30em] text-[0.95rem] leading-8 text-[#f2ead8]/88 [text-shadow:0_1px_10px_rgba(6,8,24,0.65)] lg:mt-5 lg:text-base lg:text-[#f2ead8]/85 lg:[text-shadow:none]">
              關於愛情、工作，或最近讓你睡不著的那件事。在這裡，留一點時間給自己。
            </p>
            <div className="mt-6 lg:mt-8">
              <Link
                href="/tarot"
                className="btn-primary min-h-[56px] w-full text-lg sm:w-auto sm:min-w-[320px]"
              >
                免費抽一張塔羅牌
              </Link>
              <p className="mt-3 text-sm leading-7 text-[#f2ead8]/85 lg:text-[#f2ead8]/72">
                每日免費一抽・不需註冊・不用填問題也能抽，翻牌就看基礎解讀
              </p>
            </div>
            <p className="mt-6 hidden max-w-[30em] border-t border-[#c9a86a]/25 pt-4 text-sm leading-7 text-[#f2ead8]/78 lg:block">
              <span className="mr-3 text-xs tracking-[0.28em] text-[#b7a8d4]">
                今日宇宙訊息
              </span>
              <span className="font-display">{todayMessage}</span>
            </p>
          </div>
        </div>
      </section>

      {/* 今日宇宙訊息（手機，緊湊一行） */}
      <p className="py-5 text-sm leading-7 text-[#f2ead8]/82 lg:hidden">
        <span className="mr-3 text-xs tracking-[0.28em] text-[#b7a8d4]">
          今日宇宙訊息
        </span>
        <span className="font-display">{todayMessage}</span>
      </p>

      {/* ── 感情／工作／生活／財運插畫入口 ─────────────────────────────── */}
      <section className="py-8 sm:py-12">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-2xl font-semibold text-[#f2ead8] sm:text-[1.7rem]">
            你想問哪一件事？
          </h2>
          <p className="hidden text-sm text-[#f2ead8]/72 sm:block">
            從最困住你的那件開始就好
          </p>
        </div>
        <div className="mt-6 grid grid-cols-4 gap-2 sm:gap-6">
          {topics.map((topic) => (
            <Link key={topic.href} href={topic.href} className="group block">
              <div
                className={`plate-frame ${topic.rotate} mx-auto w-[78%] p-1.5 transition-transform duration-300 group-hover:rotate-0 sm:p-2.5`}
              >
                <Image
                  src={topic.img}
                  alt={topic.alt}
                  width={640}
                  height={1088}
                  className="block aspect-[3/4] w-full object-cover object-center sm:aspect-[5/6]"
                />
              </div>
              <p className="font-display mt-3 text-center text-lg font-semibold text-[#f2ead8] transition group-hover:text-[#dcc08d] sm:mt-4 sm:text-xl">
                {topic.title}
              </p>
              <p className="mt-1 hidden text-center text-sm leading-6 text-[#f2ead8]/72 sm:block">
                {topic.line}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* ── 精選深度占卜商品與範例（合併為單一展示區） ───────────── */}
      <section className="py-8 sm:py-12">
        <div className="paper-panel px-5 py-7 sm:px-9 sm:py-9">
          <div className="grid items-start gap-7 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-9">
            <figure className="mx-auto w-[150px] sm:w-[180px]">
              <div className="plate-frame rotate-1 p-2">
                <Image
                  src="/images/brand/love-reading.webp"
                  alt="手繪插畫：月光下，兩隻小鳥在花枝上相望"
                  width={900}
                  height={1800}
                  className="block aspect-[3/4] w-full object-cover object-center"
                />
              </div>
              <figcaption className="mt-3 text-center text-xs tracking-[0.2em] text-[#5c5340]">
                感情深度占卜
              </figcaption>
            </figure>

            <div className="min-w-0">
              <p className="text-xs tracking-[0.26em] text-[#8a6d3c]">
                想把這段心事，看得更清楚嗎？
              </p>
              <h2 className="font-display mt-2 text-2xl font-semibold leading-relaxed text-[#2b2440] sm:text-[1.7rem]">
                我們之間，還有可能嗎？
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#493C32]">
                三張牌看過去的牽絆、現在的距離與接下來的走向，再依你寫下的問題，把結論、你沒看見的盲點、是否適合立刻行動，以及接下來 3～7 天的提醒，一次寫清楚。先免費抽牌讀基礎解讀，覺得對了，再把整封信讀完。
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
                <p className="font-display text-xl font-semibold text-[#2b2440]">
                  深度解讀 NT$49
                  <span className="ml-2 text-sm font-normal text-[#6b5f45]">
                    付款後自動解鎖
                  </span>
                </p>
                <Link href="/tarot?spread=three&topic=love" className="btn-primary min-h-[52px] w-full sm:w-auto sm:min-w-[260px]">
                  免費抽感情牌，看三張牌走向
                </Link>
              </div>

              <div className="mt-6 border-t border-[#c9a86a]/45 pt-5">
                <p className="text-xs tracking-[0.24em] text-[#8a6d3c]">
                  深度解讀範例（示範文字，非真實客戶內容）
                </p>
                <p className="font-display mt-3 text-[0.98rem] leading-9 text-[#493C32]">
                  這組牌提醒你先看清楚：自己真正想要的是靠近，還是一個明確的答案。過去的牽絆還在，但現在的距離，讓每一次靠近都變得小心翼翼——先整理自己的感受，再決定下一步怎麼走。
                </p>
                <details className="group mt-2">
                  <summary className="font-display inline-flex cursor-pointer list-none items-center gap-2 py-1 text-[0.95rem] font-semibold tracking-[0.08em] text-[#8a6d3c] transition hover:text-[#6b5327] [&::-webkit-details-marker]:hidden">
                    <span className="group-open:hidden">展開完整範例</span>
                    <span className="hidden group-open:inline">收合範例</span>
                    <span aria-hidden="true" className="text-xs transition-transform duration-300 group-open:rotate-180">▾</span>
                  </summary>
                  <div className="font-display mt-3 space-y-3 text-[0.98rem] leading-9 text-[#493C32]">
                    <p>
                      這組牌不建議你立刻攤牌或逼問答案。接下來三到七天，先用一件小事確認對方的回應——如果互動有回應，你可以慢慢往前；如果依然冷淡，你也該把力氣收回來，留給自己。牌看的是你的狀態與選擇，不替任何人讀心。
                    </p>
                    <p className="text-[#8a6d3c]">
                      你不是放不下，你只是還沒等到一個讓自己死心、或安心下來的理由。
                    </p>
                  </div>
                </details>
                <div className="mt-4 space-y-1">
                  {[
                    ["工作範例", "這組牌看的是你卡住的位置：不是能力不夠，而是力氣花在太多方向。完整解讀會整理現況、盲點與接下來 3～7 天可先做的一步。"],
                    ["生活範例", "先把生活裡最耗能的一件事找出來。完整解讀會依你的問題，寫清楚該放下什麼、保留什麼，以及下一步的節奏。"],
                    ["財運範例", "牌面提醒先看支出結構，再談機會。完整解讀會整理目前的財務狀態、容易忽略的漏洞與可執行的整理方向，不保證獲利。"],
                  ].map(([label, text]) => (
                    <details key={label} className="group">
                      <summary className="font-display inline-flex cursor-pointer list-none items-center gap-2 py-1 text-[0.95rem] font-semibold tracking-[0.08em] text-[#8a6d3c] transition hover:text-[#6b5327] [&::-webkit-details-marker]:hidden">
                        {label}<span aria-hidden="true" className="text-xs transition-transform duration-300 group-open:rotate-180">▾</span>
                      </summary>
                      <p className="font-display mt-1 text-[0.98rem] leading-9 text-[#493C32]">{text}</p>
                    </details>
                  ))}
                </div>
                <p className="mt-4 text-xs leading-6 text-[#6b5f45]">
                  範例僅示範解讀的寫法與深度，不代表任何人的占卜結果。系統異常或重複扣款，請聯繫客服協助補發或退款。
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 每日功能入口 ─────────────────────────────────────────── */}
      <section className="py-8 sm:py-12">
        <h2 className="font-display text-2xl font-semibold text-[#f2ead8] sm:text-[1.7rem]">
          每天回來看看
        </h2>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          {dailyEntries.map((entry) => {
            const inner = (
              <>
                <div className="plate-frame mx-auto w-[80%] p-1.5 sm:p-2">
                  <Image
                    src={entry.img}
                    alt={entry.alt}
                    width={480}
                    height={480}
                    className="block aspect-[4/3] w-full object-cover object-center sm:aspect-[4/3]"
                  />
                </div>
                <p className="font-display mt-3 text-center text-base font-semibold text-[#f2ead8] transition group-hover:text-[#dcc08d] sm:text-lg">
                  {entry.title}
                </p>
                <p className="mt-1 text-center text-[0.82rem] leading-6 text-[#f2ead8]/72">
                  {entry.line}
                </p>
              </>
            );
            return entry.external ? (
              <a
                key={entry.title}
                href={entry.href}
                target="_blank"
                rel="noreferrer"
                className="group block"
              >
                {inner}
              </a>
            ) : (
              <Link key={entry.title} href={entry.href} className="group block">
                {inner}
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── SEO 文字與索引連結（精簡，整合至頁尾導覽） ───────────── */}
      <section className="pb-10 pt-2 sm:pb-12">
        <p className="max-w-3xl text-xs leading-7 text-[#f2ead8]/62">
          宇宙偷偷話是一個免費塔羅抽牌與星座解析網站。你可以每天免費抽牌，查看感情、工作、財運、生活方向，也可以查看今日星座運勢與四核心星座解析。內容僅供娛樂與自我探索參考。
        </p>
        <p className="font-display mt-5 text-base text-[#dcc08d]/90">
          今晚，願你睡個好覺。
        </p>
      </section>
    </AppShell>
  );
}
