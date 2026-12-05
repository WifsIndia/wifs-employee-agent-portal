import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_IMPORT_ROWS, parseDate, type ImportResult, type RowResult } from "./import";
import { customerInput, normalizeMobile } from "./business";
import { EMPLOYMENT_TYPES } from "./employment";
import type { TablesUpdate } from "@/integrations/supabase/types";

const input = z.object({ rows: z.array(z.record(z.string(), z.string().max(2000))).min(1).max(MAX_IMPORT_ROWS), commit: z.boolean() });
const norm = (s: string) => s.trim().toLowerCase();
const list = (s: string) => s.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
const IMPORT_ROLES = ["admin", "hr", "manager", "ado", "agent", "employee"] as const;

async function requireAdmin(supabase: { rpc: (fn: "is_admin", args: { _user_id: string }) => PromiseLike<{ data: boolean | null }> }, uid: string) {
  const { data } = await supabase.rpc("is_admin", { _user_id: uid });
  if (!data) throw new Error("Only Admin or Super Admin can bulk import.");
}

export const importUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => input.parse(d))
  .handler(async ({ data, context }): Promise<ImportResult> => {
    await requireAdmin(context.supabase, context.userId);
    const { data: isSuper } = await context.supabase.rpc("is_super_admin", { _user_id: context.userId });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [p, d, c, l] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, email, employee_code, phone, username, deleted_at"),
      supabaseAdmin.from("departments").select("id, name"),
      supabaseAdmin.from("companies").select("id, name, active"),
      supabaseAdmin.from("office_locations").select("id, name, active"),
    ]);
    if (p.error || d.error || c.error || l.error) throw new Error("Could not load existing records.");
    const people = p.data ?? [];
    const emails = new Set(people.map((x) => norm(x.email)));
    const codes = new Set(people.filter((x) => x.employee_code).map((x) => norm(x.employee_code!)));
    const phones = new Set(people.filter((x) => x.phone).map((x) => normalizeMobile(x.phone!)).filter((x) => x.length >= 6));
    const usernames = new Set(people.filter((x) => x.username).map((x) => norm(x.username!)));
    const managerBy = new Map<string, string>();
    for (const x of people.filter((x) => !x.deleted_at)) { managerBy.set(norm(x.email), x.id); if (x.employee_code) managerBy.set(norm(x.employee_code), x.id); }
    const byName = <T extends { id: string; name: string }>(rows: T[]) => new Map(rows.map((r) => [norm(r.name), r]));
    const depts = byName(d.data ?? []), comps = byName(c.data ?? []), locs = byName(l.data ?? []);
    const seen = { email: new Map<string, number>(), code: new Map<string, number>(), phone: new Map<string, number>(), user: new Map<string, number>() };

    type Plan = { email: string; username: string; full_name: string; role: (typeof IMPORT_ROLES)[number]; profile: TablesUpdate<"profiles">; managers: string[]; locations: string[]; companies: string[]; salary: number | null };
    const plans: (Plan | null)[] = [];
    const results: RowResult[] = data.rows.map((r, i) => {
      const errors: string[] = []; const dups: string[] = [];
      const full_name = (r["full_name"] ?? "").trim();
      const email = norm(r["email"] ?? "");
      const code = (r["employee_code"] ?? "").trim();
      const phone = (r["phone"] ?? "").trim();
      if (!full_name) errors.push("Full Name is required"); else if (full_name.length > 120) errors.push("Full Name is too long");
      if (!z.string().email().max(255).safeParse(email).success) errors.push("Enter a valid Email");
      else if (emails.has(email)) dups.push("Email already belongs to a user");
      else if (seen.email.has(email)) dups.push(`Email repeats row ${seen.email.get(email)! + 2}`);
      if (code) {
        if (code.length > 40) errors.push("Employee Code is too long");
        else if (codes.has(norm(code))) dups.push("Employee Code already exists");
        else if (seen.code.has(norm(code))) dups.push(`Employee Code repeats row ${seen.code.get(norm(code))! + 2}`);
      }
      const digits = normalizeMobile(phone);
      if (phone) {
        if (!/^\+?[\d\s()-]+$/.test(phone) || digits.length < 6 || digits.length > 20) errors.push("Enter a valid Mobile Number");
        else if (phones.has(digits)) dups.push("Mobile Number already belongs to a user");
        else if (seen.phone.has(digits)) dups.push(`Mobile Number repeats row ${seen.phone.get(digits)! + 2}`);
      }
      let username = norm(r["username"] ?? "");
      if (username && !/^[a-z0-9._-]{3,30}$/.test(username)) errors.push("Username must be 3–30 letters, numbers, dots, dashes or underscores");
      else if (username && (usernames.has(username) || seen.user.has(username))) dups.push("Username already taken");
      if (!username && email) {
        const base = (email.split("@")[0] ?? "").replace(/[^a-z0-9._-]/g, "").slice(0, 26).padEnd(3, "0");
        username = base; let n = 1;
        while (usernames.has(username) || seen.user.has(username)) username = `${base}${n++}`;
      }
      const roleRaw = norm(r["role"] ?? "").replace(/\s+/g, "_");
      const role = IMPORT_ROLES.find((x) => x === roleRaw);
      if (!roleRaw) errors.push("Role is required");
      else if (roleRaw === "super_admin") errors.push("Super Admin cannot be assigned by import");
      else if (!role) errors.push(`Unknown Role "${r["role"]}"`);
      let joining: string | null = null;
      if (r["joining_date"]) { joining = parseDate(r["joining_date"]); if (!joining) errors.push("Date of Joining must be YYYY-MM-DD or DD/MM/YYYY"); }
      let dept: string | null = null;
      if (r["department"]) { dept = depts.get(norm(r["department"]))?.id ?? null; if (!dept) errors.push(`Unknown Department "${r["department"]}"`); }
      const etRaw = norm(r["employment_type"] ?? "");
      const et = etRaw ? EMPLOYMENT_TYPES.find(([k, lbl]) => k === etRaw.replace(/\s+/g, "_") || norm(lbl) === etRaw)?.[0] : "full_time";
      if (!et) errors.push(`Unknown Employment Type "${r["employment_type"]}"`);
      const managers = list(r["managers"] ?? "").map((m) => { const id = managerBy.get(norm(m)); if (!id) errors.push(`Reporting Manager "${m}" not found`); return id; }).filter((x): x is string => !!x);
      const companies = norm(r["companies"] ?? "") === "all"
        ? (c.data ?? []).filter((x) => x.active).map((x) => x.id)
        : list(r["companies"] ?? "").map((n) => { const x = comps.get(norm(n)); if (!x) errors.push(`Unknown Company "${n}"`); return x?.id; }).filter((x): x is string => !!x);
      const locations = list(r["locations"] ?? "").map((n) => { const x = locs.get(norm(n)); if (!x) errors.push(`Unknown Office Location "${n}"`); else if (!x.active) errors.push(`Office Location "${n}" is inactive`); return x?.id; }).filter((x): x is string => !!x);
      let salary: number | null = null;
      if (r["salary"]) {
        salary = Number(r["salary"].replace(/,/g, ""));
        if (!Number.isFinite(salary) || salary < 0) errors.push("Salary must be a positive number");
        else if (!isSuper) errors.push("Only Super Admin can import salary; clear the Salary column");
      }
      if (r["designation"] && r["designation"].length > 120) errors.push("Designation is too long");
      if (email) seen.email.set(email, seen.email.get(email) ?? i);
      if (code) seen.code.set(norm(code), seen.code.get(norm(code)) ?? i);
      if (digits.length >= 6) seen.phone.set(digits, seen.phone.get(digits) ?? i);
      if (username) seen.user.set(username, seen.user.get(username) ?? i);
      const ok = !errors.length && !dups.length && role && et;
      plans.push(ok ? { email, username, full_name, role, managers: [...new Set(managers)], locations: [...new Set(locations)], companies: [...new Set(companies)], salary,
        profile: { employee_code: code || null, phone: phone || null, joining_date: joining, department_id: dept, designation: r["designation"]?.trim() || null, employment_type: et ?? "full_time", manager_id: managers[0] ?? null, location_id: locations[0] ?? null } } : null);
      return { row: i, label: full_name || email || `Row ${i + 2}`, status: errors.length ? "invalid" : dups.length ? "duplicate" : "valid", errors: [...errors, ...dups] };
    });

    if (!data.commit) return { rows: results, imported: 0 };
    let imported = 0;
    const db = context.supabase;
    for (const [i, plan] of plans.entries()) {
      if (!plan) continue;
      const res = results[i]!;
      // Random unguessable password; the account is given its real password later through sign-in details.
      const password = `${crypto.randomUUID()}${crypto.randomUUID()}`.slice(0, 64);
      const { data: created, error } = await supabaseAdmin.auth.admin.createUser({ email: plan.email, password, email_confirm: true, user_metadata: { full_name: plan.full_name } });
      if (error || !created.user) { res.status = "failed"; res.errors = [error?.message ?? "Could not create account"]; continue; }
      const uid = created.user.id;
      try {
        const step = (r: { error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`Could not save ${what}`); };
        step(await supabaseAdmin.from("profiles").update({ full_name: plan.full_name, email: plan.email, username: plan.username }).eq("id", uid), "account details");
        step(await supabaseAdmin.from("user_roles").delete().eq("user_id", uid), "role");
        step(await supabaseAdmin.from("user_roles").insert({ user_id: uid, role: plan.role }), "role");
        // Organisation fields are written as the signed-in admin so the existing profile guard and permissions apply.
        step(await db.from("profiles").update(plan.profile).eq("id", uid), "employment details");
        if (plan.managers.length) step(await db.from("employee_managers").upsert(plan.managers.filter((m) => m !== uid).map((m) => ({ employee_id: uid, manager_id: m })), { onConflict: "employee_id,manager_id", ignoreDuplicates: true }), "reporting managers");
        if (plan.locations.length) step(await db.from("employee_locations").upsert(plan.locations.map((x) => ({ user_id: uid, location_id: x })), { onConflict: "user_id,location_id", ignoreDuplicates: true }), "office locations");
        if (plan.companies.length) step(await db.from("user_companies").insert(plan.companies.map((x) => ({ user_id: uid, company_id: x }))), "companies");
        if (plan.salary !== null) step(await db.from("employee_compensation").upsert({ employee_id: uid, basic_salary: plan.salary }), "salary");
        res.status = "imported"; imported++;
      } catch (e) {
        await supabaseAdmin.auth.admin.deleteUser(uid); // roll back this row completely
        res.status = "failed"; res.errors = [e instanceof Error ? e.message : "Could not import"];
      }
    }
    await supabaseAdmin.from("audit_logs").insert({ actor_id: context.userId, action: "bulk_import_users", entity: "profiles",
      details: { total: data.rows.length, imported, skipped: results.filter((r) => r.status !== "imported").length } });
    return { rows: results, imported };
  });

