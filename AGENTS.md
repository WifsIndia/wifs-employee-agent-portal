<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Employee org assignment (role, reporting managers, companies, locations, salary) is edited only through src/components/EmployeeEditDialog.tsx; Add Employee creates the account then opens it — one editor for every screen.
- Reporting lines live in `employee_managers` (many managers per employee); `profiles.manager_id` is only the primary manager, auto-synced into it, and `is_manager_of`/`is_in_hierarchy` read both — keeps old screens working while Team and permissions see every manager.
- An employee's primary office (`profiles.location_id`) is auto-added to `employee_locations`, which alone decides check-in places — one source for geofencing.
- Task assignees live in `task_assignees` (primary `tasks.assignee_id` auto-synced); tasks RLS uses the SECURITY DEFINER `is_task_assignee` to avoid policy recursion.
- Announcements, useful links and tutorial videos target audiences with explicit `all_roles`/`all_companies` flags plus role/company arrays checked by `wifs_audience_ok` — empty lists never mean everyone.
- Searchable pickers use src/components/ui/search-select.tsx; an "Other" choice (`OTHER`) is saved only into a separate text column, never as a record ID.
- Company-owned items (documents, folders) use `company_id` null = all staff, checked via `public.can_access_company`; files live in the private `documents` bucket and are readable only when a visible `documents` row points at them — keeps storage access identical to table RLS.
- Task changes are recorded by the `tasks_history` trigger into `task_history`; never write history from the client — keeps history tamper-proof.
- Responsive sizing for tables and dialogs belongs in the existing shared UI components; page layouts use shrinking grid tracks and local scroll regions to prevent viewport overflow without duplicating views.
- Personal employee documents reuse `documents` with `employee_id` set; access is the employee themself or viewers allowed by can_view_employee, uploads/edits via can_manage_employee_docs — one document system for shared and personal files.
- Processing/locking state for actions lives in the shared Button (async onClick → spinner, disabled, no repeat), Switch, Dialog (can't close mid-request) and ConfirmDelete; pages must return the promise from their handlers instead of adding per-page busy flags.
- Menu items and page gates come from `my_permissions` View flags via `usePermissions`/`RequireModule` (Super Admin always passes); never hard-code modules per role — Roles & Permissions must drive every portal while RLS stays the enforcement.
- Leave rules (types, balances, notice, half-day, working days) read the employee's assigned `leave_policy_id` policy; the legacy `leave_policies` table is used only when no policy is assigned.
- Each `attendance` row is one session (many per day, at most one open); open sessions are closed by the hourly `auto_close_open_attendance` job at that day's office end (or end of day if started after closing) and flagged `auto_checked_out` — idempotent and catches missed runs.
- Timed reminders are SQL functions run by pg_cron that insert into `notifications` with `expires_at` and a unique `reminder_key` — no duplicate notification system and no resends.
- Attendance clients read GPS requirements and the office clock through attendance_context and location verdicts through attendance_location_status using the same authorized_office_for validator as writes; organization settings stay Super Admin-only. Requests have deadlines, returned rows prime today's cache, and per-user transaction locks serialize actions — prevents inconsistent GPS messages, stuck controls and duplicate sessions.
- Employee reports resolve supervisors from the RLS-scoped employee list via manager_id and employee_managers, avoiding fragile self-embedding and keeping names within the same visibility boundary.
- Customer/lead pages prime authenticated server queries; all reads and writes use caller-scoped RLS, and atomic customer-plus-lead saves use SECURITY INVOKER RPCs to prevent orphan creation on failure.
- Mobile duplicate matching compares exact normalized digits without inferring country prefixes; customer timelines deduplicate activity IDs across visible linked leads only.
- Business record lists exhaust stable-ordered Data API pages so summaries and duplicate detection include all visible records; lead referrals link existing profiles and use the same company/hierarchy assignment checks as owners.
- Business staff choices use a narrow authenticated RPC with explicit company/hierarchy checks instead of employee-page read permissions; record action flags are fetched in batches through caller-scoped RLS to avoid per-record network requests.
- Lead follow-ups, rescheduling and reassignment go through SECURITY INVOKER RPCs (`wifs_record_follow_up`, `wifs_reschedule_follow_up`, `wifs_reassign_lead`); `lead_history` is written only by the `leads_log_history` trigger and assignment notifications only by `leads_notify_assigned` — keeps lead updates atomic, history tamper-proof and every owner change notified.
- Lead assign/reassign uses the existing `business_activity` Approve flag (plus Edit on the lead); recording follow-ups needs Create + Edit — no separate role system for leads.
- Meetings use shared records and participant links; IST scheduling and notifications stay in RPCs.
- Bulk imports (src/lib/import*.ts, src/components/BulkImport.tsx) are Admin/Super Admin only, re-validate every row on the server (dry run before commit), never overwrite or duplicate records; customers save in one `wifs_import_customers` transaction, users per row with the auth account deleted if any later step fails — no partial records.
- Manual attendance uses admin_save_attendance with role checks, reasons, locked session updates and audit snapshots; direct writes are revoked. Corrections rebuild daily metrics and draft payroll, flag finalized payroll for review, and shared request-only loading ends before UI refresh — preserves GPS and finalized pay.
- Lead access = Admin/Super Admin, users in `lead_assignees` (primary `leads.owner_id` auto-synced; reassigning drops the old owner) and their reporting managers via `is_in_hierarchy`, checked by `wifs_lead_visible`; customer access (`wifs_customer_visible`) = Admin/Super Admin, creator and creator's managers, or a visible lead. Assignee changes only via `wifs_set_lead_assignees` — one enforcement point for every screen.
- User pickers sort by role hierarchy then name via `byRole` on SearchSelect/MultiSearchSelect (or `orderUsers` for native lists), reading real roles from `user_role_directory` — one ordering rule everywhere.
- Meetings have `meeting_type` online/offline; offline stores `meeting_location` and an empty `meeting_link`, enforced by `validate_meeting` — keeps old rows valid as online.
