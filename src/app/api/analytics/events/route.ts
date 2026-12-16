import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { SESSION_COOKIE_NAME, verifyAdminSessionCookie } from "@/lib/verifyAdmin";
import { getAdminUserIds } from "@/lib/rateLimit";
import { isQuotaError } from "@/lib/apiErrors";
import { classifyTraffic } from "@/lib/trafficSource";

export const runtime = "nodejs";

const VALID_EVENT_TYPES = new Set([
  "page_view",
  "session_start",
  "session_heartbeat",
  "tarot_draw_complete",
  "full_reading_click",
  "free_unlock",
  "line_save",
  "share_image_download_click",
  "payment_success",
  // 付費漏斗補強（free_draw 與 tarot_draw_complete 並存：
  // 前者只計免費抽牌成功，後者維持既有口徑計所有抽牌完成）
  "free_draw",
  "paywall_view",
  "paywall_click",
  "checkout_start",
  "ecpay_redirect",
  "payment_failed",
  "payment_cancelled",
  "draw_start",
  "generation_start",
  "generation_failed",
  "reading_delivered",
  "astro_query",
  "astro_free_complete",
]);

function getIp(req: NextRequest) {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    req.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

function hashIp(ip: string) {
  if (!ip || ip === "unknown") return null;
  const salt = process.env.ANALYTICS_IP_HASH_SALT ?? process.env.NEXTAUTH_SECRET ?? "universe-whisper";
  return crypto.createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

function getTaipeiDateParts(date = new Date()) {
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  return { dateKey, monthKey: dateKey.slice(0, 7) };
}

function normalizePath(path: unknown) {
  if (typeof path !== "string") return "/";
  try {
    return new URL(path, "https://example.com").pathname;
  } catch {
    return path.startsWith("/") ? path.slice(0, 160) : "/";
  }
}

function isAdminPath(path: string) {
  return path.startsWith("/admin") || path.startsWith("/api/admin") || path.startsWith("/api/");
}

function getDeviceType(userAgent: string) {
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet/.test(ua)) return "tablet";
  if (/mobile|iphone|android/.test(ua)) return "mobile";
  if (ua) return "desktop";
  return "unknown";
}

function cleanString(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

const UTM_PARAM_NAMES = ["utm_source", "utm_medium", "utm_campaign", "utm_content"] as const;

/** 從事件 URL 解析四個 UTM 參數（各截斷 64 字，空值為 ""）。 */
function extractUtmParams(rawUrl: string): Record<(typeof UTM_PARAM_NAMES)[number], string> {
  const result = { utm_source: "", utm_medium: "", utm_campaign: "", utm_content: "" };
  if (!rawUrl) return result;
  try {
    const params = new URL(rawUrl).searchParams;
    for (const name of UTM_PARAM_NAMES) {
      result[name] = params.get(name)?.trim().slice(0, 64) ?? "";
    }
  } catch {
    // 非合法 URL 時四參數皆空
  }
  return result;
}

/**
 * 伺服器端再清理要存入的 URL：只保留四個 UTM 參數，
 * 避免前端被竄改時把通行碼等私人 query 寫進 analytics_events。
 */
function sanitizeStoredUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const url = new URL(rawUrl);
    const utm = extractUtmParams(rawUrl);
    url.search = "";
    for (const name of UTM_PARAM_NAMES) {
      if (utm[name]) url.searchParams.set(name, utm[name]);
    }
    url.hash = "";
    return url.toString().slice(0, 500);
  } catch {
    return "";
  }
}

function cleanSeconds(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n), 7200);
}

function makeEventId(event: Record<string, unknown>, now: Date) {
  const eventType = cleanString(event.eventType, 64);
  const sessionId = cleanString(event.sessionId, 160);
  const anonymousId = cleanString(event.anonymousId, 160);
  const path = cleanString(event.path, 160);
  const bucketMs = eventType === "session_heartbeat" ? 60_000 : eventType === "page_view" ? 300_000 : 30_000;
  const bucket = Math.floor(now.getTime() / bucketMs);
  return crypto
    .createHash("sha256")
    .update([eventType, sessionId, anonymousId, path, bucket].join("|"))
    .digest("hex");
}

function isLikelyTest(req: NextRequest, body: Record<string, unknown>) {
  if (body.isTest === true) return true;
  const host = req.headers.get("host") ?? "";
  if (host.includes("localhost") || host.includes("127.0.0.1")) return true;
  // 自動化瀏覽器測試標記（QA 工具 UA），與真實營運數據區分
  const ua = (req.headers.get("user-agent") ?? "").toLowerCase();
  if (/headless|playwright|puppeteer|selenium|phantomjs/.test(ua)) return true;
  // 明確 QA 標記的 UTM（驗收測試流量）
  const utm = extractUtmParams(cleanString(body.url, 2000));
  if (/^(qa|test)[-_]/i.test(utm.utm_campaign) || /^(qa|test)[-_]/i.test(utm.utm_content)) return true;
  return false;
}

