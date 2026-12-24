import type { GceLevel } from "./types";

/** What the admin area shows; computed in the database (admin_overview, admin_students). */
export interface PlanSale {
  phone: string;
  level: GceLevel;
  plan: string;
  amount: number;
  paidAt: string;
  endsAt: string | null;
}

export interface Overview {
  online: number;
  students: number;
  newToday: number;
  newWeek: number;
  subscribers: number;
  subscribersO: number;
  subscribersA: number;
  freeUsed: number;
  moneyToday: number;
  moneyMonth: number;
  moneyPlans: number;
  moneyPapers: number;
  latestPlans: PlanSale[];
}

export interface StudentRow {
  phone: string;
  joined_at: string;
  last_seen_at: string | null;
  online: boolean;
  /** End date of each level open now or later. */
  plans: Partial<Record<GceLevel, string>> | null;
  ever_subscribed: boolean;
  papers: number;
  paid_fcfa: number;
  free_used: number;
  total: number;
}

export const STUDENT_FILTERS = {
  all: "Everyone",
  online: "Online now",
  subscribed: "With a plan",
  expired: "Plan ended",
  never: "Never had a plan",
} as const;
export type StudentFilter = keyof typeof STUDENT_FILTERS;

export const STUDENTS_PER_PAGE = 50;
