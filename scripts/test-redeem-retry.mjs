// 2026-12-23 PR #33 驗收 P1/P2 離線測試（記憶體假 DB，不連正式 Firestore）
// 用法：node scripts/test-redeem-retry.mjs
import {
  classifyRedeemOutcome,
  evaluateClaim,
  evaluateRedeem,
  generateOnceWithClaim,
  REDEEM_PENDING_MESSAGE,
} from "../src/lib/redeemRetry.ts";
import { readJsonResponseStrict } from "../src/lib/readJsonResponse.ts";
import { questionActionOf } from "../src/lib/readingCopy.ts";

let failures = 0;
const check = (label, cond, detail = "") => {
  if (!cond) { failures++; console.error(`✗ ${label} ${detail}`); }
  else console.log(`✓ ${label}`);
};

const future = new Date(Date.now() + 86400000);
const past = new Date(Date.now() - 86400000);

/** 模擬 route 流程：預檢 → 生成 → 交易扣次；回傳 {status, recovered, remainingUses, fullText} */
function makeWorld(initialUses, overrides = {}) {
  const code = {
    status: "active", remainingUses: initialUses, expiresAt: future, usedLogs: [],
    ...overrides,
  };
  const results = new Map();
  let generations = 0;
  function redeem(resultId) {
    if (!results.has(resultId)) results.set(resultId, { fullText: "", unlocked: false });
    const result = results.get(resultId);
    const pre = evaluateRedeem(code, result, resultId);
    if (pre.action === "return_existing")
      return { status: 200, recovered: true, remainingUses: pre.remainingUses, fullText: pre.fullText };
    if (pre.action === "error") return { status: 400, errorCode: pre.errorCode };
    // 生成（只在新解鎖時）
    if (!result.fullText) { generations++; result.fullText = `完整來信-${resultId}`; }
    // 交易內以最新資料重判（與預檢共用 evaluateRedeem）
    const tx = evaluateRedeem(code, result, resultId);
    if (tx.action === "return_existing")
      return { status: 200, recovered: true, remainingUses: tx.remainingUses, fullText: tx.fullText };
    if (tx.action === "error") return { status: 400, errorCode: tx.errorCode };
    code.remainingUses -= 1;
    code.status = code.remainingUses <= 0 ? "used_up" : "active";
    code.usedLogs.push({ resultId });
    result.unlocked = true;
    return { status: 200, recovered: false, remainingUses: code.remainingUses, fullText: result.fullText };
  }
  return { code, results, redeem, generations: () => generations };
}

// 初始 7 / 2 / 1 次：解鎖後丟棄回應，同筆重試取回原文
for (const initial of [7, 2, 1]) {
  const w = makeWorld(initial);
  const first = w.redeem("R1"); // 成功但假設回應遺失
  check(`初始${initial}次首次解鎖扣1次`, first.status === 200 && !first.recovered && first.remainingUses === initial - 1);
  const retry = w.redeem("R1");
  check(`初始${initial}次同筆重試取回原文`, retry.status === 200 && retry.recovered && retry.fullText === first.fullText);
  check(`初始${initial}次重試餘額${initial - 1}不重扣`, retry.remainingUses === initial - 1 && w.code.usedLogs.length === 1);
  check(`初始${initial}次只生成一次`, w.generations() === 1);
}

// 零餘額不能解鎖其他結果
{
  const w = makeWorld(1);
  w.redeem("R1");
  const other = w.redeem("R2");
  check("零餘額其他結果拒絕 USED_UP", other.status === 400 && other.errorCode === "USED_UP");
  check("零餘額拒絕後紀錄仍一筆", w.code.usedLogs.length === 1 && w.generations() === 1);
}

// 停用／過期：同筆重試與新結果都拒絕
for (const [label, overrides, errorCode] of [
  ["停用", { status: "disabled" }, "DISABLED"],
  ["過期狀態", { status: "expired" }, "EXPIRED"],
  ["過期時間", { expiresAt: past }, "EXPIRED"],
]) {
  const w = makeWorld(1);
  w.redeem("R1"); // 先成功解鎖（餘額 0）
  Object.assign(w.code, overrides);
  const retry = w.redeem("R1");
  check(`${label}同筆重試仍拒絕`, retry.status === 400 && retry.errorCode === errorCode);
  const fresh = makeWorld(3, overrides);
  const r = fresh.redeem("R9");
  check(`${label}新結果拒絕`, r.status === 400 && r.errorCode === errorCode);
}

