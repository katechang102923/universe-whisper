"use client";

import { useState, useRef, useEffect, useCallback, useMemo, startTransition, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  getSunSign,
  ASTRO_PROFILE_TEXTS,
  ALL_ZODIAC_OPTIONS,
  ZODIAC_SYMBOLS,
  MERCURY_SIGN_TEXTS,
  MARS_SIGN_TEXTS,
  JUPITER_SIGN_TEXTS,
  SATURN_SIGN_TEXTS,
} from "@/lib/astroProfileTexts";
import type { ZodiacSign, AstroProfileText } from "@/lib/astroProfileTexts";
import { BIRTH_CITIES } from "@/lib/birthCities";
import type { BirthCity } from "@/lib/birthCities";
import { calcVenusSign, calcRisingSign, calcMoonSign, calcFullChart } from "@/lib/astroCalc";
import type { PlanetPosition } from "@/lib/astroCalc";
import { useAuth } from "@/contexts/AuthContext";
import { generateAstroShareImage } from "@/lib/shareStory";
import { ShareImageModal } from "@/components/ShareImageModal";
import {
  arePaidConsentsAccepted,
  EMPTY_PAID_CONSENTS,
  PaymentConsentChecklist,
  type PaidConsentFlags,
} from "@/components/PaymentConsentChecklist";
import { PAID_CONSENT_VERSION } from "@/lib/paidConsents";
import { readJsonResponse } from "@/lib/readJsonResponse";
import { trackTripleZodiac } from "@/lib/trackTripleZodiac";
import { trackEvent, getAttributionPayload } from "@/lib/trackEvent";

// ── Types ──────────────────────────────────────────────────────────────────────

type Step = "form" | "result";
type UnlockState = "locked" | "checking" | "unlocked";

interface CalcResult {
  sunSign: ZodiacSign;
  moonSign: ZodiacSign | null;
  risingSign: ZodiacSign | null;
  venusSign: ZodiacSign | null;
  risingCalcNote: string | null;
  /** 完整星盤資料（僅自動模式、有出生時間與城市時才有）；舊資料可能沒有此欄 */
  planets?: PlanetPosition[];
}

const LS_PREFIX = "astroProfile_";
const LS_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MIN_BIRTH_YEAR = 1920;
const CURRENT_YEAR = new Date().getFullYear();
const BIRTH_YEARS = Array.from(
  { length: CURRENT_YEAR - MIN_BIRTH_YEAR + 1 },
  (_, i) => String(CURRENT_YEAR - i),
);
const BIRTH_MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1));
// 出生時間下拉選項：小時 00～23、分鐘 00～59（皆已補零，組合即為 HH:mm）。
const BIRTH_HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const BIRTH_MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

function padDatePart(value: string): string {
  return value.padStart(2, "0");
}

// 把 "HH:mm" 拆成小時 / 分鐘；格式不符（含空字串）時回空字串，避免出現 undefined / NaN。
function parseBirthTime(value: string): { hour: string; minute: string } {
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return { hour: "", minute: "" };
  return { hour: match[1], minute: match[2] };
}

function daysInMonth(year: string, month: string): number {
  const y = Number(year);
  const m = Number(month);
  if (!y || !m) return 31;
  return new Date(y, m, 0).getDate();
}

function parseBirthDate(value: string): { year: string; month: string; day: string } {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { year: "", month: "", day: "" };
  return {
    year: match[1],
    month: String(Number(match[2])),
    day: String(Number(match[3])),
  };
}

function saveResultToStorage(sessionId: string, result: CalcResult) {
  try {
    localStorage.setItem(
      `${LS_PREFIX}${sessionId}`,
      JSON.stringify({ result, storedAt: Date.now() }),
    );
  } catch { /* storage not available */ }
}

