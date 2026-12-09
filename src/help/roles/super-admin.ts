import type { RoleGuide } from "../types";
import { adminGuide } from "./admin";
import { menu, OFFICE_FAQ, T_ROLES, T_SETTINGS, T_PAYROLL } from "../shared";
export const superAdminGuide: RoleGuide = {
  role: "super_admin", label: "Super Admin",
  purpose: ["WiFS Employee Portal is the office website of WiFS INDIA.", "As Super Admin, you manage office settings and access, carry out Admin tasks, and review payroll. Check important changes before saving."],
  menu: menu("dashboard", "allSettings", "team", "users", "customers", "leads", "targets", "attendance", "tasks", "work", "leave", "meetings", "ann", "reports", "notif", "payroll", "office", "partners", "docs", "links", "tutorials", "profile", "help"),
  tasks: [...adminGuide.tasks, T_ROLES, T_SETTINGS, T_PAYROLL],
  faq: [...OFFICE_FAQ, { q: "Payroll says attendance needs review.", a: "The attendance changed after the month was finalized. Open Payroll, choose the person and month, tap Reopen, then Recalculate and check the amount before finalizing again." }],
};
