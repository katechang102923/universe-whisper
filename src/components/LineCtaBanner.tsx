const LINE_ADD_FRIEND_URL = "https://liff.line.me/2010215499-WrEJvUzE";

export function LineCtaBanner() {
  return (
    <section className="pb-12 sm:pb-16">
      <div className="glass-panel rounded-md">
        <div className="flex flex-col items-start gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex-1">
            <div
              className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-md"
              style={{ background: "#06C755" }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-white" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2C6.48 2 2 5.93 2 10.76c0 2.65 1.4 5.01 3.58 6.61.12.09.2.23.17.39l-.36 1.74a.37.37 0 0 0 .54.41l2.05-1.07c.12-.07.26-.09.4-.06A12.4 12.4 0 0 0 12 19.5c5.52 0 10-3.93 10-8.74C22 5.93 17.52 2 12 2z" />
              </svg>
            </div>
            <p className="eyebrow">LINE 深夜陪伴</p>
            <h2 className="font-display mt-2 text-2xl font-semibold text-[#f2ead8] sm:text-3xl">
              加入 LINE，把結果保存下來
            </h2>
            <p className="mt-2 max-w-md text-base leading-8 text-[#f2ead8]/80">
              抽牌後可依頁面流程，將本次結果傳送到 LINE 官方帳號保存，也能收到每日運勢提醒。免費與付費解讀的內容範圍，以抽牌結果頁顯示為準。
            </p>
          </div>
          <div className="w-full shrink-0 sm:w-auto">
            <a
              href={LINE_ADD_FRIEND_URL}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-[52px] w-full items-center justify-center rounded-md px-8 py-3.5 text-center text-base font-semibold text-white transition hover:opacity-90 active:scale-[0.985] sm:w-auto"
              style={{ background: "#06C755" }}
            >
              加入 LINE 好友
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
