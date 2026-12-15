// 本機文字檢查：解讀文案去 AI 化驗證（不呼叫付費 AI）
// 用法：node scripts/check-reading-copy.mjs
// 檢查：禁用雞湯句、免費解讀/財運牌義/分享標題/收藏句的樣本組合唯一性與長度、
//       prompt 來源的關鍵防呆（投資語境不外溢、不用舊解鎖文案、不給假精確時間）。

import { readFileSync } from "node:fs";
import { tarotCards } from "../src/data/tarotCards.ts";
import {
  buildFreeSummary,
  getFinanceMeaning,
  getShareTitle,
} from "../src/lib/readingCopy.ts";
import {
  composeCollectQuote,
  composeAstroCollectQuote,
  extractShareQuote,
} from "../src/lib/shareStory.ts";
import { ASTRO_PROFILE_TEXTS } from "../src/lib/astroProfileTexts.ts";

const BANNED = [
  "宇宙提醒你", "宇宙想告訴你", "宇宙正在提醒你", "一切都會好",
  "相信自己的光", "答案會慢慢浮現", "把心收回來", "你值得更好的未來",
  "歲月靜好", "被世界溫柔以待", "今晚的信，落在", "對這個問題，牌面傾向是",
  "請確認不是逃避前進", "宇宙要你", "慢慢成為喜歡的樣子",
];

