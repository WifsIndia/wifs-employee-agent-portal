import type { AppRole } from "@/lib/auth";
import type { RoleGuide, TaskGuide } from "./types";
import { agentGuide } from "./roles/agent";
import { adoGuide } from "./roles/ado";
import { employeeGuide } from "./roles/employee";
import { companyManagerGuide } from "./roles/company-manager";
import { managerGuide } from "./roles/manager";
import { hrGuide } from "./roles/hr";
import { adminGuide } from "./roles/admin";
import { superAdminGuide } from "./roles/super-admin";

export const ROLE_ORDER: AppRole[] = ["super_admin", "admin", "hr", "manager", "ado", "agent", "employee", "company_manager"];

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super Admin", admin: "Admin", hr: "HR", manager: "Manager", ado: "ADO", agent: "Agent", employee: "Employee", company_manager: "Company Manager",
};

export const GUIDES: Record<AppRole, RoleGuide> = {
  agent: agentGuide,
  ado: adoGuide,
  employee: employeeGuide,
  company_manager: companyManagerGuide,
  manager: managerGuide,
  hr: hrGuide,
  admin: adminGuide,
  super_admin: superAdminGuide,
};

export function rolesForUser(roles: AppRole[]): AppRole[] {
  return ROLE_ORDER.filter((r) => roles.includes(r));
}

/** Tasks the role guide lists that the user can actually open. */
export function visibleTasks(guide: RoleGuide, canView: (module: string) => boolean): TaskGuide[] {
  return guide.tasks.filter((t) => !t.module || canView(t.module));
}

export function searchTasks(tasks: TaskGuide[], q: string): TaskGuide[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return tasks;
  return tasks.filter((t) => {
    const text = [t.title, t.where, ...t.steps, ...t.mistakes, ...t.before].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
