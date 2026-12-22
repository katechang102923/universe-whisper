// 2026-12-23 修正清單 01/02/04/08 邏輯測試（不需網路）
// 用法：node scripts/test-tarot-session.mjs
import {
  clearRecommendedToDraft,
  editQuestion,
  pickRecommended,
  resolveRestoredSelection,
  shouldSavePaidResult,
  switchTopic,
} from "../src/lib/tarotSession.ts";
import { REFUND_CONSENT_TEXT, REFUND_SUMMARY } from "../src/lib/refundCopy.ts";
import { buildFreeSummary, questionActionOf } from "../src/lib/readingCopy.ts";
import { tarotCards } from "../src/data/tarotCards.ts";

let failures = 0;
const check = (label, cond, detail = "") => {
  if (!cond) { failures++; console.error(`✗ ${label} ${detail}`); }
  else console.log(`✓ ${label}`);
};

// 02 草稿：再點目前主題不清空
let st = { topic: "生活", question: "", selectedRecommended: "", drafts: {} };
st = editQuestion(st, "我想把平日晚上的時間留給插畫練習");
st = switchTopic(st, "生活");
check("再點目前主題保留手寫問題", st.question.includes("插畫練習"));
// 換主題各自保留、切回找回
st = switchTopic(st, "工作");
check("換主題顯示該主題草稿（空）", st.question === "");
st = editQuestion(st, "工作草稿");
st = switchTopic(st, "生活");
check("切回生活找回草稿", st.question.includes("插畫練習"));
st = switchTopic(st, "工作");
check("切回工作找回草稿", st.question === "工作草稿");
// 推薦題不覆寫手寫草稿；切回單張還原草稿
st = switchTopic(st, "生活");
st = pickRecommended(st, "今天宇宙想提醒我什麼？");
check("推薦題成為目前問題", st.question === "今天宇宙想提醒我什麼？");
st = clearRecommendedToDraft(st);
check("清除推薦題還原手寫草稿", st.question.includes("插畫練習"));

// 01 回看：表單預選愛情/工作/財運，回看仍為原紀錄生活三張、時間不變
const record = {
  question: "我想把平日晚上的時間留給插畫練習，這週可以先調整哪一個習慣？",
  mode: "three_card", topic: "生活", createdAt: 1700000000000, refId: "PAY-TEST",
};
for (const formTopic of ["愛情", "工作", "財運"]) {
  const r = resolveRestoredSelection(record, 3, formTopic);
  check(`表單${formTopic}回看仍為生活三張`, r.topic === "生活" && r.mode === "three_card");
  check(`表單${formTopic}回看時間/識別碼不變`, r.createdAt === record.createdAt && r.refId === "PAY-TEST");
}
check("回看不重存紀錄", !shouldSavePaidResult({ isRestoredResult: true, savedKey: "", resultKey: "a,b,c" }));
check("新解讀可存紀錄", shouldSavePaidResult({ isRestoredResult: false, savedKey: "", resultKey: "a,b,c" }));
check("同組牌不重存", !shouldSavePaidResult({ isRestoredResult: false, savedKey: "a,b,c", resultKey: "a,b,c" }));
// 舊紀錄相容：topic 異常/mode 缺失以牌數推斷
const legacy = resolveRestoredSelection({ ...record, topic: "general", mode: "" }, 3, "愛情");
check("舊紀錄相容推斷", legacy.topic === "愛情" && legacy.mode === "three_card");

// 04 退款摘要保留例外
check("退款摘要含例外與客服", REFUND_SUMMARY.includes("系統異常") && REFUND_SUMMARY.includes("重複扣款") && REFUND_SUMMARY.includes("未取得內容") && REFUND_SUMMARY.includes("聯絡客服"));
check("同意文案與摘要一致", REFUND_CONSENT_TEXT.includes("原則上不提供任意退款") && REFUND_CONSENT_TEXT.includes("系統異常"));

// 08 免費版問題相關小行動
const action = questionActionOf("我想把平日晚上的時間留給插畫練習，這週可以先調整哪一個習慣？");
check("小行動與插畫有關", action.includes("插畫"), action);
const card = { ...tarotCards[0], orientation: "upright", orientationLabel: "正位", cosmicMessage: "" };
const { message } = buildFreeSummary([card, card, card], "生活", "我想把平日晚上的時間留給插畫練習");
check("免費三張含插畫小行動", message.includes("插畫") && message.includes("15 分鐘"), message);
check("沒填問題不編小行動", questionActionOf("") === "");

if (failures) { console.error(`\n${failures} 項失敗`); process.exit(1); }
console.log("\n全部通過");
