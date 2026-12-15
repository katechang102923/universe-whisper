import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { FeatureCard } from "@/components/FeatureCard";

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

const topics = [
  {
    href: "/tarot/love",
    icon: "💗",
    title: "感情塔羅",
    desc: "他怎麼想我？這段關係下一步會如何？",
    glow: "from-rose-400/25 via-fuchsia-400/10 to-transparent",
    ring: "hover:border-rose-300/50",
  },
  {
    href: "/tarot/work",
    icon: "🌙",
    title: "工作塔羅",
    desc: "該不該換工作？現在卡住的原因是什麼？",
    glow: "from-lavender/25 via-nebula/10 to-transparent",
    ring: "hover:border-lavender/50",
  },
  {
    href: "/tarot/money",
    icon: "✦",
    title: "財運塔羅",
    desc: "近期財運走向？這筆支出適合嗎？",
    glow: "from-gold/25 via-amber-300/10 to-transparent",
    ring: "hover:border-gold/60",
  },
];

export default function Home() {
  const todayMessage = cosmicMessages[new Date().getDate() % cosmicMessages.length];

  return (
    <AppShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />

      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="relative overflow-visible pb-10 pt-6 sm:pb-14 sm:pt-10 lg:pt-14">
        <span className="floating-star left-[6%] top-[10%]" />
        <span className="floating-star right-[12%] top-[16%] [animation-delay:1.2s]" />
        <span className="floating-star bottom-[22%] left-[24%] [animation-delay:2.4s]" />
        <span className="floating-star right-[4%] bottom-[30%] [animation-delay:3.6s]" />

        <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-6">
          {/* 左：主標 + CTA（手機單欄置中，桌機靠左） */}
          <div className="text-center lg:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
              <span className="chip">✦ 每日免費一次</span>
              <span className="chip">不用登入</span>
              <span className="chip">完整解讀 NT$49</span>
            </div>

            <h1 className="font-display mx-auto mt-5 max-w-[13em] text-[2.45rem] font-bold leading-[1.18] text-moon sm:text-6xl lg:mx-0 lg:text-[4.1rem]">
              他到底怎麼想？
              <br />
              <span className="gold-text">抽三張牌，</span>
              <br className="sm:hidden" />
              看清這段關係
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base leading-8 text-moon/78 sm:text-lg lg:mx-0">
              感情卡關、工作猶豫、財運不安——把問題寫下來，過去、現在、未來三張牌陪你看清脈絡。免費看牌面與一句提示，30 秒開始。
            </p>

            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center lg:justify-start">
              <Link href="/tarot?spread=three" className="btn-primary cosmic-cta-primary w-full sm:w-auto">
                ✦ 免費抽三張牌
              </Link>
              <Link href="/astro-profile" className="btn-ghost w-full sm:w-auto">
                免費算四核心星座
              </Link>
            </div>
            <p className="mt-4 text-xs leading-6 text-moon/48">
              每天免費一次 · 抽完可存到{" "}
              <a href={lineAddFriendUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 transition hover:text-moon/75">
                LINE
              </a>
              {" "}· 想看完整結論，NT$49 解鎖約 300–500 字專屬解讀
            </p>

            {/* 今日宇宙訊息 */}
            <div className="glass-panel mx-auto mt-7 max-w-xl rounded-3xl px-5 py-4 text-left lg:mx-0">
              <p className="eyebrow">今日宇宙訊息</p>
              <p className="font-display mt-2 text-lg leading-8 text-moon">{todayMessage}</p>
            </div>
          </div>

          {/* 右：塔羅牌扇形視覺 */}
          <div className="relative mx-auto w-full max-w-[520px]">
            <div className="hero-fan" aria-hidden="true">
              <div className="hero-glow-ring" />
              <div className="hero-fan-card hero-fan-left">
                <Image src="/tarot-images/major-moon-cat.webp" alt="" width={228} height={342} />
              </div>
              <div className="hero-fan-card hero-fan-right">
                <Image src="/tarot-images/major-star-cat.webp" alt="" width={228} height={342} />
              </div>
              <div className="hero-fan-card hero-fan-mid">
                <Image src="/tarot-images/major-lovers-cat.webp" alt="戀人牌" width={228} height={342} priority />
              </div>
            </div>
            <div className="relative z-10 -mt-6 flex items-end justify-center gap-3">
              <Image
                src="/images/hero/main-cosmic-cat.webp"
                alt="宇宙占卜貓"
                width={150}
                height={100}
                className="cat-float w-[118px] drop-shadow-[0_10px_36px_rgba(109,77,242,0.55)] sm:w-[150px]"
              />
              <div className="glass-panel mb-2 rounded-2xl px-4 py-3 text-left">
                <p className="text-xs text-moon/55">過去 · 現在 · 未來</p>
                <p className="mt-0.5 text-sm font-semibold text-moon">三張牌，看完整脈絡</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 主題入口 ─────────────────────────────────────────────────── */}
      <section className="pb-10 sm:pb-14">
        <p className="eyebrow text-center sm:text-left">你想問哪一件事？</p>
        <h2 className="font-display mt-2 text-center text-2xl font-bold text-moon sm:text-left sm:text-3xl">
          從最困住你的問題開始
        </h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-3 sm:gap-4">
          {topics.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={`glass-panel group relative overflow-hidden rounded-[1.75rem] p-5 transition duration-300 hover:-translate-y-1.5 active:scale-[0.98] sm:p-6 ${t.ring}`}
            >
              <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${t.glow}`} />
              <div className="relative">
                <span className="text-2xl" aria-hidden="true">{t.icon}</span>
                <h3 className="font-display mt-3 text-xl font-bold text-moon">{t.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-moon/65">{t.desc}</p>
                <p className="mt-4 text-sm font-semibold text-gold">
                  免費抽牌 <span className="inline-block transition-transform group-hover:translate-x-1">→</span>
                </p>
              </div>
            </Link>
          ))}
        </div>

        {/* 快捷問題 chips */}
        <div className="mt-5 flex flex-wrap justify-center gap-2 sm:justify-start">
          {quickQuestions.map((item) => (
            <Link
              key={item.q}
              href={item.href}
              className="rounded-full border border-white/12 bg-white/[0.05] px-4 py-2.5 text-sm text-moon/80 backdrop-blur-sm transition hover:border-gold/50 hover:bg-gold/10 hover:text-moon active:scale-[0.97]"
            >
              {item.q}
            </Link>
          ))}
        </div>
      </section>

      {/* ── 免費 vs 完整解讀（價值對照） ─────────────────────────────── */}
      <section className="pb-10 sm:pb-14">
        <p className="eyebrow text-center">免費先看 · 想要答案再解鎖</p>
        <h2 className="font-display mt-2 text-center text-2xl font-bold text-moon sm:text-3xl">
          NT$49，買的是<span className="gold-text">明確的結論</span>
        </h2>

        <div className="mx-auto mt-7 grid max-w-4xl gap-4 md:grid-cols-2">
          {/* 免費 */}
          <div className="glass-panel rounded-[1.75rem] p-6 sm:p-7">
            <p className="text-sm font-bold tracking-widest text-lavender">免費版</p>
            <p className="font-display mt-2 text-3xl font-bold text-moon">NT$0</p>
            <ul className="mt-5 space-y-3 text-sm leading-6 text-moon/75">
              {["每日免費抽牌一次（單張或三張）", "看見牌面、正逆位與關鍵字", "宇宙給你的一句提示", "限動分享圖，存到 LINE 收藏"].map((x) => (
                <li key={x} className="flex gap-2.5">
                  <span className="mt-0.5 text-aurora">✓</span>
                  <span>{x}</span>
                </li>
              ))}
            </ul>
            <Link href="/tarot?spread=three" className="btn-ghost mt-7 w-full">
              先免費抽三張
            </Link>
          </div>

          {/* 付費 */}
          <div className="gold-panel paywall-card relative overflow-hidden rounded-[1.75rem] p-6 sm:p-7">
            <span className="absolute right-5 top-5 rounded-full bg-gradient-to-r from-[#f7d987] to-gold px-3 py-1 text-xs font-extrabold text-midnight">
              完整解讀
            </span>
            <p className="text-sm font-bold tracking-widest text-gold">完整版</p>
            <p className="font-display mt-2 text-3xl font-bold text-moon">
              NT$49 <span className="text-sm font-normal text-moon/55">/ 次，約 300–500 字</span>
            </p>
            <ul className="mt-5 space-y-3 text-sm leading-6 text-moon/85">
              {[
                "三牌綜合結論：明確答案，不模稜兩可",
                "核心原因與你最需要看清的盲點",
                "是否適合立刻行動的具體建議",
                "接下來 3～7 天的逐日提醒",
              ].map((x) => (
                <li key={x} className="flex gap-2.5">
                  <span className="mt-0.5 text-gold">✦</span>
                  <span>{x}</span>
                </li>
              ))}
            </ul>
            {/* 範例預覽：前段清晰、後段模糊 */}
            <div className="relative mt-5 overflow-hidden rounded-2xl border border-gold/25 bg-midnight/55 px-4 py-3">
              <p className="text-xs tracking-[0.18em] text-gold/80">完整解讀預覽 · 範例</p>
              <p className="mt-2 text-sm leading-7 text-moon/85">
                戀人牌出現在這個位置，代表你其實已經握有一個可行的起點，只是還沒決定先往哪裡用力……
              </p>
              <p aria-hidden="true" className="mt-1 select-none text-sm leading-7 text-moon/70 blur-[5px]">
                真正卡住你的不是機會不夠，而是你同時接了太多事。接下來三天，先放下其中一件，答案會自己浮現。
              </p>
            </div>
            <Link href="/tarot?spread=three" className="btn-primary mt-6 w-full">
              抽牌後解鎖完整解讀
            </Link>
            <p className="mt-3 text-center text-xs leading-5 text-moon/48">
              付款後立即查看 · 系統異常或重複扣款，24 小時內聯繫客服可補發或退款
            </p>
          </div>
        </div>
      </section>

      {/* ── 每日運勢 / 四核心 / 牌庫 ─────────────────────────────────── */}
      <section className="pb-10 sm:pb-14">
        <p className="eyebrow text-center sm:text-left">每天回來看看</p>
        <h2 className="font-display mt-2 text-center text-2xl font-bold text-moon sm:text-left sm:text-3xl">
          今日運勢與你的四核心星座
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FeatureCard
            gradient="from-lavender/50 to-nebula/30"
            title="今日星座運勢"
            description="查看你的星座今日愛情、工作、生活與心情提醒，讓宇宙幫你整理今天。"
            href="/daily"
            icon={
              <svg viewBox="0 0 22 22" className="h-5 w-5" fill="none" aria-hidden="true">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" stroke="#cbb8ff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            }
          />
          <FeatureCard
            gradient="from-gold/50 to-lavender/30"
            title="我的四核心星座"
            description="輸入出生資訊，看看你的核心個性、內在情感、外在氣質與感情吸引力。"
            href="/astro-profile"
            badge="太陽 × 月亮 × 上升 × 金星"
            icon={
              <svg viewBox="0 0 22 22" className="h-5 w-5" fill="none" aria-hidden="true">
                <circle cx="11" cy="11" r="4" stroke="#d8bd70" strokeWidth="1.6" />
                <path d="M11 2v2M11 18v2M2 11h2M18 11h2M4.93 4.93l1.41 1.41M15.66 15.66l1.41 1.41M4.93 17.07l1.41-1.41M15.66 6.34l1.41-1.41" stroke="#d8bd70" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            }
          />
          <FeatureCard
            gradient="from-aurora/40 to-nebula/25"
            title="塔羅牌庫"
            description="瀏覽 78 張塔羅牌的牌義、關鍵字與宇宙解讀，作為學習與參考。"
            href="/tarot-cards"
            icon={
              <svg viewBox="0 0 22 22" className="h-5 w-5" fill="none" aria-hidden="true">
                <rect x="4" y="2" width="14" height="18" rx="2.5" stroke="#d8bd70" strokeWidth="1.6" />
                <path d="M8 7h6M8 11h6M8 15h3" stroke="#d8bd70" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            }
          />
        </div>
      </section>

      {/* ── 內部連結 ─────────────────────────────────────────────────── */}
      <section className="pb-10 sm:pb-12">
        <h2 className="font-display mb-5 text-center text-xl font-bold text-moon sm:text-left">
          你可以從這裡開始
        </h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { href: "/tarot", label: "免費塔羅抽牌", desc: "每日免費抽牌看方向" },
            { href: "/tarot/love", label: "感情塔羅抽牌", desc: "為一段感情整理心情" },
            { href: "/tarot/work", label: "工作塔羅抽牌", desc: "面對職場選擇與卡關" },
            { href: "/tarot/money", label: "財運塔羅抽牌", desc: "覺察自己與金錢的關係" },
            { href: "/tarot/three-card", label: "三張牌占卜", desc: "用三張牌看整體脈絡" },
            { href: "/astro-profile", label: "四核心星座查詢", desc: "免費算太陽、月亮、上升與金星" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="glass-panel group flex items-center justify-between rounded-2xl px-5 py-4 text-left transition hover:-translate-y-0.5 hover:border-gold/45 active:scale-[0.98]"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-moon/92">{item.label}</span>
                <span className="mt-0.5 block text-xs text-moon/52">{item.desc}</span>
              </span>
              <span className="ml-3 shrink-0 text-gold/80 transition-transform group-hover:translate-x-1">→</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="pb-12">
        <p className="mx-auto max-w-3xl text-center text-xs leading-7 text-moon/45">
          宇宙偷偷話是一個免費塔羅抽牌與星座解析網站。你可以每天免費抽牌，查看感情、工作、財運、生活方向，也可以查看今日星座運勢與四核心星座解析。內容僅供娛樂與自我探索參考。
        </p>
      </section>
    </AppShell>
  );
}
