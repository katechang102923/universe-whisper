/**
 * POST /api/astro-profile/create-order
 * Creates an ECPay order for the astro-profile NT$149 unlock.
 * Entirely separate from tarot redeem codes — stores in "astroProfileOrders" collection.
 */
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import {
  generateCheckMacValue,
  getEcpayCheckoutUrl,
  getEcpayCredentials,
  generateMerchantTradeNo,
  formatEcpayDate,
} from "@/lib/ecpay";
import {
  arePaidConsentsAccepted,
  PAID_CONSENT_VERSION,
  type PaidConsentPayload,
} from "@/lib/paidConsents";

export const runtime = "nodejs";

import { classifyTraffic } from "@/lib/trafficSource";

/** 清理前端傳入的歸因資料並分類來源（訂單建立時保存，付款歸因不依賴返回網址）。 */
function sanitizeAttribution(raw: unknown, req: NextRequest) {
  const a = (raw ?? {}) as Record<string, unknown>;
  const clean = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const utmSource = clean(a.utmSource, 64);
  const utmMedium = clean(a.utmMedium, 64);
  const referrer = clean(a.referrer, 500);
  const cls = classifyTraffic({
    utmSource, utmMedium, referrer,
    siteHost: req.headers.get("host") ?? undefined,
  });
  return {
    utmSource,
    utmMedium,
    utmCampaign: clean(a.utmCampaign, 64),
    utmContent: clean(a.utmContent, 64),
    trafficPlatform: utmSource || referrer ? cls.platform : "未知來源",
    trafficChannel: utmSource || referrer ? cls.channel : "unknown",
    referrer,
    anonymousId: clean(a.anonymousId, 160),
    analyticsSessionId: clean(a.sessionId, 160),
  };
}


const ASTRO_PROFILE_AMOUNT = 149;
const ASTRO_PROFILE_DISPLAY_NAME = "宇宙偷偷話 四核心星座完整解析";

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(req: NextRequest) {
  const { merchantId, hashKey, hashIV, isStage } = getEcpayCredentials();
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://universe-whisper.vercel.app"
  ).replace(/\/$/, "");

  if (!merchantId || !hashKey || !hashIV) {
    return NextResponse.json({ ok: false, error: "PAYMENT_NOT_CONFIGURED" }, { status: 503 });
  }

  try {
    const body = await req.json().catch(() => ({})) as {
      sessionId?: string;
      buyerEmail?: string;
      consents?: PaidConsentPayload;
      attribution?: unknown;
    };
    const { sessionId, buyerEmail, consents, attribution } = body;

    if (!sessionId || typeof sessionId !== "string" || sessionId.length < 8) {
      return NextResponse.json({ ok: false, error: "INVALID_SESSION" }, { status: 400 });
    }
    if (buyerEmail && !isValidEmail(buyerEmail)) {
      return NextResponse.json({ ok: false, error: "INVALID_EMAIL" }, { status: 400 });
    }
    if (!arePaidConsentsAccepted(consents)) {
      return NextResponse.json({ ok: false, error: "MISSING_PAYMENT_CONSENTS" }, { status: 400 });
    }

    const merchantTradeNo = generateMerchantTradeNo();
    const tradeDate = formatEcpayDate(new Date());

    const db = getAdminDb();
    const orderRef = db.collection("astroProfileOrders").doc();
    await orderRef.set({
      id: orderRef.id,
      merchantTradeNo,
      sessionId,
      status: "pending",
      productType: "astro_profile",
      amount: ASTRO_PROFILE_AMOUNT,
      currency: "TWD",
      buyerEmail: buyerEmail ?? null,
      consents: {
        ageAndGuardianConsent: true,
        paymentAuthorizationConsent: true,
        digitalContentConsent: true,
        consentVersion: PAID_CONSENT_VERSION,
        consentAcceptedAt: FieldValue.serverTimestamp(),
        userAgent: typeof consents?.userAgent === "string" ? consents.userAgent.slice(0, 500) : null,
        pagePath: typeof consents?.pagePath === "string" ? consents.pagePath.slice(0, 300) : null,
        tarotMode: "zodiac",
        amount: ASTRO_PROFILE_AMOUNT,
        currency: "TWD",
      },
      createdAt: FieldValue.serverTimestamp(),
      isTest: isStage,
      attribution: sanitizeAttribution(attribution, req),
    });

    const paramsForSign: Record<string, string> = {
      MerchantID: merchantId,
      MerchantTradeNo: merchantTradeNo,
      MerchantTradeDate: tradeDate,
      PaymentType: "aio",
      TotalAmount: String(ASTRO_PROFILE_AMOUNT),
      TradeDesc: "Astro Profile Unlock",
      ItemName: `${ASTRO_PROFILE_DISPLAY_NAME} x1`,
      ReturnURL: `${siteUrl}/api/astro-profile/payment-return`,
      OrderResultURL: `${siteUrl}/api/astro-profile/order-result`,
      ClientBackURL: `${siteUrl}/astro-profile?session=${encodeURIComponent(sessionId)}&order=${encodeURIComponent(merchantTradeNo)}`,
      ChoosePayment: "Credit",
      EncryptType: "1",
      NeedExtraPaidInfo: "Y",
    };

    const checkMacValue = generateCheckMacValue(paramsForSign, hashKey, hashIV);
    const ecpayParams: Record<string, string> = { ...paramsForSign, CheckMacValue: checkMacValue };

    console.log("[astro-profile/create-order]", {
      stage: isStage,
      merchantTradeNo,
      totalAmount: ASTRO_PROFILE_AMOUNT,
      sessionId: sessionId.slice(0, 8) + "...",
    });

    return NextResponse.json({ ok: true, actionUrl: getEcpayCheckoutUrl(), params: ecpayParams, merchantTradeNo });
  } catch (err) {
    console.error("[astro-profile/create-order] error:", err);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
