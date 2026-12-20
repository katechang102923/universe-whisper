import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { LINE_RESULTS_COLLECTION, type LineResultData } from "@/lib/lineResults";
import { normalizePlainText } from "@/lib/textUtils";
import ShareResultClient from "./ShareResultClient";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function getShareResult(resultId: string): Promise<(LineResultData & { id: string }) | null> {
  try {
    const db = getAdminDb();
    const snap = await db.collection(LINE_RESULTS_COLLECTION).doc(resultId).get();
    if (!snap.exists) return null;
    return { id: resultId, ...(snap.data() as LineResultData) };
  } catch {
    return null;
  }
}

function buildCardTitle(result: LineResultData): string {
  if (!result.cards.length) return "宇宙偷偷話・塔羅解讀";
  const names = result.cards
    .map((c) => {
      const name = c.nameZh ?? c.name ?? "塔羅牌";
      const ori = c.orientationLabel ? `（${c.orientationLabel}）` : "";
      return `${name}${ori}`;
    })
    .join("、");
  return `我抽到了：${names}`;
}

function cleanText(text: string, maxLen: number): string {
  return text
    .replace(/\*\*/g, "")
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
    .trim()
    .slice(0, maxLen);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ resultId: string }>;
}): Promise<Metadata> {
  const { resultId } = await params;
  const result = await getShareResult(resultId);

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://universe-whisper.vercel.app"
  ).replace(/\/$/, "");
  const shareUrl = `${siteUrl}/share/${resultId}`;
  const ogImage = `${siteUrl}/images/hero/main-cosmic-cat.webp`;

  if (!result) {
    return {
      title: "宇宙偷偷話",
      description: "每日塔羅・星座運勢・宇宙給你的訊息",
      openGraph: {
        title: "宇宙偷偷話",
        description: "每日塔羅・星座運勢・宇宙給你的訊息",
        url: siteUrl,
        type: "website",
        images: [{ url: ogImage, width: 1536, height: 1024 }],
      },
    };
  }

  const title = buildCardTitle(result);
  // 分享預覽不放私人問題；未解鎖時也不把完整解讀放進 metadata。
  const rawDesc =
    result.shortText ||
    (result.unlocked ? result.fullText : "") ||
    "宇宙給你的訊息，點開看這次抽到的牌。";
  const description = cleanText(rawDesc, 120);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: shareUrl,
      type: "website",
      siteName: "宇宙偷偷話",
      images: [{ url: ogImage, width: 1536, height: 1024 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function ShareResultPage({
  params,
}: {
  params: Promise<{ resultId: string }>;
}) {
  const { resultId } = await params;
  const result = await getShareResult(resultId);

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://universe-whisper.vercel.app"
  ).replace(/\/$/, "");

  if (!result) {
    return (
      <AppShell>
        <section className="mx-auto w-full max-w-[880px] py-14 text-center">
          <p className="state-empty">找不到這次的宇宙訊息，可能已過期或連結不完整。</p>
          <Link href="/tarot" className="btn-primary mt-6">
            重新抽牌
          </Link>
        </section>
      </AppShell>
    );
  }

  const cardLine = result.cards
    .map((c) => {
      const pos = c.position ? `${c.position}・` : "";
      const name = c.nameZh ?? c.name ?? "塔羅牌";
      const ori = c.orientationLabel ? `（${c.orientationLabel}）` : "";
      return `${pos}${name}${ori}`;
    })
    .join("　");

  // shortText 顯示摘要，fullText 只在 unlocked===true 時完整顯示
  const summaryText = cleanText(result.shortText || "", 400);
  const initialUnlocked = result.unlocked === true;
  // 只有已解鎖才把 fullText 傳給 client，避免在 HTML 中暴露未解鎖內容
  const initialFullText =
    initialUnlocked && typeof result.fullText === "string"
      ? normalizePlainText(result.fullText.replace(/\*\*/g, ""))
      : "";

  return (
    <AppShell>
      <section className="mx-auto w-full max-w-[1120px] py-5 sm:py-8">
        <PageNavActions className="mb-4" />
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md border border-[#c9a86a]/40">
            <Image
              src="/images/hero/main-cosmic-cat.webp"
              alt="宇宙偷偷話"
              fill
              sizes="40px"
              className="object-cover"
            />
          </div>
          <p className="eyebrow">宇宙偷偷話・塔羅解讀</p>
        </div>

        <h1 className="font-display mt-4 break-words text-3xl font-semibold leading-snug text-[#f2ead8] sm:text-4xl">
          {buildCardTitle(result)}
        </h1>

        <p className="mt-3 max-w-2xl text-base leading-8 text-[#f2ead8]/80">
          這是分享頁，只顯示抽到的牌與解讀摘要，不會顯示抽牌時輸入的私人問題。
        </p>

        {/* Cards */}
        {cardLine ? (
          <p className="mt-4 border-y border-[#c9a86a]/30 py-3 text-base leading-8 tracking-[0.06em] text-[#dcc08d]">
            <span className="break-words">{cardLine}</span>
          </p>
        ) : null}

        {/* 摘要（free summary） */}
        {summaryText ? (
          <div className="letter-paper mt-6 max-w-[880px]">
            <p className="letter-eyebrow">宇宙給你的訊息</p>
            <p className="letter-body share-text mt-3">{summaryText}</p>
          </div>
        ) : null}

        {/* 完整解讀 + 通行碼解鎖 + Email 寄送（Client 元件管理狀態） */}
        <ShareResultClient
          resultId={resultId}
          initialUnlocked={initialUnlocked}
          initialFullText={initialFullText}
        />

        {/* CTA */}
        <div className="mt-8 flex flex-wrap gap-3 border-t border-[#c9a86a]/25 pt-6">
          <Link
            href="/tarot"
            className="btn-primary"
          >
            我也想抽一張牌
          </Link>
          <Link
            href="/daily"
            className="btn-secondary"
          >
            看每日星座運勢
          </Link>
          <Link
            href="/tarot/lookup"
            className="btn-secondary"
          >
            查詢驗證碼結果
          </Link>
        </div>

        {/* Site branding */}
        <p className="mt-8 break-all text-sm tracking-[0.12em] text-[#f2ead8]/70">
          {siteUrl.replace(/^https?:\/\//, "")}
        </p>
      </section>
    </AppShell>
  );
}
