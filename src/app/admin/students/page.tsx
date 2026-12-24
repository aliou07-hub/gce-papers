import { redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/AdminNav";
import { StudentsPanel } from "@/components/admin/StudentsPanel";
import { STUDENT_FILTERS, type StudentFilter } from "@/lib/admin";
import { getAdminSession } from "@/lib/auth/session";

export default async function AdminStudentsPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  if (!(await getAdminSession())) redirect("/admin/login");
  const { show } = await searchParams;
  const filter = typeof show === "string" && Object.hasOwn(STUDENT_FILTERS, show) ? (show as StudentFilter) : "all";
  return (
    <>
      <AdminNav />
      <main className="mx-auto max-w-4xl px-5 py-6">
        <h1 className="mb-4 text-xl font-semibold">Students</h1>
        <StudentsPanel initialFilter={filter} />
      </main>
    </>
  );
}
