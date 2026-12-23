// ─────────────────────────────────────────────────────────────────────────────
// 宇宙偷偷話 — 免費解讀／分享標題／財運牌義的預寫文案組裝
//
// 原則（去 AI 化）：
// - 每句都要帶到本次牌名、正逆位、關鍵字或主題裡看得見的觀察點；
//   抽掉牌名與主題還能照用的句子不寫。
// - 不替第三者讀心（不宣稱對方想法），不保證未來、不給確定時間。
// - 免費版給完整的一次體驗：牌義方向＋主題觀察點＋一個做得到的小步。
//   付費版的額外價值在 reminder 裡說清楚：對照問題原文、牌間因果、
//   行動步驟與觀察指標，而不是把免費版換句話說。
// ─────────────────────────────────────────────────────────────────────────────

export type ReadingCopyTopic = "愛情" | "工作" | "生活" | "財運";

export type ReadingCopyCard = {
  id: string;
  suit?: string;
  name: string;
  keywords?: string[];
  uprightKeywords?: string[];
  reversedKeywords?: string[];
  uprightMeaning?: string;
  reversedMeaning?: string;
  meanings?: Partial<
    Record<"love" | "work" | "life", { upright: string; reversed: string }>
  >;
  orientation: "upright" | "reversed";
  orientationLabel: "正位" | "逆位";
  position?: string;
  cosmicMessage?: string;
};

const BANNED_REPLACEMENTS: [RegExp, string][] = [
  [/請確認不是逃避前進/g, "慢下來不等於退開，先看清自己在等什麼"],
  [/對這個問題，牌面傾向是/g, ""],
  [/今晚的信，落在/g, ""],
  [/宇宙(正在)?提醒你/g, "這張牌把重點放在"],
  [/宇宙要你/g, "可以先"],
  [/宇宙會回應你/g, "事情會回應"],
  [/把心收回來/g, "先把注意力放回自己能決定的部分"],
  [/答案會(在[^，。]*)?慢慢(浮現|出現|清楚)/g, "先看接下來幾天的實際變化"],
  [/\s+/g, " "],
];

