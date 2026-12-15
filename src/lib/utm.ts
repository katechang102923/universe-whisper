"use client";

/**
 * UTM 參數保存與分析 URL 清理（社群流量歸因）。
 *
 * 規則：
 * - 只保留 utm_source / utm_medium / utm_campaign / utm_content 四參數，
 *   各截斷 64 字；其餘 query/hash 一律移除（網址可能帶 ?code= 通行碼等
 *   私人參數，不得記錄）。
 * - 進站時若 URL 帶 UTM，存入 sessionStorage；之後站內換頁（query 消失）
 *   的漏斗事件仍能帶同一組 UTM 歸因到該篇貼文。
 */

export const UTM_PARAM_NAMES = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
] as const;

export type UtmParamName = (typeof UTM_PARAM_NAMES)[number];
export type UtmParams = Partial<Record<UtmParamName, string>>;

const UTM_STORAGE_KEY = "uw_utm_params";
const MAX_UTM_LENGTH = 64;

function cleanUtmValue(value: string | null): string {
  return (value ?? "").trim().slice(0, MAX_UTM_LENGTH);
}

/** 從任意 URL 字串解析四個 UTM 參數（空值不放入）。 */
export function parseUtmParams(rawUrl: string): UtmParams {
  const params: UtmParams = {};
  if (!rawUrl) return params;
  try {
    const url = new URL(rawUrl);
    for (const name of UTM_PARAM_NAMES) {
      const value = cleanUtmValue(url.searchParams.get(name));
      if (value) params[name] = value;
    }
  } catch {
    // 非合法 URL 時回傳空物件
  }
  return params;
}

/** 讀取本 session 已保存的 UTM（進站時 captureUtmParams 寫入）。 */
export function readStoredUtmParams(): UtmParams {
  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const params: UtmParams = {};
    for (const name of UTM_PARAM_NAMES) {
      const value = typeof parsed[name] === "string" ? cleanUtmValue(parsed[name]) : "";
      if (value) params[name] = value;
    }
    return params;
  } catch {
    return {};
  }
}

/**
 * 進站/換頁時呼叫：URL 帶 UTM 就保存（覆蓋舊值，代表新的社群導入）。
 * 回傳目前有效的 UTM（URL 優先，否則已保存的）。
 */
export function captureUtmParams(): UtmParams {
  try {
    const fromUrl = parseUtmParams(window.location.href);
    if (Object.keys(fromUrl).length > 0) {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(fromUrl));
      return fromUrl;
    }
  } catch {
    // sessionStorage 不可用時忽略，歸因退回僅 landing page
  }
  return readStoredUtmParams();
}

/**
 * 分析用 URL：去掉所有 query/hash，只保留四個 UTM 參數。
 * mergeStored=true 時，URL 本身缺的 UTM 參數以 session 保存值補上
 * （站內換頁後 query 消失，漏斗事件仍可歸因）。
 * referrer 等外部 URL 應傳 mergeStored=false，避免把本站 UTM 誤植到來源。
 */
export function sanitizedAnalyticsUrl(raw: string, mergeStored = true): string {
  if (!raw) return "";
  try {
    const url = new URL(raw);
    const fromUrl = parseUtmParams(raw);
    const stored = mergeStored ? readStoredUtmParams() : {};
    const merged: UtmParams = { ...stored, ...fromUrl };
    url.search = "";
    for (const name of UTM_PARAM_NAMES) {
      const value = merged[name];
      if (value) url.searchParams.set(name, value);
    }
    url.hash = "";
    return url.toString();
  } catch {
    return "";
  }
}

/** 目前頁面的分析 URL（含已保存 UTM，供漏斗事件統一附帶）。 */
export function currentAnalyticsUrl(): string {
  try {
    return sanitizedAnalyticsUrl(window.location.href);
  } catch {
    return "";
  }
}
