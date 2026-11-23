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
- Employee org assignment (role, supervisor/ADO via manager_id, companies, salary) is edited only through src/components/EmployeeEditDialog.tsx — one editor for Employees page and Super Admin Staff settings.
- Company-owned items (documents, folders) use `company_id` null = all staff, checked via `public.can_access_company`; files live in the private `documents` bucket and are readable only when a visible `documents` row points at them — keeps storage access identical to table RLS.
- Task changes are recorded by the `tasks_history` trigger into `task_history`; never write history from the client — keeps history tamper-proof.
- Responsive sizing for tables and dialogs belongs in the existing shared UI components; page layouts use shrinking grid tracks and local scroll regions to prevent viewport overflow without duplicating views.
- Personal employee documents reuse `documents` with `employee_id` set; access is the employee themself or viewers allowed by can_view_employee, uploads/edits via can_manage_employee_docs — one document system for shared and personal files.
- Processing/locking state for actions lives in the shared Button (async onClick → spinner, disabled, no repeat), Switch, Dialog (can't close mid-request) and ConfirmDelete; pages must return the promise from their handlers instead of adding per-page busy flags.
- Menu items and page gates come from `my_permissions` View flags via `usePermissions`/`RequireModule` (Super Admin always passes); never hard-code modules per role — Roles & Permissions must drive every portal while RLS stays the enforcement.
- Leave rules (types, balances, notice, half-day, working days) read the employee's assigned `leave_policy_id` policy; the legacy `leave_policies` table is used only when no policy is assigned.
- Each `attendance` row is one session (many per day, at most one open); sessions left open past midnight are closed by `auto_close_open_attendance` at that day's office end and flagged `auto_checked_out` — keeps one source for day totals and payroll.
- Timed reminders are SQL functions run by pg_cron that insert into `notifications` with `expires_at` and a unique `reminder_key` — no duplicate notification system and no resends.
- Attendance clients read the GPS-required flag through a narrow authenticated RPC; organization settings stay Super Admin-only to avoid exposing unrelated configuration.
- Employee reports resolve supervisors from the RLS-scoped employee list via manager_id, avoiding fragile self-embedding and keeping names within the same visibility boundary.
- Customer/lead pages prime authenticated server queries; all reads and writes use caller-scoped RLS, and atomic customer-plus-lead saves use SECURITY INVOKER RPCs to prevent orphan creation on failure.
- Mobile duplicate matching compares exact normalized digits without inferring country prefixes; customer timelines deduplicate activity IDs across visible linked leads only.
- Business record lists exhaust stable-ordered Data API pages so summaries and duplicate detection include all visible records; lead referrals link existing profiles and use the same company/hierarchy assignment checks as owners.
- Business staff choices use a narrow authenticated RPC with explicit company/hierarchy checks instead of employee-page read permissions; record action flags are fetched in batches through caller-scoped RLS to avoid per-record network requests.
- Lead follow-ups, rescheduling and reassignment go through SECURITY INVOKER RPCs (`wifs_record_follow_up`, `wifs_reschedule_follow_up`, `wifs_reassign_lead`); `lead_history` is written only by the `leads_log_history` trigger and assignment notifications only by `leads_notify_assigned` — keeps lead updates atomic, history tamper-proof and every owner change notified.
- Lead assign/reassign uses the existing `business_activity` Approve flag (plus Edit on the lead); recording follow-ups needs Create + Edit — no separate role system for leads.
