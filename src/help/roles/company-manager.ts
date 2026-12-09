import type { RoleGuide, TaskGuide } from "../types";
import { menu, T_FORGOT, T_STAGES } from "../shared";

const CM_LEADS: TaskGuide = {
  id: "cm-company-leads", title: "View my company's leads", category: "leads", module: "leads",
  where: "Menu → Leads", to: "/leads",
  before: ["The office must link you to your partner company."],
  steps: ["Open Leads from the menu.", "You see leads for your linked partner company.", "Use the filters for stage or product.", "Tap a lead to open it and read the customer's name, mobile and city."],
  see: "Only your company's leads. Other companies' leads are never shown.",
  mistakes: ["Looking for leads of other companies — they are not available to you."],
};

const CM_FOLLOW: TaskGuide = {
  id: "cm-follow-up", title: "Record a follow-up", category: "leads", module: "leads",
  where: "Menu → Leads → open a lead → Record follow-up", to: "/leads",
  before: ["Speak to the customer first."],
  steps: ["Open Leads and tap the lead.", "Tap Record follow-up.", "Write what happened.", "Choose the Lead stage after this follow-up (an open stage).", "Pick the Next follow-up date.", "Tap Save follow-up."],
  see: "The follow-up is saved in the lead history and the WiFS team can see it.",
  mistakes: ["Trying to pick Converted or Lost — only the WiFS team can close a lead."],
};

const CM_LIMITS: TaskGuide = {
  id: "cm-limits", title: "What I cannot do, and why", category: "leads", module: null,
  where: "Everywhere in the portal", to: "/leads",
  before: ["Nothing. This is only an explanation."],
  steps: [
    "You cannot mark a lead Converted or Lost. The WiFS team closes leads so that business details are recorded correctly.",
    "You cannot add, edit, delete, reassign or export leads.",
    "You see only the customer's name, mobile number and city.",
    "You cannot see other companies' leads or activity, or other users' contact details.",
    "You do not see staff pages such as Attendance, Leave, Targets or Tasks. These are for WiFS staff.",
  ],
  see: "A simpler menu with only what you need.",
  mistakes: ["Asking for more access by email — contact your WiFS contact person; the office decides."],
};

export const companyManagerGuide: RoleGuide = {
  role: "company_manager",
  label: "Company Manager",
  purpose: [
    "WiFS Employee Portal is the WiFS INDIA website.",
    "As a Company Manager you use it to see the leads for your partner company and add follow-ups.",
  ],
  menu: menu("dashboard", "leads", "notif", "profile", "help"),
  tasks: [CM_LEADS, CM_FOLLOW, { ...T_STAGES, id: "cm-lead-stages" }, CM_LIMITS],
  faq: [
    { q: "I cannot see a lead.", a: "You see leads only for the partner company you are linked to. Ask your WiFS contact person if a link is missing." },
    { q: "I cannot mark a lead Converted.", a: "That is correct. Only the WiFS team can mark leads Converted or Lost." },
    { q: "I cannot see the customer's email or address.", a: "Company Managers see only name, mobile number and city." },
    { q: "There is no Edit lead button.", a: "Company Managers can record follow-ups but cannot edit lead details." },
    T_FORGOT,
    { q: "A page says \"Access denied\".", a: "That page is for WiFS staff. Tap Back to dashboard." },
    { q: "The follow-up date picker does not allow a past date.", a: "Next follow-up must be today or later." },
    { q: "Where are my notifications?", a: "Tap the bell at the top, or Notifications in the menu." },
  ],
};
