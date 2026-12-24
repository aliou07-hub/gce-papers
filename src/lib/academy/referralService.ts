import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";

export interface ReferralSummary {
  code: string;
  /** Friends who created an account with the link. */
  joined: number;
  /** Friends who then paid a first subscription. */
  subscribed: number;
  earnedFcfa: number;
  /** Credit that can still be used. */
  creditFcfa: number;
}

export async function getCredit(userId: string): Promise<number> {
  const { data, error } = await supabaseAdmin().rpc("academy_credit_balance", { p_user: userId });
  if (error) throw new Error(`read credit failed: ${error.message}`);
  return data as number;
}

export async function getReferralSummary(userId: string): Promise<ReferralSummary> {
  const db = supabaseAdmin();
  const [user, joined, rewards, creditFcfa] = await Promise.all([
    db.from("users").select("referral_code").eq("id", userId).single(),
    db.from("users").select("id", { count: "exact", head: true }).eq("referred_by", userId),
    db.from("academy_referral_rewards").select("amount_fcfa").eq("referrer_id", userId),
    getCredit(userId),
  ]);
  if (user.error) throw new Error(`read referral code failed: ${user.error.message}`);
  const amounts = (rewards.data ?? []).map((r) => r.amount_fcfa as number);
  return {
    code: user.data.referral_code,
    joined: joined.count ?? 0,
    subscribed: amounts.length,
    earnedFcfa: amounts.reduce((a, b) => a + b, 0),
    creditFcfa,
  };
}
