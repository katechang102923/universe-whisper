# 唯讀營運數據 API

供已授權自動化任務（每日營運回報等）取得營運摘要，不需登入後台截圖。
統計定義與管理後台 `/api/admin/stats` 完全相同（共用 `computeRawStats` 原始事件彙整）。

## 端點

```
GET /api/ops/summary?range=today
Authorization: Bearer <OPS_READONLY_TOKEN>
```

### 參數

| 參數 | 說明 |
|---|---|
| `range` | `today`（預設）/ `yesterday` / `7d` / `14d` / `30d`，皆為台灣時間（Asia/Taipei），含今天往回算 |
| `from`、`to` | 自訂日期 `YYYY-MM-DD`（台灣日期），與 `range` 擇一；單次最多 31 天 |
| `includeTest` | `1` 時包含 QA/管理員測試資料；預設排除 |

### 回應（彙總數字，無個資）

- `totals`：不重複訪客（各日去重加總）、pageViews、免費抽牌完成、單張/三張、
  四核心查詢與免費完成、付費點擊、綠界結帳啟動、成功付款、成功交付、實際營收、
  各階段轉換率
- `platforms`：各來源平台（Threads/Instagram/Facebook/LINE/Google搜尋/其他搜尋引擎/
  其他網站推薦/直接進站/未知來源）的訪客、造訪、抽牌、四核心、付費點擊、結帳、
  訂單、交付、營收與轉換率
- `posts`：各 UTM 貼文明細（utm 四參數、歸因層級 post/platform、發布時間、
  導入訪客、抽牌、四核心、付費點擊、結帳、成功訂單、營收；
  社群瀏覽/按讚/留言/分享/收藏為 `null` = 未取得，不得視為 0）
- `funnelTarot` / `funnelAstro`：訪客→開始→完成免費→付費點擊→結帳→成功付款→成功交付
- `daily`：區間內每日訪客/免費抽牌/四核心查詢/成功付款/營收（供日報與前日、近 7 天比較）
- `notes`：口徑說明

不回傳 Email、出生資料、私人問題、通行碼、訂單明細或任何客戶個資；
不開放寫入、退款、序號建立等管理員權限。

### 錯誤

| 狀態 | 意義 |
|---|---|
| 503 `OPS_API_DISABLED` | 伺服器未設定 `OPS_READONLY_TOKEN`，API 未啟用（不公開） |
| 401 `UNAUTHORIZED` | 權杖缺漏或錯誤 |
| 400 | 日期/range 參數錯誤或區間超過 31 天 |
| 429 `RATE_LIMITED` | 每 IP 每分鐘超過 30 次 |

## 一次性設定（部署後）

1. 產生一組長隨機權杖（至少 32 字元，例如密碼管理器的隨機密碼功能）。
   **權杖不要寫進 Git、前端、公開網址或聊天訊息。**
2. Vercel 專案 → Settings → Environment Variables，新增
   `OPS_READONLY_TOKEN` = 該權杖（Production），重新部署生效。
   支援逗號分隔多組權杖方便輪替（新舊並存過渡後移除舊的）。
3. 在 Muse 憑證保管庫（Secure Vault）存入同一組權杖，供每日 22:30
   營運回報排程以 Bearer 方式呼叫本 API。
4. 撤銷/輪替：改 Vercel env（移除舊權杖）即失效，再同步更新保管庫。

驗證（權杖只放在本機 shell 變數，不要貼進聊天）：

```sh
curl -s -H "Authorization: Bearer $OPS_READONLY_TOKEN" \
  "https://universe-whisper.vercel.app/api/ops/summary?range=yesterday"
```
