import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { SESSION_COOKIE_NAME, verifyAdminSessionCookie } from "@/lib/verifyAdmin";
import { getAdminUserIds } from "@/lib/rateLimit";
import { isQuotaError } from "@/lib/apiErrors";
import { classifyTraffic, isTestTraffic, normalizeHost } from "@/lib/trafficSource";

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
  // 精確邊界：/admin 本身或 /admin/ 之下，避免誤擋 /administrator 等公開頁
  return path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/");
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

/**
 * QA／自動化測試判定：共用 trafficSource.isTestTraffic（保守排除，
 * 寧可少排不可誤排真人；規則與理由見該函式註解，案例見
 * scripts/test-traffic-analytics.mjs）。
 */
function isLikelyTest(
  req: NextRequest,
  body: Record<string, unknown>,
  utm: Record<(typeof UTM_PARAM_NAMES)[number], string>,
) {
  return isTestTraffic({
    bodyIsTest: body.isTest,
    host: req.headers.get("host"),
    userAgent: req.headers.get("user-agent"),
    utmSource: utm.utm_source,
    utmCampaign: utm.utm_campaign,
    utmContent: utm.utm_content,
  });
}

/**
 * referrer 只保留 origin + pathname（去掉 query/hash，避免外部站
 * query 內的 token 被寫進 analytics_events；分類只需 host）。
 */
function sanitizeReferrer(raw: string): string {
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`.slice(0, 500);
  } catch {
    return "";
  }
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
    // referrer 以前端 document.referrer 為準。不可用 fetch 自帶的 Referer
    // header 備援：它永遠是本站頁面本身，會把無 UTM、無 referrer 的
    // 直接／社群 App 內建瀏覽器訪客誤判為「未知來源」（而非直接進站）。
    // 僅在 header referer 為外部站時才採用（例如非瀏覽器 client）。
    const siteHost = normalizeHost(req.headers.get("host"));
    const headerReferrer = req.headers.get("referer") ?? "";
    let headerReferrerHost = "";
    try {
      headerReferrerHost = normalizeHost(new URL(headerReferrer).hostname);
    } catch {
      headerReferrerHost = "";
    }
    const referrer = sanitizeReferrer(
      cleanString(body.referrer, 500) ||
        (headerReferrerHost && headerReferrerHost !== siteHost ? headerReferrer : ""),
    );
    const utm = extractUtmParams(cleanString(body.url, 2000));
    // UTM 備援：url 缺參數時接受 body 的 utmSource 等欄位（其他 client），
    // 仍只取四個參數、各截斷 64 字。
    if (!utm.utm_source) utm.utm_source = cleanString(body.utmSource, 64);
    if (!utm.utm_medium) utm.utm_medium = cleanString(body.utmMedium, 64);
    if (!utm.utm_campaign) utm.utm_campaign = cleanString(body.utmCampaign, 64);
    if (!utm.utm_content) utm.utm_content = cleanString(body.utmContent, 64);
    // 來源分類在寫入時定版（UTM 優先，其次 referrer）；舊事件無此欄位，
    // 後台彙總時以同一 classifyTraffic 邏輯即時分類，不回填歷史資料。
    const traffic = classifyTraffic({
      utmSource: utm.utm_source,
      utmMedium: utm.utm_medium,
      referrer,
      url: cleanString(body.url, 2000),
      siteHost: siteHost || undefined,
    });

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
      trafficPlatform: traffic.platform,
      trafficChannel: traffic.channel,
      userAgent: userAgent.slice(0, 500),
      deviceType: getDeviceType(userAgent),
      isTest: isLikelyTest(req, body, utm),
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
