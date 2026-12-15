import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";

export const metadata: Metadata = {
  title: "娛樂聲明",
  description: "宇宙偷偷話內容僅供娛樂、自我探索與心靈陪伴參考，不構成專業建議。",
  alternates: { canonical: "/disclaimer" },
  openGraph: {
    title: "娛樂聲明 | 宇宙偷偷話 Universe Whisper",
    description: "宇宙偷偷話內容僅供娛樂、自我探索與心靈陪伴參考，不構成專業建議。",
  },
};

const statements = [
  "本網站內容僅供娛樂、自我探索與心靈陪伴參考。",
  "本網站內容不構成醫療、法律、投資、財務、心理治療或其他專業建議。",
  "若涉及健康、法律、財務、投資、心理狀態或其他重大決策，請尋求合格專業人士協助。",
  "本站不保證塔羅、星座或其他解讀結果準確、完整或一定發生。",
];

export default function DisclaimerPage() {
  return (
    <AppShell>
      <section className="reading-container py-8 sm:py-12">
        <PageNavActions className="mb-6" />
        <article className="paper-sheet legal-prose">
          <p className="legal-eyebrow">閱讀前請先知道</p>
          <h1 className="mt-3">娛樂聲明</h1>
          <p>
            Universe Whisper 宇宙偷偷話希望提供溫柔、有趣的文字陪伴。請將網站內容視為自我探索與娛樂參考，而不是替代專業判斷。
          </p>
          <ul>
            {statements.map((item) => (
              <li key={item} className="legal-note">・{item}</li>
            ))}
          </ul>
        </article>
      </section>
    </AppShell>
  );
}
