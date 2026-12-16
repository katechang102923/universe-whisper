/**
 * 每日營運報表 Email — 伺服器執行層（Firestore 設定/紀錄 + 即時統計 + 寄送）。
 *
 * - 設定：admin_email_report_settings/daily（enabled / recipient；
 *   無文件時預設開啟、寄 ciut0000@gmail.com，部署後不需先進後台設定）
 * - 紀錄：admin_email_report_logs/{reportDate}（自動寄送，以日期為鍵防重複；
 *   測試寄送用 test_<timestamp>，不影響自動寄送防重複）
 * - 統計：每次執行以 computeRawStats 即時重算前一天 + 近 7 天，
 *   與後台 / 唯讀 API 共用相同定義，不使用手動保存舊快取。
 * - 失敗有限重試（最多 3 次）；失敗只記錄狀態，不影響網站運作。
 * - 不回傳/記錄任何權杖、Email 服務金鑰或客戶個資。
 */
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { getTaipeiDate } from "@/lib/rateLimit";
import { computeRawStats } from "@/lib/adminStatsFallback";
import { sendDailyReportEmail } from "@/lib/adminStatsEmail";
import {
  buildDailyReportData,
  dailyReportDates,
  decideDailyReportClaim,
  isValidReportRecipient,
  nextDailyReportSendTaipei,
  normalizeDailyReportSettings,
  reportDateFor,
  sendWithRetry,
  DAILY_REPORT_SEND_TIME_TAIPEI,
  type DailyReportData,
  type DailyReportSettings,
} from "@/lib/dailyEmailReport";

export const DAILY_REPORT_SETTINGS_COLLECTION = "admin_email_report_settings";
export const DAILY_REPORT_LOGS_COLLECTION = "admin_email_report_logs";
const SETTINGS_DOC = "daily";

export type DailyReportStatus = {
  settings: DailyReportSettings;
  sendTimeTaipei: string;
  nextSendTaipei: string;
  lastSuccessAt: string | null;
  lastReportDate: string | null;
  lastStatus: string | null;
  lastError: string | null;
  lastAttemptAt: string | null;
};

function tsToIso(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object" && "toDate" in v) {
    const d = (v as { toDate(): Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof v === "string") return v;
  return null;
}

export async function getDailyReportStatus(): Promise<DailyReportStatus> {
  const db = getAdminDb();
  const snap = await db
    .collection(DAILY_REPORT_SETTINGS_COLLECTION)
    .doc(SETTINGS_DOC)
    .get()
    .catch(() => null);
  const data = (snap?.data() ?? {}) as Record<string, unknown>;
  return {
    settings: normalizeDailyReportSettings(data),
    sendTimeTaipei: DAILY_REPORT_SEND_TIME_TAIPEI,
    nextSendTaipei: nextDailyReportSendTaipei(),
    lastSuccessAt: tsToIso(data.lastSuccessAt),
    lastReportDate: typeof data.lastReportDate === "string" ? data.lastReportDate : null,
    lastStatus: typeof data.lastStatus === "string" ? data.lastStatus : null,
    lastError: typeof data.lastError === "string" ? data.lastError : null,
    lastAttemptAt: tsToIso(data.lastAttemptAt),
  };
}

export async function updateDailyReportSettings(input: {
  enabled?: unknown;
  recipient?: unknown;
}): Promise<{ ok: true; status: DailyReportStatus } | { ok: false; error: string }> {
  const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== "boolean") return { ok: false, error: "INVALID_ENABLED" };
    patch.enabled = input.enabled;
  }
  if (input.recipient !== undefined) {
    if (!isValidReportRecipient(input.recipient)) return { ok: false, error: "INVALID_EMAIL" };
    patch.recipient = (input.recipient as string).trim();
  }
  const db = getAdminDb();
  await db
    .collection(DAILY_REPORT_SETTINGS_COLLECTION)
    .doc(SETTINGS_DOC)
    .set(patch, { merge: true });
  return { ok: true, status: await getDailyReportStatus() };
}

/** 即時重算報表數據（前一天 + 近 7 天；排除 QA/管理員測試） */
export async function computeDailyReport(reportDate: string): Promise<DailyReportData> {
  const dates = dailyReportDates(reportDate);
  const { byDate, diagnostics } = await computeRawStats(getAdminDb(), dates, {
    includeTest: false,
  });
  return buildDailyReportData(byDate, reportDate, diagnostics);
}

export type DailyReportRunResult = {
  ok: boolean;
  action: "sent" | "skipped_disabled" | "already_sent" | "in_progress" | "failed";
  reportDate: string;
  recipient?: string;
  attempts?: number;
  messageId?: string | null;
  error?: string;
};

async function recordSettingsOutcome(patch: Record<string, unknown>): Promise<void> {
  try {
    await getAdminDb()
      .collection(DAILY_REPORT_SETTINGS_COLLECTION)
      .doc(SETTINGS_DOC)
      .set(patch, { merge: true });
  } catch (err) {
    console.error("[daily-email-report] settings outcome record failed:", err);
  }
}

/**
 * 自動寄送執行（Vercel Cron 觸發）：結算台灣日期前一天。
 * 同一天已成功寄送不重寄；開關關閉記錄 skipped_disabled 後跳過。
 */
