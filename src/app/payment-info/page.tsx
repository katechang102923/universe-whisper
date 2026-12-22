import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";
import { REFUND_SUMMARY } from "@/lib/refundCopy";

export const metadata: Metadata = {
  title: "付款說明 | Universe Whisper 宇宙塔羅",
  description: "Universe Whisper 宇宙塔羅解讀服務付款方案、交付方式、系統異常與客服資訊。",
  alternates: { canonical: "/payment-info" },
  openGraph: {
    images: [{ url: "/images/brand/og-cover.jpg", width: 1200, height: 630, alt: "宇宙偷偷話：深夜魔法小店櫥窗，星月、塔羅牌與封緘的信" }],
    title: "付款說明 | Universe Whisper 宇宙偷偷話",
    description: "Universe Whisper 宇宙塔羅解讀服務付款方案、交付方式、系統異常與客服資訊。",
  },
};

export default function PaymentInfoPage() {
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
          <p className="legal-eyebrow">付款與交付</p>
          <h1 className="mt-3">付款說明</h1>

          <h2>Universe Whisper｜宇宙塔羅解讀服務</h2>
          <h3>商品名稱</h3>
          <p>Universe Whisper｜宇宙塔羅解讀服務</p>

          <h3>服務內容</h3>
          <p>
            使用者完成塔羅抽牌後，系統將依照使用者選擇的牌陣、問題內容與抽到的牌，產生個人化塔羅文字解讀。
          </p>

          <h3>免費、付費次數與深度解讀的差別</h3>
          <p>
            每日免費抽牌提供牌面與基礎／摘要解讀；付費解鎖的是該次抽牌的完整／深度解讀。購買次數方案後會取得一組宇宙通行碼，每成功解鎖一次完整解讀扣除 1 次；單次付款解鎖本次結果時，付款成功後系統會自動回到結果頁解鎖，不必另外輸入通行碼，通行碼是備援保存方式。
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="plan-table">
              <thead>
                <tr>
                  <th scope="col">方案</th>
                  <th scope="col">價格</th>
                  <th scope="col">權益</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>每日免費抽牌</td>
                  <td className="price">免費</td>
                  <td>每日 1 次，查看牌面與基礎／摘要解讀</td>
                </tr>
                <tr>
                  <td>單次加抽／解鎖</td>
                  <td className="price">NT$49／次</td>
                  <td>解鎖 1 次完整／深度解讀；付款成功後自動解鎖本次結果</td>
                </tr>
                <tr>
                  <td>兌換碼 5 次方案</td>
                  <td className="price">NT$220</td>
                  <td>宇宙通行碼共 5 次，每解鎖 1 次完整解讀扣除 1 次</td>
                </tr>
                <tr>
                  <td>四核心星座完整解析</td>
                  <td className="price">NT$149</td>
                  <td>解鎖該次四核心星座（太陽、月亮、上升、金星）完整解析，含內在人格、感情與人際、工作與生活等章節；付款成功後自動解鎖</td>
                </tr>
                <tr>
                  <td>兌換碼 10 次方案</td>
                  <td className="price">NT$350</td>
                  <td>宇宙通行碼共 10 次，每解鎖 1 次完整解讀扣除 1 次</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            宇宙通行碼購買後 60 天內使用完畢，不綁帳號，可自行使用，也可分享給朋友共同使用；次數用完或逾期後即失效。剩餘次數與到期日可在
            <Link href="/redeem/check">查詢次數頁</Link>
            查看。
          </p>
          <p>
            注意：塔羅宇宙通行碼與四核心專用序號（AP- 開頭）是兩種不同的碼。四核心專用序號僅用於四核心完整解析，單次使用、核發後 30 天內有效，綁定該次解鎖、不可共用；塔羅通行碼則可分享次數、60 天內有效。兩者不能互相兌換。
          </p>

          <h3>四核心星座完整解析（NT$149）</h3>
          <p>
            四核心星座可免費查看太陽、月亮、上升與金星的基礎結果；付費 NT$149 解鎖該次完整解析，內容包含四核心交叉整合、內在人格、感情與人際、工作與生活、給自己的提醒等章節（行星深度分析依出生時間資料完整度提供）。付款成功後於結果頁自動解鎖，也可依頁面功能以 LINE 或 Email 保存。完整解析保存在該裝置瀏覽器 30 天，重新整理可自動恢復；清除瀏覽器資料或更換裝置後，請聯繫客服信箱 ciut0000@gmail.com，提供訂單編號、付款 Email 與序號後四碼，經核對訂單後免費補發序號恢復，不需再次付費。系統異常、重複扣款或付款成功但未解鎖的處理方式與塔羅商品相同，依下方系統異常與退款政策辦理。
          </p>

          <h3>交付方式</h3>
          <p>
            付款成功、使用兌換碼或完成頁面指定流程後，解讀內容將於網站結果頁顯示。使用者也可依頁面提供的功能，將本次結果傳送至 LINE 官方帳號或 Email 收藏。
          </p>
          <p>
            若付款後頁面尚未自動解鎖，請先不要重複付款：可回到付款結果頁按「重新同步付款狀態」，或使用付款成功後取得的通行碼在結果頁手動解鎖。同步或解鎖失敗時，請保留訂單編號再聯繫客服。
          </p>

          <h3>退款摘要</h3>
          <p>{REFUND_SUMMARY}</p>

          <h3>系統異常</h3>
          <p>
            若發生付款成功但內容未正常顯示、重複扣款、系統異常導致結果未產出等情況，建議盡快聯繫客服（24 小時內聯繫有助於核對紀錄），並提供付款紀錄截圖、問題描述、使用裝置與時間；即使超過 24 小時仍可聯繫，本站將依交易紀錄與相關法令協助處理，不因逾期即喪失補發或退款權益。客服確認後將協助補發、退款或取消交易。
          </p>

          <h2>相關規則</h2>
          <ul>
            <li>完整退款規則請參閱：<Link href="/terms#refund-policy">服務條款・退款政策</Link></li>
            <li>完整服務條款請參閱：<Link href="/terms">服務條款</Link></li>
            <li>隱私政策請參閱：<Link href="/privacy">隱私政策</Link></li>
          </ul>

          <div className="legal-note mt-8">
            <p className="!mt-0 font-semibold">客服信箱</p>
            <p>
              <a href="mailto:ciut0000@gmail.com">ciut0000@gmail.com</a>
            </p>
          </div>
        </article>
        </div>
      </section>
    </AppShell>
  );
}
