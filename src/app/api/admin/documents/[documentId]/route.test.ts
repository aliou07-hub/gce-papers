import { beforeEach, describe, expect, it, vi } from "vitest";

/** Everything runs in memory: no real database, no real file. */
const state = vi.hoisted(() => ({
  admin: true,
  paid: [] as unknown[],
  paidError: null as { message: string } | null,
  deleteError: null as { message: string } | null,
  deleted: [] as string[],
  removed: [] as string[],
}));
const ID = "11111111-1111-4111-8111-111111111111";

vi.mock("@/lib/auth/session", () => ({ getAdminSession: async () => (state.admin ? { sub: "a1", username: "boss" } : null) }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { id: ID, file_path: "f.pdf", level: "O_LEVEL", year: 2024, type: "QUESTIONS" }, error: null }),
          or: async () => ({ data: state.paidError ? null : state.paid, error: state.paidError }),
        }),
      }),
      delete: () => ({
        eq: async (_c: string, id: string) => {
          if (!state.deleteError) state.deleted.push(`${table}:${id}`);
          return { error: state.deleteError };
        },
      }),
    }),
    storage: { from: () => ({ remove: async (paths: string[]) => state.removed.push(...paths) }) },
  }),
}));

import { DELETE } from "./route";

const call = async () => (await DELETE(new Request("http://localhost"), { params: Promise.resolve({ documentId: ID }) })).status;
const bought = (over: object) => ({ document_id: null, second_document_id: null, bundle_level: null, bundle_year: null, created_at: "2026-12-28T00:00:00Z", ...over });

describe("deleting a document", () => {
  beforeEach(() => Object.assign(state, { admin: true, paid: [], paidError: null, deleteError: null, deleted: [], removed: [] }));

  it("works when nobody paid for it", async () => {
    expect(await call()).toBe(200);
    expect(state).toMatchObject({ deleted: [`documents:${ID}`], removed: ["f.pdf"] });
  });

  it.each([
    ["not the admin", { admin: false }, 401],
    ["bought alone", { paid: [bought({ document_id: ID })] }, 409],
    ["bought with its year", { paid: [bought({ bundle_level: "O_LEVEL", bundle_year: 2024 })] }, 409],
    ["buyers unknown", { paidError: { message: "down" } }, 503],
    ["database refuses", { deleteError: { message: "foreign key" } }, 409],
  ])("keeps the document and its file: %s", async (_name, change, status) => {
    Object.assign(state, change);
    expect(await call()).toBe(status);
    expect(state).toMatchObject({ deleted: [], removed: [] });
  });
});
