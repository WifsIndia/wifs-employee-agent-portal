import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/settings/shared";
import { MultiSearchSelect, SearchSelect } from "@/components/ui/search-select";
import { useUserRoles } from "@/lib/user-order";
import { CODE_STATUSES, label } from "@/lib/business";
import { formatDate } from "@/lib/format";

const CODE_ERRORS: Record<string, string> = {
  DUPLICATE_AGENT_CODE: "This code is already used by someone else at that company.",
  CODE_EXISTS: "This user already has a current code at that company. Edit it instead.",
  ADO_ROLE_REQUIRED: "The chosen ADO must have the ADO role.",
  ADO_SELF: "A user cannot be their own ADO.",
  CODE_REQUIRED: "Choose a company and enter the code.",
  NOT_PARTNER: "Choose a partner company.",
};
const codeError = (e: unknown) => {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  return Object.entries(CODE_ERRORS).find(([k]) => m.includes(k))?.[1] ?? "Could not save the partner code.";
};

function usePartnerCompanies() {
  return useQuery({ queryKey: ["partner-companies"], queryFn: async () => {
    const r = await supabase.from("companies").select("id, name, active").eq("kind", "partner").order("name");
    if (r.error) throw r.error; return r.data;
  } });
}

/** Admin-only: agent codes, status and ADO per partner company. ADO changes keep the old row with an end date. */
export function PartnerCodesEditor({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const companies = usePartnerCompanies();
  const roles = useUserRoles().data ?? {};
  const codes = useQuery({ queryKey: ["partner-codes", userId], queryFn: async () => {
    const r = await supabase.rpc("wifs_partner_people"); if (r.error) throw r.error;
    return (r.data ?? []).filter((x) => x.user_id === userId);
  } });
  const ados = useQuery({ queryKey: ["ado-people"], queryFn: async () => {
    const r = await supabase.from("profiles").select("id, full_name").is("deleted_at", null).order("full_name"); if (r.error) throw r.error; return r.data;
  } });
  const blank = { id: "", company_id: "", agent_code: "", status: "ACTIVE", ado_id: "" };
  const [f, setF] = useState(blank);
  const refresh = () => qc.invalidateQueries({ queryKey: ["partner-codes"] });
  const save = async () => {
    try {
      const r = await supabase.rpc("wifs_save_partner_code", { _payload: { ...f, user_id: userId } });
      if (r.error) throw r.error;
      const warning = (r.data as { warning?: string } | null)?.warning;
      if (warning === "ADO_HAS_NO_CODE") toast.warning("Saved. Note: the chosen ADO has no active code at this company.");
      else toast.success("Partner code saved");
      setF(blank); await refresh();
    } catch (e) { toast.error(codeError(e)); }
  };
  const end = async (id: string) => {
    const r = await supabase.rpc("wifs_end_partner_code", { _id: id });
    if (r.error) { toast.error(codeError(r.error)); return; }
    toast.success("Code ended and kept in history"); await refresh();
  };
  const current = (codes.data ?? []).filter((c) => !c.end_date);
  const past = (codes.data ?? []).filter((c) => c.end_date);
  const adoOptions = (ados.data ?? []).filter((p) => roles[p.id] === "ado" && p.id !== userId).map((p) => ({ value: p.id, label: p.full_name }));
  return (
    <div className="space-y-3 rounded-lg border border-border p-3 sm:col-span-2">
      <p className="text-sm font-medium">Partner codes (agent code and ADO per company)</p>
      {current.length ? <ul className="space-y-2 text-sm">{current.map((c) => (
        <li key={c.code_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border pb-2 sm:flex">
          <span className="min-w-0 flex-1"><b>{c.company_name}</b> · {c.agent_code} · {label(c.status)} · ADO: {c.ado_name ?? "None"} · since {formatDate(c.start_date)}</span>
          <span className="flex shrink-0 gap-1">
            <Button size="sm" variant="outline" onClick={() => setF({ id: c.code_id, company_id: c.company_id, agent_code: c.agent_code, status: c.status, ado_id: c.ado_id ?? "" })}>Edit</Button>
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => end(c.code_id)}>End</Button>
          </span>
        </li>))}</ul> : <p className="text-xs text-muted-foreground">No partner codes yet.</p>}
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Partner company">
          <SearchSelect aria-label="Partner company" disabled={!!f.id} value={f.company_id} onChange={(v) => setF({ ...f, company_id: v })}
            options={(companies.data ?? []).filter((c) => c.active || c.id === f.company_id).map((c) => ({ value: c.id, label: c.name }))} />
        </Field>
        <Field label="Agent code"><Input value={f.agent_code} maxLength={60} onChange={(e) => setF({ ...f, agent_code: e.target.value })} /></Field>
        <Field label="Status">
          <NativeSelect value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{CODE_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</NativeSelect>
        </Field>
        <Field label="ADO for this company">
          <SearchSelect aria-label="ADO for this company" noneLabel="No ADO" value={f.ado_id} onChange={(v) => setF({ ...f, ado_id: v })} options={adoOptions} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={save} disabled={!f.company_id || !f.agent_code.trim()}>{f.id ? "Update code" : "Add code"}</Button>
        {f.id && <Button size="sm" variant="outline" onClick={() => setF(blank)}>Cancel</Button>}
      </div>
      <p className="text-xs text-muted-foreground">Changing the ADO ends the old row (kept in history) and starts a new one today. The ADO sees this user's leads for that company and leads with company "Not decided".</p>
      {past.length > 0 && <details className="text-xs"><summary className="cursor-pointer">History ({past.length})</summary><ul className="mt-1 space-y-1">{past.map((c) => <li key={c.code_id}>{c.company_name} · {c.agent_code} · ADO: {c.ado_name ?? "None"} · {formatDate(c.start_date)} – {formatDate(c.end_date!)}</li>)}</ul></details>}
    </div>
  );
}

/** Admin-only: which partner companies a Company Manager can see. Separate from staff company access. */
export function CompanyManagerLinks({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const companies = usePartnerCompanies();
  const links = useQuery({ queryKey: ["cm-links", userId], queryFn: async () => {
    const r = await supabase.from("company_manager_companies").select("company_id").eq("user_id", userId); if (r.error) throw r.error;
    return r.data.map((x) => x.company_id);
  } });
  const [value, setValue] = useState<string[] | null>(null);
  const selected = value ?? links.data ?? [];
  const save = async () => {
    const old = links.data ?? [];
    const add = selected.filter((x) => !old.includes(x)); const remove = old.filter((x) => !selected.includes(x));
    if (add.length) { const r = await supabase.from("company_manager_companies").insert(add.map((company_id) => ({ user_id: userId, company_id }))); if (r.error) { toast.error("Could not save partner companies."); return; } }
    if (remove.length) { const r = await supabase.from("company_manager_companies").delete().eq("user_id", userId).in("company_id", remove); if (r.error) { toast.error("Could not save partner companies."); return; } }
    toast.success("Partner companies saved"); setValue(null); await qc.invalidateQueries({ queryKey: ["cm-links", userId] });
  };
  return (
    <div className="space-y-2 rounded-lg border border-border p-3 sm:col-span-2">
      <p className="text-sm font-medium">Company Manager — partner companies</p>
      <MultiSearchSelect aria-label="Company Manager partner companies" value={selected} onChange={setValue} placeholder="Search partner companies…"
        options={(companies.data ?? []).map((c) => ({ value: c.id, label: c.name + (c.active ? "" : " (inactive)") }))} />
      <p className="text-xs text-muted-foreground">They see only leads for these companies, with customer name, mobile and city. Save the role first, then the companies.</p>
      <Button size="sm" onClick={save} disabled={value === null}>Save partner companies</Button>
    </div>
  );
}
