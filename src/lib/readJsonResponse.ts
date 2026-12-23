export async function readJsonResponse<T>(
  response: Response,
  fallback: T,
): Promise<T> {
  const text = await response.text().catch(() => "");
  if (!text.trim()) return fallback;

  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/**
 * 嚴格版：區分「成功解析」與「回應傳到一半中斷／截斷」。
 * 扣次等交易型請求必須用這版——解析失敗代表交易狀態不明（待確認），
 * 不能當成一般錯誤，否則會遺失同筆重試入口（2026-12-23 PR #34 複驗 P1）。
 */
export type StrictJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: "read_failed" | "empty" | "parse_failed" };

export async function readJsonResponseStrict<T>(
  response: Response,
): Promise<StrictJsonResult<T>> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return { ok: false, reason: "read_failed" };
  }
  if (!text.trim()) return { ok: false, reason: "empty" };
  try {
    return { ok: true, data: JSON.parse(text) as T };
  } catch {
    return { ok: false, reason: "parse_failed" };
  }
}
