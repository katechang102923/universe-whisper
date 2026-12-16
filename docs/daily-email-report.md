# 每日營運報表 Email 自動寄送

每日台灣時間 00:05 結算前一天數據，自動寄送完整營運報表到設定信箱
（預設 ciut0000@gmail.com），不需登入後台、不依賴聊天室。

## 排程

- Vercel Cron：`vercel.json` 新增 `{ "path": "/api/cron/daily-email-report", "schedule": "5 16 * * *" }`
  （UTC 16:05 = Asia/Taipei 00:05）。專案共 3 個 cron（daily-fortune、
  daily-stats/generate、本報表）。
- 方案限制：Vercel 每專案上限 100 個 cron（全方案）；Hobby 免費方案每個
  cron 每日最多執行一次、於排程小時內觸發（非精確分鐘），實際寄送可能
  落在台灣時間 00:00–00:59。報表日期以執行時台灣日期的前一天為準，
  不受觸發分鐘影響。不需升級付費方案。
- 與 daily-stats/generate 同為 UTC 16:05 觸發，兩者獨立執行互不影響；
  本報表每次即時重算原始事件，不讀 daily_admin_stats 快照或手動保存快取。

## 統計口徑

與管理後台、唯讀營運 API（/api/ops/summary）共用 computeRawStats +
buildOpsSummary，預設排除 QA/管理員測試。內容含訪客、頁面瀏覽、各平台
來源與轉換、各篇 UTM 導流、單張/三張、四核心、付費點擊、綠界結帳啟動、
成功付款/交付、各商品收入與總營收、塔羅/四核心漏斗、與前一日比較、
最近 7 天趨勢、近 7 天 QA 排除筆數。社群瀏覽等無授權數據標「未取得」。
無訪客或營收也照常寄送。主旨：【宇宙偷偷話】每日營運報表｜YYYY/MM/DD。

## 安全與可靠性

- 排程端點以 CRON_SECRET Bearer 驗證；env 未設定回 503 拒絕執行，
  未授權回 401。部署前確認 Vercel 已設定 CRON_SECRET（daily-stats
  既有排程同樣依賴此變數）。
- 防重複：admin_email_report_logs/{reportDate} 交易 claim，
  同一天已成功寄送不重寄；失敗最多重試 3 次，狀態/失敗原因寫入
  紀錄與設定文件，後台「保存與 Email 備份」區塊可查看與調整
  （開關、收件 Email、下次預計、最後成功時間、立即寄送測試報表）。
- 設定存 admin_email_report_settings/daily；無文件時預設開啟。
- 寄送失敗不影響網站運作；不記錄權杖、金鑰或客戶個資。

## 費用

Vercel Cron 含於既有方案（每日 1 次函式執行）；Email 沿用既有 Resend
（每日 1 封 + 偶爾測試信），在既有免費額度內，無新增付費服務。

## 部署後測試

1. 後台「保存與 Email 備份 → 每日自動寄送 → 立即寄送測試報表」：
   寄前一天報表（主旨標【測試】），不影響自動寄送防重複紀錄。
2. 或於 Vercel Dashboard → Cron Jobs 手動觸發 daily-email-report：
   這會正式寄送前一天報表並記錄 sent，同日排程再觸發會自動跳過。
3. 隔日台灣時間 00:00–00:59 確認信箱收到自動報表，後台顯示
   最後成功寄送時間與狀態 sent。
