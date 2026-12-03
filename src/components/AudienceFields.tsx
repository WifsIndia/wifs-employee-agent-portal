import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/auth";
import { ROLE_LABELS, roleOptions } from "@/lib/employment";
import { MultiSearchSelect } from "@/components/ui/search-select";
import { Switch } from "@/components/ui/switch";

export type Audience = { all_roles: boolean; roles: AppRole[]; all_companies: boolean; company_ids: string[] };

export function useCompanyNames() {
  return useQuery({
    queryKey: ["audience-companies"],
    queryFn: async () => (await supabase.from("companies").select("id, name, active").order("name")).data ?? [],
  });
}

/** Problem with an audience, or null when it can be saved. Everyone must be chosen explicitly. */
export function audienceError(a: Audience) {
  if (!a.all_roles && !a.roles.length) return "Choose at least one role, or turn on All roles.";
  if (!a.all_companies && !a.company_ids.length) return "Choose at least one company, or turn on All companies.";
  return null;
}

export function audienceSummary(a: Audience, companies: { id: string; name: string }[] | undefined) {
  const r = a.all_roles ? "All roles" : a.roles.map((x) => ROLE_LABELS[x]).join(", ");
  const c = a.all_companies ? "All companies" : a.company_ids.map((id) => companies?.find((x) => x.id === id)?.name ?? "Unavailable company").join(", ");
  return `${r} · ${c}`;
}

/** Role and company targeting. When both are limited, a person must match both. */
export function AudienceFields({ value, onChange }: { value: Audience; onChange: (v: Audience) => void }) {
  const companies = useCompanyNames();
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <p className="text-sm font-medium">Who can see this</p>
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={value.all_roles} onCheckedChange={(v) => onChange({ ...value, all_roles: v })} /> All roles</label>
        {!value.all_roles && (
          <MultiSearchSelect aria-label="Roles" selectAll placeholder="Search roles…" value={value.roles} onChange={(v) => onChange({ ...value, roles: v as AppRole[] })} options={roleOptions()} />
        )}
      </div>
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={value.all_companies} onCheckedChange={(v) => onChange({ ...value, all_companies: v })} /> All companies</label>
        {!value.all_companies && (
          <MultiSearchSelect aria-label="Companies" selectAll placeholder="Search companies…" value={value.company_ids} onChange={(v) => onChange({ ...value, company_ids: v })}
            options={(companies.data ?? []).map((c) => ({ value: c.id, label: c.name + (c.active ? "" : " (inactive)") }))} />
        )}
      </div>
      <p className="text-xs text-muted-foreground">When both roles and companies are limited, only people matching both see it.</p>
    </div>
  );
}
