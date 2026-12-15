"use client";

import NextImage from "next/image";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ShareTemplateKey } from "@/components/ShareStoryCard";
import { ShareImageModal } from "@/components/ShareImageModal";
import {
  generateShareStoryImage,
  generateThreeCardShareStoryImage,
} from "@/lib/shareStory";
import type { TarotCardFaceData } from "@/components/TarotCardFace";
import { TarotShuffleAnimation } from "./TarotShuffleAnimation";
import { useAuth } from "@/contexts/AuthContext";
import RedeemCodeBlock from "@/components/RedeemCodeBlock";
import EmailResultBlock from "@/components/EmailResultBlock";
import {
  arePaidConsentsAccepted,
  EMPTY_PAID_CONSENTS,
  PaymentConsentChecklist,
  type PaidConsentFlags,
} from "@/components/PaymentConsentChecklist";
import { PAID_CONSENT_VERSION } from "@/lib/paidConsents";
import { readJsonResponse } from "@/lib/readJsonResponse";
import { trackEvent } from "@/lib/trackEvent";
import { normalizePlainText } from "@/lib/textUtils";

type DrawStatus = "idle" | "drawing" | "selecting" | "revealing" | "revealed";
type ReadingStatus = "idle" | "loading" | "done" | "error";
type ReadingTopic = "love" | "career" | "finance" | "general";
type SpreadPosition = "past" | "present" | "future";

/** 最近一次付費結果，暫存於 localStorage */
type LastPaidResult = {
  question: string;
  mode: string;
  topic: string;
  cards: TarotCardFaceData[];
  fullReading: string;
  createdAt: number;
  /** 顯示用交易參考編號，例如 UW-1X2Y3Z */
  refId: string;
};

const ANON_ID_STORAGE_KEY = "cosmic_anon_id";
const FB_SHARE_UNLOCK_STORAGE_KEY = "cosmic_fb_unlock_date";
const LINE_CONNECT_MESSAGE_KEY = "line-connect-message-payload";
const PAID_RESULT_STORAGE_KEY = "universeWhisper:lastPaidTarotResult";
const TAROT_PENDING_PAYMENT_KEY = "tarotPendingPayment";

type TarotPendingPayment = {
  question: string;
  topic: TarotTopicOption;
  mode: string;
  resultId?: string;
  cards?: TarotCardFaceData[];
  paymentPurpose: "tarot_single_draw" | "tarot_unlock_full";
  createdAt: number;
};
const LINE_OA_ID = process.env.NEXT_PUBLIC_LINE_OA_ID ?? "453gfmok";
/** LINE App deep link — 手機有安裝 LINE 時直接跳 App */
const LINE_DEEP_LINK = "line://ti/p/@453gfmok";
/** Web fallback — 桌機或未安裝 LINE 時顯示加好友頁（不跳 QR Code 首頁） */
const LINE_OFFICIAL_ACCOUNT_URL = "https://line.me/R/ti/p/%40453gfmok";
/** @deprecated 用 LINE_OFFICIAL_ACCOUNT_URL */
const LINE_ADD_FRIEND_URL = LINE_OFFICIAL_ACCOUNT_URL;

const PASS_PLANS = [
  { key: "single", label: "宇宙通行碼 單次", price: 49, desc: "原價體驗，可解鎖 1 次" },
  { key: "five",   label: "宇宙通行碼 五次", price: 220, desc: "小資優惠，平均 44 元，約九折，可解鎖 5 次" },
  { key: "ten",    label: "宇宙通行碼 十次", price: 350, desc: "限時最划算，平均 35 元，約七折，可解鎖 10 次" },
] as const;

const modes = [
  { key: "single_tarot", label: "單張牌", description: "接收此刻最靠近你的訊息" },
  { key: "three_card", label: "三張牌", description: "過去、現在、未來的溫柔流動" },
] as const;

const topics = ["愛情", "工作", "生活", "財運"] as const;
type TarotTopicOption = (typeof topics)[number];

const spreadQuestionGroups = {
  愛情: {
    title: "愛情專屬牌陣",
    questions: ["他現在怎麼想我？", "這段關係下一步會如何？", "我該主動靠近嗎？", "對方真正沒說出口的是什麼？"],
  },
  工作: {
    title: "工作專屬牌陣",
    questions: ["目前工作方向適合我嗎？", "近期適合轉職嗎？", "我該如何突破卡關？", "這個合作值得投入嗎？"],
  },
  生活: {
    title: "生活專屬牌陣",
    questions: ["今天宇宙想提醒我什麼？", "我現在最需要放下什麼？", "下一步該往哪裡走？", "近期需要注意什麼？"],
  },
  財運: {
    title: "財運專屬牌陣",
    questions: ["近期財運走向如何？", "現在適合投資嗎？", "我該如何整理支出？", "這個財務決策適合嗎？"],
  },
} satisfies Record<TarotTopicOption, { title: string; questions: readonly string[] }>;

// 單張牌範例問題（依分類）
const singleCardQuestions = {
  愛情: ["他現在怎麼想？", "這段感情值得繼續嗎？", "我該主動靠近嗎？", "對方真正沒說出口的是什麼？"],
  工作: ["我該不該換工作？", "目前方向適合我嗎？", "面試結果會順利嗎？", "我現在卡住的原因是什麼？"],
  生活: ["今天宇宙想提醒我什麼？", "最近狀態低落的原因？", "我該怎麼調整節奏？", "接下來一週需要注意什麼？"],
  財運: ["近期財運走向如何？", "現在適合投資嗎？", "這筆支出適合嗎？", "台股接下來要注意什麼？"],
} satisfies Record<TarotTopicOption, readonly string[]>;

// textarea placeholder 依分類切換
const textareaPlaceholders = {
  愛情: "例如：他現在怎麼想？這段關係下一步？我該主動靠近嗎？",
  工作: "例如：我該不該換工作？目前方向適合我嗎？卡住的原因是什麼？",
  生活: "例如：今天宇宙想提醒我什麼？最近狀態低落的原因？",
  財運: "例如：近期財運如何？現在適合投資嗎？這筆支出適合嗎？",
} satisfies Record<TarotTopicOption, string>;

function toReadingTopic(topic: TarotTopicOption): ReadingTopic {
  if (topic === "財運") return "finance";
  if (topic === "工作") return "career";
  if (topic === "愛情") return "love";
  return "general";
}

function toMeaningTopic(topic: TarotTopicOption) {
  if (topic === "工作") return "work";
  if (topic === "生活") return "life";
  // 財運不再走 work；財運的 topicMeaning 由 getFinanceMeaningForPayload 專責產生
  return "love";
}

// ── 財運專用：問題類型 + 牌組 → 財運 topicMeaning ────────────────────────────
// 財運不走 work 牌義，依子語境（投資 / 泛投資決策 / 支出付款決策 / 一般財運）與牌組（suit）給不同語境。
type FinanceQuestionKind = "investment" | "investment_decision" | "expense_decision" | "finance_general";

// 具體市場 / 標的 / 操作（含標的代碼），不含裸「買 / 賣」避免吃到一般購物題
const FINANCE_INVESTMENT_HINTS = [
  "台股", "美股", "股票", "ETF", "大盤", "股市", "指數",
  "0050", "00878", "00940", "00948", "基金", "加密", "比特幣",
  "買進", "賣出", "進場", "出場", "加碼", "減碼", "停損", "停利",
  "漲", "跌", "持倉", "波段",
] as const;

// 泛投資（無具體標的）：投資決策語境，isInvestment 維持 false、不套股市術語
const FINANCE_INVEST_DECISION_HINTS = [
  "投資", "理財", "適合投資", "該不該投資", "要不要投資", "可以投資嗎",
  "現在投資", "投入資金", "資金配置", "風險承受",
] as const;

// 支出 / 付款決策：值不值得、是否延後、是否分期
const FINANCE_EXPENSE_HINTS = [
  "支出", "花費", "花太多", "付款", "大額付款", "這筆錢", "這筆支出",
  "要不要買", "值不值得買", "要不要先延後", "是否延後", "刷卡", "分期",
] as const;

const FINANCE_GENERAL_HINTS = [
  "收入", "存款", "財運", "錢", "現金流",
] as const;

function getFinanceQuestionKind(question: string): FinanceQuestionKind {
  const q = question || "";
  if (FINANCE_INVESTMENT_HINTS.some((k) => q.includes(k))) return "investment";
  if (FINANCE_INVEST_DECISION_HINTS.some((k) => q.includes(k))) return "investment_decision";
  if (FINANCE_EXPENSE_HINTS.some((k) => q.includes(k))) return "expense_decision";
  if (FINANCE_GENERAL_HINTS.some((k) => q.includes(k))) return "finance_general";
  return "finance_general";
}

/**
 * 財運 topicMeaning（傳給 /api/tarot-reading 的 cards.topicMeaning）。
 * 投資題：允許風險控管語境，但依牌組變化。
 * 一般財運題：收入／支出／現金流／存款／財務壓力，禁止「進場／加碼／停損／量能／支撐壓力」。
 */
function getFinanceMeaningForPayload(card: TarotCardFaceData, kind: FinanceQuestionKind): string {
  const up = card.orientation === "upright";
  if (kind === "investment") {
    switch (card.suit) {
      case "pentacles":
        return up
          ? "投資語境：錢幣牌偏向實際部位與資金，代表手上的資源有撐住的條件，適合用穩健、可控的方式配置，不必急著重押。"
          : "投資語境：錢幣牌逆位提醒資金或部位有壓力，先確認自己能承受的最大風險，把部位控制在安心的範圍。";
      case "wands":
        return up
          ? "投資語境：權杖牌帶著向上的動能，市場情緒偏積極，但動能強波動也大，行動前先設好自己的風險上限。"
          : "投資語境：權杖牌逆位代表動能轉弱或追高過頭，熱度退潮時別逆勢硬撐，先觀察方向再決定加減。";
      case "cups":
        return up
          ? "投資語境：聖杯牌提醒別讓情緒主導買賣，現在心態算穩，但獲利或帳面變化容易牽動情緒，依計畫而非感覺操作。"
          : "投資語境：聖杯牌逆位指向耐心不足、患得患失，越焦慮越容易做錯決定，先讓情緒回穩再看部位。";
      case "swords":
        return up
          ? "投資語境：寶劍牌偏向理性與資訊，適合用數據和條件重新檢視風險，把判斷建立在事實上而非消息面。"
          : "投資語境：寶劍牌逆位提醒資訊雜訊多、判斷易失準，別被單一消息帶著走，先把風險想清楚再行動。";
      case "major":
        return up
          ? "投資語境：大牌指向中期趨勢與週期，這比較是看方向的階段，不適合只盯短線一兩天的漲跌。"
          : "投資語境：大牌逆位代表趨勢還沒站穩、處在週期低點，方向不明時以守為主，等局勢清楚再評估。";
      default:
        return up
          ? "投資語境：牌面偏穩，但仍要控制部位、設好風險上限，依趨勢與量能分批調整，不要一次重押。"
          : "投資語境：牌面偏弱，方向未明，先降低部位、保留現金，等訊號清楚再考慮重新布局。";
    }
  }
  if (kind === "investment_decision") {
    // 泛投資決策（無具體標的）：投資決策／風險承受／資金配置／小額／分批／延後，禁止股市術語
    switch (card.suit) {
      case "pentacles":
        return up
          ? "投資決策：錢幣牌代表你有可動用的本金，條件還算實在，但適合從小額、分批開始，先確認能承受多少波動。"
          : "投資決策：錢幣牌逆位提醒資金準備還不夠穩，先把緊急預備金留好，這筆投入可考慮縮小或延後。";
      case "wands":
        return up
          ? "投資決策：權杖牌帶著想行動的衝勁，可以小額試試，但先設好願意投入的上限，別被一時熱度推著走。"
          : "投資決策：權杖牌逆位代表衝動偏高，先把想投的念頭緩一緩，確認是理性判斷再決定。";
      case "cups":
        return up
          ? "投資決策：聖杯牌提醒投資情緒要穩，這筆投入若讓你安心可以考慮，但仍依計畫小額分批。"
          : "投資決策：聖杯牌逆位指向焦慮或興奮主導決定，先讓情緒回穩，別在不安時做大額投入。";
      case "swords":
        return up
          ? "投資決策：寶劍牌偏理性，適合把預期報酬、風險與資金需求算清楚，再決定投不投、投多少。"
          : "投資決策：寶劍牌逆位提醒資訊或判斷有盲點，先把風險想清楚，這筆投入別急著拍板。";
      case "major":
        return up
          ? "投資決策：大牌指向長期方向，這是看人生階段與資金配置的題，可以規劃但不必急於一時。"
          : "投資決策：大牌逆位代表時機未明、處在週期低點，先以延後或小額為宜，等準備更充足再加大。";
      default:
        return up
          ? "投資決策：先確認風險承受與資金配置，從小額或分批開始，準備更充足再加大投入。"
          : "投資決策：條件還不夠成熟，先以延後或小額試水溫為主，把緊急預備金留好。";
    }
  }
  if (kind === "expense_decision") {
    // 支出／付款決策：值不值得／是否超出負擔／現金流／延後／分期，禁止投資語氣與股市術語
    switch (card.suit) {
      case "pentacles":
        return up
          ? "支出決策：錢幣牌看實際負擔，這筆支出若在預算內、不動到存款，可以考慮。"
          : "支出決策：錢幣牌逆位提醒會壓到現金流或存款，先確認必要性，必要時延後或分期。";
      case "wands":
        return up
          ? "支出決策：權杖牌帶著想買的衝動，先分清是需要還是想要，真的需要再出手。"
          : "支出決策：權杖牌逆位代表衝動消費偏高，先把這筆花費緩一緩，避免買完就後悔。";
      case "cups":
        return up
          ? "支出決策：聖杯牌指向這筆花費和心情有關，若是真實需求可以買，先別讓情緒做主。"
          : "支出決策：聖杯牌逆位偏情緒性消費，先看清是不是在補情緒，再決定要不要付。";
      case "swords":
        return up
          ? "支出決策：寶劍牌偏理性，適合把付款條件、能不能分期或退算清楚再決定。"
          : "支出決策：寶劍牌逆位提醒條款或費用可能沒看清，先確認細節，別急著刷下去。";
      case "major":
        return up
          ? "支出決策：大牌代表這是較重大的支出，看的是長期影響，值得就投，但先想清楚。"
          : "支出決策：大牌逆位建議這筆大額支出先延後，等預算和時機更穩再決定。";
      default:
        return up
          ? "支出決策：先確認值不值得、是否超出負擔，不影響緊急預備金再決定。"
          : "支出決策：先確認是否影響現金流，必要時延後或分期，避免單筆壓力過大。";
    }
  }
  // 一般財運題（禁止股市操作術語）
  switch (card.suit) {
    case "pentacles":
      return up
        ? "財運語境：錢幣牌指向收入、存款與現金流，現在的實際資源有餘裕，適合趁機把財務結構整理清楚、把能存的留住。"
        : "財運語境：錢幣牌逆位提醒現金流被某筆固定支出卡住，先盤點數字，找出最大的支出漏洞補起來。";
    case "wands":
      return up
        ? "財運語境：權杖牌帶著開源動能，適合主動為收入做點事（副業、接案、整理可變現的資源），但要量力而為。"
        : "財運語境：權杖牌逆位提醒衝動花費或想衝的念頭讓錢留不住，先把計畫想清楚，確認真的需要再花。";
    case "cups":
      return up
        ? "財運語境：聖杯牌談金錢的安全感，當下收支讓你心裡踏實，提醒你把花費和情緒分開，先分清需要與想要。"
        : "財運語境：聖杯牌逆位指向情緒性消費與金錢焦慮，花錢常是在補情緒缺口，看清那份不安來源，壓力會鬆開。";
    case "swords":
      return up
        ? "財運語境：寶劍牌偏向理性檢視，適合把帳單、合約、每一筆固定支出攤開來看清楚，用數字做財務決定。"
        : "財運語境：寶劍牌逆位提醒帳目或決定有沒算清楚的地方，隱藏費用正增加負擔，先確認細節再付、再簽。";
    case "major":
      return up
        ? "財運語境：大牌指向財務大方向與週期，現在是調整資源配置的階段，看的是長期結構，而不是單筆花費。"
        : "財運語境：大牌逆位代表財務週期還在低點，大方向未明，先穩住收支，別急著做重大財務承諾。";
    default:
      return up
        ? "財運語境：先把收入與支出的全貌看清楚，把資源放對位置，財務空間才會慢慢打開。"
        : "財運語境：財務還有些地方沒理清，先守住現金流，把卡住的支出找出來，再決定怎麼動。";
  }
}

function toSpreadPosition(position: TarotCardFaceData["position"]): SpreadPosition | undefined {
  if (position === "過去") return "past";
  if (position === "現在") return "present";
  if (position === "未來") return "future";
  return undefined;
}

function getTodayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date());
}

let fallbackAnonId: string | null = null;

function getOrCreateAnonId(): string {
  try {
    const existing = window.localStorage.getItem(ANON_ID_STORAGE_KEY);
    if (existing) return existing;
    const newId = crypto.randomUUID();
    window.localStorage.setItem(ANON_ID_STORAGE_KEY, newId);
    return newId;
  } catch {
    // localStorage 不可用（無痕／App 內建瀏覽器）時用本次工作階段的隨機 ID，
    // 不可用固定字串，否則所有這類訪客共用同一額度、第一人用掉其餘全被擋。
    try {
      const existing = window.sessionStorage.getItem(ANON_ID_STORAGE_KEY);
      if (existing) return existing;
      const newId = crypto.randomUUID();
      window.sessionStorage.setItem(ANON_ID_STORAGE_KEY, newId);
      return newId;
    } catch {
      fallbackAnonId ??= crypto.randomUUID();
      return fallbackAnonId;
    }
  }
}

function hasUsedFbShareUnlockToday() {
  try {
    return window.localStorage.getItem(FB_SHARE_UNLOCK_STORAGE_KEY) === getTodayKey();
  } catch {
    return false;
  }
}

function markFbShareUnlockLocalStorage() {
  try {
    window.localStorage.setItem(FB_SHARE_UNLOCK_STORAGE_KEY, getTodayKey());
  } catch {
    // localStorage can be unavailable in private modes.
  }
}

// ?????????????????????????????????????????????????????????????????????????????
// Reading parsers
// ?????????????????????????????????????????????????????????????????????????????

type ReadingSection = { title: string; body: string };
const READING_FALLBACK_TEXT = "宇宙正在整理訊息中。";

// 所有可能的 section 標題（支援 emoji 前綴，用裸文字匹配）
const READING_SECTION_TITLES = [
  // 原有
  "宇宙偷偷話",
  "這張牌正在說什麼",
  "你現在的狀態",
  "接下來可以怎麼做",
  "給你的溫柔提醒",
  "7日能量提示",
  "一句專屬祝福",
  // 新增（單張牌）
  "本次問題焦點",
  "一句話結論",
  "針對你的問題",
  "今天可以怎麼做",
  "健康提醒",
  "投資聲明",
  // 新增（三張牌）
  "牌陣總結",
  "第1張牌",
  "第2張牌",
  "第3張牌",
  "三張牌整合訊息",
  "3～7 天行動建議",
];

/** 移除行首 emoji / 符號，取得純文字 */
function stripLeadingSymbols(line: string): string {
  return line.replace(/^[^\p{L}\p{N}\d]+/gu, "").trim();
}

function parseReadingSectionsForDisplay(text: string): ReadingSection[] {
  const cleaned = normalizePlainText(text.replace(/\*\*/g, ""));
  if (!cleaned) return [{ title: "宇宙偷偷話", body: READING_FALLBACK_TEXT }];

  const sections: ReadingSection[] = [];
  let current: ReadingSection | null = null;
  const pushCurrent = () => {
    if (!current) return;
    sections.push({
      title: current.title,
      body: current.body.trim() || READING_FALLBACK_TEXT,
    });
  };

  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const bare = stripLeadingSymbols(line);

    // 找到匹配的 section 標題（支援 emoji 前綴和冒號後綴）
    const matchedTitle = READING_SECTION_TITLES.find((item) => {
      if (bare === item) return true;
      if (bare.startsWith(`${item}：`) || bare.startsWith(`${item} `)) return true;
      if (bare.startsWith(`${item}:`)) return true;
      return false;
    });

    if (matchedTitle) {
      pushCurrent();
      // 標題後的文字（如「第1張牌：目前狀態」取「目前狀態」部分）
      const afterTitle = bare.slice(matchedTitle.length).replace(/^[：: ]+/, "").trim();
      const displayTitle = afterTitle ? `${matchedTitle}：${afterTitle}` : matchedTitle;
      current = { title: displayTitle, body: "" };
      continue;
    }

    if (!current) {
      current = { title: "宇宙偷偷話", body: line };
      continue;
    }

    current.body = [current.body, line].filter(Boolean).join("\n");
  }

  pushCurrent();

  return sections.length
    ? sections
    : [{ title: "宇宙偷偷話", body: READING_FALLBACK_TEXT }];
}

// ── 三張牌解讀的結構化資料 ────────────────────────────────────────────────────

type ThreeCardParsedSections = {
  category: string;
  questionFocus: string;
  overallSummary: string;
  card1: { subtitle: string; body: string };
  card2: { subtitle: string; body: string };
  card3: { subtitle: string; body: string };
  combined: string;
  actionSteps: string;
  reminder: string;
  blessing: string;
  safetyNote: string;
};

