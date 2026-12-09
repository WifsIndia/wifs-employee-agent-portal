import type { Faq, MenuTourItem, TaskGuide } from "./types";

export const APP_ADDRESS = "https://wifs-employee-agent-portal.lovable.app";

export const CATEGORY_LABELS = {
  leads: "Leads & customers",
  targets: "Targets",
  attendance: "Attendance",
  leave: "Leave",
  work: "Tasks & daily work",
  team: "My team",
  administration: "Users & office setup",
  content: "Notices & documents",
  reports: "Reports & payroll",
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
  users: { label: "Users", module: "employees", text: "Add user accounts and update their work details." },
  partners: { label: "Partners & Products", module: null, text: "Manage partner companies, categories and products." },
  settings: { label: "Settings", module: null, text: "Manage Lead options: lead sources and lost reasons." },
  allSettings: { label: "Settings", module: "settings", text: "Manage office settings, locations and Roles & Permissions." },
  reports: { label: "Reports", module: "reports", text: "Review the records you may see and download them as a list." },
  payroll: { label: "Payroll", module: "payroll", text: "Review monthly salary calculations and their history." },
  office: { label: "Office Location", module: "locations", text: "Set the office location used for attendance." },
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

export const T_TEAM_LEADS: TaskGuide = {
  id: "team-leads", title: "See my team's leads", category: "team", module: "leads",
  where: "Menu → Leads", to: "/leads", before: ["The office must have added the reporting managers for your team."],
  steps: ["Open Leads.", "Use the user filter to choose a team member, or leave it clear to see all visible leads.", "Choose a stage, category or partner company if needed.", "Open a lead to read its details and follow-ups.", "Check Overdue and Pending: no follow-up date for leads that need attention."],
  see: "Your own leads and leads from people in your reporting chain.", mistakes: ["Expecting to see another manager's team. Only the records you may see are listed."],
};
export const T_ASSIGN_LEAD: TaskGuide = {
  id: "assign-reassign-lead", title: "Assign or reassign a lead", category: "leads", module: "leads",
  where: "Menu → Leads → open a lead → Reassign lead", to: "/leads", before: ["You need permission to assign this lead.", "Choose who will take responsibility and write the handover reason."],
  steps: ["Open the lead in Leads.", "Tap Reassign lead.", "Search eligible employees and select the new owner.", "Fill Reason or handover note.", "Tap Continue and check the new owner.", "Tap Confirm reassignment.", "To add other people without changing the owner, use Edit lead and the assigned-users picker. Keep the owner selected."],
  see: "The owner changes, the new owner receives a notification, and the reason is kept in history.", mistakes: ["Leaving the reason empty.", "Removing the owner from assigned users instead of using Reassign lead."],
  callouts: [{ kind: "warning", text: "Managers assign within their team. Admin and Super Admin can assign to anyone. Extra assignees may record follow-ups but do not automatically get Edit lead." }],
};
export const T_TEAM_TARGETS: TaskGuide = {
  id: "team-targets", title: "Set and review team targets", category: "targets", module: "targets",
  where: "Menu → Targets → Team targets / New target", to: "/targets", before: ["Decide the period, person and goal.", "Managers can set targets for their reporting chain; Admin and Super Admin can set them for anyone."],
  steps: ["Open Targets and tap New target.", "Choose Person, Period type and Start date. End date fills in automatically.", "Enter Conversions target, Business amount target (₹), or both.", "Choose Partner company and Category only if the target is limited to them.", "For an ADO or Manager person, tick Include team's conversions if their team's results should count too.", "Add Notes and tap Create target.", "Open Team targets and use the filters to review progress.", "To change a target, tap Edit and Save changes. Choose Closed to stop it; targets are not deleted."],
  see: "Conversions, business amount, progress bars and days left for each target.", mistakes: ["Ignoring the duplicate-target warning. Check the existing target before saving another.", "Counting a conversion whose converted date is outside the period."],
  callouts: [{ kind: "tip", text: "Team conversions follow the Manager's reporting chain, or the ADO's active partner-code links. Conversion credit stays with the owner at conversion." }],
};
export const T_REVIEW_LEAVE: TaskGuide = {
  id: "review-leave", title: "Approve or reject leave", category: "leave", module: "leave",
  where: "Menu → Leave → Review requests", to: "/leave", before: ["Review only requests the app allows you to approve."],
  steps: ["Open Leave.", "Tap Review requests.", "Read the person's dates and reason.", "Add a Note (optional) to explain your decision.", "Tap Approve or Reject."], see: "The request's status changes and your note is shown on it.", mistakes: ["Using My leave when you want to review your team's requests.", "Trying to review a request outside your allowed team."],
};
export const T_TEAM_ATTENDANCE: TaskGuide = {
  id: "team-attendance", title: "Review team attendance", category: "attendance", module: "attendance",
  where: "Menu → Attendance → My team / All employees", to: "/attendance", before: ["Choose the month you want to review."],
  steps: ["Open Attendance.", "Select My team. HR and Admin see All employees instead.", "Choose the month and use the available filters.", "Read check-in, check-out and hours in Attendance history."], see: "Attendance for the people you may see.", mistakes: ["Expecting Managers or HR to see Manage Employee Attendance. Corrections are for Admin and Super Admin only."],
};
export const T_USERS: TaskGuide = {
  id: "manage-users", title: "Add or update a user", category: "administration", module: "employees",
  where: "Menu → Users → Add user / Edit", to: "/admin/employees", before: ["Have the person's name, username and work email.", "Use a temporary password that meets the length shown on the form."],
  steps: ["Open Users.", "Tap Add user and fill Full name, Username, Email, Temporary password and Role.", "Tap Create account.", "In the details window, complete the work details and Reporting managers.", "Choose Company access and the available Office locations and Leave policy fields.", "Tap Save changes.", "For an existing person, search by name, username, email or code and tap Edit.", "Share the temporary password privately and ask the person to change it in Profile."],
  see: "The account appears in Users. Fields you cannot change stay unavailable.", mistakes: ["Adding the same person twice.", "Expecting HR to change roles or partner codes, or to use Import. Those actions are restricted."],
};
export const T_IMPORT: TaskGuide = {
  id: "bulk-import", title: "Import users or customers from a file", category: "administration", module: "employees",
  where: "Menu → Users → Import, or Customers → Import", to: "/admin/employees", before: ["Only Admin and Super Admin can import.", "Prepare an Excel or CSV file with no more than 500 rows."],
  steps: ["Open Users or Customers and tap Import.", "Tap Download template and read its instructions.", "Fill the template and save it as Excel or CSV.", "Tap Upload file.", "Read the preview. Correct errors and duplicate rows before continuing.", "Check the number of valid rows. Tap the Import button showing that number, then confirm when asked.", "Download the error report if rows were skipped. Tap Close when done."],
  see: "Valid rows are imported. Invalid rows are explained in the preview and error report.", mistakes: ["Uploading a file with different column headings.", "Assuming an import overwrites existing records. It does not."],
  callouts: [{ kind: "warning", text: "Do not put passwords into the import file. User imports create random passwords and cannot assign Super Admin." }],
};
export const T_PARTNER_CODES: TaskGuide = {
  id: "manage-partner-codes", title: "Add or change an agent's partner code", category: "administration", module: "employees",
  where: "Menu → Users → Edit → Partner codes", to: "/admin/employees", before: ["Only Admin and Super Admin manage partner codes.", "Have the partner company, agent code and ADO for this company."],
  steps: ["Open Users and search for the Agent or ADO.", "Tap Edit and find Partner codes (agent code and ADO per company).", "Choose the company, type the code, choose Status and ADO for this company.", "Tap Add code.", "For an existing code, tap Edit, make the change and tap Update code.", "Use End when a code is no longer used."],
  see: "The code and ADO are saved for that partner company. Ended links remain in history.", mistakes: ["Changing Reporting managers and expecting the ADO company link to change too.", "Using one company code for every company."],
};
export const T_PARTNERS: TaskGuide = {
  id: "manage-partners-products", title: "Manage partner companies, categories and products", category: "administration", module: null,
  where: "Menu → Partners & Products", to: "/partners", before: ["Only Admin and Super Admin open this page."],
  steps: ["Open Partners & Products.", "Under Partner companies, enter Name, Type and Categories offered. Tap Add company.", "To change a company, tap Edit, then Save company.", "Under Categories, enter a name and tap Add category. Use Rename and Save to change it.", "Under Products, choose Partner company, Category and Product name. Tap Add product.", "Use Edit and Save product to change a product.", "Switch Active off to stop offering an item, without removing old leads."],
  see: "Active choices appear in lead forms and filters.", mistakes: ["Adding a product before giving its company a category.", "Looking here for Lead sources or Lost reasons. They are in Settings → Lead options."],
};
export const T_LEAD_OPTIONS: TaskGuide = {
  id: "manage-lead-options", title: "Manage lead sources and lost reasons", category: "administration", module: null,
  where: "Menu → Settings → Lead options", to: "/super-admin/settings", before: ["Only Admin and Super Admin manage these lists. Admin sees only Lead options in Settings."],
  steps: ["Open Settings and choose Lead options.", "Under Lead sources or Lost reasons, type the new label and tap Add.", "To change a label, tap Rename, change the text and tap Save.", "Switch Active off to stop using a choice for new entries."],
  see: "The same lists are used by lead forms and filters. Existing records are kept.", mistakes: ["Looking for these lists in Partners & Products.", "Switching off a choice when you only wanted to rename it."],
};
export const T_CORRECT_ATTENDANCE: TaskGuide = {
  id: "correct-attendance", title: "Correct a user's attendance", category: "attendance", module: "attendance",
  where: "Menu → Attendance → Manage Employee Attendance", to: "/attendance", before: ["Only Admin and Super Admin can correct attendance.", "Check the actual times and why they need changing."],
  steps: ["Open Attendance and tap Manage Employee Attendance beside the page title.", "Search for the User and choose Attendance date.", "If several sessions are shown, select the right Attendance session.", "Change Check-in time, Check-out time and the dates. Use the following date for an overnight check-out.", "Fill Correction reason (required).", "Tap Save Changes.", "Read Correction history below the editor."],
  see: "The existing record is updated, or a missing record is added. The reason and before-and-after times are recorded.", mistakes: ["Making check-out earlier than check-in.", "Adding another record when an existing session needs correcting."],
  callouts: [{ kind: "warning", text: "Finalized payroll may need review after an attendance correction. Super Admin must reopen and recalculate it when warned." }],
};
export const T_ANNOUNCEMENTS: TaskGuide = {
  id: "publish-announcement", title: "Publish an announcement", category: "content", module: "announcements",
  where: "Menu → Announcements → New announcement", to: "/announcements", before: ["Prepare a short title and message. Decide who should receive it."],
  steps: ["Open Announcements and tap New announcement.", "Fill Title and Message.", "Choose the audience using the role and company choices, or the all-audience choices.", "Tap Publish.", "Use Edit announcement to change the message. Use Hide or Show to change whether it appears."],
  see: "The announcement appears to its chosen audience.", mistakes: ["Choosing no audience and expecting everyone to see it."],
};
export const T_DOCUMENTS: TaskGuide = {
  id: "share-documents", title: "Find or share documents", category: "content", module: "documents",
  where: "Menu → Documents", to: "/documents", before: ["You need permission to upload if you want to share a file."],
  steps: ["Open Documents and search or open the needed folder.", "To read a file, use its View or Download icon.", "To share a file, check Uploads visible to and choose the right audience.", "Tap Upload and select the file.", "If needed, tap New folder to organize files."],
  see: "The file is listed for the people allowed to see it.", mistakes: ["Sharing a private file with all staff by mistake. Check the audience first."],
};
export const T_REPORTS: TaskGuide = {
  id: "review-reports", title: "Review and download a report", category: "reports", module: "reports",
  where: "Menu → Reports", to: "/reports", before: ["Decide the report and dates. Only reports for pages you can open are offered."],
  steps: ["Open Reports.", "Choose one of the report buttons shown.", "Choose Employee, Company, From, To and Status where offered.", "Read the totals and rows.", "Tap Export CSV to download the displayed report."],
  see: "A report limited to the people and records you may see.", mistakes: ["Expecting a report for a page you cannot open.", "Leaving a filter selected and thinking some records are missing."],
};
export const T_CUSTOMER_HISTORY: TaskGuide = {
  id: "customer-change-history", title: "Read a customer's change history", category: "leads", module: "customers",
  where: "Menu → Customers → open a customer", to: "/customers", before: ["History is visible to Admin, Super Admin and Managers who may see the customer."],
  steps: ["Open Customers and select the customer.", "Find the change history on the customer page.", "Read who made the change, when it happened, and the old and new values."],
  see: "A read-only record of customer changes.", mistakes: ["Trying to edit history. Correct the customer's details instead; the next change is recorded too."],
};
export const T_ROLES: TaskGuide = {
  id: "roles-permissions", title: "Review Roles & Permissions", category: "administration", module: "settings",
  where: "Menu → Settings → Roles & Permissions", to: "/super-admin/settings", before: ["Only Super Admin opens this tab.", "Check with the office before changing who can do what."],
  steps: ["Open Settings and tap Roles & Permissions.", "Choose the role under Roles.", "Review each group of pages and the available View, Create, Edit, Delete and Approve choices.", "Change only the choices needed for that person's work.", "Tap Save permissions."],
  see: "The menu and page actions follow the saved permissions. Team and company limits still apply.", mistakes: ["Expecting View to allow every action.", "Trying to change the locked Super Admin role."],
  callouts: [{ kind: "warning", text: "Giving access to a page does not remove record-level limits. Company Managers still have their special restrictions." }],
};
export const T_SETTINGS: TaskGuide = {
  id: "office-settings", title: "Find office settings and locations", category: "administration", module: "settings",
  where: "Menu → Settings → Organization / Locations", to: "/super-admin/settings", before: ["Only Super Admin can open all Settings tabs.", "Confirm office details before saving changes."],
  steps: ["Open Settings.", "In Organization, check Company details and Working days & hours. Use Save organization settings for approved changes.", "In Locations, tap Add location, enter the office details and tap Save.", "Use GPS attendance office settings to open the office GPS page when needed.", "Use Staff or Users → Edit to assign people's available office locations."],
  see: "Office details and locations are saved for use by the existing app.", mistakes: ["Confusing internal companies in Organization with partner companies in Partners & Products.", "Changing attendance settings just to correct one person's time. Use Manage Employee Attendance for corrections."],
};
export const T_PAYROLL: TaskGuide = {
  id: "review-payroll", title: "Review and finalize monthly payroll", category: "reports", module: "payroll",
  where: "Menu → Payroll", to: "/payroll", before: ["Check salary details, attendance and leave first.", "Only use the actions allowed for your account."],
  steps: ["Open Payroll and choose Employee and Month.", "Tap Calculate for a new month, or Recalculate for a draft.", "Read Salary breakdown, Days and Final payable.", "When everything is correct, tap Finalize and confirm.", "If a finalized month needs correction, use Reopen, then Recalculate.", "Read past months in Payroll history."],
  see: "The monthly amount and its draft or finalized status.", mistakes: ["Finalizing before checking attendance and salary.", "Ignoring an attendance-review warning on a finalized month."],
  callouts: [{ kind: "warning", text: "Only Super Admin can reopen a finalized month. Recalculate and check it again before using the amount." }],
};

export const OFFICE_FAQ: Faq[] = [
  { q: "A user is missing from a list.", a: "Check the filters and whether the person is in the company or reporting team you may see." },
  { q: "I cannot edit a lead.", a: "An extra assignee has a read-only view but can record follow-ups. The owner and permitted managers or Admins can edit." },
  { q: "Reassign lead will not continue.", a: "Select the new owner and fill Reason or handover note. Managers must choose an eligible team member." },
  { q: "It says a mobile number already exists.", a: "Search for the saved customer first. A number cannot be reused for a customer you cannot see; ask your office Admin." },
  { q: "My report has fewer records than expected.", a: "Check the date, person, company and status filters. Reports show only records you may see." },
  { q: "I cannot convert a lead.", a: "Use Mark as converted and enter the company, category, amount and date. A Converted lead cannot be converted twice." },
  { q: "Team target progress looks wrong.", a: "Check converted dates, company and category scope. Include team's conversions counts the Manager's reporting chain or the ADO's active partner-code links." },
  T_FORGOT, T_ACCESS_DENIED,
];
