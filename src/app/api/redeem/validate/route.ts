import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import {
  REDEEM_CODES_COLLECTION,
  type RedeemCodeData,
  type RedeemErrorCode,
} from "@/lib/redeemCodes";
import { LINE_RESULTS_COLLECTION } from "@/lib/lineResults";
import { DB_BUSY_MESSAGE, isQuotaError } from "@/lib/apiErrors";

export const runtime = "nodejs";

type ResultData = {
  question?: string;
  type?: string;
  spreadType?: string;
  topic?: string | null;
  fullText?: string;
  unlocked?: boolean;
  cards?: Array<Record<string, unknown>>;
  readingPayload?: {
    cards?: unknown[];
    topic?: string;
    question?: string;
  } | null;
};

/** 舊結果沒有 readingPayload 時，用已存的牌組/問題組裝生成 payload */
function buildPayloadFromResult(result: ResultData) {
  if (result.readingPayload?.cards?.length) {
    return {
      cards: result.readingPayload.cards,
      topic: result.readingPayload.topic ?? result.topic ?? "general",
      question: result.readingPayload.question ?? result.question ?? "",
    };
  }
  const cards = (result.cards ?? []).map((c) => ({
    name: c.name,
    nameEn: c.nameEn,
    nameZh: c.nameZh,
    suit: c.suit,
    position: c.orientation === "reversed" || c.orientation === "逆位" ? "reversed" : "upright",
    keywords: c.keywords,
  }));
  return { cards, topic: result.topic ?? "general", question: result.question ?? "" };
}

