import type { Faq, MenuTourItem, TaskGuide } from "./types";

export const APP_ADDRESS = "https://wifs-employee-agent-portal.lovable.app";

export const CATEGORY_LABELS = {
  leads: "Leads & customers",
  targets: "Targets",
  attendance: "Attendance",
  leave: "Leave",
  work: "Tasks & daily work",
  team: "My team",
} as const;

export const WORDS: { word: string; meaning: string }[] = [
  { word: "Lead", meaning: "A person who may buy a product. You follow up with them until they buy (Converted) or say no (Lost)." },
  { word: "Customer", meaning: "The person's saved details: name, mobile number, city and so on. One customer can have many leads." },
  { word: "Stage", meaning: "How far a lead has moved: New, Contacted, Requirement Identified, Quotation Shared, Follow-up, Negotiation, Converted or Lost." },
  { word: "Follow-up", meaning: "A call, visit or message to the customer. You record what happened and pick the next follow-up date." },
  { word: "Converted", meaning: "The customer bought the product. This is the win that counts towards targets." },
  { word: "Lost", meaning: "The customer will not buy. You must choose a lost reason." },
  { word: "Partner company", meaning: "The insurer, mutual fund house, bank or NBFC whose product is sold, for example Care Health or LIC of India." },
  { word: "Partner code", meaning: "The code a partner company gives an agent. The office records it, with the ADO the agent works under for that company." },
  { word: "ADO", meaning: "A person who looks after a group of agents. An agent can be under a different ADO for each partner company." },
  { word: "Target", meaning: "A goal for a period, such as a month: a number of conversions, a business amount in rupees, or both." },
  { word: "Progress", meaning: "How much of your target is done so far. It is counted from converted leads with a converted date inside the target period." },
];

export const STAGE_MEANINGS = [
  "New — just added, nobody has spoken to the customer yet.",
  "Contacted — you have spoken to the customer.",
  "Requirement Identified — you know what the customer needs.",
  "Quotation Shared — you have sent prices or a plan.",
  "Follow-up — you are waiting and will call again.",
  "Negotiation — you are discussing price or terms.",
  "Converted — the customer bought. The lead is closed.",
  "Lost — the customer will not buy. The lead is closed.",
];

export const BASIC_MENU: Record<string, MenuTourItem> = {
  dashboard: { label: "Dashboard", module: null, text: "Your home page with today's summary, cards and recent items." },
  customers: { label: "Customers", module: "customers", text: "Your customers' details and their history." },
  leads: { label: "Leads", module: "leads", text: "Your leads, follow-ups, Overdue and Pending lists." },
  targets: { label: "Targets", module: "targets", text: "Your targets and how much you have achieved." },
  attendance: { label: "Attendance", module: "attendance", text: "Check in and check out, and see your attendance history." },
  tasks: { label: "Tasks / My Tasks", module: "tasks", text: "Work given to you, with comments and history." },
  work: { label: "Daily Work", module: "work_logs", text: "Write down what you worked on today, with start and end time." },
  leave: { label: "Leave", module: "leave", text: "Apply for leave, see your balance and the status of your requests." },
  meetings: { label: "Meetings & Schedule", module: "meetings", text: "Your meetings in a calendar; accept or decline invitations." },
  ann: { label: "Announcements", module: "announcements", text: "News and notices from WiFS INDIA." },
  notif: { label: "Notifications", module: "notifications", text: "Alerts for you, such as a new lead or a reminder." },
  docs: { label: "Documents", module: "documents", text: "Files shared by the office." },
  links: { label: "Useful Links", module: "useful_links", text: "Links to websites you often need." },
  tutorials: { label: "Tutorial Videos", module: "tutorials", text: "Short videos that show how to use the portal." },
  team: { label: "Team", module: "staff", text: "People in your reporting line and their status today." },
  profile: { label: "Profile", module: null, text: "Your own details and your documents." },
  help: { label: "Help", module: null, text: "This Help Center." },
};

export function menu(...keys: (keyof typeof BASIC_MENU)[]): MenuTourItem[] {
  return keys.map((k) => BASIC_MENU[k]).filter((m): m is MenuTourItem => !!m);
}

// ---------- Shared task guides (each role file picks the ones it needs) ----------

