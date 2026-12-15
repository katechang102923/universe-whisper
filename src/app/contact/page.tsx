import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";

export const metadata: Metadata = {
  title: "聯絡我們",
  description: "如有合作、隱私權或服務相關需求，歡迎聯絡宇宙偷偷話 Universe Whisper。",
  alternates: { canonical: "/contact" },
  openGraph: {
    title: "聯絡我們 | 宇宙偷偷話 Universe Whisper",
    description: "宇宙偷偷話 Universe Whisper 聯絡資訊。",
  },
};

export default function ContactPage() {
  return (
    <AppShell>
      <section className="reading-container py-8 sm:py-12">
        <PageNavActions className="mb-6" />
        <article className="paper-sheet legal-prose">
          <p className="legal-eyebrow">客服與合作</p>
          <h1 className="mt-3">聯絡我們</h1>
          <p>宇宙偷偷話 Universe Whisper</p>
          <p>如有任何問題、合作、隱私權或服務相關需求，請聯絡：</p>
          <p>
            <a href="mailto:ciut0000@gmail.com" className="text-lg font-semibold">
              ciut0000@gmail.com
            </a>
          </p>

          <h2>付款或通行碼問題</h2>
          <p>
            若是付款成功但未解鎖、通行碼無法使用或重複扣款等問題，來信時請附上訂單編號、交易時間、付款金額、使用裝置與問題描述，方便客服對照交易紀錄協助處理。相關規則請先參閱
            <Link href="/payment-info">付款說明</Link>
            與
            <Link href="/terms#refund-policy">退款政策</Link>
            。
          </p>

          <div className="mt-8">
            <Link href="/" className="btn-primary">
              返回首頁
            </Link>
          </div>
        </article>
      </section>
    </AppShell>
  );
}
