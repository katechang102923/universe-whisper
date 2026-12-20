// ─────────────────────────────────────────────────────────────────────────────
// 宇宙偷偷話 — 快速免費抽牌模式的流程邏輯（純函式，UI 與測試共用）
//
// 快速模式：選主題（可跳過，用預設）→ 免費抽牌 → 翻牌看基礎解讀，
// 2～3 次點擊完成；不強制填問題、不註冊。儀式模式保留原完整流程。
// 定價不變：每日免費一次、完整解讀 NT$49、通行碼 NT$220／NT$350。
// ─────────────────────────────────────────────────────────────────────────────

export type DrawStyle = "quick" | "ritual";

/** 預設快速模式降低門檻；儀式模式由使用者主動切換。 */
export const DEFAULT_DRAW_STYLE: DrawStyle = "quick";

export function resolveDrawStyle(value?: string | null): DrawStyle {
  return value === "ritual" ? "ritual" : DEFAULT_DRAW_STYLE;
}

/**
 * 快速模式從進頁到基礎解讀的點擊路徑。
 * 主題有預設值所以可跳過；問題永遠不是必要步驟。
 */
export function quickDrawClickPath(options?: {
  topicChosen?: boolean;
}): string[] {
  return [
    ...(options?.topicChosen ? ["選主題"] : []),
    "免費抽牌",
    "翻牌看基礎解讀",
  ];
}

/** 抽牌前唯一一處價格透明呈現（快速模式）；抽完再決定是否解鎖。 */
export const QUICK_DRAW_PRICE_LINE =
  "每日免費一次（台灣時間午夜重置），基礎解讀免費；想看完整解讀 NT$49，另有 NT$220／NT$350 通行碼方案，抽完再決定，不需註冊。";