export const T_QUICK_LEAD: TaskGuide = {
  id: "add-lead", title: "Add a lead quickly", category: "leads", module: "leads",
  where: "Menu → Leads → New lead", to: "/leads",
  before: ["Have the customer's name and mobile number.", "Know which product category they want, such as Health Insurance."],
  steps: [
    "Open Leads from the menu.",
    "Tap New lead.",
    "Choose Existing customer if the person is already saved, or Quick add new customer for a new person.",
    "For a new person, type the name and mobile number.",
    "Pick the category. Partner company and product can stay as Not decided.",
    "Fill other boxes only if you know them, such as source or expected amount.",
    "Tap Create lead.",
  ],
  see: "The new lead opens with the stage New, and it appears in your Leads list.",
  mistakes: ["Typing the mobile number with spaces or +91 — type only the 10 digits.", "Creating a second customer for a person who is already saved. Search Existing customer first."],
  callouts: [{ kind: "tip", text: "Only name, mobile and category are needed. You can add the rest later with Edit lead." }],
};

export const T_ADD_CUSTOMER: TaskGuide = {
  id: "add-customer", title: "Add a customer", category: "leads", module: "customers",
  where: "Menu → Customers → New customer", to: "/customers",
  before: ["Have the customer's name and mobile number."],
  steps: ["Open Customers from the menu.", "Tap New customer.", "Fill in name, mobile number and the other details you know.", "Tap Save customer."],
  see: "The customer page opens. From there you can tap Create New Lead for This Customer.",
  mistakes: ["Saving the same person twice. If the app warns that the mobile number already exists, open that customer instead."],
  callouts: [{ kind: "warning", text: "If the number belongs to a customer you cannot see, the app will not save it. Ask your office Admin." }],
};

export const T_FOLLOW_UP: TaskGuide = {
  id: "record-follow-up", title: "Record a follow-up", category: "leads", module: "leads",
  where: "Menu → Leads → open a lead → Record follow-up", to: "/leads",
  before: ["Call, visit or message the customer first, so you know what happened."],
  steps: [
    "Open Leads and tap the lead's name.",
    "Tap Record follow-up.",
    "Choose how you contacted them, such as a call.",
    "Write a short note about what the customer said.",
    "Choose the Lead stage after this follow-up.",
    "Pick the Next follow-up date.",
    "Tap Save follow-up.",
  ],
  see: "A message shows \"Follow-up recorded\". The note appears in the lead's history and the lead moves to its new stage.",
  mistakes: ["Forgetting the next follow-up date. Then the lead shows in the \"Pending: no follow-up date\" panel.", "Picking a date in the past — only today or later is allowed."],
  callouts: [
    { kind: "example", text: "Customer asked for prices → note \"Wants a family health plan\", stage Requirement Identified, next follow-up in 2 days." },
    { kind: "tip", text: "To only change the date, tap Reschedule follow-up instead." },
  ],
};

export const T_STAGES: TaskGuide = {
  id: "lead-stages", title: "What each lead stage means", category: "leads", module: "leads",
  where: "Menu → Leads → Stage column", to: "/leads",
  before: ["Nothing. This is only an explanation."],
  steps: STAGE_MEANINGS,
  see: "The stage is shown on every lead in the list and on the lead page.",
  mistakes: ["Trying to change the stage with Edit lead. Stages change only through Record follow-up."],
};

export const T_CONVERT_LOST: TaskGuide = {
  id: "convert-or-lose", title: "Mark a lead Converted or Lost", category: "leads", module: "leads",
  where: "Menu → Leads → open a lead → Mark as converted / Mark as lost", to: "/leads",
  before: [
    "For Converted: know the partner company, category, converted amount in rupees and converted date.",
    "For Lost: know why the customer said no.",
  ],
  steps: [
    "Open Leads and tap the lead.",
    "Tap Mark as converted, or Mark as lost.",
    "For Converted: pick the partner company (not Not decided), the category, type the converted amount and check the converted date (today is filled in).",
    "For Lost: choose a Lost reason and add a note if you like.",
    "Tap Save follow-up.",
  ],
  see: "The lead shows Converted or Lost and leaves your follow-up lists. Converted leads count towards targets.",
  mistakes: ["Leaving the partner company as Not decided — a Converted lead needs a real company.", "Trying to convert a lead again — a Converted lead cannot be converted twice."],
  callouts: [{ kind: "warning", text: "This closes the lead. Check the amount before you save." }],
};

