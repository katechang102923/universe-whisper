import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";

export const metadata: Metadata = {
  title: "娛樂聲明",
  description: "宇宙偷偷話內容僅供娛樂、自我探索與心靈陪伴參考，不構成專業建議。",
  alternates: { canonical: "/disclaimer" },
  openGraph: {
    images: [{ url: "/images/brand/og-cover.jpg", width: 1200, height: 630, alt: "宇宙偷偷話：深夜魔法小店櫥窗，星月、塔羅牌與封緘的信" }],
    title: "娛樂聲明 | 宇宙偷偷話 Universe Whisper",
    description: "宇宙偷偷話內容僅供娛樂、自我探索與心靈陪伴參考，不構成專業建議。",
  },
};

const statements = [
  "本網站內容僅供娛樂、自我探索與心靈陪伴參考。",
  "本網站內容不構成醫療、法律、投資、財務、心理治療或其他專業建議。",
  "若涉及健康、法律、財務、投資、心理狀態或其他重大決策，請尋求合格專業人士協助。",
  "本站不保證塔羅、星座或其他解讀結果準確、完整或一定發生。",
];

export default function DisclaimerPage() {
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
          <p className="legal-eyebrow">閱讀前請先知道</p>
          <h1 className="mt-3">娛樂聲明</h1>
          <p>
            Universe Whisper 宇宙偷偷話希望提供溫柔、有趣的文字陪伴。請將網站內容視為自我探索與娛樂參考，而不是替代專業判斷。
          </p>
          <ul>
            {statements.map((item) => (
              <li key={item} className="border-t border-[#8a6d3c]/35 py-3">・{item}</li>
            ))}
          </ul>
        </article>
        </div>
      </section>
    </AppShell>
  );
}
