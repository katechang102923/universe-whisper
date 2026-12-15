import { redirect } from "next/navigation";

// /admin 本身沒有頁面，統一導向後台入口 /admin/usage
// （未登入時由該頁伺服器端驗證並顯示 AdminGate 登入閘門，不在此放寬權限）
export default function AdminPage() {
  redirect("/admin/usage");
}
