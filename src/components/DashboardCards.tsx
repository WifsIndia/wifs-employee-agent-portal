import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, Contact, ListChecks, MapPin, Target, Users, UsersRound, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permissions";
import { formatDate, formatTime, todayISO } from "@/lib/format";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, StatusPill } from "@/components/AppShell";

type Row = { id: string; title: string; sub?: string; status?: string };
type Stat = { label: string; value: number | string };
type CardData = { value: number | string; hint: string; stats: Stat[]; rows: Row[] };
type Tone = "leads" | "customers" | "targets" | "tasks" | "people";
type Def = {
  key: string; title: string; icon: LucideIcon; tone: Tone; to: string; search?: Record<string, string>;
  load: () => Promise<CardData>;
};

const TONES: Record<Tone, { icon: string; card: string }> = {
  leads: { icon: "bg-leads/10 text-leads", card: "border-leads/20 bg-leads/5" },
  customers: { icon: "bg-customers/10 text-customers", card: "border-customers/20 bg-customers/5" },
  targets: { icon: "bg-targets/10 text-targets", card: "border-targets/20 bg-targets/5" },
  tasks: { icon: "bg-tasks/10 text-tasks", card: "border-tasks/20 bg-tasks/5" },
  people: { icon: "bg-people/10 text-people", card: "border-people/20 bg-people/5" },
};

async function count(q: PromiseLike<{ count: number | null; error: { message: string } | null }>) {
  const { count: n, error } = await q;
  if (error) throw new Error(error.message);
  return n ?? 0;
}

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as T;
}

