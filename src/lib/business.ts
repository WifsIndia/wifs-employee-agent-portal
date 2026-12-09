import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

export type Customer = Database["public"]["Tables"]["customers"]["Row"];
export type Lead = Database["public"]["Tables"]["leads"]["Row"];
export type Activity = Database["public"]["Tables"]["lead_activities"]["Row"];
export type LeadHistory = Database["public"]["Tables"]["lead_history"]["Row"];
export type CustomerHistory = Database["public"]["Tables"]["customer_history"]["Row"];
export const PARTNER_TYPES = ["INSURER", "MUTUAL_FUND_HOUSE", "BANK", "NBFC"] as const;
export const CODE_STATUSES = ["ACTIVE", "PENDING", "INACTIVE"] as const;
export type ManagedOption = { code: string; label: string; active: boolean; sort_order: number };
export type Catalog = {
  categories: { id: string; code: string; name: string; active: boolean; sort_order: number }[];
  companies: { id: string; name: string; active: boolean; partner_type: string | null }[];
  offers: { company_id: string; category_id: string }[];
  products: { id: string; name: string; active: boolean; category_id: string; company_id: string }[];
  sources: ManagedOption[];
  lostReasons: ManagedOption[];
};
/** Partner companies offering a category (active only, plus the current value when editing). */
export const companiesFor = (c: Catalog, categoryId: string, keep = "") =>
  c.companies.filter((x) => x.id === keep || (x.active && c.offers.some((o) => o.company_id === x.id && o.category_id === categoryId)));
export const productsFor = (c: Catalog, categoryId: string, companyId: string, keep = "") =>
  c.products.filter((x) => x.id === keep || (x.active && x.category_id === categoryId && x.company_id === companyId));
export const leadProductLabel = (c: Catalog, l: { category_id: string | null; partner_company_id: string | null; product_id: string | null; product_interest: string }) =>
  [c.categories.find((x) => x.id === l.category_id)?.name ?? label(l.product_interest),
   l.partner_company_id ? c.companies.find((x) => x.id === l.partner_company_id)?.name ?? "Company unavailable" : "Company not decided",
   l.product_id ? c.products.find((x) => x.id === l.product_id)?.name ?? "Product unavailable" : "Product not decided"].join(" · ");
export const STATUSES = ["NEW", "CONTACTED", "REQUIREMENT_IDENTIFIED", "QUOTATION_SHARED", "FOLLOW_UP", "NEGOTIATION", "CONVERTED", "LOST"] as const;
export const OPEN_STATUSES = ["NEW", "CONTACTED", "REQUIREMENT_IDENTIFIED", "QUOTATION_SHARED", "FOLLOW_UP", "NEGOTIATION"] as const;
export const CM_OUTCOMES = OPEN_STATUSES;
// New follow-ups use these types; NOTE remains only for interactions saved before WhatsApp/Other existed.
export const INTERACTIONS = ["CALL", "MEETING", "WHATSAPP", "EMAIL", "OTHER"] as const;
export const ALL_INTERACTIONS = [...INTERACTIONS, "NOTE"] as const;
export const OUTCOMES = STATUSES;
export const OUTCOME_LABELS: Record<string, string> = {
  NEW: "New", CONTACTED: "Contacted", REQUIREMENT_IDENTIFIED: "Requirement Identified",
  QUOTATION_SHARED: "Quotation Shared", FOLLOW_UP: "Follow-up", NEGOTIATION: "Negotiation",
  CONVERTED: "Converted", LOST: "Lost", IN_PROGRESS: "Follow-up",
};
export const sourceLabel = (catalog: Catalog, code: string | null) => code ? catalog.sources.find((s) => s.code === code)?.label ?? label(code) : "—";
export const lostReasonLabel = (catalog: Catalog, code: string | null) => code ? catalog.lostReasons.find((r) => r.code === code)?.label ?? label(code) : "—";
export const rupees = (value: number | string | null) => value === null || value === "" ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value));
export const interactionLabel = (value: string) => value === "WHATSAPP" ? "WhatsApp" : label(value);
export const label = (value: string) => value.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
// Match exact digits only: country prefixes and different numbers are not conflated.
export const normalizeMobile = (value: string) => value.replace(/[^0-9]/g, "");
export const customerMatches = (customer: Customer, search: string) => {
  const text = search.trim().toLowerCase();
  const digits = normalizeMobile(search);
  return !text || customer.full_name.toLowerCase().includes(text) || customer.customer_code.toLowerCase().includes(text)
    || (!!digits && (normalizeMobile(customer.primary_mobile).includes(digits) || normalizeMobile(customer.alternate_mobile ?? "").includes(digits)));
};
export const duplicateCustomers = (customers: Customer[], mobile: string, excludeId?: string, alternateMobile = "") => {
  const numbers = new Set([normalizeMobile(mobile), normalizeMobile(alternateMobile)].filter(Boolean));
  return customers.filter((c) => c.id !== excludeId && (numbers.has(normalizeMobile(c.primary_mobile)) || numbers.has(normalizeMobile(c.alternate_mobile ?? ""))));
};
export function customerSummary(customerId: string, leads: Lead[], activities: Activity[]) {
  const linked = leads.filter((l) => l.customer_id === customerId);
  const ids = new Set(linked.map((l) => l.id));
  const timeline = [...new Map(activities.filter((a) => ids.has(a.lead_id)).map((a) => [a.id, a])).values()]
    .sort(byInteraction);
  return { total: linked.length, active: linked.filter((l) => !["CONVERTED", "LOST"].includes(l.status)).length,
    converted: linked.filter((l) => l.status === "CONVERTED").length, lastInteraction: timeline[0] ? interactionTime(timeline[0]) : null, timeline };
}
export const interactionTime = (a: Activity) => a.interaction_at ?? a.created_at;
export const byInteraction = (a: Activity, b: Activity) => interactionTime(b).localeCompare(interactionTime(a)) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);
export const isClosed = (lead: Lead) => lead.status === "CONVERTED" || lead.status === "LOST";
export const overdue = (lead: Lead, today: string) => !!lead.next_follow_up && lead.next_follow_up < today && !isClosed(lead);
export type FollowUpState = "closed" | "unscheduled" | "overdue" | "today" | "upcoming";
export function followUpState(lead: Lead, today: string): FollowUpState {
  if (isClosed(lead)) return "closed";
  if (!lead.next_follow_up) return "unscheduled";
  return lead.next_follow_up < today ? "overdue" : lead.next_follow_up === today ? "today" : "upcoming";
}
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
export const customerInput = z.object({
  id: z.string().uuid().optional(), full_name: z.string().trim().min(1).max(120),
  primary_mobile: z.string().trim().max(40).refine((s) => normalizeMobile(s).length >= 6 && normalizeMobile(s).length <= 20, "Enter a valid mobile number"),
  alternate_mobile: z.string().trim().max(40).refine((s) => !s || (normalizeMobile(s).length >= 6 && normalizeMobile(s).length <= 20), "Enter a valid alternate mobile number").default(""), email: z.union([z.literal(""), z.string().trim().email().max(255)]).default(""),
  city: z.string().trim().max(120).default(""), allow_duplicate: z.boolean().default(false),
});
export const followUpInput = z.string().refine((s) => {
  if (!s) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const date = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === s;
}, "Enter a valid follow-up date");
export const leadFields = z.object({
  category_id: z.string().uuid("Choose a category"),
  partner_company_id: z.union([z.literal(""), z.string().uuid()]).default(""),
  product_id: z.union([z.literal(""), z.string().uuid()]).default(""),
  status: z.literal("NEW").default("NEW"), owner_id: z.string().uuid(),
  referral_id: z.union([z.literal(""), z.string().uuid()]).default(""),
  lead_source: z.string().trim().max(100).default(""), next_follow_up: followUpInput.default(""),
  next_action: z.string().trim().max(500).default(""),
  expected_amount: z.union([z.literal(""), z.number().nonnegative().max(999999999999.99)]).default(""),
  requirement: z.string().trim().max(1000).default(""),
  notes: z.string().trim().max(5000).default(""),
  assignee_ids: z.array(z.string().uuid()).max(50).default([]),
});
export const leadInput = leadFields.extend({ customer_id: z.string().uuid().optional(), customer: customerInput.omit({ id: true }).optional() })
  .refine((s) => !!s.customer_id !== !!s.customer, "Choose one existing customer or enter one new customer");
