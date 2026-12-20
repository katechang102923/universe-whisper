/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // 牌圖／插畫皆為 public 靜態檔，內容不常變：拉長最佳化快取，
    // 避免 CDN 反覆重新轉檔。換圖時請改檔名或等快取到期（7 天）。
    minimumCacheTTL: 604800,
    formats: ["image/webp"],
  },
  async redirects() {
    // 舊網址（後台頁面分類仍保留這些路徑，代表歷史上曾存在／被連結）：
    // 永久導向對應新頁，避免舊連結與搜尋索引落入 404。
    return [
      { source: "/single", destination: "/tarot", permanent: true },
      { source: "/three-card", destination: "/tarot/three-card", permanent: true },
      { source: "/triple-zodiac", destination: "/astro-profile", permanent: true },
      { source: "/zodiac-report", destination: "/astro-profile", permanent: true },
      { source: "/daily-zodiac", destination: "/daily", permanent: true },
      { source: "/daily-horoscope", destination: "/daily", permanent: true },
      { source: "/horoscope", destination: "/daily", permanent: true },
    ];
  },
};

export default nextConfig;
