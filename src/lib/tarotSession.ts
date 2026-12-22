// 塔羅抽牌 session 純邏輯：主題草稿保留、付費結果回看還原。
// 與 UI 分離供 scripts/test-tarot-session.mjs 驗證（2026-12-23 修正清單 01/02）。

export const TAROT_TOPICS = ["愛情", "工作", "生活", "財運"] as const;
export type TarotTopic = (typeof TAROT_TOPICS)[number];

export type TopicDrafts = Partial<Record<TarotTopic, string>>;

export interface TopicSwitchState {
  topic: TarotTopic;
  /** 目前顯示／將送出的問題（手寫或推薦題） */
  question: string;
  /** 目前問題是否來自推薦題（推薦題不覆寫手寫草稿） */
  selectedRecommended: string;
  drafts: TopicDrafts;
}

/**
 * 切換主題：
 * - 點目前已選取的主題：原狀保留（手寫問題不消失）。
 * - 換主題：先把目前手寫內容存入該主題草稿，再還原目標主題的草稿。
 */
export function switchTopic(
  state: TopicSwitchState,
  next: TarotTopic,
): TopicSwitchState {
  if (next === state.topic) return state;
  const drafts: TopicDrafts = { ...state.drafts };
  if (state.question !== state.selectedRecommended) {
    drafts[state.topic] = state.question;
  }
  return {
    topic: next,
    question: drafts[next] ?? "",
    selectedRecommended: "",
    drafts,
  };
}

/** 手寫輸入：同步更新目前主題草稿，推薦題選取狀態清除。 */
export function editQuestion(
  state: TopicSwitchState,
  value: string,
): TopicSwitchState {
  return {
    ...state,
    question: value,
    selectedRecommended: "",
    drafts: { ...state.drafts, [state.topic]: value },
  };
}

/** 選推薦題：只換目前問題，不覆寫手寫草稿。 */
export function pickRecommended(
  state: TopicSwitchState,
  recommended: string,
): TopicSwitchState {
  return { ...state, question: recommended, selectedRecommended: recommended };
}

/** 切換牌陣回單張：若目前是三張推薦題，還原該主題手寫草稿。 */
export function clearRecommendedToDraft(
  state: TopicSwitchState,
): TopicSwitchState {
  if (!state.selectedRecommended || state.question !== state.selectedRecommended) {
    return state;
  }
  return {
    ...state,
    question: state.drafts[state.topic] ?? "",
    selectedRecommended: "",
  };
}

export interface StoredPaidResultLike {
  question: string;
  mode: string;
  topic: string;
  createdAt: number;
  refId: string;
}

export interface RestoredSelection {
  topic: TarotTopic;
  mode: "single_tarot" | "three_card";
  question: string;
  createdAt: number;
  refId: string;
}

/**
 * 回看還原：主題／牌陣／問題／原始時間／識別碼一律以原紀錄為準，
 * 不受目前表單預選主題影響。舊紀錄 topic 不在清單內時退回目前主題，
 * mode 以牌數推斷（相容既有付費紀錄）。
 */
export function resolveRestoredSelection(
  record: StoredPaidResultLike,
  cardCount: number,
  fallbackTopic: TarotTopic,
): RestoredSelection {
  const topic = (TAROT_TOPICS as readonly string[]).includes(record.topic)
    ? (record.topic as TarotTopic)
    : fallbackTopic;
  const mode =
    record.mode === "three_card" || record.mode === "single_tarot"
      ? record.mode
      : cardCount >= 3
        ? "three_card"
        : "single_tarot";
  return {
    topic,
    mode,
    question: record.question ?? "",
    createdAt: record.createdAt,
    refId: record.refId,
  };
}

/**
 * 是否應把目前解讀存為新的付費紀錄：
 * 回看還原的結果不重存（避免 createdAt/refId 被改寫）；
 * 同一組牌已存過也不重存。
 */
export function shouldSavePaidResult(input: {
  isRestoredResult: boolean;
  savedKey: string;
  resultKey: string;
}): boolean {
  if (input.isRestoredResult) return false;
  return input.savedKey !== input.resultKey;
}
