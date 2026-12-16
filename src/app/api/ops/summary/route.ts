import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { getTaipeiDate } from "@/lib/rateLimit";
import { jsonServerError } from "@/lib/apiErrors";
import { computeRawStats } from "@/lib/adminStatsFallback";
import {
  verifyOpsToken,
  resolveOpsRange,
  buildOpsSummary,
  createRateLimiter,
} from "@/lib/opsSummary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ── 唯讀營運數據 API ─────────────────────────────────────────────────────────
// GET /api/ops/summary?range=today|yesterday|7d|14d|30d（或 from/to 自訂）
// Authorization: Bearer <OPS_READONLY_TOKEN>
//
// - 唯讀彙總，與後台 /api/admin/stats 共用 computeRawStats 統計定義。
// - 權杖只存在伺服器環境變數；未設定回 503（不公開），未授權回 401。
// - 不回傳任何個資（Email/出生資料/私人問題/通行碼/訂單明細），
//   不開放寫入/退款/序號建立等管理員權限。
// - 預設排除 QA/管理員測試資料，includeTest=1 可包含。

// 每 IP 每分鐘 30 次（日報/自動化遠低於此；防濫用掃描）
const limiter = createRateLimiter(30, 60_000);

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

export async function GET(req: NextRequest) {
  const auth = verifyOpsToken(req.headers.get("authorization"), process.env.OPS_READONLY_TOKEN);
  if (auth === "disabled") {
    return NextResponse.json(
      { ok: false, error: "OPS_API_DISABLED", message: "唯讀營運 API 尚未啟用（未設定服務權杖）" },
      { status: 503 },
    );
  }
  if (auth !== "ok") {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!limiter.allow(clientIp(req))) {
    return NextResponse.json({ ok: false, error: "RATE_LIMITED" }, { status: 429 });
  }

  const params = new URL(req.url).searchParams;
  const resolved = resolveOpsRange(
    { range: params.get("range"), from: params.get("from"), to: params.get("to") },
    getTaipeiDate(),
  );
  if (!resolved.ok) {
    return NextResponse.json({ ok: false, error: resolved.error }, { status: 400 });
  }

  const includeTest = params.get("includeTest") === "1";
  try {
    const { byDate } = await computeRawStats(getAdminDb(), resolved.dates, { includeTest });
    const summary = buildOpsSummary(byDate, {
      range: resolved.range,
      start: resolved.start,
      end: resolved.end,
      dates: resolved.dates,
      includeTest,
    });
    return NextResponse.json(
      { ok: true, generatedAt: new Date().toISOString(), ...summary },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[ops/summary] compute failed:", error);
    return jsonServerError(error, "OPS_SUMMARY_FAILED");
  }
}
