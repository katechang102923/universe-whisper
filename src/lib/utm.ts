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
const UTM_LOCAL_KEY = "uw_utm_params_local";
const UTM_LOCAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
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

function pickUtm(parsed: Record<string, unknown>): UtmParams {
  const params: UtmParams = {};
  for (const name of UTM_PARAM_NAMES) {
    const value = typeof parsed[name] === "string" ? cleanUtmValue(parsed[name]) : "";
    if (value) params[name] = value;
  }
  return params;
}

/**
 * 讀取已保存的 UTM：sessionStorage 優先；無值時退回 localStorage 備援
 * （跳轉綠界後返回、新分頁開啟時 sessionStorage 可能遺失，7 天內仍可歸因）。
 */
export function readStoredUtmParams(): UtmParams {
  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
    if (raw) {
      const params = pickUtm(JSON.parse(raw) as Record<string, unknown>);
      if (Object.keys(params).length) return params;
    }
  } catch { /* 繼續嘗試 localStorage */ }
  try {
    const rawLocal = window.localStorage.getItem(UTM_LOCAL_KEY);
    if (!rawLocal) return {};
    const parsed = JSON.parse(rawLocal) as Record<string, unknown>;
    const capturedAt = typeof parsed.capturedAt === "number" ? parsed.capturedAt : 0;
    if (!capturedAt || Date.now() - capturedAt > UTM_LOCAL_TTL_MS) return {};
    return pickUtm(parsed);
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
      try {
        window.localStorage.setItem(
          UTM_LOCAL_KEY,
          JSON.stringify({ ...fromUrl, capturedAt: Date.now() }),
        );
      } catch { /* localStorage 不可用時僅 session 歸因 */ }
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