// 已解鎖但原文遺失：不假裝取回
{
  const code = { status: "used_up", remainingUses: 0, expiresAt: future, usedLogs: [{ resultId: "R1" }] };
  const d = evaluateRedeem(code, { fullText: "" }, "R1");
  check("同筆無原文回 ALREADY_USED", d.action === "error" && d.errorCode === "ALREADY_USED");
}

// P2 交接題不誤判同事關係；原題維持
{
  const handover = questionActionOf("我該如何安排交接，讓新同事能順利接手？");
  check("交接題給交接卡動作", handover.includes("交接卡") && !handover.includes("修好") && !handover.includes("打個招呼"), handover);
  const coworker = questionActionOf("我應該怎麼做才能和同事相處得更好？");
  check("同事相處題維持人際小行動", coworker.includes("同事") && !coworker.includes("交接卡"), coworker);
  check("插畫題維持", questionActionOf("我想把平日晚上的時間留給插畫練習，這週可以先調整哪一個習慣？").includes("速寫"));
  check("攝影題維持", questionActionOf("我最近想學習攝影，該從哪裡開始？").includes("順光"));
}

// ── PR #34 複驗 P1：回應分類（先用碼斷線／截斷回應）──────────────────────
{
  check("未收到回應斷線→待確認", classifyRedeemOutcome({ fetchFailed: true }).kind === "uncertain");
  check("回應截斷解析失敗→待確認", classifyRedeemOutcome({ parseFailed: true, httpOk: true }).kind === "uncertain");
  check("SERVER_ERROR→待確認", classifyRedeemOutcome({ httpOk: false, data: { ok: false, errorCode: "SERVER_ERROR" } }).kind === "uncertain");
  check("成功缺原文→待確認", classifyRedeemOutcome({ httpOk: true, data: { ok: true, remainingUses: 0 } }).kind === "uncertain");
  for (const code of ["USED_UP", "EXPIRED", "DISABLED", "NOT_FOUND", "ALREADY_USED"]) {
    const o = classifyRedeemOutcome({ httpOk: false, data: { ok: false, errorCode: code } });
    check(`業務錯誤 ${code} 明確拒絕`, o.kind === "business_error" && o.errorCode === code);
  }
  const ok = classifyRedeemOutcome({ httpOk: true, data: { ok: true, fullText: "原文", remainingUses: 0, recovered: true } });
  check("取回成功含餘額0", ok.kind === "success" && ok.recovered && ok.remainingUses === 0);
  check("待確認文案不誤導", REDEEM_PENDING_MESSAGE.includes("無法確認") && REDEEM_PENDING_MESSAGE.includes("重試這一筆") && !REDEEM_PENDING_MESSAGE.includes("失敗"));
}

// readJsonResponseStrict：截斷／空／正常
{
  const truncated = await readJsonResponseStrict(new Response('{"ok":true,"fullText":"完整來', { status: 200 }));
  check("截斷 JSON 解析失敗", !truncated.ok && truncated.reason === "parse_failed");
  const empty = await readJsonResponseStrict(new Response("", { status: 200 }));
  check("空回應失敗", !empty.ok && empty.reason === "empty");
  const good = await readJsonResponseStrict(new Response(JSON.stringify({ ok: true }), { status: 200 }));
  check("正常 JSON 解析", good.ok && good.data.ok === true);
}

// 先用碼再抽牌：扣次提交後回應遺失→待確認→同筆重試取回（餘額0、一筆紀錄）
{
  const w = makeWorld(1);
  const first = w.redeem("R1"); // 交易已提交，但假設前端沒收到回應
  const outcome = classifyRedeemOutcome({ fetchFailed: true });
  check("先用碼斷線顯示待確認非失敗", outcome.kind === "uncertain" && first.remainingUses === 0);
  const retry = w.redeem("R1");
  check("先用碼同筆重試取回原信", retry.status === 200 && retry.recovered && retry.fullText === first.fullText);
  check("先用碼重試剩餘0不重扣", retry.remainingUses === 0 && w.code.usedLogs.length === 1 && w.generations() === 1);
}

