import { getStudentSession } from "@/lib/auth/session";
import { supabaseAdmin } from "@/lib/supabase/server";

/** "I am still here", sent by <Presence> every few minutes. Only says when, never what the student does. */
export async function POST() {
  const student = await getStudentSession();
  if (!student) return new Response(null, { status: 401 });
  const { error } = await supabaseAdmin().from("users").update({ last_seen_at: new Date().toISOString() }).eq("id", student.sub);
  if (error) console.error("[presence]", error.message);
  return new Response(null, { status: 204 });
}
