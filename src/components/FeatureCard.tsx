import Link from "next/link";
import { type ReactNode } from "react";

interface FeatureCardProps {
  /** Tailwind gradient utility classes for the 4 px top accent bar, e.g. "from-lavender/40 to-nebula/24" */
  gradient: string;
  /** Small icon rendered inside the icon slot (16–20 px SVG recommended) */
  icon: ReactNode;
  title: string;
  description: string;
  href: string;
  /** Optional pill badge such as "免費" */
  badge?: string;
}

export function FeatureCard({ gradient, icon, title, description, href, badge }: FeatureCardProps) {
  return (
    <Link
      href={href}
      className="glass-panel group block h-full overflow-hidden rounded-[1.75rem] transition-all duration-300 hover:-translate-y-1.5 hover:border-gold/40 hover:shadow-[0_24px_64px_rgba(2,4,18,0.5),0_0_36px_rgba(216,189,112,0.16)] active:scale-[0.98]"
    >
      {/* Top gradient accent bar */}
      <div className={`h-1 bg-gradient-to-r ${gradient}`} />

      <div className="p-5 sm:p-6">
        {/* Icon container */}
        <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-gold/30 bg-gold/10 shadow-[0_10px_24px_rgba(4,7,26,0.2),0_0_20px_rgba(216,189,112,0.14)]">
          {icon}
        </div>

        {/* Title + optional badge */}
        <div className="flex items-center gap-2">
          <h3 className="font-display text-lg font-bold text-moon">{title}</h3>
          {badge ? (
            <span className="rounded-full border border-aurora/38 bg-aurora/12 px-2 py-0.5 text-xs text-aurora">
              {badge}
            </span>
          ) : null}
        </div>

        {/* Description */}
        <p className="mt-1.5 text-sm leading-6 text-moon/60">{description}</p>

        {/* Animated arrow CTA */}
        <div className="mt-4 flex items-center gap-1 text-xs text-lavender/60 transition-colors group-hover:text-lavender">
          <span>前往</span>
          <span className="transition-transform group-hover:translate-x-1">→</span>
        </div>
      </div>
    </Link>
  );
}
