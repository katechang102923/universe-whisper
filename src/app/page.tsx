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
  },
  twitter: {
    title: "宇宙偷偷話｜免費塔羅抽牌、每日運勢與四核心星座",
    description: "每日免費塔羅抽牌、三張牌占卜、今日星座運勢與四核心星座解析。",
  },
};

const quickQuestions = [
  { q: "他現在怎麼想我？", href: "/tarot/love" },
  { q: "這段感情該繼續嗎？", href: "/tarot/love" },
  { q: "我該不該換工作？", href: "/tarot/work" },
  { q: "最近財運要注意什麼？", href: "/tarot/money" },
  { q: "今天宇宙想提醒我什麼？", href: "/tarot" },
];

const cosmicMessages = [
  "你已經在等一個答案很久了，今晚先讓心靜下來。",
  "有些感受不需要被解釋，只需要被好好接住。",
  "你不是太敏感，你只是太認真在乎了。",
  "今晚，宇宙想偷偷告訴你一句話——你已經夠了。",
  "讓答案慢慢靠近，不必用力追。",
];

const lineAddFriendUrl = "https://liff.line.me/2010215499-WrEJvUzE";

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "宇宙偷偷話 Universe Whisper",
  url: "https://universe-whisper.vercel.app/",
  description: "免費塔羅抽牌、每日運勢與四核心星座解析網站。",
  inLanguage: "zh-Hant",
};

/* 心裡惦記的事——以書頁目錄的方式呈現，不做功能卡 */
const worries = [
  {
    href: "/tarot/love",
    no: "一",
    title: "感情",
    line: "他怎麼想我？這段關係，下一步會往哪裡走？",
  },
  {
    href: "/tarot/work",
    no: "二",
    title: "工作",
    line: "該留下，還是該離開？現在卡住的，究竟是什麼？",
  },
  {
    href: "/tarot/money",
    no: "三",
    title: "財運",
    line: "最近的錢運如何？這筆支出，適合現在做嗎？",
  },
];

/*
 * 深度占卜商品：以消費者心裡的問題命名。
 * 感情與工作走現有流程（免費抽牌後 NT$49 深度解讀）；
 * 其餘尚在規劃中，不標價、不可購買，待確認後才上架。
 */
const readingThemes = [
  {
    title: "我們之間，還有可能嗎？",
    line: "把兩個人的心意、距離與下一步，慢慢看清楚。",
    status: "免費抽牌後，NT$49 看深度解讀",
    href: "/tarot/love",
  },
  {
    title: "人生的下一站，我該往哪走？",
    line: "在留下與離開之間，先看清自己真正想要的。",
    status: "免費抽牌後，NT$49 看深度解讀",
    href: "/tarot/work",
  },
  {
    title: "宇宙今天想對你說什麼？",
    line: "每天一封信，陪你把今天的心情安放好。",
    status: "每日免費抽牌",
    href: "/tarot",
  },
  {
    title: "下一段愛情，正在靠近嗎？",
    line: "陪你走過接下來三個月，感情裡的重要時刻。",
    status: "規劃中",
    href: null,
  },
  {
    title: "你的靈魂使用說明書",
    line: "從你的出生星盤，讀懂自己的性格與感情模式。",
    status: "規劃中",
    href: null,
  },
];

/** 手繪感的彎月與星星：線條略帶不規則，像插畫裡的筆觸 */
function HandDrawnSky({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 120"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M168 14c-13 7-20 19-19.4 32.6C149.2 60.4 158.6 71 172 76c-16.6 6.8-35.4.6-44-14.6C119.6 46.6 124 27.6 138.4 17 147.6 10.2 158.8 9.4 168 14Z"
        stroke="#c9a86a"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M52 26l2.2 6.4L60.8 34l-6.4 2.4L52 43l-2.4-6.6L43 34l6.6-1.6L52 26Z"
        stroke="#dcc08d"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M96 66l1.6 4.6 4.8 1.2-4.6 1.8-1.8 4.8-1.8-4.8-4.6-1.8 4.8-1.2L96 66Z"
        stroke="#9a8bb8"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="28" cy="78" r="1.6" fill="#dcc08d" opacity="0.8" />
      <circle cx="120" cy="30" r="1.4" fill="#f2ead8" opacity="0.65" />
      <circle cx="196" cy="98" r="1.5" fill="#9a8bb8" opacity="0.8" />
      <circle cx="70" cy="102" r="1.3" fill="#f2ead8" opacity="0.5" />
    </svg>
  );
}

