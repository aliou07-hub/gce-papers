import { redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/AdminNav";
import { PasswordReset } from "@/components/admin/PasswordReset";
import { getAdminSession } from "@/lib/auth/session";

export default async function AdminPasswordsPage() {
  const admin = await getAdminSession();
  if (!admin) redirect("/admin/login");

  return (
    <>
      <AdminNav />
      <main className="mx-auto max-w-md px-5 py-6">
        <PasswordReset />
      </main>
    </>
  );
}
