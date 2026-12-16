import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/dailyEmailReport";
import { runDailyEmailReport } from "@/lib/dailyEmailReportServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cron/daily-email-report
 * Vercel Cron：每日 UTC 16:05（Asia/Taipei 00:05）自動寄送前一天營運報表。
 * 不需管理員登入、不依賴聊天室；同一天防重複、失敗有限重試並記錄狀態。
 *
 * 安全：CRON_SECRET Bearer 驗證；env 未設定回 503 拒絕執行（不公開觸發），
 * 與 daily-fortune 的寬鬆模式不同，本端點採嚴格模式。
 * 注意：Vercel Hobby cron 於排程小時內觸發，實際可能落在台灣 00:00–00:59。
 */
export async function GET(request: Request) {
  const auth = verifyCronSecret(request.headers.get("authorization"), process.env.CRON_SECRET);
  if (auth === "disabled") {
    return NextResponse.json(
      { ok: false, error: "CRON_DISABLED", message: "排程尚未啟用（未設定 CRON_SECRET）" },
      { status: 503 },
    );
  }
  if (auth !== "ok") {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const result = await runDailyEmailReport();
    console.log("[cron/daily-email-report]", {
      reportDate: result.reportDate,
      action: result.action,
      attempts: result.attempts ?? null,
    });
    // 寄送失敗回 502 讓 Vercel 記錄失敗；狀態已寫入 Firestore，網站不受影響
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (err) {
    console.error("[cron/daily-email-report] failed:", err);
    return NextResponse.json({ ok: false, error: "CRON_FAILED" }, { status: 500 });
  }
}