export function DashboardCards() {
  const { user, roles } = useAuth();
  const perms = usePermissions();
  const uid = user?.id ?? "";
  const today = todayISO();
  const can = (m: string) => perms.get(m).view;
  const isLead = roles.some((r) => ["super_admin", "admin", "hr", "manager", "ado"].includes(r));
  const orgWide = roles.some((r) => ["super_admin", "admin", "hr"].includes(r));

  const defs: Def[] = [];

  if (can("staff") && roles.some((r) => ["manager", "ado", "admin", "hr", "super_admin"].includes(r))) {
    defs.push({
      key: "team", title: orgWide ? "Team" : roles.includes("ado") ? "My agents" : "My team", icon: UsersRound, tone: "people", to: "/team",
      load: async () => {
        let q = supabase.from("profiles").select("id, full_name, designation").eq("status", "active").is("deleted_at", null).neq("id", uid).order("full_name");
        if (!orgWide && !roles.includes("manager")) {
          const links = must(await supabase.from("employee_managers").select("employee_id").eq("manager_id", uid)) as { employee_id: string }[];
          q = q.in("id", Array.from(new Set(links.map((x) => x.employee_id))).concat("00000000-0000-0000-0000-000000000000"));
        }
        const people = must(await q) as { id: string; full_name: string; designation: string | null }[];
        const ids = people.map((p) => p.id);
        const att = ids.length
          ? (must(await supabase.from("attendance").select("employee_id").eq("attendance_date", today).in("employee_id", ids.slice(0, 300))) as { employee_id: string }[])
          : [];
        const present = new Set(att.map((a) => a.employee_id)).size;
        return {
          value: people.length, hint: `${present} present today`,
          stats: [{ label: "Members", value: people.length }, { label: "Present today", value: present }, { label: "Not checked in", value: Math.max(people.length - present, 0) }],
          rows: people.slice(0, 6).map((p) => ({ id: p.id, title: p.full_name, sub: p.designation ?? undefined })),
        };
      },
    });
  }

  if (can("employees") && roles.some((r) => ["super_admin", "admin", "hr"].includes(r))) {
    defs.push({
      key: "employees", title: "Users", icon: Users, tone: "people", to: "/admin/employees",
      load: async () => {
        const all = must(await supabase.from("profiles").select("id, full_name, designation, status, joining_date").is("deleted_at", null).order("created_at", { ascending: false })) as
          { id: string; full_name: string; designation: string | null; status: string; joining_date: string | null }[];
        const active = all.filter((p) => p.status === "active").length;
        return {
          value: active, hint: `${all.length - active} inactive`,
          stats: [{ label: "Active", value: active }, { label: "Inactive", value: all.length - active }, { label: "Total", value: all.length }],
          rows: all.slice(0, 6).map((p) => ({ id: p.id, title: p.full_name, sub: [p.designation, p.joining_date && `Joined ${formatDate(p.joining_date)}`].filter(Boolean).join(" · "), status: p.status })),
        };
      },
    });
  }

  if (can("customers")) {
    defs.push({
      key: "customers", title: isLead ? "Customers" : "My customers", icon: Contact, tone: "customers", to: "/customers",
      load: async () => {
        const monthStart = `${today.slice(0, 7)}-01`;
        const [c, total, newThisMonth] = await Promise.all([
          supabase.from("customers").select("id, full_name, customer_code, city").order("created_at", { ascending: false }).limit(6).then(must) as Promise<{ id: string; full_name: string; customer_code: string; city: string | null }[]>,
          count(supabase.from("customers").select("id", { count: "exact", head: true })),
          count(supabase.from("customers").select("id", { count: "exact", head: true }).gte("created_at", monthStart)),
        ]);
        return {
          value: total, hint: `${newThisMonth} new this month`,
          stats: [{ label: "Visible customers", value: total }, { label: "New this month", value: newThisMonth }],
          rows: c.map((x) => ({ id: x.id, title: x.full_name, sub: [x.customer_code, x.city].filter(Boolean).join(" · ") })),
        };
      },
    });
  }

  if (can("leads")) {
    defs.push({
      key: "leads", title: isLead ? "Leads" : "My leads", icon: Target, tone: "leads", to: "/leads", search: { due: "overdue" },
      load: async () => {
        const activeQ = () => supabase.from("leads").select("id", { count: "exact", head: true }).not("status", "in", "(CONVERTED,LOST)");
        const [rows, active, overdue, dueToday, mine] = await Promise.all([
          supabase.from("leads").select("id, lead_code, product_interest, category_id, partner_company_id, product_id, status, next_follow_up").not("status", "in", "(CONVERTED,LOST)").lte("next_follow_up", today).order("next_follow_up", { ascending: true }).limit(6).then(must) as Promise<{ id: string; lead_code: string; product_interest: string; category_id: string | null; partner_company_id: string | null; product_id: string | null; status: string; next_follow_up: string | null }[]>,
          count(activeQ()),
          count(activeQ().lt("next_follow_up", today)),
          count(activeQ().eq("next_follow_up", today)),
          // Same rule as the lead list: owner or any assigned user, each lead counted once, within RLS visibility.
          supabase.from("lead_assignees").select("lead_id").eq("user_id", uid).then(must).then(async (links) => {
            const ids = [...new Set((links as { lead_id: string }[]).map((l) => l.lead_id))];
            return count(ids.length ? activeQ().or(`owner_id.eq.${uid},id.in.(${ids.join(",")})`) : activeQ().eq("owner_id", uid));
          }),
        ]);
        const [categories, companies, products] = await Promise.all([
          supabase.from("product_categories").select("id, name").then(must) as Promise<{ id: string; name: string }[]>,
          supabase.from("companies").select("id, name").eq("kind", "partner").then(must) as Promise<{ id: string; name: string }[]>,
          supabase.from("products").select("id, name").then(must) as Promise<{ id: string; name: string }[]>,
        ]);
        return {
          value: active, hint: overdue ? `${overdue} overdue follow-ups` : `${dueToday} due today`,
          stats: [{ label: "Active", value: active }, { label: "Overdue", value: overdue }, { label: "Due today", value: dueToday }, { label: "Assigned to me", value: mine }],
          rows: rows.map((x) => {
            const category = categories.find((c) => c.id === x.category_id)?.name ?? x.product_interest.replaceAll("_", " ").toLowerCase();
            const company = companies.find((c) => c.id === x.partner_company_id)?.name ?? "Company not decided";
            const product = products.find((p) => p.id === x.product_id)?.name;
            return { id: x.id, title: `${x.lead_code} · ${category} · ${company}${product ? ` · ${product}` : ""}`, sub: x.next_follow_up ? `Follow-up ${formatDate(x.next_follow_up)}` : undefined, status: x.status };
          }),
        };
      },
    });
  }

  if (can("attendance")) {
    defs.push({
      key: "attendance", title: "My attendance", icon: MapPin, tone: "people", to: "/attendance",
      load: async () => {
        const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
        const a = must(await supabase.from("attendance").select("id, attendance_date, check_in_time, check_out_time, worked_minutes, late_minutes").eq("employee_id", uid).gte("attendance_date", since).order("check_in_time", { ascending: false })) as
          { id: string; attendance_date: string; check_in_time: string | null; check_out_time: string | null; worked_minutes: number | null; late_minutes: number | null }[];
        const days = new Set(a.map((x) => x.attendance_date)).size;
        const late = new Set(a.filter((x) => (x.late_minutes ?? 0) > 0).map((x) => x.attendance_date)).size;
        const open = a.find((x) => x.attendance_date === today && !x.check_out_time);
        const todayDone = a.some((x) => x.attendance_date === today);
        return {
          value: open ? "In" : todayDone ? "Done" : "Not in", hint: `${days} days in last 30`,
          stats: [{ label: "Days present (30d)", value: days }, { label: "Late days", value: late }, { label: "Pending action", value: open ? "Check out" : todayDone ? "None" : "Check in" }],
          rows: a.slice(0, 6).map((x) => ({ id: x.id, title: formatDate(x.attendance_date), sub: `${x.check_in_time ? formatTime(x.check_in_time) : "—"} → ${x.check_out_time ? formatTime(x.check_out_time) : "open"}${x.worked_minutes ? ` · ${Math.round(x.worked_minutes / 6) / 10}h` : ""}` })),
        };
      },
    });
  }

  if (can("leave")) {
    const approver = perms.get("leave").approve && isLead;
    defs.push({
      key: "leave", title: approver ? "Leave & approvals" : "My leave", icon: CalendarDays, tone: "people", to: "/leave",
      load: async () => {
        const mine = must(await supabase.from("leave_requests").select("id, leave_type, start_date, end_date, status").eq("employee_id", uid).order("created_at", { ascending: false }).limit(50)) as
          { id: string; leave_type: string; start_date: string; end_date: string; status: string }[];
        const pending = approver
          ? (must(await supabase.from("leave_requests").select("id, leave_type, start_date, end_date, status, employee:profiles!leave_requests_employee_id_fkey(full_name)").eq("status", "PENDING").neq("employee_id", uid).order("start_date").limit(50)) as
              unknown as { id: string; leave_type: string; start_date: string; end_date: string; status: string; employee: { full_name: string } | null }[])
          : [];
        const myPending = mine.filter((x) => x.status === "PENDING").length;
        const rows = approver && pending.length
          ? pending.slice(0, 6).map((x) => ({ id: x.id, title: x.employee?.full_name ?? "Employee", sub: `${x.leave_type} · ${formatDate(x.start_date)} – ${formatDate(x.end_date)}`, status: x.status }))
          : mine.slice(0, 6).map((x) => ({ id: x.id, title: x.leave_type, sub: `${formatDate(x.start_date)} – ${formatDate(x.end_date)}`, status: x.status }));
        return {
          value: approver ? pending.length : myPending, hint: approver ? "awaiting your approval" : "my pending requests",
          stats: [...(approver ? [{ label: "To approve", value: pending.length }] : []), { label: "My pending", value: myPending }, { label: "My approved", value: mine.filter((x) => x.status === "APPROVED").length }],
          rows,
        };
      },
    });
  }

  if (can("tasks")) {
    defs.push({
      key: "work", title: "Pending work", icon: ListChecks, tone: "tasks", to: "/tasks",
      load: async () => {
        const t = must(await supabase.from("tasks").select("id, title, status, due_date, priority, task_assignees!inner(user_id)").eq("task_assignees.user_id", uid).not("status", "in", "(COMPLETED,CANCELLED)").order("due_date", { ascending: true, nullsFirst: false })) as
          { id: string; title: string; status: string; due_date: string | null; priority: string }[];
        const overdue = t.filter((x) => x.due_date && x.due_date < today).length;
        const log = can("work_logs") ? must(await supabase.from("daily_work_logs").select("id").eq("employee_id", uid).eq("log_date", today)) as { id: string }[] : null;
        return {
          value: t.length, hint: overdue ? `${overdue} overdue` : "open tasks",
          stats: [{ label: "Open tasks", value: t.length }, { label: "Overdue", value: overdue }, { label: "Urgent / high", value: t.filter((x) => ["URGENT", "HIGH"].includes(x.priority)).length }, ...(log ? [{ label: "Today's work log", value: log.length ? "Submitted" : "Pending" }] : [])],
          rows: t.slice(0, 6).map((x) => ({ id: x.id, title: x.title, sub: [x.priority, x.due_date && `Due ${formatDate(x.due_date)}`].filter(Boolean).join(" · "), status: x.status })),
        };
      },
    });
  }

  if (!perms.ready) {
    return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>;
  }
  if (!defs.length) return null;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {defs.map((d) => <DashCard key={d.key} def={d} uid={uid} />)}
    </div>
  );
}

