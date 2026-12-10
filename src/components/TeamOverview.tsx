import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatDate, formatTime, todayISO } from "@/lib/format";
import { Empty, Loading, StatCard } from "@/components/AppShell";
import { usePermission } from "@/lib/permissions";

type Scope = "team" | "all";

export function useScopedPeople(scope: Scope) {
  const { user, roles } = useAuth();
  // Managers see their whole reporting line (database limits it to their hierarchy and companies).
  const wholeLine = scope === "team" && roles.includes("manager");
  return useQuery({
    queryKey: ["people", scope, user?.id, wholeLine],
    enabled: !!user,
    queryFn: async () => {
      let q = supabase
        .from("profiles")
        .select("id, full_name, designation, department_id, manager_id, status, employee_code, email, leave_policy_id")
        .eq("status", "active")
        .is("deleted_at", null)
        .order("full_name");
      if (wholeLine) q = q.neq("id", user!.id);
      else if (scope === "team") {
        // Everyone who lists this person among their reporting managers (an employee can have several).
        const links = await supabase.from("employee_managers").select("employee_id").eq("manager_id", user!.id);
        if (links.error) throw links.error;
        const ids = Array.from(new Set((links.data ?? []).map((x) => x.employee_id)));
        if (!ids.length) return [];
        q = q.in("id", ids);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function TeamOverview({
  scope,
  variant,
  gate = false,
}: {
  scope: Scope;
  variant: "manager" | "hr" | "admin";
  /** Hide sections the viewer has no View permission for. */
  gate?: boolean;
}) {
  const today = todayISO();
  const { hasRole } = useAuth();
  const pAtt = usePermission("attendance");
  const pLeave = usePermission("leave");
  const pTasks = usePermission("tasks");
  const pLogs = usePermission("work_logs");
  const all = !gate || hasRole("super_admin");
  const can = { att: all || pAtt.view, leave: all || pLeave.view, tasks: all || pTasks.view, logs: all || pLogs.view };
  const people = useScopedPeople(scope);
  const ids = (people.data ?? []).map((p) => p.id);

  const stats = useQuery({
    queryKey: ["overview", scope, today, ids.join(",")],
    enabled: people.isSuccess,
    queryFn: async () => {
      if (ids.length === 0) return { att: [], leave: [], tasks: [], logs: [], depts: [], onLeave: [] as string[] };
      const [att, leave, tasks, logs, depts, onLeaveQ] = await Promise.all([
        supabase.from("attendance").select("employee_id, status, check_in_time").eq("attendance_date", today).in("employee_id", ids),
        supabase
          .from("leave_requests")
          .select("id, employee_id, leave_type, start_date, end_date, status")
          .eq("status", "PENDING")
          .in("employee_id", ids),
        supabase.from("tasks").select("id, status, assignee_id").in("assignee_id", ids),
        supabase
          .from("daily_work_logs")
          .select("id, employee_id, log_date, summary, hours_worked")
          .in("employee_id", ids)
          .order("log_date", { ascending: false })
          .limit(8),
        supabase.from("departments").select("id, name"),
        supabase.from("leave_requests").select("employee_id").eq("status", "APPROVED").lte("start_date", today).gte("end_date", today).in("employee_id", ids),
      ]);
      return {
        att: att.data ?? [],
        leave: leave.data ?? [],
        tasks: tasks.data ?? [],
        logs: logs.data ?? [],
        depts: depts.data ?? [],
        onLeave: (onLeaveQ.data ?? []).map((x) => x.employee_id),
      };
    },
  });

  if (people.isLoading || stats.isLoading) return <Loading />;
  const s = stats.data;
  if (!s) return null;
  const nameOf = (id: string) => people.data?.find((p) => p.id === id)?.full_name ?? "—";
  const present = s.att.length;
  const working = s.att.filter((a) => a.status === "checked_in").length;
  const checkedOut = present - working;
  const total = ids.length;
  const onLeave = (s.onLeave ?? []).filter((id) => !s.att.some((a) => a.employee_id === id)).length;
  const byStatus = ["NOT_STARTED", "IN_PROGRESS", "ON_HOLD", "COMPLETED", "CANCELLED"].map((st) => ({
    st,
    n: s.tasks.filter((t) => t.status === st).length,
  }));
  const completed = byStatus[3]!.n;
  const active = byStatus[0]!.n + byStatus[1]!.n + byStatus[2]!.n;
  const stLabel = (st: string) => (st === "NOT_STARTED" ? "pending" : st.replace("_", " ").toLowerCase());

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label={scope === "team" ? "Team size" : "Total employees"} value={total} />
        {can.att && <StatCard label="Present today" value={present} />}
        {can.att && <StatCard label="Absent today" value={Math.max(0, total - present - onLeave)} />}
        {can.att && <StatCard label="Currently working" value={working} />}
        {can.att && variant !== "hr" && <StatCard label="Checked out" value={checkedOut} />}
        {can.leave && <StatCard label="Pending leave" value={s.leave.length} />}
        {can.tasks && variant !== "hr" && <StatCard label="Active tasks" value={active} />}
        {can.tasks && variant !== "hr" && (
          <StatCard
            label="Completed tasks"
            value={completed}
            hint={s.tasks.length ? `${Math.round((completed / s.tasks.length) * 100)}% completion` : undefined}
          />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {can.att && <Panel title="Attendance today">
          <Bars
            rows={[
              { label: "Working", n: working },
              { label: "Checked out", n: checkedOut },
              { label: "On leave", n: onLeave },
              { label: "Absent", n: Math.max(0, total - present - onLeave) },
            ]}
            max={Math.max(total, 1)}
            tone="people"
          />
        </Panel>}
        {variant === "hr" ? (
          <Panel title="Departments">
            <Bars
              rows={s.depts.map((d) => ({
                label: d.name,
                n: (people.data ?? []).filter((p) => p.department_id === d.id).length,
              }))}
              max={Math.max(total, 1)}
              tone="people"
            />
          </Panel>
        ) : can.tasks && (
          <Panel title="Tasks by status">
            <Bars
              rows={byStatus.map((b) => ({ label: stLabel(b.st), n: b.n }))}
              max={Math.max(s.tasks.length, 1)}
              tone="tasks"
            />
          </Panel>
        )}
        {can.leave && <Panel title="Pending leave requests">
          {s.leave.length === 0 ? (
            <Empty>No pending requests.</Empty>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {s.leave.slice(0, 6).map((l) => (
                <li key={l.id} className="grid min-w-0 gap-1 py-2 sm:grid-cols-2 sm:gap-2">
                  <span className="font-medium">{nameOf(l.employee_id)}</span>
                  <span className="text-muted-foreground">
                    {l.leave_type.toLowerCase()} · {formatDate(l.start_date)} – {formatDate(l.end_date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>}
        {can.logs && <Panel title="Recent work logs">
          {s.logs.length === 0 ? (
            <Empty>No work logs yet.</Empty>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {s.logs.map((l) => (
                <li key={l.id} className="py-2">
                  <p className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                    <span className="font-medium">{nameOf(l.employee_id)}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(l.log_date)}</span>
                  </p>
                  <p className="line-clamp-1 text-muted-foreground">{l.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>}
        {variant === "hr" && can.att && (
          <Panel title="Recent activity (today's check-ins)">
            {s.att.length === 0 ? (
              <Empty>No check-ins yet today.</Empty>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {s.att.slice(0, 8).map((a) => (
                  <li key={a.employee_id} className="grid min-w-0 gap-1 py-2 sm:grid-cols-2 sm:gap-2">
                    <span>{nameOf(a.employee_id)}</span>
                    <span className="text-muted-foreground">checked in {formatTime(a.check_in_time)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}

export function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-border/80 bg-card p-4 shadow-card sm:p-5">
      <div className="mb-3 grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <h3 data-panel-heading className="min-w-0 break-words font-display text-base font-semibold">{title}</h3>
        {action && <div className="flex min-w-0 flex-wrap items-center gap-2 [&>input]:max-w-full">{action}</div>}
      </div>
      {children}
    </div>
  );
}

function Bars({ rows, max, tone }: { rows: { label: string; n: number }[]; max: number; tone: "people" | "tasks" }) {
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-1 flex justify-between text-xs">
            <span className="capitalize">{r.label}</span>
            <span className="font-semibold">{r.n}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className={`h-full rounded-full ${tone === "people" ? "bg-people" : "bg-tasks"}`} style={{ width: `${(r.n / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
