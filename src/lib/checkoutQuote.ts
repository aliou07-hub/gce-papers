import "server-only";
import { z } from "zod";
import { LEVEL_LABEL } from "./level";
import { isYearSold } from "./subjects";
import { YEAR_PRICE_FCFA } from "./yearPack";

/** One offer only: all the question papers of a level and a year. */
export const checkoutQuerySchema = z.object({
  type: z.literal("bundle"),
  level: z.enum(["O_LEVEL", "A_LEVEL"]),
  year: z.coerce.number().int(),
});

export type CheckoutQuery = z.infer<typeof checkoutQuerySchema>;

export interface CheckoutQuote {
  label: string;
  amountFcfa: number;
}

export async function resolveCheckoutQuote(query: CheckoutQuery): Promise<CheckoutQuote | null> {
  if (!(await isYearSold(query.level, query.year))) return null;
  return { label: `${LEVEL_LABEL[query.level]} ${query.year}, all subjects`, amountFcfa: YEAR_PRICE_FCFA };
}
