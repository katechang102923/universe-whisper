"use client";

import {
  arePaidConsentsAccepted,
  EMPTY_PAID_CONSENTS,
  type PaidConsentFlags,
} from "@/lib/paidConsents";

export type { PaidConsentFlags };
export { EMPTY_PAID_CONSENTS, arePaidConsentsAccepted };

/**
 * 付款前確認：單一勾選框。
 * 勾選時同時設定後端記錄的三個同意旗標（年齡／付款授權／數位內容），
 * 後端 payload 格式維持不變。
 */
export function PaymentConsentChecklist({
  value,
  onChange,
  disabled = false,
}: {
  value: PaidConsentFlags;
  onChange: (next: PaidConsentFlags) => void;
  disabled?: boolean;
}) {
  const accepted = arePaidConsentsAccepted(value);
  return (
    <div className="mt-4 rounded-md border border-[#c9a86a]/35 bg-[#10162e] p-4 text-left">
      <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm leading-7 text-[#f2ead8]/85">
        <input
          type="checkbox"
          checked={accepted}
          disabled={disabled}
          onChange={(e) =>
            onChange({
              ageAndGuardianConsent: e.target.checked,
              paymentAuthorizationConsent: e.target.checked,
              digitalContentConsent: e.target.checked,
            })
          }
          className="consent-check mt-1"
        />
        <span>
          我已滿 18 歲（或經監護人同意），並理解本服務為付款後立即產生之個人化數位內容，產出後除系統錯誤、重複扣款或未成功提供內容外，不提供任意取消或退款。
        </span>
      </label>
      <p className="mt-2 pl-8 text-sm leading-7 text-[#f2ead8]/75">
        付款前可先閱讀
        <a href="/payment-info" target="_blank" rel="noreferrer" className="mx-1 inline-flex min-h-[44px] items-center text-[#dcc08d] underline underline-offset-4">付款說明</a>
        與
        <a href="/terms#refund-policy" target="_blank" rel="noreferrer" className="mx-1 inline-flex min-h-[44px] items-center text-[#dcc08d] underline underline-offset-4">退款政策</a>
        。
      </p>
    </div>
  );
}
