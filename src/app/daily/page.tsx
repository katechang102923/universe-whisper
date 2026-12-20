import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";
import { DailyFortuneClient } from "./DailyFortuneClient";
import "./brand-scope.css";

export const metadata: Metadata = {
  title: "今日星座運勢",
  description: "選擇你的星座，查看今日愛情、工作、財運、人際運勢，每天一組全新預測。",
  alternates: { canonical: "/daily" },
  openGraph: {
    images: [{ url: "/images/brand/og-cover.jpg", width: 1200, height: 630, alt: "宇宙偷偷話：深夜魔法小店櫥窗，星月、塔羅牌與封緘的信" }],
    title: "今日星座運勢 | 宇宙偷偷話 Universe Whisper",
    description: "選擇你的星座，查看今日愛情、工作、財運、人際運勢，每天一組全新預測。",
  },
};

/**
 * DailyFortuneClient owns all layout (title, 12-sign grid, fortune detail).
 * This server component just provides the AppShell wrapper and section.
 */
export default function DailyPage() {
  return (
    <AppShell>
      <section className="uw-scope mx-auto w-full max-w-[1180px] py-5 sm:py-8">
        <PageNavActions className="mb-4" />
        <DailyFortuneClient />
      </section>
    </AppShell>
  );
}
