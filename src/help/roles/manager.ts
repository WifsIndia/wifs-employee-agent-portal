import type { RoleGuide } from "../types";
import { menu, OFFICE_FAQ, T_QUICK_LEAD, T_ADD_CUSTOMER, T_FOLLOW_UP, T_STAGES, T_CONVERT_LOST, T_TEAM_LEADS, T_ASSIGN_LEAD, T_TEAM_TARGETS, T_MY_TARGET, T_REVIEW_LEAVE, T_TEAM_ATTENDANCE, T_ATTENDANCE, T_LEAVE, T_TASKS, T_DAILY_WORK, T_CUSTOMER_HISTORY } from "../shared";
export const managerGuide: RoleGuide = {
  role: "manager", label: "Manager",
  purpose: ["WiFS Employee Portal is the office website of WiFS INDIA.", "As a Manager, you follow your team's leads and targets, review leave and attendance, and record your own work."],
  menu: menu("dashboard", "team", "customers", "leads", "targets", "attendance", "tasks", "work", "leave", "meetings", "ann", "reports", "notif", "docs", "links", "tutorials", "profile", "help"),
  tasks: [T_QUICK_LEAD, T_ADD_CUSTOMER, T_FOLLOW_UP, T_STAGES, T_CONVERT_LOST, T_TEAM_LEADS, T_ASSIGN_LEAD, T_CUSTOMER_HISTORY, T_MY_TARGET, T_TEAM_TARGETS, T_REVIEW_LEAVE, T_TEAM_ATTENDANCE, T_ATTENDANCE, T_LEAVE, T_TASKS, T_DAILY_WORK],
  faq: [...OFFICE_FAQ, { q: "Where is Manage Employee Attendance?", a: "Managers can review team attendance but cannot correct it. Ask your office Admin to make a correction." }],
};
