/**
 * 每日營運報表 Email — 伺服器執行層（Firestore 設定/紀錄 + 即時統計 + 寄送）。
 *
 * - 設定：admin_email_report_settings/daily（enabled / recipient；
 *   無文件時預設開啟、寄 ciut0000@gmail.com，部署後不需先進後台設定）
 * - 營運改善項目：同 settings doc 的 improvementNotes（每行「項目｜結果」）
 *   + improvementNotesDate；自動寄送成功後清空並標
 *   improvementNotesReportedFor=<報表日>，項目快照存入當日 log；
 *   寄送期間內容被改寫則不清（留待次日），測試寄送不清。
 * - 新/回訪：analytics_events 近 30 天以既有訪客識別判定；查詢失敗 /
 *   超過讀取上限回 null，報表標「未取得」。
 * - 紀錄：admin_email_report_logs/{reportDate}（自動寄送，以日期為鍵防重複；
 *   測試寄送用 test_<timestamp>，不影響自動寄送防重複）
 * - 統計：每次執行以 computeRawStats 即時重算前一天 + 近 7 天，
 *   與後台 / 唯讀 API 共用相同定義，不使用手動保存舊快取。
 * - 失敗有限重試（最多 3 次）；失敗只記錄狀態，不影響網站運作。
 * - 不回傳/記錄任何權杖、Email 服務金鑰或客戶個資。
 */
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { getAdminUserIds, getTaipeiDate } from "@/lib/rateLimit";
import { computeRawStats } from "@/lib/adminStatsFallback";
import { sendDailyReportEmail } from "@/lib/adminStatsEmail";
import { addTaipeiDays } from "@/lib/opsSummary";
import {
  buildDailyReportData,
  computeVisitorRetention,
  dailyReportDates,
  decideDailyReportClaim,
  improvementNotesFingerprint,
  isValidReportRecipient,
  nextDailyReportSendTaipei,
  normalizeDailyReportSettings,
  normalizeImprovementNotes,
  reportDateFor,
  sendWithRetry,
  DAILY_REPORT_SEND_TIME_TAIPEI,
  RETENTION_LOOKBACK_DAYS,
  type DailyReportData,
  type DailyReportSettings,
  type RetentionEventLike,
  type VisitorRetention,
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
  /** 營運改善項目（settings doc improvementNotes 原文；未填為 null） */
  improvementNotes: string | null;
  improvementNotesDate: string | null;
  improvementNotesReportedFor: string | null;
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

/** settings doc 原始內容（改善項目欄位需原文比對 / 清空） */
async function getSettingsRaw(): Promise<Record<string, unknown>> {
  const snap = await getAdminDb()
    .collection(DAILY_REPORT_SETTINGS_COLLECTION)
    .doc(SETTINGS_DOC)
    .get()
    .catch(() => null);
  return (snap?.data() ?? {}) as Record<string, unknown>;
}

export async function getDailyReportStatus(): Promise<DailyReportStatus> {
  const data = await getSettingsRaw();
  const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    settings: normalizeDailyReportSettings(data),
    sendTimeTaipei: DAILY_REPORT_SEND_TIME_TAIPEI,
    nextSendTaipei: nextDailyReportSendTaipei(),
    lastSuccessAt: tsToIso(data.lastSuccessAt),
    lastReportDate: typeof data.lastReportDate === "string" ? data.lastReportDate : null,
    lastStatus: typeof data.lastStatus === "string" ? data.lastStatus : null,
    lastError: typeof data.lastError === "string" ? data.lastError : null,
    lastAttemptAt: tsToIso(data.lastAttemptAt),
    improvementNotes:
      typeof data.improvementNotes === "string"
        ? data.improvementNotes
        : Array.isArray(data.improvementNotes)
          ? JSON.stringify(data.improvementNotes)
          : null,
    improvementNotesDate: strOrNull(data.improvementNotesDate),
    improvementNotesReportedFor: strOrNull(data.improvementNotesReportedFor),
  };
}

export async function updateDailyReportSettings(input: {
  enabled?: unknown;
  recipient?: unknown;
  /** 營運改善項目：每行「項目｜結果」字串（空字串＝清空）；陣列格式亦可 */
  improvementNotes?: unknown;
  /** 改善項目執行日期 YYYY-MM-DD（空字串 / null＝清除） */
  improvementNotesDate?: unknown;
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
  if (input.improvementNotes !== undefined) {
    const v = input.improvementNotes;
    if (typeof v === "string") {
      if (v.length > 4000) return { ok: false, error: "INVALID_IMPROVEMENT_NOTES" };
      patch.improvementNotes = v.trim() ? v : null;
    } else if (Array.isArray(v) && v.length <= 20) {
      patch.improvementNotes = v;
    } else if (v === null) {
      patch.improvementNotes = null;
    } else {
      return { ok: false, error: "INVALID_IMPROVEMENT_NOTES" };
    }
  }
  if (input.improvementNotesDate !== undefined) {
    const v = input.improvementNotesDate;
    if (v === null || v === "") {
      patch.improvementNotesDate = null;
    } else if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) {
      patch.improvementNotesDate = v.trim();
    } else {
      return { ok: false, error: "INVALID_IMPROVEMENT_NOTES_DATE" };
    }
  }
  const db = getAdminDb();
  await db
    .collection(DAILY_REPORT_SETTINGS_COLLECTION)
    .doc(SETTINGS_DOC)
    .set(patch, { merge: true });
  return { ok: true, status: await getDailyReportStatus() };
}