function parseThreeCardSections(text: string): ThreeCardParsedSections {
  const result: ThreeCardParsedSections = {
    category: "", questionFocus: "", overallSummary: "",
    card1: { subtitle: "", body: "" },
    card2: { subtitle: "", body: "" },
    card3: { subtitle: "", body: "" },
    combined: "", actionSteps: "", reminder: "", blessing: "", safetyNote: "",
  };
  if (!text.trim()) return result;
  text = normalizePlainText(text);

  type Key = "category" | "qfocus" | "summary" | "c1" | "c2" | "c3" | "combined" | "action" | "reminder" | "blessing" | "safety";
  let current: Key | null = null;
  const lines: string[] = [];

  const flush = () => {
    const body = lines.join("\n").trim();
    lines.length = 0;
    if (!current || !body) return;
    if (current === "category")  result.category      = body;
    if (current === "qfocus")    result.questionFocus  = body;
    if (current === "summary")   result.overallSummary = body;
    if (current === "c1")        result.card1.body      = body;
    if (current === "c2")        result.card2.body      = body;
    if (current === "c3")        result.card3.body      = body;
    if (current === "combined")  result.combined        = body;
    if (current === "action")    result.actionSteps     = body;
    if (current === "reminder")  result.reminder        = body;
    if (current === "blessing")  result.blessing        = body;
    if (current === "safety")    result.safetyNote      = body;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const bare = stripLeadingSymbols(line);

    if (bare.startsWith("本次問題焦點"))              { flush(); current = "category"; }
    else if (bare.startsWith("宇宙偷偷話"))           { flush(); current = "qfocus"; }
    else if (bare.startsWith("牌陣總結"))             { flush(); current = "summary"; }
    else if (bare.match(/^第[1一]張牌/))              {
      flush(); current = "c1";
      result.card1.subtitle = bare.replace(/^第[1一]張牌[：:：]?\s*/, "");
    }
    else if (bare.match(/^第[2二]張牌/))              {
      flush(); current = "c2";
      result.card2.subtitle = bare.replace(/^第[2二]張牌[：:：]?\s*/, "");
    }
    else if (bare.match(/^第[3三]張牌/))              {
      flush(); current = "c3";
      result.card3.subtitle = bare.replace(/^第[3三]張牌[：:：]?\s*/, "");
    }
    else if (bare.includes("三張牌整合"))             { flush(); current = "combined"; }
    else if (bare.includes("行動建議") || bare.includes("3～7") || bare.includes("3~7")) { flush(); current = "action"; }
    else if (bare.includes("溫柔提醒"))               { flush(); current = "reminder"; }
    else if (bare.includes("專屬祝福") || bare.includes("一句祝福")) { flush(); current = "blessing"; }
    else if (bare.includes("健康提醒"))               { flush(); current = "safety"; }
    else if (current)                                  { lines.push(line); }
  }
  flush();

  return result;
}

// ── 完整解讀顯示（P5 精簡）──────────────────────────────────────────────────
// 原則：付費內容連續閱讀、不反覆展開收合；順序固定為綜合解讀 → 個別牌解讀 →
// 針對問題的分析 → 接下來的行動建議 → 心靈收束，收藏與分享沿用下方既有入口，
// 不在每段重複放按鈕。所有原解讀文字都保留，只移除重複的牌名／正逆位標頭、
// 完全相同的重複段落與裝飾分隔線。顯示標題用「傾向」措辭，不宣稱確定第三者
// 想法或預知未來；AI 生成內文本身不改。此處解析僅供顯示，不影響分享圖／LINE
// 共用的 parseThreeCardSections、parseCardSubsections 等邏輯。

function normalizeForReadingDedup(text: string): string {
  return text.replace(/[\s，。、！？：；「」『』（）()…—\-~～·]/g, "");
}

/**
 * 首屏結論只取第一句（精簡結論），其餘留在下方完整解讀。
 * 第一句過長時在子句處收尾，避免右欄被整段結論撐長。
 */
function heroLeadSentence(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return "";
  const m = flat.match(/^[\s\S]*?[。！？]/);
  const sentence = (m ? m[0] : flat).trim();
  if (sentence.length <= 90) return sentence;
  const sub = sentence.slice(0, 90);
  const cut = Math.max(
    sub.lastIndexOf("，"),
    sub.lastIndexOf("；"),
    sub.lastIndexOf("、"),
  );
  return cut > 45 ? `${sub.slice(0, cut)}。` : `${sub}…`;
}

/**
 * 下方完整解讀移除已在首屏顯示的結論首句，其餘原文保留、不重複也不刪減。
 * 以正規化字元比對前綴，容忍標點／空白差異。
 */
function stripHeroLead(body: string, hero: string): string {
  const heroKey = normalizeForReadingDedup(hero);
  if (!heroKey) return body;
  const trimmed = body.trim();
  if (trimmed.startsWith(hero)) {
    return trimmed.slice(hero.length).replace(/^[\s，。、；：]+/, "").trim();
  }
  if (!normalizeForReadingDedup(trimmed).startsWith(heroKey)) return body;
  let matched = 0;
  let i = 0;
  while (i < trimmed.length && matched < heroKey.length) {
    if (normalizeForReadingDedup(trimmed[i])) matched += 1;
    i += 1;
  }
  return trimmed.slice(i).replace(/^[\s，。、；：]+/, "").trim();
}

/** 回傳 keep(body)：完全相同的長段落只保留第一次出現（短句不去重，避免誤刪）。 */
function createReadingDedup() {
  const seen = new Set<string>();
  return (body: string): boolean => {
    const key = normalizeForReadingDedup(body);
    if (key.length < 8) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
}

/** 移除與上方牌面重複的標頭行（牌名（正位／逆位）｜關鍵字：…、單獨關鍵字行）。 */
function stripDuplicateCardHeaderLines(body: string): string {
  return body
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (/^[^\s（(]+（(?:正位|逆位)）(?:\s*[｜|]\s*關鍵字[：:].*)?$/.test(t)) return false;
      if (/^關鍵字[：:]/.test(t)) return false;
      return true;
    })
    .join("\n")
    .trim();
}

type LabeledParagraph = { label?: string; body: string };

/**
 * 依小標籤切段（標籤可獨立一行或同行接內文），標籤前的文字保留為無標籤段落；
 * 只去掉與其他段落完全相同、或被其他段落完整包含的摘要段落，不截斷任何文字。
 */
function splitLabeledParagraphs(
  body: string,
  labels: Record<string, string>,
): LabeledParagraph[] {
  if (!body.trim()) return [];
  let text = body;
  for (const label of Object.keys(labels)) {
    text = text.replace(new RegExp(`([。！？])\\s*(${label}[：:])`, "g"), "$1\n$2");
  }
  const chunks: LabeledParagraph[] = [];
  let current: LabeledParagraph = { body: "" };
  const push = () => {
    const b = current.body.trim();
    if (b) chunks.push({ label: current.label, body: b });
  };
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const bare = stripLeadingSymbols(line);
    const matched = Object.keys(labels).find(
      (label) => bare === label || bare.startsWith(`${label}：`) || bare.startsWith(`${label}:`),
    );
    if (matched) {
      push();
      current = {
        label: labels[matched],
        body: bare.slice(matched.length).replace(/^[：:]\s*/, ""),
      };
      continue;
    }
    current.body = [current.body, line].filter(Boolean).join("\n");
  }
  push();

  const labeledText = normalizeForReadingDedup(
    chunks.filter((c) => c.label).map((c) => c.body).join(""),
  );
  const keep = createReadingDedup();
  return chunks.filter((chunk) => {
    if (!keep(chunk.body)) return false;
    if (!chunk.label) {
      const key = normalizeForReadingDedup(chunk.body.replace(/^摘要[：:]/, ""));
      if (key.length >= 12 && labeledText.includes(key)) return false;
    }
    return true;
  });
}

/** 三張牌「牌陣總結」小標籤對照：首屏精簡結論與下方完整解讀共用，顯示去重才對得上。 */
const OVERALL_SUMMARY_LABELS: Record<string, string> = {
  整體答案: "整體傾向",
  核心判斷: "整體傾向",
  為什麼會這樣: "為什麼會這樣",
  接下來的方向: "接下來的方向",
};

function ReadingGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-[#a9834a]/35 pt-6 first:border-t-0 first:pt-0">
      <h4 className="flex items-center gap-2.5 text-lg font-semibold leading-[1.7] text-[#33241a]">
        <span className="h-4 w-1 shrink-0 rounded-[6px] bg-[#c9a86a]" />
        {title}
      </h4>
      <div className="mt-4 space-y-5">{children}</div>
    </section>
  );
}

function ReadingParagraphs({ body, lead = false }: { body: string; lead?: boolean }) {
  const paragraphs = body.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  return (
    <div className="space-y-3">
      {paragraphs.map((paragraph, i) => (
        <p
          key={i}
          className={
            lead && i === 0
              ? "text-[17px] font-medium leading-[1.8] text-[#3d2c1e] sm:text-lg"
              : "letter-body"
          }
        >
          {paragraph}
        </p>
      ))}
    </div>
  );
}

function ReadingLabeledBlock({
  label,
  body,
  lead = false,
}: {
  label?: string;
  body: string;
  lead?: boolean;
}) {
  return (
    <div>
      {label ? (
        <p className="mb-1.5 text-base font-semibold leading-[1.7] tracking-wide text-[#7a5c2c]">
          {label}
        </p>
      ) : null}
      <ReadingParagraphs body={body} lead={lead} />
    </div>
  );
}

type ReadingDisplayItem = { label?: string; body: string; lead?: boolean };

/**
 * 單張牌完整解讀：依固定順序重排既有段落，連續呈現、不收合。
 * 未知段落不丟棄，保留原標題放進「針對問題的分析」。
 */
function ReadingSectionList({
  text,
  heroConclusion = "",
}: {
  text: string;
  /** 已在首屏（牌旁）顯示的精簡結論；下方完整解讀不再重複顯示同一段。 */
  heroConclusion?: string;
}) {
  const sections = parseReadingSectionsForDisplay(text);
  const baseTitle = (title: string) => title.split(/[：:]/)[0].trim();
  const byTitle = (titles: string[]) =>
    titles.flatMap((title) => sections.filter((s) => baseTitle(s.title) === title));

  const focus = byTitle(["本次問題焦點"]);
  const summary = byTitle(["一句話結論"]);
  const card = byTitle(["這張牌正在說什麼", "這組牌正在說什麼", "你現在的狀態"]);
  const question = byTitle(["針對你的問題", "宇宙偷偷話"]);
  const action = byTitle(["今天可以怎麼做", "接下來可以怎麼做", "7日能量提示", "3～7 天行動建議"]);
  const closing = byTitle(["給你的溫柔提醒", "一句專屬祝福"]);
  const safety = byTitle(["健康提醒", "投資聲明"]);
  const known = new Set(
    [...focus, ...summary, ...card, ...question, ...action, ...closing, ...safety].map((s) =>
      baseTitle(s.title),
    ),
  );
  const other = sections.filter((s) => !known.has(baseTitle(s.title)));

  // 依顯示順序去重：完全相同的段落只出現一次；解析器補的空段落 filler 不顯示。
  // 首屏已顯示的精簡結論先登記，下方不再重複出現（內容仍在首屏，不刪付費內容）。
  const keep = createReadingDedup();
  if (heroConclusion) keep(heroConclusion);
  const toItems = (
    list: ReadingSection[],
    labelFor: (s: ReadingSection) => string | undefined,
    leadFirst = false,
  ): ReadingDisplayItem[] =>
    list
      .map((s, i) => ({
        label: labelFor(s),
        // 首屏只顯示結論首句；下方保留其餘原文，不重複首句。
        body: stripHeroLead(stripDuplicateCardHeaderLines(s.body), heroConclusion),
        lead: leadFirst && i === 0,
      }))
      .filter((item) => item.body && item.body !== READING_FALLBACK_TEXT && keep(item.body));

  const summaryItems = toItems(summary, () => undefined, true);
  const cardItems = toItems(card, (s) =>
    baseTitle(s.title) === "你現在的狀態" ? "你現在的狀態" : undefined,
  );
  const questionItems = [
    ...toItems(question, () => undefined),
    ...toItems(other, (s) => s.title),
  ];
  const actionItems = toItems(action, (s) =>
    action.length > 1 ? baseTitle(s.title) : undefined,
  );
  const closingItems = toItems(closing, (s) =>
    baseTitle(s.title) === "一句專屬祝福" ? "一句專屬祝福" : undefined,
  );
  const safetyItems = toItems(safety, (s) =>
    safety.length > 1 ? baseTitle(s.title) : undefined,
  );
  const focusBody = focus
    .map((s) => s.body.trim())
    .filter((b) => b && b !== READING_FALLBACK_TEXT)
    .join("\n");

  const hasAny =
    Boolean(heroConclusion || focusBody) ||
    summaryItems.length + cardItems.length + questionItems.length +
      actionItems.length + closingItems.length + safetyItems.length >
      0;
  if (!hasAny) {
    return <ReadingParagraphs body={text.trim() || READING_FALLBACK_TEXT} />;
  }

  const renderItems = (items: ReadingDisplayItem[]) =>
    items.map((item, i) => <ReadingLabeledBlock key={i} {...item} />);

  return (
    <div className="space-y-8">
      {focusBody || summaryItems.length ? (
        <ReadingGroup title="綜合解讀">
          {focusBody ? (
            <p className="whitespace-pre-line text-base leading-[1.8] text-[#6b543c]">
              本次問題焦點：{focusBody}
            </p>
          ) : null}
          {renderItems(summaryItems)}
        </ReadingGroup>
      ) : null}

      {cardItems.length ? (
        <ReadingGroup title="這張牌的解讀">{renderItems(cardItems)}</ReadingGroup>
      ) : null}

      {questionItems.length ? (
        <ReadingGroup title="針對問題的分析">{renderItems(questionItems)}</ReadingGroup>
      ) : null}

      {actionItems.length ? (
        <ReadingGroup title="接下來的行動建議">{renderItems(actionItems)}</ReadingGroup>
      ) : null}

      {closingItems.length ? (
        <ReadingGroup title="心靈收束">{renderItems(closingItems)}</ReadingGroup>
      ) : null}

      {safetyItems.length ? (
        <ReadingGroup title={safety.length === 1 ? baseTitle(safety[0].title) : "提醒"}>
          {renderItems(safetyItems)}
        </ReadingGroup>
      ) : null}
    </div>
  );
}

// ── 三張牌解讀：內容解析 helper ──────────────────────────────────────────────

/**
 * 解析每張牌的 body，嘗試拆成三個子段落：
 * 牌面重點 / 對你的問題代表 / 這張牌提醒你
 */
type CardSubsections = {
  core?: string;
  question?: string;
  reminder?: string;
  rawContent: string;
};

// ── 前端：取第一句，最多 maxChars 字 ─────────────────────────────────────────
function clientFirstSentence(text: string, maxChars: number): string {
  if (!text) return text;
  const m = text.match(/^[\s\S]*?[。！？]/);
  const s = (m ? m[0] : text).trim();
  if (s.length <= maxChars) return s;
  const sub = s.slice(0, maxChars);
  const lastPunct = Math.max(sub.lastIndexOf("。"), sub.lastIndexOf("！"), sub.lastIndexOf("？"), sub.lastIndexOf("，"));
  return lastPunct > maxChars / 2 ? sub.slice(0, lastPunct + 1) : sub + "…";
}

// ── 前端：位置偵測提取段落（容許行內混合格式）────────────────────────────────
function clientExtractSection(text: string, sectionName: string, stopNames: string[]): string {
  const markerRe = new RegExp(`${sectionName}[：:]\\s*`);
  const markerM  = text.match(markerRe);
  if (!markerM || markerM.index == null) return "";
  const start = markerM.index + markerM[0].length;
  let end = text.length;
  for (const stop of stopNames) {
    const stopM = text.slice(start).match(new RegExp(`${stop}[：:]`));
    if (stopM?.index != null) end = Math.min(end, start + stopM.index);
  }
  return text.slice(start, end).trim();
}

function parseCardSubsections(body: string): CardSubsections {
  if (!body) return { rawContent: "" };

  // 位置偵測提取（容許行內混合格式，不需強制換行分隔）
  const coreRaw     = clientExtractSection(body, "牌面重點",     ["對你的問題代表", "這張牌提醒你"]);
  const questionRaw = clientExtractSection(body, "對你的問題代表", ["這張牌提醒你"]);
  const reminderRaw = clientExtractSection(body, "這張牌提醒你",  []);

  // 若位置偵測找不到，退回舊版 regex
  const useFallbackRegex = !coreRaw && !questionRaw && !reminderRaw;
  const coreM     = useFallbackRegex ? body.match(/牌面重點[：:]\s*\n?([\s\S]*?)(?=\n\n對你的問題代表[：:]|\n對你的問題代表[：:]|$)/) : null;
  const questionM = useFallbackRegex ? body.match(/對你的問題代表[：:]\s*\n?([\s\S]*?)(?=\n\n這張牌提醒你[：:]|\n這張牌提醒你[：:]|$)/) : null;
  const reminderM = useFallbackRegex ? body.match(/這張牌提醒你[：:]\s*\n?([\s\S]*)$/) : null;

  let core     = (coreRaw     || coreM?.[1])?.trim();
  let question = (questionRaw || questionM?.[1])?.trim();
  const reminder = (reminderRaw || reminderM?.[1])?.trim();

  // ── 硬性長度限制 ─────────────────────────────────────────────────────────────
  // 牌面重點：只取第一句，移除牌名/正逆位前綴，最多 60 字
  if (core) {
    core = core
      .replace(/^[^\n]*（(?:正位|逆位)）[^\n]*/gm, "")
      .replace(/^關鍵字[：:][^\n]*/gm, "")
      .replace(/^這張牌代表[：:]\s*/, "")
      .trim();
    core = clientFirstSentence(core, 60);
  }
  // 對你的問題代表：切斷在「這張牌提醒你」之前
  if (question) {
    const reminderInQ = question.indexOf("這張牌提醒你");
    if (reminderInQ !== -1) question = question.slice(0, reminderInQ).trim();
  }

  if (core || question || reminder) {
    return { core, question, reminder, rawContent: body };
  }

  // 沒有三小段格式 → 移除 header 行（牌名、摘要行），保留訊息本體
  const rawContent = body
    .split("\n")
    .filter((l) => {
      const t = l.trim();
      if (!t) return false;
      if (t.match(/^[\S]+（(?:正位|逆位)）/)) return false;
      if (t.startsWith("摘要：")) return false;
      return true;
    })
    .join("\n")
    .trim();

  return { rawContent: rawContent || body };
}

/**
 * 解析 overallSummary：嘗試拆成「核心判斷」和「為什麼會這樣」兩段
 */
type OverallSummaryParsed = {
  verdict?: string;   // 整體答案
  reason?: string;    // 為什麼會這樣
  direction?: string; // 接下來的方向（新段落）
  raw: string;
};

function parseOverallSummary(text: string): OverallSummaryParsed {
  if (!text) return { raw: "" };
  // 支援「整體答案」（新）和「核心判斷」（舊）兩種標籤
  const verdictM   = text.match(/(?:整體答案|核心判斷)[：:]\s*\n?([\s\S]*?)(?=\n\n?為什麼會這樣[：:]|$)/);
  const reasonM    = text.match(/為什麼會這樣[：:]\s*\n?([\s\S]*?)(?=\n\n?接下來的方向[：:]|$)/);
  const directionM = text.match(/接下來的方向[：:]\s*\n?([\s\S]*)$/);
  const verdict    = verdictM?.[1]?.trim();
  const reason     = reasonM?.[1]?.trim();
  const direction  = directionM?.[1]?.trim();
  if (verdict && reason) return { verdict, reason, direction, raw: text };
  return { raw: text };
}

/**
 * 從 overallSummary 只擷取「整體答案」段落（限動圖用）。
 * 以「行」為單位解析，同時支援有冒號與無冒號的標題格式：
 *   「整體答案：」「整體答案:」「整體答案」（標題獨立一行）
 * - 找到「整體答案」標題後，移除標題本身，開始收集內容。
 * - 遇到下列標題即停止：為什麼會這樣／接下來的方向／心靈收束／牌面提醒／
 *   3～7 天行動建議（含 3~7 變體）／分隔線 ━ ─
 * - trim 掉多餘空白與換行，回傳純文字。
 * 擷取不到時回傳空字串，交由呼叫端決定 fallback。
 */
function extractStoryVerdictFromOverallSummary(overallSummary: string): string {
  if (!overallSummary?.trim()) return "";

  const STOP_HEADERS = [
    "為什麼會這樣", "接下來的方向", "心靈收束", "牌面提醒",
    "3～7 天行動建議", "3~7 天行動建議", "3～7天行動建議", "3~7天行動建議",
  ];
  // 去除行首 emoji / 符號，取得純文字標題
  const strip = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, "").trim();
  const isStop = (bare: string) => STOP_HEADERS.some((h) => bare.startsWith(h));

  const lines = overallSummary.replace(/\r/g, "").split("\n");

  // 先找「整體答案」（或舊標籤「核心判斷」）標題所在行；找不到則從第 0 行開始
  let startLine = 0;
  let foundHeader = false;
  for (let i = 0; i < lines.length; i++) {
    const bare = strip(lines[i].trim());
    if (bare.startsWith("整體答案") || bare.startsWith("核心判斷")) {
      startLine = i;
      foundHeader = true;
      break;
    }
  }

  const out: string[] = [];
  for (let i = startLine; i < lines.length; i++) {
    const line = lines[i].trim();
    const bare = strip(line);

    if (/^[━─]+/.test(line)) break;            // 分隔線即停止

    if (i === startLine && foundHeader) {
      // 標題行：移除「整體答案」/「核心判斷」與其後冒號，保留同行可能殘留的內容
      const after = bare.replace(/^(整體答案|核心判斷)[：:]?\s*/, "").trim();
      if (after) out.push(after);
      continue;
    }

    if (isStop(bare)) break;                    // 後續標題即停止
    if (line) out.push(line);
  }

  return out.join("\n").replace(/\n{2,}/g, "\n").trim();
}

