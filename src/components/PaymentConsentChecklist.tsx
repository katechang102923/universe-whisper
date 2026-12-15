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
    <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.045] p-3 text-left shadow-[0_12px_28px_rgba(4,7,26,0.12)]">
      <label className="flex gap-2.5 text-xs leading-5 text-moon/64">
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
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/25 bg-midnight/80 accent-[#d8bd70]"
        />
        <span>
          我已滿 18 歲（或經監護人同意），並理解本服務為付款後立即產生之個人化數位內容，產出後除系統錯誤、重複扣款或未成功提供內容外，不提供任意取消或退款。
        </span>
      </label>
    </div>
  );
}
