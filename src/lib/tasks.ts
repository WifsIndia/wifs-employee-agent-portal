export const TASK_TYPES: [string, string][] = [
  ["NEW_BUSINESS", "New Business"], ["SERVICING", "Servicing"], ["OPERATION", "Operation"], ["RENEWAL", "Renewal"], ["OTHER", "Other"],
];
export function taskTypeLabel(type: string | null | undefined, other?: string | null) {
  if (!type) return "";
  if (type === "OTHER") return other?.trim() || "Other";
  return TASK_TYPES.find(([k]) => k === type)?.[1] ?? type;
}
export function taskCompanyLabel(t: { company?: { name: string } | null; company_other?: string | null }) {
  return t.company?.name ?? t.company_other?.trim() ?? "";
}
