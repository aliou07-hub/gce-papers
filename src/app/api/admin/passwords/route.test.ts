import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";

/** Everything runs in memory: no real database, no real session. */
const state = vi.hoisted(() => ({
  admin: null as { sub: string; username: string } | null,
  user: { id: "u1", phone_number: "670000000", password_hash: "", created_at: "2026-10-01T08:00:00Z" },
  allowed: true,
}));

vi.mock("@/lib/auth/session", () => ({ getAdminSession: async () => state.admin }));
vi.mock("@/lib/rateLimit", () => ({ checkSharedRateLimit: async () => state.allowed }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => ({
      select: () => {
        const rows =
          table === "purchases"
            ? [{ amount_paid_fcfa: 400, created_at: "2026-11-02T08:00:00Z" }]
            : [{ amount_fcfa: 1500, created_at: "2026-12-05T08:00:00Z" }];
        const query = {
          eq: (_column: string, value: string) => Object.assign(query, { last: value }),
          last: "",
          maybeSingle: async () => ({ data: query.last === state.user.phone_number ? state.user : null, error: null }),
          returns: async () => ({ data: rows, error: null }),
        };
        return query;
      },
      update: (values: { password_hash: string }) => ({
        eq: async (column: string, value: string) => {
          expect([table, column, value]).toEqual(["users", "id", "u1"]);
          Object.assign(state.user, values);
          return { error: null };
        },
      }),
    }),
  }),
}));

import { POST } from "./route";

const call = async (body: unknown) => {
  const res = await POST(new Request("http://localhost/api/admin/passwords", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
};

describe("forgotten passwords", () => {
  beforeEach(async () => {
    state.admin = { sub: "a1", username: "boss" };
    state.allowed = true;
    state.user.password_hash = await hashPassword("old-one");
  });

  it("refuses anyone who is not the admin and changes nothing", async () => {
    state.admin = null;
    expect((await call({ phone: "670000000", action: "reset" })).status).toBe(401);
    expect(await verifyPassword("old-one", state.user.password_hash)).toBe(true);
  });

  it("shows what helps to recognise the owner, never the password", async () => {
    const { status, json } = await call({ phone: "+237 670 00 00 00", action: "find" });
    expect(status).toBe(200);
    expect(json).toEqual({
      phone: "670000000",
      createdAt: "2026-10-01T08:00:00Z",
      payments: 2,
      lastPayment: { amountFcfa: 1500, date: "2026-12-05T08:00:00Z" },
    });
    expect(await verifyPassword("old-one", state.user.password_hash)).toBe(true);
  });

  it("gives a new password that works, and the old one stops working", async () => {
    const { json } = await call({ phone: "670000000", action: "reset" });
    expect(json.password).toMatch(/^[a-z]+\d{6}$/);
    expect(await verifyPassword(json.password, state.user.password_hash)).toBe(true);
    expect(await verifyPassword("old-one", state.user.password_hash)).toBe(false);
  });

  it("answers clearly for a bad number, an unknown number and too many requests", async () => {
    expect((await call({ phone: "12", action: "reset" })).status).toBe(400);
    expect((await call({ phone: "671111111", action: "reset" })).status).toBe(404);
    state.allowed = false;
    expect((await call({ phone: "670000000", action: "reset" })).status).toBe(429);
  });
});
