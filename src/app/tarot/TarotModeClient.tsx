"use client";

import { useRouter } from "next/navigation";
import { TarotDrawClient } from "./TarotDrawClient";

/**
 * 抽牌頁外層：牌陣／主題／問題／抽牌都集中在 TarotDrawClient 的操作欄，
 * 這裡只負責把牌陣切換同步到 URL（不重新載入、不捲動、不重置狀態）。
 * 不再放重複的返回／首頁導覽與步驟標籤。
 */
export function TarotModeClient({
  initialSpread,
  initialTopic,
}: {
  initialSpread: "single" | "three";
  initialTopic?: "愛情" | "工作" | "生活" | "財運";
}) {
  const router = useRouter();

  function syncSpreadToUrl(next: "single" | "three") {
    const topicParam = new URLSearchParams(window.location.search).get("topic");
    const query = topicParam
      ? `?spread=${next}&topic=${encodeURIComponent(topicParam)}`
      : `?spread=${next}`;
    router.replace(`/tarot${query}`, { scroll: false });
  }

  return (
    /* id 供導覽列「立即抽牌」平滑捲動到此區塊 */
    <div id="tarot-mode-select" className="min-w-0">
      <TarotDrawClient
        initialSpread={initialSpread}
        initialTopic={initialTopic}
        onSpreadChange={syncSpreadToUrl}
      />
    </div>
  );
}
