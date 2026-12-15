import { Suspense } from "react";
import { LineConnectClient } from "./LineConnectClient";

export default function LineConnectPage() {
  return (
    <Suspense
      fallback={
        <main className="star-field flex min-h-screen items-center justify-center px-5 text-center text-[#f2ead8]">
          <div className="state-loading" role="status">
            <span className="spinner" /> 正在連接 LINE，請稍候…
          </div>
        </main>
      }
    >
      <LineConnectClient />
    </Suspense>
  );
}
