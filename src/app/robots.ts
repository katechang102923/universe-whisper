import type { MetadataRoute } from "next";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://universe-whisper.vercel.app"
).replace(/\/+$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // 後台、API 與工具型頁面不需索引（/share/ 不擋：社群預覽爬蟲
      // 需要抓取 OG metadata，擋掉會讓分享預覽失效）
      disallow: [
        "/admin",
        "/api/",
        "/result",
        "/redeem",
        "/payment/",
        "/line/connect",
        "/tarot/lookup",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