export const importCustomers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => input.parse(d))
  .handler(async ({ data, context }): Promise<ImportResult> => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const existing: { primary_mobile: string; alternate_mobile: string | null; email: string | null; customer_code: string }[] = [];
    for (let from = 0; ; from += 1000) {
      const r = await supabaseAdmin.from("customers").select("primary_mobile, alternate_mobile, email, customer_code").order("id").range(from, from + 999);
      if (r.error) throw new Error("Could not load existing customers.");
      existing.push(...(r.data ?? []));
      if ((r.data ?? []).length < 1000) break;
    }
    const mobiles = new Map<string, string>(); const mails = new Map<string, string>();
    for (const x of existing) {
      for (const m of [x.primary_mobile, x.alternate_mobile]) if (m && normalizeMobile(m)) mobiles.set(normalizeMobile(m), x.customer_code);
      if (x.email) mails.set(norm(x.email), x.customer_code);
    }
    const seenM = new Map<string, number>(); const seenE = new Map<string, number>();
    const valid: { i: number; payload: Record<string, unknown> }[] = [];
    const results: RowResult[] = data.rows.map((r, i) => {
      const parsed = customerInput.omit({ id: true }).safeParse({ full_name: r["full_name"] ?? "", primary_mobile: r["primary_mobile"] ?? "", alternate_mobile: r["alternate_mobile"] ?? "", email: r["email"] ?? "", city: r["city"] ?? "" });
      const errors = parsed.success ? [] : parsed.error.issues.map((x) => x.message === "Required" || x.code === "too_small" ? `${x.path[0] === "full_name" ? "Customer Name" : String(x.path[0])} is required` : x.message);
      const dups: string[] = [];
      const nums = [r["primary_mobile"], r["alternate_mobile"]].map((m) => normalizeMobile(m ?? "")).filter((m) => m.length >= 6);
      for (const m of nums) {
        if (mobiles.has(m)) dups.push(`Mobile ${m} matches existing customer ${mobiles.get(m)}`);
        else if (seenM.has(m) && seenM.get(m) !== i) dups.push(`Mobile ${m} repeats row ${seenM.get(m)! + 2}`);
      }
      const mail = norm(r["email"] ?? "");
      if (mail) { if (mails.has(mail)) dups.push(`Email matches existing customer ${mails.get(mail)}`); else if (seenE.has(mail)) dups.push(`Email repeats row ${seenE.get(mail)! + 2}`); }
      for (const m of nums) if (!seenM.has(m)) seenM.set(m, i);
      if (mail && !seenE.has(mail)) seenE.set(mail, i);
      if (!errors.length && !dups.length && parsed.success) valid.push({ i, payload: parsed.data });
      return { row: i, label: r["full_name"] || `Row ${i + 2}`, status: errors.length ? "invalid" : dups.length ? "duplicate" : "valid", errors: [...errors, ...dups] };
    });
    if (!data.commit || !valid.length) return { rows: results, imported: 0 };
    // One database transaction: either every valid row is saved or none are.
    const { error } = await context.supabase.rpc("wifs_import_customers", { _rows: valid.map((v) => v.payload) as never });
    if (error) throw new Error(error.message.includes("DUPLICATE_MOBILE") ? "A customer with one of these mobiles was added meanwhile. Check again and retry." : "Import failed; no customers were saved.");
    for (const v of valid) results[v.i]!.status = "imported";
    await supabaseAdmin.from("audit_logs").insert({ actor_id: context.userId, action: "bulk_import_customers", entity: "customers",
      details: { total: data.rows.length, imported: valid.length, skipped: data.rows.length - valid.length } });
    return { rows: results, imported: valid.length };
  });
