import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { type Catalog, type Customer, type CustomerHistory, assigneesInput, customerInput, leadInput, leadEditInput, recordFollowUpInput, rescheduleInput, reassignInput, ALL_INTERACTIONS } from "./business";

// Data API responses are capped. Fetch every visible row so customer summaries,
// histories and duplicate warnings never silently stop at the first page.
async function allRows<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const result = await fetchPage(from, from + pageSize - 1);
    if (result.error) throw new Error(result.error.message);
    const page = result.data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

async function loadCatalog(db: SupabaseClient<Database>): Promise<Catalog> {
  const [categories, companies, offers, products, sources, lostReasons] = await Promise.all([
    db.from("product_categories").select("id, code, name, active, sort_order").order("sort_order").order("name"),
    db.from("companies").select("id, name, active, partner_type").eq("kind", "partner").order("name"),
    db.from("partner_company_categories").select("company_id, category_id"),
    db.from("products").select("id, name, active, category_id, company_id").order("name"),
    db.from("lead_sources").select("code, label, active, sort_order").order("sort_order").order("label"),
    db.from("lead_lost_reasons").select("code, label, active, sort_order").order("sort_order").order("label"),
  ]);
  for (const r of [categories, companies, offers, products, sources, lostReasons]) if (r.error) throw new Error(r.error.message);
  return { categories: categories.data ?? [], companies: companies.data ?? [], offers: offers.data ?? [], products: products.data ?? [], sources: sources.data ?? [], lostReasons: lostReasons.data ?? [] };
}
type Access = { edit: boolean; delete: boolean; assign: boolean; followUp: boolean };
export const getBusiness = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = context.supabase;
  const [cv, lv, admin, manager] = await Promise.all([
    db.rpc("has_permission", { _user: context.userId, _module: "customers", _action: "view" }),
    db.rpc("has_permission", { _user: context.userId, _module: "leads", _action: "view" }),
    db.rpc("is_admin", { _user_id: context.userId }),
    db.rpc("has_role", { _user_id: context.userId, _role: "manager" }),
  ]);
  for (const result of [cv, lv, admin, manager]) if (result.error) throw result.error;
  const allowed = !!cv.data || !!lv.data;
  const canViewCustomerHistory = !!admin.data || !!manager.data;
  const emptyCatalog: Catalog = { categories: [], companies: [], offers: [], products: [], sources: [], lostReasons: [] };
  const empty = { allowed: false, companyManager: false, catalog: emptyCatalog, customers: [] as Customer[], leads: [], assignees: [] as { lead_id: string; user_id: string }[], activities: [], history: [], customerHistory: [] as CustomerHistory[], people: [], access: {} as Record<string, Access>, create: false, customerCreate: false, customersView: false, leadsView: false, assign: false, canViewCustomerHistory: false, userId: context.userId };
  if (!allowed) return empty;
  const cm = await db.rpc("wifs_is_cm", { _u: context.userId });
  if (cm.error) throw cm.error;
  const companyManager = !!cm.data;
  const [catalog, customers, leads, assignees, activities, history, customerHistory, people, permissions, create, assign, customerCreate] = await Promise.all([
    loadCatalog(db),
    // Company Managers get only name, mobile and city through a narrow function, never the full customer record.
    companyManager
      ? allRows((from, to) => db.rpc("wifs_cm_customers").order("full_name").order("id").range(from, to)).then((rows) => rows.map((c) => ({ ...c, alternate_mobile: null, email: null, primary_mobile_normalized: null, created_by: null, created_at: "", updated_at: "" }) as Customer))
      : allRows((from, to) => db.from("customers").select("*").order("full_name").order("id").range(from, to)),
    allRows((from, to) => db.from("leads").select("*").order("created_at", { ascending: false }).order("id").range(from, to)),
    allRows((from, to) => db.from("lead_assignees").select("lead_id, user_id").order("lead_id").order("user_id").range(from, to)),
    allRows((from, to) => db.from("lead_activities").select("*").order("created_at", { ascending: false }).order("id").range(from, to)),
    allRows((from, to) => db.from("lead_history").select("*").order("created_at", { ascending: false }).order("id").range(from, to)),
    canViewCustomerHistory
      ? allRows((from, to) => db.from("customer_history").select("*").order("changed_at", { ascending: false }).order("id").range(from, to))
      : Promise.resolve([] as CustomerHistory[]),
    allRows((from, to) => db.rpc("wifs_business_people").order("id").range(from, to)),
    allRows((from, to) => db.rpc("wifs_business_access").order("record_kind").order("id").range(from, to)),
    db.rpc("has_permission", { _user: context.userId, _module: "leads", _action: "create" }),
    db.rpc("has_permission", { _user: context.userId, _module: "leads", _action: "approve" }),
    db.rpc("has_permission", { _user: context.userId, _module: "customers", _action: "create" }),
  ]);
  if (create.error) throw create.error;
  if (assign.error) throw assign.error;
  if (customerCreate.error) throw customerCreate.error;
  const access: Record<string, Access> = {};
  for (const row of permissions) {
    access[row.id] = { edit: row.can_edit, delete: row.can_delete, assign: row.can_assign, followUp: row.can_follow_up };
  }
  return { allowed: true, companyManager, catalog, customers, leads, assignees, activities, history, customerHistory, people, access, create: !!create.data, customerCreate: !!customerCreate.data, customersView: !!cv.data, leadsView: !!lv.data, assign: !!assign.data, canViewCustomerHistory, userId: context.userId };
});

