import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";
import { REFUND_SUMMARY } from "@/lib/refundCopy";

export const metadata: Metadata = {
  title: "服務條款",
  description: "使用宇宙偷偷話前，請閱讀服務範圍、付費規則、付款授權、退款政策與免責聲明。",
  alternates: { canonical: "/terms" },
  openGraph: {
    images: [{ url: "/images/brand/og-cover.jpg", width: 1200, height: 630, alt: "宇宙偷偷話：深夜魔法小店櫥窗，星月、塔羅牌與封緘的信" }],
    title: "服務條款 | 宇宙偷偷話 Universe Whisper",
    description: "宇宙偷偷話服務範圍、付費規則、付款授權、退款政策與系統異常處理說明。",
  },
};

const terms = [
  "使用本網站即代表您同意本服務條款。",
  "本網站提供塔羅抽牌、星座相關內容、文字解讀、分享圖、LINE 或 Email 收藏等線上服務，實際功能以網站當下提供為準。",
  "本網站內容僅供娛樂、自我探索與心靈陪伴參考，不構成醫療、法律、投資、財務、心理治療或其他專業建議。",
  "使用者應自行判斷內容並承擔依內容採取行動所產生之結果，重大決策請諮詢合格專業人士。",
  "使用者不得以濫用、攻擊、繞過限制、未授權付款或其他不當方式使用本網站。",
  "若使用者未滿 18 歲，應取得法定代理人或監護人同意後再使用本網站與付費服務；付款時亦應確認已取得持卡人或付款工具所有人授權。",
  "付費功能依實際金流規則、付款頁說明與交易紀錄處理，詳見下方退款政策。",
];

const refundItems = [
  {
    title: "數位內容與線上服務特性",
    body: `本服務屬付款後立即產生或提供之個人化數位內容／線上服務。${REFUND_SUMMARY}`,
  },
  {
    title: "系統異常與合理退款",
    body: "若發生付款成功但內容未正常顯示、重複扣款、系統異常導致結果未產出、兌換碼無法正常使用等情況，建議盡快聯繫客服（24 小時內聯繫有助於核對紀錄）；即使超過 24 小時，仍可聯繫客服，本站將依交易紀錄與相關法令協助處理，不因逾期即喪失補發或退款權益。客服確認後將依個案狀況協助補發、退款或取消交易。",
  },
  {
    title: "聯繫客服時請提供",
    body: "請提供付款紀錄截圖、交易時間、付款金額、使用裝置、問題描述，以及可協助辨識訂單的資訊。本站將依交易紀錄、內容是否已產出或交付、金流平台規則及相關法令協助處理。",
  },
];

