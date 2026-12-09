import type { RoleGuide, TaskGuide } from "../types";
import { menu, T_ACCESS_DENIED, T_ADD_CUSTOMER, T_ATTENDANCE, T_CONVERT_LOST, T_DAILY_WORK, T_FOLLOW_UP, T_FORGOT, T_LEAVE, T_MY_TARGET, T_QUICK_LEAD, T_STAGES, T_TASKS } from "../shared";

const AGENT_LEADS: TaskGuide = {
  id: "ado-agent-leads", title: "See my agents' leads", category: "team", module: "leads",
  where: "Menu → Leads", to: "/leads",
  before: ["Your agents must be linked to you by a partner code. The office does this."],
  steps: [
    "Open Leads from the menu.",
    "Your list shows your own leads and your agents' leads.",
    "Use the user filter to pick one agent.",
    "Use the partner company filter to see one company.",
    "Tap a lead to see its history and follow-ups.",
  ],
  see: "Leads of agents under you for a company, plus their leads where the company is Not decided.",
  mistakes: ["Expecting leads of agents who are under a different ADO for that company — you see only the companies where they are under you."],
  callouts: [{ kind: "example", text: "Ravi is under you for Care Health but under another ADO for LIC. You see Ravi's Care Health leads, not his LIC leads." }],
};

const SET_TARGETS: TaskGuide = {
  id: "ado-set-target", title: "Set a target for my agent", category: "targets", module: "targets",
  where: "Menu → Targets → New target", to: "/targets",
  before: ["The agent must be under you through a partner code.", "Decide the period and the number or amount."],
  steps: [
    "Open Targets from the menu.",
    "Tap New target.",
    "Choose the Person.",
    "Choose the Period type (Monthly, Quarterly, Half-yearly or Yearly) and the Start date. The End date fills in by itself.",
    "Type a Conversions target, an amount target in rupees, or both.",
    "If you like, pick a Partner company and Category to count only those.",
    "Add Notes and tap Save.",
  ],
  see: "The target appears under Team targets with progress bars.",
  mistakes: ["Trying to set your own target — your manager or Admin sets it.", "Giving two active targets for the same period — the app warns you but still allows it."],
  callouts: [{ kind: "tip", text: "Targets are never deleted. To stop one, Edit it and set the status to Closed." }],
};

const TEAM_TARGETS: TaskGuide = {
  id: "ado-team-targets", title: "See my team's targets", category: "targets", module: "targets",
  where: "Menu → Targets → Team targets", to: "/targets",
  before: ["Nothing."],
  steps: ["Open Targets.", "Tap the Team targets tab.", "Use the Person, period and company filters.", "Read each person's progress bars and days left."],
  see: "Targets of agents under you, with live progress.",
  mistakes: ["Looking in My targets — your agents' targets are in Team targets."],
};

const CODES_TEAM: TaskGuide = {
  id: "ado-codes-team", title: "Partner codes and my team", category: "team", module: "staff",
  where: "Menu → Team", to: "/team",
  before: ["Partner codes are added and changed by the office Admin, not by you."],
  steps: [
    "Each agent has a code for each partner company, and for each company the office records which ADO the agent is under.",
    "Open Team to see the people in your reporting line and their status today.",
    "Agents under you through partner codes appear in the Person list on Targets and their leads in Leads.",
    "If an agent is missing or under the wrong ADO, ask your office Admin to correct the partner code.",
  ],
  see: "Your team list and the agents you can set targets for.",
  mistakes: ["Expecting the Team page to list agents only linked by partner code — Team shows your reporting line."],
};

const TEAM_CONVERSIONS: TaskGuide = {
  id: "ado-team-conversions", title: "Include team conversions", category: "targets", module: "targets",
  where: "Menu → Targets → My targets", to: "/targets",
  before: ["Only your manager or Admin can tick this when they set your target."],
  steps: [
    "Open Targets and stay on My targets.",
    "If your target shows \"Includes team's conversions\", your progress counts your own conversions plus those of agents under you through active partner codes.",
    "If it does not show that, only your own conversions count.",
    "If this is wrong for you, ask the person who set the target.",
  ],
  see: "A bigger progress number when your team's conversions are included.",
  mistakes: ["Thinking the box is on every target — it is chosen for each target."],
};

export const adoGuide: RoleGuide = {
  role: "ado",
  label: "ADO",
  purpose: [
    "WiFS Employee Portal is the office website of WiFS INDIA.",
    "As an ADO you use it for your own leads and customers, to watch your agents' leads, set their targets, and for attendance, leave and daily work.",
  ],
  menu: menu("dashboard", "team", "customers", "leads", "targets", "attendance", "tasks", "work", "leave", "meetings", "ann", "notif", "docs", "links", "tutorials", "profile", "help"),
  tasks: [T_QUICK_LEAD, T_ADD_CUSTOMER, T_FOLLOW_UP, T_STAGES, T_CONVERT_LOST, AGENT_LEADS, T_MY_TARGET, SET_TARGETS, TEAM_TARGETS, TEAM_CONVERSIONS, CODES_TEAM, T_ATTENDANCE, T_LEAVE, T_TASKS, T_DAILY_WORK],
  faq: [
    { q: "I cannot see an agent's lead.", a: "You see an agent's leads only for companies where the agent's active partner code puts them under you, plus Not decided leads." },
    { q: "An agent is missing from the Person list in Targets.", a: "Their partner code may not name you as ADO, or it is ended. Ask your office Admin." },
    { q: "I cannot set my own target.", a: "That is correct. Your manager or Admin sets it." },
    { q: "Check-in failed.", a: "Turn on GPS, step outside, and tap Check In again. The message says if you are too far or the location is weak." },
    { q: "It says the mobile number already exists.", a: "The customer is already saved. Search for them instead of adding them again." },
    T_FORGOT,
    { q: "I cannot convert a lead.", a: "Choose a real partner company, category, amount and date. Converted leads cannot be converted again." },
    { q: "The app warns about a duplicate target.", a: "That person already has an active target for the same period and scope. Check it before saving another." },
    T_ACCESS_DENIED,
  ],
};
