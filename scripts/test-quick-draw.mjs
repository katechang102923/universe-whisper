// 快速免費抽牌模式邏輯測試（不呼叫 AI、不需網路）
// 用法：node scripts/test-quick-draw.mjs
// 檢查：預設快速模式、2～3 次點擊路徑且不強制填問題、價格一處呈現、
//       免費解讀含關鍵字／主題下一步／問題呼應（有填才呼應）、不保證結果。

import { tarotCards } from "../src/data/tarotCards.ts";
import { buildFreeSummary } from "../src/lib/readingCopy.ts";
import {
  DEFAULT_DRAW_STYLE,
  QUICK_DRAW_PRICE_LINE,
  quickDrawClickPath,
  resolveDrawStyle,
} from "../src/lib/quickDrawFlow.ts";

let failures = 0;
function check(label, condition, detail = "") {
  if (!condition) {
    failures += 1;
    console.error(`✗ ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    console.log(`✓ ${label}`);
  }
}

// ── 模式與點擊路徑 ──────────────────────────────────────────────────────────
check("預設快速模式", DEFAULT_DRAW_STYLE === "quick");
check("resolveDrawStyle 預設 quick", resolveDrawStyle(undefined) === "quick");
check("resolveDrawStyle 可切儀式", resolveDrawStyle("ritual") === "ritual");
check("resolveDrawStyle 未知值回 quick", resolveDrawStyle("x") === "quick");

const direct = quickDrawClickPath();
check("直接抽 2 次點擊", direct.length === 2, direct.join("→"));
const withTopic = quickDrawClickPath({ topicChosen: true });
check("選主題後抽 3 次點擊", withTopic.length === 3, withTopic.join("→"));
check(
  "點擊路徑不強制填問題／註冊",
  ![...direct, ...withTopic].some((s) => /問題|註冊|登入/.test(s)),
);

// ── 價格透明一處 ────────────────────────────────────────────────────────────
for (const price of ["NT$49", "NT$220", "NT$350", "每日免費一次"]) {
  check(`價格行含 ${price}`, QUICK_DRAW_PRICE_LINE.includes(price));
}

// ── 免費解讀文案組裝 ────────────────────────────────────────────────────────
const toCard = (card, orientation = "upright") => ({
  ...card,
  orientation,
  orientationLabel: orientation === "upright" ? "正位" : "逆位",
  cosmicMessage: "",
});
const sample = toCard(tarotCards[0]);

for (const topic of ["愛情", "工作", "生活", "財運"]) {
  const { message, reminder } = buildFreeSummary([sample], topic);
  check(`${topic} 含牌面關鍵字`, message.includes("關鍵字"), message);
  check(`${topic} 含具體下一步`, message.includes("下一步可以先這樣做："), message);
  check(`${topic} 沒填問題不假裝呼應`, !message.includes("你問的是"), message);
  check(`${topic} 保留完整解讀差異`, reminder.includes("完整解讀"), reminder);
  check(
    `${topic} 不保證結果／不讀心`,
    !/保證復合|一定會回來|他心裡想的是/.test(message),
    message,
  );
}

const asked = buildFreeSummary([sample], "愛情", "我該主動聯繫他嗎？");
check("有填問題會呼應原文", asked.message.includes("我該主動聯繫他嗎"), asked.message);
check("呼應時明說不讀心不保證", asked.message.includes("不替任何人讀心"), asked.message);

const longQ = buildFreeSummary([sample], "工作", "這".repeat(80));
check("長問題截斷呼應", longQ.message.includes("…"), longQ.message.slice(0, 80));

// 財運依問題子語境選句
const invest = buildFreeSummary([sample], "財運", "台股現在適合進場嗎？");
const general = buildFreeSummary([sample], "財運");
check("財運投資問題走投資語境", invest.message.includes("投資語境"), invest.message);
check("財運沒填問題走一般語境", general.message.includes("財運語境"), general.message);

// 三張牌：每張關鍵字＋問題呼應＋下一步
const three = buildFreeSummary(
  [toCard(tarotCards[0]), toCard(tarotCards[1], "reversed"), toCard(tarotCards[2])],
  "工作",
  "我該不該換工作？",
);
check("三張牌呼應問題", three.message.includes("我該不該換工作"), three.message);
check(
  "三張牌每張有關鍵字",
  (three.message.match(/關鍵字：/g) ?? []).length === 3,
  three.message,
);
// 有填問題時以問題小行動為唯一下一步（2026-12-23 清單 08），不再接通用 closing
check("三張牌含下一步", three.message.includes("小行動：") && !three.message.includes("下一步可以先這樣做："), three.message);

if (failures) {
  console.error(`\n${failures} quick-draw checks failed.`);
  process.exit(1);
}
console.log("\nAll quick-draw checks passed.");