export default function TermsPage() {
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
          <p className="legal-eyebrow">使用本網站前請閱讀</p>
          <h1 className="mt-3">服務條款</h1>

          <ul>
            {terms.map((item) => <li key={item}>・{item}</li>)}
          </ul>

          <h2>免費與付費服務</h2>
          <p>
            每位使用者每日可免費進行一次塔羅抽牌（台灣時間午夜重置），可選擇單張或三張，查看牌面與基礎解讀；完整／深度解讀為付費內容。
          </p>
          <p>
            若使用者希望保存本次結果，可依頁面指示將結果傳送至 Universe Whisper LINE 官方帳號或 Email 收藏。
          </p>
          <p>
            若使用者每日免費次數已使用完畢，或希望額外進行更多次抽牌，可選擇付費解鎖、購買兌換碼或使用既有兌換碼。
          </p>
          <p>
            付費方案：<br />
            ・單次加抽／解鎖：<span className="price">NT$49／次</span><br />
            ・兌換碼 5 次方案：<span className="price">NT$220</span><br />
            ・兌換碼 10 次方案：<span className="price">NT$350</span><br />
            ・四核心星座完整解析：<span className="price">NT$149／次</span>
          </p>
          <p>
            四核心星座可免費查看太陽、月亮、上升與金星基礎結果；NT$149 解鎖該次完整解析。完整解析保存在該裝置瀏覽器 30 天，重新整理可自動恢復；清除瀏覽器資料或更換裝置後，請聯繫客服，經核對訂單後免費協助恢復，不需再次付費。解鎖後建議以 LINE 收藏或 Email 保存完整報告。
          </p>
          <p>
            通行碼分兩種，請勿混淆：<br />
            ・塔羅宇宙通行碼（NT$49／220／350 方案）：用於塔羅完整解讀，每解鎖一次扣 1 次，購買後 60 天內有效，不綁帳號，可自行使用或分享給朋友共同使用次數。<br />
            ・四核心專用序號（AP- 開頭）：僅用於四核心完整解析，單次使用、核發後 30 天內有效，綁定該次解鎖、不可共用或轉讓他人解鎖不同資料；遺失或換裝置請聯繫客服核對訂單後補發。
          </p>
          <p>
            付費或使用兌換碼後，系統將提供該次抽牌對應的塔羅文字解讀內容。實際可使用次數、解鎖狀態與有效狀態以系統紀錄為準。
          </p>

          <h2>年齡、監護人同意與付款授權</h2>
          <h3>・年齡與監護人同意</h3>
          <p>
            使用者確認使用本網站與付費服務時，已滿 18 歲並具備完全行為能力。
          </p>
          <p>
            若使用者未滿 18 歲，應於使用本網站、進行抽牌、購買付費解鎖、購買兌換碼或使用任何付費功能前，取得法定代理人或監護人之同意。未成年人未經法定代理人或監護人同意而使用本服務或付款者，請由法定代理人、監護人或持卡人儘速聯繫客服協助處理。
          </p>

          <h3>・付款方式與持卡人授權</h3>
          <p>
            使用者於本網站進行付款時，應確認自己為付款工具之合法使用人，或已取得持卡人、帳戶所有人或付款工具所有人之明確授權。
          </p>
          <p>
            若發生未經授權使用信用卡、第三方支付、帳戶或其他付款工具之情形，本站得依金流紀錄、訂單狀態、內容產出紀錄、交易時間、使用裝置、IP 紀錄與相關資料進行確認，並依個案狀況協助取消交易、退款、補發內容或停止相關服務。
          </p>

          <h3>・未成年人或付款爭議處理</h3>
          <p>
            若法定代理人、監護人或持卡人主張未成年人未經同意付款、付款工具遭未授權使用、重複扣款或其他交易爭議，請透過客服信箱聯繫本站，並提供付款紀錄截圖、交易時間、付款金額、使用裝置與問題說明。
          </p>
          <p>
            為避免爭議，本站建議未成年人應由法定代理人或監護人陪同使用本服務；持卡人亦應妥善保管信用卡、付款帳號、手機驗證碼與相關付款資訊。
          </p>

          <h2 id="refund-policy" className="scroll-mt-24">退款政策與系統異常處理</h2>
          {refundItems.map((item) => (
            <div key={item.title}>
              <h3>・{item.title}</h3>
              <p>{item.body}</p>
            </div>
          ))}

          <div className="legal-note mt-8">
            <p className="!mt-0 font-semibold">客服信箱</p>
            <p>
              <a href="mailto:ciut0000@gmail.com">ciut0000@gmail.com</a>
            </p>
          </div>

          <h2>服務性質與免責聲明</h2>
          <p>
            本網站內容僅供娛樂、自我探索與心靈陪伴參考，不構成醫療、法律、投資、財務、心理治療或其他專業建議。本站不保證解讀結果準確、完整或必然發生，使用者應自行判斷並為自身決策負責。
          </p>

          <div className="legal-note mt-8">
            <p className="!mt-0">
              完整付款說明、商品資訊與價格請參閱{" "}
              <a href="/payment-info">付款說明頁</a>。
            </p>
          </div>
        </article>
        </div>
      </section>
    </AppShell>
  );
}
