import type { AppRole } from "@/lib/auth";

/** Employment types offered in forms. Legacy values (e.g. intern) still display. */
export const EMPLOYMENT_TYPES: [string, string][] = [
  ["full_time", "Full Time"],
  ["part_time", "Part Time"],
  ["contract", "Contract"],
  ["ado", "ADO"],
  ["agent", "Agent"],
  ["company_manager", "Company Manager"],
];
export function employmentLabel(v: string | null | undefined) {
  if (!v) return "—";
  return EMPLOYMENT_TYPES.find(([k]) => k === v)?.[1] ?? v.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  hr: "HR",
  manager: "Manager",
  ado: "ADO",
  agent: "Agent",
  employee: "Employee",
  company_manager: "Company Manager",
};
export const ALL_ROLES: AppRole[] = ["super_admin", "admin", "hr", "manager", "ado", "agent", "employee"];
export const roleOptions = (list: AppRole[] = ALL_ROLES) => list.map((r) => ({ value: r, label: ROLE_LABELS[r] }));

/** Minimum password length accepted by the sign-in service. */
export const MIN_PASSWORD = 6;
