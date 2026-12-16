# Roadmap – WiFS ONE Step 1
- [x] Partner company type, categories, products master + Settings tab
- [x] Partner codes (agent/ADO mapping, unique per company, history with end date)
- [x] Leads: category / company / product, migrate old products
- [x] Access: Agent, ADO (via partner codes), Manager team assign, Employee leave, Company Manager (own link table, limited follow-ups/customer view)
- [x] Dummy test users + per-role checklist

# Roadmap – WiFS ONE Step 2
- [x] Eight lead stages, safe migration and follow-up-only stage changes
- [x] Admin-managed lead sources and lost reasons
- [x] Expected amount, requirement, conversion and lost business details
- [x] Lead filters, pending-unscheduled panel and dashboard product labels
- [x] Phone-friendly lead list and quick-add form
- [x] Typecheck, focused rule tests and final build verification

# Roadmap – WiFS ONE Step 3
- [x] Targets table, history, owner-at-conversion credit, access rules
- [x] Live progress function (fixed search path, checks signed-in user), include-team option
- [x] Targets page (My/Team, filters, progress bars, duplicate warning) and dashboard "My target" card

# Roadmap – Customer and lead integrity fixes
- [x] Enforce mobile duplicate checks for direct customer writes without removing the visible-match warning flow
- [x] Add read-only customer change history for Admin, Super Admin and Managers
- [x] Align lead edit controls with actual update access while retaining follow-ups
- [x] Require a reassignment reason for every database owner change

# Roadmap – Help Center completion
- [x] Manager, HR, Admin and Super Admin guides from existing screens
- [x] Permission-filtered, downloadable role guide PDFs
- [x] Contact replacement skipped at user's request; keep existing wording
- [x] Help checks and all eight role PDF layouts verified; no clipping or overlap found
- [x] Signed-in download check attempted but unavailable: no matching account; no test account created

# Roadmap – Visual redesign
- [ ] Apply approved color meanings: orange brand only; blue Leads; teal Customers; green Targets; purple Tasks; indigo Attendance/people; amber warnings; red errors.
- [ ] Restyle shared theme, shell, dashboard, forms, tables, badges, login, and page headers without changing behavior or copy.
- [ ] Verify build and desktop/phone readability with no sideways overflow.

# Phase 2 – Reporting hierarchy and history
- [x] Enforce role-specific manager eligibility, self/cycle prevention and Admin/Super Admin-only changes.
- [x] Preserve current links and backfill reasoned, read-only reporting history.
- [x] Update user editing, bulk-import assignment and user-role changes to use transactional reporting validation.
- [x] Test the eight-role matrix, self/indirect cycles, manager-set/primary changes and history invariants; full suite passed.
- [ ] Live role-session and reassignment-history checks — no temporary accounts or real reporting links were created or changed.

# Phase 3 – Support assignments
- [x] Add a unified, history-preserving subject/helper table with role and self-assignment validation.
- [x] Enforce active-pair and primary-helper uniqueness, Admin/Super Admin writes, and existing-visibility reads.
- [x] Verify applied constraints, RLS, grants and empty table without creating assignment records.
- [x] Store who closed an assignment and the required closure reason without overwriting its original reason.
- [x] Add visibility-scoped reads and atomic Admin/Super Admin add, remove, transfer, primary-change and history functions.
- [x] Verify database function contracts and preserve current assignment rows; no assignment records were created.
- [x] Add the optional searchable Support Helpers and primary-helper controls to the shared user editor; keep reporting managers separate.
- [ ] Add a Support Assignments view to Users with subject-role filters, helper actions, history and Admin-only modification controls.