function saveError(message: string) {
  if (message.includes("DUPLICATE_MOBILE_RESTRICTED")) return "A customer with this mobile number already exists in WIFS but is not assigned to you. Ask an Admin to give you access instead of creating a duplicate.";
  if (message.includes("DUPLICATE_MOBILE")) return "A visible customer has this mobile. Select them or explicitly confirm a separate customer.";
  if (message.includes("INVALID_LEAD_OWNER")) return "Choose an active lead owner within your permitted company and reporting scope.";
  if (message.includes("INVALID_LEAD_REFERRAL")) return "Choose an active WIFS employee who shares a company with you as the referral.";
  if (message.includes("ASSIGN_NOT_ALLOWED")) return "Your role is not allowed to assign or reassign this lead.";
  if (message.includes("ASSIGNEE_REQUIRED")) return "Assign the lead to at least one user.";
  if (message.includes("TOO_MANY_ASSIGNEES")) return "A lead can be assigned to at most 50 users.";
  if (message.includes("SAME_OWNER")) return "This employee already owns the lead.";
  if (message.includes("REASSIGN_REASON_REQUIRED")) return "Enter a reason for reassignment. Use Reassign lead to transfer ownership.";
  if (message.includes("LEAD_CLOSED")) return "This lead is already converted or lost. Edit the lead status first if it must be reopened.";
  if (message.includes("NEXT_FOLLOW_UP_REQUIRED")) return "Enter the next action and next follow-up date.";
  if (message.includes("PAST_FOLLOW_UP")) return "The next follow-up date cannot be in the past.";
  if (message.includes("FUTURE_INTERACTION")) return "The interaction date and time cannot be in the future.";
  if (message.includes("NOTHING_CHANGED")) return "Choose a different follow-up date or next action.";
  if (message.includes("INVALID_FOLLOW_UP")) return "Check the interaction type, outcome and notes, then try again.";
  if (message.includes("CM_OUTCOME_NOT_ALLOWED")) return "Company Managers can record follow-ups but cannot mark a lead Converted or Lost.";
  if (message.includes("STAGE_FOLLOW_UP_REQUIRED") || message.includes("NEW_LEAD_STAGE_REQUIRED")) return "Change the lead stage through Record follow-up.";
  if (message.includes("CONVERSION_DETAILS_REQUIRED")) return "Choose a partner company and enter a converted amount and date.";
  if (message.includes("LOST_REASON_REQUIRED")) return "Choose a lost reason.";
  if (message.includes("INVALID_LEAD_SOURCE")) return "Choose an active lead source.";
  if (message.includes("INVALID_LOST_REASON")) return "Choose an active lost reason.";
  if (message.includes("INVALID_PRODUCT_CHOICE")) return "Choose a company that offers this category, and a product of that company.";
  if (message.includes("INACTIVE_CHOICE")) return "The chosen category, company or product is no longer active.";
  if (message.includes("CATEGORY_REQUIRED")) return "Choose a category.";
  if (message.includes("NOT_ALLOWED")) return "Your role is not allowed to update this lead.";
  if (message.includes("23503") || message.includes("foreign key")) return "Remove linked interactions before deleting a lead, and linked leads before deleting a customer.";
  return "Could not save. Check your permissions and the entered details, then try again.";
}
export const saveCustomer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => customerInput.parse(d)).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc("wifs_save_customer", { _payload: data });
  if (result.error) throw new Error(saveError(result.error.message));
  return result.data;
});
export const createLead = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => leadInput.parse(d)).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc("wifs_create_lead", { _payload: data });
  if (result.error) throw new Error(saveError(result.error.message));
  return result.data;
});
export const editLead = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => leadEditInput.parse(d)).handler(async ({ data, context }) => {
  // Owner changes only go through reassignLead so they are confirmed, scoped, recorded and notified.
  const { id, ...fields } = data;
  // A changed follow-up date must not be in the past; an unchanged existing date may stay as it is.
  if (fields.next_follow_up) {
    const [current, today] = await Promise.all([context.supabase.from("leads").select("next_follow_up").eq("id", id).maybeSingle(), context.supabase.rpc("wifs_business_today")]);
    if (current.data && current.data.next_follow_up !== fields.next_follow_up && today.data && fields.next_follow_up < today.data) throw new Error(saveError("PAST_FOLLOW_UP"));
  }
  const r = await context.supabase.from("leads").update({ ...fields, partner_company_id: fields.partner_company_id || null, product_id: fields.product_id || null, referral_id: fields.referral_id || null, lead_source: fields.lead_source || null, expected_amount: fields.expected_amount === "" ? null : fields.expected_amount, requirement: fields.requirement || null, next_follow_up: fields.next_follow_up || null, next_action: fields.next_action || null }).eq("id", id).select("id");
  if (r.error || !r.data?.length) throw new Error(saveError(r.error?.message ?? ""));
  return id;
});
export const setLeadAssignees = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => assigneesInput.parse(d)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc("wifs_set_lead_assignees", { _lead: data.lead_id, _users: data.user_ids });
  if (r.error) throw new Error(saveError(r.error.message));
  return { ok: true };
});
export const recordFollowUp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => recordFollowUpInput.parse(d)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc("wifs_record_follow_up", { _payload: data });
  if (r.error) throw new Error(saveError(r.error.message));
  return r.data;
});
export const rescheduleFollowUp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => rescheduleInput.parse(d)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc("wifs_reschedule_follow_up", { _lead: data.lead_id, _follow_up: data.next_follow_up, _next_action: data.next_action, _reason: data.reason });
  if (r.error) throw new Error(saveError(r.error.message));
  return r.data;
});
export const reassignLead = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => reassignInput.parse(d)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc("wifs_reassign_lead", { _lead: data.lead_id, _owner: data.owner_id, _reason: data.reason });
  if (r.error) throw new Error(saveError(r.error.message));
  const result = r.data as { notified?: boolean } | null;
  return { notified: !!result?.notified };
});
// Editing corrects the type, notes or closing notes only; outcomes and follow-up dates are frozen by the database.
export const saveActivity = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ id: z.string().uuid(), lead_id: z.string().uuid(), interaction_type: z.enum(ALL_INTERACTIONS), summary: z.string().trim().min(1).max(5000), closing_notes: z.string().trim().max(5000).default("") }).parse(d)).handler(async ({ data, context }) => {
  const r = await context.supabase.from("lead_activities").update({ summary: data.summary, interaction_type: data.interaction_type, closing_notes: data.closing_notes || null }).eq("id", data.id).eq("lead_id", data.lead_id).select("id");
  if (r.error || !r.data?.length) throw new Error(saveError(r.error?.message ?? ""));
  return r.data[0]?.id;
});
export const deleteBusinessRecord = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ table: z.enum(["customers", "leads", "lead_activities"]), id: z.string().uuid() }).parse(d)).handler(async ({ data, context }) => {
  const r = await context.supabase.from(data.table).delete().eq("id", data.id).select("id");
  if (r.error || !r.data?.length) throw new Error(saveError(r.error?.message ?? ""));
  return { ok: true };
});