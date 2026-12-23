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