// ── PR #34 複驗 P2：同筆並行只生成一次、扣一次 ─────────────────────────────
{
  check("無 claim 可取得", evaluateClaim(null, "a", 1000) === "acquire");
  check("他人處理中需等候", evaluateClaim({ owner: "b", status: "processing", expiresAtMs: 2000 }, "a", 1000) === "wait");
  check("租約逾時可接手", evaluateClaim({ owner: "b", status: "processing", expiresAtMs: 500 }, "a", 1000) === "acquire");
  check("已完成回 done", evaluateClaim({ owner: "b", status: "done", expiresAtMs: 500 }, "a", 1000) === "done");

  // 記憶體 claim store 模擬 Firestore claim 文件＋交易扣次
  const w = makeWorld(1);
  let claim = null;
  let genCalls = 0;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function concurrentRedeem(owner) {
    const result = { fullText: "", unlocked: false };
    w.results.set("R1", result);
    const gen = await generateOnceWithClaim({
      tryAcquire: async () => {
        const d = evaluateClaim(claim, owner, Date.now());
        if (d === "acquire") { claim = { owner, status: "processing", expiresAtMs: Date.now() + 60000 }; return "acquired"; }
        return d;
      },
      checkExisting: async () => {
        const d = evaluateRedeem(w.code, w.results.get("R1"), "R1");
        if (d.action === "return_existing") return { kind: "existing", fullText: d.fullText, remainingUses: d.remainingUses };
        if (d.action === "error") return { kind: "error", errorCode: d.errorCode };
        return null;
      },
      generate: async () => { genCalls++; await sleep(60); return "完整來信-R1"; },
      release: async () => { if (claim?.owner === owner) claim = null; },
      pollMs: 10,
      waitBudgetMs: 5000,
    });
    if (gen.kind === "existing") return { status: 200, recovered: true, remainingUses: gen.remainingUses, fullText: gen.fullText };
    if (gen.kind !== "generated") return { status: 500, kind: gen.kind };
    // 交易扣次（與 route 相同判斷）
    const r = w.results.get("R1");
    const tx = evaluateRedeem(w.code, r, "R1");
    if (tx.action === "return_existing") return { status: 200, recovered: true, remainingUses: tx.remainingUses, fullText: tx.fullText };
    if (tx.action === "error") return { status: 400, errorCode: tx.errorCode };
    r.fullText = gen.fullText;
    w.code.remainingUses -= 1;
    w.code.status = "used_up";
    w.code.usedLogs.push({ resultId: "R1" });
    r.unlocked = true;
    if (claim?.owner === owner) claim = { ...claim, status: "done" };
    return { status: 200, recovered: false, remainingUses: w.code.remainingUses, fullText: r.fullText };
  }
  const [a, b] = await Promise.all([concurrentRedeem("owner-a"), concurrentRedeem("owner-b")]);
  check("並行兩筆皆成功同原文", a.status === 200 && b.status === 200 && a.fullText === b.fullText);
  check("並行只生成一次", genCalls === 1, `genCalls=${genCalls}`);
  check("並行只扣一次餘額0", w.code.usedLogs.length === 1 && w.code.remainingUses === 0);
  check("並行一筆為取回", a.recovered !== b.recovered);
}

// 生成失敗釋放 claim，後續可重試；等候逾時回 timeout（前端待確認）
{
  let claim = { owner: "dead", status: "processing", expiresAtMs: Date.now() - 1 };
  const takeover = await generateOnceWithClaim({
    tryAcquire: async () => {
      const d = evaluateClaim(claim, "me", Date.now());
      if (d === "acquire") { claim = { owner: "me", status: "processing", expiresAtMs: Date.now() + 60000 }; return "acquired"; }
      return d;
    },
    checkExisting: async () => null,
    generate: async () => "",
    release: async () => { claim = null; },
  });
  check("逾時 claim 接手且生成失敗釋放", takeover.kind === "generation_failed" && claim === null);

  const timeout = await generateOnceWithClaim({
    tryAcquire: async () => "wait",
    checkExisting: async () => null,
    generate: async () => "不應生成",
    release: async () => {},
    sleep: async () => {},
    waitBudgetMs: 0,
  });
  check("等候逾時不生成", timeout.kind === "timeout");
}

if (failures) { console.error(`\n${failures} 項失敗`); process.exit(1); }
console.log("\n全部通過");
