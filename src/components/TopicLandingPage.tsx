import Image from "next/image";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";

/**
 * 公開 SEO 主題頁的共用版型。
 * 用於 /tarot/love、/tarot/work、/tarot/money、/tarot/three-card、/astrology/four-core 等
 * 主題說明頁：操作入口（CTA）在首屏，SEO 文章精簡放在操作區下方。
 *
 * 純展示用途，不含抽牌 / 星座計算 / 金流邏輯。
 */
export function TopicLandingPage({
  eyebrow,
  title,
  intro,
  sections,
  ctaHref,
  ctaLabel,
  note,
  relatedLinks,
  imageSrc,
  imageAlt,
  ruleNote,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  sections: { heading: string; body: string }[];
  ctaHref: string;
  ctaLabel: string;
  note?: string;
  relatedLinks?: { href: string; label: string }[];
  /** 主題手繪插畫（public/images/brand/），操作入口旁展示 */
  imageSrc?: string;
  imageAlt?: string;
  /** 免費 / 付費規則說明（塔羅主題頁用） */
  ruleNote?: string;
}) {
  return (
    <AppShell>
      <section className="mx-auto w-full max-w-[1180px] py-5 sm:py-8">
        <PageNavActions className="mb-4" />

        {/* 首屏：標題、說明與操作入口；插畫在右側（手機在入口下方） */}
        <div
          className={`grid items-center gap-6 ${
            imageSrc ? "lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-14" : ""
          }`}
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-[0.18em] text-[#dcc08d]">{eyebrow}</p>
            <h1 className="font-display mt-2 text-3xl font-semibold leading-tight text-[#f2ead8] sm:text-[2.75rem]">
              {title}
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-9 text-[#f2ead8]/88">{intro}</p>

            <div className="mt-6">
              <Link href={ctaHref} className="btn-primary w-full sm:w-auto">
                {ctaLabel}
              </Link>
              {(ruleNote || note) ? (
                <div className="mt-5 max-w-xl border-l-2 border-[#c9a86a]/50 pl-4">
                  {ruleNote ? <p className="text-base leading-7 text-[#f2ead8]/86">{ruleNote}</p> : null}
                  {note ? <p className="mt-1 text-base leading-7 text-[#f2ead8]/78">{note}</p> : null}
                </div>
              ) : null}
            </div>
          </div>

          {imageSrc ? (
            <figure className="mx-auto w-full max-w-[420px] lg:max-w-none">
              <Image
                src={imageSrc}
                alt={imageAlt ?? ""}
                width={640}
                height={1088}
                className="hero-blend block h-52 w-full object-cover object-top sm:h-72 lg:h-[520px]"
                priority
              />
            </figure>
          ) : null}
        </div>

        {/* SEO 文章：精簡放在操作區下方 */}
        <div className="book-section mt-10">
          <div className="grid gap-x-12 gap-y-8 sm:grid-cols-2">
            {sections.map((s, i) => (
              <article key={s.heading} className="min-w-0 border-t border-[#c9a86a]/25 pt-4">
                <p className="font-display text-sm tracking-[0.2em] text-[#dcc08d]" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </p>
                <h2 className="font-display mt-1 text-xl font-semibold text-[#f2ead8]">{s.heading}</h2>
                <p className="mt-2 text-base leading-8 text-[#f2ead8]/84">{s.body}</p>
              </article>
            ))}
          </div>

          <div className="mt-8">
            <Link href={ctaHref} className="btn-ghost w-full sm:w-auto">
              {ctaLabel}
            </Link>
          </div>

          {relatedLinks && relatedLinks.length > 0 ? (
            <nav aria-label="延伸閱讀" className="mt-8 border-t border-[#c9a86a]/25 pt-5">
              <p className="font-display text-base font-semibold text-[#f2ead8]">延伸閱讀</p>
              <div className="mt-2 flex flex-wrap gap-x-6">
                {relatedLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="inline-flex min-h-[44px] items-center text-base text-[#dcc08d] underline decoration-[#c9a86a]/60 underline-offset-4 transition hover:text-moon"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            </nav>
          ) : null}
        </div>
      </section>
    </AppShell>
  );
}
