import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { customerInput, leadInput, leadFields, INTERACTIONS } from "./business";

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

export const getBusiness = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = context.supabase;
  const { data: allowed, error } = await db.rpc("has_permission", { _user: context.userId, _module: "business_activity", _action: "view" });
  if (error) throw error;
  const empty = { allowed: false, customers: [], leads: [], activities: [], people: [], access: {} as Record<string, { edit: boolean; delete: boolean }>, create: false };
  if (!allowed) return empty;
  const [customers, leads, activities, profiles, create] = await Promise.all([
    allRows((from, to) => db.from("customers").select("*").order("full_name").order("id").range(from, to)),
    allRows((from, to) => db.from("leads").select("*").order("created_at", { ascending: false }).order("id").range(from, to)),
    allRows((from, to) => db.from("lead_activities").select("*").order("created_at", { ascending: false }).order("id").range(from, to)),
    allRows((from, to) => db.from("profiles").select("id,full_name,status,deleted_at").is("deleted_at", null).order("id").range(from, to)),
    db.rpc("has_permission", { _user: context.userId, _module: "business_activity", _action: "create" }),
  ]);
  if (create.error) throw create.error;
  const access: Record<string, { edit: boolean; delete: boolean }> = {};
  await Promise.all([...customers.map((row) => ({ row, kind: "customer" as const })), ...leads.map((row) => ({ row, kind: "lead" as const }))].map(async ({ row, kind }) => {
    const checks = await Promise.all(["edit", "delete"].map((action) => kind === "customer"
      ? db.rpc("can_access_customer", { _viewer: context.userId, _customer: row.id, _action: action })
      : db.rpc("can_access_lead", { _viewer: context.userId, _lead: row.id, _action: action })));
    for (const check of checks) if (check.error) throw check.error;
    access[row.id] = { edit: !!checks[0]?.data, delete: !!checks[1]?.data };
  }));
  const people = (await Promise.all(profiles.map(async (person) => {
    const [view, company] = await Promise.all([db.rpc("can_view_employee", { _viewer: context.userId, _employee: person.id }), db.rpc("in_company_scope", { _actor: context.userId, _emp: person.id })]);
    if (view.error || company.error) throw view.error ?? company.error;
    const inScope = person.id === context.userId || (!!view.data && !!company.data);
    return { ...person, referrable: inScope, assignable: person.status === "active" && inScope };
  })));
  return { allowed: true, customers, leads, activities, people, access, create: !!create.data };
});

function saveError(message: string) {
  if (message.includes("DUPLICATE_MOBILE")) return "A visible customer has this mobile. Select them or explicitly confirm a separate customer.";
  if (message.includes("INVALID_LEAD_OWNER")) return "Choose an active lead owner within your permitted company and reporting scope.";
  if (message.includes("INVALID_LEAD_REFERRAL")) return "Choose a referral within your permitted company and reporting scope.";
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
export const editLead = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => leadFields.extend({ id: z.string().uuid() }).parse(d)).handler(async ({ data, context }) => {
  const { id, ...fields } = data;
  const r = await context.supabase.from("leads").update({ ...fields, referral_id: fields.referral_id || null, next_follow_up: fields.next_follow_up || null }).eq("id", id).select("id");
  if (r.error || !r.data?.length) throw new Error(saveError(r.error?.message ?? ""));
  return id;
});
export const saveActivity = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ id: z.string().uuid().optional(), lead_id: z.string().uuid(), interaction_type: z.enum(INTERACTIONS), summary: z.string().trim().min(1).max(5000) }).parse(d)).handler(async ({ data, context }) => {
  const r = data.id ? await context.supabase.from("lead_activities").update({ summary: data.summary, interaction_type: data.interaction_type }).eq("id", data.id).eq("lead_id", data.lead_id).select("id")
    : await context.supabase.from("lead_activities").insert({ lead_id: data.lead_id, summary: data.summary, interaction_type: data.interaction_type, created_by: context.userId }).select("id");
  if (r.error || !r.data?.length) throw new Error(saveError(r.error?.message ?? ""));
  return r.data[0]?.id;
});
export const deleteBusinessRecord = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ table: z.enum(["customers", "leads", "lead_activities"]), id: z.string().uuid() }).parse(d)).handler(async ({ data, context }) => {
  const r = await context.supabase.from(data.table).delete().eq("id", data.id).select("id");
  if (r.error || !r.data?.length) throw new Error(saveError(r.error?.message ?? ""));
  return { ok: true };
});