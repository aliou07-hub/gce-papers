import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { data, error } = await supabaseAdmin().rpc("admin_overview");
  if (error) {
    console.error("[admin overview]", error.message);
    return NextResponse.json({ error: "Could not load. Try again." }, { status: 503 });
  }
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
