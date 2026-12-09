import type { RoleGuide } from "../types";
import { menu, OFFICE_FAQ, T_USERS, T_REVIEW_LEAVE, T_TEAM_ATTENDANCE, T_ATTENDANCE, T_LEAVE, T_ANNOUNCEMENTS, T_DOCUMENTS, T_REPORTS, T_TASKS, T_DAILY_WORK } from "../shared";
export const hrGuide: RoleGuide = {
  role: "hr", label: "HR",
  purpose: ["WiFS Employee Portal is the office website of WiFS INDIA.", "As HR, you manage the user details you are allowed to change, review leave and attendance, share notices and documents, and read reports."],
  menu: menu("dashboard", "team", "users", "customers", "leads", "targets", "attendance", "tasks", "work", "leave", "meetings", "ann", "reports", "notif", "docs", "links", "tutorials", "profile", "help"),
  tasks: [T_USERS, T_REVIEW_LEAVE, T_TEAM_ATTENDANCE, T_ATTENDANCE, T_LEAVE, T_ANNOUNCEMENTS, T_DOCUMENTS, T_REPORTS, T_TASKS, T_DAILY_WORK],
  faq: [OFFICE_FAQ[0], OFFICE_FAQ[4], OFFICE_FAQ[7], OFFICE_FAQ[8],
    { q: "Why is there no Import button?", a: "Only Admin and Super Admin can import users or customers." },
    { q: "Can I change a user's role?", a: "Only Admin and Super Admin can change roles. HR can update the allowed work details." },
    { q: "Where do I change partner codes?", a: "Admin and Super Admin manage partner codes in Users → Edit." },
    { q: "Why can I not correct check-in times?", a: "HR can review attendance. Only Admin and Super Admin can use Manage Employee Attendance." },
    { q: "Why is Settings missing?", a: "HR cannot open Settings. Ask Super Admin about office settings or Roles & Permissions." },
    { q: "Who sees my announcement?", a: "Only the selected role and company audience. Choose the all-audience choices if the notice is for everyone." },
  ].filter((f): f is NonNullable<typeof f> => !!f),
};
