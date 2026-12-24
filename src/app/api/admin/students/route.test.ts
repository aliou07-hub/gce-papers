import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAdminSession, rpc } = vi.hoisted(() => ({ getAdminSession: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getAdminSession }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({ rpc }) }));
import { GET } from "../overview/route";
import { POST } from "./route";

const ask = (body: unknown) => POST(new Request("http://localhost/api/admin/students", { method: "POST", body: JSON.stringify(body) }));

describe("admin lists", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAdminSession.mockResolvedValue({ sub: "admin" });
    rpc.mockResolvedValue({ data: [], error: null });
  });
  it("closed without an admin session, and nothing is read", async () => {
    getAdminSession.mockResolvedValue(null);
    expect((await ask({ filter: "all", search: "", page: 0 })).status).toBe(401);
    expect((await GET()).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("cleans the number searched and asks for the right page", async () => {
    expect((await ask({ filter: "online", search: "+237 699 00", page: 2 })).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("admin_students", { p_filter: "online", p_search: "69900", p_limit: 50, p_offset: 100 });
  });
  it("refuses an unknown filter and reports a database error", async () => {
    expect((await ask({ filter: "hack", search: "", page: 0 })).status).toBe(400);
    rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await ask({ filter: "all", search: "", page: 0 })).status).toBe(503);
    expect((await GET()).status).toBe(503);
  });
});
