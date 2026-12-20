import type { MetadataRoute } from "next";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://universe-whisper.vercel.app"
).replace(/\/+$/, "");

// 只列出實際存在的公開頁面（工具型頁面如 /tarot/lookup、/result 不列入）
const routes = [
  "", // 首頁
  "/tarot",
  "/tarot/love",
  "/tarot/work",
  "/tarot/money",
  "/tarot/three-card",
  "/astro-profile",
  "/astrology/four-core",
  "/daily",
  "/tarot-cards",
  "/terms",
  "/privacy",
  "/payment-info",
  "/contact",
  "/disclaimer",
];

export default function sitemap(): MetadataRoute.Sitemap {
  // 不填 lastModified：舊版每次請求都回「現在」，等於假造全站剛更新，
  // 搜尋引擎會忽略甚至降低 sitemap 可信度。無真實更新時間時省略。
  return routes.map((path) => ({
    url: `${SITE_URL}${path}`,
  }));
}
