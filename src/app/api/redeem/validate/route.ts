import { NextRequest, NextResponse } from "next/server";
import { createHash, randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import {
  REDEEM_CODES_COLLECTION,
  type RedeemCodeData,
  type RedeemErrorCode,
} from "@/lib/redeemCodes";
import { LINE_RESULTS_COLLECTION } from "@/lib/lineResults";
import { DB_BUSY_MESSAGE, isQuotaError } from "@/lib/apiErrors";
import {
  evaluateClaim,
  evaluateRedeem,
  generateOnceWithClaim,
  type RedeemClaimRecord,
} from "@/lib/redeemRetry";

export const runtime = "nodejs";

/** 同筆解鎖處理中 claim（跨執行個體共用，防並行重複生成） */
const REDEEM_CLAIMS_COLLECTION = "redeemClaims";
/** claim 租約：生成逾時未完成可被接手復原，避免卡死 */
const CLAIM_LEASE_MS = 120_000;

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
    // 同筆重試（含最後一次解鎖後回應遺失）先於零餘額判斷取回原文；
    // 停用／過期仍拒絕。判斷與交易內共用 evaluateRedeem。
    const preDecision = evaluateRedeem(
      { ...codePre, expiresAt: expiresPre },
      resultPre,
      resultId,
    );
    if (preDecision.action === "return_existing") {
      return NextResponse.json({
        ok: true,
        recovered: true,
        remainingUses: preDecision.remainingUses,
        fullText: preDecision.fullText,
      });
    }
    if (preDecision.action === "error") {
      return NextResponse.json(
        { ok: false, errorCode: preDecision.errorCode as RedeemErrorCode },
        { status: 400 },
      );
    }

    // ── 完整解讀付費後才生成（舊結果已有 fullText 則直接使用）────────────────
    // 同筆並行防護：生成前先建立處理中 claim，後到請求等候查回原結果，
    // 只生成一次、只扣一次；生成不在交易函式內（避免重跑重複呼叫）。
    let generatedText = (resultPre.fullText ?? "").replace(/\*\*/g, "").trim();
    let claimRef: FirebaseFirestore.DocumentReference | null = null;
    let claimOwner = "";
    if (!generatedText) {
      claimOwner = randomUUID();
      const claimId = createHash("sha256")
        .update(`${normalizedCode}:${resultId}`)
        .digest("hex");
      claimRef = db.collection(REDEEM_CLAIMS_COLLECTION).doc(claimId);
      const owner = claimOwner;
      const ref = claimRef;

      const checkExisting = async () => {
        const [cSnap, rSnap] = await Promise.all([codeRef.get(), resultRef.get()]);
        if (!cSnap.exists || !rSnap.exists) {
          return { kind: "error" as const, errorCode: "NOT_FOUND" };
        }
        const c = cSnap.data() as RedeemCodeData;
        const exp =
          c.expiresAt instanceof Date
            ? c.expiresAt
            : (c.expiresAt as import("firebase-admin/firestore").Timestamp).toDate();
        const d = evaluateRedeem({ ...c, expiresAt: exp }, rSnap.data() as ResultData, resultId);
        if (d.action === "return_existing") {
          return { kind: "existing" as const, fullText: d.fullText, remainingUses: d.remainingUses };
        }
        if (d.action === "error") return { kind: "error" as const, errorCode: d.errorCode };
        return null;
      };

      const genResult = await generateOnceWithClaim({
        tryAcquire: async () => {
          return db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const existing = snap.exists
              ? (snap.data() as RedeemClaimRecord)
              : null;
            const decision = evaluateClaim(existing, owner, Date.now());
            if (decision === "acquire") {
              tx.set(ref, {
                owner,
                status: "processing",
                resultId,
                expiresAtMs: Date.now() + CLAIM_LEASE_MS,
                updatedAt: new Date(),
              });
              return "acquired" as const;
            }
            return decision;
          });
        },
        checkExisting,
        generate: () => generateFullText(req, resultPre),
        release: async () => {
          await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (snap.exists && (snap.data() as RedeemClaimRecord).owner === owner) {
              tx.delete(ref);
            }
          });
        },
      });

      if (genResult.kind === "existing") {
        return NextResponse.json({
          ok: true,
          recovered: true,
          remainingUses: genResult.remainingUses,
          fullText: genResult.fullText,
        });
      }
      if (genResult.kind === "error") {
        return NextResponse.json(
          { ok: false, errorCode: genResult.errorCode as RedeemErrorCode },
          { status: 400 },
        );
      }
      if (genResult.kind !== "generated") {
        // generation_failed（未扣次）或 timeout（同筆處理中，待前端同筆重試查核）
        return NextResponse.json(
          { ok: false, errorCode: "SERVER_ERROR" as RedeemErrorCode },
          { status: genResult.kind === "timeout" ? 503 : 500 },
        );
      }
      generatedText = genResult.fullText;
    }

    type TxResult =
      | { ok: true; recovered: boolean; remainingUses: number; fullText: string }
      | { ok: false; errorCode: RedeemErrorCode };

    const txResult: TxResult = await db.runTransaction(async (tx) => {
      const claimSnap = claimRef ? await tx.get(claimRef) : null;
      const ownsClaim =
        claimRef !== null &&
        claimSnap !== null &&
        claimSnap.exists &&
        (claimSnap.data() as RedeemClaimRecord).owner === claimOwner;
      const codeSnap = await tx.get(codeRef);
      if (!codeSnap.exists) {
        return { ok: false, errorCode: "NOT_FOUND" as RedeemErrorCode };
      }
      const codeData = codeSnap.data() as RedeemCodeData;
      const expiresAt =
        codeData.expiresAt instanceof Date
          ? codeData.expiresAt
          : (codeData.expiresAt as import("firebase-admin/firestore").Timestamp).toDate();

      // 交易內重讀結果，與預檢共用同一判斷：同筆已解鎖直接取回
      // （含餘額 0），不重新扣次；停用／過期／零餘額新結果仍拒絕。
      const resultSnapEarly = await tx.get(resultRef);
      if (!resultSnapEarly.exists) {
        return { ok: false, errorCode: "NOT_FOUND" as RedeemErrorCode };
      }
      const decision = evaluateRedeem(
        { ...codeData, expiresAt },
        resultSnapEarly.data() as ResultData,
        resultId,
      );
      if (decision.action === "return_existing") {
        if (ownsClaim && claimRef) tx.delete(claimRef);
        return {
          ok: true,
          recovered: true,
          remainingUses: decision.remainingUses,
          fullText: decision.fullText,
        };
      }
      if (decision.action === "error") {
        if (ownsClaim && claimRef) tx.delete(claimRef);
        if (decision.errorCode === "EXPIRED" && codeData.status !== "expired") {
          tx.update(codeRef, { status: "expired" });
        }
        if (decision.errorCode === "USED_UP" && codeData.status !== "used_up") {
          tx.update(codeRef, { status: "used_up" });
        }
        return { ok: false, errorCode: decision.errorCode as RedeemErrorCode };
      }

      const resultData = resultSnapEarly.data() as ResultData;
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

      if (ownsClaim && claimRef) {
        tx.set(
          claimRef,
          { status: "done", updatedAt: new Date() },
          { merge: true },
        );
      }

      return { ok: true, recovered: false, remainingUses: newRemainingUses, fullText: finalText };
    });

    if (!txResult.ok) {
      return NextResponse.json(
        { ok: false, errorCode: txResult.errorCode },
        { status: 400 },
      );
    }

    return NextResponse.json({
      ok: true,
      recovered: txResult.recovered,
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
