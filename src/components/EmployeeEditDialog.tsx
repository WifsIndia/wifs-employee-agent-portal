import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth, type AppRole } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/settings/shared";
import { MultiSearchSelect, SearchSelect } from "@/components/ui/search-select";
import { EMPLOYMENT_TYPES, MIN_PASSWORD, ROLE_LABELS } from "@/lib/employment";
import { useServerFn } from "@tanstack/react-start";
import { updateCredentials } from "@/lib/employees.functions";
import { CompanyManagerLinks, PartnerCodesEditor } from "@/components/partners/UserPartnerLinks";
import { isReportingManagerAllowed, reportingAssignmentsChanged } from "@/lib/reporting";
import { orderUsers } from "@/lib/user-order";
import {
  canEditSupportAssignments,
  isSupportHelperRole,
  isSupportSubjectRole,
  planSupportAssignmentChanges,
  type SupportAssignmentOperation,
} from "@/lib/support-assignment-plan";

export const ASSIGNABLE_ROLES: AppRole[] = ["employee", "agent", "ado", "manager", "hr", "admin", "company_manager"];
export const ROLE_ORDER: AppRole[] = ["super_admin", "admin", "hr", "manager", "ado", "agent", "employee", "company_manager"];

export type EmpRow = {
  id: string; full_name: string; email: string; username?: string | null; phone: string | null; employee_code: string | null;
  designation: string | null; department_id: string | null; manager_id: string | null;
  joining_date: string | null; status: "active" | "inactive"; location_id?: string | null;
  employment_type?: string; leave_policy_id?: string | null; role: AppRole;
};

type SupportAssignmentRow = Database["public"]["Tables"]["support_assignments"]["Row"];

function supportMutationError(message: string): Error {
  if (message.includes("SUPPORT_ASSIGNMENT_CHANGE_NOT_ALLOWED")) return new Error("Only Admin or Super Admin can change support helpers.");
  if (message.includes("SUPPORT_ASSIGNMENT_REASON_REQUIRED")) return new Error("Enter a reason for changing support helpers.");
  if (message.includes("SUPPORT_HELPER_ALREADY_ACTIVE")) return new Error("That helper is already active for this user.");
  if (message.includes("SUPPORT_HELPER_NOT_ACTIVE")) return new Error("The active helper list changed. Reload this user and try again.");
  return new Error("Could not save support helpers. Refresh the user and try again.");
}

async function saveSupportOperation(subjectId: string, reason: string, operation: SupportAssignmentOperation) {
  if (operation.type === "add") {
    const { error } = await supabase.rpc("wifs_support_add_helper", {
      _subject: subjectId, _helper: operation.helper_id, _reason: reason, _is_primary: operation.is_primary,
    });
    if (error) throw supportMutationError(error.message);
  } else if (operation.type === "remove") {
    const { error } = await supabase.rpc("wifs_support_remove_helper", {
      _subject: subjectId, _helper: operation.helper_id, _reason: reason,
    });
    if (error) throw supportMutationError(error.message);
  } else if (operation.type === "transfer") {
    const { error } = await supabase.rpc("wifs_support_transfer_helper", {
      _subject: subjectId, _old_helper: operation.old_helper, _new_helper: operation.new_helper, _reason: reason,
    });
    if (error) throw supportMutationError(error.message);
  } else if (operation.type === "change-primary") {
    const { error } = await supabase.rpc("wifs_support_change_primary", {
      _subject: subjectId, _helper: operation.helper_id, _reason: reason,
    });
    if (error) throw supportMutationError(error.message);
  } else {
    const { error: closeError } = await supabase.rpc("wifs_support_remove_helper", {
      _subject: subjectId, _helper: operation.helper_id, _reason: reason,
    });
    if (closeError) throw supportMutationError(closeError.message);
    const { error: reopenError } = await supabase.rpc("wifs_support_add_helper", {
      _subject: subjectId, _helper: operation.helper_id, _reason: reason, _is_primary: false,
    });
    if (reopenError) throw supportMutationError(reopenError.message);
  }
}

