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
      <section className="mx-auto w-full max-w-5xl py-5 sm:py-8">
        <PageNavActions className="mb-4" />

        {/* 首屏：標題、說明與操作入口；插畫在右側（手機在入口下方） */}
        <div
          className={`grid items-center gap-6 ${
            imageSrc ? "lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10" : ""
          }`}
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-[0.18em] text-[#dcc08d]">{eyebrow}</p>
            <h1 className="font-display mt-2 text-3xl font-bold leading-tight text-moon sm:text-4xl">
              {title}
            </h1>
            <p className="mt-4 text-lg leading-8 text-moon/85">{intro}</p>

            <div className="mt-6">
              <Link href={ctaHref} className="btn-primary w-full sm:w-auto">
                {ctaLabel}
              </Link>
              {ruleNote ? (
                <p className="mt-3 text-base leading-7 text-moon/75">{ruleNote}</p>
              ) : null}
              {note ? <p className="mt-2 text-base leading-7 text-moon/75">{note}</p> : null}
            </div>
          </div>

          {imageSrc ? (
            <figure className="plate-frame mx-auto w-full max-w-[420px] rounded-[6px] p-2 lg:max-w-none">
              <Image
                src={imageSrc}
                alt={imageAlt ?? ""}
                width={640}
                height={1088}
                className="block h-60 w-full rounded-[4px] object-cover object-top sm:h-80 lg:h-[480px]"
                priority
              />
            </figure>
          ) : null}
        </div>

        {/* SEO 文章：精簡放在操作區下方 */}
        <div className="book-section mt-10">
          <div className="grid gap-8 sm:grid-cols-2">
            {sections.map((s) => (
              <article key={s.heading} className="min-w-0">
                <h2 className="font-display text-xl font-bold text-moon">{s.heading}</h2>
                <p className="mt-2 text-base leading-8 text-moon/80">{s.body}</p>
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
              <p className="text-base font-semibold text-moon">延伸閱讀</p>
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