export default function Home() {
  const todayMessage =
    cosmicMessages[new Date().getDate() % cosmicMessages.length];

  return (
    <AppShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />

      {/* ── 今晚，先坐下來 ─────────────────────────────────────────── */}
      {/* 手機：全幅沉浸式主視覺，標題與按鈕疊在下半部，首屏完整可見。
          桌機：維持橫式主視覺＋左側留白。 */}
      <section className="relative -mx-5 overflow-hidden bg-[#0d1226] sm:-mx-6 lg:mx-0">
        {/* 手機主視覺背景 */}
        <Image
          src="/images/brand/hero-mobile.webp"
          alt="手繪插畫：深夜魔法小店的櫥窗，星月、花卉與一封封緘的信"
          width={900}
          height={1350}
          priority
          className="hero-blend pointer-events-none absolute inset-0 h-full w-full object-cover object-[center_28%] lg:hidden"
        />
        {/* 手機底部深夜藍漸層遮罩，確保文字對比 */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1226] via-[#0d1226]/72 via-45% to-[#0d1226]/10 lg:hidden" />
        {/* 桌機主視覺：魔法小店櫥窗，左側深夜留白放標題，不遮擋文字 */}
        <Image
          src="/images/brand/hero-desktop.webp"
          alt="手繪插畫：深夜魔法小店的櫥窗，星月、花卉與一封封緘的信"
          width={1600}
          height={900}
          priority
          className="hero-blend pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-[72%_center] lg:block"
        />
        <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-[#0d1226]/92 via-[#0d1226]/55 to-transparent lg:block" />
        <div className="relative flex min-h-[82svh] flex-col justify-end px-5 pb-10 pt-28 sm:px-6 lg:block lg:min-h-0 lg:px-0 lg:pb-24 lg:pt-20">
          <div className="relative min-w-0 lg:max-w-[46%]">
            <p className="hidden text-sm tracking-[0.28em] text-[#c9a86a]/90 lg:block">
              宇宙偷偷話
            </p>
            <h1 className="font-display max-w-[11em] text-[2.45rem] font-semibold leading-[1.32] text-[#f2ead8] [text-shadow:0_2px_18px_rgba(6,8,24,0.65)] sm:text-6xl sm:leading-[1.3] lg:mt-7 lg:[text-shadow:none]">
              有些心事，
              <br />
              說不出口。
            </h1>
            <p className="font-display mt-4 text-xl leading-relaxed text-[#e3c98f] [text-shadow:0_1px_12px_rgba(6,8,24,0.7)] sm:text-2xl lg:mt-6 lg:text-[#dcc08d] lg:[text-shadow:none]">
              那就交給今晚的星星吧。
            </p>
            <p className="mt-6 hidden max-w-[30em] text-base leading-8 text-[#f2ead8]/75 lg:block">
              不用把話說得很完整。心裡惦記著的那件事，抽一張牌，陪你慢慢看。
            </p>

            <div className="mt-7 lg:mt-10">
              <Link
                href="/tarot"
                className="btn-primary min-h-[56px] w-full text-lg sm:w-auto sm:min-w-[320px]"
              >
                抽一張屬於你的塔羅牌
              </Link>
              <p className="mt-4 text-sm leading-7 text-[#f2ead8]/78 lg:mt-5 lg:text-[#f2ead8]/60">
                每日免費抽一次，不用登入。
                <span className="hidden lg:inline">
                  想把今晚的牌收好，可以存到{" "}
                  <a
                    href={lineAddFriendUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#dcc08d] underline decoration-[#c9a86a]/50 underline-offset-4 transition hover:text-[#f2ead8]"
                  >
                    LINE 收藏
                  </a>
                  。
                </span>
              </p>
            </div>

            {/* 今日的一句話，像夾在書裡的紙條（桌機在 Hero 內；手機移到 Hero 下方） */}
            <div className="mt-12 hidden max-w-[30em] border-t border-[#c9a86a]/25 pt-6 lg:block">
              <p className="text-xs tracking-[0.28em] text-[#9a8bb8]">
                今日宇宙訊息
              </p>
              <p className="font-display mt-3 text-lg leading-9 text-[#f2ead8]/88">
                {todayMessage}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 今日宇宙訊息（手機版，Hero 下方） */}
      <div className="border-b border-[#c9a86a]/22 py-7 lg:hidden">
        <p className="text-xs tracking-[0.28em] text-[#9a8bb8]">今日宇宙訊息</p>
        <p className="font-display mt-2.5 text-lg leading-9 text-[#f2ead8]/88">
          {todayMessage}
        </p>
        <p className="mt-3 text-sm leading-7 text-[#f2ead8]/58">
          抽完的牌可以存到{" "}
          <a
            href={lineAddFriendUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[#dcc08d] underline decoration-[#c9a86a]/50 underline-offset-4"
          >
            LINE 收藏
          </a>
          ，哪天想回來看，它都還在。
        </p>
      </div>

      {/* ── 你想問哪一件事 ─────────────────────────────────────────── */}
      <section className="book-section pb-16 sm:pb-20">
        <h2 className="font-display text-center text-2xl font-semibold leading-relaxed text-[#f2ead8] sm:text-left sm:text-[1.7rem]">
          你想問哪一件事？
        </h2>
        <p className="mt-3 text-center text-sm leading-7 text-[#f2ead8]/55 sm:text-left">
          從最困住你的那件開始就好，不用一次想清楚全部。
        </p>

        <div className="mt-9 border-t border-[#c9a86a]/22">
          {worries.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-baseline gap-5 border-b border-[#c9a86a]/22 py-6 transition sm:gap-8 sm:py-7"
            >
              <span className="font-display shrink-0 text-sm text-[#9a8bb8]">
                {item.no}
              </span>
              <span className="min-w-0 flex-1 text-left">
                <span className="font-display block text-xl font-semibold text-[#f2ead8] transition group-hover:text-[#dcc08d] sm:text-2xl">
                  {item.title}
                </span>
                <span className="mt-1.5 block text-sm leading-7 text-[#f2ead8]/58">
                  {item.line}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="shrink-0 text-[#c9a86a] transition-transform group-hover:translate-x-1"
              >
                →
              </span>
            </Link>
          ))}
        </div>

        <p className="mt-8 text-center text-sm leading-9 text-[#f2ead8]/55 sm:text-left">
          {quickQuestions.map((item, i) => (
            <span key={item.q}>
              {i > 0 ? <span className="mx-2 text-[#c9a86a]/45">·</span> : null}
              <Link
                href={item.href}
                className="underline decoration-[#c9a86a]/35 underline-offset-4 transition hover:text-[#f2ead8] hover:decoration-[#c9a86a]"
              >
                {item.q}
              </Link>
            </span>
          ))}
        </p>
      </section>

      {/* ── 占卜主題 ───────────────────────────────────────────────── */}
      <section className="book-section pb-16 sm:pb-20">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
          <div className="text-center lg:text-left">
            <h2 className="font-display text-2xl font-semibold leading-relaxed text-[#f2ead8] sm:text-[1.7rem]">
              想把這段心事，
              <br />
              看得更清楚嗎？
            </h2>
            <p className="mx-auto mt-5 max-w-[26em] text-sm leading-8 text-[#f2ead8]/62 lg:mx-0">
              免費抽牌會先給你一封基礎解讀的信。若想把整段心事讀完，深度占卜會依你的問題，用多張牌陣把結論、你沒看見的盲點、是否適合立刻行動，以及接下來 3～7 天的提醒，一次寫清楚。
            </p>
            <p className="mx-auto mt-5 max-w-[26em] text-xs leading-6 text-[#f2ead8]/45 lg:mx-0">
              深度占卜 NT$49，付款後自動解鎖。系統異常或重複扣款，24 小時內聯繫客服可補發或退款。
            </p>
          </div>

          <div className="border-t border-[#c9a86a]/22">
            {readingThemes.map((theme) => {
              const inner = (
                <>
                  <span className="min-w-0 flex-1 text-left">
                    <span
                      className={`font-display block text-lg font-semibold sm:text-xl ${
                        theme.href
                          ? "text-[#f2ead8] transition group-hover:text-[#dcc08d]"
                          : "text-[#f2ead8]/72"
                      }`}
                    >
                      {theme.title}
                    </span>
                    <span className="mt-1 block text-sm leading-7 text-[#f2ead8]/55">
                      {theme.line}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 text-right text-xs leading-6 ${
                      theme.href ? "text-[#dcc08d]" : "tracking-[0.2em] text-[#9a8bb8]"
                    }`}
                  >
                    {theme.status}
                  </span>
                </>
              );
              const rowClass =
                "flex items-baseline justify-between gap-6 border-b border-[#c9a86a]/22 py-6";
              return theme.href ? (
                <Link key={theme.title} href={theme.href} className={`group ${rowClass}`}>
                  {inner}
                </Link>
              ) : (
                <div key={theme.title} className={rowClass} aria-disabled="true">
                  {inner}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── 感情深度占卜預覽 ───────────────────────────────────────── */}
      <section className="book-section pb-16 sm:pb-20">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-16">
          <figure className="mx-auto w-full max-w-[300px] lg:mx-0">
            <div className="plate-frame rotate-1 p-2.5">
              <Image
                src="/images/brand/love-reading.webp"
                alt="手繪插畫：月光下，兩隻小鳥在花枝上相望"
                width={900}
                height={1800}
                className="block h-auto w-full"
              />
            </div>
            <figcaption className="mt-4 text-center text-xs tracking-[0.22em] text-[#f2ead8]/48 lg:text-left">
              我們之間，還有可能嗎？
            </figcaption>
          </figure>

          <div>
            <h2 className="font-display text-center text-2xl font-semibold leading-relaxed text-[#f2ead8] sm:text-left sm:text-[1.7rem]">
              我們之間，還有可能嗎？
            </h2>
            <p className="mt-4 text-sm leading-8 text-[#f2ead8]/62">
              這是為感情問題寫的深度占卜。三張牌分別看過去的牽絆、現在的距離與接下來的走向，再依你寫下的問題，把結論、盲點與下一步慢慢說清楚。先免費抽牌讀基礎解讀，覺得對了，再決定要不要把整封信讀完。
            </p>
            <div className="mt-7 border border-[#c9a86a]/30 bg-[#10162e]/70 px-5 py-5 sm:px-7">
              <p className="text-xs tracking-[0.26em] text-[#c9a86a]/90">
                深度解讀範例（示範文字，非真實客戶內容）
              </p>
              <div className="font-display mt-4 space-y-4 text-[0.98rem] leading-9 text-[#f2ead8]/84">
                <p>
                  你們之間不是沒有感覺，而是兩個人都在等對方先證明。過去的牽絆還在，只是現在的距離，讓每一次靠近都變得小心翼翼。
                </p>
                <p>
                  這組牌不建議你立刻攤牌或逼問答案。接下來三到七天，先用一件小事確認對方的回應——如果他願意接住你的善意，這段關係就還有往前走的路；如果依然冷淡，你也該把力氣收回來，留給自己。
                </p>
                <p className="text-[#dcc08d]">
                  你不是放不下，你只是還沒等到一個讓自己死心、或安心下來的理由。
                </p>
              </div>
            </div>
            <div className="mt-7 text-center sm:text-left">
              <Link href="/tarot/love" className="btn-primary w-full sm:w-auto sm:min-w-[300px]">
                先免費抽一張感情牌
              </Link>
              <p className="mt-4 text-xs leading-6 text-[#f2ead8]/45">
                深度解讀 NT$49，付款後自動解鎖本次結果。範例僅示範解讀的寫法與深度，不代表任何人的占卜結果。
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── 每天回來看看 ───────────────────────────────────────────── */}
      <section className="book-section pb-16 sm:pb-20">
        <h2 className="font-display text-center text-2xl font-semibold leading-relaxed text-[#f2ead8] sm:text-left sm:text-[1.7rem]">
          每天回來看看
        </h2>

        <div className="mt-9 grid gap-x-12 gap-y-10 sm:grid-cols-2">
          <div className="border-t border-[#c9a86a]/22 pt-6">
            <h3 className="font-display text-lg font-semibold text-[#f2ead8]">
              今日星座運勢
            </h3>
            <p className="mt-2 text-sm leading-7 text-[#f2ead8]/58">
              看看你的星座今天在感情、工作與心情上，宇宙想提醒你什麼。
            </p>
            <Link
              href="/daily"
              className="mt-3 inline-block text-sm text-[#dcc08d] underline decoration-[#c9a86a]/45 underline-offset-4 transition hover:text-[#f2ead8]"
            >
              看今日運勢
            </Link>
          </div>

          <div className="border-t border-[#c9a86a]/22 pt-6">
            <h3 className="font-display text-lg font-semibold text-[#f2ead8]">
              我的四核心星座
            </h3>
            <p className="mt-2 text-sm leading-7 text-[#f2ead8]/58">
              太陽、月亮、上升與金星——免費看看你的個性、情感與感情吸引力。
            </p>
            <Link
              href="/astro-profile"
              className="mt-3 inline-block text-sm text-[#dcc08d] underline decoration-[#c9a86a]/45 underline-offset-4 transition hover:text-[#f2ead8]"
            >
              免費算四核心星座
            </Link>
          </div>

          <div className="border-t border-[#c9a86a]/22 pt-6">
            <h3 className="font-display text-lg font-semibold text-[#f2ead8]">
              把今晚的牌，收進 LINE
            </h3>
            <p className="mt-2 text-sm leading-7 text-[#f2ead8]/58">
              抽完的牌與解讀可以收藏起來，哪天想回來看，它都還在。
            </p>
            <a
              href={lineAddFriendUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-block text-sm text-[#dcc08d] underline decoration-[#c9a86a]/45 underline-offset-4 transition hover:text-[#f2ead8]"
            >
              加入 LINE 收藏
            </a>
          </div>

          <div className="border-t border-[#c9a86a]/22 pt-6">
            <h3 className="font-display text-lg font-semibold text-[#f2ead8]">
              塔羅牌庫
            </h3>
            <p className="mt-2 text-sm leading-7 text-[#f2ead8]/58">
              慢慢翻閱 78 張牌的牌義與關鍵字，像讀一本小小的書。
            </p>
            <Link
              href="/tarot-cards"
              className="mt-3 inline-block text-sm text-[#dcc08d] underline decoration-[#c9a86a]/45 underline-offset-4 transition hover:text-[#f2ead8]"
            >
              翻開牌庫
            </Link>
          </div>
        </div>
      </section>

      {/* ── 索引 ───────────────────────────────────────────────────── */}
      <section className="book-section pb-14">
        <h2 className="font-display text-center text-lg font-semibold text-[#f2ead8]/85 sm:text-left">
          你可以從這裡開始
        </h2>
        <ul className="mt-6 grid grid-cols-1 gap-x-12 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {[
            { href: "/tarot", label: "免費塔羅抽牌", desc: "每日免費抽牌看方向" },
            { href: "/tarot/love", label: "感情塔羅抽牌", desc: "為一段感情整理心情" },
            { href: "/tarot/work", label: "工作塔羅抽牌", desc: "面對職場選擇與卡關" },
            { href: "/tarot/money", label: "財運塔羅抽牌", desc: "覺察自己與金錢的關係" },
            { href: "/tarot/three-card", label: "三張牌占卜", desc: "用三張牌看整體脈絡" },
            { href: "/astro-profile", label: "四核心星座查詢", desc: "免費算太陽、月亮、上升與金星" },
          ].map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="group block py-1">
                <span className="font-medium text-[#f2ead8]/85 underline decoration-[#c9a86a]/30 underline-offset-4 transition group-hover:text-[#f2ead8] group-hover:decoration-[#c9a86a]">
                  {item.label}
                </span>
                <span className="mt-0.5 block text-xs leading-6 text-[#f2ead8]/45">
                  {item.desc}
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <p className="mx-auto mt-14 max-w-2xl text-center text-xs leading-7 text-[#f2ead8]/42">
          宇宙偷偷話是一個免費塔羅抽牌與星座解析網站。你可以每天免費抽牌，查看感情、工作、財運、生活方向，也可以查看今日星座運勢與四核心星座解析。內容僅供娛樂與自我探索參考。
        </p>
        <p className="font-display mt-8 text-center text-base text-[#dcc08d]/85">
          今晚，願你睡個好覺。
        </p>
      </section>
    </AppShell>
  );
}
