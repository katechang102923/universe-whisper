/**
 * /api/admin/stats/daily-email — 每日自動寄送設定（僅管理員，沿用後台權限）
 *
 * GET：讀取設定與狀態（開關 / 收件 Email / 寄送時間 / 下次預計 /
 *      最後成功時間 / 狀態與失敗原因）
 * POST { action: "update", enabled?, recipient? }：更新設定（存 Firestore）
 * POST { action: "test", recipient? }：立即寄送測試報表（前一天，標測試；
 *      不影響自動寄送防重複紀錄）
 */
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAdminUserIds } from "@/lib/rateLimit";
import { verifyAdminSessionCookie, SESSION_COOKIE_NAME } from "@/lib/verifyAdmin";
import {
  getDailyReportStatus,
  sendDailyReportTest,
  updateDailyReportSettings,
} from "@/lib/dailyEmailReportServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function verifyAdmin() {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const isGoogleAdmin = await verifyAdminSessionCookie(sessionCookie);
  const lineUserId = cookieStore.get("line_user_id")?.value ?? null;
  return isGoogleAdmin || Boolean(lineUserId && getAdminUserIds().includes(lineUserId));
}

export async function GET() {
  if (!(await verifyAdmin())) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await getDailyReportStatus()) });
  } catch (err) {
    console.error("[admin/stats/daily-email] get failed:", err);
    return NextResponse.json({ ok: false, error: "STATUS_FAILED" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!(await verifyAdmin())) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  try {
    if (body.action === "update") {
      const result = await updateDailyReportSettings({
        enabled: body.enabled,
        recipient: body.recipient,
      });
      if (!result.ok) {
        return NextResponse.json(
          { ok: false, error: result.error, message: "設定格式不正確，請確認收件 Email。" },
          { status: 400 },
        );
      }
      return NextResponse.json({ ok: true, ...result.status });
    }

    if (body.action === "test") {
      const recipient = typeof body.recipient === "string" ? body.recipient : undefined;
      const result = await sendDailyReportTest(recipient);
      return NextResponse.json(
        {
          ok: result.ok,
          reportDate: result.reportDate,
          recipient: result.recipient,
          attempts: result.attempts ?? null,
          messageId: result.messageId ?? null,
          message: result.ok
            ? `測試報表已寄出至 ${result.recipient}`
            : "測試報表寄送失敗，請稍後再試。",
        },
        { status: result.ok ? 200 : 502 },
      );
    }

    return NextResponse.json({ ok: false, error: "INVALID_ACTION" }, { status: 400 });
  } catch (err) {
    console.error("[admin/stats/daily-email] post failed:", err);
    return NextResponse.json({ ok: false, error: "DAILY_EMAIL_FAILED" }, { status: 500 });
  }
}
