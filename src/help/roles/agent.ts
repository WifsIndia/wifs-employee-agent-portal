import type { RoleGuide } from "../types";
import { menu, T_ACCESS_DENIED, T_ADD_CUSTOMER, T_ATTENDANCE, T_CONVERT_LOST, T_DAILY_WORK, T_FOLLOW_UP, T_FORGOT, T_LEAVE, T_MY_TARGET, T_QUICK_LEAD, T_STAGES, T_TASKS } from "../shared";

export const agentGuide: RoleGuide = {
  role: "agent",
  label: "Agent",
  purpose: [
    "WiFS Employee Portal is the office website of WiFS INDIA.",
    "As an Agent you use it to add your leads and customers, record every follow-up, see your target, mark your attendance, apply for leave and write your daily work.",
  ],
  menu: menu("dashboard", "customers", "leads", "targets", "attendance", "tasks", "work", "leave", "meetings", "ann", "notif", "docs", "links", "tutorials", "profile", "help"),
  tasks: [T_QUICK_LEAD, T_ADD_CUSTOMER, T_FOLLOW_UP, T_STAGES, T_CONVERT_LOST, T_MY_TARGET, T_ATTENDANCE, T_LEAVE, T_TASKS, T_DAILY_WORK],
  faq: [
    { q: "I cannot see a lead.", a: "You see only leads you own or are assigned to. If a lead was given to someone else, it leaves your list. Ask your ADO or manager." },
    { q: "Check-in failed.", a: "Read the message. Usually the location is not accurate enough or you are too far from your office. Turn on GPS, step outside, and tap Check In again." },
    { q: "It says the mobile number already exists.", a: "That person is already saved. Search for them in Customers or choose Existing customer when adding a lead." },
    T_FORGOT,
    { q: "I cannot convert a lead.", a: "Pick a real partner company (not Not decided), the category, the converted amount and date. A lead that is already Converted cannot be converted again." },
    { q: "My converted lead does not count in my target.", a: "Check the converted date is inside the target period, and the company and category match the target." },
    { q: "Why can't I edit a lead?", a: "Only the lead owner can use Edit lead. If you are an extra person on the lead you can still Record follow-up." },
    { q: "A lead is in the Overdue panel.", a: "Its follow-up date has passed. Open it and Record follow-up or Reschedule follow-up." },
    T_ACCESS_DENIED,
  ],
};
