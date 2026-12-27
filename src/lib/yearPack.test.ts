import { describe, expect, it } from "vitest";
import { purchaseOpens, sellableYears, YEAR_PRICE_FCFA } from "./yearPack";

const q = { id: "q", level: "O_LEVEL", year: 2024, type: "QUESTIONS" } as const;
const scheme = { ...q, id: "m", type: "MARKING_SCHEME" } as const;
const year = { document_id: null, second_document_id: null, bundle_level: "O_LEVEL", bundle_year: 2024, created_at: "2026-12-28T10:00:00Z" } as const;

describe("a year of question papers", () => {
  it("costs 500 FCFA", () => expect(YEAR_PRICE_FCFA).toBe(500));
  it("opens the question papers of that level and year only", () => {
    expect(purchaseOpens(year, q)).toBe(true);
    expect(purchaseOpens(year, { ...q, level: "A_LEVEL" })).toBe(false);
    expect(purchaseOpens(year, { ...q, year: 2023 })).toBe(false);
  });
  it("contains no marking scheme, except when bought while they were sold", () => {
    expect(purchaseOpens(year, scheme)).toBe(false);
    expect(purchaseOpens({ ...year, created_at: "2026-09-17T13:49:07.092095+00:00" }, scheme)).toBe(true);
  });
  it("papers bought one by one before stay open, alone", () => {
    const single = { ...year, bundle_level: null, bundle_year: null, document_id: "q", second_document_id: "m" };
    expect(purchaseOpens(single, q)).toBe(true);
    expect(purchaseOpens(single, scheme)).toBe(true);
    expect(purchaseOpens(single, { ...q, id: "other" })).toBe(false);
  });
  it("a year with too few question papers is not sold, whatever its schemes", () => {
    const docs = [...Array(5).fill(q), ...Array(4).fill({ ...q, year: 2025 }), ...Array(9).fill({ ...scheme, year: 2025 }), ...Array(6).fill({ ...q, year: 2023 })];
    expect(sellableYears(docs, "O_LEVEL")).toEqual([2024, 2023]);
    expect(sellableYears(docs, "A_LEVEL")).toEqual([]);
  });
});
