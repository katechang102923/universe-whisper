"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageNavActions } from "@/components/PageNavActions";
import { TarotDrawClient } from "./TarotDrawClient";

const SPREAD_OPTIONS = [
  {
    key: "single" as const,
    label: "單張牌",
    desc: "快速獲得一個提醒與方向",
  },
  {
    key: "three" as const,
    label: "三張牌",
    desc: "從過去、現在、接下來看清脈絡",
  },
] as const;

export function TarotModeClient({
  initialSpread,
  initialTopic,
}: {
  initialSpread: "single" | "three";
  initialTopic?: "愛情" | "工作" | "生活" | "財運";
}) {
  const router = useRouter();
  const [spread, setSpread] = useState<"single" | "three">(initialSpread);

  function switchSpread(next: "single" | "three") {
    setSpread(next);
    // 更新 URL 但不重新載入頁面、不捲動；保留主題參數
    const topicParam = new URLSearchParams(window.location.search).get("topic");
    const query = topicParam
      ? `?spread=${next}&topic=${encodeURIComponent(topicParam)}`
      : `?spread=${next}`;
    router.replace(`/tarot${query}`, { scroll: false });
  }

  return (
    /* id 供導覽列「立即抽牌」平滑捲動到此區塊 */
    <div id="tarot-mode-select" className="min-w-0">
      <PageNavActions className="mb-4" />

      {/* 第一步：選單張或三張（精簡操作區，不佔整屏） */}
      <fieldset>
        <legend className="text-base font-semibold text-moon">
          第一步・選單張或三張
        </legend>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {SPREAD_OPTIONS.map((option) => {
            const isActive = spread === option.key;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => switchSpread(option.key)}
                aria-pressed={isActive}
                className={[
                  "min-h-[64px] rounded-[6px] border px-4 py-3 text-left transition active:scale-[0.98]",
                  isActive
                    ? "border-[#c9a86a] bg-[#c9a86a] text-[#241d33]"
                    : "border-[#c9a86a]/45 bg-[#121830] text-moon hover:border-[#c9a86a]/80",
                ].join(" ")}
              >
                <span className="font-display block text-lg font-bold leading-snug">
                  {option.label}
                </span>
                <span
                  className={`mt-1 block text-base leading-6 ${
                    isActive ? "text-[#241d33]/85" : "text-moon/75"
                  }`}
                >
                  {option.desc}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* TarotDrawClient — key 確保切換模式時重置狀態 */}
      <TarotDrawClient key={spread} initialSpread={spread} initialTopic={initialTopic} />
    </div>
  );
}