/** 判斷此請求是否來自管理員。
 *  - LINE 管理員：cookie line_user_id 在 ADMIN_LINE_USER_IDS 清單中（同步，無網路呼叫）
 *  - Google 管理員：cookie __admin_session 存在時才做 Firebase Auth 驗證（非管理員通常沒有此 cookie）
 */
async function detectAdminFromCookies(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const lineUserIdCookie = cookieStore.get("line_user_id")?.value ?? null;
    if (lineUserIdCookie && getAdminUserIds().includes(lineUserIdCookie)) return true;
    const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
    if (!sessionCookie) return false;
    return await verifyAdminSessionCookie(sessionCookie);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const eventType = cleanString(body.eventType, 64);
    if (!VALID_EVENT_TYPES.has(eventType)) {
      return NextResponse.json({ ok: false, error: "INVALID_EVENT_TYPE" }, { status: 400 });
    }

    const path = normalizePath(body.path);
    if (isAdminPath(path)) return NextResponse.json({ ok: true, skipped: true });

    // 管理員偵測：只在 admin session cookie 或 LINE admin ID 存在時觸發驗證，
    // 避免對一般使用者增加延遲。
    const isAdmin = await detectAdminFromCookies();

    const now = new Date();
    const { dateKey, monthKey } = getTaipeiDateParts(now);
    const ip = getIp(req);
    const userAgent = req.headers.get("user-agent") ?? "";
    const referrer = cleanString(body.referrer, 500) || req.headers.get("referer") || "";
    const utm = extractUtmParams(cleanString(body.url, 2000));

    const event: Record<string, unknown> = {
      eventType,
      createdAt: FieldValue.serverTimestamp(),
      clientCreatedAt: now.toISOString(),
      dateKey,
      monthKey,
      sessionId: cleanString(body.sessionId, 160) || null,
      anonymousId: cleanString(body.anonymousId, 160) || null,
      lineUserId: cleanString(body.lineUserId, 160) || null,
      ipHash: hashIp(ip),
      path,
      referrer,
      utmSource: utm.utm_source || null,
      utmMedium: utm.utm_medium || null,
      utmCampaign: utm.utm_campaign || null,
      utmContent: utm.utm_content || null,
      // 來源分類在寫入時定版（UTM 優先，其次 referrer）；舊事件無此欄位，
      // 後台彙總時以同一 classifyTraffic 邏輯即時分類，不回填歷史資料。
      trafficPlatform: classifyTraffic({
        utmSource: utm.utm_source,
        utmMedium: utm.utm_medium,
        referrer,
        url: cleanString(body.url, 2000),
        siteHost: req.headers.get("host") ?? undefined,
      }).platform,
      trafficChannel: classifyTraffic({
        utmSource: utm.utm_source,
        utmMedium: utm.utm_medium,
        referrer,
        url: cleanString(body.url, 2000),
        siteHost: req.headers.get("host") ?? undefined,
      }).channel,
      userAgent: userAgent.slice(0, 500),
      deviceType: getDeviceType(userAgent),
      isTest: isLikelyTest(req, body),
      isAdmin,   // true = 管理員操作，後台統計查詢時排除
    };

    if (eventType === "session_start") {
      event.landingPath = normalizePath(body.landingPath ?? path);
      event.url = sanitizeStoredUrl(cleanString(body.url, 2000)) || null;
    }
    // 漏斗事件來源（例如 tarot / astro_profile），用來區分不同付費牆；
    // 只接受短字串，其餘欄位一律不存，避免任意 payload 寫入 Firestore。
    const source = cleanString(body.source, 64);
    if (source) event.source = source;
    const spread = cleanString(body.spread, 16);
    if (spread === "single" || spread === "three") event.spread = spread;
    if (eventType === "session_heartbeat") {
      event.activeSeconds = cleanSeconds(body.activeSeconds);
      event.pageActiveSeconds = cleanSeconds(body.pageActiveSeconds);
      event.totalSeconds = cleanSeconds(body.totalSeconds);
      event.lastActiveAt = cleanString(body.lastActiveAt, 64) || null;
    }

    const eventId = makeEventId(event, now);
    await getAdminDb().collection("analytics_events").doc(eventId).set(
      {
        ...event,
        eventId,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    const level = isQuotaError(err) ? "warn" : "error";
    console[level]("[analytics/events] best-effort write skipped:", err);
    return NextResponse.json({ ok: true, skipped: true });
  }
}
