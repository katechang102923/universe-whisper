import Image from "next/image";
import Link from "next/link";
import { AdminFooterLink } from "@/components/AdminFooterLink";
import { SiteNav } from "@/components/SiteNav";
import { TrafficAnalyticsTracker } from "@/components/TrafficAnalyticsTracker";

// Footer 連結分兩組精簡呈現：SEO 占卜入口／法律與客服說明（勿刪，SEO 與合規需要）
const footerServiceLinks = [
  { href: "/tarot", label: "免費塔羅抽牌" },
  { href: "/tarot/love", label: "感情塔羅" },
  { href: "/tarot/work", label: "工作塔羅" },
  { href: "/tarot?topic=life", label: "生活塔羅" },
  { href: "/tarot/money", label: "財運塔羅" },
  { href: "/tarot/three-card", label: "三張牌占卜" },
  { href: "/daily", label: "今日星座運勢" },
  { href: "/astro-profile", label: "四核心星座" },
  { href: "/tarot-cards", label: "塔羅牌介紹" },
];

const footerLegalLinks = [
  { href: "/payment-info", label: "付款說明" },
  { href: "/privacy", label: "隱私政策" },
  { href: "/terms", label: "服務條款" },
  { href: "/terms#refund-policy", label: "退款政策" },
  { href: "/contact", label: "聯絡我們" },
  { href: "/disclaimer", label: "娛樂聲明" },
  { href: "/redeem/check", label: "通行碼查詢" },
  { href: "https://www.threads.com/@universewhisper.tw", label: "Threads" },
  { href: "https://www.instagram.com/universewhisper.tw/", label: "Instagram" },
];

export function AppShell({
  children,
  adminMode = false,
}: {
  children: React.ReactNode;
  adminMode?: boolean;
}) {
  return (
    <main className={`star-field min-h-screen overflow-hidden ${adminMode ? "admin-shell" : ""}`}>
      <TrafficAnalyticsTracker />
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1180px] flex-col px-5 pb-4 pt-0 sm:px-6 sm:py-4 lg:px-8">
        <header className="sticky top-0 z-30 -mx-5 border-b border-[#c9a86a]/22 bg-[#0d1226]/95 px-5 py-2.5 sm:-mx-6 sm:px-6 sm:py-3.5 lg:-mx-8 lg:px-8">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="flex min-h-[44px] shrink-0 items-center gap-2.5 text-[#f2ead8]" aria-label="宇宙偷偷話首頁">
              <Image src="/images/brand/logo-mark.webp" alt="" width={600} height={600} className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[#c9a86a]/60 sm:h-10 sm:w-10" />
              <span className="font-display text-base font-semibold tracking-[0.18em] sm:text-xl">宇宙偷偷話</span>
            </Link>
            <SiteNav />
          </div>
        </header>
        {children}
        <footer className={`mt-auto border-t border-[#c9a86a]/22 text-sm leading-7 text-[#f2ead8]/80 ${adminMode ? "py-4" : "py-8"}`}>
          {adminMode ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#f2ead8]/75">
              <span>宇宙偷偷話 · 後台管理</span>
              <nav className="flex items-center gap-4" aria-label="後台頁尾導覽">
                <Link href="/" className="inline-flex min-h-[44px] items-center transition hover:text-[#f2ead8]">回到前台</Link>
                <AdminFooterLink />
              </nav>
            </div>
          ) : (
            <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
              <div>
                <p className="flex items-center gap-2.5">
                  <Image src="/images/brand/logo-mark.webp" alt="" width={600} height={600} className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[#c9a86a]/40" />
                  <span className="font-display font-semibold tracking-[0.18em] text-[#f2ead8]">宇宙偷偷話</span>
                </p>
                <p className="font-display mt-3 text-sm text-[#dcc08d]">
                  有些心事，說不出口——那就交給今晚的星星吧。
                </p>
                <p className="mt-3 max-w-2xl leading-7">
                  內容僅供娛樂、自我探索與心靈陪伴參考，不構成醫療、法律、投資、財務或心理治療等專業建議。
                </p>
                <p className="mt-2 text-[#f2ead8]/80">
                  客服信箱：{" "}
                  <a href="mailto:ciut0000@gmail.com" className="inline-flex min-h-[44px] items-center underline underline-offset-2 transition hover:text-[#f2ead8]">
                    ciut0000@gmail.com
                  </a>
                </p>
              </div>
              <div className="flex flex-col gap-4">
                <nav className="flex flex-wrap gap-x-5 gap-y-1 md:max-w-md md:justify-end" aria-label="占卜服務">
                  {footerServiceLinks.map((item) => (
                    <Link key={item.href} href={item.href} className="inline-flex min-h-[44px] items-center transition hover:text-[#f2ead8]">
                      {item.label}
                    </Link>
                  ))}
                </nav>
                <nav className="flex flex-wrap gap-x-5 gap-y-1 border-t border-[#c9a86a]/15 pt-2 md:max-w-md md:justify-end" aria-label="法律與客服說明">
                  {footerLegalLinks.map((item) => (
                    <Link key={item.href} href={item.href} className="inline-flex min-h-[44px] items-center transition hover:text-[#f2ead8]">
                      {item.label}
                    </Link>
                  ))}
                </nav>
                <div className="flex md:justify-end">
                  <AdminFooterLink />
                </div>
              </div>
            </div>
          )}
        </footer>
      </div>
    </main>
  );
}
