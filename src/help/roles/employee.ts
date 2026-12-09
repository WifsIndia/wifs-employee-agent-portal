import type { RoleGuide } from "../types";
import { menu, T_ACCESS_DENIED, T_ADD_CUSTOMER, T_ATTENDANCE, T_CONVERT_LOST, T_DAILY_WORK, T_FOLLOW_UP, T_FORGOT, T_LEAVE, T_MY_TARGET, T_QUICK_LEAD, T_STAGES, T_TASKS } from "../shared";

export const employeeGuide: RoleGuide = {
  role: "employee",
  label: "Employee",
  purpose: [
    "WiFS Employee Portal is the office website of WiFS INDIA.",
    "As an Employee you use it to work on leads and follow-ups, mark attendance, do your tasks and write your daily work.",
  ],
  menu: menu("dashboard", "customers", "leads", "targets", "attendance", "tasks", "work", "leave", "meetings", "ann", "notif", "docs", "links", "tutorials", "profile", "help"),
  tasks: [T_QUICK_LEAD, T_ADD_CUSTOMER, T_FOLLOW_UP, T_STAGES, T_CONVERT_LOST, T_MY_TARGET, T_ATTENDANCE, T_LEAVE, T_TASKS, T_DAILY_WORK],
  faq: [
    { q: "I cannot see a lead.", a: "You see only leads you own or are assigned to. Ask your manager if a lead should be given to you." },
    { q: "Check-in failed.", a: "Read the message. Usually the location is not accurate enough or you are too far from your office. Turn on GPS, step outside and try again." },
    { q: "It says the mobile number already exists.", a: "That person is already saved. Search for them in Customers instead of adding them again." },
    T_FORGOT,
    { q: "I cannot convert a lead.", a: "Pick a real partner company, the category, the converted amount and the date. A Converted lead cannot be converted again." },
    { q: "I forgot to check out.", a: "The app checks you out at office closing time. If the time is wrong, ask your Admin to correct it." },
    { q: "Where is my task?", a: "Open My Tasks. If it is not there, it was not given to you yet — ask your manager." },
    { q: "I don't see Leave in my menu.", a: "Leave is switched on by the office for each role. Ask your Admin if you need it." },
    T_ACCESS_DENIED,
  ],
};
