import { Suspense } from "react";
import PaymentResultClient from "./PaymentResultClient";

export default function PaymentResultPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="state-loading" role="status">
            <span className="spinner" /> 付款結果確認中，請稍候…
          </div>
        </div>
      }
    >
      <PaymentResultClient />
    </Suspense>
  );
}