export const leadEditInput = leadFields.omit({ owner_id: true, assignee_ids: true, status: true }).extend({ id: z.string().uuid() });
export const recordFollowUpInput = z.object({
  lead_id: z.string().uuid(), interaction_type: z.enum(INTERACTIONS), outcome: z.enum(OUTCOMES),
  interaction_at: z.string().datetime({ offset: true }).refine((s) => Date.parse(s) <= Date.now() + 5 * 60000, "Interaction date and time cannot be in the future"),
  summary: z.string().trim().min(1, "Enter the interaction notes").max(5000),
  next_action: z.string().trim().max(500).default(""), next_follow_up: followUpInput.default(""),
  closing_notes: z.string().trim().max(5000).default(""),
  partner_company_id: z.union([z.literal(""), z.string().uuid()]).default(""),
  converted_amount: z.union([z.literal(""), z.number().positive().max(999999999999.99)]).default(""),
  converted_date: followUpInput.default(""),
  lost_reason: z.string().trim().max(100).default(""),
  lost_reason_note: z.string().trim().max(5000).default(""),
}).superRefine((v, ctx) => {
  if (!isClosed({ status: v.outcome } as Lead)) {
    if (!v.next_action) ctx.addIssue({ code: "custom", path: ["next_action"], message: "Enter the next action" });
    if (!v.next_follow_up) ctx.addIssue({ code: "custom", path: ["next_follow_up"], message: "Choose the next follow-up date" });
  }
  if (v.outcome === "CONVERTED") {
    if (!v.partner_company_id) ctx.addIssue({ code: "custom", path: ["partner_company_id"], message: "Choose the partner company" });
    if (v.converted_amount === "") ctx.addIssue({ code: "custom", path: ["converted_amount"], message: "Enter the converted amount" });
    if (!v.converted_date) ctx.addIssue({ code: "custom", path: ["converted_date"], message: "Choose the converted date" });
  }
  if (v.outcome === "LOST" && !v.lost_reason) ctx.addIssue({ code: "custom", path: ["lost_reason"], message: "Choose a lost reason" });
});
export const rescheduleInput = z.object({
  lead_id: z.string().uuid(), next_follow_up: followUpInput.refine(Boolean, "Choose the new follow-up date"),
  next_action: z.string().trim().min(1, "Enter the next action").max(500), reason: z.string().trim().max(1000).default(""),
});
export const assigneesInput = z.object({ lead_id: z.string().uuid(), user_ids: z.array(z.string().uuid()).min(1, "Assign at least one user").max(50) });
export const reassignInput = z.object({ lead_id: z.string().uuid(), owner_id: z.string().uuid(), reason: z.string().trim().min(1, "Enter a reason for reassignment").max(1000) });
