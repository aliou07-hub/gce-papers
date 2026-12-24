import { redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/AdminNav";
import { OverviewPanel } from "@/components/admin/OverviewPanel";
import { getAdminSession } from "@/lib/auth/session";

export default async function AdminHome() {
  if (!(await getAdminSession())) redirect("/admin/login");
  return (
    <>
      <AdminNav />
      <main className="mx-auto max-w-4xl px-5 py-6">
        <h1 className="mb-4 text-xl font-semibold">My site today</h1>
        <OverviewPanel />
      </main>
    </>
  );
}
