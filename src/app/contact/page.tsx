import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";

export const metadata: Metadata = {
  title: "聯絡我們",
  description: "如有合作、隱私權或服務相關需求，歡迎聯絡宇宙偷偷話 Universe Whisper。",
  alternates: { canonical: "/contact" },
  openGraph: {
    images: [{ url: "/images/brand/og-cover.jpg", width: 1200, height: 630, alt: "宇宙偷偷話：深夜魔法小店櫥窗，星月、塔羅牌與封緘的信" }],
    title: "聯絡我們 | 宇宙偷偷話 Universe Whisper",
    description: "宇宙偷偷話 Universe Whisper 聯絡資訊。",
  },
};

export default function ContactPage() {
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
          <p className="legal-eyebrow">客服與合作</p>
          <h1 className="mt-3">聯絡我們</h1>
          <p>宇宙偷偷話 Universe Whisper</p>
          <p>如有任何問題、合作、隱私權或服務相關需求，請聯絡：</p>
          <p>
            <a href="mailto:ciut0000@gmail.com" className="text-lg font-semibold">
              ciut0000@gmail.com
            </a>
          </p>

          <h2>付款或通行碼問題</h2>
          <p>
            若是付款成功但未解鎖、通行碼無法使用或重複扣款等問題，來信時請附上訂單編號、交易時間、付款金額、使用裝置與問題描述，方便客服對照交易紀錄協助處理。相關規則請先參閱
            <Link href="/payment-info">付款說明</Link>
            與
            <Link href="/terms#refund-policy">退款政策</Link>
            。
          </p>

          <div className="mt-8">
            <Link href="/" className="btn-primary">
              返回首頁
            </Link>
          </div>
        </article>
        </div>
      </section>
    </AppShell>
  );
}
