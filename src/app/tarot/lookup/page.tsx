"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageNavActions } from "@/components/PageNavActions";

type LookupStatus = "idle" | "loading" | "found" | "expired" | "not_found" | "error";

type CardData = {
  name?: string;
  nameZh?: string;
  nameEn?: string;
  orientation?: string;
  orientationLabel?: string;
  position?: string;
};

type LookupResult = {
  resultId: string;
  question: string;
  cards: CardData[];
  shortText: string;
  fullText: string;
  unlocked: boolean;
  createdAt: string | null;
};

export default function TarotLookupPage() {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<LookupStatus>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [result, setResult] = useState<LookupResult | null>(null);
  const [showQuestion, setShowQuestion] = useState(false);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;

    setStatus("loading");
    setErrorMsg("");
    setResult(null);
    setShowQuestion(false);

    try {
      const res = await fetch(`/api/tarot/lookup?code=${encodeURIComponent(trimmed)}`);
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        expired?: boolean;
        resultId?: string;
        question?: string;
        cards?: CardData[];
        shortText?: string;
        fullText?: string;
        unlocked?: boolean;
        createdAt?: string | null;
        error?: string;
      };

      if (res.status === 429) {
        setErrorMsg("查詢過於頻繁，請稍後再試。");
        setStatus("error");
        return;
      }

      if (res.status === 410 || data.expired) {
        setStatus("expired");
        return;
      }

      if (!res.ok || !data.ok || !data.resultId) {
        setStatus("not_found");
        setErrorMsg(data.error || "找不到這組驗證碼，可能已過期或輸入錯誤。");
        return;
      }

      setResult({
        resultId: data.resultId,
        question: data.question ?? "",
        cards: data.cards ?? [],
        shortText: data.shortText ?? "",
        fullText: data.fullText ?? "",
        unlocked: data.unlocked === true,
        createdAt: data.createdAt ?? null,
      });
      setStatus("found");
    } catch {
      setErrorMsg("查詢時發生錯誤，請稍後再試。");
      setStatus("error");
    }
  }

  function reset() {
    setStatus("idle");
    setErrorMsg("");
    setResult(null);
    setCode("");
    setShowQuestion(false);
  }

  return (
    <AppShell>
      <section className="mx-auto w-full max-w-[1120px] py-5 sm:py-8">
        <PageNavActions className="mb-4" />

        {status !== "found" && (
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_520px] lg:gap-14">
            <div className="min-w-0">
            <p className="eyebrow">結果查詢</p>
            <h1 className="font-display mt-2 text-3xl font-semibold leading-snug text-[#f2ead8] sm:text-[2.75rem]">
              查詢我的塔羅結果
            </h1>
            <p className="mt-4 max-w-xl text-base leading-8 text-[#f2ead8]/84">
              輸入你剛剛抽牌後取得的驗證碼，1 小時內可查詢本次結果。
            </p>
            <div className="mt-6 hidden border-l-2 border-[#c9a86a]/50 pl-4 lg:block">
              <p className="text-base leading-8 text-[#f2ead8]/84">
                驗證碼顯示在抽牌結果頁（格式：UW-XXXXXXX），1 小時內有效。
                也可以直接將驗證碼傳到 LINE 官方帳號{" "}
                <span className="font-semibold text-[#dcc08d]">@453gfmok</span>{" "}
                查詢結果。
              </p>
            </div>
            </div>
            <div className="min-w-0">

            <form onSubmit={(e) => void handleLookup(e)} className="border-t-2 border-[#c9a86a]/60 bg-[#121830] p-5 sm:p-6">
              <label htmlFor="lookup-code" className="sr-only">驗證碼</label>
              <input
                id="lookup-code"
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  if (status !== "idle") setStatus("idle");
                }}
                placeholder="輸入 1 小時內的驗證碼（例如：UW-AB3DEFG）"
                className="field-input font-mono text-lg tracking-wider"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
              />

              <button
                type="submit"
                disabled={status === "loading" || !code.trim()}
                className="btn-primary mt-4 w-full"
              >
                {status === "loading" ? "查詢中…" : "查看結果"}
              </button>
            </form>

            {/* 過期 */}
            {status === "expired" && (
              <div className="state-error mt-6" role="alert">
                <p>驗證碼已過期（有效時間為抽牌後 1 小時），請重新抽牌。</p>
                <button type="button" onClick={reset} className="btn-secondary btn-sm mt-3">
                  重新輸入
                </button>
              </div>
            )}

            {/* 找不到 / 錯誤 */}
            {(status === "not_found" || status === "error") && errorMsg ? (
              <div className="state-error mt-6" role="alert">
                <p>{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => { setStatus("idle"); setErrorMsg(""); }}
                  className="btn-secondary btn-sm mt-3"
                >
                  重新輸入
                </button>
              </div>
            ) : null}

            <div className="mt-6 border-l-2 border-[#c9a86a]/50 pl-4 lg:hidden">
              <p className="text-base leading-8 text-[#f2ead8]/80">
                驗證碼顯示在抽牌結果頁（格式：UW-XXXXXXX），1 小時內有效。
                也可以直接將驗證碼傳到 LINE 官方帳號{" "}
                <span className="font-semibold text-[#dcc08d]">@453gfmok</span>{" "}
                查詢結果。
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/tarot"
                className="btn-secondary"
              >
                重新抽牌
              </Link>
            </div>
            </div>
          </div>
        )}

        {/* 查詢結果 */}
        {status === "found" && result && (
          <div className="mx-auto max-w-[880px] space-y-6">
            <div>
              <p className="eyebrow">查詢結果</p>
              <h1 className="font-display mt-2 text-3xl font-semibold text-[#f2ead8] sm:text-4xl">你的塔羅結果</h1>
            </div>

            {/* 問題 */}
            {result.question && (
              <div className="border-y border-[#c9a86a]/30 px-1 py-2">
                <button
                  type="button"
                  onClick={() => setShowQuestion((v) => !v)}
                  aria-expanded={showQuestion}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left text-sm font-semibold tracking-[0.12em] text-[#dcc08d]"
                >
                  <span>你的問題（預設不顯示）</span>
                  <span aria-hidden="true">{showQuestion ? "收起" : "顯示"}</span>
                </button>
                {showQuestion ? (
                  <p className="share-text mt-2 text-base leading-8 text-[#f2ead8]/85">{result.question}</p>
                ) : null}
              </div>
            )}

            {/* 牌 */}
            {result.cards.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-semibold tracking-[0.12em] text-[#dcc08d]">抽到的牌</p>
                <div className="flex flex-wrap gap-3">
                  {result.cards.map((card, i) => (
                    <div
                      key={i}
                      className="border-t border-[#c9a86a]/35 px-1 py-3 text-base"
                    >
                      {card.position && (
                        <p className="mb-0.5 text-sm text-[#f2ead8]/75">{card.position}</p>
                      )}
                      <p className="break-words font-semibold text-[#f2ead8]">
                        {card.nameZh || card.name || card.nameEn || "未知"}
                      </p>
                      {card.orientationLabel && (
                        <p className="mt-0.5 text-sm text-[#dcc08d]">{card.orientationLabel}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 免費摘要 */}
            {result.shortText && (
              <div className="letter-paper">
                <p className="letter-eyebrow">宇宙訊息摘要（免費）</p>
                <p className="letter-body share-text mt-3">{result.shortText}</p>
              </div>
            )}

            {/* 完整解讀（只在已解鎖時顯示） */}
            {result.unlocked && result.fullText ? (
              <div className="letter-paper">
                <p className="letter-eyebrow">完整／深度解讀</p>
                <h3 className="letter-title mt-2">完整宇宙訊息</h3>
                <div className="letter-body share-text mt-4">
                  {result.fullText.replace(/\*\*/g, "")}
                </div>
              </div>
            ) : !result.unlocked ? (
              <div className="border-t border-[#c9a86a]/35 pt-5">
                <p className="text-base leading-8 text-[#f2ead8]/85">
                  本次為免費摘要版。完整／深度解讀需回到抽牌結果頁，以單次付款自動解鎖，或輸入已購買的宇宙通行碼解鎖（每解鎖一次扣除 1 次）。
                </p>
                <Link href="/tarot" className="btn-primary mt-4">
                  回到抽牌頁
                </Link>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={reset}
                className="btn-secondary"
              >
                查詢其他驗證碼
              </button>
              <Link
                href="/tarot"
                className="btn-secondary"
              >
                重新抽牌
              </Link>
            </div>
          </div>
        )}
      </section>
    </AppShell>
  );
}
