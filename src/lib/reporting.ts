import type { AppRole } from "@/lib/auth";

export const REPORTING_MANAGER_ROLES: Record<AppRole, readonly AppRole[]> = {
  super_admin: [],
  admin: ["super_admin"],
  manager: ["admin", "super_admin"],
  company_manager: ["admin", "super_admin"],
  ado: ["admin", "super_admin"],
  agent: ["ado"],
  hr: ["admin", "super_admin"],
  employee: ["manager", "admin"],
};

export function isReportingManagerAllowed(employeeRole: AppRole, managerRole: AppRole): boolean {
  return REPORTING_MANAGER_ROLES[employeeRole].includes(managerRole);
}

export function reportingAssignmentsChanged(
  currentPrimary: string | null,
  currentManagers: string[],
  nextManagers: string[],
): boolean {
  const current = new Set([...currentManagers, ...(currentPrimary ? [currentPrimary] : [])]);
  const next = new Set(nextManagers);
  return currentPrimary !== (nextManagers[0] ?? null)
    || current.size !== next.size
    || [...current].some((managerId) => !next.has(managerId));
}

export function reportingWouldCreateCycle(
  employeeId: string,
  managerId: string,
  links: Array<{ employeeId: string; managerId: string }>,
): boolean {
  if (employeeId === managerId) return true;
  const managersByEmployee = new Map<string, string[]>();
  for (const link of links) {
    const parents = managersByEmployee.get(link.employeeId) ?? [];
    parents.push(link.managerId);
    managersByEmployee.set(link.employeeId, parents);
  }

  const pending = [managerId];
  const visited = new Set<string>();
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current || visited.has(current)) continue;
    if (current === employeeId) return true;
    visited.add(current);
    pending.push(...(managersByEmployee.get(current) ?? []));
  }
  return false;
}