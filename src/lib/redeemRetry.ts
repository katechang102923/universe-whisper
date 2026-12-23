/**
 * 通行碼解鎖的冪等判斷（2026-12-23 PR #33 驗收 P1）。
 * 預檢與交易內共用同一份判斷，避免兩處不一致：
 * - 停用／過期一律拒絕（即使是同筆重試）。
 * - 同一通行碼已成功解鎖同一 resultId 且有完整原文時，
 *   重送直接取回原文與當前餘額（含 0），不重新生成、不扣次。
 *   這修復「最後一次解鎖後回應遺失，重試被 USED_UP 退回」。
 * - 新結果仍需有效額度；零餘額解鎖其他結果仍拒絕。
 */
export type RedeemDecision =
  | { action: "return_existing"; remainingUses: number; fullText: string }
  | { action: "error"; errorCode: "USED_UP" | "DISABLED" | "EXPIRED" | "ALREADY_USED" }
  | { action: "proceed" };

export interface RedeemCodeLike {
  status: string;
  remainingUses: number;
  expiresAt: Date;
  usedLogs?: Array<{ resultId: string }> | null;
}

export interface RedeemResultLike {
  fullText?: string | null;
}

export function evaluateRedeem(
  code: RedeemCodeLike,
  result: RedeemResultLike,
  resultId: string,
  now: Date = new Date(),
): RedeemDecision {
  if (code.status === "disabled") {
    return { action: "error", errorCode: "DISABLED" };
  }
  if (code.status === "expired" || now > code.expiresAt) {
    return { action: "error", errorCode: "EXPIRED" };
  }
  const alreadyUnlockedThis = (code.usedLogs ?? []).some(
    (log) => log.resultId === resultId,
  );
  if (alreadyUnlockedThis) {
    const existing = (result.fullText ?? "").replace(/\*\*/g, "").trim();
    if (existing) {
      return {
        action: "return_existing",
        remainingUses: code.remainingUses,
        fullText: existing,
      };
    }
    return { action: "error", errorCode: "ALREADY_USED" };
  }
  if (code.status === "used_up" || code.remainingUses <= 0) {
    return { action: "error", errorCode: "USED_UP" };
  }
  return { action: "proceed" };
}

/**
 * 前端解鎖結果分類（2026-12-23 PR #34 複驗 P1）：
 * 區分「已明確拒絕（業務錯誤）」與「送出後回應不明（待確認）」。
 * 連線中斷、回應傳到一半截斷、成功回應缺欄位、SERVER_ERROR 都屬待確認：
 * 交易可能已提交扣次，必須保留原通行碼＋原 resultId 同筆重試查核，
 * 不可顯示「扣次失敗」，也不可叫使用者重新購買／重抽。
 */
export const REDEEM_PENDING_MESSAGE =
  "連線中斷，還無法確認這次是否已扣次。請重試這一筆，暫時不用重新購買。";

const DEFINITE_REDEEM_ERRORS = new Set([
  "NOT_FOUND",
  "USED_UP",
  "EXPIRED",
  "DISABLED",
  "ALREADY_USED",
]);

export type RedeemOutcome =
  | { kind: "success"; fullText: string; remainingUses: number; recovered: boolean }
  | { kind: "business_error"; errorCode: string }
  | { kind: "uncertain" };

export function classifyRedeemOutcome(input: {
  /** fetch 本身拋錯（尚未收到任何回應就斷線） */
  fetchFailed?: boolean;
  /** 回應內文讀取／JSON 解析失敗（回應傳到一半中斷） */
  parseFailed?: boolean;
  httpOk?: boolean;
  data?: {
    ok?: boolean;
    fullText?: string;
    remainingUses?: number;
    recovered?: boolean;
    errorCode?: string;
  } | null;
}): RedeemOutcome {
  if (input.fetchFailed || input.parseFailed) return { kind: "uncertain" };
  const data = input.data;
  if (!data || typeof data.ok !== "boolean") return { kind: "uncertain" };
  if (data.ok) {
    if (
      input.httpOk &&
      typeof data.fullText === "string" &&
      data.fullText.trim() &&
      typeof data.remainingUses === "number"
    ) {
      return {
        kind: "success",
        fullText: data.fullText,
        remainingUses: data.remainingUses,
        recovered: Boolean(data.recovered),
      };
    }
    // 宣稱成功卻缺原文／餘額：無法確認，待同筆重試查核
    return { kind: "uncertain" };
  }
  if (data.errorCode && DEFINITE_REDEEM_ERRORS.has(data.errorCode)) {
    return { kind: "business_error", errorCode: data.errorCode };
  }
  // SERVER_ERROR 或未知錯誤：交易狀態不明，待確認
  return { kind: "uncertain" };
}

/**
 * 同筆並行生成防護（2026-12-23 PR #34 複驗 P2）：
 * 生成前先以同一筆解鎖（通行碼＋resultId）建立跨執行個體共用的
 * 處理中 claim（含租約逾時復原）；後到請求等候並查回原結果，
 * 不重複呼叫生成服務。外部生成不在 Firestore 交易函式內執行。
 */
export interface RedeemClaimRecord {
  owner: string;
  status: "processing" | "done";
  /** 租約到期時間（epoch ms）；逾期可被其他請求接手，避免卡死 */
  expiresAtMs: number;
}

export function evaluateClaim(
  existing: RedeemClaimRecord | null,
  owner: string,
  nowMs: number,
): "acquire" | "wait" | "done" {
  if (!existing) return "acquire";
  if (existing.status === "done") return "done";
  if (existing.owner === owner) return "acquire";
  if (nowMs >= existing.expiresAtMs) return "acquire"; // 租約逾時，接手復原
  return "wait";
}

export type GenerateOnceResult =
  | { kind: "generated"; fullText: string }
  | { kind: "existing"; fullText: string; remainingUses: number }
  | { kind: "error"; errorCode: string }
  | { kind: "generation_failed" }
  | { kind: "timeout" };

export async function generateOnceWithClaim(opts: {
  tryAcquire: () => Promise<"acquired" | "wait" | "done">;
  /** 查核同筆是否已完成（取回原文）或已明確拒絕；尚未完成回 null */
  checkExisting: () => Promise<
    | { kind: "existing"; fullText: string; remainingUses: number }
    | { kind: "error"; errorCode: string }
    | null
  >;
  generate: () => Promise<string>;
  release: () => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  waitBudgetMs?: number;
  pollMs?: number;
}): Promise<GenerateOnceResult> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const deadline = now() + (opts.waitBudgetMs ?? 45_000);
  const pollMs = opts.pollMs ?? 1_000;

  for (;;) {
    const claim = await opts.tryAcquire();
    if (claim === "acquired") {
      try {
        const fullText = await opts.generate();
        if (!fullText.trim()) {
          await opts.release().catch(() => {});
          return { kind: "generation_failed" };
        }
        return { kind: "generated", fullText };
      } catch {
        await opts.release().catch(() => {});
        return { kind: "generation_failed" };
      }
    }
    // 其他請求處理中（或已完成）：等候並查回原結果，不重複生成
    const existing = await opts.checkExisting();
    if (existing) return existing;
    if (now() >= deadline) return { kind: "timeout" };
    await sleep(pollMs);
    const afterWait = await opts.checkExisting();
    if (afterWait) return afterWait;
    if (now() >= deadline) return { kind: "timeout" };
    // claim 可能已逾時或被釋放，迴圈再嘗試接手
  }
}
