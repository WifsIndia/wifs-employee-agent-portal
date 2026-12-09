import type { RoleGuide } from "../types";
import { menu, OFFICE_FAQ, T_USERS, T_IMPORT, T_PARTNER_CODES, T_PARTNERS, T_LEAD_OPTIONS, T_CORRECT_ATTENDANCE, T_QUICK_LEAD, T_ADD_CUSTOMER, T_FOLLOW_UP, T_STAGES, T_CONVERT_LOST, T_ASSIGN_LEAD, T_CUSTOMER_HISTORY, T_TEAM_TARGETS, T_MY_TARGET, T_REVIEW_LEAVE, T_ATTENDANCE, T_LEAVE, T_ANNOUNCEMENTS, T_DOCUMENTS, T_REPORTS, T_TASKS, T_DAILY_WORK } from "../shared";
export const adminGuide: RoleGuide = {
  role: "admin", label: "Admin",
  purpose: ["WiFS Employee Portal is the office website of WiFS INDIA.", "As Admin, you manage users, partner codes and lead options, support sales work, correct attendance, share office information and review reports."],
  menu: menu("dashboard", "team", "users", "customers", "leads", "targets", "attendance", "tasks", "work", "leave", "meetings", "ann", "reports", "notif", "office", "settings", "partners", "docs", "links", "tutorials", "profile", "help"),
  tasks: [T_USERS, T_IMPORT, T_PARTNER_CODES, T_PARTNERS, T_LEAD_OPTIONS, T_QUICK_LEAD, T_ADD_CUSTOMER, T_FOLLOW_UP, T_STAGES, T_CONVERT_LOST, T_ASSIGN_LEAD, T_CUSTOMER_HISTORY, T_TEAM_TARGETS, T_MY_TARGET, T_CORRECT_ATTENDANCE, T_REVIEW_LEAVE, T_ATTENDANCE, T_LEAVE, T_ANNOUNCEMENTS, T_DOCUMENTS, T_REPORTS, T_TASKS, T_DAILY_WORK],
  faq: [...OFFICE_FAQ, { q: "Why does Settings show only Lead options?", a: "Admin manages lead sources and lost reasons. All other Settings tabs, including Roles & Permissions, are Super Admin only." }],
};
