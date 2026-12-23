// 2026-12-23 PR #33 驗收 P1/P2 離線測試（記憶體假 DB，不連正式 Firestore）
// 用法：node scripts/test-redeem-retry.mjs
import { evaluateRedeem } from "../src/lib/redeemRetry.ts";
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

if (failures) { console.error(`\n${failures} 項失敗`); process.exit(1); }
console.log("\n全部通過");
