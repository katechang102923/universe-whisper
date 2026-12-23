// 2026-12-23 修正清單 01/02/04/08 邏輯測試（不需網路）
// 用法：node scripts/test-tarot-session.mjs
import {
  captureFormSnapshot,
  clearRecommendedToDraft,
  editQuestion,
  pickRecommended,
  parseReadingFocusTopic,
  resolveRestoredSelection,
  restoreFormSnapshot,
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
// 舊紀錄相容：topic 異常且無原始焦點 → 標題不顯示主題、時間標儲存時間，不用表單補猜
const legacy = resolveRestoredSelection({ ...record, topic: "general", mode: "" }, 3, "愛情");
check("舊紀錄無法確定不補猜", legacy.topicLabel === null && legacy.timeLabel === "儲存時間" && legacy.mode === "three_card");

// 01 舊紀錄衝突：topic 愛情、原始解讀焦點生活 → 優先原始、標儲存時間、資料不變
const conflictRecord = {
  ...record, topic: "愛情",
  fullReading: "🎯 本次問題焦點\n\n生活\n\n🔮 一句話結論\n\n先把晚上留給自己。",
};
check("解析原始焦點主題", parseReadingFocusTopic(conflictRecord.fullReading) === "生活");
for (const formTopic of ["工作", "財運", "愛情", "生活"]) {
  const r = resolveRestoredSelection(conflictRecord, 3, formTopic);
  check(`衝突舊紀錄表單${formTopic}標題仍生活`, r.topicLabel === "生活" && r.topic === "生活");
  check(`衝突舊紀錄表單${formTopic}標儲存時間`, r.timeLabel === "儲存時間" && r.createdAt === record.createdAt && r.question === record.question);
}
// 正常生活紀錄：標題生活、不標儲存時間
const normal = resolveRestoredSelection({ ...record, fullReading: "🎯 本次問題焦點\n\n生活" }, 3, "工作");
check("正常紀錄標題正確", normal.topicLabel === "生活" && normal.timeLabel === "" && !normal.topicConflict);

// 02 回看蓋稿：同主題/跨主題回看後還原表單，新稿逐字保留
for (const [formTopic, restoredTopic] of [["生活", "生活"], ["工作", "生活"]]) {
  let form = { topic: formTopic, mode: "three_card", question: "", selectedRecommended: "", drafts: {} };
  form = { ...form, ...editQuestion(form, "週末約會想去哪裡走走") };
  form = { ...form, drafts: { ...form.drafts, 愛情: "愛情草稿" } };
  const snapshot = captureFormSnapshot(form);
  // 回看檢視：表單被換成舊紀錄內容（不寫草稿）
  const viewing = { topic: restoredTopic, mode: "three_card", question: record.question, selectedRecommended: "", drafts: snapshot.drafts };
  check(`回看檢視不動草稿(${formTopic})`, viewing.drafts[formTopic] === "週末約會想去哪裡走走");
  // 離開回看還原，再切主題來回
  let back = restoreFormSnapshot(snapshot);
  check(`離開回看新稿逐字保留(${formTopic})`, back.question === "週末約會想去哪裡走走" && back.topic === formTopic);
  back = switchTopic(back, "愛情");
  check(`切去愛情草稿仍在(${formTopic})`, back.question === "愛情草稿");
  back = switchTopic(back, formTopic);
  check(`切回新稿仍在(${formTopic})`, back.question === "週末約會想去哪裡走走");
}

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
// 08 完整句子：攝影/同事/插畫長題，不斷詞、不接不相干建議
const photo = questionActionOf("我最近想學習攝影，該從哪裡開始？");
check("攝影小行動完整", photo.includes("順光") && photo.includes("逆光") && !photo.includes("習攝影"), photo);
const coworker = questionActionOf("我應該怎麼做才能和同事相處得更好？");
check("同事小行動完整", coworker.includes("同事") && !coworker.includes("才能和同事相處得更好"), coworker);
const illuLong = questionActionOf("我想把平日晚上的時間留給插畫練習，這週可以先調整哪一個習慣？");
check("插畫長題不截斷", illuLong.includes("插畫練習") && !illuLong.includes("…"), illuLong);
for (const [label, q] of [["攝影", "我最近想學習攝影，該從哪裡開始？"], ["同事", "我應該怎麼做才能和同事相處得更好？"], ["插畫", "我想把平日晚上的時間留給插畫練習，這週可以先調整哪一個習慣？"]]) {
  const { message: m } = buildFreeSummary([card, card, card], "生活", q);
  check(`免費三張${label}只有一個主要行動`, !m.includes("整理角落") && !m.includes("回訊息") && !m.includes("下一步可以先這樣做"), m);
  const actionPart = m.slice(m.indexOf("小行動"));
  check(`免費三張${label}無斷詞`, !actionPart.includes("習攝影") && !actionPart.includes("才能和同事"), actionPart);
}

if (failures) { console.error(`\n${failures} 項失敗`); process.exit(1); }
console.log("\n全部通過");
