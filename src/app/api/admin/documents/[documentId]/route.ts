import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { supabaseAdmin } from "@/lib/supabase/server";
import { purchaseOpens, type PaidItem } from "@/lib/yearPack";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { documentId } = await params;
  const body = await request.json().catch(() => null);
  if (!body || !Number.isInteger(body.price_fcfa) || body.price_fcfa <= 0) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const supabase = supabaseAdmin();
  const { error } = await supabase
    .from("documents")
    .update({ price_fcfa: body.price_fcfa })
    .eq("id", documentId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { documentId } = await params;
  const supabase = supabaseAdmin();

  const { data: document, error: readError } = await supabase
    .from("documents")
    .select("id, file_path, level, year, type")
    .eq("id", documentId)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: "Could not read this document. Try again." }, { status: 503 });
  if (!document) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // What a student paid for must stay available for good.
  const { data: paid, error: paidError } = await supabase
    .from("purchases")
    .select("document_id, second_document_id, bundle_level, bundle_year, created_at")
    .eq("payment_status", "confirmed")
    .or(`document_id.eq.${document.id},second_document_id.eq.${document.id},and(bundle_level.eq.${document.level},bundle_year.eq.${document.year})`);
  if (paidError) return NextResponse.json({ error: "Could not check who bought it. Nothing was deleted." }, { status: 503 });
  if ((paid as PaidItem[]).some((p) => purchaseOpens(p, document))) {
    return NextResponse.json({ error: "Students have paid for this document: it cannot be deleted." }, { status: 409 });
  }

  // The file goes only once the database has really let go of the document.
  const { error } = await supabase.from("documents").delete().eq("id", document.id);
  if (error) return NextResponse.json({ error: "This document is still in use: it was not deleted." }, { status: 409 });
  await supabase.storage.from("documents").remove([document.file_path]);

  return NextResponse.json({ ok: true });
}