function loadResultFromStorage(sessionId: string): CalcResult | null {
  try {
    const raw = localStorage.getItem(`${LS_PREFIX}${sessionId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { result: CalcResult; storedAt: number };
    if (Date.now() - parsed.storedAt > LS_EXPIRY_MS) {
      localStorage.removeItem(`${LS_PREFIX}${sessionId}`);
      return null;
    }
    return parsed.result;
  } catch {
    return null;
  }
}

// ── 本機持久化（重新整理／付款返回／換頁回來可恢復）──────────────────────────
// 出生資料、結果與解鎖狀態只存在使用者這台裝置的瀏覽器 localStorage，
// 不送往分析事件；30 天後自動失效，結果頁提供清除入口。
// 序號只存 SHA-256 雜湊，不存明碼，用於「同一裝置輸入已用序號可回看」。
const SAVED_KEY = "astroProfileSaved_v1";
const SAVED_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface SavedAstroRecord {
  version: 1;
  storedAt: number;
  birthDate: string;
  birthTime: string;
  birthCity: BirthCity | null;
  showManual: boolean;
  manualMoon: ZodiacSign | "";
  manualRising: ZodiacSign | "";
  manualVenus: ZodiacSign | "";
  result: CalcResult;
  unlocked: boolean;
  unlockCodeHash?: string;
}

function loadAstroRecord(): SavedAstroRecord | null {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedAstroRecord;
    if (parsed.version !== 1 || !parsed.result || Date.now() - parsed.storedAt > SAVED_TTL_MS) {
      localStorage.removeItem(SAVED_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveAstroRecord(patch: Partial<SavedAstroRecord> & { result: CalcResult }) {
  try {
    const prev = loadAstroRecord();
    const next: SavedAstroRecord = {
      version: 1,
      storedAt: Date.now(),
      birthDate: prev?.birthDate ?? "",
      birthTime: prev?.birthTime ?? "",
      birthCity: prev?.birthCity ?? null,
      showManual: prev?.showManual ?? false,
      manualMoon: prev?.manualMoon ?? "",
      manualRising: prev?.manualRising ?? "",
      manualVenus: prev?.manualVenus ?? "",
      unlocked: prev?.unlocked ?? false,
      unlockCodeHash: prev?.unlockCodeHash,
      ...patch,
    };
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  } catch { /* storage not available */ }
}

function clearAstroRecord() {
  try { localStorage.removeItem(SAVED_KEY); } catch { /* ignore */ }
}

async function hashUnlockCode(code: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameResultSigns(a: CalcResult, b: CalcResult): boolean {
  return a.sunSign === b.sunSign && a.moonSign === b.moonSign
    && a.risingSign === b.risingSign && a.venusSign === b.venusSign;
}

// 完整三重星座解析必須同時具備太陽、月亮、上升與金星星座，缺一即視為不完整，
// 不得進入付款 / 序號兌換 / 完整結果。也用來擋下舊資料（付款返回或序號兌換載入的舊結果）。
function isCompleteResult(r: CalcResult): boolean {
  return !!(r.sunSign && r.moonSign && r.risingSign && r.venusSign);
}

function generateSessionId(): string {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// ── 入口頁文案資料 ───────────────────────────────────────────────────────────────

const SELLING_POINTS: { core: CoreKey; title: string; sub: string; desc: string; color: string }[] = [
  { core: "sun", title: "太陽星座", sub: "你展現出來的自己", desc: "看你的核心個性、人生主軸與外在生命力。", color: "text-[#dcc08d]" },
  { core: "moon", title: "月亮星座", sub: "你真正需要的安全感", desc: "看你的情緒反應、依附模式與內在需求。", color: "text-[#c9bce4]" },
  { core: "rising", title: "上升星座", sub: "別人第一眼看到的你", desc: "看你的外在人設、氣質與面對世界的方式。", color: "text-[#dcc08d]" },
  { core: "venus", title: "金星星座", sub: "你的感情吸引力", desc: "看你喜歡的關係模式、審美與被吸引的類型。", color: "text-[#c9bce4]" },
];

const RESULT_HIGHLIGHTS: string[] = [
  "你的外在形象與真實性格差異",
  "你在感情裡容易被什麼吸引",
  "你最需要的安全感來源",
  "你在人際關係裡容易卡住的盲點",
  "太陽、月亮、上升、金星的整合分析",
  "出生時間與城市齊全時，上升與宮位才算得準",
];

// 星座層級的「長處 / 盲點」速覽（用於每個星體分頁的兩張小卡）。
// 這是星座共通特質的快速摘要，非個人化深度內容；深度內容仍在解鎖區。
const ZODIAC_TRAITS: Record<ZodiacSign, { strengths: string[]; blindspots: string[] }> = {
  牡羊座: { strengths: ["行動力強", "直接坦率", "有衝勁", "敢開第一槍"], blindspots: ["容易衝動", "缺乏耐心", "話快傷人", "三分鐘熱度"] },
  金牛座: { strengths: ["穩定務實", "有耐心", "重視承諾", "踏實可靠"], blindspots: ["太怕變動", "容易固執", "慢熱被動", "放不下既有的"] },
  雙子座: { strengths: ["反應靈活", "善溝通", "好奇心強", "適應力高"], blindspots: ["容易分心", "想太多", "難專一", "情緒飄忽"] },
  巨蟹座: { strengths: ["體貼細膩", "重感情", "有同理心", "顧家"], blindspots: ["太敏感", "容易內耗", "防衛心重", "情緒化"] },
  獅子座: { strengths: ["自信大方", "有領導力", "慷慨溫暖", "重視榮譽"], blindspots: ["愛面子", "需要被肯定", "容易自我中心", "聽不進建議"] },
  處女座: { strengths: ["細心負責", "邏輯清楚", "務實可靠", "願意付出"], blindspots: ["太追求完美", "容易焦慮", "愛挑剔", "對自己嚴苛"] },
  天秤座: { strengths: ["有品味", "善協調", "重視公平", "好相處"], blindspots: ["難下決定", "怕衝突", "容易討好", "在意他人眼光"] },
  天蠍座: { strengths: ["專注深刻", "洞察力強", "重情義", "有韌性"], blindspots: ["佔有欲強", "難放下", "防備心重", "悶著不說"] },
  射手座: { strengths: ["樂觀開朗", "愛自由", "視野開闊", "誠實直率"], blindspots: ["怕被綁住", "容易半途而廢", "說話太直", "難承諾"] },
  摩羯座: { strengths: ["自律負責", "有目標", "能扛壓力", "腳踏實地"], blindspots: ["太壓抑", "容易過勞", "難示弱", "對情感慢熱"] },
  水瓶座: { strengths: ["獨立創新", "理性客觀", "重視自我", "看得遠"], blindspots: ["情感疏離", "固執己見", "難親近", "想法跳太快"] },
  雙魚座: { strengths: ["浪漫敏感", "富同理心", "有想像力", "溫柔包容"], blindspots: ["容易逃避", "界線模糊", "想太多", "易受情緒淹沒"] },
};

/** 入口頁與摘要用的極簡星盤裝飾（純 SVG，無外部素材）*/
function ChartDeco({ className }: { className?: string }) {
  const ticks = Array.from({ length: 12 });
  return (
    <svg viewBox="0 0 100 100" className={className} fill="none" aria-hidden="true">
      <circle cx="50" cy="50" r="46" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
      <circle cx="50" cy="50" r="33" stroke="currentColor" strokeOpacity="0.3" strokeWidth="0.8" />
      <circle cx="50" cy="50" r="3" fill="currentColor" fillOpacity="0.7" />
      {ticks.map((_, i) => {
        const a = (i / 12) * Math.PI * 2;
        const x1 = 50 + Math.cos(a) * 33;
        const y1 = 50 + Math.sin(a) * 33;
        const x2 = 50 + Math.cos(a) * 46;
        const y2 = 50 + Math.sin(a) * 46;
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeOpacity="0.4" strokeWidth="0.8" />;
      })}
      {ticks.map((_, i) => {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const x = 50 + Math.cos(a) * 40;
        const y = 50 + Math.sin(a) * 40;
        return <circle key={`d${i}`} cx={x} cy={y} r={i % 3 === 0 ? 1.6 : 1} fill="currentColor" fillOpacity={i % 3 === 0 ? 0.8 : 0.45} />;
      })}
    </svg>
  );
}


type CoreKey = "sun" | "moon" | "rising" | "venus";

/** 四核心小星象圖案：簡潔 SVG 線條（太陽光芒／月亮彎月／上升地平線／金星圓與十字），非 emoji */
function CoreGlyph({ core, className }: { core: CoreKey; className?: string }) {
  const common = {
    viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
    strokeWidth: 1.6, strokeLinecap: "round" as const, className, "aria-hidden": true,
  };
  if (core === "sun") return (
    <svg {...common}><circle cx="12" cy="12" r="4" />
      {Array.from({ length: 8 }).map((_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return <line key={i} x1={12 + Math.cos(a) * 6.5} y1={12 + Math.sin(a) * 6.5} x2={12 + Math.cos(a) * 9.5} y2={12 + Math.sin(a) * 9.5} />;
      })}
    </svg>);
  if (core === "moon") return (
    <svg {...common}><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" />
      <circle cx="18.5" cy="5" r="0.6" fill="currentColor" stroke="none" /></svg>);
  if (core === "rising") return (
    <svg {...common}><path d="M3 19h18" /><path d="M12 19V6" /><path d="M6.5 11.5 12 6l5.5 5.5" />
      <circle cx="5" cy="15" r="0.6" fill="currentColor" stroke="none" />
      <circle cx="19" cy="15" r="0.6" fill="currentColor" stroke="none" /></svg>);
  return (
    <svg {...common}><circle cx="12" cy="8.5" r="5" /><path d="M12 13.5V21" /><path d="M8.5 17.5h7" /></svg>);
}

// ── Main component ─────────────────────────────────────────────────────────────

export function AstroProfileClient() {
  const searchParams = useSearchParams();
  const { isAdmin } = useAuth();
  const [step, setStep] = useState<Step>("form");
  const [calcResult, setCalcResult] = useState<CalcResult | null>(null);
  const [unlockState, setUnlockState] = useState<UnlockState>("locked");
  const [isAdminTestUnlocked, setIsAdminTestUnlocked] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<string | null>(null);
  // LINE 登入回傳提示（loginRequired → LINE OAuth → 返回後提示再按一次）
  const lineLoginNoticeRaw = useMemo<"success" | "failed" | null>(() => {
    const val = searchParams.get("lineLogin");
    if (val === "success") return "success";
    if (val === "failed") return "failed";
    return null;
  }, [searchParams]);
  const [lineLoginNoticeDismissed, setLineLoginNoticeDismissed] = useState(false);
  const lineLoginNotice = lineLoginNoticeDismissed ? null : lineLoginNoticeRaw;

  // Form fields
  const [birthDate, setBirthDate] = useState("");
  // 出生時間：精確到分鐘的 "HH:mm"；空字串代表尚未填寫。
  const [birthTime, setBirthTime] = useState("");
  const [birthCity, setBirthCity] = useState<BirthCity | null>(null);
  const [error, setError] = useState("");
  // 手動星座模式：使用者已知道月亮 / 上升 / 金星星座，改為手動選滿。
  const [showManual, setShowManual] = useState(false);
  const [manualMoon, setManualMoon] = useState<ZodiacSign | "">("");
  const [manualRising, setManualRising] = useState<ZodiacSign | "">("");
  const [manualVenus, setManualVenus] = useState<ZodiacSign | "">("");

  const sunSign = getSunSign(birthDate);
  const hasTime = /^\d{2}:\d{2}$/.test(birthTime);
  const hasCity = birthCity !== null;
  const hasAllManual = !!(manualMoon && manualRising && manualVenus);
  const canCalcFull = !!(birthDate && hasTime && hasCity);
  // 是否符合送出條件：自動模式需日期+時間+城市；手動模式需日期+三顆星座全選。
  const canSubmit = !!birthDate && (showManual ? hasAllManual : (hasTime && hasCity));

  // On mount: 付款返回（URL 帶 session/order）優先；否則恢復本機紀錄，
  // 讓重新整理、換頁回來、綠界取消返回都不遺失結果與已解鎖內容。
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const urlSession = searchParams.get("session");
    const urlOrder = searchParams.get("order");
    const saved = loadAstroRecord();

    const applySavedFields = () => {
      if (!saved) return;
      setBirthDate(saved.birthDate);
      setBirthTime(saved.birthTime);
      setBirthCity(saved.birthCity);
      setShowManual(saved.showManual);
      setManualMoon(saved.manualMoon);
      setManualRising(saved.manualRising);
      setManualVenus(saved.manualVenus);
    };

    if (urlSession && urlOrder) {
      const stored = loadResultFromStorage(urlSession) ?? saved?.result ?? null;
      if (!stored) return;
      startTransition(() => {
        applySavedFields();
        setSessionId(urlSession);
        setPendingOrder(urlOrder);
        setCalcResult(stored);
        setStep("result");
        setUnlockState(saved?.unlocked && sameResultSigns(saved.result, stored) ? "unlocked" : "checking");
      });
      return;
    }

    if (saved && isCompleteResult(saved.result)) {
      startTransition(() => {
        applySavedFields();
        setCalcResult(saved.result);
        setStep("result");
        setUnlockState(saved.unlocked ? "unlocked" : "locked");
      });
    }
  }, [searchParams]);

  // Poll order status when checking
  const pollOrderStatus = useCallback(async (order: string) => {
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const res = await fetch(`/api/astro-profile/order-status?merchantTradeNo=${encodeURIComponent(order)}`);
        const data = await readJsonResponse<{ ok: boolean; paid?: boolean; status?: string }>(res, { ok: false });
        if (data.paid) {
          trackEvent("payment_success", "astro_profile");
          trackEvent("reading_delivered", "astro_profile");
          const saved = loadAstroRecord();
          if (saved) saveAstroRecord({ result: saved.result, unlocked: true });
          setUnlockState("unlocked");
          return;
        }
        if (data.status === "failed") {
          trackEvent("payment_failed", "astro_profile");
          setUnlockState("locked");
          return;
        }
      } catch { /* network error, retry */ }
      await new Promise((r) => setTimeout(r, 1500));
    }
    // 取消付款返回時不要卡住：約 9 秒未確認即恢復 locked，可重新付款；已付款者重新整理可再確認
    setUnlockState("locked");
  }, []);

  useEffect(() => {
    if (unlockState !== "checking" || !pendingOrder) return;
    const order = pendingOrder;
    // Schedule polling outside the synchronous effect body
    const timer = setTimeout(() => { void pollOrderStatus(order); }, 0);
    return () => clearTimeout(timer);
  }, [unlockState, pendingOrder, pollOrderStatus]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // 出生日期在兩種模式下都必填（太陽星座與基本資料需依生日判斷）。
    if (!birthDate) { setError("請先填寫出生日期。"); return; }
    if (!sunSign) { setError("日期格式有誤，請重新輸入"); return; }

    let moonSign: ZodiacSign | null = null;
    let risingSign: ZodiacSign | null = null;
    let venusSign: ZodiacSign | null = null;
    let risingCalcNote: string | null = null;
    let planets: PlanetPosition[] | undefined;

    if (showManual) {
      // 條件 B：手動星座模式——月亮 / 上升 / 金星 必須全部選滿，缺一不可。
      if (!manualMoon || !manualRising || !manualVenus) {
        setError("請完整選擇月亮、上升與金星星座，才能產生完整解析。");
        return;
      }
      moonSign = manualMoon;
      risingSign = manualRising;
      venusSign = manualVenus;
    } else {
      // 條件 A：自動計算模式——出生日期、出生時間、出生城市皆必填。
      if (!hasTime || !hasCity) {
        setError("為了產生完整四核心星座解析，請填寫出生時間與出生城市，或改用手動選擇月亮／上升／金星星座。");
        return;
      }
      try {
        moonSign = calcMoonSign(birthDate, birthTime);
        risingSign = calcRisingSign(birthDate, birthTime, birthCity!.latitude, birthCity!.longitude);
        venusSign = calcVenusSign(birthDate, birthTime);
        risingCalcNote = "上升星座依出生時間與城市估算，若出生時間不確定，結果可能有誤差。";
        // 完整星盤資料（付費版顯示）：十大行星 + 上升的星座 / 度數 / Whole Sign 宮位
        planets = calcFullChart(birthDate, birthTime, birthCity!.latitude, birthCity!.longitude);
      } catch {
        setError("星座計算發生問題，請確認出生日期、時間與城市後再試一次。");
        return;
      }
      // 防呆：計算後若仍缺任一星座，視為資料不足，不允許產生完整解析。
      if (!moonSign || !risingSign || !venusSign) {
        setError("為了產生完整四核心星座解析，請填寫出生時間與出生城市，或改用手動選擇月亮／上升／金星星座。");
        return;
      }
    }

    setError("");
    // 儀表化：使用者實際送出表單（行為事件，不含出生資料）。best-effort，不阻擋流程。
    trackTripleZodiac("triple_zodiac_started");

    const result: CalcResult = { sunSign, moonSign, risingSign, venusSign, risingCalcNote, ...(planets ? { planets } : {}) };
    // 同一組四核心先前已在本機解鎖過，重新產生時直接恢復解鎖，不需重複付費/兌換。
    const prevSaved = loadAstroRecord();
    const keepUnlocked = !!(prevSaved?.unlocked && sameResultSigns(prevSaved.result, result));
    saveAstroRecord({
      birthDate, birthTime, birthCity, showManual, manualMoon, manualRising, manualVenus,
      result, unlocked: keepUnlocked,
      unlockCodeHash: keepUnlocked ? prevSaved?.unlockCodeHash : undefined,
    });
    setCalcResult(result);
    setUnlockState(keepUnlocked ? "unlocked" : "locked");
    setSessionId(null);
    setPendingOrder(null);
    setStep("result");
    // 儀表化：免費三重星座概覽成功產出（免費成功）。best-effort。
    trackTripleZodiac("triple_zodiac_free_success", { isPaid: false });
  };

  if (step === "result" && calcResult) {
    return (
      <ResultView
        result={calcResult}
        unlockState={unlockState}
        isAdminTestUnlocked={isAdminTestUnlocked}
        isAdmin={isAdmin}
        sessionId={sessionId}
        lineLoginNotice={lineLoginNotice}
        onUnlocked={(sid) => {
          setSessionId(sid);
          setUnlockState("checking");
        }}
        onDirectUnlock={(sid, codeHash) => {
          trackEvent("reading_delivered", "astro_profile");
          saveAstroRecord({ result: calcResult, unlocked: true, unlockCodeHash: codeHash });
          setSessionId(sid);
          setUnlockState("unlocked");
        }}
        onRestoreSaved={(saved) => {
          setBirthDate(saved.birthDate);
          setBirthTime(saved.birthTime);
          setBirthCity(saved.birthCity);
          setShowManual(saved.showManual);
          setManualMoon(saved.manualMoon);
          setManualRising(saved.manualRising);
          setManualVenus(saved.manualVenus);
          setCalcResult(saved.result);
          setUnlockState("unlocked");
          setStep("result");
        }}
        onPendingOrder={(order) => setPendingOrder(order)}
        onStoreResult={(sid) => {
          saveResultToStorage(sid, calcResult);
          // 付款跳轉前保存完整狀態，綠界取消/返回後可還原（不錯誤解鎖）。
          saveAstroRecord({
            birthDate, birthTime, birthCity, showManual, manualMoon, manualRising, manualVenus,
            result: calcResult,
          });
        }}
        onAdminTestUnlock={() => setIsAdminTestUnlocked(true)}
        onLineLoginNoticeDismiss={() => setLineLoginNoticeDismissed(true)}
        onReset={() => {
          setStep("form");
          setCalcResult(null);
          setUnlockState("locked");
          setIsAdminTestUnlocked(false);
          setSessionId(null);
          setPendingOrder(null);
        }}
        onClearSaved={() => {
          clearAstroRecord();
          setBirthDate("");
          setBirthTime("");
          setBirthCity(null);
          setShowManual(false);
          setManualMoon("");
          setManualRising("");
          setManualVenus("");
          setStep("form");
          setCalcResult(null);
          setUnlockState("locked");
          setIsAdminTestUnlocked(false);
          setSessionId(null);
          setPendingOrder(null);
        }}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1180px] py-5 sm:py-8">
      {/* ===== 首屏：左標題＋插畫、右出生資料表單（手機標題後直接操作） ===== */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_520px] lg:gap-12">
        <header className="min-w-0 lg:sticky lg:top-24">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="eyebrow">免費四核心星座解析</p>
              <h1 className="font-display mt-2 text-3xl font-semibold leading-snug text-[#f2ead8] sm:text-4xl lg:text-[2.75rem] lg:leading-tight">
                太陽、月亮、上升與金星，一次看清
              </h1>
              <p className="mt-3 max-w-xl text-base leading-8 text-[#f2ead8]/86">
                不只看太陽星座，還能看見你的內在情緒、外在人設與感情吸引力。填入出生日期、時間與城市即可免費產生。
              </p>
            </div>
            <figure className="plate-frame shrink-0 rounded-md p-1 lg:hidden">
              <Image src="/images/brand/astro-core.webp" alt="" width={480} height={480}
                className="h-24 w-24 rounded-sm object-cover sm:h-32 sm:w-32" priority />
            </figure>
          </div>
          <figure className="plate-frame mt-7 hidden rounded-md p-2 lg:block">
            <Image src="/images/brand/astro-core.webp" alt="手繪插畫：星夜下攤開的星盤與四核心星象"
              width={480} height={480} className="block aspect-[4/3] w-full rounded-sm object-cover" priority />
          </figure>
          {/* 四核心小星象：桌機在插畫下以細線分隔列出，手機移至表單下方 */}
          <ul className="mt-6 hidden grid-cols-2 lg:grid">
            {SELLING_POINTS.map((point) => (
              <li key={point.title} className="border-t border-[#c9a86a]/25 py-3 pr-4">
                <p className="flex items-center gap-2">
                  <CoreGlyph core={point.core} className={`h-6 w-6 shrink-0 ${point.color}`} />
                  <span className="font-display text-base font-semibold text-[#f2ead8]">{point.title}</span>
                  <span className="text-sm text-[#c9bce4]">{point.sub}</span>
                </p>
                <p className="mt-1 text-base leading-7 text-[#f2ead8]/80">{point.desc}</p>
              </li>
            ))}
          </ul>
        </header>

        {/* ===== 出生資料表單（首屏直接操作，無中間步驟） ===== */}
        <div className="min-w-0">
          <div className="mb-4">
            <h2 className="font-display text-2xl font-semibold text-[#f2ead8]">輸入你的出生資料</h2>
            <p className="mt-1 text-base leading-8 text-[#f2ead8]/84">
              日期、時間、城市三項齊全，才能算出完整的四核心星座。
            </p>
            <p className="text-base leading-7 text-[#f2ead8]/72">
              出生資料只用於產生本次星座解析，不會公開顯示。
            </p>
            <p className="mt-2 text-base leading-7 text-[#f2ead8]/72">
              已付款但看不到完整解析（清除紀錄或換裝置）？重新輸入出生資料產生結果後，可在解鎖區兌換補發序號；或寫信客服 <a href="mailto:ciut0000@gmail.com?subject=四核心完整解析恢復協助" className="underline underline-offset-4 hover:text-[#dcc08d]">ciut0000@gmail.com</a>，核對訂單後免費協助恢復，不需再次付費。
            </p>
          </div>
        <form
          onSubmit={handleSubmit}
          className="border-t-2 border-[#c9a86a]/60 bg-[#121830] px-4 py-6 sm:px-6"
        >
          {/* 出生日期 */}
          <div className="mb-6">
            <label className="mb-2 block text-base font-medium text-[#f2ead8]">
              出生日期
              <span className="ml-1.5 text-sm text-[#dcc08d]">（必填）</span>
            </label>
            <BirthDateSelect value={birthDate} onChange={setBirthDate} />
            {birthDate && sunSign && (
              <p className="mt-2 text-base text-[#c9bce4]" aria-live="polite">
                {ZODIAC_SYMBOLS[sunSign]} 太陽星座：{sunSign}
                <span className="text-sm text-[#f2ead8]/72">（只憑日期即可判斷，星座交界日除外）</span>
              </p>
            )}
          </div>

          {/* 不知道出生時間：誠實說明可算／不準／無法提供，不用假時間硬算 */}
          <details className="mb-6 border-y border-[#c9a86a]/30 py-1">
            <summary className="flex min-h-[44px] cursor-pointer items-center text-base font-medium text-[#dcc08d]">
              不知道出生時間，可以算嗎？
            </summary>
            <div className="space-y-2 pb-2 pt-1 text-base leading-8 text-[#f2ead8]/86">
              <p>
                <strong className="text-[#f2ead8]">太陽星座：可以。</strong>
                只憑出生日期就能判斷（剛好在星座交界日出生時，仍需要時間確認）。
              </p>
              <p>
                <strong className="text-[#f2ead8]">月亮星座：不準。</strong>
                月亮約兩天半換一個星座，出生當天就可能換座，沒有時間無法確定。
              </p>
              <p>
                <strong className="text-[#f2ead8]">金星星座：多半可估，但不保證。</strong>
                金星移動較慢，多數日子不看時間也能判斷，接近換座交界時就不準。
              </p>
              <p>
                <strong className="text-[#f2ead8]">上升星座與宮位：無法提供。</strong>
                上升約每兩小時換一個星座，必須有出生時間與出生城市。
              </p>
              <p>
                因此，不知道出生時間時，本頁不會用中午或隨意時間假裝算出四核心，也不會進入付費完整解析。你可以先選日期看太陽星座，或查出生證明、戶口名簿上的時間；若已從其他星盤知道月亮、上升與金星，也可以用下方手動選擇。
              </p>
            </div>
          </details>

          {/* 出生時間 */}
          <div className="mb-6">
            <label className="mb-2 block text-base font-medium text-[#f2ead8]">
              出生時間
              <span className="ml-1.5 text-sm text-[#dcc08d]">
                {showManual ? "（手動模式可不填）" : "（必填，精確到分鐘）"}
              </span>
            </label>
            <BirthTimeSelect value={birthTime} onChange={setBirthTime} />
            {!showManual && !hasTime && (
              <p className="mt-2 text-base leading-7 text-[#f2ead8]/72">
                請選擇小時與分鐘，上升與宮位才會準確。
              </p>
            )}
          </div>

          {/* 出生城市 */}
          <div className="mb-6">
            <label className="mb-2 block text-base font-medium text-[#f2ead8]">
              出生城市
              <span className="ml-1.5 text-sm text-[#dcc08d]">
                {showManual ? "（手動模式可不填）" : "（必填）"}
              </span>
            </label>
            <CosmicSelect
              options={["請選擇出生城市", ...BIRTH_CITIES.map((c) => c.name)]}
              value={birthCity?.name ?? "請選擇出生城市"}
              onChange={(v) => {
                if (v === "請選擇出生城市") { setBirthCity(null); return; }
                setBirthCity(BIRTH_CITIES.find((c) => c.name === v) ?? null);
              }}
              placeholder="請選擇出生城市"
            />
            {!showManual && !hasCity && (
              <p className="mt-2 text-base leading-7 text-[#f2ead8]/72">
                請選擇出生城市，上升星座才能準確判定。
              </p>
            )}
          </div>

          {!showManual && canCalcFull && (
            <p className="mb-6 border border-[#c9a86a]/40 bg-[#0d1226] px-4 py-3 text-base text-[#dcc08d]" aria-live="polite">
              資料齊全，將自動計算月亮、上升與金星星座。
            </p>
          )}

          {/* 手動選擇 */}
          <div className="mb-7">
            <button
              type="button"
              aria-expanded={showManual}
              onClick={() => setShowManual((v) => !v)}
              className="flex min-h-[44px] items-center gap-2 text-base text-[#c9bce4] underline-offset-4 transition hover:text-[#f2ead8] hover:underline"
            >
              <span className={`transition-transform ${showManual ? "rotate-90" : ""}`} aria-hidden="true">▶</span>
              我已知道月亮 / 上升 / 金星星座，改用手動選擇
            </button>
            {showManual && (
              <div className="mt-3 space-y-4 border-l-2 border-[#c9a86a]/40 pl-4">
                <p className="text-base leading-7 text-[#f2ead8]/82">
                  手動模式需完整選擇月亮、上升與金星星座，才能產生完整解析；結果會直接採用你選的星座，不再依出生時間計算。
                </p>
                <div>
                  <label className="mb-2 block text-base text-[#f2ead8]">月亮星座<span className="ml-1 text-sm text-[#dcc08d]">（必填）</span></label>
                  <ZodiacSelect value={manualMoon} onChange={setManualMoon} placeholder="請選擇月亮星座" />
                </div>
                <div>
                  <label className="mb-2 block text-base text-[#f2ead8]">上升星座<span className="ml-1 text-sm text-[#dcc08d]">（必填）</span></label>
                  <ZodiacSelect value={manualRising} onChange={setManualRising} placeholder="請選擇上升星座" />
                </div>
                <div>
                  <label className="mb-2 block text-base text-[#f2ead8]">金星星座<span className="ml-1 text-sm text-[#dcc08d]">（必填）</span></label>
                  <ZodiacSelect value={manualVenus} onChange={setManualVenus} placeholder="請選擇金星星座" />
                </div>
              </div>
            )}
          </div>

          {error && (
            <p className="mb-4 rounded-md border border-red-300/40 bg-red-950/40 px-4 py-3 text-base text-red-200" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="btn-primary w-full text-base disabled:cursor-not-allowed disabled:opacity-50"
          >
            產生我的星座解析
          </button>
          <p className="mt-3 text-center text-base leading-7 text-[#f2ead8]/72">
            {!canSubmit
              ? "填齊日期、時間與城市（或手動選滿三個星座）後即可產生。"
              : "內容僅供娛樂、自我探索與心靈陪伴參考。"}
          </p>

          <div className="mt-4 text-center">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center text-base text-[#c9bce4] underline underline-offset-4 transition hover:text-[#f2ead8]"
            >
              ← 返回首頁
            </Link>
          </div>
        </form>
        </div>
      </div>

      {/* ===== 介紹移至表單下方：四核心說明（手機）＋為什麼不只看太陽 ===== */}
      <ul className="mt-10 grid grid-cols-2 gap-x-4 lg:hidden">
        {SELLING_POINTS.map((point) => (
          <li key={point.title} className="border-t border-[#c9a86a]/25 py-3">
            <p className="flex items-center gap-2">
              <CoreGlyph core={point.core} className={`h-6 w-6 shrink-0 ${point.color}`} />
              <span className="font-display text-base font-semibold text-[#f2ead8]">{point.title}</span>
            </p>
            <p className="mt-0.5 text-sm text-[#c9bce4]">{point.sub}</p>
            <p className="mt-1 text-base leading-7 text-[#f2ead8]/80">{point.desc}</p>
          </li>
        ))}
      </ul>

      <section className="book-section mt-10 grid gap-8 md:grid-cols-2 md:gap-12">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold text-[#f2ead8] sm:text-2xl">
            為什麼你不只是太陽星座？
          </h2>
          <div className="mt-3 space-y-3 text-base leading-8 text-[#f2ead8]/84">
            <p>
              太陽像是你想成為的樣子，月亮是你私底下真正需要的安全感，上升是別人第一眼看見的你，金星則透露你在感情裡被什麼吸引、如何表達喜歡。
            </p>
            <p>把四個核心放在一起看，更容易理解自己的矛盾、吸引力與人際模式。</p>
          </div>
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold text-[#f2ead8] sm:text-2xl">
            這份解析會告訴你什麼？
          </h2>
          <ul className="mt-3 space-y-2">
            {RESULT_HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-base leading-7 text-[#f2ead8]/84">
                <span className="mt-0.5 shrink-0 text-[#dcc08d]" aria-hidden="true">✦</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

// ── Result View ────────────────────────────────────────────────────────────────

function ResultView({
  result,
  unlockState,
  isAdminTestUnlocked,
  isAdmin,
  sessionId,
  lineLoginNotice,
  onUnlocked,
  onDirectUnlock,
  onRestoreSaved,
  onPendingOrder,
  onStoreResult,
  onAdminTestUnlock,
  onLineLoginNoticeDismiss,
  onReset,
  onClearSaved,
}: {
  result: CalcResult;
  unlockState: UnlockState;
  isAdminTestUnlocked: boolean;
  isAdmin: boolean;
  sessionId: string | null;
  lineLoginNotice: "success" | "failed" | null;
  onUnlocked: (sid: string) => void;
  onDirectUnlock: (sid: string, codeHash?: string) => void;
  onRestoreSaved: (saved: SavedAstroRecord) => void;
  onPendingOrder: (order: string) => void;
  onStoreResult: (sid: string) => void;
  onAdminTestUnlock: () => void;
  onLineLoginNoticeDismiss: () => void;
  onReset: () => void;
  onClearSaved: () => void;
}) {
  const { sunSign } = result;
  const sunTexts = ASTRO_PROFILE_TEXTS[sunSign];
  const isUnlocked = unlockState === "unlocked" || isAdminTestUnlocked;

  // 資料不完整（例如付款返回或序號兌換載入到缺欄位的舊結果）時，不顯示半成品卡片，
  // 也不開放付款 / 解鎖，僅提示使用者重新填寫。
  if (!isCompleteResult(result)) {
    return <IncompleteResultView onReset={onReset} />;
  }

  return (
    <div className="mx-auto w-full max-w-[980px] py-5 sm:py-8">
      {/* 頁首：先給小冊，不先給報告 */}
      <div className="mb-6">
        <p className="eyebrow">{isUnlocked ? "你的靈魂使用說明書" : "免費四核心小冊"}</p>
        <h1 className="font-display mt-3 text-3xl font-semibold text-[#f2ead8] sm:text-4xl">
          太陽{sunSign}的你
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-8 text-[#f2ead8]/80">
          {isUnlocked
            ? "先看四核心小冊，再依章節慢慢讀完整解析；內容供自我了解與娛樂參考，並非命定結果。"
            : "先看你的四個核心，再往下讀免費章節；內容供自我了解與娛樂參考，並非命定結果。"}
        </p>
      </div>

      <div className="space-y-10">
        {/* 四核心小冊（免費與已購都先看）＋一句有共鳴的總結 */}
        <div>
          <StarChartSummary result={result} variant={isUnlocked ? "full" : "four"} />
          <SummaryResonance result={result} />
        </div>

        {isUnlocked ? (
          <>
            <PaidUnlockBanner />
            <PaidChapters result={result} />
            {result.planets && result.planets.length > 0 && (
              <CollapsibleChartTable planets={result.planets} />
            )}
            <PostUnlockActions
              result={result}
              sunTexts={sunTexts}
              lineLoginNotice={lineLoginNotice}
              onLineLoginNoticeDismiss={onLineLoginNoticeDismiss}
            />
          </>
        ) : (
          <>
            <FreeResultSections result={result} />
            <UnlockGate
              result={result}
              unlockState={unlockState}
              sessionId={sessionId}
              isAdmin={isAdmin}
              onUnlocked={onUnlocked}
              onPendingOrder={onPendingOrder}
              onStoreResult={onStoreResult}
              onAdminTestUnlock={onAdminTestUnlock}
              onDirectUnlock={onDirectUnlock}
              onRestoreSaved={onRestoreSaved}
            />
          </>
        )}
      </div>

      {/* Bottom actions */}
      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <button onClick={onReset} className="btn-ghost flex-1 text-base">
          重新輸入
        </button>
        <Link href="/" className="btn-ghost flex-1 text-base">
          ← 返回首頁
        </Link>
      </div>
      <p className="mt-4 text-sm leading-6 text-[#f2ead8]/64">
        這份結果{isUnlocked ? "與已解鎖的完整解析" : ""}只保存在這台裝置的瀏覽器裡（30 天），重新整理或下次回來會自動恢復。
        <button type="button" onClick={onClearSaved} className="ml-2 underline underline-offset-4 hover:text-[#dcc08d]">
          清除本機紀錄
        </button>
      </p>
    </div>
  );
}

// ── Incomplete data guard ───────────────────────────────────────────────────────

// 當載入到不完整的解析資料（缺月亮 / 上升 / 金星）時顯示，取代半成品結果，
// 同時不提供任何付款或解鎖入口。
function IncompleteResultView({ onReset }: { onReset: () => void }) {
  return (
    <div className="mx-auto w-full max-w-xl py-10">
      <div className="overflow-hidden rounded-md border border-[#c9a86a]/25 bg-[#121830]">
        <div className="p-6 sm:p-8">
          <p className="text-sm tracking-[0.14em] text-[#dcc08d]">資料不完整</p>
          <h1 className="mt-3 text-2xl font-semibold text-[#f2ead8]">無法產生完整解析</h1>
          <p className="mt-4 text-base leading-7 text-[#f2ead8]/82">
            這筆解析資料不完整，請重新填寫出生時間與出生城市，或手動選擇月亮／上升／金星星座後再產生。
          </p>
          <p className="mt-3 text-base leading-7 text-[#f2ead8]/82">
            請先完成出生資料，才能產生免費四核心星座解析與升級完整星盤人格解析。
          </p>
          <button
            onClick={onReset}
            className="btn-primary mt-6 w-full text-base"
          >
            重新填寫出生資料
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 星盤摘要 ─────────────────────────────────────────────────────────────────────

/**
 * 四核心小冊（P6）：奶油白紙面，太陽／月亮／上升／金星四格，
 * 手機 2×2、桌機四欄。星座皆為實際計算／已選結果，不補造。
 * 缺出生時間星盤參數（手動選擇或舊資料、無 planets）時明確標示上升與宮位
 * 無法由本頁精確判定；自動計算則沿用 risingCalcNote 的估算提醒。
 */
const CORE_BOOKLET: {
  core: CoreKey;
  planet: string;
  role: string;
  signOf: (r: CalcResult) => ZodiacSign | null;
}[] = [
  { core: "sun", planet: "太陽", role: "我的核心個性", signOf: (r) => r.sunSign },
  { core: "moon", planet: "月亮", role: "藏在心裡的我", signOf: (r) => r.moonSign },
  { core: "rising", planet: "上升", role: "別人眼中的我", signOf: (r) => r.risingSign },
  { core: "venus", planet: "金星", role: "我愛人的方式", signOf: (r) => r.venusSign },
];

function StarChartSummary({ result, variant }: { result: CalcResult; variant: "four" | "full" }) {
  const { risingCalcNote } = result;
  const hasChartParams = !!(result.planets && result.planets.length > 0);
  return (
    <section className="paper-panel rounded-md px-5 py-6 sm:px-8 sm:py-8" aria-label="四核心星座小冊">
      <div className="flex items-center gap-4">
        <div className="plate-frame shrink-0 rounded-md p-1">
          <Image
            src="/images/brand/astro-core.webp"
            alt=""
            width={480}
            height={480}
            className="h-14 w-14 rounded-sm object-cover sm:h-16 sm:w-16"
          />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold text-[#2b2440] sm:text-2xl">
            {variant === "full" ? "你的四核心小冊" : "先認識這四個你"}
          </h2>
          <p className="mt-1 text-base text-[#5c4a2e]">太陽・月亮・上升・金星</p>
        </div>
        <ChartDeco className="ml-auto hidden h-12 w-12 shrink-0 text-[#8a6d3c] sm:block" />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-6 lg:grid-cols-4">
        {CORE_BOOKLET.map((c) => {
          const sign = c.signOf(result);
          return (
            <div key={c.core} className="min-w-0 border-t border-[#8a6d3c]/40 pt-4">
              <CoreGlyph core={c.core} className="h-8 w-8 text-[#8a6d3c]" />
              <p className="font-display mt-2 text-base font-semibold text-[#5c4a2e]">{c.role}</p>
              {sign ? (
                <>
                  <p className="font-display mt-1 text-2xl font-semibold text-[#2b2440]">
                    <span className="mr-1.5 text-[#8a6d3c]" aria-hidden="true">{ZODIAC_SYMBOLS[sign]}</span>
                    {c.planet}・{sign}
                    {c.core === "rising" && risingCalcNote ? <span aria-hidden="true">＊</span> : null}
                  </p>
                  <p className="mt-1.5 text-base leading-7 text-[#3d2c1e]">
                    {ASTRO_PROFILE_TEXTS[sign].shortSummary}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-base leading-7 text-[#5c4a2e]">尚無資料，無法判定</p>
              )}
            </div>
          );
        })}
      </div>

      {(risingCalcNote || !hasChartParams) && (
        <div className="mt-6 space-y-1.5 border-t border-[#8a6d3c]/30 pt-4 text-base leading-7 text-[#5c4a2e]">
          {risingCalcNote && <p>＊{risingCalcNote}</p>}
          {!hasChartParams && (
            <p>
              這份結果沒有完整的出生時間星盤參數（手動選擇或舊資料）：上升與宮位無法由本頁精確判定，
              以下依已選／已存的星座呈現，也不顯示宮位。想算準上升，請重新填寫出生時間與出生城市。
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** 小冊下方的一句總結：擷取既有 overallSummary，不另編造。 */
function SummaryResonance({ result }: { result: CalcResult }) {
  const line = clampSentences(ASTRO_PROFILE_TEXTS[result.sunSign].overallSummary, 90);
  if (!line) return null;
  return (
    <p className="mx-auto mt-7 max-w-2xl text-center">
      <span className="block text-sm font-semibold tracking-[0.14em] text-[#dcc08d]">先說結論</span>
      <span className="font-display mt-2 block text-lg font-medium leading-9 text-[#f2ead8]">{line}</span>
    </p>
  );
}

// ── 詳細章節（免費與已購共用同一套章序與錨點）──────────────────────────────────

const CHAPTERS = [
  { id: "astro-inner", no: "第一章", title: "我的內在人格" },
  { id: "astro-love", no: "第二章", title: "感情與人際" },
  { id: "astro-work", no: "第三章", title: "工作與生活" },
  { id: "astro-planets", no: "第四章", title: "行星深度分析" },
  { id: "astro-reminder", no: "第五章", title: "給自己的提醒" },
] as const;

function ChapterNav() {
  return (
    <nav
      aria-label="章節導覽"
      className="sticky top-14 z-20 -mx-1 border-y border-[#c9a86a]/30 bg-[#0d1226]/95 px-1 backdrop-blur sm:top-[68px]"
    >
      <ul className="flex gap-x-5 overflow-x-auto whitespace-nowrap [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {CHAPTERS.map((c) => (
          <li key={c.id} className="shrink-0">
            <a
              href={`#${c.id}`}
              className="inline-flex min-h-[48px] items-center gap-1.5 text-base text-[#f2ead8]/84 underline-offset-4 transition hover:text-[#dcc08d] hover:underline"
            >
              <span className="text-sm text-[#dcc08d]">{c.no}</span>
              {c.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function ChapterSection({
  chapter,
  intro,
  children,
}: {
  chapter: (typeof CHAPTERS)[number];
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section id={chapter.id} aria-label={chapter.title} className="scroll-mt-32 border-t border-[#c9a86a]/30 pt-8">
      <p className="text-sm font-semibold tracking-[0.14em] text-[#dcc08d]">{chapter.no}</p>
      <h2 className="font-display mt-1.5 text-2xl font-semibold text-[#f2ead8] sm:text-3xl">{chapter.title}</h2>
      {intro && <p className="mt-2 max-w-2xl text-base leading-8 text-[#f2ead8]/78">{intro}</p>}
      <div className="mt-6 max-w-3xl space-y-8">{children}</div>
    </section>
  );
}

/** 免費版尚未解鎖的章節：只說解鎖後看得到什麼，不放假內容。 */
function LockedChapterNote({ text }: { text: string }) {
  return (
    <p className="border-l-2 border-[#c9a86a]/50 pl-4 text-base leading-8 text-[#f2ead8]/84">
      {text}
      <a href="#astro-unlock" className="ml-2 font-semibold text-[#dcc08d] underline underline-offset-4">
        看解鎖內容
      </a>
    </p>
  );
}

/** 付費精華段落（原精華卡，改為章節內的細線段落，不再是卡片牆）。 */
function EssenceNote({ card }: { card: EssenceCard }) {
  return (
    <article className="border-t border-[#c9a86a]/25 pt-4">
      <h3 className="font-display flex items-center gap-2 text-lg font-semibold text-[#f2ead8]">
        <span className="text-[#dcc08d]" aria-hidden="true">{card.icon}</span>
        {card.title}
      </h3>
      <p className="mt-2 text-base leading-8 text-[#f2ead8]/86">{card.body}</p>
    </article>
  );
}

// ── 核心星體文章（依章節呈現）──────────────────────────────────────────────────

type BodyTabKey = "sun" | "moon" | "rising" | "venus";

type BodyTabConfig = {
  label: string;
  role: string;
  sign: ZodiacSign | null;
  accent: string;
  deep: string;
  brief: string;
  /** 付費限定小標（如金星的「你在戀愛中最容易吸引到誰」）*/
  paidSubtitle?: string;
  /** 落宮領域標籤（如「第五宮・戀愛創造與自我表現」）*/
  houseLabel?: string | null;
  /** 解讀後補充的短句（宮位揉入、金星吸引等），各自獨立成段 */
  notes?: string[];
};

/** 依太陽 / 月亮 / 上升差異，動態產生「內在拉扯」段落（用實際星座與特質，不寫罐頭句）*/
function buildInnerTension(result: CalcResult): string {
  const { sunSign, moonSign, risingSign } = result;
  if (!moonSign || !risingSign) return "";
  const parts: string[] = [];
  if (risingSign !== sunSign) {
    parts.push(`別人先看到的是${risingSign}的你（容易顯得${ZODIAC_TRAITS[risingSign].strengths[0]}），但你真正的核心是${sunSign}（更在意${ZODIAC_TRAITS[sunSign].strengths[0]}），外在人設和內在主軸不完全是同一面。`);
  }
  if (moonSign !== sunSign) {
    parts.push(`你想活成${sunSign}那種${ZODIAC_TRAITS[sunSign].strengths[0]}的樣子，但私底下更需要${moonSign}式的安全感；壓力一大，你會從${sunSign}慢慢退回${moonSign}的反應模式。`);
  }
  if (parts.length === 0) {
    parts.push(`你的太陽、月亮與上升落在相近的方向，對外與對內比較一致，好處是不容易內耗；但同一種傾向被放大時，也要留意「${ZODIAC_TRAITS[sunSign].blindspots[0]}」這個盲點。`);
  }
  return parts.join("");
}

/** 四核心星體的呈現設定（內容來源不變，僅供章節分流使用） */
function buildBodyConfigs(result: CalcResult, isUnlocked: boolean): Record<BodyTabKey, BodyTabConfig> {
  const { sunSign, moonSign, risingSign, venusSign, planets } = result;
  const houseLabelFor = (key: string) => houseDomainLabel(planetHouseOf(planets, key));
  const houseNoteFor = (key: string) => buildHouseFlavor(key, planetHouseOf(planets, key));
  return {
    sun:    { label: "太陽", role: "我的核心個性", sign: sunSign, accent: "text-[#dcc08d]", deep: ASTRO_PROFILE_TEXTS[sunSign].sunCoreText, brief: "代表你的核心個性與人生主軸——你想成為什麼樣的人。", houseLabel: houseLabelFor("sun"), notes: [houseNoteFor("sun")] },
    moon:   { label: "月亮", role: "藏在心裡的我", sign: moonSign, accent: "text-[#c9bce4]", deep: moonSign ? ASTRO_PROFILE_TEXTS[moonSign].moonInnerText : "", brief: "代表你的情緒反應與內在需求——你私底下真正在意的。", houseLabel: houseLabelFor("moon"), notes: [houseNoteFor("moon")] },
    rising: { label: "上升", role: "別人眼中的我", sign: risingSign, accent: "text-[#dcc08d]", deep: risingSign ? ASTRO_PROFILE_TEXTS[risingSign].risingOuterText : "", brief: "代表你的外在人設與氣質——別人對你的第一印象。", houseLabel: houseLabelFor("rising"), notes: [houseNoteFor("rising")] },
    venus:  { label: "金星", role: "我愛人的方式", sign: venusSign, accent: "text-[#c9bce4]", deep: venusSign ? ASTRO_PROFILE_TEXTS[venusSign].venusLoveText : "", brief: "代表你喜歡的關係模式與被吸引的類型。", paidSubtitle: isUnlocked ? "你在戀愛中最容易吸引到誰" : undefined, houseLabel: houseLabelFor("venus"), notes: [venusSign ? buildVenusAttraction(venusSign) : "", houseNoteFor("venus")] },
  };
}

/** 依章節需要，依序呈現指定核心星體（取代舊分頁，讀起來像小冊而非報告）。 */
function CoreBodyArticles({ result, cores }: { result: CalcResult; cores: BodyTabKey[] }) {
  const configs = buildBodyConfigs(result, true);
  return (
    <>
      {cores.map((core) => (
        <BodyTab key={core} cfg={configs[core]} isUnlocked />
      ))}
    </>
  );
}

function BodyTab({ cfg, isUnlocked }: { cfg: BodyTabConfig; isUnlocked: boolean }) {
  const { label, role, sign, accent, deep, brief, paidSubtitle, houseLabel, notes } = cfg;
  if (!sign) {
    return <p className="text-base leading-7 text-[#f2ead8]/82">這個星體尚無資料，無法判定，請回到上一步補齊出生資料。</p>;
  }
  const traits = ZODIAC_TRAITS[sign];
  const tagline = ASTRO_PROFILE_TEXTS[sign].shortSummary;
  const deepParagraphs = splitToParagraphs(deep);
  const extraNotes = (notes ?? []).filter(Boolean);
  return (
    <article className="border-t border-[#c9a86a]/25 pt-5">
      <p className="text-sm tracking-[0.14em] text-[#c9bce4]">{role}</p>
      <h3 className={`font-display mt-1 text-2xl font-semibold ${accent}`}>{label}在{sign}的你</h3>
      {isUnlocked && (houseLabel || paidSubtitle) && (
        <p className="mt-1.5 text-base leading-7 text-[#f2ead8]/78">
          {[houseLabel ? `落入${houseLabel}` : null, paidSubtitle ?? null].filter(Boolean).join("・")}
        </p>
      )}
      <p className="mt-3 text-base leading-8 text-[#f2ead8]/84">
        <span className="font-semibold text-[#f2ead8]">{tagline}</span>——{brief}
      </p>
      <p className="mt-2 text-base leading-8 text-[#f2ead8]/84">
        <span className="font-semibold text-[#dcc08d]">長處</span>：{traits.strengths.join("、")}；
        <span className="font-semibold text-[#c9bce4]">要留意</span>：{traits.blindspots.join("、")}。
      </p>
      {isUnlocked ? (
        <div className="mt-3 space-y-3">
          {deepParagraphs.map((p, i) => (
            <p key={i} className="text-base leading-8 text-[#f2ead8]/88">{p}</p>
          ))}
          {extraNotes.map((n, i) => (
            <p key={`note-${i}`} className="border-l-2 border-[#c9a86a]/40 pl-4 text-base leading-8 text-[#f2ead8]/82">
              {n}
            </p>
          ))}
        </div>
      ) : (
        <p className="mt-3 border-l-2 border-[#c9a86a]/40 pl-4 text-base leading-8 text-[#f2ead8]/82">
          {label}的完整深度解讀（性格傾向、日常與感情中的具體表現）收錄在解鎖內容裡。
        </p>
      )}
    </article>
  );
}

function IntegrationBlock({ title, icon, text }: { title: string; icon: string; text: string }) {
  if (!text) return null;
  return (
    <article className="border-t border-[#c9a86a]/35 pt-4">
      <h3 className="font-display flex items-center gap-2 text-lg font-semibold text-[#f2ead8]">
        <span className="text-[#dcc08d]" aria-hidden="true">{icon}</span>{title}
      </h3>
      <p className="mt-2 whitespace-pre-line text-base leading-8 text-[#f2ead8]/86">{text}</p>
    </article>
  );
}

// ── 完整星盤資料表（付費版）─────────────────────────────────────────────────────

const PLANET_GLYPH: Record<string, string> = {
  sun: "☀", moon: "☽", mercury: "☿", venus: "♀", mars: "♂",
  jupiter: "♃", saturn: "♄", uranus: "♅", neptune: "♆", pluto: "♇", rising: "↑",
};

// 表格儲存格防呆：空值 / undefined / null / NaN → 「—」
function chartCell(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v || /undefined|null|NaN/i.test(v)) return "—";
  return v;
}

/**
 * 十大行星 + 上升的星座度數與 Whole Sign 宮位。
 * embedded=true 時只輸出表格本體（給收合區用，不重複卡片外框與標題）。
 */
function FullChartTable({ planets, embedded = false }: { planets: PlanetPosition[]; embedded?: boolean }) {
  if (!planets || planets.length === 0) return null;

  const tableBody = (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[18rem] text-sm">
          <thead>
            <tr className="border-b border-[#c9a86a]/25 text-left text-sm tracking-wide text-[#f2ead8]/82">
              <th className="py-2 pr-3 font-medium">星體</th>
              <th className="py-2 pr-3 font-medium">星座・度數</th>
              <th className="py-2 font-medium">落入宮位</th>
            </tr>
          </thead>
          <tbody>
            {planets.map((p) => (
              <tr key={p.key} className="border-b border-[#c9a86a]/25 last:border-b-0">
                <td className="whitespace-nowrap py-2.5 pr-3 font-medium text-[#f2ead8]">
                  <span aria-hidden="true">{PLANET_GLYPH[p.key] ?? "✦"}</span> {chartCell(p.label)}
                </td>
                <td className="whitespace-nowrap py-2.5 pr-3 text-[#f2ead8]/82">{chartCell(p.degreeText)}</td>
                <td className="whitespace-nowrap py-2.5 text-[#f2ead8]/82">{chartCell(p.houseText)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm leading-5 text-[#f2ead8]/82">✦ 宮位以 Whole Sign 制計算（上升星座為第一宮）；本資料供自我探索與娛樂參考。</p>
    </>
  );

  if (embedded) {
    return <div className="border-t border-[#c9a86a]/25 pt-4">{tableBody}</div>;
  }

  return (
    <div className="overflow-hidden rounded-md border border-[#c9a86a]/25 bg-[#121830]">
      <div className="p-5 sm:p-6">
        <p className="mb-1 text-sm tracking-[0.14em] text-[#dcc08d]">完整星盤資料表</p>
        <p className="mb-4 text-sm text-[#f2ead8]/82">十大行星與上升的星座、度數與宮位（Whole Sign 宮位制）</p>
        {tableBody}
      </div>
    </div>
  );
}

// ── 完整星盤深度區塊（NT$149 已解鎖才顯示）──────────────────────────────────────
// 水星 / 火星 / 木星 / 土星 逐顆深度解讀 + 外行星世代特質 + 完整星盤整合分析。
// 僅在自動模式（有 planets 完整星盤資料）時可取得各行星星座，故與完整星盤表同條件顯示。

/** 從完整星盤資料取出某顆行星的星座（無則回 null）*/
function planetSignOf(planets: PlanetPosition[], key: string): ZodiacSign | null {
  return planets.find((p) => p.key === key)?.sign ?? null;
}

/** 從完整星盤資料取出某顆行星的落宮文字（如「第五宮」；無則回 null）*/
function planetHouseOf(planets: PlanetPosition[] | undefined, key: string): string | null {
  if (!planets) return null;
  const h = planets.find((p) => p.key === key)?.houseText;
  return h && h.trim() ? h : null;
}

// 12 宮的白話「短標」：用於標題下方「落入第X宮・___」的小標，求簡潔。
const HOUSE_DOMAIN: Record<string, string> = {
  第一宮: "自我形象與外在氣質",
  第二宮: "金錢價值與安全感",
  第三宮: "溝通學習與日常互動",
  第四宮: "家庭根基與內在安全",
  第五宮: "戀愛創造與自我表現",
  第六宮: "工作日常與身心狀態",
  第七宮: "伴侶合作與重要他人",
  第八宮: "深層連結與情緒轉化",
  第九宮: "信念視野與人生方向",
  第十宮: "職涯方向與社會角色",
  第十一宮: "朋友社群與共同理想",
  第十二宮: "潛意識休息與內在療癒",
};

// 12 宮的「生活場景短語」：把占星宮位翻成一般人聽得懂、可直接放進句子的具體情境。
// 只當作內部判斷依據用來組句，不會把宮位標籤（如「事業定位與社會角色」）原樣輸出給使用者。
const HOUSE_LIFE: Record<string, string> = {
  第一宮: "自我介紹和給人的第一印象",
  第二宮: "賺錢、花錢和理財",
  第三宮: "日常溝通和學習新東西",
  第四宮: "家庭和內在的安全感",
  第五宮: "戀愛、興趣和創作",
  第六宮: "每天的工作和身體狀態",
  第七宮: "伴侶和重要的合作關係",
  第八宮: "深入的信任和共用的金錢資源",
  第九宮: "進修、遠行和人生方向",
  第十宮: "工作方向和職涯發展",
  第十一宮: "朋友、社群和團隊合作",
  第十二宮: "獨處、休息和內在壓力",
};

/** 把「第五宮」變成「第五宮・戀愛創造與自我表現」；無對應時回 null（不顯示假資料） */
function houseDomainLabel(houseText: string | null | undefined): string | null {
  if (!houseText) return null;
  const domain = HOUSE_DOMAIN[houseText];
  return domain ? `${houseText}・${domain}` : null;
}

/**
 * 卡片底部灰色小框：依「行星功能 × 宮位生活場景」組出一句白話、具體、像真人提醒的話。
 * 寫作規則：不直接輸出宮位標籤、不使用「相關的人事物 / 這類事情 / 被打開 / 被點燃 /
 * 領域 / 課題 / 能量 / 頻率」等模糊詞，盡量給得出可以照著做的具體建議。
 */
function buildHouseFlavor(key: string, houseText: string | null | undefined): string {
  if (!houseText) return "";
  const scene = HOUSE_LIFE[houseText];
  if (!scene) return "";
  const map: Record<string, string> = {
    // 太陽：自我定位、成就感、人生主軸、適合發光的方式
    sun: `你最想被看見、也最有成就感的地方，是${scene}；把心力穩穩放在這裡，你會更有方向，也更活得像自己。`,
    // 月亮：安全感、情緒反應、需要被照顧的方式、日常習慣
    moon: `當${scene}的事牽動到你時，情緒會比平常敏感、也更需要安全感；先把自己的心情安頓好，再來處理，狀態會穩很多。`,
    // 上升：第一印象、面對世界的方式
    rising: `別人常從${scene}先認識你，第一印象也多半從這裡來；多留意自己在這些場合怎麼呈現，往往比你以為的更有影響。`,
    // 水星：說話方式、思考習慣、溝通表達
    mercury: `當你要在${scene}上說明想法、介紹自己時，反應其實很快；建議開口前先把幾個重點寫下來，免得想得多卻講得太散。`,
    // 金星：喜歡的相處方式、審美、吸引力、人際與金錢享受
    venus: `在${scene}上，你特別在意舒服、有美感、被好好對待的感覺；把心力放在讓彼此自在、被珍惜，會比追求表面條件更讓你滿足。`,
    // 火星：做事方式、壓力反應、執行力、拖延、目標拆解
    mars: `你在${scene}上，常有靈感時衝很快、沒感覺時又容易拖延；試著把大目標拆成今天就能完成的小步驟，先動起來，動力會慢慢回來。`,
    // 木星：成長機會、適合累積的能力、可擴張方向
    jupiter: `在${scene}上，你越願意把事情做細、做穩、持續改善，機會就越容易出現；與其等好運降臨，不如把累積的成果整理成別人看得懂的樣子。`,
    // 土星：壓力來源、責任感、成熟練習、邊界建立
    saturn: `你容易在${scene}上給自己很大壓力，覺得一定要做到位；與其逼自己一次想清楚全部，不如先固定累積一個方向，慢慢就會看出真正適合你的路。`,
  };
  return map[key] ?? "";
}

/** 把一段長文自然拆成 2～3 個短段（手機好讀，不切在奇怪位置）；無內容回空陣列 */
function splitToParagraphs(text: string | null | undefined, parts = 2): string[] {
  const s = (text ?? "").replace(/\s+/g, " ").trim();
  if (!s) return [];
  const sentences = s.match(/[^。！？]+[。！？]?/g)?.map((x) => x.trim()).filter(Boolean) ?? [s];
  if (sentences.length <= 1) return [s];
  const per = Math.ceil(sentences.length / parts);
  const out: string[] = [];
  for (let i = 0; i < sentences.length; i += per) {
    const chunk = sentences.slice(i, i + per).join("").trim();
    if (chunk) out.push(chunk);
  }
  return out;
}

/** 金星：戀愛中容易吸引到誰（短句，付費版金星小標用） */
function buildVenusAttraction(venusSign: ZodiacSign): string {
  const k = ZODIAC_TRAITS[venusSign].strengths;
  return `在關係裡，你容易被${k.slice(0, 2).join("、")}的人吸引，也容易和對方走進需要被穩定回應、彼此真心在乎的互動裡。`;
}

/**
 * 主打整合分析（拆成短段，手機好讀）：把太陽 / 月亮 / 上升 / 金星 / 水星 / 火星 串成一個人，
 * 若有宮位資料，自然帶到「你在哪些人生領域最容易表現出這種模式」。
 */
function buildIntegrationHeroParagraphs(
  result: CalcResult,
  mercury: ZodiacSign | null,
  mars: ZodiacSign | null,
  sunHouse: string | null,
  moonHouse: string | null,
): string[] {
  const { sunSign, moonSign, risingSign, venusSign } = result;
  const paras: string[] = [];

  // 第一段：太陽 + 月亮 + 上升（核心人格、情緒需求、外在人設）
  let p1 = `你的核心是太陽${sunSign}，骨子裡想活出${planetTrait("sun", sunSign)}的自己。`;
  if (moonSign) {
    p1 += `情緒底層則是月亮${moonSign}，真正讓你安定的，是${planetTrait("moon", moonSign)}；壓力一大，你會從外在的樣子，悄悄退回這個狀態。`;
  }
  if (risingSign) {
    p1 += `而別人第一眼接收到的，是上升${risingSign}那種${planetTrait("rising", risingSign)}的氣場——那是你面對世界的方式，未必等於你私下真正的需要。`;
  }
  paras.push(p1);

  // 第二段：金星 + 水星 + 火星（感情模式、溝通方式、行動反應）
  if (venusSign || mercury || mars) {
    let p2 = "";
    if (venusSign) p2 += `在感情裡，金星${venusSign}讓你容易被${planetTrait("venus", venusSign)}的人吸引，也用自己的步調靠近一個人。`;
    if (mercury) p2 += `思考和說話時，水星${mercury}讓你習慣${planetTrait("mercury", mercury)}。`;
    if (mars) {
      // 防呆：即使水星與火星同星座，職能描述本就不同；仍保留保險，避免兩星輸出同一句。
      let marsTrait = planetTrait("mars", mars);
      if (mercury && planetTrait("mercury", mercury) === marsTrait) {
        marsTrait = `${marsTrait}（這是行動面，和上面的思考方式不同）`;
      }
      p2 += `真正要行動、面對衝突或壓力時，火星${mars}則讓你${marsTrait}。`;
    }
    paras.push(p2);
  }

  // 第三段：宮位（依實際 houseDomain 數量調整單／複數語氣）
  const domains: string[] = [];
  const sunDomain = sunHouse ? HOUSE_DOMAIN[sunHouse] : undefined;
  const moonDomain = moonHouse ? HOUSE_DOMAIN[moonHouse] : undefined;
  if (sunDomain) domains.push(sunDomain);
  if (moonDomain && moonHouse !== sunHouse) domains.push(moonDomain);
  if (domains.length === 1) {
    paras.push(`這種模式最容易在「${domains[0]}」這個領域裡被你看見。`);
  } else if (domains.length >= 2) {
    paras.push(`這些模式會分別在${domains.map((d) => `「${d}」`).join("、")}等領域中被你看見。`);
  }

  // 第四段：溫柔收束（不命定、不鐵口直斷）
  paras.push("這些面向不是互相矛盾的缺點，而是不同的你在同時運作。看懂它們各自想要什麼，你就能少一點內耗，把自己過得更完整一點。");

  return paras;
}

interface EssenceCard { icon: string; title: string; body: string; }

/** 付費版專屬「生活化精華卡」（3～4 張，50～90 字，具體不玄；免費版不會出現） */
function buildEssenceCards(result: CalcResult, planets: PlanetPosition[] | undefined): EssenceCard[] {
  const { sunSign, moonSign, venusSign } = result;
  const mars    = planets ? planetSignOf(planets, "mars")    : null;
  const jupiter = planets ? planetSignOf(planets, "jupiter") : null;
  const saturn  = planets ? planetSignOf(planets, "saturn")  : null;
  const k0 = (s: ZodiacSign) => ZODIAC_TRAITS[s].strengths[0];
  const k1 = (s: ZodiacSign) => ZODIAC_TRAITS[s].strengths[1] ?? ZODIAC_TRAITS[s].strengths[0];
  const cards: EssenceCard[] = [];

  const moonNeed = moonSign ? `${k0(moonSign)}、被穩定回應` : "被穩定回應";
  const venusPull = venusSign ? `${k0(venusSign)}、${k1(venusSign)}` : "真誠、願意靠近";
  cards.push({
    icon: "♀",
    title: "你的關係核心需求",
    body: `在關係裡，你真正需要的不是熱鬧，而是${moonNeed}。你容易被${venusPull}的人吸引，但能讓你留下來的，是對方願意穩定靠近、讓你不用一直猜。當你覺得被穩穩接住，才敢把真正的自己交出來。`,
  });

  const marsWay = mars ? `用「${ZODIAC_TRAITS[mars].blindspots[0]}」的方式應對` : "先把情緒悶在心裡";
  const moonState = moonSign ? `月亮${moonSign}的你` : "心裡的你";
  cards.push({
    icon: "☽",
    title: "你的壓力反應模式",
    body: `壓力一來，你不一定會正面迎戰，反而容易${marsWay}。表面上你還撐著沒事，但${moonState}其實已經在縮。先承認自己累了、給自己一點獨處的空檔，會比硬撐更快讓你回到狀態。`,
  });

  const jupLine = jupiter ? `木星${jupiter}提醒你，往「${k0(jupiter)}」的方向靠近時最容易遇到機會。` : "";
  cards.push({
    icon: "↑",
    title: "你最適合發力的方向",
    body: `你最容易發光的，是能讓你${k0(sunSign)}、又有空間自主發揮的場合。${jupLine}與其勉強自己變成別人，不如把本來就擅長的，放到對的舞台上慢慢放大。`,
  });

  const satLine = saturn ? `土星${saturn}要你練習的，` : "你需要練習的，";
  cards.push({
    icon: "✦",
    title: "你需要練習的溫柔邊界",
    body: `你習慣把責任往身上攬，也容易為了關係先委屈自己。${satLine}是在「照顧別人」和「照顧自己」之間畫一條線。把「我也有需要」說出口，不是自私，而是讓關係能走得更長久。`,
  });

  return cards;
}

/**
 * 外行星「世代底色」：用白話把天王星 / 海王星 / 冥王星寫成「出生年代共同的時代氛圍」，
 * 像真人在解釋，明確標示為背景參考、不是個人命運判斷。
 * 回傳單一字串（段落以 \n 分隔）；網頁端依 \n 拆段顯示，Email 端沿用單一字串不變。
 * uranus / neptune / pluto 僅作為「該星是否有資料」的判斷，不再丟抽象星座片語。
 */
function buildOuterPlanetText(
  uranus: ZodiacSign | null,
  neptune: ZodiacSign | null,
  pluto: ZodiacSign | null,
): string {
  const paras: string[] = [
    "這一段不是在定義你的個性，而是補充你出生年代共同受到的時代氛圍。",
  ];
  if (uranus) {
    paras.push("在天王星的影響下，你這個世代普遍會對傳統的成功標準、工作制度和人生責任，有自己的一套想法；你不一定想完全照舊規則走，也常在穩定和自由之間拉扯。");
  }
  if (neptune) {
    paras.push("海王星帶來的是一種理想感：你可能會希望工作或人生不只是為了賺錢，也想要有意義、有感覺。提醒自己，夢想需要慢慢落地，別只停留在想像。");
  }
  if (pluto) {
    paras.push("冥王星代表比較深層的時代轉變，對你可以當成背景參考——比起上一代，你會更在意信任、真假和能不能掌控自己的生活，也更需要替自己重新開始的勇氣。");
  }
  paras.push("這段只作為背景參考，不是個人命運判斷。");
  return paras.join("\n");
}

// ── 星體職能化描述（同一星座在不同星體上用不同說法，避免整合分析重複用詞）──────────
// 每顆星依「職能」改寫，語句已對齊各自的句型插槽：
//   sun    →「想活出 ___ 的自己」     moon →「真正讓你安定的是 ___」
//   rising →「那種 ___ 的氣場/形象」   venus→「被 ___ 的人/特質吸引」
//   mercury→「讓你習慣 ___」（思考、理解、表達）
//   mars   →「則讓你 ___」（行動、衝突、壓力反應）

type PlanetFn = "sun" | "moon" | "rising" | "venus" | "mercury" | "mars";

const PLANET_TRAITS: Record<PlanetFn, Record<ZodiacSign, string>> = {
  sun: {
    牡羊座: "果敢直接、敢開第一槍", 金牛座: "踏實穩定、把生活過得安穩", 雙子座: "靈活多元、什麼都想嘗試",
    巨蟹座: "溫暖顧家、有人情味", 獅子座: "自信發光、被看見", 處女座: "細心務實、把事情做到位",
    天秤座: "優雅得體、追求和諧與公平", 天蠍座: "深刻專注、有掌控力", 射手座: "自由開闊、不斷探索",
    摩羯座: "自律有目標、腳踏實地往上走", 水瓶座: "獨立創新、做自己", 雙魚座: "溫柔有想像力、富同理心",
  },
  moon: {
    牡羊座: "被尊重、能直接做自己", 金牛座: "熟悉的節奏與踏實的安全感", 雙子座: "新鮮的刺激與能說話的對象",
    巨蟹座: "被在乎、有歸屬的安全感", 獅子座: "被肯定、被放在心上", 處女座: "把事情打理好後的安心感",
    天秤座: "和諧、不被逼著起衝突的關係", 天蠍座: "深度的信任與不被背叛的確定感", 射手座: "自由的空間與不被綁住的感覺",
    摩羯座: "被需要、能被依靠的踏實感", 水瓶座: "不被干涉、保有自我的空間", 雙魚座: "被理解、被溫柔接住的感覺",
  },
  rising: {
    牡羊座: "俐落有衝勁", 金牛座: "穩重好相處", 雙子座: "機靈健談", 巨蟹座: "親切溫和",
    獅子座: "大方有存在感", 處女座: "細緻有條理", 天秤座: "優雅有禮", 天蠍座: "神秘有距離感",
    射手座: "開朗自在", 摩羯座: "沉穩可靠", 水瓶座: "獨特又帶點疏離", 雙魚座: "柔和有夢幻感",
  },
  venus: {
    牡羊座: "直接、熱烈、不拖泥帶水", 金牛座: "穩定、可靠、願意實際照顧你", 雙子座: "聰明、有趣、聊得來",
    巨蟹座: "有歸屬感、願意照顧也讓你照顧", 獅子座: "大方、欣賞你也讓你欣賞", 處女座: "可靠、有生活感、能把日子過好",
    天秤座: "優雅、有美感、懂得互相尊重", 天蠍座: "深刻、忠誠、有強烈情感連結", 射手座: "自由、開朗、能一起成長",
    摩羯座: "成熟、穩定、能一起承擔現實", 水瓶座: "保有空間、像朋友也像夥伴", 雙魚座: "溫柔、能理解你、讓你被接住",
  },
  mercury: {
    牡羊座: "想得快、說得直，反應比別人快半拍", 金牛座: "想得慢但扎實，要看到實際證據才下判斷",
    雙子座: "反應靈活，擅長連結資訊、快速切換角度", 巨蟹座: "先感受對方語氣與情緒，再決定怎麼說",
    獅子座: "表達帶舞台感，希望想法被聽見、被看見", 處女座: "先拆解細節、找出問題，再條理分明地說",
    天秤座: "說話前先衡量雙方立場，講究平衡與分寸", 天蠍座: "觀察入微、不輕易說破，卻看得見深層動機",
    射手座: "想大方向、談理念，喜歡開闊的觀點", 摩羯座: "說話謹慎，重視結構、結果與可行性",
    水瓶座: "想法跳脫常規，能從不同角度拆解問題", 雙魚座: "先用直覺、畫面與情緒共鳴理解，再慢慢說出意思",
  },
  mars: {
    牡羊座: "想到就衝，壓力一來傾向正面迎戰", 金牛座: "行動保守但耐力強，決定了就穩穩推進",
    雙子座: "同時開很多線，靠好奇心和變化啟動", 巨蟹座: "壓力來時先防衛，保護自己也保護在乎的人",
    獅子座: "帶著自尊與表現欲行動，越被肯定越有力", 處女座: "做事謹慎，壓力下容易想把細節修到完美",
    天秤座: "不愛硬碰硬，傾向先協調、找折衷再出手", 天蠍座: "行動有忍耐力，悶著累積、關鍵時刻才爆發",
    射手座: "靠熱情行動，討厭被限制，需要目標感", 摩羯座: "行動有計畫、能扛壓，靠長期累積取勝",
    水瓶座: "不照常規出手，越有自主空間越有動力", 雙魚座: "不喜歡正面硬碰硬，先退一步、跟著感覺與氛圍行動",
  },
};

/** 取某星體在某星座的職能化描述（保證水星 / 火星等不同星體用不同說法） */
function planetTrait(planet: PlanetFn, sign: ZodiacSign): string {
  return PLANET_TRAITS[planet][sign];
}

/** 完整星盤整合分析（Email 用單段字串）：把太陽 / 月亮 / 上升 / 金星 / 水星 / 火星 串成一個人，
 *  每顆星依職能改寫，不重複用詞。 */
function buildFullChartIntegration(
  result: CalcResult,
  mercury: ZodiacSign | null,
  mars: ZodiacSign | null,
): string {
  const { sunSign, moonSign, risingSign, venusSign } = result;
  const parts: string[] = [];
  parts.push(`把整張星盤放在一起看，你的核心是太陽${sunSign}，渴望活出${planetTrait("sun", sunSign)}的自己；`);
  if (moonSign) {
    parts.push(`但情緒底層是月亮${moonSign}，真正讓你安定的是${planetTrait("moon", moonSign)}，壓力一大時，你會從${sunSign}的姿態慢慢退回${moonSign}的反應。`);
  }
  if (risingSign) {
    parts.push(`別人第一眼看到的，是上升${risingSign}那種${planetTrait("rising", risingSign)}的形象，這未必等於你內在真正的需要。`);
  }
  if (venusSign) {
    parts.push(`在關係裡，金星${venusSign}讓你被${planetTrait("venus", venusSign)}的特質吸引，也用自己的方式表達在乎。`);
  }
  if (mercury) parts.push(`思考與溝通上，水星${mercury}讓你習慣${planetTrait("mercury", mercury)}；`);
  if (mars) parts.push(`真正要行動或面對衝突時，火星${mars}則讓你${planetTrait("mars", mars)}。`);
  parts.push("這些面向不是互相矛盾的缺點，而是不同需求在同時運作——看懂它們各自想要什麼，你就能更少內耗地把自己活得完整。");
  return parts.join("");
}

/** 單一行星深度解讀卡（付費限定小標 + 落宮領域 + 拆短段落 + 宮位補充句） */
function PlanetDeepBlock({
  icon, title, subtitle, sign, accent, text, houseLabel, notes,
}: {
  icon: string;
  title: string;
  subtitle?: string;
  sign: ZodiacSign;
  accent: string;
  text: string;
  houseLabel?: string | null;
  notes?: string[];
}) {
  const paragraphs = splitToParagraphs(text);
  const extraNotes = (notes ?? []).filter(Boolean);
  return (
    <article className="border-t border-[#c9a86a]/35 pt-4">
      <div className="mb-1 flex items-center gap-2 text-sm tracking-[0.14em] text-[#c9bce4]">
        <span aria-hidden="true">{icon}</span>{title}
      </div>
      <h3 className={`font-display text-xl font-semibold ${accent}`}>{title}在{sign}的你</h3>
      {(houseLabel || subtitle) && (
        <p className="mt-1.5 text-base leading-7 text-[#f2ead8]/78">
          {[houseLabel ? `落入${houseLabel}` : null, subtitle ?? null].filter(Boolean).join("・")}
        </p>
      )}
      <div className="mt-3 space-y-3">
        {paragraphs.map((p, i) => (
          <p key={i} className="text-base leading-8 text-[#f2ead8]/88">{p}</p>
        ))}
        {extraNotes.map((n, i) => (
          <p key={`note-${i}`} className="border-l-2 border-[#c9a86a]/40 pl-4 text-base leading-8 text-[#f2ead8]/82">
            {n}
          </p>
        ))}
      </div>
    </article>
  );
}

/** 付費限定行星解析（水星 / 火星 / 木星 / 土星 + 外行星）；整合分析已移到上方主打卡 */
function PaidPlanetSections({ result, planets }: { result: CalcResult; planets: PlanetPosition[] }) {
  void result;
  const mercury = planetSignOf(planets, "mercury");
  const mars    = planetSignOf(planets, "mars");
  const jupiter = planetSignOf(planets, "jupiter");
  const saturn  = planetSignOf(planets, "saturn");
  const uranus  = planetSignOf(planets, "uranus");
  const neptune = planetSignOf(planets, "neptune");
  const pluto   = planetSignOf(planets, "pluto");

  const houseLabelFor = (key: string) => houseDomainLabel(planetHouseOf(planets, key));
  const houseNoteFor = (key: string) => buildHouseFlavor(key, planetHouseOf(planets, key));

  const outerText = buildOuterPlanetText(uranus, neptune, pluto);

  return (
    <div className="space-y-8">

      {mercury && (
        <PlanetDeepBlock
          icon="☿" title="水星｜你的溝通與思考模式" subtitle="職場與溝通私房建議"
          sign={mercury} accent="text-[#dcc08d]" text={MERCURY_SIGN_TEXTS[mercury]}
          houseLabel={houseLabelFor("mercury")} notes={[houseNoteFor("mercury")]}
        />
      )}
      {mars && (
        <PlanetDeepBlock
          icon="♂" title="火星｜你的行動力與衝突模式" subtitle="當你感到焦慮時的充電指南"
          sign={mars} accent="text-[#e07a5f]" text={MARS_SIGN_TEXTS[mars]}
          houseLabel={houseLabelFor("mars")} notes={[houseNoteFor("mars")]}
        />
      )}
      {jupiter && (
        <PlanetDeepBlock
          icon="♃" title="木星｜你的成長與幸運方向" subtitle="你越做越順的擴張方式"
          sign={jupiter} accent="text-[#dcc08d]" text={JUPITER_SIGN_TEXTS[jupiter]}
          houseLabel={houseLabelFor("jupiter")} notes={[houseNoteFor("jupiter")]}
        />
      )}
      {saturn && (
        <PlanetDeepBlock
          icon="♄" title="土星｜你的課題與責任感" subtitle="你需要慢慢練習成熟的地方"
          sign={saturn} accent="text-[#c9bce4]" text={SATURN_SIGN_TEXTS[saturn]}
          houseLabel={houseLabelFor("saturn")} notes={[houseNoteFor("saturn")]}
        />
      )}

      {(uranus || neptune || pluto) && (
        <article className="border-t border-[#c9a86a]/35 pt-4">
          <p className="text-sm tracking-[0.14em] text-[#c9bce4]">外行星特質參考</p>
          <h3 className="font-display mt-1 text-xl font-semibold text-[#f2ead8]">你的世代底色</h3>
          <div className="mt-3 space-y-3">
            {outerText.split("\n").filter(Boolean).map((p, i) => (
              <p key={i} className="text-base leading-8 text-[#f2ead8]/86">{p}</p>
            ))}
          </div>
        </article>
      )}
    </div>
  );
}

// ── 付費版五章（已購內容重排）──────────────────────────────────────────────────

/** 付費解鎖完成提示（精簡，不再是大卡片） */
function PaidUnlockBanner() {
  return (
    <p className="border-l-2 border-[#c9a86a]/60 pl-4 text-base leading-8 text-[#f2ead8]/84">
      <span className="font-semibold text-[#dcc08d]">✓ 已解鎖 NT$149 完整解析。</span>
      以下依章節慢慢讀：先看整張星盤合起來是個什麼樣的你，再一顆一顆深入。
    </p>
  );
}

/**
 * 已購付費內容依五章重排（內容全保留）：
 * 一 內在人格＝整合分析＋太陽/月亮/上升深度＋內在拉扯＋壓力反應精華
 * 二 感情與人際＝金星深度＋感情模式＋關係需求/溫柔邊界精華
 * 三 工作與生活＝職涯財富＋發力方向精華
 * 四 行星深度＝水星/火星/木星/土星/外行星（無星盤參數時誠實標示）
 * 五 給自己的提醒＝近期提醒＋靈魂課題＋宇宙提醒/建議
 */
function PaidChapters({ result }: { result: CalcResult }) {
  const planets = result.planets;
  const hasPlanets = !!(planets && planets.length > 0);
  const t = ASTRO_PROFILE_TEXTS[result.sunSign];
  const essence = buildEssenceCards(result, planets);
  const essenceByTitle = (title: string) => essence.find((c) => c.title === title);
  const pressure = essenceByTitle("你的壓力反應模式");
  const relationship = essenceByTitle("你的關係核心需求");
  const boundary = essenceByTitle("你需要練習的溫柔邊界");
  const direction = essenceByTitle("你最適合發力的方向");
  const mercury = planets ? planetSignOf(planets, "mercury") : null;
  const mars = planets ? planetSignOf(planets, "mars") : null;
  const integrationParas = buildIntegrationHeroParagraphs(
    result, mercury, mars, planetHouseOf(planets, "sun"), planetHouseOf(planets, "moon"),
  );

  return (
    <div className="space-y-10">
      <ChapterNav />

      <ChapterSection chapter={CHAPTERS[0]} intro="把核心個性、情緒需求與外在人設放在一起看，你會比較懂自己為什麼這樣。">
        <article>
          <h3 className="font-display text-xl font-semibold text-[#dcc08d]">把整張星盤合成一個你</h3>
          <div className="mt-3 space-y-3">
            {integrationParas.map((para, i) => (
              <p key={i} className="text-base leading-8 text-[#f2ead8]">{para}</p>
            ))}
          </div>
        </article>
        <CoreBodyArticles result={result} cores={["sun", "moon", "rising"]} />
        <IntegrationBlock title="你的內在拉扯" icon="◐" text={buildInnerTension(result)} />
        {pressure && <EssenceNote card={pressure} />}
      </ChapterSection>

      <ChapterSection chapter={CHAPTERS[1]} intro="你怎麼愛人、需要什麼樣的安全感，以及在關係裡容易卡住的地方。">
        <CoreBodyArticles result={result} cores={["venus"]} />
        <IntegrationBlock title="你的感情與吸引力模式" icon="♀" text={t.loveRelationshipText} />
        {relationship && <EssenceNote card={relationship} />}
        {boundary && <EssenceNote card={boundary} />}
      </ChapterSection>

      <ChapterSection chapter={CHAPTERS[2]} intro="適合你的做事方式、職涯與金錢傾向，以及最值得發力的方向。">
        <IntegrationBlock title="職涯天賦與財富傾向" icon="♄" text={t.careerWealthText} />
        {direction && <EssenceNote card={direction} />}
      </ChapterSection>

      <ChapterSection chapter={CHAPTERS[3]} intro="水星、火星、木星、土星與外行星，逐顆看你的思考、行動、成長與課題。">
        {hasPlanets ? (
          <PaidPlanetSections result={result} planets={planets} />
        ) : (
          <p className="border-l-2 border-[#c9a86a]/50 pl-4 text-base leading-8 text-[#f2ead8]/84">
            這份結果沒有完整的出生時間星盤參數（手動選擇或舊資料），無法精確判定各行星星座與宮位，
            因此這一章不硬湊內容；你的完整解析以四核心交叉與前後章節為主。
            想補上行星深度，請重新填寫出生時間與出生城市再產生一份。
          </p>
        )}
      </ChapterSection>

      <ChapterSection chapter={CHAPTERS[4]} intro="讀完前面，最後留幾句話給自己。">
        <IntegrationBlock title="近期能量提醒" icon="☽" text={t.yearlyFortuneText} />
        <IntegrationBlock title="靈魂課題與人生方向" icon="✦" text={t.soulLessonText} />
        <article className="border-t border-[#c9a86a]/35 pt-4">
          <h3 className="font-display text-lg font-semibold text-[#dcc08d]">給你的宇宙提醒</h3>
          <p className="mt-2 whitespace-pre-line text-base leading-8 text-[#f2ead8]/88">{t.whisper}</p>
          <p className="mt-3 whitespace-pre-line border-t border-[#c9a86a]/25 pt-3 text-base leading-8 text-[#f2ead8]/84">{t.advice}</p>
        </article>
      </ChapterSection>
    </div>
  );
}

/** 技術星盤參數（預設收合；專業參數，視覺權重低於解析本身） */
function CollapsibleChartTable({ planets }: { planets: PlanetPosition[] }) {
  if (!planets || planets.length === 0) return null;
  return (
    <details className="border-y border-[#c9a86a]/30 py-2">
      <summary className="flex min-h-[52px] cursor-pointer items-center justify-between gap-3 text-left">
        <span>
          <span className="font-display block text-lg font-semibold text-[#f2ead8]">詳細星盤參數（技術資料）</span>
          <span className="mt-0.5 block text-base leading-7 text-[#f2ead8]/76">
            星體、星座度數與 Whole Sign 整宮制落宮，需要時再展開。
          </span>
        </span>
        <span className="shrink-0 text-[#dcc08d]" aria-hidden="true">▾</span>
      </summary>
      <div className="pb-4">
        <FullChartTable planets={planets} embedded />
      </div>
    </details>
  );
}

// ── 免費版（未解鎖）短版解析 ─────────────────────────────────────────────────────
// 目標：免費版有「被說中」的完整感，但不給完整深度解讀；深度與延伸分析仍在解鎖區。

/** 取整句、限制字數：在 max 字內取到最後一個句末標點，否則截斷加 … */
function clampSentences(text: string, max: number): string {
  const clean = (text ?? "").trim();
  if (!clean) return "";
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const lastPunct = Math.max(slice.lastIndexOf("。"), slice.lastIndexOf("！"), slice.lastIndexOf("？"));
  return lastPunct >= Math.floor(max * 0.5) ? slice.slice(0, lastPunct + 1) : `${slice}…`;
}

/**
 * 三重星座輪廓（免費，120～180 字）：整合太陽 / 月亮 / 上升三重星座，
 * 說明「外在看起來如何、內心真正需要什麼、在人際與關係裡常出現的模式」。
 * 金星不在此整合中（金星為延伸參考）。
 */
function buildFreeOutline(result: CalcResult): string {
  const { sunSign, moonSign, risingSign } = result;
  const rise = risingSign ?? sunSign;
  const seg1 = `外在上，你給人的第一印象偏向${rise}——容易顯得${ZODIAC_TRAITS[rise].strengths.slice(0, 2).join("、")}，這是別人最先接收到的你，但未必等於你內心真正的需要。`;
  const seg2 = moonSign
    ? `往內看，你的月亮在${moonSign}，情緒需求偏向${ZODIAC_TRAITS[moonSign].strengths.slice(0, 2).join("與")}，壓力來時也容易${ZODIAC_TRAITS[moonSign].blindspots[0]}——這是你安頓自己的方式。`
    : `往內看，你比表面看起來更在意自己的節奏，需要用自己的方式安頓情緒。`;
  const seg3 = `而你的核心始終是${sunSign}，渴望活出${ZODIAC_TRAITS[sunSign].strengths[0]}的樣子。`
    + `在人際或關係裡，你常一邊想撐起${rise}的形象，一邊又希望對方接得住${moonSign ?? sunSign}的需要——這份落差，正是你最值得被理解的地方。`;
  return seg1 + seg2 + seg3;
}

/** 免費提醒（60～100 字）：具體、實用、有陪伴感，不玄 */
function buildFreeReminder(result: CalcResult): string {
  const focus = result.moonSign ?? result.venusSign ?? result.sunSign;
  return `近期可以先觀察：什麼樣的相處方式讓${focus}的你最放鬆、什麼又最耗電。把自己的需求說清楚，不用等到累積滿了才開口——關係的節奏，通常從一句老實話開始調整。`;
}

/**
 * 免費版五章：第一、二、五章給免費短解讀與提醒；
 * 第三、四章為解鎖內容，只標示解鎖後看得到什麼（依是否有星盤參數誠實調整）。
 */
function FreeResultSections({ result }: { result: CalcResult }) {
  const { sunSign, moonSign, risingSign, venusSign } = result;
  const hasPlanets = !!(result.planets && result.planets.length > 0);
  // 完整資料才會進到此畫面（isCompleteResult 守衛），月亮 / 上升 / 金星皆非空。
  const bodies: Record<CoreKey, { label: string; role: string; sign: ZodiacSign; accent: string; deep: string }> = {
    sun: { label: "太陽", role: "我的核心個性", sign: sunSign, accent: "text-[#dcc08d]", deep: ASTRO_PROFILE_TEXTS[sunSign].sunCoreText },
    moon: { label: "月亮", role: "藏在心裡的我", sign: moonSign as ZodiacSign, accent: "text-[#c9bce4]", deep: ASTRO_PROFILE_TEXTS[(moonSign ?? sunSign)].moonInnerText },
    rising: { label: "上升", role: "別人眼中的我", sign: risingSign as ZodiacSign, accent: "text-[#dcc08d]", deep: ASTRO_PROFILE_TEXTS[(risingSign ?? sunSign)].risingOuterText },
    venus: { label: "金星", role: "我愛人的方式", sign: venusSign as ZodiacSign, accent: "text-[#c9bce4]", deep: ASTRO_PROFILE_TEXTS[(venusSign ?? sunSign)].venusLoveText },
  };
  const shortArticle = (core: CoreKey) => {
    const b = bodies[core];
    return (
      <article key={core} className="border-t border-[#c9a86a]/25 pt-5">
        <p className="text-sm tracking-[0.14em] text-[#c9bce4]">{b.role}</p>
        <h3 className={`font-display mt-1 flex items-center gap-2 text-xl font-semibold ${b.accent}`}>
          <CoreGlyph core={core} className="h-6 w-6 shrink-0" />
          {b.label}在{b.sign}
        </h3>
        <p className="mt-2 text-base leading-7 text-[#c9bce4]">
          {ZODIAC_TRAITS[b.sign].strengths.slice(0, 3).join("・")}
        </p>
        <p className="mt-2 text-base leading-8 text-[#f2ead8]/86">{clampSentences(b.deep, 95)}</p>
      </article>
    );
  };

  return (
    <div className="space-y-10">
      <ChapterNav />

      <ChapterSection chapter={CHAPTERS[0]} intro="免費先看太陽、月亮與上升：你想成為的樣子、心裡真正需要的，和別人先看到的你。">
        {shortArticle("sun")}
        {shortArticle("moon")}
        {shortArticle("rising")}
        <article className="border-t border-[#c9a86a]/25 pt-5">
          <h3 className="font-display text-lg font-semibold text-[#f2ead8]">你的核心輪廓</h3>
          <p className="mt-2 text-base leading-8 text-[#f2ead8]/86">{buildFreeOutline(result)}</p>
        </article>
      </ChapterSection>

      <ChapterSection chapter={CHAPTERS[1]} intro="免費先看金星：你愛人的方式，和容易被什麼吸引。">
        {shortArticle("venus")}
        <LockedChapterNote text="解鎖後這一章會完整展開：金星深度解讀、你的感情模式、關係裡真正需要的安全感，以及容易卡住的人際盲點。" />
      </ChapterSection>

      <ChapterSection chapter={CHAPTERS[2]}>
        <LockedChapterNote text="解鎖後這一章會看：適合你的做事方式、職涯與金錢傾向，以及你最值得發力的方向。" />
      </ChapterSection>

      <ChapterSection chapter={CHAPTERS[3]}>
        {hasPlanets ? (
          <LockedChapterNote text="解鎖後這一章會逐顆看水星（溝通思考）、火星（行動衝突）、木星（成長方向）、土星（課題責任）與外行星世代底色，並附可收合的詳細星盤參數。" />
        ) : (
          <LockedChapterNote text="這份結果沒有完整的出生時間星盤參數，行星星座與宮位無法精確判定；解鎖內容會以四核心交叉與人生面向為主，不含行星參數表。" />
        )}
      </ChapterSection>

      <ChapterSection chapter={CHAPTERS[4]}>
        <p className="text-base leading-8 text-[#f2ead8]/86">{buildFreeReminder(result)}</p>
        <LockedChapterNote text="解鎖後這一章還有：近期能量提醒、靈魂課題與人生方向，和專屬於你的宇宙提醒。" />
      </ChapterSection>
    </div>
  );
}

// ── Unlock Gate ────────────────────────────────────────────────────────────────

function UnlockGate({
  result,
  unlockState,
  sessionId,
  isAdmin,
  onUnlocked,
  onPendingOrder,
  onStoreResult,
  onAdminTestUnlock,
  onDirectUnlock,
  onRestoreSaved,
}: {
  result: CalcResult;
  unlockState: UnlockState;
  sessionId: string | null;
  isAdmin: boolean;
  onUnlocked: (sid: string) => void;
  onPendingOrder: (order: string) => void;
  onStoreResult: (sid: string) => void;
  onAdminTestUnlock: () => void;
  onDirectUnlock: (sid: string, codeHash?: string) => void;
  onRestoreSaved: (saved: SavedAstroRecord) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [adminTestMsg, setAdminTestMsg] = useState("");
  const [email, setEmail] = useState("");
  const [paymentConsents, setPaymentConsents] = useState<PaidConsentFlags>(EMPTY_PAID_CONSENTS);
  const ecpayFormRef = useRef<HTMLFormElement>(null);
  // 補發序號
  const [reissueCode, setReissueCode] = useState("");
  const [reissueLoading, setReissueLoading] = useState(false);
  const [reissueError, setReissueError] = useState("");
  const [showReissue, setShowReissue] = useState(false);
  const [ecpayData, setEcpayData] = useState<{ actionUrl: string; params: Record<string, string> } | null>(null);

  // 綠界取消／返回（bfcache 還原）時重置，避免卡在「確認付款中…」且欄位 disabled
  useEffect(() => {
    const reset = () => { setLoading(false); setEcpayData(null); };
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      if (loading || ecpayData) trackEvent("payment_cancelled", "astro_profile");
      reset();
    };
    const onVisible = () => { if (document.visibilityState === "visible") reset(); };
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loading, ecpayData]);

  // Auto-submit ECPay form when params arrive
  useEffect(() => {
    if (ecpayData && ecpayFormRef.current) {
      trackEvent("ecpay_redirect", "astro_profile");
      ecpayFormRef.current.submit();
    }
  }, [ecpayData]);

  const handleUnlock = async () => {
    if (!arePaidConsentsAccepted(paymentConsents)) {
      setUnlockError("請先確認年齡、付款授權與數位內容提供規則後，再前往付款。");
      return;
    }

    setLoading(true);
    setUnlockError("");
    const sid = sessionId ?? generateSessionId();
    onStoreResult(sid);

    try {
      const res = await fetch("/api/astro-profile/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sid,
          buyerEmail: email.trim() || undefined,
          attribution: getAttributionPayload(),
          consents: {
            ...paymentConsents,
            consentVersion: PAID_CONSENT_VERSION,
            consentAcceptedAt: new Date().toISOString(),
            userAgent: navigator.userAgent,
            pagePath: window.location.pathname,
            tarotMode: "zodiac",
            amount: 149,
            currency: "TWD",
          },
        }),
      });
      const data = await readJsonResponse<{ ok: boolean; actionUrl?: string; params?: Record<string, string>; merchantTradeNo?: string; error?: string }>(res, { ok: false });

      if (!data.ok || !data.actionUrl || !data.params) {
        setUnlockError(data.error === "PAYMENT_NOT_CONFIGURED"
          ? "付款系統尚未設定，請聯繫客服。"
          : "建立訂單失敗，請稍後再試。");
        setLoading(false);
        return;
      }

      onUnlocked(sid);
      if (data.merchantTradeNo) onPendingOrder(data.merchantTradeNo);
      setEcpayData({ actionUrl: data.actionUrl, params: data.params });
    } catch {
      setUnlockError("網路錯誤，請稍後再試。");
      setLoading(false);
    }
  };

  const handleReissueUnlock = async () => {
    const code = reissueCode.trim().toUpperCase();
    if (!code) { setReissueError("請輸入補發序號。"); return; }
    if (!/^AP-[A-Z0-9]{8}$/.test(code)) {
      setReissueError("序號格式有誤，應為 AP- 開頭共 11 碼。");
      return;
    }
    setReissueLoading(true);
    setReissueError("");
    // 同一裝置曾用此序號解鎖：直接恢復本機已解鎖內容，不打後端、不重複兌換。
    const saved = loadAstroRecord();
    if (saved?.unlocked && saved.unlockCodeHash) {
      try {
        if ((await hashUnlockCode(code)) === saved.unlockCodeHash) {
          setReissueLoading(false);
          onRestoreSaved(saved);
          return;
        }
      } catch { /* 雜湊失敗就走正常驗證 */ }
    }
    const sid = `reissue-${code}`;
    onStoreResult(sid);
    try {
      const res = await fetch("/api/astro-profile/reissue-code/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, sessionId: sid }),
      });
      const data = await readJsonResponse<{ ok: boolean; error?: string }>(res, { ok: false });
      if (!data.ok) {
        const msgMap: Record<string, string> = {
          CODE_NOT_FOUND:   "序號不存在，請確認是否輸入正確。",
          CODE_ALREADY_USED: "此序號已使用過，無法在新的資料上重複兌換。若你曾在這台裝置解鎖，內容會自動恢復；若換了裝置或已清除瀏覽器紀錄，請聯繫客服協助回看。",
          CODE_EXPIRED:     "序號已過期，請聯繫客服重新補發。",
          INVALID_CODE_FORMAT: "序號格式有誤，應為 AP- 開頭共 11 碼。",
        };
        setReissueError(msgMap[data.error ?? ""] ?? "序號無效，請稍後再試。");
        setReissueLoading(false);
        return;
      }
      let codeHash: string | undefined;
      try { codeHash = await hashUnlockCode(code); } catch { /* 存不到雜湊仍可解鎖 */ }
      onDirectUnlock(sid, codeHash);
    } catch {
      setReissueError("網路錯誤，請稍後再試。");
      setReissueLoading(false);
    }
  };

  const isChecking = unlockState === "checking";
  const hasPlanets = !!(result.planets && result.planets.length > 0);
  // 免費 vs 付費對照：只列實際提供的內容；無星盤參數時行星章誠實標示不含。
  const compareRows: { label: string; free: string; paid: string }[] = [
    { label: "四核心小冊與短解讀", free: "✓ 現在就能看", paid: "✓ 完整深度解讀" },
    { label: "我的內在人格（四核心交叉整合、內在拉扯）", free: "短版輪廓", paid: "✓ 完整展開" },
    { label: "感情與人際（感情模式、安全感、人際盲點）", free: "金星短解讀", paid: "✓ 完整展開" },
    { label: "工作與生活（職涯、金錢傾向、發力方向）", free: "—", paid: "✓" },
    hasPlanets
      ? { label: "行星深度分析（水星／火星／木星／土星／外行星）", free: "—", paid: "✓ 附詳細星盤參數" }
      : { label: "行星深度分析", free: "—", paid: "無出生時間參數，不含此章" },
    { label: "給自己的提醒（近期提醒、靈魂課題、宇宙提醒）", free: "短提醒", paid: "✓ 完整版" },
    { label: "保存與分享（製作分享圖、LINE 收藏、寄送 Email）", free: "—", paid: "✓" },
  ];

  return (
    <section id="astro-unlock" aria-label="解鎖完整解析" data-analytics="paywall" className="scroll-mt-24 border-t-2 border-[#c9a86a]/60 pt-8">
      <p className="text-sm font-semibold tracking-[0.14em] text-[#dcc08d]">NT$149 解鎖完整版</p>
      <h2 className="font-display mt-2 text-2xl font-semibold text-[#f2ead8] sm:text-3xl">你的靈魂使用說明書</h2>
      <p className="mt-3 max-w-2xl text-base leading-8 text-[#f2ead8]/84">
        免費小冊讓你先認識四個核心；完整版把整張星盤合起來，依五章寫成一本只屬於你的說明書——
        怎麼想、怎麼愛、怎麼工作、壓力來時怎麼安頓自己。
      </p>

      <div className="mt-7 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* 免費 vs 付費對照 */}
        <div className="min-w-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[20rem] text-base">
              <thead>
                <tr className="border-b border-[#c9a86a]/40 text-left">
                  <th className="py-2.5 pr-3 font-semibold text-[#f2ead8]">內容</th>
                  <th className="whitespace-nowrap py-2.5 pr-3 font-semibold text-[#c9bce4]">免費</th>
                  <th className="whitespace-nowrap py-2.5 font-semibold text-[#dcc08d]">NT$149</th>
                </tr>
              </thead>
              <tbody>
                {compareRows.map((row) => (
                  <tr key={row.label} className="border-b border-[#c9a86a]/20 last:border-b-0">
                    <td className="py-3 pr-3 leading-7 text-[#f2ead8]/88">{row.label}</td>
                    <td className="whitespace-nowrap py-3 pr-3 leading-7 text-[#f2ead8]/76">{row.free}</td>
                    <td className="py-3 leading-7 text-[#f2ead8]">{row.paid}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!hasPlanets && (
            <p className="mt-4 text-base leading-8 text-[#f2ead8]/78">
              這份結果沒有完整的出生時間星盤參數，上升與宮位無法精確判定；解鎖內容以四核心交叉與人生面向為主。
            </p>
          )}
        </div>

        {/* 購買區：Email／法律同意／按鈕維持清楚可見 */}
        <div className="border-t border-[#c9a86a]/40 pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <p className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-semibold text-[#f2ead8]">NT$149</span>
            <span className="text-base text-[#f2ead8]/76">完整星盤人格解析</span>
          </p>

          <div className="mt-5">
            <label className="mb-2 block text-base text-[#f2ead8]/84">
              Email（選填，付款後可寄送解析）
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your@email.com"
              className="field-input"
            />
          </div>

          <p className="mt-4 text-base leading-7 text-[#f2ead8]/82">
            完整解析會保存在這台裝置的瀏覽器裡 30 天，重新整理可自動恢復；清除瀏覽器資料或更換裝置後，可能需要客服協助恢復（不需再次付費）。
            解鎖後建議用 LINE 收藏或寄送 Email 保存完整報告。
            客服信箱：<a href="mailto:ciut0000@gmail.com?subject=四核心完整解析恢復協助" className="underline underline-offset-4 hover:text-[#dcc08d]">ciut0000@gmail.com</a>
          </p>

          <PaymentConsentChecklist
            value={paymentConsents}
            onChange={setPaymentConsents}
            disabled={loading}
          />
          {!arePaidConsentsAccepted(paymentConsents) && (
            <p className="mt-2 text-base leading-7 text-[#f2ead8]/82">
              請先確認年齡、付款授權與數位內容提供規則後，再前往付款。
            </p>
          )}

          {unlockError && (
            <p className="mt-3 rounded-md border border-red-400/30 bg-red-400/10 px-3 py-2 text-base text-red-300">
              {unlockError}
            </p>
          )}

          {isChecking ? (
            <div className="mt-5 flex items-center justify-center gap-2 py-3 text-base text-[#f2ead8]/82">
              <span className="animate-pulse">✦</span>
              確認付款中，請稍候…若你取消了付款，幾秒後會自動恢復；已付款請勿重複付款。
              <span className="animate-pulse">✦</span>
            </div>
          ) : (
            <button
              onClick={handleUnlock}
              disabled={loading || !arePaidConsentsAccepted(paymentConsents)}
              className="btn-primary mt-5 w-full text-base disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "處理中…" : "解鎖完整星盤人格解析 NT$149"}
            </button>
          )}

          {isAdmin && !isChecking && (
            <div className="mt-5 border-t border-[#c9a86a]/25 pt-4">
              <p className="mb-2 text-sm tracking-[0.14em] text-[#f2ead8]/76">管理員專用</p>
              <button
                onClick={() => {
                  setAdminTestMsg("已啟用管理員測試解鎖，現在可以測試完整解析、限動圖、LINE 與 EMAIL。");
                  onAdminTestUnlock();
                }}
                className="min-h-[48px] w-full rounded-md border border-[#c9a86a]/25 bg-[#151b36] px-4 py-2.5 text-base font-medium text-[#f2ead8]/82 transition hover:text-[#f2ead8] active:scale-[0.98]"
              >
                管理員測試解鎖
              </button>
              {adminTestMsg && (
                <p className="mt-2 text-base text-[#f2ead8]/82">{adminTestMsg}</p>
              )}
            </div>
          )}

          {/* 補發序號兌換 */}
          {!isChecking && (
            <div className="mt-5 border-t border-[#c9a86a]/25 pt-2">
              <button
                type="button"
                onClick={() => { setShowReissue((v) => !v); setReissueError(""); }}
                className="flex min-h-[48px] w-full items-center justify-between text-base font-semibold text-[#f2ead8] transition hover:text-[#dcc08d]"
              >
                <span>已有補發序號？點此兌換</span>
                <span className={`text-sm transition-transform ${showReissue ? "rotate-180" : ""}`}>▼</span>
              </button>
              {showReissue && (
                <div className="mt-3 space-y-3">
                  <input
                    type="text"
                    value={reissueCode}
                    onChange={(e) => setReissueCode(e.target.value.toUpperCase())}
                    placeholder="AP-XXXXXXXX"
                    maxLength={11}
                    className="field-input font-mono tracking-[0.14em]"
                  />
                  {reissueError && (
                    <p className="rounded-md border border-red-400/30 bg-red-400/10 px-3 py-2 text-base leading-7 text-red-300">
                      {reissueError}{" "}
                      <a href="mailto:ciut0000@gmail.com?subject=四核心完整解析恢復協助&body=請提供：訂單編號（或付款時間與金額）、付款時填寫的 Email、序號後四碼（請勿寄完整序號）。" className="underline underline-offset-4 hover:text-red-200">
                        寫信給客服 ciut0000@gmail.com
                      </a>
                    </p>
                  )}
                  <button
                    onClick={() => void handleReissueUnlock()}
                    disabled={reissueLoading}
                    className="min-h-[52px] w-full rounded-md border border-[#c9a86a]/40 bg-[#151b36] px-4 py-3 text-base font-semibold text-[#dcc08d] transition active:scale-[0.98] disabled:opacity-60"
                  >
                    {reissueLoading ? "驗證中…" : "兌換序號解鎖"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Hidden ECPay form */}
      {ecpayData && (
        <form
          ref={ecpayFormRef}
          method="POST"
          action={ecpayData.actionUrl}
          style={{ display: "none" }}
          aria-hidden="true"
        >
          {Object.entries(ecpayData.params).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
        </form>
      )}
    </section>
  );
}

// ── Post-unlock Action Buttons ─────────────────────────────────────────────────

function PostUnlockActions({
  result,
  sunTexts,
  lineLoginNotice,
  onLineLoginNoticeDismiss,
}: {
  result: CalcResult;
  sunTexts: AstroProfileText;
  lineLoginNotice: "success" | "failed" | null;
  onLineLoginNoticeDismiss: () => void;
}) {
  const { sunSign, moonSign, risingSign, venusSign } = result;
  const [shareOpen, setShareOpen] = useState(false);
  // LINE claim-code flow
  const [lineLoading, setLineLoading] = useState(false);
  const [lineClaimCode, setLineClaimCode] = useState("");
  const [lineClaimError, setLineClaimError] = useState("");
  const [lineClaimCopied, setLineClaimCopied] = useState(false);
  const [showEmailPanel, setShowEmailPanel] = useState(false);
  const [emailAddr, setEmailAddr] = useState("");
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailMsg, setEmailMsg] = useState("");

  const siteUrl = typeof window !== "undefined" ? window.location.origin : "";

  // 「我的星座人格」收藏小卡：與完整報告獨立，不放出生資料/Email/完整報告
  const traitOf = (sign: ZodiacSign | null) =>
    sign ? ZODIAC_TRAITS[sign].strengths.slice(0, 2).join("、") : undefined;
  const generateShareCard = (template: Parameters<typeof generateAstroShareImage>[0]["template"]) =>
    generateAstroShareImage({
      template,
      cores: [
        { label: "太陽", subtitle: "我的核心個性", sign: sunSign, symbol: ZODIAC_SYMBOLS[sunSign], trait: traitOf(sunSign) },
        { label: "月亮", subtitle: "藏在心裡的我", sign: moonSign, symbol: moonSign ? ZODIAC_SYMBOLS[moonSign] : "☽", trait: traitOf(moonSign) },
        { label: "上升", subtitle: "別人眼中的我", sign: risingSign, symbol: risingSign ? ZODIAC_SYMBOLS[risingSign] : "↑", trait: traitOf(risingSign) },
        { label: "金星", subtitle: "我愛人的方式", sign: venusSign, symbol: venusSign ? ZODIAC_SYMBOLS[venusSign] : "♀", trait: traitOf(venusSign) },
      ],
      summary: sunTexts.shortSummary || sunTexts.overallSummary || sunTexts.whisper || "",
      siteUrl: typeof window !== "undefined" ? window.location.origin : "https://universe-whisper.vercel.app",
    });

  const LINE_OA_ID = process.env.NEXT_PUBLIC_LINE_OA_ID ?? "453gfmok";
  // LINE App deep link — 手機/桌機已安裝 LINE 時直接喚起 App（不跳 QR Code 頁）
  const LINE_DEEP_LINK = `line://ti/p/@${LINE_OA_ID}`;
  // Web fallback — 未安裝 LINE 或無法喚起 App 時的加好友頁
  const LINE_OA_URL = `https://line.me/R/ti/p/%40${LINE_OA_ID}`;

  // 主要按鈕：優先用 line:// deep link 直接開 LINE App，避免桌機瀏覽器跳 QR Code 頁
  const handleOpenLineApp = () => {
    if (typeof window !== "undefined") {
      window.location.href = LINE_DEEP_LINK;
    }
  };

  const handleGenerateLineClaim = async () => {
    if (lineLoading) return;
    setLineLoading(true);
    setLineClaimError("");
    setLineClaimCode("");
    setLineClaimCopied(false);
    try {
      const res = await fetch("/api/astro-profile/line-claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sunSign,
          moonSign: moonSign ?? null,
          risingSign: risingSign ?? null,
          venusSign: venusSign ?? null,
          overallSummary: sunTexts.overallSummary,
          sunCoreText: sunTexts.sunCoreText,
          moonInnerText: moonSign ? ASTRO_PROFILE_TEXTS[moonSign].moonInnerText : null,
          risingOuterText: risingSign ? ASTRO_PROFILE_TEXTS[risingSign].risingOuterText : null,
          venusLoveText: venusSign ? ASTRO_PROFILE_TEXTS[venusSign].venusLoveText : null,
          whisper: sunTexts.whisper,
          advice: sunTexts.advice,
          shortSummary: sunTexts.shortSummary,
          careerWealthText: sunTexts.careerWealthText,
          loveRelationshipText: sunTexts.loveRelationshipText,
          yearlyFortuneText: sunTexts.yearlyFortuneText,
          soulLessonText: sunTexts.soulLessonText,
        }),
      });
      const data = await readJsonResponse<{ ok: boolean; claimCode?: string; error?: string }>(res, { ok: false });
      if (!res.ok || !data.ok || !data.claimCode) {
        throw new Error(data.error ?? "無法產生查詢碼，請稍後再試。");
      }
      setLineClaimCode(data.claimCode);
      // 儀表化：成功產生 LINE 查詢碼（傳送到 LINE）。best-effort。
      trackTripleZodiac("triple_zodiac_line_sent", { isPaid: true });
    } catch (err) {
      setLineClaimError(err instanceof Error ? err.message : "無法產生查詢碼，請稍後再試。");
    } finally {
      setLineLoading(false);
    }
  };

  const handleCopyLineClaim = async () => {
    if (!lineClaimCode) return;
    try {
      await navigator.clipboard.writeText(lineClaimCode);
      setLineClaimCopied(true);
      setTimeout(() => setLineClaimCopied(false), 2500);
    } catch {
      // fallback: select text
    }
  };

  const handleSendEmail = async () => {
    if (!emailAddr.trim()) { setEmailMsg("請輸入 Email。"); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddr)) { setEmailMsg("Email 格式有誤。"); return; }

    setEmailLoading(true);
    setEmailMsg("");
    // 完整星盤深度內容（與網頁付費版同步）：僅自動模式（有 planets）時可取得各行星星座。
    const planets = result.planets ?? null;
    const hasPlanets = !!(planets && planets.length > 0);
    const mercurySign = planets ? planetSignOf(planets, "mercury") : null;
    const marsSign    = planets ? planetSignOf(planets, "mars")    : null;
    const jupiterSign = planets ? planetSignOf(planets, "jupiter") : null;
    const saturnSign  = planets ? planetSignOf(planets, "saturn")  : null;
    const uranusSign  = planets ? planetSignOf(planets, "uranus")  : null;
    const neptuneSign = planets ? planetSignOf(planets, "neptune") : null;
    const plutoSign   = planets ? planetSignOf(planets, "pluto")   : null;
    try {
      const res = await fetch("/api/astro-profile/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailAddr.trim(),
          sunSign,
          moonSign: moonSign ?? null,
          risingSign: risingSign ?? null,
          venusSign: venusSign ?? null,
          overallSummary: sunTexts.overallSummary,
          sunCoreText: sunTexts.sunCoreText,
          moonInnerText: moonSign ? ASTRO_PROFILE_TEXTS[moonSign].moonInnerText : undefined,
          risingOuterText: risingSign ? ASTRO_PROFILE_TEXTS[risingSign].risingOuterText : undefined,
          venusLoveText: venusSign ? ASTRO_PROFILE_TEXTS[venusSign].venusLoveText : undefined,
          whisper: sunTexts.whisper,
          advice: sunTexts.advice,
          careerWealthText: sunTexts.careerWealthText,
          loveRelationshipText: sunTexts.loveRelationshipText,
          yearlyFortuneText: sunTexts.yearlyFortuneText,
          soulLessonText: sunTexts.soulLessonText,
          // ── 完整星盤資料表（舊資料 / 手動模式無 planets → null，Email 端隱藏）──
          planets: hasPlanets
            ? planets!.map((p) => ({ key: p.key, label: p.label, degreeText: p.degreeText, houseText: p.houseText }))
            : null,
          // ── 付費深度星體區塊（同步網頁完整版）──
          mercurySign, marsSign, jupiterSign, saturnSign,
          mercuryText: mercurySign ? MERCURY_SIGN_TEXTS[mercurySign] : null,
          marsText:    marsSign    ? MARS_SIGN_TEXTS[marsSign]       : null,
          jupiterText: jupiterSign ? JUPITER_SIGN_TEXTS[jupiterSign] : null,
          saturnText:  saturnSign  ? SATURN_SIGN_TEXTS[saturnSign]   : null,
          outerPlanetText: (uranusSign || neptuneSign || plutoSign)
            ? buildOuterPlanetText(uranusSign, neptuneSign, plutoSign)
            : null,
          // 主打整合分析（手動模式無水星/火星時仍可用核心四星體生成）
          fullChartIntegrationText: buildFullChartIntegration(result, mercurySign, marsSign),
          // 付費限定生活化精華卡（與網頁付費版同步）
          essenceCards: buildEssenceCards(result, planets ?? undefined).map((c) => ({ icon: c.icon, title: c.title, body: c.body })),
          // 人生面向延伸：內在拉扯（網頁 LifeAreasSection 同款）
          innerTensionText: buildInnerTension(result),
          siteUrl,
        }),
      });
      const data = await readJsonResponse<{ ok: boolean; error?: string }>(res, { ok: false });
      if (data.ok) {
        setEmailMsg("✦ Email 已寄出，請查收。");
        setShowEmailPanel(false);
        setEmailAddr("");
        // 儀表化：Email 寄送成功。best-effort，不影響寄送流程。
        trackTripleZodiac("triple_zodiac_email_sent", { isPaid: true });
      } else {
        setEmailMsg(data.error === "EMAIL_NOT_CONFIGURED" ? "Email 系統尚未設定，請聯繫客服。" : "寄送失敗，請稍後再試。");
      }
    } catch {
      setEmailMsg("網路錯誤，請稍後再試。");
    } finally {
      setEmailLoading(false);
    }
  };

  return (
    <section aria-label="分享與收藏" className="border-t-2 border-[#c9a86a]/60 pt-8">
      <p className="text-sm font-semibold tracking-[0.14em] text-[#dcc08d]">分享與收藏</p>
      <h2 className="font-display mt-2 text-2xl font-semibold text-[#f2ead8]">把這本小冊留下來</h2>
      <p className="mt-2 max-w-2xl text-base leading-8 text-[#f2ead8]/80">
        分享圖只放四核心星座與一句人格摘要，不含出生資料與完整報告；
        LINE 收藏則把完整解析傳到官方帳號，之後隨時回來查。
      </p>

      <ShareImageModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="製作分享圖"
        filename={`我的星座人格_${sunSign}.png`}
        note="分享圖只放四核心星座與一句人格摘要，不會放出生資料、Email 或完整報告。"
        generate={generateShareCard}
        onGenerated={() => trackTripleZodiac("triple_zodiac_story_downloaded", { isPaid: true })}
      />

      {lineLoginNotice && (
        <p className="mt-5 flex items-center justify-between gap-3 border-l-2 border-[#06C755]/60 pl-4 text-base leading-7 text-[#f2ead8]/88" role="status">
          <span>
            {lineLoginNotice === "success"
              ? "LINE 登入成功，現在可以按「LINE 收藏」把完整解析傳到官方帳號。"
              : "LINE 登入未完成；你仍可按「LINE 收藏」產生查詢碼，或先製作分享圖。"}
          </span>
          <button
            type="button"
            onClick={onLineLoginNoticeDismiss}
            aria-label="關閉 LINE 登入提示"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center text-[#f2ead8]/76 transition hover:text-[#f2ead8]"
          >
            ✕
          </button>
        </p>
      )}

      {/* 主要入口只有兩個：製作分享圖／LINE 收藏 */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="btn-primary flex min-h-[52px] w-full items-center justify-center px-4 py-3 text-base"
          >
            製作分享圖
          </button>
          <p className="mt-1.5 text-center text-sm leading-5 text-[#f2ead8]/82">
            四核心小卡 ｜ 適合限動分享，可原生分享、儲存或下載
          </p>
        </div>
        <div>
          <button
            type="button"
            onClick={() => void handleGenerateLineClaim()}
            disabled={lineLoading}
            className="flex min-h-[52px] w-full items-center justify-center rounded-md border border-[#06C755]/50 bg-[#06C755]/10 px-4 py-3 text-base font-semibold text-[#06C755] transition hover:bg-[#06C755]/20 active:scale-[0.98] disabled:opacity-60"
          >
            {lineLoading ? "產生查詢碼中…" : "LINE 收藏"}
          </button>
          <p className="mt-1.5 text-center text-sm leading-5 text-[#f2ead8]/82">
            傳送到 LINE 官方帳號 ｜ 之後輸入查詢碼即可回看完整解析
          </p>
        </div>
      </div>

      {lineClaimError && (
        <p className="mt-3 text-base text-red-300" role="alert">{lineClaimError}</p>
      )}

      {lineClaimCode && (
        <div className="mt-5 border-l-2 border-[#06C755]/50 pl-4">
          <p className="text-base text-[#f2ead8]/84">你的四核心星座查詢碼：</p>
          <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-[#06C755]">
            {lineClaimCode}
          </p>
          <p className="mt-1.5 text-base leading-7 text-[#f2ead8]/84">
            請到 LINE 官方帳號輸入這組代碼，即可取得你的完整星盤人格解析。代碼 1 小時內有效。
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:max-w-md">
            <button
              type="button"
              onClick={() => void handleCopyLineClaim()}
              className="min-h-[48px] flex-1 rounded-md border border-[#06C755]/40 bg-[#06C755]/15 px-4 py-2.5 text-base font-semibold text-[#06C755] transition hover:bg-[#06C755]/25 active:scale-[0.98]"
            >
              {lineClaimCopied ? "已複製！" : "複製代碼"}
            </button>
            <button
              type="button"
              onClick={handleOpenLineApp}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-md border border-[#06C755]/40 bg-[#06C755]/10 px-4 py-2.5 text-center text-base font-semibold text-[#06C755] transition hover:bg-[#06C755]/20 active:scale-[0.98]"
            >
              開啟 LINE 官方帳號
            </button>
          </div>
          <p className="mt-2.5 text-sm leading-6 text-[#f2ead8]/82">
            若無法開啟 LINE，請
            <a
              href={LINE_OA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 underline underline-offset-2 hover:text-[#f2ead8]"
            >
              點此前往 @{LINE_OA_ID}
            </a>
            <button
              type="button"
              onClick={() => { setLineClaimCode(""); setLineClaimError(""); setLineClaimCopied(false); }}
              className="ml-3 underline underline-offset-2 hover:text-[#f2ead8]"
            >
              重新產生代碼
            </button>
          </p>
        </div>
      )}

      {/* 其他方式收納於「更多分享」，不與主要入口並列 */}
      <details className="mt-6 border-y border-[#c9a86a]/30">
        <summary className="flex min-h-[52px] cursor-pointer items-center justify-between text-base font-medium text-[#f2ead8]/88">
          更多分享
          <span className="text-[#dcc08d]" aria-hidden="true">▾</span>
        </summary>
        <div className="pb-5">
          {!showEmailPanel ? (
            <div className="sm:max-w-md">
              <button
                type="button"
                onClick={() => setShowEmailPanel(true)}
                className="btn-ghost flex min-h-[52px] w-full items-center justify-center px-4 py-3 text-base"
              >
                寄送完整解析到 Email
              </button>
              <p className="mt-1.5 text-center text-sm leading-5 text-[#f2ead8]/82">
                完整版 ｜ 寄送完整報告，建議保存
              </p>
            </div>
          ) : (
            <div className="space-y-3 sm:max-w-md">
              <label className="block text-base text-[#f2ead8]/84" htmlFor="astro-share-email">
                收件 Email
              </label>
              <input
                id="astro-share-email"
                type="email"
                value={emailAddr}
                onChange={(e) => setEmailAddr(e.target.value)}
                placeholder="your@email.com"
                className="field-input"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleSendEmail()}
                  disabled={emailLoading}
                  className="btn-ghost min-h-[48px] flex-1 px-4 py-2.5 text-base disabled:opacity-60"
                >
                  {emailLoading ? "寄送中…" : "寄送 Email"}
                </button>
                <button
                  type="button"
                  onClick={() => { setShowEmailPanel(false); setEmailMsg(""); }}
                  className="min-h-[48px] rounded-md border border-[#c9a86a]/25 px-4 py-2.5 text-base text-[#f2ead8]/86 transition hover:text-[#f2ead8]"
                >
                  取消
                </button>
              </div>
              {emailMsg && (
                <p className={`text-base ${emailMsg.startsWith("✦") ? "text-[#c9bce4]" : "text-red-300"}`} role="status">
                  {emailMsg}
                </p>
              )}
            </div>
          )}
        </div>
      </details>
      {emailMsg && !showEmailPanel && (
        <p className={`mt-3 text-base ${emailMsg.startsWith("✦") ? "text-[#c9bce4]" : "text-red-300"}`} role="status">
          {emailMsg}
        </p>
      )}
    </section>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

// ── Custom dropdown (CosmicSelect) ────────────────────────────────────────────

function BirthDateSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const parsed = useMemo(() => parseBirthDate(value), [value]);
  const [year, setYear] = useState(parsed.year);
  const [month, setMonth] = useState(parsed.month);
  const [day, setDay] = useState(parsed.day);

  useEffect(() => {
    // 延後到 microtask 同步年月日，避免在 effect body 內同步 setState（行為不變）
    queueMicrotask(() => {
      setYear(parsed.year);
      setMonth(parsed.month);
      setDay(parsed.day);
    });
  }, [parsed.year, parsed.month, parsed.day]);

  const dayOptions = useMemo(() => {
    const count = daysInMonth(year, month);
    return Array.from({ length: count }, (_, i) => String(i + 1));
  }, [year, month]);

  const updateDate = useCallback((nextYear: string, nextMonth: string, nextDay: string) => {
    const maxDay = daysInMonth(nextYear, nextMonth);
    const adjustedDay = nextDay && Number(nextDay) > maxDay ? String(maxDay) : nextDay;

    setYear(nextYear);
    setMonth(nextMonth);
    setDay(adjustedDay);

    if (nextYear && nextMonth && adjustedDay) {
      onChange(`${nextYear}-${padDatePart(nextMonth)}-${padDatePart(adjustedDay)}`);
      return;
    }

    onChange("");
  }, [onChange]);

  return (
    <div className="flex flex-wrap gap-2">
      <BirthDatePartSelect
        ariaLabel="出生年"
        value={year}
        onChange={(nextYear) => updateDate(nextYear, month, day)}
        placeholder="年"
        options={BIRTH_YEARS}
        className="min-w-[6.5rem] flex-[1.15]"
      />
      <BirthDatePartSelect
        ariaLabel="出生月"
        value={month}
        onChange={(nextMonth) => updateDate(year, nextMonth, day)}
        placeholder="月"
        options={BIRTH_MONTHS}
        className="min-w-[4.75rem] flex-1"
      />
      <BirthDatePartSelect
        ariaLabel="出生日"
        value={day}
        onChange={(nextDay) => updateDate(year, month, nextDay)}
        placeholder="日"
        options={dayOptions}
        className="min-w-[4.75rem] flex-1"
      />
    </div>
  );
}

// 出生時間：自訂的小時 / 分鐘兩個下拉（沿用 BirthDatePartSelect 的原生 select），
// 桌機與手機共用同一套，避免手機跳出原生圓盤時間選擇器。組合後仍輸出 "HH:mm"。
function BirthTimeSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const parsed = useMemo(() => parseBirthTime(value), [value]);
  const [hour, setHour] = useState(parsed.hour);
  const [minute, setMinute] = useState(parsed.minute);

  useEffect(() => {
    // 延後到 microtask 同步小時 / 分鐘，避免在 effect body 內同步 setState（與日期選擇器一致）
    queueMicrotask(() => {
      setHour(parsed.hour);
      setMinute(parsed.minute);
    });
  }, [parsed.hour, parsed.minute]);

  const updateTime = useCallback((nextHour: string, nextMinute: string) => {
    setHour(nextHour);
    setMinute(nextMinute);
    // 小時或分鐘任一未選，視為尚未填寫，輸出空字串（不送出半套時間，避免 NaN）。
    if (nextHour && nextMinute) {
      onChange(`${nextHour}:${nextMinute}`);
      return;
    }
    onChange("");
  }, [onChange]);

  return (
    <div className="flex flex-wrap items-stretch gap-2">
      <BirthDatePartSelect
        ariaLabel="出生小時"
        value={hour}
        onChange={(nextHour) => updateTime(nextHour, minute)}
        placeholder="請選擇小時"
        options={BIRTH_HOURS}
        className="min-w-[7rem] flex-1"
      />
      <BirthDatePartSelect
        ariaLabel="出生分鐘"
        value={minute}
        onChange={(nextMinute) => updateTime(hour, nextMinute)}
        placeholder="請選擇分鐘"
        options={BIRTH_MINUTES}
        className="min-w-[7rem] flex-1"
      />
    </div>
  );
}

function BirthDatePartSelect({
  value,
  onChange,
  placeholder,
  options,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: string[];
  ariaLabel: string;
  className?: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={[
        "min-h-[52px] rounded-md border border-[#c9a86a]/45 bg-[#0d1226] px-3 py-3 text-base outline-none transition",
        "focus:border-[#dcc08d] focus:ring-2 focus:ring-[#c9a86a]/30",
        value ? "text-[#f2ead8]" : "text-[#f2ead8]/62",
        className ?? "",
      ].join(" ")}
    >
      <option value="">{placeholder}</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

function CosmicSelect({
  options, value, onChange, placeholder,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const isDefault = value === placeholder || value === options[0];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={[
          "flex min-h-[52px] w-full items-center justify-between rounded-md border bg-[#0d1226] px-4 py-3 text-base transition",
          open ? "border-[#dcc08d] ring-2 ring-[#c9a86a]/30" : "border-[#c9a86a]/45 hover:border-[#c9a86a]/70",
          isDefault ? "text-[#f2ead8]/62" : "text-[#f2ead8]",
        ].join(" ")}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span>{value || placeholder}</span>
        <svg
          className={`h-4 w-4 shrink-0 text-[#f2ead8]/82 transition-transform ${open ? "rotate-180" : ""}`}
          viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"
        >
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-64 overflow-y-auto rounded-md border border-[#c9a86a]/45 bg-[#10162e] py-1 shadow-[0_12px_32px_rgba(3,5,16,0.5)]"
        >
          {options.map((opt) => (
            <li
              key={opt}
              role="option"
              aria-selected={opt === value}
              onClick={() => { onChange(opt); setOpen(false); }}
              className={[
                "flex min-h-[44px] cursor-pointer items-center px-4 py-2.5 text-base transition",
                opt === value ? "bg-[#c3a468] font-semibold text-[#241d33]" : "text-[#f2ead8]/88 hover:bg-[#1a2040] hover:text-[#f2ead8]",
              ].join(" ")}
            >
              {opt}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Zodiac select ──────────────────────────────────────────────────────────────

function ZodiacSelect({
  value, onChange, placeholder,
}: {
  value: ZodiacSign | "";
  onChange: (v: ZodiacSign | "") => void;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const displayLabel = value ? `${ZODIAC_SYMBOLS[value]} ${value}` : placeholder;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={[
          "flex min-h-[52px] w-full items-center justify-between rounded-md border bg-[#0d1226] px-4 py-3 text-base transition",
          open ? "border-[#dcc08d] ring-2 ring-[#c9a86a]/30" : "border-[#c9a86a]/45 hover:border-[#c9a86a]/70",
          !value ? "text-[#f2ead8]/62" : "text-[#f2ead8]",
        ].join(" ")}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span>{displayLabel}</span>
        <svg
          className={`h-4 w-4 shrink-0 text-[#f2ead8]/82 transition-transform ${open ? "rotate-180" : ""}`}
          viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"
        >
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-64 overflow-y-auto rounded-md border border-[#c9a86a]/45 bg-[#10162e] py-1 shadow-[0_12px_32px_rgba(3,5,16,0.5)]"
        >
          <li
            role="option"
            aria-selected={value === ""}
            onClick={() => { onChange(""); setOpen(false); }}
            className={[
              "flex min-h-[44px] cursor-pointer items-center px-4 py-2.5 text-base transition",
              value === "" ? "bg-[#151b36] text-[#f2ead8]" : "text-[#f2ead8]/82 hover:bg-[#151b36] hover:text-[#f2ead8]",
            ].join(" ")}
          >
            {placeholder}
          </li>
          {ALL_ZODIAC_OPTIONS.map((sign) => (
            <li
              key={sign}
              role="option"
              aria-selected={sign === value}
              onClick={() => { onChange(sign); setOpen(false); }}
              className={[
                "flex min-h-[44px] cursor-pointer items-center px-4 py-2.5 text-base transition",
                sign === value ? "bg-[#c3a468] font-semibold text-[#241d33]" : "text-[#f2ead8]/88 hover:bg-[#1a2040] hover:text-[#f2ead8]",
              ].join(" ")}
            >
              {ZODIAC_SYMBOLS[sign]} {sign}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