let failures = 0;
function check(label, condition, detail = "") {
  if (!condition) {
    failures += 1;
    console.error(`✗ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}
function bannedIn(text) {
  return BANNED.filter((phrase) => text.includes(phrase));
}

const topics = ["愛情", "工作", "生活", "財運"];
const orientations = ["upright", "reversed"];
const toCopyCard = (card, orientation) => ({
  ...card,
  orientation,
  orientationLabel: orientation === "upright" ? "正位" : "逆位",
  cosmicMessage: "",
});

// ── 免費解讀：78 張 × 4 主題 × 正逆位 ──────────────────────────────────────
const freeMessages = new Set();
let freeTotal = 0;
for (const card of tarotCards) {
  for (const topic of topics) {
    for (const orientation of orientations) {
      const { message, reminder } = buildFreeSummary(
        [toCopyCard(card, orientation)],
        topic,
      );
      freeTotal += 1;
      freeMessages.add(message);
      check(`free banned ${card.nameZh}/${topic}/${orientation}`,
        bannedIn(message).length === 0, bannedIn(message).join(","));
      check(`free mentions card ${card.nameZh}/${topic}/${orientation}`,
        message.includes(card.nameZh));
      check(`free length ${card.nameZh}/${topic}/${orientation}`,
        message.length >= 60 && message.length <= 260, `len=${message.length}`);
      check(`free reminder paid value ${topic}`,
        reminder.includes("完整解讀") && reminder.includes("觀察"));
    }
  }
}
console.log(`free single: ${freeTotal} samples, ${freeMessages.size} unique`);
check("free single uniqueness >= 95%",
  freeMessages.size / freeTotal >= 0.95,
  `${freeMessages.size}/${freeTotal}`);

// 主題不切題抽查：財運免費解讀不可出現愛情語境，工作不可預設離職
for (const card of tarotCards) {
  const finance = buildFreeSummary([toCopyCard(card, "upright")], "財運").message;
  check(`finance no love ${card.nameZh}`,
    !/復合|告白|曖昧|對方主動/.test(finance), finance.slice(0, 60));
  const work = buildFreeSummary([toCopyCard(card, "reversed")], "工作").message;
  check(`work no default resignation ${card.nameZh}`,
    !/離職|履歷|裸辭/.test(work), work.slice(0, 60));
}

// ── 三張免費解讀樣本組合 ────────────────────────────────────────────────────
const threeMessages = new Set();
let threeTotal = 0;
for (let i = 0; i < tarotCards.length; i += 3) {
  const trio = [0, 17, 41].map((offset, idx) => {
    const card = tarotCards[(i + offset) % tarotCards.length];
    return toCopyCard(card, (i + idx) % 2 === 0 ? "upright" : "reversed");
  });
  for (const topic of topics) {
    const { message } = buildFreeSummary(trio, topic);
    threeTotal += 1;
    threeMessages.add(message);
    check(`three banned ${i}/${topic}`, bannedIn(message).length === 0,
      bannedIn(message).join(","));
    check(`three synthesis ${i}/${topic}`, message.includes("整組看下來"));
    for (const card of trio) {
      check(`three mentions ${card.nameZh}`, message.includes(card.nameZh));
    }
  }
}
console.log(`free three: ${threeTotal} samples, ${threeMessages.size} unique`);
check("free three uniqueness = 100%", threeMessages.size === threeTotal);

// ── 財運牌義：同牌組不同牌不可整組共用一句 ──────────────────────────────────
const financeMeanings = new Set();
for (const card of tarotCards) {
  for (const orientation of orientations) {
    for (const kind of ["investment", "investment_decision", "expense_decision", "finance_general"]) {
      const text = getFinanceMeaning(toCopyCard(card, orientation), kind);
      financeMeanings.add(text);
      check(`finance meaning banned ${card.nameZh}`, bannedIn(text).length === 0);
      check(`finance meaning mentions card ${card.nameZh}`, text.includes(card.nameZh));
    }
  }
}
console.log(`finance meanings: ${financeMeanings.size} unique of ${tarotCards.length * 8}`);
check("finance meaning uniqueness = 100%",
  financeMeanings.size === tarotCards.length * 8);

// ── 分享標題 ────────────────────────────────────────────────────────────────
const shareTitles = new Set();
for (const card of tarotCards) {
  for (const topic of topics) {
    for (const orientation of orientations) {
      const title = getShareTitle(topic, toCopyCard(card, orientation));
      shareTitles.add(title);
      check(`share title banned ${card.nameZh}/${topic}`,
        bannedIn(title).length === 0, title);
    }
  }
}
console.log(`share titles: ${shareTitles.size} unique of ${tarotCards.length * 8}`);

// ── 收藏句：單張全牌 + 三張樣本，25–45 字、無禁用句 ─────────────────────────
const quotes = new Set();
let quoteTotal = 0;
const checkQuote = (quote, label) => {
  quoteTotal += 1;
  quotes.add(quote);
  const len = [...quote].length;
  check(`quote length ${label}`, len >= 25 && len <= 45, `${len} ${quote}`);
  check(`quote banned ${label}`, bannedIn(quote).length === 0, quote);
};
for (const card of tarotCards) {
  for (const orientation of orientations) {
    checkQuote(
      composeCollectQuote([{
        nameZh: card.nameZh,
        orientation,
        orientationLabel: orientation === "upright" ? "正位" : "逆位",
        image: card.image,
        id: card.id,
      }]),
      `single ${card.nameZh}/${orientation}`,
    );
  }
}
for (let i = 0; i < tarotCards.length; i += 2) {
  const trio = [0, 23, 52].map((offset, idx) => {
    const card = tarotCards[(i + offset) % tarotCards.length];
    const orientation = (i + idx) % 3 === 0 ? "reversed" : "upright";
    return {
      nameZh: card.nameZh,
      orientation,
      orientationLabel: orientation === "upright" ? "正位" : "逆位",
      image: card.image,
      id: card.id,
    };
  });
  checkQuote(composeCollectQuote(trio), `three ${i}`);
}
console.log(`collect quotes: ${quoteTotal} samples, ${quotes.size} unique`);

// 四核心收藏句
const signs = Object.keys(ASTRO_PROFILE_TEXTS);
for (const sun of signs) {
  for (const moon of signs) {
    const quote = composeAstroCollectQuote([
      { label: "太陽", subtitle: "", sign: sun },
      { label: "月亮", subtitle: "", sign: moon },
      { label: "上升", subtitle: "", sign: signs[(signs.indexOf(sun) + 3) % 12] },
      { label: "金星", subtitle: "", sign: signs[(signs.indexOf(moon) + 5) % 12] },
    ]);
    const len = [...quote].length;
    check(`astro quote length ${sun}/${moon}`, len >= 25 && len <= 45, `${len} ${quote}`);
    check(`astro quote banned ${sun}/${moon}`, bannedIn(quote).length === 0, quote);
  }
}

// extractShareQuote 不應挑中雞湯句
const extracted = extractShareQuote(
  "宇宙提醒你，一切都會好的，相信自己慢慢來。這幾天先看對方實際做了什麼：有沒有主動回覆、說到有沒有做到，這些行動比猜測更能幫你判斷下一步要不要靠近。",
  "", 25, 60,
);
check("extract avoids soup", bannedIn(extracted).length === 0, extracted);

// ── 四核心預寫：無禁用句、無保證未來 ────────────────────────────────────────
for (const [sign, texts] of Object.entries(ASTRO_PROFILE_TEXTS)) {
  for (const [field, text] of Object.entries(texts)) {
    check(`astro text banned ${sign}/${field}`,
      bannedIn(text).length === 0, bannedIn(text).join(","));
    check(`astro text no guarantee ${sign}/${field}`,
      !/(?<!不)一定會|保證|注定|正緣會在/.test(text), text.slice(0, 40));
  }
}

// ── 牌庫預寫：advice 不可與 universeMessage 相同；金錢面向不可整組同句 ──────
const moneyTexts = new Set(tarotCards.map((c) => c.money));
console.log(`money texts: ${moneyTexts.size} unique of ${tarotCards.length}`);
check("money uniqueness = 100%", moneyTexts.size === tarotCards.length);
for (const card of tarotCards) {
  check(`advice differs ${card.nameZh}`, card.advice !== card.universeMessage);
  check(`card copy banned ${card.nameZh}`,
    bannedIn(`${card.uprightMeaning}${card.reversedMeaning}${card.advice}`).length === 0,
    bannedIn(`${card.uprightMeaning}${card.reversedMeaning}${card.advice}`).join(","));
}

// ── prompt 來源防呆 ─────────────────────────────────────────────────────────
const route = readFileSync(new URL("../src/app/api/tarot-reading/route.ts", import.meta.url), "utf8");
check("route: no outdated FB unlock wording", !route.includes("分享 Facebook"));
check("route: single prompt investment spec is conditional", route.includes("isInvestQ"));
check("route: no fabricated 1-3 month timing", !route.includes("較有機會落在未來一到三個月"));
check("route: no mind-reading fallback", !route.includes("對方對你有好感") && !route.includes("對方其實還沒完全放下"));
check("route: free reading uses card meanings", route.includes("cardMeanings"));
const promptConfig = readFileSync(new URL("../src/lib/tarotReadingPromptConfig.ts", import.meta.url), "utf8");
check("prompt: bans 宇宙提醒你 variants", promptConfig.includes("「宇宙提醒你」"));
check("prompt: paid value defined", promptConfig.includes("免費版沒有的東西"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll reading-copy checks passed.");
