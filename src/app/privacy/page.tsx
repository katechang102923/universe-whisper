import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";

export const metadata: Metadata = {
  title: "隱私政策",
  description: "了解宇宙偷偷話可能收集的資料、使用目的與使用者權利。",
  alternates: { canonical: "/privacy" },
  openGraph: {
    images: [{ url: "/images/brand/og-cover.jpg", width: 1200, height: 630, alt: "宇宙偷偷話：深夜魔法小店櫥窗，星月、塔羅牌與封緘的信" }],
    title: "隱私政策 | 宇宙偷偷話 Universe Whisper",
    description: "了解宇宙偷偷話的資料收集、使用目的與使用者權利。",
  },
};

export default function PrivacyPage() {
  return (
    <AppShell>
      <section className="mx-auto w-full max-w-[1120px] py-5 sm:py-8">
        <PageNavActions className="mb-4" />
        <div className="grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
          <aside className="lg:sticky lg:top-24">
            <p className="eyebrow">宇宙偷偷話</p>
            <nav aria-label="客服與法律頁面" className="mt-3 flex flex-wrap gap-x-5 lg:flex-col lg:gap-y-1">
              {[
                { href: "/payment-info", label: "付款說明" },
                { href: "/terms", label: "服務條款" },
                { href: "/privacy", label: "隱私政策" },
                { href: "/disclaimer", label: "娛樂聲明" },
                { href: "/contact", label: "聯絡我們" },
              ].map((item) => (
                <Link key={item.href} href={item.href}
                  className="inline-flex min-h-[44px] items-center border-b border-[#c9a86a]/20 text-base text-[#f2ead8]/84 transition hover:text-[#dcc08d] lg:w-full">
                  {item.label}
                </Link>
              ))}
            </nav>
          </aside>
          <article className="paper-sheet legal-prose min-w-0">
          <p className="legal-eyebrow">資料與隱私</p>
          <h1 className="mt-3">隱私政策</h1>

          <h2>本網站可能收集的資料</h2>
          <ul>
            <li>・使用者輸入的問題內容</li>
            <li>・四核心星座查詢輸入的出生日期、出生時間與出生城市（用於計算太陽、月亮、上升與金星星座）</li>
            <li>・使用 LINE 收藏或登入時，LINE 提供的帳號識別碼與顯示名稱（用於把結果傳送到您的 LINE 官方帳號對話與日後查詢）</li>
            <li>・付款時填寫的 Email（用於寄送解讀結果與交易通知）及綠界回傳的交易編號與付款狀態（本站不儲存信用卡號）</li>
            <li>・瀏覽器識別碼與 Cookie</li>
            <li>・裝置與瀏覽器基本資訊</li>
          </ul>

          <h2>資料使用目的</h2>
          <ul>
            <li>・提供塔羅與每日運勢服務</li>
            <li>・防止濫用，維護服務品質</li>
            <li>・改善網站體驗</li>
            <li>・廣告與流量分析</li>
          </ul>

          <h2>外部服務說明</h2>
          <p>
            本網站可能使用必要的網站分析、廣告投放與訊息傳送服務，以提供更完整的使用體驗。這些服務可能依其自身隱私政策收集相關資料，建議您亦參閱各平台說明。
          </p>
          <ul>
            <li>・AI 解讀生成：完整解讀由 OpenAI 的 AI 服務依您輸入的問題、抽到的牌面與星座計算結果產生；傳送內容僅限產生解讀所需的問題與牌面／星座資訊。</li>
            <li>・金流：付款由綠界科技（ECPay）處理，信用卡資料直接輸入綠界頁面，本站不經手也不儲存卡號。</li>
            <li>・LINE：使用 LINE 收藏或登入時，資料傳送依 LINE 平台規範處理。</li>
            <li>・資料儲存：抽牌、訂單與解讀結果儲存於 Google Firebase（Firestore）雲端資料庫。</li>
          </ul>

          <h2>保存期限與刪除</h2>
          <p>
            抽牌問題、解讀結果、出生資料與訂單紀錄，於提供服務、客服處理與依法保存交易紀錄所需的期間內保存；通行碼與解鎖紀錄保存至其有效期限屆滿或完成客服處理為止。您可來信要求查詢、更正或刪除您的個人資料（例如出生資料、Email、LINE 識別碼與解讀紀錄），我們確認身分後會於合理期間內刪除或停止使用；依法須保存的交易紀錄，將於法定保存期間屆滿後刪除。
          </p>

          <h2>Cookie 與追蹤技術</h2>
          <p>
            本網站使用 Cookie 記錄您的偏好設定（例如上次選擇的星座）與基本使用狀態。您可透過瀏覽器設定管理或停用 Cookie，但部分功能可能因此受限。
          </p>

          <h2>資料保護與使用者權利</h2>
          <p>
            本網站不販售個人資料。您可就個人資料查詢、更正、刪除或停止使用等需求與我們聯絡；我們會在合理範圍內協助處理。
          </p>
          <p>
            如有任何隱私權問題，請聯絡：
            <a href="mailto:ciut0000@gmail.com">ciut0000@gmail.com</a>
          </p>
        </article>
        </div>
      </section>
    </AppShell>
  );
}
