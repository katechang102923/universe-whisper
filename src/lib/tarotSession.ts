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
  /** 原始完整解讀（含「本次問題焦點」段落），舊紀錄核對主題用 */
  fullReading?: string;
}

export interface RestoredSelection {
  /** 內部狀態用主題（解讀組裝）；顯示標題請用 topicLabel */
  topic: TarotTopic;
  /** 結果標題顯示的主題；無法確定時為 null，只顯示「三張牌結果」 */
  topicLabel: TarotTopic | null;
  /** 紀錄主題與原始解讀衝突／無法確定時為 true，時間標「儲存時間」 */
  topicConflict: boolean;
  timeLabel: "儲存時間" | "";
  mode: "single_tarot" | "three_card";
  question: string;
  createdAt: number;
  refId: string;
}

/** 從原始解讀「本次問題焦點」段落開頭解析主題（原始結果優先於紀錄欄位）。 */
export function parseReadingFocusTopic(fullReading?: string): TarotTopic | null {
  if (!fullReading) return null;
  const m = fullReading.match(/本次問題焦點[^\n]*\n+\s*([^\n]{1,40})/u);
  if (!m) return null;
  const head = m[1].trim();
  for (const topic of TAROT_TOPICS) {
    if (head === topic || head.startsWith(`${topic}・`) || head.startsWith(`${topic}：`) || head.startsWith(`${topic}:`) || head.startsWith(`${topic} `) || head.startsWith(`${topic}、`)) {
      return topic;
    }
  }
  return null;
}

/**
 * 回看還原：牌陣／問題／原始時間／識別碼以原紀錄為準，不受目前表單影響。
 * 主題：原始解讀「本次問題焦點」與紀錄 topic 衝突時優先原始解讀，
 * 時間標「儲存時間」（舊版回看可能已改寫）；兩者皆無法確定時
 * topicLabel 為 null（標題只顯示牌陣結果），不用表單補猜。
 */
export function resolveRestoredSelection(
  record: StoredPaidResultLike,
  cardCount: number,
  fallbackTopic: TarotTopic,
): RestoredSelection {
  const recordTopic = (TAROT_TOPICS as readonly string[]).includes(record.topic)
    ? (record.topic as TarotTopic)
    : null;
  const focusTopic = parseReadingFocusTopic(record.fullReading);
  const conflict = Boolean(recordTopic && focusTopic && recordTopic !== focusTopic);
  const topicLabel = focusTopic ?? recordTopic;
  const uncertain = !topicLabel;
  const mode =
    record.mode === "three_card" || record.mode === "single_tarot"
      ? record.mode
      : cardCount >= 3
        ? "three_card"
        : "single_tarot";
  return {
    topic: topicLabel ?? fallbackTopic,
    topicLabel,
    topicConflict: conflict || uncertain,
    timeLabel: conflict || uncertain ? "儲存時間" : "",
    mode,
    question: record.question ?? "",
    createdAt: record.createdAt,
    refId: record.refId,
  };
}

export interface FormSnapshot extends TopicSwitchState {
  mode: "single_tarot" | "three_card";
}

/** 回看前保存表單狀態（主題／牌陣／問題／推薦題／各主題草稿），深拷貝草稿。 */
export function captureFormSnapshot(state: FormSnapshot): FormSnapshot {
  return { ...state, drafts: { ...state.drafts } };
}

/** 離開回看還原表單：回看內容不寫入草稿，新稿逐字保留。 */
export function restoreFormSnapshot(snapshot: FormSnapshot): FormSnapshot {
  return { ...snapshot, drafts: { ...snapshot.drafts } };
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