function clean(text?: string): string {
  let out = text ?? "";
  for (const [pattern, replacement] of BANNED_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out.trim();
}

function sentencesOf(text?: string): string[] {
  return clean(text).match(/[^。！？]+[。！？]/g) ?? [];
}

function keywordsOf(card: ReadingCopyCard): string[] {
  const list =
    (card.orientation === "reversed"
      ? card.reversedKeywords
      : card.uprightKeywords) ??
    card.keywords ??
    [];
  return list.slice(0, 2);
}

function meaningKeyOf(topic?: ReadingCopyTopic): "love" | "work" | "life" {
  if (topic === "工作") return "work";
  if (topic === "愛情") return "love";
  // 生活與未選主題都走 life，不再預設成愛情牌義（避免不切題）
  return "life";
}

function topicMeaningOf(
  card: ReadingCopyCard,
  topic?: ReadingCopyTopic,
  question?: string,
): string {
  if (topic === "財運") {
    // 免費版開頭已報關鍵字，這裡去掉重複的關鍵字段，只留牌組角度一句，
    // 行動句交給結尾觀察點，避免現金流／固定支出在三句裡重複三次。
    // 有填問題時依問題子語境（投資／支出／一般）選句，沒填走一般財運。
    const finance = getFinanceMeaning(
      card,
      question?.trim() ? getFinanceQuestionKind(question) : "finance_general",
    )
      .replace(/關鍵字「[^」]*」落在這裡，/, "");
    return sentencesOf(finance)[0] ?? finance;
  }
  return clean(
    card.meanings?.[meaningKeyOf(topic)]?.[card.orientation] ||
      (card.orientation === "reversed"
        ? card.reversedMeaning
        : card.uprightMeaning) ||
      card.cosmicMessage,
  );
}

// ── 財運牌義：牌名＋關鍵字＋牌組語境＋正逆位，不再只有牌組決定整句 ──────────

export type FinanceQuestionKind =
  | "investment"
  | "investment_decision"
  | "expense_decision"
  | "finance_general";

const FINANCE_INVESTMENT_HINTS = [
  "台股", "美股", "股票", "ETF", "大盤", "股市", "指數",
  "0050", "00878", "00940", "00948", "基金", "加密", "比特幣",
  "買進", "賣出", "進場", "出場", "加碼", "減碼", "停損", "停利",
  "漲", "跌", "持倉", "波段",
] as const;

const FINANCE_INVEST_DECISION_HINTS = [
  "投資", "理財", "適合投資", "該不該投資", "要不要投資", "可以投資嗎",
  "現在投資", "投入資金", "資金配置", "風險承受",
] as const;

const FINANCE_EXPENSE_HINTS = [
  "支出", "花費", "花太多", "付款", "大額付款", "這筆錢", "這筆支出",
  "要不要買", "值不值得買", "要不要先延後", "是否延後", "刷卡", "分期",
] as const;

export function getFinanceQuestionKind(question: string): FinanceQuestionKind {
  const q = question || "";
  if (FINANCE_INVESTMENT_HINTS.some((k) => q.includes(k))) return "investment";
  if (FINANCE_INVEST_DECISION_HINTS.some((k) => q.includes(k))) {
    return "investment_decision";
  }
  if (FINANCE_EXPENSE_HINTS.some((k) => q.includes(k))) return "expense_decision";
  return "finance_general";
}

/** 牌組在財務上的切入角度（正／逆位分開寫，不共用同一句） */
const FINANCE_SUIT_ANGLE: Record<string, { up: string; down: string }> = {
  pentacles: {
    up: "錢幣牌直接談實際資源，重點在進帳、存款與現金流能不能穩穩累積",
    down: "錢幣牌逆位先看現金流被哪筆固定支出吃掉，數字盤點清楚再談下一步",
  },
  wands: {
    up: "權杖牌帶著開源的衝勁，適合主動為收入做點事，但熱度要設上限",
    down: "權杖牌逆位容易衝動花費或追高，先把想衝的念頭放一晚再決定",
  },
  cups: {
    up: "聖杯牌談的是花錢時的心情，先分清這筆是需要，還是想讓自己好過一點",
    down: "聖杯牌逆位指向情緒性消費，先看清不安從哪裡來，再決定要不要付",
  },
  swords: {
    up: "寶劍牌偏向數字與條件，合約、帳單、費用明細看清楚比憑感覺穩",
    down: "寶劍牌逆位提醒資訊有盲點，隱藏費用或沒算清的條件先確認再簽、再付",
  },
  major: {
    up: "大牌談的是財務的大方向與階段，適合調整長期配置，不只看單筆進出",
    down: "大牌逆位是大方向還沒站穩，先穩住收支，重大財務承諾可以晚一點再下",
  },
};

const FINANCE_KIND_TAIL: Record<FinanceQuestionKind, { up: string; down: string }> = {
  investment: {
    up: "操作上先控制部位、分批看，不要一次重押",
    down: "操作上先守住能承受的最大虧損，方向沒明朗前不急著加碼",
  },
  investment_decision: {
    up: "可以從小額、分批開始，先確認自己能承受多少波動",
    down: "這筆投入先縮小或延後，緊急預備金留好再談加大",
  },
  expense_decision: {
    up: "這筆若在預算內、不動到存款，可以考慮",
    down: "這筆先確認必要性，會壓到現金流就延後或分期",
  },
  finance_general: {
    up: "把能存的先留住，財務結構整理清楚，空間會比較好用",
    down: "先守住現金流，把最大的支出漏洞找出來補起來",
  },
};

const FINANCE_KIND_LABEL: Record<FinanceQuestionKind, string> = {
  investment: "投資語境",
  investment_decision: "投資決策",
  expense_decision: "支出決策",
  finance_general: "財運語境",
};

/**
 * 財運 topicMeaning：同時帶牌名、關鍵字、牌組角度與問題子語境。
 * 同一牌組的不同牌會因為牌名與關鍵字不同而不同，不再整組共用一句。
 */
export function getFinanceMeaning(
  card: ReadingCopyCard,
  kind: FinanceQuestionKind,
): string {
  const up = card.orientation === "upright";
  const angle = FINANCE_SUIT_ANGLE[card.suit ?? ""] ?? {
    up: "先把收入與支出的全貌看清楚，資源放對位置比較重要",
    down: "財務還有些地方沒理清，先守住現金流再決定怎麼動",
  };
  const tail = FINANCE_KIND_TAIL[kind][up ? "up" : "down"];
  const kw = keywordsOf(card).join("、");
  const kwPart = kw ? `關鍵字「${kw}」落在這裡，` : "";
  return `${FINANCE_KIND_LABEL[kind]}：${card.name}${card.orientationLabel}，${kwPart}${up ? angle.up : angle.down}。${tail}。`;
}

// ── 免費解讀結尾觀察點：主題 × 牌組 × 正逆位，帶關鍵字 ────────────────────
// 每格都是一個看得見的觀察指標或做得到的小步，不用同一句建議套所有牌。

type SuitKey = "major" | "wands" | "cups" | "swords" | "pentacles";

function suitKeyOf(card: ReadingCopyCard): SuitKey {
  return card.suit === "wands" ||
    card.suit === "cups" ||
    card.suit === "swords" ||
    card.suit === "pentacles"
    ? card.suit
    : "major";
}

const CLOSING_OBSERVATION: Record<
  ReadingCopyTopic,
  Record<SuitKey, { up: string; down: string }>
> = {
  愛情: {
    major: {
      up: "這幾天先看對方實際做了什麼：有沒有主動、有沒有說到做到。行動穩定，比反覆猜心意更能幫你判斷「{kw}」這件事",
      down: "先把回應的穩定度記下來幾天：忽冷忽熱還是慢慢變穩。看得到的一致性，比一句好聽話更值得參考",
    },
    wands: {
      up: "想靠近就先丟一個輕鬆的話題或邀約，看對方接不接、回得熱不熱，再決定要不要把「{kw}」往前推",
      down: "先別用更用力的方式追回應。停一停看對方會不會自己靠近，那個反應本身就是資訊",
    },
    cups: {
      up: "適合把一句真心話說清楚，說完看對方怎麼回應、願不願意也把感受講出來，互動有來有往才算數",
      down: "先分清你現在的難過是來自對方的實際行動，還是自己的猜測。猜測先放著，看行動再說",
    },
    swords: {
      up: "有話直說比試探有效：把你最在意的那一點講清楚，看對方是正面回應，還是繼續繞開",
      down: "訊息裡沒說清楚的地方先別自己補完。直接問一句，答案比腦補一整晚可靠",
    },
    pentacles: {
      up: "看對方願不願意把時間和日常分給你：約得出來、說到做到，這種踏實比熱度更能說明「{kw}」",
      down: "先看這段關係實際給你的時間和回應夠不夠，不夠的話，先把力氣留一點給自己的生活",
    },
  },
  工作: {
    major: {
      up: "這幾天先挑一件最小、能完成的事推進，完成了再決定要不要把力氣放到更大的選項上",
      down: "先把卡住的那一環寫下來：是資訊不夠、人手不夠，還是還沒決定？分清楚，力氣才不會白花",
    },
    wands: {
      up: "適合主動提出想法或接下一個能被看見的任務，先做出第一版，讓別人有東西可以回應",
      down: "熱度先收一點：把手邊同時在跑的事排優先順序，先完成最前面那件，別每件都推一半",
    },
    cups: {
      up: "先找一個信任的同事聊聊現況，聽聽別人的觀察，你卡住的點可能比想像中好解",
      down: "先分清累的是工作本身，還是人際消耗。來源不同，處理方式完全不一樣",
    },
    swords: {
      up: "把要談的事寫成三個重點再開口，條件和期限講清楚，溝通會順很多",
      down: "先確認資訊有沒有誤會：把你理解的版本和對方核對一次，別在錯誤前提上加班",
    },
    pentacles: {
      up: "先盤點手上的籌碼與期限：時間、人手、預算各剩多少，數字清楚了再決定衝還是等",
      down: "先守住基本盤：把最影響收入或考核的那件顧好，其他的可以排後面",
    },
  },
  財運: {
    major: {
      up: "先把最近一筆固定支出和手邊可動用的金額看清楚，數字攤開來，下一步就不用靠感覺猜",
      down: "大額決定先放一晚；今天能做的是把一筆看不懂的支出找出來，先弄懂它",
    },
    wands: {
      up: "想開源就先試一個小版本：接一個小案、賣一件閒置，先驗證有人買單再放大",
      down: "想買的東西先放購物車一晚，明天還想要、也還在預算內，再下單",
    },
    cups: {
      up: "花錢前先問自己這筆是需要，還是想讓心情好一點。分得清，錢就比較留得住",
      down: "先看最近哪一筆花費是情緒上來時刷的，找到那個觸發點，下次就攔得住",
    },
    swords: {
      up: "把合約或帳單的條件逐條看過一次，特別是自動續約和隱藏費用，確認完再簽、再付",
      down: "先把沒算清楚的那筆費用問清楚，資訊補齊之前，不急著做財務決定",
    },
    pentacles: {
      up: "把這個月能存的金額先轉到另一個帳戶，剩下的再花，順序換一下效果差很多",
      down: "先找出最大的固定支出，看能不能降一級或暫停一期，現金流先喘口氣",
    },
  },
  生活: {
    major: {
      up: "今天先挑一件小事收尾就好，例如整理一個角落或回一則拖很久的訊息，做完的感覺會帶動下一件",
      down: "先看看最近最耗你的那件事能不能縮小一半，縮小之後還做不做得動，就是很好的判斷線索",
    },
    wands: {
      up: "把想做的事排一個今天就開始的版本，不用完美，先動起來再調整",
      down: "先停掉一件一直消耗你、又沒什麼回報的事，空出來的時間先不要急著填滿",
    },
    cups: {
      up: "找一個讓你放鬆的人聊聊或見個面，不用聊正事，狀態會比自己悶著想好一些",
      down: "先留意睡眠和情緒的高低點：什麼時候最穩、什麼時候最亂，差別裡常藏著線索",
    },
    swords: {
      up: "把腦中反覆轉的那件事寫下來，分成能控制和不能控制兩欄，先處理能控制的那欄",
      down: "先別在半夜做決定。把想法寫下來，睡醒再看，通常會清楚很多",
    },
    pentacles: {
      up: "把日常固定下來一件就好：固定起床時間或固定運動二十分鐘，節奏先從一個點開始",
      down: "先把身體顧好：好好吃一餐、睡滿一晚，狀態回來了再處理其他事",
    },
  },
};

function closingOf(card: ReadingCopyCard, topic: ReadingCopyTopic): string {
  const entry = CLOSING_OBSERVATION[topic][suitKeyOf(card)];
  const template = card.orientation === "reversed" ? entry.down : entry.up;
  const kw = keywordsOf(card)[0] ?? "這件事";
  // 明確標出「下一步」，讓免費解讀最後一句是可執行的具體行動而非氛圍句。
  return `下一步可以先這樣做：${template.replace("{kw}", kw)}。`;
}

/**
 * 使用者有填問題才呼應原文（截斷避免整段貼上）；沒填就不假裝知道問題。
 * 只複述問題、不替第三者讀心、不保證結果。
 */
function questionEchoOf(question?: string): string {
  const q = clean(question).replace(/[。！？?]+$/u, "");
  if (!q) return "";
  const shown = q.length > 36 ? `${q.slice(0, 36)}…` : q;
  return `你問的是「${shown}」。牌面看的是你在這件事裡的位置與下一步，不替任何人讀心、也不保證結果——`;
}

/**
 * 與問題本身相關的小行動（2026-12-23 清單 08）：
 * 從問題抓出使用者想做的事，給一個今天做得到的小步，
 * 不用整理角落／回訊息等與問題無關的通用建議，也不用推測習慣。
 */
const KNOWN_ACTIVITY_ACTIONS: Array<[RegExp, string]> = [
  [/攝影|拍照/u, "今晚用手機拍同一件物品，試試順光和逆光各一張，選出最喜歡的那張就好。"],
  [/交接|接手|交棒/u, "今天先替新同事寫一張交接卡，列出最急的一件事、目前進度和下一步，寫完就先停在這裡。"],
  [/同事|相處|人際/u, "明天先挑一位同事，主動打個招呼，再問一件工作上的小事，聊完就好，不用一次把關係修好。"],
  [/插畫|畫畫|繪畫|速寫/u, "今晚先留 15 分鐘給插畫練習，只畫一小張速寫，畫完就停，先讓這段時間真的發生一次。"],
  [/運動|健身|跑步|瑜伽/u, "今晚先動 15 分鐘就好，選最容易開始的那一種，做完就停，不用一次到位。"],
  [/閱讀|看書|讀書/u, "今晚先讀 15 分鐘，停在一個段落結束的地方就好，先讓進度往前一小格。"],
  [/寫作|寫日記|寫文章/u, "今晚先寫 15 分鐘，只寫最想說的那一段，寫完就停，不用修到完美。"],
  [/英文|日文|語言/u, "今晚先練 15 分鐘，只挑一小段聽或說，練完就停，先累積一次真的開口。"],
  [/音樂|吉他|鋼琴|唱歌/u, "今晚先練 15 分鐘，只練一小段最卡的地方，練完就停。"],
  [/存錢|理財|記帳/u, "今晚先花 15 分鐘把最近一週的支出看一遍，挑一筆可以先停下來的就好。"],
  [/睡|失眠|作息/u, "今晚先提前 15 分鐘放下手機，洗好澡、把燈調暗，讓身體先收到要休息的訊號。"],
];

/** 擷取完整活動詞組；斷詞或碎片（習攝影、才能…）一律拒絕，改給完整一步。 */
function extractActivity(q: string): string {
  const m = q.match(/(?:練習|學習|學|想做|開始做|留(?:下)?時間(?:給|來)?|安排時間(?:給|來)?)([^，。？?、]{2,10})/u);
  if (!m) return "";
  let activity = m[1]
    .replace(/(的時間|這週|可以|先|調整|該從哪裡開始|從哪裡開始|怎麼辦).*$/u, "")
    .replace(/^(習|才能|應該|怎麼|如何|什麼)/u, "")
    .trim();
  // 完整詞組檢查：太長、含疑問/助詞碎片、或以動詞碎片開頭都不採用
  if (activity.length < 2 || activity.length > 8) return "";
  if (/[？?]|才能|應該|怎麼|如何|什麼|可以|這週/u.test(activity)) return "";
  return activity;
}

export function questionActionOf(question?: string): string {
  const q = clean(question);
  if (!q) return "";
  for (const [pattern, action] of KNOWN_ACTIVITY_ACTIONS) {
    if (pattern.test(q)) {
      return `先給你一個跟這件事有關的小行動：${action}`;
    }
  }
  const activity = extractActivity(q);
  if (activity) {
    return `先給你一個跟這件事有關的小行動：今晚先留 15 分鐘給「${activity}」，只做最小的一步就好，做完就停，先讓這段時間真的發生一次。`;
  }
  return "先給你一個跟這件事有關的小行動：今晚先花 15 分鐘，把你最在意的那一步寫下來，挑最小的一件先做，做完就停，再看感覺要不要調整。";
}

// ── 免費解讀組裝 ────────────────────────────────────────────────────────────

export function buildFreeSummary(
  cards: ReadingCopyCard[],
  topic?: ReadingCopyTopic,
  question?: string,
): { message: string; reminder: string } {
  if (!cards.length) return { message: "", reminder: "" };
  const resolvedTopic: ReadingCopyTopic = topic ?? "生活";
  const echo = questionEchoOf(question);

  if (cards.length > 1) {
    const [past, present, future] = cards.slice(0, 3);
    const positionLabels = ["過去", "現在", "接下來"];
    const lines = cards.slice(0, 3).map((card, i) => {
      const first =
        sentencesOf(topicMeaningOf(card, resolvedTopic, question))[0] ?? "";
      const kw = keywordsOf(card).join("、");
      const kwPart = kw ? `（關鍵字：${kw}）` : "";
      return `${positionLabels[i] ?? card.position ?? ""}是${card.name}${card.orientationLabel}${kwPart}${first ? `，${first}` : "。"}`;
    });
    // 綜合句：把三張的關係說出來，而不是逐張串接就結束
    const presentKw = keywordsOf(present)[0] ?? "目前的狀態";
    const synthesis =
      present.orientation === "reversed"
        ? `整組看下來，卡點主要落在現在這張${present.name}逆位：過去的${past.name}帶來的影響還沒消化完，所以「${presentKw}」這一環先處理，接下來${future.name}的方向才推得動。`
        : future && future.orientation === "reversed"
          ? `整組看下來，現在的${present.name}正位站得住，比較需要留意的是接下來${future.name}逆位：方向沒錯，但推進的速度和方式要調整，別一次用力過頭。`
          : `整組看下來，過去的${past.name}是背景，現在的${present.name}是推動點；「${presentKw}」這一環顧好，接下來${future?.name ?? ""}的方向就比較接得上。`;
    const action = questionActionOf(question);
    const message = `${echo}${lines.join("")}${synthesis}${action || closingOf(present, resolvedTopic)}`;
    return {
      message,
      reminder:
        "完整解讀會再往前一步：對照你寫下的問題原文逐張拆解、說明三張牌彼此怎麼影響，並給 3～7 天的行動步驟和觀察指標（看什麼、看多久、什麼情況要換做法），不是把上面這段換句話說。",
    };
  }

  const main = cards[0];
  const keywords = keywordsOf(main);
  const lead =
    main.orientation === "reversed"
      ? `${main.name}逆位，關鍵字落在「${keywords.join("、") || "停頓"}」。逆位不是壞消息，比較像這股力量現在卡住，或用錯了方向。`
      : `${main.name}正位，關鍵字是「${keywords.join("、") || "方向"}」，這張牌的狀態現在是順著走的。`;
  const topicBody = sentencesOf(topicMeaningOf(main, resolvedTopic, question))
    .slice(0, 2)
    .join("");
  const baseSentence =
    sentencesOf(
      main.orientation === "reversed"
        ? main.reversedMeaning
        : main.uprightMeaning,
    )[0] ?? "";
  const closing = closingOf(main, resolvedTopic);
  const withBase =
    baseSentence && !topicBody.includes(baseSentence)
      ? `${echo}${lead}${baseSentence}${topicBody}${closing}`
      : `${echo}${lead}${topicBody}${closing}`;
  const action = questionActionOf(question);
  const message =
    withBase.length > 240
      ? `${echo}${lead}${topicBody}${action || closing}`
      : action
        ? `${echo}${lead}${baseSentence && !topicBody.includes(baseSentence) ? baseSentence : ""}${topicBody}${action}`
        : withBase;
  return {
    message,
    reminder:
      "完整解讀會把這張牌對照你的問題原文來看：哪裡是牌面呈現的氛圍、哪裡要看實際行動，還有接下來幾天先做哪一小步、觀察什麼訊號再決定下一步。",
  };
}

// ── 分享標題：牌名＋正逆位＋關鍵字＋主題立場，不套通用雞湯 ──────────────────

const SHARE_TOPIC_LINE: Record<
  ReadingCopyTopic,
  { up: string; down: string }
> = {
  愛情: {
    up: "先看對方實際怎麼做，再決定要不要靠近",
    down: "回應不穩定時，先別急著替對方找理由",
  },
  工作: {
    up: "手上有可以推進的點，先挑一件做完",
    down: "卡點先拆小，別用加班代替判斷",
  },
  財運: {
    up: "數字攤開看，下一步不用靠感覺",
    down: "大額決定先放一晚，先確認現金流",
  },
  生活: {
    up: "把最在意的那件事，縮小到今天做得完的一步",
    down: "先找出最耗你的那一環，能縮小就先縮小",
  },
};

export function getShareTitle(
  topic: ReadingCopyTopic,
  card: ReadingCopyCard | undefined,
): string {
  const line = SHARE_TOPIC_LINE[topic];
  if (!card) return line.up;
  const kw = keywordsOf(card)[0];
  const stance = card.orientation === "reversed" ? line.down : line.up;
  return `${card.name}（${card.orientationLabel}）${kw ? `・${kw}` : ""}：${stance}。`;
}
