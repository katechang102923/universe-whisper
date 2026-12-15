import Link from "next/link";
import { type ReactNode } from "react";

interface FeatureCardProps {
  /**
   * @deprecated 舊版漸層色條參數。品牌規範已改為平坦深夜藍＋古金細線，
   * 此參數保留相容但不再使用。
   */
  gradient?: string;
  icon: ReactNode;
  title: string;
  description: string;
  href: string;
  badge?: string;
}

export function FeatureCard({ icon, title, description, href, badge }: FeatureCardProps) {
  return (
    <Link
      href={href}
      className="glass-panel group block h-full rounded-md transition-colors duration-200 hover:border-[#c9a86a]/55 active:scale-[0.99]"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-md border border-[#c9a86a]/40 bg-[#151b36] text-[#dcc08d]">
          {icon}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-display text-lg font-semibold text-[#f2ead8]">{title}</h3>
          {badge ? <span className="chip">{badge}</span> : null}
        </div>
        <p className="mt-1.5 text-sm leading-7 text-[#f2ead8]/80">{description}</p>
        <div className="mt-4 flex min-h-[44px] items-center gap-1 text-sm font-semibold text-[#dcc08d]">
          <span>前往</span>
          <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">→</span>
        </div>
      </div>
    </Link>
  );
}
