import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safeNext";

describe("safeNext (redirect after login)", () => {
  it.each(["/academy", "/level/O_LEVEL/year", "/academy/subjects/abc?x=1"])("keeps %s", (p) => expect(safeNext(p)).toBe(p));
  it.each([undefined, "", "https://evil.com", "//evil.com", "/\\evil.com", "academy", "/a\nb", "javascript:alert(1)"])(
    "refuses %s",
    (p) => expect(safeNext(p)).toBe("/space")
  );
});