export const T_MY_TARGET: TaskGuide = {
  id: "my-target", title: "See my target and progress", category: "targets", module: "targets",
  where: "Menu → Targets → My targets", to: "/targets",
  before: ["Your manager, ADO or Admin must set a target for you first."],
  steps: [
    "Open Targets from the menu.",
    "Stay on the My targets tab.",
    "Use the filters to choose a period or company if you have many targets.",
    "Read the bars: conversions achieved vs target, amount achieved vs target, percent and days left.",
  ],
  see: "Each target shows progress bars. The Dashboard also shows a My target card.",
  mistakes: ["Expecting a lead to count before it is Converted. Only converted leads count.", "A converted date outside the target period does not count."],
  callouts: [{ kind: "tip", text: "If a lead you converted is later given to someone else, the credit stays with you." }],
};

export const T_ATTENDANCE: TaskGuide = {
  id: "check-in-out", title: "Check in and check out", category: "attendance", module: "attendance",
  where: "Menu → Attendance → Today's attendance", to: "/attendance",
  before: ["Be at your office or an allowed place.", "Turn on location (GPS) on your phone and allow the browser to use it."],
  steps: [
    "Open Attendance from the menu.",
    "In Today's attendance, tap Check In.",
    "If the phone asks for your location, tap Allow.",
    "Wait until the time of check-in shows.",
    "At the end of work, open Attendance again and tap Check Out.",
  ],
  see: "The check-in and check-out times appear, and the day shows in Attendance history.",
  mistakes: ["Checking in indoors where GPS is weak. Step near a window or outside and try again.", "Blocking location for the website. Allow it in your browser settings."],
  callouts: [
    { kind: "warning", text: "If your location is not accurate enough or you are too far from your office, check-in is refused. The message tells you why." },
    { kind: "tip", text: "If you forget to check out, the app checks you out at office closing time and marks it automatic." },
  ],
};

export const T_LEAVE: TaskGuide = {
  id: "apply-leave", title: "Apply for leave", category: "leave", module: "leave",
  where: "Menu → Leave → Apply for leave", to: "/leave",
  before: ["Check My leave balance on the same page.", "Know your dates and the reason."],
  steps: ["Open Leave from the menu.", "In Apply for leave, choose the Leave type.", "Pick the Start date and End date.", "Write the Reason.", "Tap Submit request."],
  see: "The request appears in My requests as pending. You get a notification when it is approved or rejected.",
  mistakes: ["Applying with too little notice — some leave types need advance notice.", "Choosing a leave type with no balance left."],
};

export const T_TASKS: TaskGuide = {
  id: "my-tasks", title: "My tasks", category: "work", module: "tasks",
  where: "Menu → My Tasks (or Tasks)", to: "/tasks",
  before: ["Nothing. Tasks are given to you by your manager or the office."],
  steps: ["Open My Tasks from the menu.", "Tap a task to open it.", "Read the details and due date.", "Use Comments to ask a question or give an update.", "History shows every change made to the task."],
  see: "Overdue tasks are marked Overdue. Open tasks also show on your Dashboard.",
  mistakes: ["Replying outside the app — keep updates in Comments so everyone sees them."],
};

export const T_DAILY_WORK: TaskGuide = {
  id: "daily-work", title: "Write my daily work", category: "work", module: "work_logs",
  where: "Menu → Daily Work → My work", to: "/work-log",
  before: ["Know what you worked on and the start and end time."],
  steps: ["Open Daily Work from the menu.", "Tap Add entry.", "Check the Work date.", "Fill Start time and End time.", "Write the Details.", "Choose the Status: In progress, Completed or Blocked.", "Tap Save."],
  see: "The entry shows in My work. The Daily diary tab shows your whole day in order.",
  mistakes: ["End time before start time.", "Leaving it for the end of the week — write it each day."],
};

export const T_ACCESS_DENIED: Faq = {
  q: "A page says \"Access denied\".",
  a: "Your role is not allowed to open that page. Tap Back to dashboard. If you need it for your work, ask your manager or office Admin.",
};
export const T_FORGOT: Faq = {
  q: "I forgot my password.",
  a: "On the sign-in page tap Forgot password?, type your work email and follow the email you receive. If no email comes, ask your office Admin to reset it.",
};
