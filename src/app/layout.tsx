import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://universe-whisper.vercel.app"
).replace(/\/+$/, "");

// 全站預設分享圖（1200×630，由首頁主視覺裁切）：各頁未自訂 OG 圖時繼承，
// 避免 Threads/IG/LINE 分享只有文字、沒有圖。
const OG_IMAGE = {
  url: "/images/brand/og-cover.jpg",
  width: 1200,
  height: 630,
  alt: "宇宙偷偷話：深夜魔法小店櫥窗，星月、塔羅牌與封緘的信",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "宇宙偷偷話 Universe Whisper",
    template: "%s | 宇宙偷偷話 Universe Whisper",
  },
  description: "療癒系星座、塔羅牌與宇宙訊息網站，陪你以溫柔方式探索內在感受。",
  openGraph: {
    siteName: "宇宙偷偷話 Universe Whisper",
    title: "宇宙偷偷話 Universe Whisper",
    description: "療癒系星座、塔羅牌與宇宙訊息網站，陪你以溫柔方式探索內在感受。",
    url: `${SITE_URL}/`,
    type: "website",
    locale: "zh_TW",
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "宇宙偷偷話 Universe Whisper",
    description: "療癒系星座、塔羅牌與宇宙訊息網站，陪你以溫柔方式探索內在感受。",
    images: [OG_IMAGE.url],
  },
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant">
      <body>
        {/* GA4 預留：未設定 NEXT_PUBLIC_GA_MEASUREMENT_ID 時不載入任何 script */}
        <GoogleAnalytics />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