export async function runDailyEmailReport(): Promise<DailyReportRunResult> {
  const reportDate = reportDateFor(getTaipeiDate());
  const db = getAdminDb();
  const { settings } = await getDailyReportStatus();
  const logRef = db.collection(DAILY_REPORT_LOGS_COLLECTION).doc(reportDate);

  if (!settings.enabled) {
    await logRef
      .set(
        {
          reportDate,
          status: "skipped_disabled",
          recipient: settings.recipient,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      )
      .catch(() => undefined);
    await recordSettingsOutcome({
      lastStatus: "skipped_disabled",
      lastReportDate: reportDate,
      lastAttemptAt: FieldValue.serverTimestamp(),
      lastError: null,
    });
    return { ok: true, action: "skipped_disabled", reportDate, recipient: settings.recipient };
  }

  // 防重複 claim（交易）：已寄送 / 寄送中直接跳過
  const claim = await db.runTransaction(async (tx) => {
    const snap = await tx.get(logRef);
    const data = (snap.data() ?? {}) as Record<string, unknown>;
    const claimedAt = tsToIso(data.claimedAt);
    const decision = decideDailyReportClaim(
      { status: typeof data.status === "string" ? data.status : undefined, claimedAtMs: claimedAt ? Date.parse(claimedAt) : null },
      Date.now(),
    );
    if (decision.action === "skip") return decision;
    tx.set(
      logRef,
      {
        reportDate,
        status: "sending",
        recipient: settings.recipient,
        claimedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return decision;
  });

  if (claim.action === "skip") {
    return { ok: true, action: claim.reason, reportDate, recipient: settings.recipient };
  }

  try {
    const report = await computeDailyReport(reportDate);
    const result = await sendWithRetry(() =>
      sendDailyReportEmail({ to: settings.recipient, report }),
    );

    if (result.ok) {
      await logRef.set(
        {
          status: "sent",
          attempts: result.attempts,
          messageId: result.messageId ?? null,
          sentAt: FieldValue.serverTimestamp(),
          error: null,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      await recordSettingsOutcome({
        lastStatus: "sent",
        lastReportDate: reportDate,
        lastSuccessAt: FieldValue.serverTimestamp(),
        lastAttemptAt: FieldValue.serverTimestamp(),
        lastError: null,
      });
      return {
        ok: true,
        action: "sent",
        reportDate,
        recipient: settings.recipient,
        attempts: result.attempts,
        messageId: result.messageId ?? null,
      };
    }

    const error = (result.errorMsg ?? "Email 寄送失敗").slice(0, 300);
    await logRef.set(
      {
        status: "failed",
        attempts: result.attempts,
        error,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    await recordSettingsOutcome({
      lastStatus: "failed",
      lastReportDate: reportDate,
      lastAttemptAt: FieldValue.serverTimestamp(),
      lastError: error,
    });
    return { ok: false, action: "failed", reportDate, recipient: settings.recipient, attempts: result.attempts, error };
  } catch (err) {
    const error = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    console.error("[daily-email-report] run failed:", err);
    await logRef
      .set({ status: "failed", error, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
      .catch(() => undefined);
    await recordSettingsOutcome({
      lastStatus: "failed",
      lastReportDate: reportDate,
      lastAttemptAt: FieldValue.serverTimestamp(),
      lastError: error,
    });
    return { ok: false, action: "failed", reportDate, recipient: settings.recipient, error };
  }
}

/**
 * 後台「立即寄送測試報表」：寄前一天報表並標測試。
 * 不佔用自動寄送的日期紀錄，不影響防重複與最後成功時間。
 */
export async function sendDailyReportTest(recipientOverride?: string): Promise<DailyReportRunResult> {
  const reportDate = reportDateFor(getTaipeiDate());
  const { settings } = await getDailyReportStatus();
  const recipient =
    recipientOverride && isValidReportRecipient(recipientOverride)
      ? recipientOverride.trim()
      : settings.recipient;
  const db = getAdminDb();
  const logRef = db
    .collection(DAILY_REPORT_LOGS_COLLECTION)
    .doc(`test_${Date.now()}`);

  try {
    const report = await computeDailyReport(reportDate);
    const result = await sendWithRetry(() =>
      sendDailyReportEmail({ to: recipient, report, isTest: true }),
    );
    await logRef
      .set({
        reportDate,
        status: result.ok ? "test_sent" : "test_failed",
        recipient,
        attempts: result.attempts,
        messageId: result.messageId ?? null,
        error: result.ok ? null : (result.errorMsg ?? "Email 寄送失敗").slice(0, 300),
        sentAt: result.ok ? FieldValue.serverTimestamp() : null,
        updatedAt: FieldValue.serverTimestamp(),
      })
      .catch(() => undefined);
    return result.ok
      ? { ok: true, action: "sent", reportDate, recipient, attempts: result.attempts, messageId: result.messageId ?? null }
      : { ok: false, action: "failed", reportDate, recipient, attempts: result.attempts, error: result.errorMsg };
  } catch (err) {
    const error = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    console.error("[daily-email-report] test send failed:", err);
    return { ok: false, action: "failed", reportDate, recipient, error };
  }
}
