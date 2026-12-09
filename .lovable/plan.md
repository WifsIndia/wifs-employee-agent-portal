# WiFS ONE Step 3: Targets

Nothing else changes (Payroll, attendance, meetings, leads rules, Company Manager limits). Additive database changes only; no test data.

## 1. Targets
- One target per person (Agent, ADO, Employee or Manager) with: period type (Monthly, Quarterly, Half-yearly, Yearly), start date, end date, conversion-count target, business-amount target in rupees (at least one required), optional partner company, optional category, set by, notes, status Active / Closed.
- Quick create: pick period type + start date; end date fills automatically (start + period − 1 day), still editable.
- Warning (not a block) when the same person already has an active target for the same period and scope.
- No hard delete: "Close" sets status Closed. Every create/edit/close is written to a target history log by the database, shown on the target.

## 2. Progress (live)
- Counts leads with stage Converted whose converted date falls inside the period, credited to the person who owned the lead when it was converted.
- To keep credit correct after a later reassignment, each lead stores "converted by owner", filled automatically at conversion (existing converted leads: none today, backfill from current owner).
- Respects the target's company and category scope when set.
- Tick box "Include team's conversions" (only for ADO and Manager people): when ticked, progress also counts conversions credited to anyone under them — agents mapped under the ADO through active partner codes, or the Manager's reporting chain — using the same database checks.
- Shows conversions achieved / target, amount achieved / target, percent, days left (0 after end).

## 3. Who sets and sees
- Admin, Super Admin: set and see anyone's targets.
- Manager: set and see targets for people in their reporting chain.
- ADO: set and see targets for agents mapped under them through active partner codes.
- Everyone sees their own targets (read-only unless they may set them).
- Company Manager: no access at all.
- All enforced in database rules; progress comes from a database function that only returns targets the caller may see.

## 4. Screens
- New "Targets" menu item (new permission module "Targets", added to Roles & Permissions; on by default for Super Admin, Admin, Manager, ADO, Agent, Employee; off for Company Manager).
- Tabs: My targets, Team targets (team tab only for those who can set targets).
- Filters: period type, person, company; progress bars for count and amount; card layout that works on a phone.
- New / Edit target dialog with searchable person picker (only people the user may target).
- Dashboard card "My target": current active targets' progress, shown only when the user has one.

## Technical details
- Tables: `sales_targets` (employee_id, period_type, start_date, end_date, target_conversions, target_amount, partner_company_id, category_id, include_team, set_by, notes, status, timestamps) and `sales_target_history` (trigger-written, read-only). Validation trigger: end ≥ start, at least one target value > 0, target person has an allowed role.
- `leads.converted_owner_id` (nullable) set by trigger when status becomes CONVERTED.
- Helper `wifs_can_set_target(actor, emp)`: admin/super admin, or `is_in_hierarchy`, or ADO via active `partner_codes.ado_id`; excludes Company Managers. RLS select = own OR can_set; insert/update = can_set; no delete.
- RPC `wifs_target_progress()` (security definer, scoped by the same checks) returning targets with achieved counts/amounts.
- New route `src/routes/_authenticated/targets.tsx`, nav entry gated by `targets` View, `targets` added to MODULE_GROUPS, dashboard card.
- Record decisions in AGENTS.md.

## What to test afterwards
- Create a monthly target as Admin, Manager (team member) and ADO (mapped agent); confirm others are blocked.
- Convert a lead and confirm progress updates; reassign after conversion and confirm credit stays.
- Company Manager sees no Targets menu; phone layout.
