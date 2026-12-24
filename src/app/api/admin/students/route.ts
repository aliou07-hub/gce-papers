import { NextResponse } from "next/server";
import { z } from "zod";
import { STUDENT_FILTERS, STUDENTS_PER_PAGE, type StudentFilter } from "@/lib/admin";
import { getAdminSession } from "@/lib/auth/session";
import { supabaseAdmin } from "@/lib/supabase/server";

const bodySchema = z.object({
  filter: z.enum(Object.keys(STUDENT_FILTERS) as [StudentFilter, ...StudentFilter[]]),
  search: z.string().max(30),
  page: z.number().int().min(0).max(10_000),
});

/** Students of the site. A POST, so that phone numbers never end up in an address. */
export async function POST(request: Request) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const { filter, search, page } = parsed.data;
  const { data, error } = await supabaseAdmin().rpc("admin_students", {
    p_filter: filter,
    p_search: search.replace(/\D/g, "").replace(/^237(?=\d)/, ""),
    p_limit: STUDENTS_PER_PAGE,
    p_offset: page * STUDENTS_PER_PAGE,
  });
  if (error) {
    console.error("[admin students]", error.message);
    return NextResponse.json({ error: "Could not load. Try again." }, { status: 503 });
  }
  return NextResponse.json({ students: data }, { headers: { "Cache-Control": "private, no-store" } });
}
