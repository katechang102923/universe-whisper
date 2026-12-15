import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";

export const metadata: Metadata = {
  title: "隱私政策",
  description: "了解宇宙偷偷話可能收集的資料、使用目的與使用者權利。",
  alternates: { canonical: "/privacy" },
  openGraph: {
    title: "隱私政策 | 宇宙偷偷話 Universe Whisper",
    description: "了解宇宙偷偷話的資料收集、使用目的與使用者權利。",
  },
};

export default function PrivacyPage() {
  return (
    <AppShell>
      <section className="mx-auto w-full max-w-[1120px] py-5 sm:py-8">
        <PageNavActions className="mb-4" />
        <div className="grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
          <aside className="lg:sticky lg:top-24">
            <p className="eyebrow">宇宙偷偷話</p>
            <nav aria-label="客服與法律頁面" className="mt-3 flex flex-wrap gap-x-5 lg:flex-col lg:gap-y-1">
              {[
                { href: "/payment-info", label: "付款說明" },
                { href: "/terms", label: "服務條款" },
                { href: "/privacy", label: "隱私政策" },
                { href: "/disclaimer", label: "娛樂聲明" },
                { href: "/contact", label: "聯絡我們" },
              ].map((item) => (
                <Link key={item.href} href={item.href}
                  className="inline-flex min-h-[44px] items-center border-b border-[#c9a86a]/20 text-base text-[#f2ead8]/84 transition hover:text-[#dcc08d] lg:w-full">
                  {item.label}
                </Link>
              ))}
            </nav>
          </aside>
          <article className="paper-sheet legal-prose min-w-0">
          <p className="legal-eyebrow">資料與隱私</p>
          <h1 className="mt-3">隱私政策</h1>

          <h2>本網站可能收集的資料</h2>
          <ul>
            <li>・使用者輸入的問題內容</li>
            <li>・瀏覽器識別碼與 Cookie</li>
            <li>・裝置與瀏覽器基本資訊</li>
          </ul>

          <h2>資料使用目的</h2>
          <ul>
            <li>・提供塔羅與每日運勢服務</li>
            <li>・防止濫用，維護服務品質</li>
            <li>・改善網站體驗</li>
            <li>・廣告與流量分析</li>
          </ul>

          <h2>外部服務說明</h2>
          <p>
            本網站可能使用必要的網站分析、廣告投放與訊息傳送服務，以提供更完整的使用體驗。這些服務可能依其自身隱私政策收集相關資料，建議您亦參閱各平台說明。
          </p>

          <h2>Cookie 與追蹤技術</h2>
          <p>
            本網站使用 Cookie 記錄您的偏好設定（例如上次選擇的星座）與基本使用狀態。您可透過瀏覽器設定管理或停用 Cookie，但部分功能可能因此受限。
          </p>

          <h2>資料保護與使用者權利</h2>
          <p>
            本網站不販售個人資料。您可就個人資料查詢、更正、刪除或停止使用等需求與我們聯絡；我們會在合理範圍內協助處理。
          </p>
          <p>
            如有任何隱私權問題，請聯絡：
            <a href="mailto:ciut0000@gmail.com">ciut0000@gmail.com</a>
          </p>
        </article>
        </div>
      </section>
    </AppShell>
  );
}
