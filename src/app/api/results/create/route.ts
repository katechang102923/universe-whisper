import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import {
  getSiteUrl,
  LINE_RESULTS_COLLECTION,
  type LineResultCard,
  type LineResultType,
} from "@/lib/lineResults";
import { getAdminDb, getFirebaseAdminEnvStatus } from "@/lib/firebaseAdmin";
import { DB_BUSY_MESSAGE, isQuotaError } from "@/lib/apiErrors";

const validTypes = ["tarot", "daily", "whisper"] as const;

/** 產生永久結果查詢碼，格式 UW-XXXXXXXX（8碼，去除易混淆字元）*/
function generateLookupCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  return "UW-" + Array.from(bytes).map((b) => chars[b % chars.length]).join("");
}

function isResultType(value: unknown): value is LineResultType {
  return typeof value === "string" && validTypes.includes(value as LineResultType);
}

function normalizeCards(cards: unknown): LineResultCard[] {
  if (!Array.isArray(cards)) return [];

  return cards.slice(0, 10).map((card) => {
    if (!card || typeof card !== "object") return {};
    const source = card as Record<string, unknown>;
    const normalized: LineResultCard = {};

    if (typeof source.name === "string") normalized.name = source.name;
    if (typeof source.nameEn === "string") normalized.nameEn = source.nameEn;
    if (typeof source.nameZh === "string") normalized.nameZh = source.nameZh;
    if (typeof source.suit === "string") normalized.suit = source.suit;
    if (typeof source.orientation === "string") normalized.orientation = source.orientation;
    if (typeof source.orientationLabel === "string") normalized.orientationLabel = source.orientationLabel;
    if (typeof source.position === "string") normalized.position = source.position;
    // keywords：支援 string[]（前端傳來）或 string（逗號分隔）
    if (Array.isArray(source.keywords)) {
      const kws = (source.keywords as unknown[])
        .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
        .map((k) => k.trim());
      if (kws.length) normalized.keywords = kws.join("、");
    } else if (typeof source.keywords === "string" && source.keywords.trim()) {
      normalized.keywords = source.keywords.trim();
    }

    return normalized;
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const envStatus = getFirebaseAdminEnvStatus();

  if (!body || !isResultType(body.type)) {
    return NextResponse.json({ ok: false, error: "缺少有效的結果類型。" }, { status: 400 });
  }

  const shortText = typeof body.shortText === "string" ? body.shortText.trim() : "";
  // 付費後生成完整解讀所需的最小 payload（免費階段只存牌組/主題/問題，不生成）
  const rawPayload =
    body.readingPayload && typeof body.readingPayload === "object"
      ? (body.readingPayload as Record<string, unknown>)
      : null;
  const readingPayload = rawPayload
    ? {
        cards: Array.isArray(rawPayload.cards) ? rawPayload.cards.slice(0, 3) : [],
        topic: typeof rawPayload.topic === "string" ? rawPayload.topic : "general",
        question:
          typeof rawPayload.question === "string"
            ? rawPayload.question.trim().slice(0, 600)
            : "",
      }
    : null;
  const fullText = typeof body.fullText === "string" ? body.fullText.trim() : "";
  // unlocked：建立當時使用者是否已解鎖（控制分享頁與查詢頁是否顯示完整版）
  const unlocked = body.unlocked === true;

  if (!shortText && !fullText) {
    return NextResponse.json({ ok: false, error: "缺少可儲存的宇宙訊息。" }, { status: 400 });
  }

  const resultId = crypto.randomUUID();
  const lookupCode = generateLookupCode();
  const siteUrl = getSiteUrl(request);
  const resultUrl = `${siteUrl}/share/${resultId}`;
  const normalizedCards = normalizeCards(body.cards);
  console.info("[results/create] Request", {
    resultId,
    type: body.type,
    cardCount: Array.isArray(body.cards) ? body.cards.length : 0,
    normalizedCardCount: normalizedCards.length,
    shortTextLength: shortText.length,
    fullTextLength: fullText.length,
    envStatus,
  });

  try {
    await getAdminDb()
      .collection(LINE_RESULTS_COLLECTION)
      .doc(resultId)
      .set({
        id: resultId,
        resultId,
        type: body.type,
        question: typeof body.question === "string" ? body.question.trim().slice(0, 1000) : "",
        cards: normalizedCards,
        shortText,
        fullText,
        topic: typeof body.topic === "string" ? body.topic : null,
        mode: typeof body.mode === "string" ? body.mode : null,
        readingPayload,
        unlocked,
        resultUrl,
        lookupCode,
        lineUserId: null,
        lineDisplayName: null,
        pushedAt: null,
        pushStatus: "pending",
        pushError: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

    console.info("[results/create] Firestore write success", { resultId, lookupCode });
    return NextResponse.json({ ok: true, resultId, resultUrl, lookupCode });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown Firestore error.";
    console.error("[results/create] Failed to save result:", { resultId, errorMessage, envStatus });
    if (isQuotaError(error)) {
      return NextResponse.json({ ok: false, error: DB_BUSY_MESSAGE, envStatus }, { status: 503 });
    }
    return NextResponse.json(
      {
        ok: false,
        error: "宇宙訊息暫時存不起來，請稍後再試。",
        envStatus,
      },
      { status: 500 },
    );
  }
}