/**
 * 將 actionSteps 文字分組，每個 "Day X～Y｜" 開頭算一組
 */
function groupActionSteps(text: string): Array<{ dayLabel?: string; actionLabel?: string; content: string }> {
  if (!text) return [];

  // 先嘗試用 \n\n 分隔（新格式）
  const byDouble = text.split("\n\n").map((s) => s.trim()).filter(Boolean);
  const groups = byDouble.length > 1 ? byDouble : text.split("\n").filter(Boolean).reduce<string[]>((acc, line) => {
    if (line.match(/^Day\s*\d/)) { acc.push(line); }
    else if (acc.length) { acc[acc.length - 1] += "\n" + line; }
    else { acc.push(line); }
    return acc;
  }, []);

  return groups.map((step) => {
    // Match "Day 1～2｜動詞短語\n内容"
    const m1 = step.match(/^(Day\s*[\d]+[～~–-]+[\d]*)\s*[｜|]\s*([^\n]+)\n([\s\S]+)$/);
    if (m1) return { dayLabel: m1[1].trim(), actionLabel: m1[2].trim(), content: m1[3].trim() };
    // Match "Day 1–2：内容"
    const m2 = step.match(/^(Day\s*[\d]+[～~–-]+[\d]*)[：:\s]+([\s\S]+)$/);
    if (m2) return { dayLabel: m2[1].trim(), content: m2[2].trim() };
    return { content: step };
  });
}

// ── 三張牌完整解讀顯示（P5 精簡）────────────────────────────────────────────
// 顯示專用解析：與共用 parseThreeCardSections 不同，這裡保留標題同行內文、
// 第一個標題前的文字與重複出現的段落（附加而非覆寫），確保已購買內容不遺失；
// 分享圖／LINE 仍用原解析，不受影響。

type ThreeCardDisplaySections = {
  preamble: string;
  category: string;
  questionFocus: string;
  overallSummary: string;
  cards: Array<{ subtitle: string; body: string }>;
  combined: string;
  actionSteps: string;
  reminder: string;
  blessing: string;
  safetyNote: string;
  safetyTitle: string;
  extra: Array<{ title: string; body: string }>;
};

function parseThreeCardSectionsForDisplay(text: string): ThreeCardDisplaySections {
  const result: ThreeCardDisplaySections = {
    preamble: "",
    category: "",
    questionFocus: "",
    overallSummary: "",
    cards: [
      { subtitle: "", body: "" },
      { subtitle: "", body: "" },
      { subtitle: "", body: "" },
    ],
    combined: "",
    actionSteps: "",
    reminder: "",
    blessing: "",
    safetyNote: "",
    safetyTitle: "健康提醒",
    extra: [],
  };
  if (!text.trim()) return result;

  type Field =
    | "preamble" | "category" | "questionFocus" | "overallSummary"
    | "combined" | "actionSteps" | "reminder" | "blessing" | "safetyNote";
  type Target =
    | { kind: "field"; field: Field }
    | { kind: "card"; index: number }
    | { kind: "extra"; title: string };

  // 標籤 → 欄位（長標籤在前，避免被短標籤先匹配）
  const fieldLabels: Array<[string, Field]> = [
    ["本次問題焦點", "category"],
    ["宇宙偷偷話", "questionFocus"],
    ["牌陣總結", "overallSummary"],
    ["一句話結論", "overallSummary"],
    ["三張牌整合訊息", "combined"],
    ["三張牌整合", "combined"],
    ["3～7 天行動建議", "actionSteps"],
    ["3～7天行動建議", "actionSteps"],
    ["3~7 天行動建議", "actionSteps"],
    ["3~7天行動建議", "actionSteps"],
    ["行動建議", "actionSteps"],
    ["今天可以怎麼做", "actionSteps"],
    ["接下來可以怎麼做", "actionSteps"],
    ["給你的溫柔提醒", "reminder"],
    ["溫柔提醒", "reminder"],
    ["一句專屬祝福", "blessing"],
    ["專屬祝福", "blessing"],
    ["一句祝福", "blessing"],
    ["健康提醒", "safetyNote"],
    ["投資聲明", "safetyNote"],
  ];
  // 未歸類的已知段落：保留原標題顯示，不丟棄
  const extraLabels = [
    "針對你的問題",
    "這組牌正在說什麼",
    "這張牌正在說什麼",
    "你現在的狀態",
    "7日能量提示",
    "牌陣解讀",
  ];

  let current: Target = { kind: "field", field: "preamble" };
  const lines: string[] = [];

  const append = (existing: string, body: string) =>
    existing ? `${existing}\n\n${body}` : body;

  const flush = () => {
    const body = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    lines.length = 0;
    if (!body) return;
    if (current.kind === "field") {
      result[current.field] = append(result[current.field], body);
    } else if (current.kind === "card") {
      result.cards[current.index].body = append(result.cards[current.index].body, body);
    } else {
      result.extra.push({ title: current.title, body });
    }
  };

  const cleaned = normalizePlainText(text.replace(/\*\*/g, ""));
  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      if (lines.length) lines.push("");
      continue;
    }
    if (/^[━─\-_=]{3,}$/.test(line)) continue; // 裝飾分隔線
    const bare = stripLeadingSymbols(line);

    const cardMatch = bare.match(/^第([1一2二3三])張牌(?:[：:]\s*(.*))?$/);
    if (cardMatch) {
      flush();
      const index = "1一2二3三".indexOf(cardMatch[1]) >> 1;
      current = { kind: "card", index };
      const rest = (cardMatch[2] ?? "").trim();
      if (rest && rest.length <= 24 && !result.cards[index].subtitle) {
        result.cards[index].subtitle = rest;
      } else if (rest) {
        lines.push(rest);
      }
      continue;
    }

    const fieldHit = fieldLabels.find(
      ([label]) =>
        bare === label ||
        bare.startsWith(`${label}：`) ||
        bare.startsWith(`${label}:`) ||
        bare.startsWith(`${label} `),
    );
    if (fieldHit) {
      flush();
      const [label, field] = fieldHit;
      current = { kind: "field", field };
      if (field === "safetyNote") result.safetyTitle = label;
      const rest = bare.slice(label.length).replace(/^[：:\s]+/, "").trim();
      if (rest) lines.push(rest);
      continue;
    }

    const extraHit = extraLabels.find(
      (label) =>
        bare === label || bare.startsWith(`${label}：`) || bare.startsWith(`${label}:`),
    );
    if (extraHit) {
      flush();
      current = { kind: "extra", title: extraHit };
      const rest = bare.slice(extraHit.length).replace(/^[：:]\s*/, "").trim();
      if (rest) lines.push(rest);
      continue;
    }

    lines.push(line);
  }
  flush();
  return result;
}