function DashCard({ def, uid }: { def: Def; uid: string }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["dash-card", def.key, uid, todayISO()], enabled: !!uid, queryFn: def.load, staleTime: 30_000 });
  const Icon = def.icon;
  const tone = TONES[def.tone];
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`group min-w-0 rounded-xl border p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${tone.card}`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{def.title}</p>
          <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${tone.icon}`}><Icon className="size-4" /></span>
        </div>
        {q.isLoading ? <Skeleton className="mt-2 h-7 w-16" /> : q.isError ? (
          <p className="mt-2 flex items-center gap-1 text-sm text-destructive"><AlertTriangle className="size-4" /> Couldn't load</p>
        ) : (
          <>
            <p className="mt-1 font-display text-2xl font-bold">{q.data?.value}</p>
            <p className="truncate text-xs text-muted-foreground">{q.data?.hint}</p>
          </>
        )}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className={`grid size-8 place-items-center rounded-lg ${tone.icon}`}><Icon className="size-4" /></span>{def.title}
            </DialogTitle>
            <DialogDescription>Summary of records you are allowed to see.</DialogDescription>
          </DialogHeader>
          <Body q={q} />
          <DialogFooter>
            <Button asChild>
              <Link to={def.to} search={def.search as never} onClick={() => setOpen(false)}>View more</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Body({ q }: { q: { isLoading: boolean; isError: boolean; error: unknown; data?: CardData; refetch: () => unknown } }): ReactNode {
  if (q.isLoading) return <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-32" /></div>;
  if (q.isError || !q.data) return (
    <div className="space-y-2 text-sm text-destructive">
      <p>{q.error instanceof Error ? q.error.message : "Couldn't load this summary."}</p>
      <Button variant="outline" size="sm" onClick={() => q.refetch()}>Try again</Button>
    </div>
  );
  const d = q.data;
  return (
    <div className="min-w-0 space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {d.stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-border p-2">
            <p className="font-display text-lg font-bold">{s.value}</p>
            <p className="text-[11px] leading-tight text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>
      {d.rows.length === 0 ? <Empty>No records to show.</Empty> : (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {d.rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{r.title}</p>
                {r.sub && <p className="truncate text-xs text-muted-foreground">{r.sub}</p>}
              </div>
              {r.status && <StatusPill status={r.status} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
