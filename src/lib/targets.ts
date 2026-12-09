import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Target = Database["public"]["Tables"]["sales_targets"]["Row"];
export type TargetPerson = { id: string; full_name: string; role: string | null; can_set: boolean };
export type TargetProgress = { conversions: number; amount: number };
export const PERIODS = ["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_LABELS: Record<Period, string> = { MONTHLY: "Monthly", QUARTERLY: "Quarterly", HALF_YEARLY: "Half-yearly", YEARLY: "Yearly" };
const MONTHS: Record<Period, number> = { MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, YEARLY: 12 };

/** Last day of the period that starts on `start` (YYYY-MM-DD): start + N months − 1 day. */
export function periodEnd(start: string, period: Period): string {
  const [y = 0, m = 1, d = 1] = start.split("-").map(Number);
  const months = (m - 1) + MONTHS[period];
  const ty = y + Math.floor(months / 12), tm = months % 12;
  const lastOfTarget = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(ty, tm, Math.min(d, lastOfTarget)));
  next.setUTCDate(next.getUTCDate() - 1);
  return next.toISOString().slice(0, 10);
}

/** Days left including today; 0 once the period has ended. */
export function daysLeft(end: string, today: string): number {
  const diff = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) + 1;
  return Math.max(diff, 0);
}

export const percent = (achieved: number, target: number | null | undefined) =>
  target && target > 0 ? Math.round((achieved / target) * 100) : null;

/** Same person, same dates and same company/category scope, still active. */
export function duplicateOf(targets: Target[], t: { id?: string; employee_id: string; start_date: string; end_date: string; partner_company_id: string | null; category_id: string | null }) {
  return targets.find((x) => x.id !== t.id && x.status === "ACTIVE" && x.employee_id === t.employee_id
    && x.start_date === t.start_date && x.end_date === t.end_date
    && (x.partner_company_id ?? null) === (t.partner_company_id ?? null) && (x.category_id ?? null) === (t.category_id ?? null));
}

export async function loadTargets() {
  const [t, p, people] = await Promise.all([
    supabase.from("sales_targets").select("*").order("start_date", { ascending: false }),
    supabase.rpc("wifs_target_progress"),
    supabase.rpc("wifs_target_people"),
  ]);
  if (t.error) throw t.error;
  if (p.error) throw p.error;
  if (people.error) throw people.error;
  const progress: Record<string, TargetProgress> = {};
  for (const r of p.data ?? []) progress[r.target_id] = { conversions: Number(r.achieved_conversions), amount: Number(r.achieved_amount) };
  return { targets: (t.data ?? []) as Target[], progress, people: (people.data ?? []) as TargetPerson[] };
}
