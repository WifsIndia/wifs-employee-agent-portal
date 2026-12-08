# WiFS ONE – Step 1: Company & product master, role access

## What exists today (checked in the database)
- The `companies` list holds 8 rows used for staff scoping (announcements, links, tutorials, documents, tasks, user company assignment – 41 links). It already mixes partners (Care Health, ManipalCigna, Bajaj Life, IndusInd, LIC, NJ) with internal firms (Wealth Icon, SELF).
- Leads store product as fixed text: Life 2, Health 3, Mutual Funds 1 (6 leads, 3 customers).
- Current permissions: Agent/ADO/Manager can only view leads; Employee has no Leave access; only Admin/Super Admin can assign.

## A. Partner company master
- Keep one `companies` list (so existing user/company links and audience targeting keep working) and add a **type**: Internal firm or Partner. Wealth Icon and SELF become Internal; the six others become Partner. Internal firms keep driving staff scoping; only Partners appear in leads, agent codes and Company Manager links.
- Partners get a partner kind (Insurer, Mutual fund house, Bank, NBFC) and categories they offer.
- Rename to full names: IndusInd → IndusInd General, LIC → LIC of India, NJ → NJ Mutual Fund (IDs unchanged, so nothing breaks).
- New master lists: **Product categories** (Health, Life, General Insurance, Mutual Funds, Loans) and **Products** (category + partner company + name, active flag).
- New Settings tab "Partners & Products" for Admin/Super Admin: add, edit, deactivate companies, categories, products. Deactivated items are hidden from new entries but stay on old records. No hard delete.

## B. Agent and ADO mapping
- New "Partner codes" list per user: user, partner company, agent code, status (Active / Inactive / Pending), ADO for that company (optional), dates.
- One row per user per company; the ADO must have the ADO role and their own active code for the same company.
- Edited inside the existing user editor (new "Partner codes" section) – one editor for every screen.

## C. Leads
- Add category, partner company and product to leads; company and product allow "Not decided" (stored as empty).
- Migrate: LIFE_INSURANCE → Life Insurance, HEALTH_INSURANCE → Health Insurance, MUTUAL_FUNDS → Mutual Funds, company/product Not decided. The old field is kept (filled automatically from the category) and marked retired, so nothing is lost.
- Lead form: Category → Company (only partners offering that category, or Not decided) → Product (filtered, or Not decided). Lead list/filters/details show all three.
- Optional: an agent code check – an Agent picking a company should have a code there (warning only, not blocking, unless you want it enforced).

## D. Access (enforced in database rules and server functions)
| Role | Leads & customers |
|---|---|
| Agent | Create, follow up own leads/customers only |
| ADO | Own + leads of agents mapped under them for that company only |
| Manager | Create, follow up; see own + team (reporting lines); assign within team |
| Employee | Create, follow up own; Leave apply + own balance switched on |
| Admin / Super Admin | Everything, assign to anyone |
| Company Manager (new) | Only leads of their linked partner company; customer name, mobile, city only; that company's agents/ADOs; add follow-ups. No delete, export, reassign, and no other modules |

- New role "Company Manager" plus a link to one or more partner companies (reuse the user–company link list, partner rows only).
- Company Manager sees customers through a limited view (name, mobile, city) – never the full customer record or other companies' leads for the same customer; timelines show only their company's activity.
- Lead visibility function gets the ADO and Company Manager rules; every place already using it (lists, search, dashboard counts, reminders, notifications, customer timelines) follows automatically.
- Duplicate check stays generic ("a customer with this number already exists") for anyone not entitled to see the match.
- Manager assignment: allowed only to users in their reporting chain; checked in the assignment function.
- Company Manager gets permissions only for Dashboard (leads card only), Customers (view), Leads (view + follow-up), Notifications. Sidebar and pages follow permissions; menu items hard-coded by role are also checked.

## Database changes (all additive)
- `companies`: add type, partner kind, notes
- New: product categories, products, partner category links, partner codes (agent mapping)
- `leads`: add category, partner company, product (nullable)
- Role list: add company_manager; permission rows for it; switch on Employee Leave and lead create/edit for Agent, ADO, Manager
- Updated functions: lead/customer visibility, assignment, follow-up, create-lead, duplicate check, dashboard counts; new limited customer view for Company Manager

## Pages that change
Settings (new Partners & Products tab, Roles & Permissions), User editor (Partner codes), Leads (form, list, filters, details), Customers (Company Manager view), Dashboard (leads card for Company Manager), Leave (Employee access via permission), Sidebar.

## Not touched
Payroll, attendance check-in, policies, commission, contests.

## Risks to existing data
- 6 leads get a category from their current product – exact one-to-one mapping, old value kept.
- Company renames keep the same IDs; announcement/document/task targeting is unchanged.
- Turning on lead create/edit for Agent/ADO/Manager widens their actions but they still only see what visibility allows.
- Existing users who should become Company Managers need to be set manually.

## After building
A test checklist per role (Agent, ADO, Manager, Employee, Admin, Super Admin, Company Manager).
