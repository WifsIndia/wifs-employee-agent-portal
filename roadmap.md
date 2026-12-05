# Responsive UI
- [x] Final database audit against original migrations; preserve empty historical records.
- [x] Create only admin@wifsindia.com through authentication and verify Super Admin access.
- [x] Activate only this account without email verification, as explicitly requested; collect its password securely.
- [x] Report verified objects and remaining operational checks.
- [x] Improve shared navigation, headers, tables and dialog sizing.
- [x] Fix existing page filters, forms and content overflow.
- [x] Verify public pages at phone, tablet and desktop sizes without changing business logic.
- [x] Verify signed-in pages visually using the requested Super Admin session.

# Customer Management
- [x] Complete remaining record-level action gates and customer/lead workflow gaps without test accounts or test data.
- [x] Reuse existing schema; complete normalized mobile matching and atomic customer-aware lead creation.
- [x] Implement gated customer/lead directories, profiles, editors, interactions and navigation.
- [x] Validate summaries, timelines, linkage, duplicate handling, Super Admin CRUD, anonymous denial and desktop/mobile layouts; remove temporary records.
- [x] Finish remaining customer/lead save handling, complete record loading and referral selection for manual review.
- [x] Overdue follow-up panel, follow-up outcomes, rescheduling, confirmed reassignment, owner notifications, lead history and follow-up lists.
- [ ] Restricted signed-in access checks — manual user review only; no temporary accounts, test data or additional browser tests authorized.

# Phase prompts (Dec 2026)
- [x] P1 Employee mgmt: password rules, multiple managers, merged locations, employment types, company Select All, searchable selects, Staff company filter
- [x] P2 Team hierarchy (multi-manager), referral org validation, attendance check-in fix, auto checkout job
- [x] P3 Task type, task company, multiple assignees, work log start/end times, daily diary timeline
- [x] P4 Announcement role targeting, useful link company/role targeting, Tutorial Videos page + admin

# Meetings & Schedule
- [x] Add permission-aware meeting schema, participant relationships, scheduling rules and in-app notifications.
- [x] Add Meetings & Schedule navigation, IST month/week calendar, personal meeting lists and details.
- [x] Add scheduling/editing/cancellation, participant selection and time-based joining.
- [x] Verify build, existing tests and signed-in responsive UI without creating meeting test records.

# Attendance recovery
- [x] Align server GPS verdicts and exclusive location messages for check-in and check-out without changing office security settings.
- [x] Bound GPS/network requests, repair shared button cleanup and synchronize saved attendance with duplicate protection and the office clock.
- [x] Verify code and live function definitions without browser testing, accounts or attendance test data.

# Admin attendance corrections
- [x] Separate request-only Check In / Check Out loading from background refresh and verify recovery with isolated code checks.
- [x] Add Admin/Super Admin-only manual attendance saves, required reasons, before/after audit history and recalculation using existing records.
- [x] Add searchable user/date/session editing and synchronize attendance, dashboards, reports and payroll previews; no browser tests or test records.