/**
 * 新訪客與回訪：讀 analytics_events 近 RETENTION_LOOKBACK_DAYS 天，
 * 以既有訪客識別（visitorKeyOf）判定，排除 QA/管理員（同 computeRawStats）。
 * 查詢失敗或超過讀取上限（資料截斷）回 null，報表標「未取得」不填 0。
 */
async function fetchVisitorRetention(reportDate: string): Promise<VisitorRetention | null> {
  try {
    const start = addTaipeiDays(reportDate, -RETENTION_LOOKBACK_DAYS);
    const snap = await getAdminDb()
      .collection("analytics_events")
      .where("dateKey", ">=", start)
      .where("dateKey", "<=", reportDate)
      .select(
        "dateKey", "eventType", "lineUserId", "anonymousId",
        "sessionId", "ipHash", "isTest", "isAdmin", "path",
      )
      .limit(50001)
      .get();
    if (snap.docs.length > 50000) {
      console.error("[daily-email-report] retention events truncated, marking 未取得");
      return null;
    }
    const adminLineIds = new Set(getAdminUserIds());
    const events = snap.docs
      .map((doc) => doc.data() as RetentionEventLike)
      .filter((e) => !(e.lineUserId && adminLineIds.has(e.lineUserId)));
    return computeVisitorRetention(events, reportDate);
  } catch (err) {
    console.error("[daily-email-report] retention query failed:", err);
    return null;
  }
}

/** 即時重算報表數據（前一天 + 近 7 天；排除 QA/管理員測試） */
export async function computeDailyReport(
  reportDate: string,
  settingsRaw?: Record<string, unknown> | null,
): Promise<DailyReportData> {
  const dates = dailyReportDates(reportDate);
  const [{ byDate, diagnostics }, retention, settings] = await Promise.all([
    computeRawStats(getAdminDb(), dates, { includeTest: false }),
    fetchVisitorRetention(reportDate),
    settingsRaw === undefined ? getSettingsRaw() : Promise.resolve(settingsRaw),
  ]);
  return buildDailyReportData(byDate, reportDate, diagnostics, {
    settingsRaw: settings,
    retention,
  });
}

/**
 * 自動寄送成功後處理改善項目：快照存入當日 log，settings 內容未被改寫才清空
 * 並標 improvementNotesReportedFor；失敗只記錄，不影響寄送結果。
 */
async function archiveAndClearImprovementNotes(
  reportDate: string,
  settingsRawAtSend: Record<string, unknown>,
): Promise<void> {
  try {
    const notes = normalizeImprovementNotes(settingsRawAtSend, reportDate);
    if (notes.status !== "available") return;
    const db = getAdminDb();
    await db
      .collection(DAILY_REPORT_LOGS_COLLECTION)
      .doc(reportDate)
      .set(
        {
          improvementNotes: notes.items,
          improvementNotesDate: notes.date ?? reportDate,
        },
        { merge: true },
      )
      .catch(() => undefined);
    const current = await getSettingsRaw();
    if (improvementNotesFingerprint(current) !== improvementNotesFingerprint(settingsRawAtSend)) {
      // 寄送期間已填新項目：不清，留待次日報表
      return;
    }
    await db
      .collection(DAILY_REPORT_SETTINGS_COLLECTION)
      .doc(SETTINGS_DOC)
      .set(
        {
          improvementNotes: null,
          improvementNotesDate: null,
          improvementNotesReportedFor: reportDate,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
  } catch (err) {
    console.error("[daily-email-report] improvement notes archive/clear failed:", err);
  }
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
  const settingsRaw = await getSettingsRaw();
  const settings = normalizeDailyReportSettings(settingsRaw);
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
    const report = await computeDailyReport(reportDate, settingsRaw);
    const result = await sendWithRetry(() =>
      sendDailyReportEmail({ to: settings.recipient, report }),
    );

    if (result.ok) {
      // 改善項目已隨信寄出：快照存 log、清空 settings 並標寄出日期
      await archiveAndClearImprovementNotes(reportDate, settingsRaw);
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
  const settingsRaw = await getSettingsRaw();
  const settings = normalizeDailyReportSettings(settingsRaw);
  const recipient =
    recipientOverride && isValidReportRecipient(recipientOverride)
      ? recipientOverride.trim()
      : settings.recipient;
  const db = getAdminDb();
  const logRef = db
    .collection(DAILY_REPORT_LOGS_COLLECTION)
    .doc(`test_${Date.now()}`);

  try {
    // 測試信含改善項目預覽，但不清 settings（正式寄送時仍要寄出）
    const report = await computeDailyReport(reportDate, settingsRaw);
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