/** 付費兌換時才生成完整解讀；生成失敗回傳空字串，呼叫端不扣次數 */
async function generateFullText(req: NextRequest, result: ResultData): Promise<string> {
  const payload = buildPayloadFromResult(result);
  if (!payload.cards.length) return "";
  try {
    const res = await fetch(new URL("/api/tarot-reading", req.url), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        readingMode: "premium",
        paidMode: true,
      }),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as { reading?: string };
    return (data.reading ?? "").replace(/\*\*/g, "").trim();
  } catch (err) {
    console.error("[redeem/validate] generate failed:", err);
    return "";
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { code, resultId } = body as { code?: string; resultId?: string };

    if (!code || typeof code !== "string" || !resultId || typeof resultId !== "string") {
      return NextResponse.json(
        { ok: false, errorCode: "NOT_FOUND" as RedeemErrorCode },
        { status: 400 },
      );
    }

    const normalizedCode = code.trim().toUpperCase();
    const db = getAdminDb();
    const codeRef = db.collection(REDEEM_CODES_COLLECTION).doc(normalizedCode);
    const resultRef = db.collection(LINE_RESULTS_COLLECTION).doc(resultId);

    // ── 生成前預檢（不扣次數）：確認通行碼與結果可用 ─────────────────────────
    const [codeSnapPre, resultSnapPre] = await Promise.all([
      codeRef.get(),
      resultRef.get(),
    ]);
    if (!codeSnapPre.exists || !resultSnapPre.exists) {
      return NextResponse.json(
        { ok: false, errorCode: "NOT_FOUND" as RedeemErrorCode },
        { status: 400 },
      );
    }
    const codePre = codeSnapPre.data() as RedeemCodeData;
    const resultPre = resultSnapPre.data() as ResultData;
    const expiresPre =
      codePre.expiresAt instanceof Date
        ? codePre.expiresAt
        : (codePre.expiresAt as import("firebase-admin/firestore").Timestamp).toDate();
    if (codePre.status === "used_up" || codePre.remainingUses <= 0) {
      return NextResponse.json({ ok: false, errorCode: "USED_UP" as RedeemErrorCode }, { status: 400 });
    }
    if (codePre.status === "disabled") {
      return NextResponse.json({ ok: false, errorCode: "DISABLED" as RedeemErrorCode }, { status: 400 });
    }
    if (codePre.status === "expired" || new Date() > expiresPre) {
      return NextResponse.json({ ok: false, errorCode: "EXPIRED" as RedeemErrorCode }, { status: 400 });
    }
    if ((codePre.usedLogs ?? []).some((log) => log.resultId === resultId)) {
      // 已解鎖過同一結果：直接回傳既有完整解讀，不重複扣次
      const existing = (resultPre.fullText ?? "").replace(/\*\*/g, "").trim();
      if (existing) {
        return NextResponse.json({
          ok: true,
          remainingUses: codePre.remainingUses,
          fullText: existing,
        });
      }
      return NextResponse.json(
        { ok: false, errorCode: "ALREADY_USED" as RedeemErrorCode },
        { status: 400 },
      );
    }

    // ── 完整解讀付費後才生成（舊結果已有 fullText 則直接使用）────────────────
    let generatedText = (resultPre.fullText ?? "").replace(/\*\*/g, "").trim();
    if (!generatedText) {
      generatedText = await generateFullText(req, resultPre);
      if (!generatedText) {
        return NextResponse.json(
          { ok: false, errorCode: "SERVER_ERROR" as RedeemErrorCode },
          { status: 500 },
        );
      }
    }

    type TxResult =
      | { ok: true; remainingUses: number; fullText: string }
      | { ok: false; errorCode: RedeemErrorCode };

    const txResult: TxResult = await db.runTransaction(async (tx) => {
      const codeSnap = await tx.get(codeRef);
      if (!codeSnap.exists) {
        return { ok: false, errorCode: "NOT_FOUND" as RedeemErrorCode };
      }
      const codeData = codeSnap.data() as RedeemCodeData;

      if (codeData.status === "used_up") {
        return { ok: false, errorCode: "USED_UP" as RedeemErrorCode };
      }
      if (codeData.status === "disabled") {
        return { ok: false, errorCode: "DISABLED" as RedeemErrorCode };
      }

      const now = new Date();
      const expiresAt =
        codeData.expiresAt instanceof Date
          ? codeData.expiresAt
          : (codeData.expiresAt as import("firebase-admin/firestore").Timestamp).toDate();

      if (codeData.status === "expired" || now > expiresAt) {
        if (codeData.status !== "expired") {
          tx.update(codeRef, { status: "expired" });
        }
        return { ok: false, errorCode: "EXPIRED" as RedeemErrorCode };
      }

      if (codeData.remainingUses <= 0) {
        tx.update(codeRef, { status: "used_up" });
        return { ok: false, errorCode: "USED_UP" as RedeemErrorCode };
      }

      const alreadyUsed = (codeData.usedLogs ?? []).some(
        (log) => log.resultId === resultId,
      );
      if (alreadyUsed) {
        return { ok: false, errorCode: "ALREADY_USED" as RedeemErrorCode };
      }

      const resultSnap = await tx.get(resultRef);
      if (!resultSnap.exists) {
        return { ok: false, errorCode: "NOT_FOUND" as RedeemErrorCode };
      }
      const resultData = resultSnap.data() as ResultData;
      const finalText =
        (resultData.fullText ?? "").replace(/\*\*/g, "").trim() || generatedText;

      const newRemainingUses = codeData.remainingUses - 1;
      const newStatus = newRemainingUses <= 0 ? "used_up" : "active";

      const rawSpread = resultData.spreadType ?? resultData.type ?? "";
      const mode: "single" | "three" | "unknown" =
        rawSpread === "three" || rawSpread === "three_card" ? "three"
        : rawSpread === "single" || rawSpread === "tarot" || rawSpread === "single_tarot" ? "single"
        : "unknown";

      const logEntry = {
        usedAt: new Date(),
        resultId,
        question: resultData.question ?? "",
        spreadType: resultData.type ?? "tarot",
        mode,
        source: "web" as const,
        remainingUsesAfter: newRemainingUses,
      };

      tx.update(codeRef, {
        remainingUses: newRemainingUses,
        status: newStatus,
        usedLogs: FieldValue.arrayUnion(logEntry),
      });

      tx.update(resultRef, { unlocked: true, fullText: finalText });

      return { ok: true, remainingUses: newRemainingUses, fullText: finalText };
    });

    if (!txResult.ok) {
      return NextResponse.json(
        { ok: false, errorCode: txResult.errorCode },
        { status: 400 },
      );
    }

    return NextResponse.json({
      ok: true,
      remainingUses: txResult.remainingUses,
      fullText: txResult.fullText,
    });
  } catch (err) {
    console.error("[redeem/validate] error:", err);
    if (isQuotaError(err)) {
      return NextResponse.json(
        { ok: false, errorCode: "SERVER_ERROR" as RedeemErrorCode, error: DB_BUSY_MESSAGE },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { ok: false, errorCode: "SERVER_ERROR" as RedeemErrorCode },
      { status: 500 },
    );
  }
}