/** Shared org-assignment editor used by Users page and Super Admin Staff settings. */
export function EmployeeEditDialog({ row, people, onClose, onSaved }: {
  row: EmpRow; people: EmpRow[]; onClose: () => void; onSaved: () => void;
}) {
  const { hasRole, roles, user } = useAuth();
  const isSuper = roles.includes("super_admin");
  const isAdmin = hasRole("admin");
  const isSelf = row.id === user?.id;
  const canRole = isAdmin && !isSelf && (isSuper || row.role !== "super_admin");
  const [f, setF] = useState(row);
  const [companies, setCompanies] = useState<string[]>([]);
  const [locIds, setLocIds] = useState<string[]>([]);
  const [managers, setManagers] = useState<string[]>(row.manager_id ? [row.manager_id] : []);
  const [reportingReason, setReportingReason] = useState("");
  const [supportHelperIds, setSupportHelperIds] = useState<string[]>([]);
  const [primarySupportHelperId, setPrimarySupportHelperId] = useState("");
  const [supportReason, setSupportReason] = useState("");
  const canLoc = isSuper || (isAdmin && !isSelf);
  const canPolicy = isSuper || (hasRole("admin", "hr") && !isSelf);
  const [comp, setComp] = useState({ basic_salary: 0, allowances: 0, deductions: 0, payment_mode: "bank", bank_name: "", account_holder: "", account_number: "", ifsc: "", upi_id: "", paid_leave_allowance: "", bond: "", employment_description: "" });
  const [saving, setSaving] = useState(false);
  const [newPw, setNewPw] = useState("");
  const setCreds = useServerFn(updateCredentials);
  const qc = useQueryClient();

  const meta = useQuery({
    queryKey: ["emp-edit-meta", row.id],
    queryFn: async () => {
      const supportRequest = isSupportSubjectRole(row.role)
        ? supabase.rpc("wifs_support_active_helpers", { _subject: row.id })
        : Promise.resolve({ data: [] as SupportAssignmentRow[], error: null });
      const [d, l, c, uc, lp, el, ec, em, support] = await Promise.all([
        supabase.from("departments").select("id, name").order("name"),
        supabase.from("office_locations").select("id, name, active").order("name"),
        supabase.from("companies").select("id, name, active").order("name"),
        supabase.from("user_companies").select("company_id").eq("user_id", row.id),
        supabase.from("leave_policy_sets").select("id, name, active").order("name"),
        supabase.from("employee_locations").select("location_id").eq("user_id", row.id),
        isSuper ? supabase.from("employee_compensation").select("*").eq("employee_id", row.id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from("employee_managers").select("manager_id").eq("employee_id", row.id),
        supportRequest,
      ]);
      return {
        depts: d.data ?? [], locs: l.data ?? [], companies: c.data ?? [], mine: (uc.data ?? []).map((x) => x.company_id),
        policies: lp.data ?? [], myLocs: (el.data ?? []).map((x) => x.location_id), comp: ec.data,
        managers: (em.data ?? []).map((x) => x.manager_id), supportAssignments: support.data ?? [], supportError: !!support.error,
      };
    },
  });
  const history = useQuery({
    queryKey: ["reporting-history", row.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reporting_history")
        .select("id, manager_id, is_primary, start_date, end_date, created_by, reason, created_at")
        .eq("employee_id", row.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  useEffect(() => {
    if (!meta.data) return;
    setCompanies(meta.data.mine);
    setLocIds(meta.data.myLocs);
    const m = meta.data.managers;
    // Primary manager first; it is kept on the profile for older screens.
    setManagers(row.manager_id ? [row.manager_id, ...m.filter((x) => x !== row.manager_id)] : m);
    if (isSupportSubjectRole(row.role) && !meta.data.supportError) {
      const activeSupport = meta.data.supportAssignments;
      setSupportHelperIds(activeSupport.map((assignment) => assignment.helper_id));
      setPrimarySupportHelperId(activeSupport.find((assignment) => assignment.is_primary)?.helper_id ?? "");
    }
    if (meta.data.comp) {
      const c = meta.data.comp;
      setComp({ basic_salary: Number(c.basic_salary), allowances: Number(c.allowances), deductions: Number(c.deductions), payment_mode: c.payment_mode, bank_name: c.bank_name ?? "", account_holder: c.account_holder ?? "", account_number: c.account_number ?? "", ifsc: c.ifsc ?? "", upi_id: c.upi_id ?? "", paid_leave_allowance: c.paid_leave_allowance == null ? "" : String(c.paid_leave_allowance), bond: c.bond ?? "", employment_description: c.employment_description ?? "" });
    }
  }, [meta.data]);

  const supervisors = people.filter((p) =>
    p.id !== row.id && (isReportingManagerAllowed(f.role, p.role) || managers.includes(p.id)),
  );

  const supportVisible = isSupportSubjectRole(row.role);
  const canEditSupport = canEditSupportAssignments(isAdmin, row.role, f.role);
  const currentSupportAssignments = meta.data?.supportAssignments ?? [];
  const supportReady = !!meta.data && !meta.data.supportError;
  const supportRoleMap = Object.fromEntries(people.map((person) => [person.id, person.role])) as Record<string, AppRole>;
  const supportOptions = orderUsers(
    people.filter((person) => person.id !== row.id && isSupportHelperRole(person.role)),
    supportRoleMap,
    (person) => person.id,
    (person) => person.full_name,
  ).map((person) => ({
    value: person.id,
    label: person.full_name || person.email,
    hint: person.role === "manager" ? "WIFS Manager" : ROLE_LABELS[person.role],
  }));
  const currentPrimarySupportHelperId = currentSupportAssignments.find((assignment) => assignment.is_primary)?.helper_id ?? "";
  const supportPlan = canEditSupport && supportReady
    ? planSupportAssignmentChanges(currentSupportAssignments, supportHelperIds, primarySupportHelperId)
    : [];
  const supportChanged = supportPlan.length > 0;
  const activeSupportSummary = currentSupportAssignments.map((assignment) => {
    const helper = people.find((person) => person.id === assignment.helper_id);
    return `${helper?.full_name ?? "User not available"}${assignment.is_primary ? " (Primary)" : ""}`;
  }).join(", ");

  const canManagers = isAdmin && (!isSelf || isSuper);
  const currentManagerIds = Array.from(new Set([...(row.manager_id ? [row.manager_id] : []), ...(meta.data?.managers ?? [])]));
  const reportingChanged = canManagers && reportingAssignmentsChanged(row.manager_id, currentManagerIds, managers);
  const incompatibleManagers = managers.filter((id) => {
    const assigned = people.find((person) => person.id === id);
    return assigned && !isReportingManagerAllowed(f.role, assigned.role);
  });
  const save = async () => {
    if (reportingChanged && !reportingReason.trim()) {
      toast.error("Enter a reason for changing reporting managers.");
      return;
    }
    if (supportChanged && !supportReason.trim()) {
      toast.error("Enter a reason for changing support helpers.");
      return;
    }
    setSaving(true);
    try {
      const upd: Database["public"]["Tables"]["profiles"]["Update"] = {
        full_name: f.full_name.trim(), phone: f.phone || null, employee_code: f.employee_code || null,
        designation: f.designation || null, department_id: f.department_id || null,
        joining_date: f.joining_date || null, status: f.status,
      };
      // Sign-in details (username, email, password) are Super Admin only and go through the server.
      if (isSuper) {
        const uname = (f.username ?? "").trim().toLowerCase();
        const email = f.email.trim().toLowerCase();
        if (!uname && row.username) throw new Error("Username cannot be removed once set.");
        if (uname && !/^[a-z0-9._-]{3,30}$/.test(uname)) throw new Error("Username must be 3–30 letters, numbers, dots, dashes or underscores.");
        if (newPw && newPw.length < MIN_PASSWORD) throw new Error(`Password must be at least ${MIN_PASSWORD} characters.`);
        const creds = {
          id: row.id,
          ...(uname && uname !== (row.username ?? "") ? { username: uname } : {}),
          ...(email && email !== row.email.toLowerCase() ? { email } : {}),
          ...(newPw ? { password: newPw } : {}),
        };
        if (Object.keys(creds).length > 1) await setCreds({ data: creds });
      }
      if (isSuper) { upd.location_id = f.location_id || null; upd.employment_type = f.employment_type || "full_time"; }
      if (canPolicy && (f.leave_policy_id ?? null) !== (row.leave_policy_id ?? null)) upd.leave_policy_id = f.leave_policy_id || null;

      const nextRole = canRole && f.role !== row.role ? f.role : null;
      if (reportingChanged || nextRole) {
        const args: Database["public"]["Functions"]["wifs_update_user_reporting"]["Args"] = {
          _employee: row.id,
          _manager_ids: canManagers ? managers : currentManagerIds,
          _reason: reportingChanged ? reportingReason.trim() : "",
          ...(nextRole ? { _new_role: nextRole } : {}),
        };
        const { error: reportingError } = await supabase.rpc("wifs_update_user_reporting", args);
        if (reportingError) {
          const message = reportingError.message;
          if (message.includes("REPORTING_REASON_REQUIRED")) throw new Error("Enter a reason for changing reporting managers.");
          if (message.includes("REPORTING_CYCLE")) throw new Error("This reporting change would create a circular reporting chain.");
          if (message.includes("REPORTING_ROLE_CHANGE_CONFLICT")) throw new Error("This role cannot be used while the user's current reporting links remain assigned.");
          if (message.includes("INVALID_REPORTING_MANAGER")) throw new Error("Choose reporting managers allowed for this user's role.");
          if (message.includes("ONLY_SUPER_ADMIN")) throw new Error("Only Super Admin can assign the Super Admin role.");
          if (message.includes("SUPER_ADMIN_PROTECTED")) throw new Error("The Super Admin role cannot be changed here.");
          if (message.includes("REPORTING_CHANGE_NOT_ALLOWED")) throw new Error("Only Admin or Super Admin can change reporting managers.");
          throw new Error("Could not save reporting managers or role.");
        }
      }
      const { data: saved, error } = await supabase.from("profiles").update(upd).eq("id", row.id).select("id, leave_policy_id");
      if (error) throw new Error(error.code === "23505" ? "That username is already taken." : error.message.includes("NOT_ALLOWED_LEAVE_POLICY") ? "You don't have permission to assign this user's leave policy." : "Could not save user details.");
      if (!saved?.length) throw new Error("You don't have permission to update this user.");
      if ("leave_policy_id" in upd && saved[0]!.leave_policy_id !== upd.leave_policy_id) throw new Error("The leave policy could not be saved.");

      for (const operation of supportPlan) await saveSupportOperation(row.id, supportReason.trim(), operation);

      if (isAdmin && !isSelf || isSuper) {
        const before = new Set(meta.data?.mine ?? []);
        const after = new Set(companies);
        const add = companies.filter((c) => !before.has(c)).map((company_id) => ({ user_id: row.id, company_id }));
        const remove = [...before].filter((c) => !after.has(c));
        if (add.length) { const r = await supabase.from("user_companies").insert(add); if (r.error) throw new Error("Could not update companies."); }
        if (remove.length) await supabase.from("user_companies").delete().eq("user_id", row.id).in("company_id", remove);
      }

      if (canLoc) {
        const primary = isSuper ? f.location_id : row.location_id;
        if (primary && !locIds.includes(primary)) locIds.push(primary);
        const before = new Set(meta.data?.myLocs ?? []);
        const after = new Set(locIds);
        const add = locIds.filter((l) => !before.has(l)).map((location_id) => ({ user_id: row.id, location_id }));
        const remove = [...before].filter((l) => !after.has(l));
        if (add.length) { const r = await supabase.from("employee_locations").insert(add); if (r.error) throw new Error("You don't have permission to change office locations."); }
        if (remove.length) { const r = await supabase.from("employee_locations").delete().eq("user_id", row.id).in("location_id", remove); if (r.error) throw new Error("Could not update office locations."); }
      }

      if (isSuper) {
        if (comp.basic_salary < 0 || comp.allowances < 0 || comp.deductions < 0 || (comp.paid_leave_allowance !== "" && (Number(comp.paid_leave_allowance) < 0 || Number(comp.paid_leave_allowance) > 365))) throw new Error("Salary and leave values must be valid positive numbers.");
        if (comp.ifsc && !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(comp.ifsc.trim())) throw new Error("IFSC code looks invalid (e.g. SBIN0001234).");
        if (comp.bond.length > 500 || comp.employment_description.length > 2000) throw new Error("Bond or description is too long.");
        comp.ifsc = comp.ifsc.trim().toUpperCase();
        const r = await supabase.from("employee_compensation").upsert({ employee_id: row.id, ...comp, bank_name: comp.bank_name || null, account_holder: comp.account_holder || null, account_number: comp.account_number || null, ifsc: comp.ifsc || null, upi_id: comp.upi_id || null, paid_leave_allowance: comp.paid_leave_allowance === "" ? null : Number(comp.paid_leave_allowance), bond: comp.bond.trim() || null, employment_description: comp.employment_description.trim() || null });
        if (r.error) throw new Error("Could not save salary details.");
      }
      for (const k of ["team-links", "my-assignments", "leave-balances", "my-leave-policy", "people", "emp-edit-meta", "reporting-history", "employees"]) qc.invalidateQueries({ queryKey: [k] });
      toast.success("User updated");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
      if (supportChanged) await qc.invalidateQueries({ queryKey: ["emp-edit-meta", row.id] });
    } finally {
      setSaving(false);
    }
  };

  const d = meta.data;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>Edit user</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" className="sm:col-span-2"><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
          <Field label="Username"><Input autoCapitalize="none" disabled={!isSuper} value={f.username ?? ""} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase() })} placeholder="Used to sign in" /></Field>
          <Field label="Email"><Input type="email" disabled={!isSuper} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          {isSuper && (
            <Field label="New password (leave blank to keep)" className="sm:col-span-2">
              <Input type="text" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="At least 8 characters" />
            </Field>
          )}
          <Field label="Employee ID"><Input value={f.employee_code ?? ""} onChange={(e) => setF({ ...f, employee_code: e.target.value })} /></Field>
          <Field label="Phone"><Input value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Designation"><Input value={f.designation ?? ""} onChange={(e) => setF({ ...f, designation: e.target.value })} /></Field>
          <Field label="Joining date"><Input type="date" value={f.joining_date ?? ""} onChange={(e) => setF({ ...f, joining_date: e.target.value })} /></Field>
          <Field label="Department">
            <SearchSelect aria-label="Department" noneLabel="None" value={f.department_id} onChange={(v) => setF({ ...f, department_id: v || null })}
              options={(d?.depts ?? []).map((x) => ({ value: x.id, label: x.name }))} />
          </Field>
          <Field label="Role">
            <SearchSelect aria-label="Role" disabled={!canRole} value={f.role} onChange={(v) => v && setF({ ...f, role: v as AppRole })}
              options={[...(row.role === "super_admin" ? (["super_admin"] as AppRole[]) : []), ...ASSIGNABLE_ROLES].map((r) => ({ value: r, label: ROLE_LABELS[r] }))} />
            {!canRole && <p className="text-xs text-muted-foreground">{isSelf ? "You can't change your own role." : "Only Admin can change roles."}</p>}
          </Field>
          <Field label={f.role === "agent" ? "Assigned ADOs / reporting managers" : "Reporting managers"} className="sm:col-span-2">
            <MultiSearchSelect byRole aria-label="Reporting managers" disabled={!canManagers} value={managers} onChange={setManagers}
              placeholder="Search users…"
              options={supervisors.map((m) => ({ value: m.id, label: m.full_name, hint: `${ROLE_LABELS[m.role]}${managers.includes(m.id) && !isReportingManagerAllowed(f.role, m.role) ? " · existing link" : ""}` }))} />
            <p className="text-xs text-muted-foreground">
              {canManagers ? "The first selected person is the primary manager. Choose people allowed for this user's role." : "Only Admin or Super Admin can change reporting managers."}
            </p>
            {incompatibleManagers.length > 0 && <p className="text-xs text-muted-foreground">Some existing links do not match this role's rules. They are preserved until you change them; role changes must use valid links.</p>}
            {reportingChanged && <Field label="Reason for reporting change"><Textarea maxLength={1000} value={reportingReason} onChange={(event) => setReportingReason(event.target.value)} placeholder="Why are these reporting managers changing?" /></Field>}
          </Field>
          {supportVisible && (
            <section className="space-y-3 border-t border-border pt-3 sm:col-span-2" aria-label="Support helpers">
              <h3 className="text-sm font-medium">Support assignments</h3>
              <p className="text-xs text-muted-foreground">
                Active helpers: {meta.isLoading ? "Loading…" : meta.data?.supportError ? "Unavailable" : activeSupportSummary || "None"}
              </p>
              <Field label="Support Helpers">
                <MultiSearchSelect
                  aria-label="Support Helpers"
                  disabled={!canEditSupport || !supportReady}
                  value={supportHelperIds}
                  onChange={(ids) => {
                    setSupportHelperIds(ids);
                    if (primarySupportHelperId && !ids.includes(primarySupportHelperId)) setPrimarySupportHelperId("");
                  }}
                  placeholder="Search employees, WIFS Managers and Company Managers…"
                  options={supportOptions}
                />
              </Field>
              <Field label="Primary support helper (optional)">
                <SearchSelect
                  aria-label="Primary support helper"
                  noneLabel="None"
                  value={primarySupportHelperId}
                  disabled={!canEditSupport || !supportReady || supportHelperIds.length === 0}
                  onChange={setPrimarySupportHelperId}
                  options={supportOptions.filter((option) => supportHelperIds.includes(option.value))}
                />
              </Field>
              {!isAdmin && <p className="text-xs text-muted-foreground">Only Admin or Super Admin can edit support helpers.</p>}
              {isAdmin && !isSupportSubjectRole(f.role) && <p className="text-xs text-muted-foreground">Save the subject's role change before editing support helpers.</p>}
              {supportVisible && meta.data?.supportError && <p className="text-xs text-destructive">Support helpers could not be loaded. Refresh and try again.</p>}
              {supportChanged && <Field label="Reason for support helper change"><Textarea maxLength={1000} value={supportReason} onChange={(event) => setSupportReason(event.target.value)} placeholder="Why are these support helpers changing?" /></Field>}
            </section>
          )}
          <Field label="Status">
            <NativeSelect value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as EmpRow["status"] })}>
              <option value="active">Active</option><option value="inactive">Inactive</option>
            </NativeSelect>
          </Field>
          <Field label="Employment type">
            <NativeSelect disabled={!isSuper} value={f.employment_type ?? "full_time"} onChange={(e) => setF({ ...f, employment_type: e.target.value })}>
              {EMPLOYMENT_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              {f.employment_type && !EMPLOYMENT_TYPES.some(([k]) => k === f.employment_type) && <option value={f.employment_type}>{f.employment_type.replace(/_/g, " ")}</option>}
            </NativeSelect>
          </Field>
          <Field label="Company access" className="sm:col-span-2">
            {!d?.companies.length ? <p className="text-xs text-muted-foreground">No companies set up yet.</p> : (
              <MultiSearchSelect aria-label="Company access" selectAll disabled={isSelf && !isSuper} value={companies} onChange={setCompanies}
                placeholder="Search companies…"
                options={d.companies.map((c) => ({ value: c.id, label: c.name + (c.active ? "" : " (inactive)") }))} />
            )}
            <p className="text-xs text-muted-foreground">Select all ticks the companies listed now; companies added later must be given separately.</p>
          </Field>
          {isAdmin && (f.role === "agent" || f.role === "ado" || row.role === "agent" || row.role === "ado") && <PartnerCodesEditor userId={row.id} />}
          {isAdmin && (f.role === "company_manager" || row.role === "company_manager") && <CompanyManagerLinks userId={row.id} />}
          <Field label="Leave policy">
            <SearchSelect aria-label="Leave policy" disabled={!canPolicy} noneLabel="None" value={f.leave_policy_id} onChange={(v) => setF({ ...f, leave_policy_id: v || null })}
              options={(d?.policies ?? []).filter((p) => p.active || p.id === f.leave_policy_id).map((p) => ({ value: p.id, label: p.name + (p.active ? "" : " (inactive)") }))} />
            {isSelf && !isSuper && <p className="text-xs text-muted-foreground">You can't change your own leave policy.</p>}
          </Field>
          <div className="space-y-3 rounded-lg border border-border p-3 sm:col-span-2">
            <p className="text-sm font-medium">Office locations</p>
            {!d?.locs.length ? <p className="text-xs text-muted-foreground">No locations set up yet.</p> : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Primary office">
                  <SearchSelect aria-label="Primary office" disabled={!isSuper} noneLabel="None" value={f.location_id}
                    onChange={(v) => { setF({ ...f, location_id: v || null }); if (v && !locIds.includes(v)) setLocIds([...locIds, v]); }}
                    options={d.locs.map((x) => ({ value: x.id, label: x.name + (x.active ? "" : " (inactive)") }))} />
                </Field>
                <Field label="Authorized for check-in">
                  <MultiSearchSelect aria-label="Authorized office locations" disabled={!canLoc} value={locIds}
                    onChange={(v) => setLocIds(f.location_id && !v.includes(f.location_id) ? [...v, f.location_id] : v)}
                    placeholder="Search locations…"
                    options={d.locs.map((x) => ({ value: x.id, label: x.name + (x.active ? "" : " (inactive)") }))} />
                </Field>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {isSelf && !isSuper ? "You can't change your own locations." : "The primary office is always authorized. The user can check in and out only within these offices' GPS areas."}
            </p>
          </div>
          {isSuper && (
            <div className="grid gap-3 rounded-lg border border-border p-3 sm:col-span-2 sm:grid-cols-3">
              <p className="text-sm font-medium sm:col-span-3">Salary, bank & employment terms (Super Admin only)</p>
              <Field label="Salary (basic, monthly)"><Input type="number" value={comp.basic_salary} onChange={(e) => setComp({ ...comp, basic_salary: Number(e.target.value) })} /></Field>
              <Field label="Allowances"><Input type="number" value={comp.allowances} onChange={(e) => setComp({ ...comp, allowances: Number(e.target.value) })} /></Field>
              <Field label="Other deductions"><Input type="number" value={comp.deductions} onChange={(e) => setComp({ ...comp, deductions: Number(e.target.value) })} /></Field>
              <Field label="Payment mode">
                <NativeSelect value={comp.payment_mode} onChange={(e) => setComp({ ...comp, payment_mode: e.target.value })}>
                  <option value="bank">Bank transfer</option><option value="upi">UPI</option><option value="cash">Cash</option>
                </NativeSelect>
              </Field>
              <Field label="Bank name"><Input value={comp.bank_name} onChange={(e) => setComp({ ...comp, bank_name: e.target.value })} /></Field>
              <Field label="Account holder"><Input value={comp.account_holder} onChange={(e) => setComp({ ...comp, account_holder: e.target.value })} /></Field>
              <Field label="Account number"><Input value={comp.account_number} onChange={(e) => setComp({ ...comp, account_number: e.target.value })} /></Field>
              <Field label="IFSC"><Input value={comp.ifsc} onChange={(e) => setComp({ ...comp, ifsc: e.target.value })} /></Field>
              <Field label="UPI ID"><Input value={comp.upi_id} onChange={(e) => setComp({ ...comp, upi_id: e.target.value })} /></Field>
              <Field label="Paid leave allowance (days/year)"><Input type="number" min={0} value={comp.paid_leave_allowance} onChange={(e) => setComp({ ...comp, paid_leave_allowance: e.target.value })} /></Field>
              <Field label="Bond" className="sm:col-span-2"><Input maxLength={500} placeholder="e.g. 1 year service bond" value={comp.bond} onChange={(e) => setComp({ ...comp, bond: e.target.value })} /></Field>
              <Field label="Employment description" className="sm:col-span-3"><textarea maxLength={2000} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={comp.employment_description} onChange={(e) => setComp({ ...comp, employment_description: e.target.value })} /></Field>
            </div>
          )}
          <section className="space-y-2 border-t border-border pt-3 sm:col-span-2" aria-label="Reporting history">
            <h3 className="text-sm font-medium">Reporting history</h3>
            {history.isLoading ? <p className="text-xs text-muted-foreground">Loading history…</p> : history.error ? <p className="text-xs text-muted-foreground">History is unavailable.</p> : history.data?.length ? (
              <ol className="space-y-2">
                {history.data.map((entry) => (
                  <li key={entry.id} className="border-l-2 border-border pl-3 text-xs">
                    <p className="font-medium">{people.find((person) => person.id === entry.manager_id)?.full_name ?? "User not available"} · {entry.is_primary ? "Primary" : "Additional"}</p>
                    <p className="text-muted-foreground">{entry.start_date} – {entry.end_date ?? "Current"}</p>
                    <p>{entry.reason}</p>
                    <p className="text-muted-foreground">Recorded {new Date(entry.created_at).toLocaleString()} by {people.find((person) => person.id === entry.created_by)?.full_name ?? "Earlier record"}</p>
                  </li>
                ))}
              </ol>
            ) : <p className="text-xs text-muted-foreground">No reporting history.</p>}
          </section>
        </div>
        {canManagers && meta.isError && <p className="text-xs text-destructive">Reporting details could not be loaded. Try again before saving.</p>}
        <Button onClick={save} disabled={saving || (canManagers && !meta.isSuccess) || (reportingChanged && !reportingReason.trim()) || (supportChanged && !supportReason.trim())}>Save changes</Button>
      </DialogContent>
    </Dialog>
  );
}