function ThreeCardReadingDisplay({
  text,
  cards: spreadCards,
  heroConclusion = "",
}: {
  text: string;
  cards: TarotCardFaceData[];
  /** 已在首屏（三張牌旁）顯示的精簡綜合結論；下方完整解讀不再重複顯示。 */
  heroConclusion?: string;
}) {
  const s = parseThreeCardSectionsForDisplay(text);
  // 三張個別解讀用章節 tab 切換（手機緊湊、桌機同欄寬）；三個 panel 都留在 DOM，
  // 只隱藏未選取者，完整付費內容不刪、切換即看。
  const [activeCardTab, setActiveCardTab] = useState(0);

  // 顯示層去重（內容本身不刪，只避免同一段摘要／結論／建議重複出現）：
  // 完全相同、或被先前段落完整包含的長段落只顯示第一次。
  // 首屏結論先登記；逐張解讀只對「非逐張段落＋自己這張」去重，
  // 不同牌之間相同句子不互刪，避免某張 tab 被掏空。
  const seenKeys: string[] = heroConclusion
    ? [normalizeForReadingDedup(heroConclusion)]
    : [];
  const isDuplicateOf = (body: string, seen: string[]): boolean => {
    const key = normalizeForReadingDedup(body);
    if (key.length < 8) return false;
    return seen.some(
      (prev) => prev === key || (key.length >= 20 && prev.includes(key)),
    );
  };
  const keep = (body: string): boolean => {
    if (isDuplicateOf(body, seenKeys)) return false;
    const key = normalizeForReadingDedup(body);
    if (key.length >= 8) seenKeys.push(key);
    return true;
  };
  const dedupChunks = (chunks: LabeledParagraph[]) =>
    chunks.filter((chunk) => keep(chunk.body));

  const overallChunks = dedupChunks(
    splitLabeledParagraphs(s.overallSummary, OVERALL_SUMMARY_LABELS)
      // 首屏只顯示結論首句；下方保留其餘原文，不重複首句。
      .map((chunk) => ({ ...chunk, body: stripHeroLead(chunk.body, heroConclusion) }))
      .filter((chunk) => chunk.body),
  );
  const preambleBody = s.preamble && keep(s.preamble) ? s.preamble : "";

  const nonCardSeen = [...seenKeys];
  const cardItems = s.cards
    .map((data, idx) => {
      const localSeen = [...nonCardSeen];
      const chunks = splitLabeledParagraphs(
        stripDuplicateCardHeaderLines(data.body),
        {
          牌面重點: "牌面重點",
          對你的問題代表: "對你的問題代表",
          這張牌提醒你: "這張牌提醒你",
        },
      ).filter((chunk) => {
        if (isDuplicateOf(chunk.body, localSeen)) return false;
        const key = normalizeForReadingDedup(chunk.body);
        if (key.length >= 8) localSeen.push(key);
        return true;
      });
      return { data, card: spreadCards[idx], idx, chunks };
    })
    .filter((item) => item.chunks.length > 0);
  // 逐張段落登記進全域去重範圍：後面的分析／建議若整段重述牌義，不再重複顯示。
  for (const item of cardItems) {
    for (const chunk of item.chunks) {
      const key = normalizeForReadingDedup(chunk.body);
      if (key.length >= 8) seenKeys.push(key);
    }
  }
  const activeTab = Math.min(activeCardTab, Math.max(cardItems.length - 1, 0));

  const questionItems: ReadingDisplayItem[] = [
    ...(s.questionFocus ? [{ body: s.questionFocus }] : []),
    ...(s.combined ? [{ label: "三張牌放在一起看", body: s.combined }] : []),
    ...s.extra.map((item) => ({ label: item.title || undefined, body: item.body })),
  ].filter((item) => item.body.trim() && keep(item.body));

  const actionSteps = groupActionSteps(s.actionSteps).filter((step) => keep(step.content));

  const closingItems: ReadingDisplayItem[] = [
    ...(s.reminder ? [{ body: s.reminder }] : []),
    ...(s.blessing ? [{ label: "一句專屬祝福", body: s.blessing }] : []),
  ].filter((item) => keep(item.body));

  const safetyBody = s.safetyNote && keep(s.safetyNote) ? s.safetyNote : "";

  const hasAny =
    Boolean(heroConclusion || s.category || preambleBody || overallChunks.length || safetyBody) ||
    cardItems.length + questionItems.length + actionSteps.length + closingItems.length > 0;
  if (!hasAny) {
    return <ReadingParagraphs body={text.trim() || READING_FALLBACK_TEXT} />;
  }

  return (
    <div className="space-y-8">
      {/* ── 綜合解讀 ── */}
      {s.category || preambleBody || overallChunks.length ? (
        <ReadingGroup title="綜合解讀">
          {s.category ? (
            <p className="whitespace-pre-line text-base leading-[1.8] text-[#6b543c]">
              本次問題焦點：{s.category}
            </p>
          ) : null}
          {preambleBody ? <ReadingParagraphs body={preambleBody} /> : null}
          {overallChunks.map((chunk, i) => (
            <ReadingLabeledBlock
              key={i}
              label={chunk.label}
              body={chunk.body}
              lead={i === 0 && chunk.label === "整體傾向"}
            />
          ))}
        </ReadingGroup>
      ) : null}

      {/* ── 三張牌個別解讀：章節 tab 切換，完整內容都在（未選取 panel 僅隱藏）── */}
      {cardItems.length ? (
        <ReadingGroup title="三張牌個別解讀">
          <div
            role="tablist"
            aria-label="選擇要看的牌"
            className="grid grid-cols-3 gap-2"
          >
            {cardItems.map(({ card, idx }, tabIndex) => (
              <button
                key={idx}
                type="button"
                role="tab"
                id={`tarot-card-tab-${idx}`}
                aria-selected={activeTab === tabIndex}
                aria-controls={`tarot-card-panel-${idx}`}
                onClick={() => setActiveCardTab(tabIndex)}
                className={`min-h-[52px] min-w-0 rounded-[6px] border px-2 py-2 text-center transition active:scale-[0.98] sm:px-3 ${
                  activeTab === tabIndex
                    ? "border-[#8f713c] bg-[#c3a468] text-[#241d33]"
                    : "border-[#a9834a]/50 bg-transparent text-[#5c4423] hover:border-[#a9834a]"
                }`}
              >
                <span className="block text-sm tracking-[0.08em] opacity-80">
                  第 {idx + 1} 張{card?.position ? `・${card.position}` : ""}
                </span>
                <span className="block truncate text-base font-semibold leading-snug sm:text-lg">
                  {card?.name ?? `第 ${idx + 1} 張牌`}
                  {card?.orientationLabel ? (
                    <span className="ml-1 text-sm font-medium">{card.orientationLabel}</span>
                  ) : null}
                </span>
              </button>
            ))}
          </div>
          {cardItems.map(({ data, card, idx, chunks }, tabIndex) => {
            const positionLabel = data.subtitle || card?.position;
            return (
              <article
                key={idx}
                role="tabpanel"
                id={`tarot-card-panel-${idx}`}
                aria-labelledby={`tarot-card-tab-${idx}`}
                hidden={activeTab !== tabIndex}
              >
                <h5 className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-lg font-semibold leading-[1.7] text-[#33241a]">
                  <span className="rounded-[6px] border border-[#a9834a]/60 px-2.5 py-0.5 text-base font-medium tracking-wide text-[#7a5c2c]">
                    第 {idx + 1} 張
                  </span>
                  {card?.name ? <span>{card.name}</span> : null}
                  {card?.orientationLabel ? (
                    <span className="text-base font-medium text-[#7a5c2c]">
                      {card.orientationLabel}
                    </span>
                  ) : null}
                  {positionLabel && positionLabel !== card?.name ? (
                    <span className="text-base font-normal text-[#6b543c]">
                      {positionLabel}
                    </span>
                  ) : null}
                </h5>
                <div className="mt-3 space-y-4">
                  {chunks.map((chunk, i) => (
                    <ReadingLabeledBlock key={i} label={chunk.label} body={chunk.body} />
                  ))}
                </div>
              </article>
            );
          })}
        </ReadingGroup>
      ) : null}

      {/* ── 針對問題的分析 ── */}
      {questionItems.length ? (
        <ReadingGroup title="針對問題的分析">
          {questionItems.map((item, i) => (
            <ReadingLabeledBlock key={i} {...item} />
          ))}
        </ReadingGroup>
      ) : null}

      {/* ── 接下來的行動建議 ── */}
      {actionSteps.length ? (
        <ReadingGroup title="接下來的行動建議">
          <ul className="space-y-4">
            {actionSteps.map((step, i) => (
              <li key={i} className="border-l-2 border-[#c9a86a]/60 pl-4">
                {step.dayLabel || step.actionLabel ? (
                  <p className="mb-1 text-base font-semibold leading-[1.7] text-[#7a5c2c]">
                    {step.dayLabel}
                    {step.actionLabel ? `｜${step.actionLabel}` : ""}
                  </p>
                ) : null}
                <ReadingParagraphs body={step.content} />
              </li>
            ))}
          </ul>
        </ReadingGroup>
      ) : null}

      {/* ── 心靈收束 ── */}
      {closingItems.length ? (
        <ReadingGroup title="心靈收束">
          {closingItems.map((item, i) => (
            <ReadingLabeledBlock key={i} {...item} />
          ))}
        </ReadingGroup>
      ) : null}

      {safetyBody ? (
        <ReadingGroup title={s.safetyTitle}>
          <ReadingParagraphs body={safetyBody} />
        </ReadingGroup>
      ) : null}
    </div>
  );
}

function buildFreeSummary(cards: TarotCardFaceData[], topic?: TarotTopicOption) {
  // 免費基礎解讀（約 110–170 字）：預寫牌義前端組裝，不呼叫 AI。
  // 像朋友來信：先貼著這張牌的關鍵字與正逆位說話，再落到主題裡一個
  // 看得見的觀察點；結尾依牌面不同而不同，不用同一句雞湯收尾，
  // 也不替第三者讀心、不保證未來。
  if (!cards.length) return { message: "", reminder: "" };
  const meaningKey = topic ? toMeaningTopic(topic) : "love";
  const clean = (t?: string) =>
    (t || "")
      .replace(/請確認不是逃避前進/g, "慢下來不等於退開，先看清自己在等什麼")
      .replace(/對這個問題，牌面傾向是/g, "")
      .replace(/今晚的信，落在/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const sentencesOf = (t?: string) =>
    clean(t).match(/[^。！？]+[。！？]/g) ?? [];
  const meaningOf = (card: TarotCardFaceData) => {
    if (topic === "財運") {
      // 財運牌義在 cosmicMessage 後半（依牌組的金錢語境），取那一句
      const financeSentence = sentencesOf(card.cosmicMessage).slice(1).join("");
      if (financeSentence) return financeSentence;
    }
    return clean(
      card.meanings?.[meaningKey]?.[card.orientation] ||
        (card.orientation === "reversed" ? card.reversedMeaning : card.uprightMeaning) ||
        card.cosmicMessage,
    );
  };
  const keywordsOf = (card: TarotCardFaceData) =>
    ((card.orientation === "reversed" ? card.reversedKeywords : card.uprightKeywords) ??
      card.keywords ??
      []).slice(0, 2);
  // 依牌 id 決定結尾版本：同一張牌穩定、不同牌不重複同一句收尾
  const seed = cards.reduce(
    (acc, c) => acc + [...c.id].reduce((a, ch) => a + ch.charCodeAt(0), 0),
    0,
  );
  const pick = (options: string[]) => options[seed % options.length];

  const closings: Record<string, string[]> = {
    愛情: [
      "這幾天先看對方實際做了什麼：有沒有主動、有沒有說到做到，比反覆猜他的心意更能幫你判斷。",
      "先把你最在意的那個小訊號記下來，例如回覆的穩定度或見面的意願，幾天後再一起看，會比今晚猜一整夜清楚。",
      "想靠近或想退開都可以，先選一個你做得到的小動作，例如把一句真心話說清楚，再看對方怎麼回應。",
    ],
    工作: [
      "這幾天先挑一件最小、能完成的事推進，完成了再決定要不要把力氣放到更大的選項上。",
      "先把卡住的那一環寫下來：是資訊不夠、人手不夠，還是你還沒決定？分清楚，力氣才不會白花。",
      "先確認手上真正的籌碼與期限，再決定要衝、要等還是要換方法，別用加班代替判斷。",
    ],
    財運: [
      "先把最近一筆固定支出和手邊可動用的金額看清楚，數字攤開來，下一步就不用靠感覺猜。",
      "大額決定先放一晚，小額的整理今天就能做：把一筆看不懂的支出找出來，先弄懂它。",
      "先守住你能承受的範圍，再談要不要往前一步；留一點餘裕，心裡會穩很多。",
    ],
    生活: [
      "今天先挑一件小事收尾就好，例如整理一個角落或回一則拖很久的訊息，節奏會慢慢回來。",
      "先看看最近最耗你的那件事能不能縮小一半，縮小之後還做不做得動，就是很好的判斷線索。",
      "這幾天留意自己的睡眠和情緒高低點，什麼時候最穩、什麼時候最亂，答案常藏在那個差別裡。",
    ],
  };
  const closing = pick(closings[topic ?? "生活"] ?? closings["生活"]);

  if (cards.length > 1) {
    const positionLabels = ["過去", "現在", "接下來"];
    const lines = cards.slice(0, 3).map((card, i) => {
      const first = sentencesOf(meaningOf(card))[0] ?? "";
      return `${positionLabels[i] ?? card.position ?? ""}是${card.name}${card.orientationLabel}${first ? `，${first}` : "。"}`;
    });
    const message = `${lines.join("")}${closing}`;
    return {
      message,
      reminder:
        "完整來信會把三張牌放在一起看：過去怎麼影響現在、現在卡在哪裡、接下來先做哪一小步，也會對照你寫下的問題慢慢說。",
    };
  }

  const main = cards[0];
  const keywords = keywordsOf(main);
  const lead =
    main.orientation === "reversed"
      ? `${main.name}逆位，關鍵字落在「${keywords.join("、") || "停頓"}」。逆位不是壞消息，比較像這股力量現在卡住或用錯了方向。`
      : `${main.name}正位，關鍵字是「${keywords.join("、") || "方向"}」，這股力量現在是順著走的。`;
  const topicBody = sentencesOf(meaningOf(main)).slice(0, 2).join("");
  // 補一句牌面本身的核心牌義（與主題句不同時），讓來信有真牌義、不只是關鍵字
  const baseSentence =
    sentencesOf(main.orientation === "reversed" ? main.reversedMeaning : main.uprightMeaning)[0] ?? "";
  const withBase =
    baseSentence && !topicBody.includes(baseSentence)
      ? `${lead}${baseSentence}${topicBody}${closing}`
      : `${lead}${topicBody}${closing}`;
  const message = withBase.length > 180 ? `${lead}${topicBody}${closing}` : withBase;
  return {
    message,
    reminder:
      "完整來信會把這張牌和你的問題對照著看：哪裡是牌面呈現的氛圍、哪裡要看實際行動，還有接下來幾天先做哪一小步。",
  };
}

/** 分類標籤，用於分享圖 */
function getTopicShareLabel(topic: TarotTopicOption): string {
  if (topic === "愛情") return "愛情訊息";
  if (topic === "工作") return "工作訊息";
  if (topic === "財運") return "財運訊息";
  return "生活訊息";
}

/** 分類對應的分享圖吸引力標題 */
function getShareTitle(topic: TarotTopicOption, card: TarotCardFaceData | undefined): string {
  const cardDesc = card ? `${card.name}（${card.orientationLabel}）` : "";
  if (topic === "愛情") {
    const titles = [
      "這張牌看見了你對這段關係真正的感受。",
      "不是沒有感覺，而是有些話還沒說清楚。",
      "關鍵不是誰主動，而是這段關係是否值得繼續消耗。",
      "你不是放不下，而是還沒看清楚對方真正的態度。",
    ];
    return (cardDesc ? `${cardDesc}出現，提示你—— ` : "") +
      (card ? titles[card.name.length % titles.length] : titles[0]);
  }
  if (topic === "工作") {
    const titles = [
      "你不是沒有能力，而是方向需要重新確認。",
      "現在不是硬衝的時候，先看清真正卡住你的點。",
      "機會有出現，但你需要先整理自己的籌碼。",
      "這張牌提示你：停下來看清方向，比繼續衝更重要。",
    ];
    return (cardDesc ? `${cardDesc}出現，提示你—— ` : "") +
      (card ? titles[card.name.length % titles.length] : titles[0]);
  }
  if (topic === "財運") {
    const titles = [
      "現在最重要的不是衝動行動，而是看清手上的資源。",
      "這張牌提示你：財務決策需要先穩住風險。",
      "收入與支出的節奏，正在提醒你重新整理優先順序。",
      "投資或花費之前，先確認自己承受風險的位置。",
    ];
    return (cardDesc ? `${cardDesc}出現，提示你—— ` : "") +
      (card ? titles[card.name.length % titles.length] : titles[0]);
  }
  // 生活
  const titles = [
    "你正在轉變，只是還沒完全看清下一步。",
    "現在的混亂，正在逼你看見真正重要的事。",
    "這不是停滯，而是宇宙要你重新整理內在秩序。",
    "這張牌提示你：最需要的不是答案，而是先停下來聽自己。",
  ];
  return (cardDesc ? `${cardDesc}出現，提示你—— ` : "") +
    (card ? titles[card.name.length % titles.length] : titles[0]);
}

/** 將文字壓縮為指定字數範圍的完整句子（不截斷句子） */
function compressToSentences(text: string, minChars: number, maxChars: number): string {
  const clean = text
    .replace(/\*\*/g, "")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  const parts: string[] = [];
  let cur = "";
  for (const ch of clean) {
    cur += ch;
    if (ch === "。" || ch === "！" || ch === "？") {
      parts.push(cur.trim());
      cur = "";
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  let result = "";
  for (const p of parts) {
    const next = result ? result + p : p;
    if (next.length > maxChars) break;
    result = next;
    if (result.length >= minChars) break;
  }
  return result || clean.slice(0, maxChars);
}

function buildStoryCopy(
  card: TarotCardFaceData | undefined,
  fullReading: string,
  freeSummary: { message: string; reminder: string },
  _topic?: TarotTopicOption,
) {
  const sections = fullReading.trim()
    ? parseReadingSectionsForDisplay(fullReading)
    : [];

  // 主要文案優先順序：針對你的問題 → 一句話結論 → 給你的溫柔提醒 → 宇宙偷偷話 → fallback
  const questionAnswerSection = sections.find((s) => s.title.includes("針對你的問題"));
  const conclusionSection     = sections.find((s) => s.title.includes("一句話結論"));
  const reminderSection       = sections.find((s) => s.title.includes("給你的溫柔提醒"));
  const cosmicSection         = sections.find((s) =>
    s.title.includes("宇宙偷偷話") || s.title.includes("這張牌正在說")
  );
  const blessingSection       = sections.find((s) => s.title.includes("一句專屬祝福"));

  const mainSource =
    questionAnswerSection?.body ||
    conclusionSection?.body ||
    reminderSection?.body ||
    cosmicSection?.body ||
    card?.cosmicMessage ||
    freeSummary.message ||
    READING_FALLBACK_TEXT;

  // 壓縮為 2～4 句，約 55～95 字
  const resultText = compressToSentences(mainSource, 55, 95);

  // 下方小字：主文來自「針對你的問題」時，補上溫柔提醒或祝福；否則只用祝福
  const adviceRaw =
    questionAnswerSection
      ? (reminderSection?.body || blessingSection?.body || "")
      : (blessingSection?.body || "");
  const adviceText = adviceRaw.length > 85 ? `${adviceRaw.slice(0, 83)}...` : adviceRaw;

  return {
    resultText: resultText.length > 130 ? `${resultText.slice(0, 128)}...` : resultText,
    adviceText,
  };
}

// ?????????????????????????????????????????????????????????????????????????????
// Canvas story image (client-side 1080?1920 PNG)
// ?????????????????????????????????????????????????????????????????????????????

// ── 共用複製按鈕元件 ──────────────────────────────────────────────────────────

function CopyCodeButton({
  text,
  label,
  copiedLabel,
  feedbackText,
  className,
}: {
  text: string;
  label: string;
  copiedLabel?: string;
  feedbackText?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  function doCopy() {
    if (!text) return;
    const finish = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    };
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(finish).catch(fallback);
    } else {
      fallback();
    }
    function fallback() {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;pointer-events:none";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        finish();
      } catch { /* 靜默失敗 */ }
    }
  }

  return (
    <span className="inline-flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={doCopy}
        className={className ?? `inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] border px-4 py-2 text-base font-medium transition active:scale-95 ${
          copied
            ? "border-[#c9a86a]/70 text-[#dcc08d]"
            : "border-[#c9a86a]/60 text-[#f2ead8] hover:border-[#c9a86a]"
        }`}
      >
        {copied ? <>✓ {copiedLabel ?? "已複製"}</> : <>{label}</>}
      </button>
      {copied && feedbackText ? (
        <span className="text-base text-[#f2ead8]/85">{feedbackText}</span>
      ) : null}
    </span>
  );
}

// ── LINE 驗證碼 UI 元件（純展示，不含任何 LINE API 邏輯）────────────────────

type LineClaimStatus = "idle" | "loading" | "ready" | "checking" | "claimed" | "error";

function LineClaimSection({
  status,
  claimCode,
  error,
  onOpen,
  onCheck,
  onReset,
}: {
  status: LineClaimStatus;
  claimCode: string;
  error: string;
  onOpen: () => void;
  onCheck: () => void;
  onReset: () => void;
}) {
  // 複製驗證碼到剪貼簿，再用 line:// protocol 叫起 LINE App
  function copyAndOpenLine() {
    // 1. 複製驗證碼
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(claimCode).catch(() => fallbackCopy());
    } else {
      fallbackCopy();
    }

    function fallbackCopy() {
      try {
        const ta = document.createElement("textarea");
        ta.value = claimCode;
        ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;pointer-events:none";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      } catch { /* 靜默失敗 */ }
    }

    // 2. 叫起 LINE App（line:// protocol，桌機和手機均支援已安裝 LINE 的情況）
    window.location.href = LINE_DEEP_LINK;
  }

  // ── 已成功兌換 ─────────────────────────────────────────────────────────────
  if (status === "claimed") {
    return (
      <p className="flex min-h-[52px] items-center gap-2 text-base font-medium text-[#7ee2a0]">
        已成功傳送到 LINE！
      </p>
    );
  }

  // ── 錯誤 ───────────────────────────────────────────────────────────────────
  if (status === "error") {
    return (
      <div className="space-y-2">
        <p className="text-base text-[#f0a3a3]">{error}</p>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex min-h-[44px] items-center text-base text-[#dcc08d] underline underline-offset-2 transition hover:text-moon"
        >
          重新申請驗證碼
        </button>
      </div>
    );
  }

  // ── 已產生驗證碼（ready / checking）────────────────────────────────────────
  if (status === "ready" || status === "checking") {
    return (
      <div className="space-y-3">
        <p className="text-base leading-7 text-moon/80">
          這是 LINE 結果驗證碼，用於將本次抽牌結果傳送至 LINE，1 小時有效。與宇宙通行碼（付費購買）無關。
        </p>

        {/* 驗證碼卡片 */}
        <div className="rounded-[8px] border border-[#c9a86a]/50 bg-[#10162e] px-5 py-4 text-center">
          <p className="mb-2 text-base tracking-[0.12em] text-[#f2ead8]/85">LINE 結果驗證碼（1 小時有效）</p>
          <p className="break-all text-2xl font-bold tracking-[0.12em] text-[#dcc08d] select-all sm:text-3xl">
            {claimCode}
          </p>
          <p className="mt-1 text-base text-[#f2ead8]/85">開啟 LINE 後，請按送出。</p>
          <div className="mt-3 flex justify-center">
            <CopyCodeButton
              text={claimCode}
              label="複製驗證碼"
              copiedLabel={`已複製（@${LINE_OA_ID}）`}
              feedbackText={`已複製驗證碼，請貼到 @${LINE_OA_ID} 聊天室。`}
            />
          </div>
        </div>

        {/* 主要按鈕：複製驗證碼 + 開啟官方帳號 */}
        <button
          type="button"
          onClick={copyAndOpenLine}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[6px] px-5 py-3 text-base font-semibold text-white transition hover:opacity-90 active:scale-95 sm:w-auto sm:min-w-[240px]"
          style={{ background: "#047a38" }}
        >
          複製驗證碼並開啟 LINE
        </button>
        <p className="text-base leading-6 text-moon/80">
          LINE 開啟後，請貼上驗證碼並送出，系統會自動回覆結果。
        </p>

        {/* Fallback：加好友連結 */}
        <p className="text-base text-moon/80">
          無法開啟？
          <a
            href={LINE_OFFICIAL_ACCOUNT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-1 inline-flex min-h-[44px] items-center text-[#dcc08d] underline underline-offset-4 hover:text-moon"
          >
            點此加入 @{LINE_OA_ID}
          </a>
        </p>

        {/* 確認狀態按鈕 */}
        <button
          type="button"
          onClick={onCheck}
          disabled={status === "checking"}
          className="inline-flex min-h-[44px] items-center text-base text-[#dcc08d] underline underline-offset-2 transition hover:text-moon disabled:cursor-wait disabled:opacity-60"
        >
          {status === "checking" ? "確認中..." : "我已傳送驗證碼，重新檢查狀態"}
        </button>
        {status === "checking" ? null : (
          <p className="text-base text-moon/80">
            若仍 pending，請確認你已傳到 @{LINE_OA_ID}，且已在 LINE 聊天室按送出。
          </p>
        )}
      </div>
    );
  }

  // ── idle / loading：主按鈕「LINE 收藏」（結果區唯一 LINE 收藏入口）─────────
  // 說明文字在產生驗證碼後才出現，工具列只保留一顆清楚的主按鈕。
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={status === "loading"}
      className="flex min-h-[52px] items-center justify-center gap-2 rounded-[6px] px-6 py-3 text-base font-semibold text-white transition hover:opacity-90 active:scale-95 disabled:cursor-wait disabled:opacity-60"
      style={{ background: "#047a38" }}
    >
      {status === "loading" ? "正在產生驗證碼..." : "LINE 收藏"}
    </button>
  );
}

// ── 三張牌限動圖 Portal Modal ────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────

export function TarotDrawClient({
  initialSpread,
  initialTopic,
  onSpreadChange,
}: {
  initialSpread?: "single" | "three";
  /** 主題頁（感情 / 工作 / 財運）帶入的預選主題 */
  initialTopic?: TarotTopicOption;
  /** 牌陣切換時同步 URL（不重新載入、不捲動） */
  onSpreadChange?: (spread: "single" | "three") => void;
}) {
  const { isAdmin, getIdToken } = useAuth();
  const [mode, setMode] = useState<(typeof modes)[number]["key"]>(
    initialSpread === "three" ? "three_card" : "single_tarot",
  );
  const [topic, setTopic] = useState<TarotTopicOption>(initialTopic ?? "愛情");
  const [question, setQuestion] = useState("");
  const [selectedSpreadQuestion, setSelectedSpreadQuestion] = useState("");
  const [cards, setCards] = useState<TarotCardFaceData[]>([]);
  const [pendingCards, setPendingCards] = useState<TarotCardFaceData[]>([]);
  const [selectedCardIndex, setSelectedCardIndex] = useState<number | null>(null);
  const [status, setStatus] = useState<DrawStatus>("idle");
  const [readingStatus, setReadingStatus] = useState<ReadingStatus>("idle");
  const [fullReading, setFullReading] = useState("");
  const [error, setError] = useState("");
  // FB share unlock state
  const [fbShareUnlocked, setFbShareUnlocked] = useState(false);
  // 初始化時從 localStorage 讀取（lazy initializer，避免 effect 內 setState）
  const [fbShareUnlockUsedToday, setFbShareUnlockUsedToday] = useState(() => hasUsedFbShareUnlockToday());
  const [fbSharePending, setFbSharePending] = useState(false);
  // Paid unlock state
  const [paidUnlocked, setPaidUnlocked] = useState(false);
  const [paidDrawMode, setPaidDrawMode] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<"idle" | "processing" | "success">("idle");
  const [selectedPlan, setSelectedPlan] = useState<typeof PASS_PLANS[number] | null>(null);
  const [purchasedCode, setPurchasedCode] = useState<{
    code: string; displayName: string; totalUses: number; expiresAt: string; planName: string;
  } | null>(null);
  // 購買成功後 Email 寄送
  const [codeEmailInput, setCodeEmailInput] = useState("");
  const [codeEmailStatus, setCodeEmailStatus] = useState<"idle" | "sending" | "sent" | "error" | "not_configured">("idle");
  const [codeCopied, setCodeCopied] = useState(false);
  // 綠界付款：結帳前 Email 輸入 & 錯誤訊息
  const [checkoutEmail, setCheckoutEmail] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [paymentConsents, setPaymentConsents] = useState<PaidConsentFlags>(EMPTY_PAID_CONSENTS);
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false);
  // 抽牌前通行碼輸入
  const [preDrawCode, setPreDrawCode] = useState("");
  const [preDrawCodeChecking, setPreDrawCodeChecking] = useState(false);
  const [preDrawCodeError, setPreDrawCodeError] = useState("");
  // 待扣次數的通行碼（在 draw 成功後扣）
  const [preDrawCodePending, setPreDrawCodePending] = useState("");
  const [codeDeductResult, setCodeDeductResult] = useState<{ remainingUses: number } | null>(null);
  const [codeDeductError, setCodeDeductError] = useState("");
  // LINE delivery state (preserved — kept for openLineConnect compatibility)
  const [lineDeliveryStatus, setLineDeliveryStatus] = useState<
    "idle" | "creating" | "done" | "error"
  >("idle");
  const [lineDeliveryMessage, setLineDeliveryMessage] = useState("");
  const [lineResultId, setLineResultId] = useState("");
  // LINE claim-code flow state
  const [lineClaimStatus, setLineClaimStatus] = useState<
    "idle" | "loading" | "ready" | "checking" | "claimed" | "error"
  >("idle");
  const [lineClaimCode, setLineClaimCode] = useState("");
  const [lineClaimError, setLineClaimError] = useState("");
  // Misc state
  const [drawsRemaining, setDrawsRemaining] = useState<number | null>(null);
  // 分享圖彈窗（單張／三張共用；結果頁不直接放大預覽）
  const [shareModalOpen, setShareModalOpen] = useState(false);
  // 最近一次付費結果（從 localStorage 載入；付費完成後存入）
  // lazy initializer：直接從 localStorage 讀取，避免 mount effect 內 setState
  const [lastPaidResult, setLastPaidResult] = useState<LastPaidResult | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(PAID_RESULT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as LastPaidResult;
      if (parsed.cards?.length && parsed.fullReading) return parsed;
    } catch { /* ignore */ }
    return null;
  });
  const [isRestoredResult, setIsRestoredResult] = useState(false);
  // 免費抽牌存取模式："free" = 已點擊免費抽牌按鈕，"code" = 通行碼啟用
  const [drawAccessMode, setDrawAccessMode] = useState<"free" | "code" | null>(null);
  const paymentTimerRef = useRef<number | null>(null);
  const readingSectionRef = useRef<HTMLElement | null>(null);
  const operationSectionRef = useRef<HTMLElement | null>(null);
  const savedPaidResultKeyRef = useRef("");
  // Ref for the pending code — avoids React 18 batching overwrite issues.
  // Always reflects the latest value regardless of render cycle.
  const preDrawCodeRef = useRef<string>("");
  // 追蹤當前是否為免費抽牌（避免 React batching 問題），供讀完後才扣次數使用
  const isFreeDrawRef = useRef<boolean>(false);
  // 儀式動畫區 ref，抽牌後捲動定位用
  const ritualRef = useRef<HTMLDivElement | null>(null);
  const [restoredToastVisible, setRestoredToastVisible] = useState(false);
  const [spreadQuestionsOpen, setSpreadQuestionsOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const cardCount = mode === "three_card" ? 3 : 1;
  const canShowReadings = status === "revealed" && cards.length > 0;
  const hasFullAccess = isAdmin || fbShareUnlocked || paidUnlocked;
  const isOutOfFreeDraws = !isAdmin && drawsRemaining === 0;
  const shouldShowPaidPlan = isOutOfFreeDraws && fbShareUnlockUsedToday && !hasFullAccess;
  /** 免費次數 API 尚未回應（避免載入中就顯示「0 次」） */
  const isLoadingDraws = !isAdmin && drawsRemaining === null;
  /** 已啟用有效通行碼（購買 / 通行碼驗證 / FB 解鎖），可以 paid mode 抽牌 */
  const hasActivePass = hasFullAccess || !!preDrawCodePending;
  /** 狀態 B：次數用完且無有效通行碼 → 選牌區應鎖定 */
  const isBlockedState = isOutOfFreeDraws && !hasActivePass;
  const currentSpreadGroup = spreadQuestionGroups[topic];
  const freeSummary = useMemo(() => buildFreeSummary(cards, topic), [cards, topic]);
  const isSingleResult = mode === "single_tarot" && cards.length === 1;
  const storyCard = isSingleResult ? cards[0] : undefined;
  const storyCopy = useMemo(
    () => buildStoryCopy(storyCard, fullReading, freeSummary, topic),
    [storyCard, fullReading, freeSummary],
  );
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL || "https://universe-whisper.vercel.app";

  // ── 三張牌限動圖用：每張牌精簡提示（最多 36 字）─────────────────────────────
  const threeCardInsights = useMemo(() => {
    if (!fullReading || cards.length < 3) {
      return cards.slice(0, 3).map((c) => {
        const msg = c.cosmicMessage || "";
        const m = msg.match(/^[\s\S]*?[。！？]/);
        const s = (m ? m[0] : msg).trim().replace(/\n+/g, " ");
        return s.length > 36 ? s.slice(0, 34) + "…" : s;
      });
    }
    const s = parseThreeCardSections(fullReading);
    return [s.card1, s.card2, s.card3].map((section, idx) => {
      const sub = parseCardSubsections(section.body);
      const raw = (sub.core || sub.question || sub.rawContent || cards[idx]?.cosmicMessage || "")
        .replace(/\n+/g, " ").trim();
      const m = raw.match(/^[\s\S]*?[。！？]/);
      const sentence = (m ? m[0] : raw).trim();
      return sentence.length > 36 ? sentence.slice(0, 34) + "…" : sentence;
    });
  }, [cards, fullReading]);

  // ── 三張牌限動圖用：取牌陣總結中的「整體答案」內文 ───────────────────────
  // 與網頁完整版同一來源：parseThreeCardSections(fullReading).overallSummary
  // 來源鏈（只要 overallSummary 非空就一定回傳內容，不顯示 fallback）：
  //   1. parseOverallSummary().verdict（網頁「整體答案」框同一解析，已去除標題）
  //   2. extractStoryVerdictFromOverallSummary（行為解析，支援無冒號標題）
  //   3. 整段 overallSummary（去除可能的「整體答案：」標題）
  // 不使用 cosmicMessage / freeSummary.message / 任何感情 fallback，不重新呼叫 AI。
  const threeCardOverallAnswer = useMemo(() => {
    if (fullReading && cards.length >= 3) {
      const parsed = parseThreeCardSections(fullReading);
      const summary = parsed.overallSummary.trim();
      if (summary) {
        // 1. 與網頁完整版相同的「整體答案」解析（成功時不含標題、不含為什麼/方向）
        const parsedVerdict = parseOverallSummary(summary).verdict?.trim();
        if (parsedVerdict) return parsedVerdict;
        // 2. 行為解析器（支援標題獨立一行、無冒號的格式）
        const verdict = extractStoryVerdictFromOverallSummary(summary);
        if (verdict) return verdict;
        // 3. 解析不出段落結構 → 直接用整段，只移除開頭可能的「整體答案：」標題
        const stripped = summary
          .replace(/^[^\p{L}\p{N}]*(?:整體答案|核心判斷)[：:]?\s*/u, "")
          .trim();
        return stripped || summary;
      }
      // overallSummary 為空：嘗試其他已解析的段落，避免顯示固定 fallback 字串
      const alt = (parsed.combined || parsed.questionFocus || "").trim();
      if (alt) {
        return alt.replace(/^[^\p{L}\p{N}]*(?:整體答案|核心判斷)[：:]?\s*/u, "").trim() || alt;
      }
      // 最後：直接從 fullReading 嘗試提取「整體答案：」段落
      const m = fullReading.match(/整體答案[：:]\s*\n?([\s\S]*?)(?:\n\n為什麼|$)/);
      if (m?.[1]?.trim()) return m[1].trim().slice(0, 200);
    }
    return "目前無法產生總結，請稍後再試。";
  }, [cards, fullReading]);

  // 首屏精簡結論：牌旁只先給結論首句（正常正文字級），其餘內容移到下方
  // 全寬完整解讀且不重複首句。三張取「牌陣總結」第一段首句、單張取
  // 「一句話結論」首句，與下方顯示元件同一解析；內容本身不刪。
  const heroConclusion = useMemo(() => {
    if (!fullReading) return "";
    if (isSingleResult) {
      const section = parseReadingSectionsForDisplay(fullReading).find(
        (item) => item.title.split(/[：:]/)[0].trim() === "一句話結論",
      );
      return section
        ? heroLeadSentence(stripDuplicateCardHeaderLines(section.body))
        : "";
    }
    if (cards.length >= 3) {
      const display = parseThreeCardSectionsForDisplay(fullReading);
      const chunks = splitLabeledParagraphs(
        display.overallSummary,
        OVERALL_SUMMARY_LABELS,
      );
      return heroLeadSentence(chunks[0]?.body ?? "");
    }
    return "";
  }, [fullReading, isSingleResult, cards.length]);

  // 抽牌翻開後，自動捲到結果開始（牌圖＋來信），不用自己往下滑找
  useEffect(() => {
    if (status !== "revealed" || !cards.length) return;
    const timer = window.setTimeout(() => {
      readingSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [status, cards.length]);

  // 綠界取消／返回（bfcache 還原）時重置付款狀態，避免卡在「導向付款頁…」且欄位 disabled
  useEffect(() => {
    const reset = () => setPaymentStatus((prev) => (prev === "processing" ? "idle" : prev));
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) reset(); };
    const onVisible = () => { if (document.visibilityState === "visible") reset(); };
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (paymentTimerRef.current) clearTimeout(paymentTimerRef.current);
    };
  }, []);

  // Note: setFbShareUnlocked(cur||isAdmin) 已移除——hasFullAccess = isAdmin||fbShareUnlocked 已直接含 isAdmin
  // setFbShareUnlockUsedToday 已改用 lazy initializer 初始化，不再需要 effect

  // Fetch remaining quota + server-side FB unlock status on mount
  useEffect(() => {
    const anonId = getOrCreateAnonId();
    void (async () => {
      try {
        const token = await getIdToken();
        const headers: Record<string, string> = {};
        if (token) headers["x-firebase-id-token"] = token;
        const r = await fetch(
          "/api/tarot/usage?anonymousId=" + encodeURIComponent(anonId),
          { headers },
        );
        const data = (await r.json().catch(() => ({}))) as {
          remaining?: number;
          fbShareUnlockUsed?: boolean;
        };
        if (typeof data.remaining === "number") setDrawsRemaining(data.remaining);
        if (data.fbShareUnlockUsed) {
          // Mark that today's quota is used (affects UI hint), but do NOT auto-unlock
          // the current draw; user must explicitly confirm the share to unlock.
          setFbShareUnlockUsedToday(true);
        }
      } catch {
        /* fail open */
      }
    })();
  }, [getIdToken]);

  // ??? Reset ????????????????????????????????????????????????????????????????

  // 載入最近一次付費結果：已移至 useState lazy initializer（見 lastPaidResult 宣告）

  // 付款成功返回時，自動還原單次方案的抽牌暫存資料
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const codeParam = params.get("code");
      if (!codeParam) return;

      const raw = window.localStorage.getItem(TAROT_PENDING_PAYMENT_KEY);
      if (!raw) return;

      const pending = JSON.parse(raw) as TarotPendingPayment;
      // 超過 2 小時視為失效
      if (Date.now() - pending.createdAt > 2 * 60 * 60 * 1000) {
        window.localStorage.removeItem(TAROT_PENDING_PAYMENT_KEY);
        return;
      }

      // 還原問題、分類、模式（付款後跨頁跳轉，必須在 effect 中同步還原多個 state）
      /* eslint-disable react-hooks/set-state-in-effect */
      if (pending.question) setQuestion(pending.question);
      if (pending.topic) setTopic(pending.topic);
      if (pending.mode === "three_card" || pending.mode === "single_tarot") {
        setMode(pending.mode as (typeof modes)[number]["key"]);
      }
      /* eslint-enable react-hooks/set-state-in-effect */

      if (pending.paymentPurpose === "tarot_unlock_full" && pending.resultId) {
        // 已有結果需解鎖：還原牌組、設定狀態，自動觸發解鎖
        if (pending.cards?.length) setCards(pending.cards);
        setLineResultId(pending.resultId);
        setStatus("revealed");
        setReadingStatus("loading");
        // 自動呼叫 validate API 解鎖完整解讀（付款成功後自動解鎖，通行碼僅備援）
        trackEvent("generation_start");
        void (async () => {
          try {
            const res = await fetch("/api/redeem/validate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                code: codeParam.trim().toUpperCase(),
                resultId: pending.resultId,
              }),
            });
            const data = await readJsonResponse<{
              ok: boolean;
              remainingUses?: number;
              fullText?: string;
              errorCode?: string;
            }>(res, { ok: false });
            if (data.ok && data.fullText) {
              trackEvent("reading_delivered");
              window.localStorage.removeItem(TAROT_PENDING_PAYMENT_KEY);
              setFullReading(data.fullText);
              setPaidUnlocked(true);
              setReadingStatus("done");
            } else {
              // 生成/解鎖失敗：保留暫存與通行碼，重新整理即可重試，不需再次付款
              trackEvent("generation_failed");
              setReadingStatus("done");
              setPreDrawCode(codeParam);
              setError("完整解讀生成暫時失敗，你已付款的內容不會消失。請重新整理頁面再試一次，不需再次付款；通行碼也已為你保留在下方。");
            }
          } catch {
            trackEvent("generation_failed");
            setReadingStatus("done");
            setPreDrawCode(codeParam);
            setError("完整解讀生成暫時失敗，你已付款的內容不會消失。請重新整理頁面再試一次，不需再次付款；通行碼也已為你保留在下方。");
          }
        })();
      } else {
        // 尚未抽牌：預填通行碼，使用者選牌後即可抽牌
        setPreDrawCode(codeParam);
        preDrawCodeRef.current = codeParam;
      }

      if (!(pending.paymentPurpose === "tarot_unlock_full" && pending.resultId)) {
        window.localStorage.removeItem(TAROT_PENDING_PAYMENT_KEY);
      }
    } catch { /* ignore */ }
  }, []);

  // 付費完成且解讀完成後，自動儲存至 localStorage
  useEffect(() => {
    if (!paidUnlocked || readingStatus !== "done" || !fullReading || !cards.length) return;
    const resultKey = cards.map((c) => (c.id ?? c.name ?? "")).join(",");
    if (savedPaidResultKeyRef.current === resultKey) return;
    savedPaidResultKeyRef.current = resultKey;
    const refId = `PAY-${Date.now().toString(36).toUpperCase()}`;
    const result: LastPaidResult = {
      question, mode, topic, cards, fullReading,
      createdAt: Date.now(),
      refId,
    };
    try {
      window.localStorage.setItem(PAID_RESULT_STORAGE_KEY, JSON.stringify(result));
      // result 在 effect 內建構（含 ref guard），無法移到 render 階段；此處 setState 是刻意的
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLastPaidResult(result);
    } catch { /* localStorage 滿了或私密模式，靜默跳過 */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paidUnlocked, readingStatus, fullReading, cards]);

  // 當解讀完成但未解鎖時，預先建立 resultId，讓兌換碼區塊可用
  useEffect(() => {
    if (canShowReadings && !hasFullAccess && readingStatus === "done" && !lineResultId) {
      void createOrGetLineResult().catch(() => {});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canShowReadings, hasFullAccess, readingStatus, lineResultId]);

  // NOTE: Code deduction is now handled inline inside requestFullReading()
  // after a successful AI reading, using preDrawCodeRef to avoid React batching
  // and stale-closure issues. The old useEffect was removed because it depended
  // on lineResultId being created by a separate async effect first, which was
  // unreliable and caused the deduction to silently not fire.


  // 付費解鎖後自動建立 Firestore 結果記錄（供 LINE claim code 使用）
  useEffect(() => {
    if (paidUnlocked && readingStatus === "done" && !lineResultId) {
      console.log("[lookupCode] Starting createOrGetLineResult...");
      void createOrGetLineResult()
        .then((id) => {
          console.log("[lookupCode] created result record, resultId:", id);
        })
        .catch((err: unknown) => {
          console.error("[lookupCode] Failed to create result:", err instanceof Error ? err.message : err);
        });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paidUnlocked, readingStatus, lineResultId]);

  function resetReading() {
    if (paymentTimerRef.current) clearTimeout(paymentTimerRef.current);
    paymentTimerRef.current = null;
    setDrawAccessMode(null);
    isFreeDrawRef.current = false;
    setReadingStatus("idle");
    setFullReading("");
    setError("");
    setPendingCards([]);
    setSelectedCardIndex(null);
    setFbShareUnlocked(isAdmin); // Each new draw starts locked; only isAdmin auto-unlocks
    setFbShareUnlockUsedToday(hasUsedFbShareUnlockToday());
    setFbSharePending(false);
    setPaidUnlocked(false);
    setPaidDrawMode(false);
    setPaymentModalOpen(false);
    setPaymentStatus("idle");
    setPurchasedCode(null);
    setCodeEmailInput("");
    setCodeEmailStatus("idle");
    setCodeCopied(false);
    setPreDrawCode("");
    setPreDrawCodeChecking(false);
    setPreDrawCodeError("");
    preDrawCodeRef.current = ""; // clear ref in sync with state
    setPreDrawCodePending("");
    setCodeDeductResult(null);
    setCodeDeductError("");
    setLineDeliveryStatus("idle");
    setLineDeliveryMessage("");
    setLineResultId("");
    setLineClaimStatus("idle");
    setLineClaimCode("");
    setLineClaimError("");
  }

  /** 結果頁「重新抽牌」：回到操作區（次數／通行碼狀態不變，依既有規則顯示）。 */
  function handleRedraw() {
    setStatus("idle");
    setCards([]);
    setIsRestoredResult(false);
    setSpreadQuestionsOpen(false);
    setShareModalOpen(false);
    resetReading();
    window.setTimeout(() => {
      operationSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }

  // ??? API helpers ??????????????????????????????????????????????????????????

  function buildReadingPayload(targetCards: TarotCardFaceData[]) {
    const meaningTopic = toMeaningTopic(topic);
    const isFinance = topic === "財運";
    const financeKind = isFinance ? getFinanceQuestionKind(question) : null;
    return {
      cards: targetCards.map((card) => ({
        name: card.name,
        nameEn: card.nameEn,
        nameZh: card.nameZh ?? card.name,
        suit: card.suit,
        position: card.orientation,
        spreadPosition: toSpreadPosition(card.position),
        keywords:
          card.orientation === "reversed"
            ? (card.reversedKeywords ?? card.keywords)
            : (card.uprightKeywords ?? card.keywords),
        baseMeaning:
          card.orientation === "reversed" ? card.reversedMeaning : card.uprightMeaning,
        // 財運走專用牌義，不再套 work/life/love 的 meanings
        topicMeaning: isFinance
          ? getFinanceMeaningForPayload(card, financeKind!)
          : card.meanings?.[meaningTopic]?.[card.orientation],
        meaning: card.cosmicMessage,
      })),
      topic: toReadingTopic(topic),
      readingMode: "premium",
      question: question.trim() || undefined,
      anonymousId: getOrCreateAnonId(),
      paidMode: paidDrawMode || paidUnlocked || isAdmin,
    };
  }

  /**
   * Build a stable cache key for a given draw so we can skip the AI call
   * when the user repeats the same question + cards + mode + topic.
   */
  function buildReadingCacheKey(targetCards: TarotCardFaceData[]): string {
    const cardPart = targetCards
      .map((c) => `${c.id}|${c.orientation ?? ""}`)
      .join(",");
    return [
      "cosmic-reading-v1",
      mode,
      toReadingTopic(topic),
      question.trim(),
      cardPart,
    ].join("::");
  }

  async function requestFullReading(targetCards: TarotCardFaceData[]) {
    // ── Session cache: skip AI if same draw was already done this session ─────
    const cacheKey = buildReadingCacheKey(targetCards);
    try {
      const cached = window.sessionStorage.getItem(cacheKey);
      if (cached) {
        console.log("[perf] C0: sessionStorage cache HIT — skipping AI call");
        setFullReading(cached);
        setReadingStatus("done");
        // 免費次數：AI 解讀成功後才扣（cache hit 也算成功）
        if (isFreeDrawRef.current) {
          isFreeDrawRef.current = false;
          setDrawsRemaining((prev) => (typeof prev === "number" && prev > 0 ? prev - 1 : 0));
        }
        // Deduct code even on cache hit
        const pendingCode = preDrawCodeRef.current;
        if (pendingCode) {
          preDrawCodeRef.current = "";
          setPreDrawCodePending("");
          void consumeCodeAfterReading(pendingCode, targetCards, cached).catch((err: unknown) => {
            console.error("[redeem] consumeCode error:", err instanceof Error ? err.message : err);
            setCodeDeductError("通行碼扣次數失敗，請聯絡客服");
          });
        }
        return; // ← no network request needed
      }
    } catch {
      /* sessionStorage unavailable (private mode, etc.) — proceed normally */
    }
    // ─────────────────────────────────────────────────────────────────────────

    // ── PERF-C: AI reading API ────────────────────────────────────────────────
    console.time("[perf] C3: tarot-reading API (total)");
    trackEvent("generation_start");
    setReadingStatus("loading");
    setFullReading("");

    const token = await getIdToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["x-firebase-id-token"] = token;

    console.time("[perf] C3a: fetch /api/tarot-reading (network+AI)");
    const response = await fetch("/api/tarot-reading", {
      method: "POST",
      headers,
      body: JSON.stringify(buildReadingPayload(targetCards)),
      cache: "no-store",
    });
    console.timeEnd("[perf] C3a: fetch /api/tarot-reading (network+AI)");

    const data = (await response.json().catch(() => ({}))) as {
      reading?: string;
      error?: string;
    };
    console.log("[tarot-reading] result", data);

    if (response.status === 429) {
      trackEvent("generation_failed");
      console.timeEnd("[perf] C3: tarot-reading API (total)");
      throw new Error(data.error || "解讀暫時無法產生，請稍後再試。");
    }
    if (!response.ok) {
      trackEvent("generation_failed");
      console.timeEnd("[perf] C3: tarot-reading API (total)");
      throw new Error(data.error || "解讀暫時失敗，請稍後再試。");
    }

    const reading = data.reading?.trim() || READING_FALLBACK_TEXT;
    trackEvent("reading_delivered");
    setFullReading(reading);
    setReadingStatus("done");
    // 免費次數：AI 解讀成功後才扣（需求：不在點擊按鈕時就扣）
    if (isFreeDrawRef.current) {
      isFreeDrawRef.current = false;
      setDrawsRemaining((prev) => (typeof prev === "number" && prev > 0 ? prev - 1 : 0));
    }

    // ── Store in session cache so re-draw of the same cards is instant ────────
    try {
      window.sessionStorage.setItem(cacheKey, reading);
    } catch {
      /* sessionStorage full — silently skip caching */
    }

    console.timeEnd("[perf] C3: tarot-reading API (total)");

    // ── Deduct pre-draw code (if active) ─────────────────────────────────────
    // preDrawCodeRef is a ref — immune to React batching/closure issues.
    // consumeCodeAfterReading passes fresh data explicitly (not stale state).
    const pendingCode = preDrawCodeRef.current;
    if (pendingCode) {
      preDrawCodeRef.current = "";
      setPreDrawCodePending("");
      void consumeCodeAfterReading(pendingCode, targetCards, reading).catch((err: unknown) => {
        console.error("[redeem] consumeCode error:", err instanceof Error ? err.message : err);
        setCodeDeductError("通行碼扣次數失敗，請聯絡客服");
      });
    }
  }

  // Creates (or returns cached) a Firestore result record for LINE/FB sharing
  async function createOrGetLineResult(): Promise<string> {
    if (lineResultId) return lineResultId;

    const response = await fetch("/api/results/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "tarot",
        question,
        // 傳入含正/逆位 keywords 的卡片資料，供 LINE formatter 使用
        cards: cards.map((c) => ({
          ...c,
          keywords:
            c.orientation === "reversed"
              ? (c.reversedKeywords ?? c.keywords)
              : (c.uprightKeywords ?? c.keywords),
        })),
        // shortText：永遠只存摘要，供分享頁預覽用
        // fullText：永遠存完整 AI 解讀，供 LINE 建立精簡訊息用
        // unlocked：建立當時是否已解鎖，供分享頁決定是否展示完整版
        shortText: freeSummary.message,
        // 免費階段 fullText 為空；付費兌換時後端才用 readingPayload 生成
        fullText: fullReading,
        topic: toReadingTopic(topic),
        mode,
        readingPayload: buildReadingPayload(cards),
        unlocked: hasFullAccess,
      }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      resultId?: string;
      lookupCode?: string;
      error?: string;
    };

    if (!response.ok || !data.ok || !data.resultId) {
      throw new Error(data.error || "結果暫時無法建立。");
    }

    setLineResultId(data.resultId);
    return data.resultId;
  }


  /**
   * Called after a successful AI reading when a pre-draw code is pending.
   * Creates the Firestore result record (with the fresh reading data) and
   * then deducts one use from the code in a single reliable sequence.
   * Uses explicit parameters to avoid stale-closure issues with React state.
   */
  async function consumeCodeAfterReading(
    code: string,
    targetCards: TarotCardFaceData[],
    reading: string,
  ) {
    console.log("[redeem] consumeCodeAfterReading start, code:", code);

    // Step 1: Create result record with explicit fresh data (not stale state)
    let resultId: string;
    const existingId = lineResultId; // capture closure value
    if (existingId) {
      resultId = existingId;
      console.log("[redeem] reusing existing resultId:", resultId);
    } else {
      const freshSummary = buildFreeSummary(targetCards, topic);
      const createRes = await fetch("/api/results/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "tarot",
          question,
          cards: targetCards.map((c) => ({
            ...c,
            keywords:
              c.orientation === "reversed"
                ? (c.reversedKeywords ?? c.keywords)
                : (c.uprightKeywords ?? c.keywords),
          })),
          shortText: freshSummary.message,
          fullText: reading,
          topic: toReadingTopic(topic),
          mode,
          readingPayload: buildReadingPayload(targetCards),
          unlocked: true,
        }),
      });
      const createData = (await createRes.json().catch(() => ({}))) as {
        ok?: boolean; resultId?: string; error?: string;
      };
      if (!createRes.ok || !createData.ok || !createData.resultId) {
        throw new Error(createData.error || "結果暫時無法建立，通行碼未扣除。");
      }
      resultId = createData.resultId;
      setLineResultId(resultId);
      console.log("[redeem] created result record, resultId:", resultId);
    }

    // Step 2: Deduct one use via Firestore transaction
    const validateRes = await fetch("/api/redeem/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, resultId }),
    });
    const validateData = (await validateRes.json().catch(() => ({}))) as {
      ok: boolean; remainingUses?: number; errorCode?: string;
    };

    if (validateData.ok) {
      setCodeDeductResult({ remainingUses: validateData.remainingUses ?? 0 });
      setCodeDeductError("");
      console.log("[redeem] deducted 1 use, remaining:", validateData.remainingUses);
    } else {
      const msgs: Record<string, string> = {
        ALREADY_USED: "此通行碼已解鎖本次結果",
        USED_UP: "此通行碼次數已用完",
        EXPIRED: "此通行碼已過期",
        NOT_FOUND: "查無此通行碼",
      };
      setCodeDeductError(msgs[validateData.errorCode ?? ""] ?? "通行碼扣次數失敗，請聯絡客服");
      console.warn("[redeem] deduction failed:", validateData.errorCode);
    }
  }
  // ??? Draw flow ????????????????????????????????????????????????????????????

  async function draw(options: { paid?: boolean; pendingCode?: string } = {}) {
    if (status === "drawing" || readingStatus === "loading") return;
    const isPaidDraw = Boolean(options.paid);

    // ── PERF-A: full draw-to-result timeline ─────────────────────────────────
    console.time("[perf] A0: total draw-to-result");
    console.time("[perf] A1: draw API (/api/tarot/draw)");
    // ─────────────────────────────────────────────────────────────────────────

    setStatus("drawing");
    setCards([]);
    resetReading(); // clears preDrawCodePending — must re-set after
    // 記錄本次是否為免費抽牌（resetReading 之後設定，避免被蓋掉）
    // 免費次數在 AI 解讀完成後才扣除，不在此處立即扣
    isFreeDrawRef.current = !isPaidDraw && !isAdmin;
    if (isPaidDraw) {
      setPaidDrawMode(true);
      setPaidUnlocked(true);
    }
    // Set both ref and state AFTER resetReading().
    // Ref gives reliable access inside async functions regardless of render cycles.
    if (options.pendingCode) {
      preDrawCodeRef.current = options.pendingCode;
      setPreDrawCodePending(options.pendingCode);
    }

    try {
      const token = await getIdToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["x-firebase-id-token"] = token;

      const response = await fetch("/api/tarot/draw", {
        method: "POST",
        headers,
        body: JSON.stringify({
          mode,
          topic,
          question,
          anonymousId: getOrCreateAnonId(),
          paidMode: isPaidDraw,
        }),
        cache: "no-store",
      });
      console.timeEnd("[perf] A1: draw API (/api/tarot/draw)");

      const data = (await response.json().catch(() => ({}))) as {
        cards?: TarotCardFaceData[];
        error?: string;
        code?: string;
        message?: string;
      };

      if (response.status === 429 || data.code === "DAILY_LIMIT_REACHED") {
        setStatus("idle");
        setDrawsRemaining(0);
        setError(data.message || "今日免費抽牌已使用完畢。");
        console.timeEnd("[perf] A0: total draw-to-result");
        return;
      }

      if (!response.ok) {
        console.timeEnd("[perf] A0: total draw-to-result");
        throw new Error(data.error || "抽牌失敗，請稍後再試。");
      }

      // 免費次數不在此處扣除，等 AI 解讀完成後才扣（requestFullReading 裡處理）

      window.setTimeout(() => {
        setPendingCards(data.cards ?? []);
        setStatus("selecting");
      }, 800);
    } catch (err) {
      console.timeEnd("[perf] A0: total draw-to-result");
      setStatus("idle");
      setError(
        err instanceof Error ? err.message : "解讀暫時失敗，請稍後再試。",
      );
    }
  }

  function handleDrawButtonClick() {
    // 今日免費次數已用完（anonId 基準，已修正共用 IP 誤判問題）→ 直接開付費視窗
    if (isOutOfFreeDraws) {
      openPaidDrawModal();
      return;
    }
    void draw();
  }

  // 「使用今日免費次數抽牌」按鈕：設定 drawAccessMode 後啟動 draw，並捲動到卡牌區
  function handleFreeDrawButtonClick() {
    setDrawAccessMode("free");
    void draw();
    window.setTimeout(() => {
      ritualRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 200);
  }

  // 免費抽牌不呼叫 AI：即時用牌面資料顯示提示，完整解讀付費後才生成。
  // 已付費抽牌／啟用通行碼／管理員才在此觸發 AI 生成。
  function startReadingForAccess(targetCards: TarotCardFaceData[]) {
    const willUnlock = isAdmin || paidDrawMode || Boolean(preDrawCodeRef.current);
    if (!willUnlock) {
      setFullReading("");
      setReadingStatus("done");
      if (isFreeDrawRef.current) {
        isFreeDrawRef.current = false;
        setDrawsRemaining((prev) => (typeof prev === "number" && prev > 0 ? prev - 1 : 0));
      }
      return;
    }
    void requestFullReading(targetCards).catch((err) => {
      setReadingStatus("error");
      setError(err instanceof Error ? err.message : "解讀暫時失敗，請稍後再試。");
    });
  }

  function revealCards(choiceIndex: number) {
    if (!pendingCards.length) return;

    // Capture the current pending cards synchronously before any state update
    const capturedCards = pendingCards;

    // ── PERF-B ────────────────────────────────────────────────────────────────
    console.time("[perf] B0: card-pick → reading displayed");
    console.time("[perf] B1: flip animation (running in parallel with AI)");

    setSelectedCardIndex(choiceIndex);
    setCards(capturedCards);
    setStatus("revealing");

    startReadingForAccess(capturedCards);

    window.setTimeout(() => {
      console.timeEnd("[perf] B1: flip animation (running in parallel with AI)");
      console.timeEnd("[perf] B0: card-pick → reading displayed");
      console.timeEnd("[perf] A0: total draw-to-result");
      setStatus("revealed");
    }, 700);
  }

  function skipRitual() {
    const targetCards = pendingCards.length ? pendingCards : cards;
    if (targetCards.length) {
      setSelectedCardIndex(0);
      setCards(targetCards);
      setStatus("revealed");
      if (!fullReading && readingStatus !== "loading" && readingStatus !== "done") {
        startReadingForAccess(targetCards);
      }
      return;
    }
    setStatus("idle");
  }

  // ??? LINE flow ????????????????????????????????????????????????????????????

  function buildLineCardText() {
    return cards
      .map((card, index) => {
        const position = card.position ? card.position + "｜" : "";
        const orientation = card.orientationLabel ? "（" + card.orientationLabel + "）" : "";
        return String(index + 1) + ". " + position + (card.nameZh ?? card.name) + orientation;
      })
      .join("\n");
  }

  // ── LINE 訊息用的摘要提取工具 ────────────────────────────────────────────────

  function lineCleanText(value: unknown): string {
    if (typeof value !== "string") return "";
    return normalizePlainText(value)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?[^>]+>/g, "")
      .replace(/\b(?:undefined|null)\b/gi, "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function lineTakeSentences(text: string, count: number, maxChars: number): string {
    const cleaned = lineCleanText(text);
    if (!cleaned) return "";
    const matches = [...cleaned.matchAll(/[\s\S]*?[。！？.!?]/g)];
    const picked = matches.length
      ? matches.slice(0, count).map((match) => match[0]).join("").trim()
      : cleaned;
    if (picked.length <= maxChars) return picked;
    const sliced = picked.slice(0, maxChars);
    const lastStop = Math.max(
      sliced.lastIndexOf("。"),
      sliced.lastIndexOf("！"),
      sliced.lastIndexOf("？"),
      sliced.lastIndexOf("."),
      sliced.lastIndexOf("!"),
      sliced.lastIndexOf("?"),
    );
    return lastStop > maxChars * 0.45 ? sliced.slice(0, lastStop + 1).trim() : `${sliced.trim()}...`;
  }

  function lineCardKeywords(card: TarotCardFaceData): string {
    const source = card.keywords;
    if (Array.isArray(source)) return source.filter(Boolean).join("、");
    return typeof source === "string" ? source : "";
  }

  function lineExtractSection(text: string, emoji: string): string {
    const pattern = new RegExp(`${emoji}[^\n]+\n+([\\s\\S]*?)(?=\n\n[🎯🌙🌟🃏🕯️🌌💫⚠️]|$)`);
    return lineCleanText(text.match(pattern)?.[1] ?? "");
  }

  function lineExtractOverallAnswer(text: string): string {
    const m = text.match(/整體答案[：:]\s*\n?([\s\S]*?)(?:\n\n為什麼|$)/);
    if (m?.[1]) return lineTakeSentences(m[1], 2, 180);
    return lineTakeSentences(lineExtractSection(text, "🌟"), 2, 180);
  }

  function lineExtractCardOneLiner(text: string, cardIndex: number): string {
    // 優先取「牌面重點」第一行（新格式）
    const mCore = text.match(new RegExp(`🃏 第${cardIndex + 1}張牌[\\s\\S]*?牌面重點[：:]\\s*\\n?([^\n]+)`));
    if (mCore?.[1]) {
      const raw = mCore[1].trim();
      if (!/（(?:正位|逆位)）/.test(raw)) return lineTakeSentences(raw, 1, 80);
    }
    // 再試 shortSummary
    const mSummary = text.match(new RegExp(`🃏 第${cardIndex + 1}張牌[\\s\\S]*?摘要：([^\n]+)`));
    if (mSummary?.[1]) return lineTakeSentences(mSummary[1], 1, 80);
    return "";
  }

  function lineExtractAction(text: string): string {
    // 取「接下來的方向」或「3-7 天行動建議」第一行
    const mDir = text.match(/接下來的方向[：:]\s*\n?([\s\S]*?)(?:\n\n🃏|🕯|$)/);
    if (mDir?.[1]) return lineTakeSentences(mDir[1], 1, 120);
    const mAct = text.match(/🕯️[^\n]+\n+([\s\S]*?)(?:\n\n🌌|$)/);
    if (!mAct?.[1]) return "";
    const first = mAct[1].trim().split(/\n\n/)[0] ?? "";
    return lineTakeSentences(first.split("\n")[0] ?? "", 1, 120);
  }

  function lineExtractBlessing(text: string): string {
    const m = text.match(/💫 一句專屬祝福\s*\n+([\s\S]*?)(?:\n\n|$)/);
    return lineTakeSentences(m?.[1] ?? "", 1, 100);
  }

  // ── buildLineMessage：緊湊格式（三張牌≤750字，單張牌≤500字）─────────────────

  function buildLineMessage(): string {
    const questionText = question.trim() || "你把問題放在心裡，宇宙也有聽見。";
    const cardList = buildLineCardText() || "本次牌面已為你收好。";
    const resultSiteUrl = siteUrl;

    // 未解鎖：只傳簡短提示
    if (!hasFullAccess) {
      return [
        "宇宙偷偷話｜塔羅訊息", "",
        `你的問題：\n${questionText}`, "",
        `你抽到的牌：\n${cardList}`, "",
        `宇宙提示：\n${freeSummary.message.slice(0, 100)}`, "",
        `完整解讀請回網站分享 Facebook 解鎖。\n${resultSiteUrl}`,
      ].join("\n");
    }

    // 已解鎖 — 三張牌緊湊版
    if (mode === "three_card" && fullReading) {
      const parsedThree = parseThreeCardSections(fullReading);
      const parsedSummary = parseOverallSummary(parsedThree.overallSummary);
      const summaryText =
        lineTakeSentences(parsedSummary.verdict || parsedSummary.raw || parsedThree.combined || lineExtractOverallAnswer(fullReading) || freeSummary.message, 2, 220) ||
        "這組牌提醒你先看清目前節奏，再決定下一步。";
      const closingText =
        lineTakeSentences([parsedThree.reminder, parsedThree.blessing].filter(Boolean).join("\n\n") || parsedSummary.direction || lineExtractBlessing(fullReading) || freeSummary.reminder, 1, 180) ||
        "這組牌提醒你，先守住自己的節奏，答案會比急著追趕時更清楚。";
      const cardLines = cards.map((card, i) => {
        const pos  = card.position ?? `第${i + 1}張`;
        const name = card.nameZh ?? card.name ?? "";
        const ori  = card.orientationLabel ? `（${card.orientationLabel}）` : "";
        const keywords = lineCardKeywords(card);
        const tip = lineTakeSentences(
          lineExtractCardOneLiner(fullReading, i) || card.cosmicMessage || keywords || "這張牌的提示已收在完整解讀裡。",
          1,
          90,
        );
        return [`${pos}｜${name}${ori}`, keywords ? `關鍵字：${keywords}` : "", `一句話：${tip}`].filter(Boolean).join("\n");
      });

      const parts: string[] = [
        "宇宙聽到了你的聲音，這是為你抽出的牌組。",
      ];
      if (cardLines.length > 0) parts.push("", cardLines.join("\n\n"));
      parts.push("", "————————", "✨ 牌陣總結", summaryText);
      parts.push("", "————————", "🧘 心靈收束", closingText);
      parts.push("", `📚 收藏版完整排版：\n${resultSiteUrl}`);

      return lineCleanText(parts.join("\n"));
    }

    // 已解鎖 — 單張牌緊湊版
    if (mode === "single_tarot" && fullReading) {
      const sections = parseReadingSectionsForDisplay(fullReading);
      const cosmic =
        lineTakeSentences(
          lineExtractSection(fullReading, "🌙") ||
            sections.find((section) => section.title.includes("宇宙偷偷話") || section.title.includes("一句話結論"))?.body ||
            freeSummary.message,
          2,
          220,
        ) || "這張牌提醒你先回到自己的感受與節奏。";
      const action =
        lineTakeSentences(
          fullReading.match(/🐾[^\n]+\n+([\s\S]*?)(?:\n\n[🌌💫]|$)/)?.[1] ||
            sections.find((section) => section.title.includes("今天可以") || section.title.includes("接下來可以"))?.body ||
            "",
          2,
          160,
        );
      const closing =
        lineTakeSentences(
          lineExtractBlessing(fullReading) ||
            sections.find((section) => section.title.includes("溫柔提醒") || section.title.includes("祝福") || section.title.includes("心靈收束"))?.body ||
            freeSummary.reminder,
          1,
          160,
        ) || "請把注意力放回自己身上，穩穩走下一步。";

      const parts: string[] = [
        "宇宙聽到了你的聲音，這是本次抽出的牌。", "",
        `你的問題：\n${questionText}`, "",
        `你抽到的牌：\n${cardList}`,
      ];
      parts.push("", `✨ 解讀總結\n${cosmic}`);
      if (action) parts.push("", `🐾 今天可以\n${action}`);
      parts.push("", `🧘 心靈收束\n${closing}`);
      parts.push("", `📚 收藏版完整排版：\n${resultSiteUrl}`);

      return lineCleanText(parts.join("\n"));
    }

    // fallback
    return [
      "宇宙偷偷話｜塔羅訊息", "",
      `你的問題：\n${questionText}`, "",
      `你抽到的牌：\n${cardList}`, "",
      freeSummary.message.slice(0, 150),
      "", `完整解讀：${resultSiteUrl}`,
    ].join("\n");
  }

  // Redirect to /line/connect; that page logs in with LINE and pushes this draw text.
  async function openLineConnect() {
    if (lineDeliveryStatus === "creating") return;
    setLineDeliveryStatus("creating");
    setLineDeliveryMessage("");

    const message = buildLineMessage();
    const linePayload = JSON.stringify({ message, createdAt: Date.now() });

    // 1. Save locally — fast path for same-browser redirects (desktop, Android Chrome)
    try { sessionStorage.setItem(LINE_CONNECT_MESSAGE_KEY, linePayload); } catch { /* ignore */ }
    try { localStorage.setItem(LINE_CONNECT_MESSAGE_KEY, linePayload); } catch { /* ignore */ }

    // 2. Save server-side — required for iOS cross-browser redirects
    //    (Chrome → LINE app → Safari callback: localStorage is in a different browser)
    let pendingId = "";
    try {
      const r = await fetch("/api/line/pending", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (r.ok) {
        const data = await readJsonResponse<{ pendingId?: string }>(r, {});
        pendingId = typeof data.pendingId === "string" ? data.pendingId : "";
      }
    } catch {
      // Non-fatal: localStorage will be the fallback on desktop / Android
      console.warn("[line-connect] pendingId creation failed; using local-only fallback");
    }

    // Navigate to /line/connect; include pendingId so it survives cross-app OAuth
    const connectUrl = pendingId
      ? `/line/connect?pendingId=${encodeURIComponent(pendingId)}`
      : "/line/connect";
    window.location.href = connectUrl;
  }

  // ??? FB Share Unlock flow ?????????????????????????????????????????????????

  // ── LINE claim-code flow（新流程；openLineConnect 保持完全不動）────────────

  async function openLineClaimFlow() {
    if (lineClaimStatus === "loading") return;
    setLineClaimStatus("loading");
    setLineClaimError("");
    try {
      const resultId = await createOrGetLineResult();
      const r = await fetch("/api/line/claim/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resultId, visitorId: getOrCreateAnonId() }),
      });
      const data = (await r.json().catch(() => ({}))) as {
        ok?: boolean;
        claimCode?: string;
        error?: string;
      };
      if (!r.ok || !data.ok || !data.claimCode) {
        throw new Error(data.error || "無法產生驗證碼，請稍後再試。");
      }
      setLineClaimCode(data.claimCode);
      setLineClaimStatus("ready");
    } catch (err) {
      setLineClaimError(err instanceof Error ? err.message : "無法產生驗證碼，請稍後再試。");
      setLineClaimStatus("error");
    }
  }

  async function checkLineClaimStatus() {
    if (!lineClaimCode || lineClaimStatus === "checking") return;
    setLineClaimStatus("checking");
    try {
      const r = await fetch(
        `/api/line/claim/status?claimCode=${encodeURIComponent(lineClaimCode)}`,
      );
      const data = (await r.json().catch(() => ({}))) as { ok?: boolean; status?: string };
      if (data.status === "claimed") {
        setLineClaimStatus("claimed");
      } else if (data.status === "expired" || data.status === "not_found") {
        setLineClaimError("驗證碼已過期，請點擊「重新申請」取得新的驗證碼。");
        setLineClaimStatus("error");
      } else {
        setLineClaimStatus("ready");
      }
    } catch {
      setLineClaimStatus("ready");
    }
  }

  async function openFbShare() {
    // Build a result-specific share URL (with OG meta) when possible
    let shareUrl = siteUrl;
    try {
      const resultId = await createOrGetLineResult();
      shareUrl = siteUrl + "/share/" + resultId;
    } catch {
      // fallback to homepage
    }
    window.open(
      "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(shareUrl),
      "_blank",
      "noopener,noreferrer",
    );
    setFbSharePending(true);
  }

  async function confirmFbShareUnlock() {
    const anonId = getOrCreateAnonId();
    try {
      await fetch("/api/tarot/mark-fb-unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anonymousId: anonId }),
      });
    } catch (err) {
      // Network error ??still unlock (fail open)
      console.error("[fb-unlock] API call failed:", err);
    }
    // Fail open: always unlock locally regardless of server response
    markFbShareUnlockLocalStorage();
    setFbShareUnlocked(true);
    // 免費階段未生成完整解讀，分享解鎖後才生成
    if (cards.length && !fullReading && readingStatus !== "loading") {
      void requestFullReading(cards).catch((err) => {
        setReadingStatus("error");
        setError(err instanceof Error ? err.message : "解讀暫時失敗，請稍後再試。");
      });
    }
    setFbShareUnlockUsedToday(true);
    setFbSharePending(false);
    // 清除快取 resultId，讓下次 createOrGetLineResult() 重新建立帶 unlocked:true 的結果
    setLineResultId("");
  }

  function openPaidDrawModal() {
    setPaymentStatus("idle");
    setPaymentError("");
    setPaymentConsents(EMPTY_PAID_CONSENTS);
    setPaymentModalOpen(true);
  }

  /** 抽牌前驗證通行碼，通過後進入 paid draw；實際扣次數在 draw 成功後才做 */
  async function handlePreDrawCode() {
    const trimmed = preDrawCode.trim().toUpperCase();
    if (!trimmed) { setPreDrawCodeError("請輸入宇宙通行碼"); return; }
    setPreDrawCodeChecking(true);
    setPreDrawCodeError("");
    try {
      const res = await fetch("/api/redeem/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmed }),
      });
      const data = await readJsonResponse<{
        ok: boolean; status?: string; remainingUses?: number; error?: string;
      }>(res, { ok: false });
      if (!data.ok || data.status !== "active" || (data.remainingUses ?? 0) <= 0) {
        setPreDrawCodeError(data.error ?? "此通行碼無效或已用完，請確認後再試");
        return;
      }
      // 通過驗證：以 paid mode 開始抽牌（AI 產生完整解讀）
      // pendingCode 傳入 draw() 在 resetReading() 之後才設定，避免被覆蓋
      setPreDrawCode("");
      setDrawAccessMode("code");
      void draw({ paid: true, pendingCode: trimmed });
      window.setTimeout(() => {
        ritualRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 200);
    } catch {
      setPreDrawCodeError("網路錯誤，請稍後再試");
    } finally {
      setPreDrawCodeChecking(false);
    }
  }


  /** 透過綠界信用卡收單完成購買，提交 hidden form 導向付款頁 */
  async function startEcpayPayment() {
    if (paymentStatus === "processing") return;
    const plan    = selectedPlan ?? PASS_PLANS[0];
    const planKey = plan.key === "single" ? "single" : plan.key === "five" ? "five_pack" : "ten_pack";
    const consentAccepted = arePaidConsentsAccepted(paymentConsents);

    if (!consentAccepted) {
      setPaymentError("請先確認年齡、付款授權與數位內容提供規則後，再前往付款。");
      return;
    }

    setPaymentStatus("processing");
    setPaymentError("");

    try {
      const res = await fetch("/api/ecpay/create-order", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          planId:     planKey,
          buyerEmail: checkoutEmail.trim() || undefined,
          consents: {
            ...paymentConsents,
            consentVersion: PAID_CONSENT_VERSION,
            consentAcceptedAt: new Date().toISOString(),
            userAgent: navigator.userAgent,
            pagePath: window.location.pathname,
            tarotMode: planKey === "single"
              ? (lineResultId ? "tarot_unlock_full" : mode === "three_card" ? "three" : "single")
              : "codePurchase",
            amount: plan.price,
            currency: "TWD",
          },
        }),
      });

      const data = await readJsonResponse<{
        ok: boolean;
        actionUrl?: string;
        params?: Record<string, string>;
        error?: string;
      }>(res, { ok: false });

      if (!data.ok || !data.actionUrl || !data.params) {
        setPaymentStatus("idle");
        setPaymentError(
          data.error === "PAYMENT_NOT_CONFIGURED"
            ? "金流服務尚未開通，請聯繫客服。"
            : "訂單建立失敗，請稍後再試。",
        );
        return;
      }

      // 建立 hidden form，POST 到綠界付款頁（不暴露 CheckMacValue 計算邏輯給前端）
      const form = document.createElement("form");
      form.method = "POST";
      form.action = data.actionUrl;
      form.style.display = "none";

      Object.entries(data.params).forEach(([key, value]) => {
        const input    = document.createElement("input");
        input.type     = "hidden";
        input.name     = key;
        input.value    = value;
        form.appendChild(input);
      });

      document.body.appendChild(form);

      // 單次方案：付款前儲存抽牌暫存資料，付款成功後自動接續
      if (planKey === "single") {
        try {
          const pending: TarotPendingPayment = {
            question,
            topic,
            mode,
            ...(lineResultId ? { resultId: lineResultId, cards } : {}),
            paymentPurpose: lineResultId ? "tarot_unlock_full" : "tarot_single_draw",
            createdAt: Date.now(),
          };
          window.localStorage.setItem(TAROT_PENDING_PAYMENT_KEY, JSON.stringify(pending));
        } catch { /* localStorage 不可用，靜默跳過 */ }
      }

      form.submit();
      // form 送出後頁面會跳轉，不需要 cleanup
    } catch {
      setPaymentStatus("idle");
      setPaymentError("網路異常，請稍後再試。");
    }
  }

  /** 恢復上次付費結果（從 localStorage 重新載入） */
  function restoreLastPaidResult() {
    if (!lastPaidResult) return;
    setQuestion(lastPaidResult.question);
    setCards(lastPaidResult.cards);
    setFullReading(lastPaidResult.fullReading);
    setPaidUnlocked(true);
    setPaidDrawMode(true);
    setStatus("revealed");
    setReadingStatus("done");
    setIsRestoredResult(true);
    setError("");
    setFbSharePending(false);
    // Scroll to reading section after state settles
    window.setTimeout(() => {
      if (readingSectionRef.current) {
        readingSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      setRestoredToastVisible(true);
      window.setTimeout(() => setRestoredToastVisible(false), 3000);
    }, 80);
  }

  // ??? Story download ???????????????????????????????????????????????????????

  // 分享圖文案：只用解讀共鳴句，不放私人問題（問題原文若出現在解讀裡先移除）
  const shareReadingText = (() => {
    const raw = isSingleResult
      ? storyCopy.resultText
      : fullReading
        ? threeCardOverallAnswer
        : freeSummary.message;
    const q = question.trim();
    return q.length >= 4 ? raw.split(q).join("") : raw;
  })();

  async function generateShareBlob(template: ShareTemplateKey): Promise<Blob> {
    if (isSingleResult && storyCard) {
      return generateShareStoryImage({
        template,
        card: {
          nameZh: storyCard.nameZh ?? storyCard.name,
          orientationLabel: storyCard.orientationLabel,
          orientation: storyCard.orientation,
          image: storyCard.image ?? "",
        },
        readingText: shareReadingText,
        siteUrl,
        topicLabel: topic,
      });
    }
    return generateThreeCardShareStoryImage({
      template,
      cards: cards.map((c) => ({
        nameZh: c.nameZh ?? c.name,
        orientationLabel: c.orientationLabel,
        orientation: c.orientation,
        position: c.position,
        image: c.image,
      })),
      readingText: shareReadingText,
      siteUrl,
    });
  }

  function trackShareImage() {
    void fetch("/api/analytics/share-image-download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        anonymousId: getOrCreateAnonId(),
        spreadType: isSingleResult ? "single" : "three",
        source: "web",
      }),
    }).catch(() => {});
  }
  // ??? Mode / topic helpers ?????????????????????????????????????????????????

  function handleModeChange(nextMode: (typeof modes)[number]["key"]) {
    setMode(nextMode);
    onSpreadChange?.(nextMode === "three_card" ? "three" : "single");
    setStatus("idle");
    setCards([]);
    if (nextMode === "single_tarot") {
      setQuestion((cur) => (cur === selectedSpreadQuestion ? "" : cur));
      setSelectedSpreadQuestion("");
    }
    resetReading();
  }

  function selectSpreadQuestion(spreadQuestion: string) {
    setSelectedSpreadQuestion(spreadQuestion);
    setMode("three_card");
    setQuestion(spreadQuestion);
    setStatus("idle");
    setCards([]);
    setSpreadQuestionsOpen(false);
    resetReading();
  }

  // ?????????????????????????????????????????????????????????????????????????
  // Render
  // ?????????????????????????????????????????????????????????????????????????

  return (
    <div className="relative mt-5 min-w-0">
      {/* 操作區：桌機左操作（牌陣／主題／問題／抽牌）右品牌牌背儀式區；
          手機緊湊上下，選擇集中、抽牌按鈕不長捲。無步驟導覽、無多層框。
          抽牌完成後整區隱藏（推薦問題／主題／輸入不再佔結果上方），
          結果成為頁面主體；重新抽牌入口在結果區上方。 */}
      {!canShowReadings ? (
      <section
        ref={operationSectionRef}
        aria-label="抽牌操作"
        className="relative z-10 grid scroll-mt-24 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(240px,340px)] lg:items-start lg:gap-8"
      >
        <div className="order-2 min-w-0 lg:order-1">
          {/* 牌陣 */}
          <fieldset>
            <legend className="text-base font-semibold text-moon">牌陣</legend>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5" role="group" aria-label="選擇牌陣">
              {modes.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={mode === item.key}
                  onClick={() => handleModeChange(item.key)}
                  className={`min-h-[56px] min-w-0 rounded-[6px] border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                    mode === item.key
                      ? "border-[#c9a86a] bg-[#c9a86a] text-[#241d33]"
                      : "border-[#c9a86a]/45 bg-[#121830] text-moon hover:border-[#c9a86a]/80"
                  }`}
                >
                  <span className="font-display block text-lg font-bold leading-snug">{item.label}</span>
                  <span className={`mt-0.5 block text-sm leading-5 ${mode === item.key ? "text-[#241d33]/85" : "text-moon/70"}`}>
                    {item.key === "three_card" ? "過去、現在、接下來" : "此刻最靠近你的訊息"}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          {/* 主題 */}
          <fieldset className="mt-5">
            <legend className="text-base font-semibold text-moon">主題</legend>
            <div className="mt-2.5 grid grid-cols-4 gap-2" role="group" aria-label="選擇主題">
              {topics.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={topic === item}
                  onClick={() => {
                    setTopic(item);
                    setSelectedSpreadQuestion("");
                    setQuestion("");
                    setStatus("idle");
                    setCards([]);
                    resetReading();
                  }}
                  className={`min-h-[52px] min-w-0 rounded-[6px] border px-1 text-base font-bold transition active:scale-95 sm:text-lg ${
                    topic === item
                      ? "border-[#c9a86a] bg-[#c9a86a] text-[#241d33]"
                      : "border-[#c9a86a]/45 bg-[#121830] text-moon hover:border-[#c9a86a]/80"
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </fieldset>

          {/* 問題 */}
          <div className="mt-5">
            <label htmlFor="question" className="text-base font-semibold text-moon">
              你的問題
            </label>
            <p className="mt-1 text-sm leading-6 text-moon/75">
              {isAdmin
                ? "管理員模式：不限抽牌次數"
                : "寫得越具體，解讀越貼近你；也可以把問題放在心裡，直接抽牌。"}
            </p>
            <textarea
              id="question"
              rows={3}
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value);
                setSelectedSpreadQuestion("");
              }}
              className="mt-2.5 min-h-[88px] w-full resize-none rounded-[6px] border border-[#c9a86a]/50 bg-[#0d1226] p-4 text-base leading-7 text-moon outline-none transition placeholder:text-moon/60 focus:border-[#c9a86a]"
              placeholder={textareaPlaceholders[topic]}
            />
          </div>

          {/* 推薦問題：預設收合 */}
          <details
            className="mt-3 border-b border-[#c9a86a]/25"
            open={spreadQuestionsOpen}
            onToggle={(event) => setSpreadQuestionsOpen(event.currentTarget.open)}
          >
            <summary className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 text-base font-medium text-moon/90">
              <span>不知道怎麼問？看推薦問題</span>
              <span className="shrink-0 text-sm text-[#dcc08d]">
                {spreadQuestionsOpen ? "收合" : "展開"}
              </span>
            </summary>
            <div className="pb-4 pt-1">
              <p className="mb-2.5 text-sm font-semibold tracking-[0.08em] text-[#dcc08d]">
                {mode === "three_card" ? currentSpreadGroup.title : `${topic}範例問題`}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(mode === "three_card" ? currentSpreadGroup.questions : singleCardQuestions[topic]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      if (mode === "three_card") {
                        selectSpreadQuestion(item);
                      } else {
                        setQuestion(item);
                        setSpreadQuestionsOpen(false);
                      }
                    }}
                    className={`min-h-[48px] rounded-[6px] border px-3.5 py-2.5 text-left text-base leading-6 transition active:scale-[0.98] ${
                      (mode === "three_card" ? selectedSpreadQuestion : question) === item
                        ? "border-[#f2ead8] bg-[#f2ead8] text-[#241d33]"
                        : "border-[#c9a86a]/40 bg-[#121830] text-moon hover:border-[#c9a86a]/80"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          </details>

          {/* 抽牌入口與免費 / 付費規則（只在 idle 時顯示，避免與抽牌動畫衝突） */}
          {status === "idle" ? (
            isLoadingDraws ? (
              <div className="mt-5 border-t border-[#c9a86a]/25 pt-4">
                <p className="text-base text-moon/85">正在確認今日免費次數…</p>
                <p className="mt-1 text-base leading-7 text-moon/75">
                  每日免費抽牌一次（台灣時間午夜重置），先看牌面與基礎解讀；完整解讀 NT$49，付款後自動解鎖。
                </p>
              </div>
            ) : isBlockedState ? (
              <div className="mt-5 border-t border-[#c9a86a]/25 pt-4">
                <p className="text-base font-semibold text-moon">今日免費次數已使用完畢</p>
                <p className="mt-1 text-base leading-7 text-moon/80">
                  每日免費抽牌一次，明天台灣時間 00:00 重置。想今天繼續抽，可以在下方輸入通行碼或購買通行碼；完整解讀 NT$49，付款後自動解鎖。
                </p>
              </div>
            ) : isOutOfFreeDraws && hasActivePass ? (
              <div className="mt-5 border-t border-[#c9a86a]/25 pt-4">
                <p className="text-base font-semibold text-moon">已啟用通行碼</p>
                <p className="mt-1 text-base leading-7 text-moon/80">
                  今日免費次數已用完，這次用通行碼抽牌；解鎖完整解讀時扣除 1 次。
                </p>
                <button
                  type="button"
                  onClick={handleDrawButtonClick}
                  className="btn-primary mt-4 w-full disabled:cursor-not-allowed disabled:opacity-60"
                >
                  開始抽牌
                </button>
              </div>
            ) : (
              <div className="mt-5 border-t border-[#c9a86a]/25 pt-4">
                <p className="text-base font-semibold text-moon">
                  今日免費抽牌{isAdmin ? "（管理員不限次數）" : `・還剩 ${drawsRemaining ?? 1} 次`}
                </p>
                <p className="mt-1 text-base leading-7 text-moon/80">
                  每日免費一次（台灣時間午夜重置），免費看牌面與基礎解讀；完整解讀 NT$49，付款後自動解鎖，不必另外輸入通行碼。
                </p>
                <button
                  type="button"
                  onClick={handleFreeDrawButtonClick}
                  className="btn-primary mt-4 w-full disabled:cursor-not-allowed disabled:opacity-60"
                >
                  使用今日免費次數抽牌
                </button>
              </div>
            )
          ) : null}
        </div>

        {/* 品牌牌背儀式區：裝飾為主、不搶操作。手機為上方矮橫幅，
            桌機右欄縮窄且高度上限約 420px，抽牌按鈕在左欄一眼可見。 */}
        <aside aria-hidden="true" className="order-1 min-w-0 lg:order-2">
          <figure className="relative h-20 overflow-hidden rounded-[8px] ring-1 ring-[#c9a86a]/35 sm:h-28 lg:h-[420px] lg:max-h-[420px]">
            <NextImage
              src="/images/brand/card-back.webp"
              alt=""
              fill
              sizes="(max-width: 1024px) 100vw, 340px"
              className="object-cover object-[center_28%] lg:object-center"
              priority={false}
            />
            <figcaption className="absolute inset-x-0 bottom-0 bg-[#0d1226]/72 px-4 py-2.5 text-center text-sm tracking-[0.14em] text-[#f2ead8]">
              在心裡默念你的問題，準備好再抽牌
            </figcaption>
          </figure>
        </aside>
      </section>
      ) : null}

      {/* ?? Error notice ?? */}
      {/* 恢復上次付費結果（僅在 idle 且 localStorage 有資料時顯示） */}
      {status === "idle" && lastPaidResult && !isRestoredResult ? (
        <div className="relative z-10 mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={restoreLastPaidResult}
            className="min-h-[48px] rounded-[6px] border border-moon/22 bg-white/5 px-4 py-2 text-base text-moon/75 transition hover:bg-white/10 hover:text-moon/85"
          >
            恢復上次結果
          </button>
          <span className="text-base text-moon/75">
            {new Date(lastPaidResult.createdAt).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>
      ) : null}

      {/* Toast：恢復成功提示 */}
      {restoredToastVisible ? (
        <div className="min-h-[48px] relative z-10 mt-3 flex items-center gap-2 rounded-[8px] border border-aurora/30 bg-aurora/10 px-4 py-2.5 text-base text-aurora/90 reading-fade-in">
          <span>✓</span>
          <span>已恢復上次抽牌結果</span>
        </div>
      ) : null}

      {error ? (
        <div className="relative z-10 mt-4 rounded-[8px] border border-lavender/30 bg-nebula/20 p-4 text-base text-moon">
          <p>{error}</p>
          {!isAdmin && drawsRemaining === 0 ? (
            <p className="mt-2 text-moon/80">
              今日免費抽牌已使用完畢。你可以購買宇宙通行碼，繼續抽牌並解鎖完整解讀。
            </p>
          ) : null}
        </div>
      ) : null}

      {/* ?? Ritual animation ?? */}
      <div ref={ritualRef} className="scroll-mt-24">
      {status === "drawing" ||
      status === "selecting" ||
      status === "revealing" ? (
        <TarotShuffleAnimation
          stage={status}
          cardCount={cardCount}
          selectedIndex={selectedCardIndex}
          revealedCards={cards}
          topic={topic}
          onSelect={revealCards}
          onSkip={skipRitual}
        />
      ) : null}
      </div>

      {/* ── D：已有通行碼輸入區（卡牌區下方，僅在次數用完且無有效通行碼時顯示）── */}
      {isOutOfFreeDraws && !hasActivePass && status === "idle" ? (
        <div className="relative z-10 mt-6 border-t border-[#c9a86a]/25 pt-5">
          <p className="text-base font-semibold text-moon">已有通行碼？</p>
          <div className="mt-3 flex flex-col gap-2">
            <input
              type="text"
              value={preDrawCode}
              onChange={(e) => { setPreDrawCode(e.target.value.toUpperCase()); setPreDrawCodeError(""); }}
              onKeyDown={(e) => e.key === "Enter" && !preDrawCodeChecking && void handlePreDrawCode()}
              placeholder="輸入你的宇宙通行碼"
              maxLength={12}
              disabled={preDrawCodeChecking}
              className="min-h-[52px] w-full rounded-[6px] border border-[#c9a86a]/50 bg-[#0d1226] px-4 py-3 font-mono text-base tracking-[0.12em] text-moon placeholder:text-moon/65 outline-none transition focus:border-[#c9a86a]"
              aria-label="宇宙通行碼"
            />
            <button
              type="button"
              onClick={() => void handlePreDrawCode()}
              disabled={preDrawCodeChecking || !preDrawCode.trim()}
              className="min-h-[52px] w-full rounded-[6px] border border-[#8f713c] bg-[#c3a468] px-5 py-3 text-base font-bold text-[#241d33] transition hover:bg-[#cbb07a] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {preDrawCodeChecking ? "驗證中…" : "啟用通行碼並開始抽牌"}
            </button>
          </div>
          {preDrawCodeError && (
            <p className="mt-2 text-base text-red-300/90" role="alert">{preDrawCodeError}</p>
          )}
          <p className="mt-2 text-base text-moon/75">
            <a href="/redeem/check" className="inline-flex min-h-[44px] items-center text-[#dcc08d] underline underline-offset-4 transition hover:text-moon">查詢剩餘次數</a>
          </p>
        </div>
      ) : null}

      {/* ── E：購買通行碼方案（卡牌區下方，僅在次數用完且無有效通行碼時顯示）── */}
      {isOutOfFreeDraws && !hasActivePass && status === "idle" ? (
        <div className="relative z-10 mt-6 border-t border-[#c9a86a]/25 pt-5">
          <p className="text-base font-semibold text-moon/80">想今天繼續抽？</p>
          <p className="mt-1 text-base leading-7 text-moon/75">
            如果想今天繼續抽牌，可以購買通行碼；不急的話，明天也會恢復免費次數。
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {PASS_PLANS.map((plan) => (
              <button
                key={plan.key}
                type="button"
                onClick={() => { setSelectedPlan(plan); openPaidDrawModal(); }}
                className="min-h-[76px] rounded-[8px] border border-[#c9a86a]/40 bg-[#0d1226] p-4 text-left transition hover:border-[#c9a86a]/80 active:scale-[0.98]"
              >
                <p className="text-base text-[#dcc08d]">{plan.label}</p>
                <p className="mt-0.5 text-xl font-bold text-moon">{plan.price} 元</p>
                <p className="mt-1 text-base leading-6 text-moon/75">{plan.desc}</p>
              </button>
            ))}
          </div>
          <p className="mt-2 text-center text-base text-moon/75">付款後可立即使用，次數有效期 60 天</p>
        </div>
      ) : null}

      {canShowReadings ? (
        <section
          ref={readingSectionRef}
          aria-label="抽牌結果"
          className="relative z-10 mt-2 scroll-mt-24"
        >
          {/* 結果成為主體後，保留低調的重新抽牌入口（回到操作區） */}
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-sm tracking-[0.18em] text-[#dcc08d]">
              {isSingleResult ? "單張牌結果" : "三張牌結果"}
              {topic ? <span className="ml-2 tracking-normal text-moon/70">・{topic}</span> : null}
            </p>
            <button
              type="button"
              onClick={handleRedraw}
              className="min-h-[44px] shrink-0 rounded-[6px] border border-[#c9a86a]/50 px-4 text-base font-medium text-moon transition hover:border-[#c9a86a] active:scale-[0.98]"
            >
              重新抽牌
            </button>
          </div>
          {codeDeductResult !== null && (
            <p className="mb-4 border-l-2 border-aurora/60 pl-3 text-base text-aurora/90">
              ✓ 解鎖成功，本通行碼剩餘 {codeDeductResult.remainingUses} 次。
            </p>
          )}
          {codeDeductError && (
            <p className="mb-4 border-l-2 border-red-300/60 pl-3 text-base text-red-300/90">
              {codeDeductError}
            </p>
          )}

          {/* 結果首屏：牌＋精簡結論橫向平衡（桌機左右、手機上下緊湊）。
              三張牌桌機單張約 222px（左欄上限 700px），右結論卡只放首句、
              高度與牌區接近，不再超長、左下不留大片空白；
              完整解讀在下方全寬閱讀欄。單張置中收窄，避免右欄過寬過扁。 */}
          <div
            className={`grid items-start gap-6 lg:gap-8 ${
              isSingleResult
                ? "lg:grid-cols-[260px_minmax(0,560px)] lg:items-center lg:justify-center"
                : "lg:grid-cols-[minmax(0,700px)_minmax(320px,1fr)]"
            }`}
          >
            <div className={isSingleResult ? "mx-auto w-full max-w-[220px] sm:max-w-[260px] lg:mx-0" : "min-w-0"}>
              {isSingleResult ? (
                <figure className="reading-fade-in">
                  <div className="overflow-hidden rounded-[8px] ring-1 ring-[#c9a86a]/45">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={cards[0].image}
                      alt={`${cards[0].name}塔羅牌`}
                      className={`block aspect-[2/3] w-full object-cover ${cards[0].orientation === "reversed" ? "rotate-180" : ""}`}
                    />
                  </div>
                  <figcaption className="mt-3 text-center lg:text-left">
                    <span className="font-display text-2xl font-semibold text-moon">{cards[0].name}</span>
                    <span className="ml-2 text-base text-[#dcc08d]">{cards[0].orientationLabel}</span>
                    <span className="mt-1 block text-base leading-6 text-moon/75">
                      {((cards[0].orientation === "reversed"
                        ? cards[0].reversedKeywords
                        : cards[0].uprightKeywords) ?? cards[0].keywords ?? [])
                        .slice(0, 4)
                        .join("・")}
                    </span>
                  </figcaption>
                </figure>
              ) : (
                <div className="grid grid-cols-3 gap-3 sm:gap-4">
                  {cards.map((card, index) => (
                    <figure key={`${card.id}-${index}`} className="reading-fade-in min-w-0">
                      <p className="mb-1.5 text-center text-sm tracking-[0.12em] text-[#dcc08d]">
                        {card.position ?? `第 ${index + 1} 張`}
                      </p>
                      <div className="overflow-hidden rounded-[6px] ring-1 ring-[#c9a86a]/45">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={card.image}
                          alt={`${card.name}塔羅牌`}
                          className={`block aspect-[2/3] w-full object-cover ${card.orientation === "reversed" ? "rotate-180" : ""}`}
                        />
                      </div>
                      <figcaption className="mt-2 text-center">
                        <span className="text-base font-semibold leading-snug text-moon sm:text-lg">{card.name}</span>
                        <span className="ml-1.5 text-sm text-[#dcc08d]">{card.orientationLabel}</span>
                        <span className="mt-0.5 block text-sm leading-5 text-moon/70">
                          {((card.orientation === "reversed"
                            ? card.reversedKeywords
                            : card.uprightKeywords) ?? card.keywords ?? [])
                            .slice(0, 3)
                            .join("・")}
                        </span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </div>

            {/* 首屏右側（手機在牌下方）：精簡綜合結論，或免費基礎來信 */}
            {hasFullAccess ? (
              <div className="letter-paper shadow-none">
                <p className="letter-eyebrow">完整解讀 · 綜合結論</p>
                <h3 className="mt-2 text-xl font-semibold leading-[1.5] text-[#33241a]">
                  你的完整來信
                </h3>
                {question.trim() ? (
                  <p className="letter-muted mt-2 line-clamp-2 text-base leading-[1.8]">
                    你問的是：{question.trim()}
                  </p>
                ) : null}
                <div className="mt-4">
                  {readingStatus === "loading" ? (
                    <>
                      <p className="mb-2 text-base tracking-[0.12em] text-[#7a5c2c]">
                        專屬解讀撰寫中…
                      </p>
                      <p className="letter-body letter-muted">
                        正在為你撰寫專屬解讀…
                      </p>
                    </>
                  ) : heroConclusion ? (
                    <ReadingParagraphs body={heroConclusion} lead />
                  ) : readingStatus === "done" && fullReading ? (
                    <p className="letter-body">
                      {isSingleResult
                        ? "這張牌的完整訊息整理在下方，慢慢往下讀。"
                        : "三張牌的完整訊息整理在下方，慢慢往下讀。"}
                    </p>
                  ) : null}
                </div>
                {readingStatus === "done" && fullReading ? (
                  <p className="letter-rule letter-muted mt-5 pt-4 text-base leading-[1.85]">
                    {isSingleResult
                      ? "下方是完整解讀：牌義、針對你問題的分析與接下來的建議。"
                      : "下方是完整解讀：逐張牌義（可切換章節）、針對你問題的分析與接下來的建議。"}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="letter-paper shadow-none">
                <p className="letter-eyebrow">宇宙來信 · 基礎解讀</p>
                <h3 className="mt-2 text-xl font-semibold leading-[1.5] text-[#33241a]">
                  {isSingleResult
                    ? `${cards[0].name}${cards[0].orientationLabel}，先陪你看到這裡`
                    : "三張牌，先陪你看到這裡"}
                </h3>
                <div className="mt-4">
                  {readingStatus === "loading" ? (
                    <p className="letter-body letter-muted">正在把牌義整理成你的訊息…</p>
                  ) : (
                    <>
                      <p className="letter-body">{freeSummary.message}</p>
                      <p className="letter-rule letter-muted mt-5 pt-4 text-base leading-[1.85]">
                        {freeSummary.reminder}
                      </p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 完整解讀：橫跨主要內容寬（桌機閱讀欄 max-w 置中、手機全寬），
              首屏已顯示的精簡結論不在此重複；收藏／分享入口統一在下方工具列。 */}
          {hasFullAccess && readingStatus === "done" && fullReading ? (
            <div className="letter-paper mx-auto mt-8 w-full max-w-[880px] shadow-none">
              <p className="letter-eyebrow">完整解讀</p>
              <h3 className="letter-title mt-2">
                {isSingleResult ? "這張牌的完整解讀" : "三張牌的完整解讀"}
              </h3>
              <div className="mt-5">
                {!isSingleResult ? (
                  <ThreeCardReadingDisplay
                    key={`${cards.map((c) => c.id ?? c.name).join("-")}-${fullReading.length}`}
                    text={fullReading}
                    cards={cards}
                    heroConclusion={heroConclusion}
                  />
                ) : (
                  <ReadingSectionList text={fullReading} heroConclusion={heroConclusion} />
                )}
              </div>
            </div>
          ) : null}

          {/* 精簡付費入口：情緒標題＋三項重點＋一小段預覽＋NT$49＋按鈕＋付款說明 */}
          {!hasFullAccess ? (
            <div className="mt-8 border-t border-[#c9a86a]/30 pt-6">
              <p className="text-sm tracking-[0.18em] text-[#dcc08d]">完整來信 · NT$49</p>
              <h3 className="font-display mt-2 text-2xl font-semibold leading-relaxed text-moon">
                {isSingleResult
                  ? "這張牌還有一半的話，想聽完嗎？"
                  : "三張牌的故事，想一次讀完嗎？"}
              </h3>
              <ul className="mt-4 grid gap-2 sm:grid-cols-3 sm:gap-4">
                {(isSingleResult
                  ? [
                      "對照你的問題，說清這張牌的結論與原因",
                      "你現在最容易看漏的盲點與實際行動訊號",
                      "接下來 3～7 天，先做哪一小步",
                    ]
                  : [
                      "把過去、現在、接下來三張牌串起來的脈絡與結論",
                      "現在卡住的點，與接下來要避開的風險",
                      "接下來 3～7 天的具體建議",
                    ]
                ).map((item) => (
                  <li key={item} className="flex items-start gap-2 text-base leading-7 text-moon/85">
                    <span className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-[#c9a86a]" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-4 max-w-[42em] border-l-2 border-[#c9a86a]/50 pl-4 text-base leading-7 text-moon/80">
                先讀一小段：
                {cards[0]
                  ? `${cards[0].name}${cards[0].orientationLabel}的牌面訊息是「${(cards[0].cosmicMessage || freeSummary.message).split(/[。！？]/)[0]}」。完整來信會把這句話放回你的問題裡，一段一段說清楚。`
                  : "完整來信會把牌面訊息放回你的問題裡，一段一段說清楚。"}
              </p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => { setSelectedPlan(PASS_PLANS[0]); openPaidDrawModal(); }}
                  className="btn-primary w-full sm:w-auto sm:min-w-[300px]"
                >
                  解鎖完整來信 NT$49
                </button>
                <p className="text-sm leading-6 text-moon/70">
                  付款後自動解鎖本次結果，不需另外輸入通行碼。
                  系統異常或重複扣款，24 小時內聯繫
                  <a href="mailto:ciut0000@gmail.com" className="text-[#dcc08d] underline underline-offset-4 hover:text-moon">客服信箱</a>
                  可補發或退款；付款前會再請你確認相關同意事項。
                </p>
              </div>

              {/* 已有通行碼／購買方案：收合保留，不佔版面 */}
              <details className="mt-5 border-t border-white/10">
                <summary className="flex min-h-[48px] cursor-pointer items-center text-base font-medium text-moon/85">
                  已有宇宙通行碼，或想購買通行碼方案
                </summary>
                <div className="pb-2 pt-1">
                  {lineResultId ? (
                    <>
                      <RedeemCodeBlock
                        resultId={lineResultId}
                        onUnlocked={(fullText, _remaining) => {
                          setFullReading(fullText);
                          setPaidUnlocked(true);
                          setReadingStatus("done");
                        }}
                      />
                      <p className="mt-2 text-base text-moon/75">
                        <a href="/redeem/check" className="inline-flex min-h-[44px] items-center text-[#dcc08d] underline underline-offset-4 transition hover:text-moon">查詢我的宇宙通行碼剩餘次數</a>
                      </p>
                    </>
                  ) : null}
                  <p className="mt-3 text-base leading-6 text-moon/75">
                    通行碼可自行使用，也可分享給朋友；每解鎖一次完整版扣除 1 次，購買後 60 天內使用完畢。
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {PASS_PLANS.map((plan) => (
                      <button
                        key={plan.key}
                        type="button"
                        onClick={() => { setSelectedPlan(plan); openPaidDrawModal(); }}
                        className="min-h-[72px] rounded-[6px] border border-[#c9a86a]/35 bg-[#0d1226]/55 p-4 text-left transition hover:border-[#c9a86a]/70 active:scale-[0.98]"
                      >
                        <p className="text-base text-[#d8bd70]">{plan.label}</p>
                        <p className="mt-0.5 text-lg font-bold text-moon">{plan.price} 元</p>
                        <p className="mt-1 text-sm leading-6 text-moon/70">{plan.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </details>
            </div>
          ) : null}

          {/* 分享／收藏統一入口：主按鈕只保留「製作分享圖」與「LINE 收藏」；
              其他社群與 Email 收藏收進「更多分享」。LINE claim 入口全頁只此一處
              （免費狀態的 LINE 收藏為加入官方帳號，不改變既有權益判斷）。 */}
          <div className="relative mt-8 border-t border-white/10 pt-6">
            <div className="flex flex-wrap items-start gap-3">
              <button
                type="button"
                onClick={() => {
                  setShareModalOpen(true);
                }}
                className="btn-ghost min-h-[52px] px-6"
              >
                製作分享圖
              </button>
              {hasFullAccess && readingStatus === "done" && fullReading ? (
                <div
                  className={
                    lineClaimStatus === "idle" || lineClaimStatus === "loading"
                      ? "min-w-0"
                      : "order-4 w-full min-w-0 max-w-[560px] basis-full"
                  }
                >
                  <LineClaimSection
                    status={lineClaimStatus}
                    claimCode={lineClaimCode}
                    error={lineClaimError}
                    onOpen={() => void openLineClaimFlow()}
                    onCheck={() => void checkLineClaimStatus()}
                    onReset={() => { setLineClaimStatus("idle"); setLineClaimError(""); setLineClaimCode(""); }}
                  />
                </div>
              ) : (
                <a
                  href={LINE_OFFICIAL_ACCOUNT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[52px] items-center justify-center rounded-[6px] px-6 text-base font-semibold text-white transition hover:opacity-90 active:scale-95"
                  style={{ background: "#047a38" }}
                >
                  LINE 收藏
                </a>
              )}
              <details className="group">
                <summary className="flex min-h-[52px] cursor-pointer list-none items-center rounded-[6px] border border-white/20 px-5 text-base font-medium text-moon/85 transition hover:border-[#c9a86a]/60 [&::-webkit-details-marker]:hidden">
                  更多分享
                </summary>
                <div className="absolute right-0 top-[calc(1.5rem+60px)] z-20 w-[min(320px,calc(100vw-2rem))] space-y-2 rounded-[8px] border border-[#c9a86a]/35 bg-[#121830] p-3 shadow-[0_18px_44px_rgba(3,5,16,0.45)]">
                  <a
                    href={`https://www.threads.net/intent/post?text=${encodeURIComponent(`我抽到了${cards.map((c) => c.name).join("、")}，宇宙偷偷話正在提醒我一件事。免費抽牌：${siteUrl}/tarot${isSingleResult ? "" : "?spread=three"}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[48px] items-center rounded-[6px] border border-white/15 px-4 text-base font-medium text-moon/90 transition hover:border-[#c9a86a]/60 active:scale-[0.98]"
                  >
                    分享到 Threads
                  </a>
                  <a
                    href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(`${siteUrl}/tarot${isSingleResult ? "" : "?spread=three"}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[48px] items-center rounded-[6px] border border-white/15 px-4 text-base font-medium text-moon/90 transition hover:border-[#c9a86a]/60 active:scale-[0.98]"
                  >
                    分享到 LINE
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${siteUrl}/tarot${isSingleResult ? "" : "?spread=three"}`;
                      navigator.clipboard?.writeText(url).then(() => {
                        setLinkCopied(true);
                        window.setTimeout(() => setLinkCopied(false), 2500);
                      }).catch(() => {});
                    }}
                    className="flex min-h-[48px] w-full items-center rounded-[6px] border border-white/15 px-4 text-left text-base font-medium text-moon/90 transition hover:border-[#c9a86a]/60 active:scale-[0.98]"
                  >
                    {linkCopied ? "✓ 已複製連結" : "複製連結"}
                  </button>
                  {hasFullAccess && readingStatus === "done" && fullReading && lineResultId ? (
                    <div className="border-t border-white/10 pt-1">
                      <EmailResultBlock resultId={lineResultId} />
                    </div>
                  ) : null}
                </div>
              </details>
            </div>
          </div>
        </section>
      ) : null}

      {/* Payment modal */}
      {paymentModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-4">
          <div className="gold-panel max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-[8px] p-5 sm:p-6">
            {paymentStatus === "success" && purchasedCode ? (
              /* 購買成功畫面 */
              <div>
                {/* 未保存防呆確認彈窗 */}
                {showUnsavedWarning && (
                  <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-5">
                    <div className="w-full max-w-xs rounded-[8px] border border-white/15 bg-midnight p-5 shadow-glow">
                      <p className="text-base font-semibold text-moon">你還沒有保存通行碼</p>
                      <p className="mt-2 text-base leading-6 text-[#6b543c]">
                        你還沒有複製或寄送通行碼，之後可能會找不到剩餘次數。確定要直接開始抽牌嗎？
                      </p>
                      <div className="mt-4 flex gap-2">
                        <button
                          type="button"
                          onClick={() => setShowUnsavedWarning(false)}
                          className="min-h-[48px] flex-1 rounded-[6px] border border-[#d8bd70]/50 px-3 py-2.5 text-base font-semibold text-[#d8bd70] transition hover:border-[#d8bd70]/80 active:scale-95"
                        >
                          先返回保存
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowUnsavedWarning(false);
                            if (purchasedCode) setPreDrawCodePending(purchasedCode.code);
                            setPaymentModalOpen(false);
                            setPaidUnlocked(true);
                            void draw({ paid: true });
                          }}
                          className="min-h-[48px] flex-1 rounded-[6px] border border-white/15 px-3 py-2.5 text-base text-[#6b543c] transition hover:border-white/30 hover:text-[#3d2c1e] active:scale-95"
                        >
                          確定開始抽牌
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* 通行碼顯示 */}
                <div className="text-center">
                  <p className="text-base tracking-[0.12em] text-aurora/80">購買成功！</p>
                  <h3 className="mt-3 text-xl font-semibold text-moon">你的宇宙通行碼</h3>
                  <div className="mt-4 rounded-[8px] border border-[#d8bd70]/40 bg-[#d8bd70]/8 px-5 py-4">
                    <p className="break-all font-mono text-2xl font-bold tracking-[0.12em] text-[#dcc08d] select-all">
                      {purchasedCode.code}
                    </p>
                  </div>
                  <div className="mt-4 space-y-1 text-base text-moon/80 text-left">
                    <p>方案：{purchasedCode.displayName}</p>
                    <p>可解鎖次數：{purchasedCode.totalUses} 次</p>
                    <p>有效期限：購買後 60 天內使用完畢</p>
                  </div>
                </div>

                {/* 保存提醒 + 複製按鈕 + Email 區塊 */}
                <div className="mt-4 rounded-[6px] border border-[#d8bd70]/25 bg-[#d8bd70]/6 px-4 py-4">
                  <p className="text-base font-semibold text-[#d8bd70]">先保存你的通行碼</p>
                  <p className="mt-1 mb-3 text-base leading-7 text-moon/75">
                    通行碼是查詢剩餘次數與再次使用的憑證，建議先複製或寄到 Email 後再開始抽牌。
                  </p>

                  {/* 複製通行碼 */}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(purchasedCode.code).then(() => {
                        setCodeCopied(true);
                        window.setTimeout(() => setCodeCopied(false), 3000);
                      }).catch(() => {});
                    }}
                    className="min-h-[48px] mb-3 w-full rounded-[6px] border border-[#d8bd70]/60 bg-[#d8bd70]/12 px-4 py-2.5 text-base font-semibold text-[#d8bd70] transition hover:bg-[#d8bd70]/22 hover:border-[#d8bd70]/80 active:scale-95"
                  >
                    {codeCopied ? "✓ 已複製通行碼，請妥善保存。" : "複製通行碼"}
                  </button>

                  {/* Email 保存 */}
                  {codeEmailStatus === "not_configured" ? (
                    <p className="text-base text-moon/75">Email 服務尚未啟用，請先複製通行碼保存。</p>
                  ) : codeEmailStatus === "sent" ? (
                    <p className="text-base font-medium text-aurora">✓ 已寄出通行碼，請到信箱確認。</p>
                  ) : (
                    <>
                      <input
                        type="email"
                        value={codeEmailInput}
                        onChange={(e) => { setCodeEmailInput(e.target.value); if (codeEmailStatus === "error") setCodeEmailStatus("idle"); }}
                        placeholder="請輸入你的 Email"
                        disabled={codeEmailStatus === "sending"}
                        className="mb-2 min-h-[52px] w-full rounded-[6px] border border-[#c9a86a]/50 bg-[#0d1226] px-3 py-2.5 text-base text-moon placeholder:text-moon/65 outline-none transition focus:border-[#c9a86a]"
                        aria-label="Email"
                      />
                      <button
                        type="button"
                        disabled={codeEmailStatus === "sending" || !codeEmailInput.trim()}
                        onClick={() => {
                          if (!purchasedCode) return;
                          setCodeEmailStatus("sending");
                          fetch("/api/email/send-redeem-code", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              email: codeEmailInput.trim(),
                              code: purchasedCode.code,
                              planName: purchasedCode.planName,
                              displayName: purchasedCode.displayName,
                              totalUses: purchasedCode.totalUses,
                              remainingUses: purchasedCode.totalUses,
                              expiresAt: purchasedCode.expiresAt,
                            }),
                          })
                            .then((r) => readJsonResponse<{ ok: boolean; error?: string }>(r, { ok: false }))
                            .then((d) => setCodeEmailStatus(d.ok ? "sent" : d.error === "EMAIL_NOT_CONFIGURED" ? "not_configured" : "error"))
                            .catch(() => setCodeEmailStatus("error"));
                        }}
                        className="min-h-[48px] w-full rounded-[6px] bg-[#d8bd70]/18 px-4 py-2.5 text-base font-semibold text-[#d8bd70] transition hover:bg-[#d8bd70]/28 disabled:opacity-50 active:scale-95"
                      >
                        {codeEmailStatus === "sending" ? "寄送中…" : "寄送通行碼到 Email"}
                      </button>
                    </>
                  )}
                  {codeEmailStatus === "error" && (
                    <p className="mt-1.5 text-base text-red-300/90">
                      寄送失敗，請確認 Email 是否正確，或先複製通行碼保存。
                    </p>
                  )}
                </div>

                {/* 查詢剩餘次數連結 */}
                <div className="mt-2 text-center">
                  <a
                    href={`/redeem/check?code=${encodeURIComponent(purchasedCode.code)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center text-base text-[#dcc08d] underline underline-offset-4 transition hover:text-moon"
                  >
                    查詢剩餘次數
                  </a>
                </div>

                {/* 立即使用（次要按鈕） */}
                <div className="mt-4 border-t border-white/8 pt-4 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      const saved = codeCopied || codeEmailStatus === "sent";
                      if (!saved) {
                        setShowUnsavedWarning(true);
                      } else {
                        if (purchasedCode) setPreDrawCodePending(purchasedCode.code);
                        setPaymentModalOpen(false);
                        setPaidUnlocked(true);
                        void draw({ paid: true });
                      }
                    }}
                    className="min-h-[48px] w-full rounded-[6px] border border-white/18 px-5 py-2.5 text-base text-moon/75 transition hover:border-white/35 hover:text-moon/90 active:scale-95"
                  >
                    我已保存通行碼，立即抽牌
                  </button>
                  <p className="mt-2 text-base text-moon/75">
                    稍後也可以用此通行碼查詢剩餘次數或再次使用。
                  </p>
                </div>
              </div>
            ) : (
              /* 付款前確認畫面（導向綠界信用卡付款頁） */
              <div className="text-center">
                <p className="text-base tracking-[0.12em] text-[#dcc08d]">購買宇宙通行碼</p>
                <h3 className="mt-2 text-xl font-semibold text-moon">
                  {selectedPlan ? selectedPlan.label : "宇宙通行碼 單次"}
                </h3>
                <div className="mt-3 rounded-[8px] border border-white/10 bg-white/6 p-3">
                  <p className="text-base text-moon/75">費用</p>
                  <p className="mt-0.5 text-2xl font-semibold text-moon">NT$ {selectedPlan ? selectedPlan.price : 49}</p>
                  <p className="mt-1 text-base text-moon/75">購買後 60 天有效 · 可解鎖 {selectedPlan ? (selectedPlan.key === "single" ? 1 : selectedPlan.key === "five" ? 5 : 10) : 1} 次完整版</p>
                </div>

                {/* Email 輸入（選填，付款後寄送通行碼） */}
                <div className="mt-4 text-left">
                  <label htmlFor="checkout-email" className="text-base font-medium text-moon/80">
                    Email（用來接收通行碼備份）
                  </label>
                  <input
                    id="checkout-email"
                    type="email"
                    value={checkoutEmail}
                    onChange={(e) => setCheckoutEmail(e.target.value)}
                    placeholder="請輸入你的 Email"
                    className="mt-1.5 min-h-[52px] w-full rounded-[6px] border border-[#c9a86a]/50 bg-[#0d1226] px-4 py-2.5 text-base text-moon placeholder:text-moon/65 outline-none transition focus:border-[#c9a86a]"
                    disabled={paymentStatus === "processing"}
                  />
                  <p className="mt-1.5 text-base leading-7 text-moon/75">
                    只用來寄送通行碼備份與收據，不寄廣告。付款完成頁也會直接顯示通行碼。
                  </p>
                </div>

                <PaymentConsentChecklist
                  value={paymentConsents}
                  onChange={setPaymentConsents}
                  disabled={paymentStatus === "processing"}
                />
                {!arePaidConsentsAccepted(paymentConsents) && (
                  <p className="mt-2 text-base leading-7 text-moon/75">
                    勾選上方確認後，即可前往付款。
                  </p>
                )}

                {paymentError && (
                  <p className="mt-3 text-base text-red-300/80" role="alert">{paymentError}</p>
                )}

                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => { setPaymentModalOpen(false); setPaymentError(""); }}
                    className="min-h-[52px] rounded-[6px] border border-[#c9a86a]/60 px-5 py-3 text-base font-semibold text-moon transition hover:bg-white/10"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => void startEcpayPayment()}
                    disabled={paymentStatus === "processing" || !arePaidConsentsAccepted(paymentConsents)}
                    className="min-h-[52px] flex-1 rounded-[6px] border border-[#8f713c] bg-[#c3a468] px-5 py-3 text-base font-bold text-[#241d33] transition hover:bg-[#cbb07a] disabled:opacity-55"
                  >
                    {paymentStatus === "processing" ? "導向付款頁…" : "前往綠界安全付款"}
                  </button>
                </div>
                <p className="mt-4 text-base leading-6 text-moon/75 text-center px-2">
                  付款將前往綠界金流安全頁面完成刷卡，本站不會保存你的完整信用卡資料。<br />
                  本服務為即時產生之數位內容，付款成功並取得通行碼後恕不退費。
                  若付款成功但未收到通行碼，請於 24 小時內聯繫
                  <a href="mailto:ciut0000@gmail.com" className="inline-flex min-h-[44px] items-center text-[#dcc08d] underline underline-offset-4 hover:text-moon">客服信箱</a>。
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* 統一分享彈窗：預覽即實際生成圖，iPhone 原生分享／長按儲存／下載原圖 */}
      <ShareImageModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        title="製作分享圖"
        filename={isSingleResult ? "universe-whisper-story.png" : "universe-whisper-three-card.png"}
        generate={generateShareBlob}
        onGenerated={trackShareImage}
      />
    </div>
  );
}
