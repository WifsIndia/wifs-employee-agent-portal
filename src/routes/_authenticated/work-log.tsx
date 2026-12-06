import { RequireModule } from "@/components/AppShell";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { LogIn, LogOut, Pencil, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { daysAgoISO, pageHead } from "@/lib/meta";
import { formatDate, formatTime, todayISO } from "@/lib/format";
import { entryMinutes, fmtClock, fmtMinutes, toMinutes, unionMinutes } from "@/lib/worklog";
import { taskTypeLabel } from "@/lib/tasks";
import { ConfirmDelete, NativeSelect } from "@/components/settings/shared";
import { Empty, Loading, PageHeader } from "@/components/AppShell";
import { Panel } from "@/components/TeamOverview";
import { SearchSelect } from "@/components/ui/search-select";
import { usePermission } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/work-log")({
  head: () => pageHead("Daily Work Log", "Record timed work entries and view your daily diary with attendance."),
  component: () => <RequireModule module="work_logs"><WorkLogPage /></RequireModule>,
});

interface Log {
  id: string;
  log_date: string;
  employee_id: string;
  created_at?: string;
  updated_at?: string;
  summary: string;
  work_completed: string | null;
  hours_worked: number | null;
  notes: string | null;
  start_time: string | null;
  end_time: string | null;
  task_id: string | null;
  status: string | null;
  employee?: { full_name: string } | null;
  task?: { title: string; task_type: string | null; task_type_other: string | null } | null;
}
const LOG_SELECT = "*, task:tasks(title, task_type, task_type_other)";
const byStart = (a: Log, b: Log) => (toMinutes(a.start_time) ?? 9999) - (toMinutes(b.start_time) ?? 9999);

/** Logged minutes for one day: timed entries count overlaps once; older untimed entries use their hours. */
function dayLogged(logs: Log[]) {
  const timed = logs.filter((l) => l.start_time && l.end_time);
  const untimed = logs.filter((l) => !(l.start_time && l.end_time)).reduce((m, l) => m + Number(l.hours_worked ?? 0) * 60, 0);
  return unionMinutes(timed) + untimed;
}

function WorkLogPage() {
  const { user, hasRole } = useAuth();
  const today = todayISO();
  const canSeeTeam = hasRole("admin", "hr", "manager", "ado");
  const [tab, setTab] = useState<"mine" | "team" | "diary">("mine");
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title="Daily Work" description="Log each piece of work with its start and end time, and see your day alongside attendance." />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={tab === "mine" ? "default" : "outline"} onClick={() => setTab("mine")}>My work</Button>
        {canSeeTeam && (
          <Button size="sm" variant={tab === "team" ? "default" : "outline"} onClick={() => setTab("team")}>
            {hasRole("admin", "hr") ? "All employees" : "My team"}
          </Button>
        )}
        <Button size="sm" variant={tab === "diary" ? "default" : "outline"} onClick={() => setTab("diary")}>Daily diary</Button>
      </div>
      {tab === "mine" ? <MyWork uid={user!.id} today={today} /> : tab === "team" ? <TeamLogs uid={user!.id} /> : <Diary uid={user!.id} today={today} canSeeTeam={canSeeTeam} />}
    </div>
  );
}

function useVisiblePeople(uid: string, enabled: boolean) {
  return useQuery({
    queryKey: ["work-logs", "people", uid],
    enabled,
    queryFn: async () =>
      (await supabase.from("profiles").select("id, full_name, employee_code").neq("id", uid).is("deleted_at", null).order("full_name")).data ?? [],
  });
}

function MyWork({ uid, today }: { uid: string; today: string }) {
  const perm = usePermission("work_logs");
  const qc = useQueryClient();
  const [date, setDate] = useState(today);
  const [edit, setEdit] = useState<Log | "new" | null>(null);
  const day = useQuery({
    queryKey: ["work-logs", "day", uid, date],
    queryFn: async () => {
      const { data, error } = await supabase.from("daily_work_logs").select(LOG_SELECT).eq("employee_id", uid).eq("log_date", date);
      if (error) throw error;
      return ((data ?? []) as unknown as Log[]).sort(byStart);
    },
  });
  const recent = useQuery({
    queryKey: ["work-logs", "recent", uid],
    queryFn: async () =>
      ((await supabase.from("daily_work_logs").select(LOG_SELECT).eq("employee_id", uid).gte("log_date", daysAgoISO(30)).order("log_date", { ascending: false }).limit(300)).data ?? []) as unknown as Log[],
  });
  const remove = async (id: string) => {
    const { error } = await supabase.from("daily_work_logs").delete().eq("id", id);
    if (error) { toast.error("Could not delete this entry."); return false; }
    toast.success("Entry deleted");
    qc.invalidateQueries({ queryKey: ["work-logs"] });
  };
  const logs = day.data ?? [];
  const days = Array.from(new Set((recent.data ?? []).filter((l) => l.log_date !== date).map((l) => l.log_date)));
  return (
    <>
      <Panel
        title={`Work entries · ${formatDate(date)}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value || today)} className="w-auto" />
            {perm.create && <Button size="sm" onClick={() => setEdit("new")}><Plus className="size-4" /> Add entry</Button>}
          </div>
        }
      >
        <p className="mb-3 text-sm">Total logged: <b>{fmtMinutes(dayLogged(logs))}</b> <span className="text-xs text-muted-foreground">(overlapping time counted once)</span></p>
        {day.isLoading ? <Loading /> : !logs.length ? <Empty>No work entries for this date yet.</Empty> : (
          <ul className="divide-y divide-border">
            {logs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                <EntryText l={l} />
                <div className="flex gap-1">
                  {perm.edit && <Button size="sm" variant="ghost" aria-label="Edit entry" onClick={() => setEdit(l)}><Pencil className="size-4" /></Button>}
                  {perm.delete && <ConfirmDelete what="this work entry" onConfirm={() => remove(l.id)} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Last 30 days">
        {recent.isLoading ? <Loading /> : !days.length ? <Empty>No earlier entries.</Empty> : (
          <ul className="divide-y divide-border">
            {days.map((d) => {
              const list = (recent.data ?? []).filter((l) => l.log_date === d).sort(byStart);
              return (
                <li key={d} className="py-3 text-sm">
                  <button className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary hover:underline" onClick={() => setDate(d)}>
                    {formatDate(d)} · {fmtMinutes(dayLogged(list))}
                  </button>
                  {list.map((l) => <EntryText key={l.id} l={l} compact />)}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {edit && <EntryDialog uid={uid} date={date} today={today} log={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function EntryText({ l, compact, showName }: { l: Log; compact?: boolean; showName?: boolean }) {
  const mins = entryMinutes(l.start_time, l.end_time);
  return (
    <div className="min-w-0 flex-1">
      <p className={compact ? "text-sm" : "font-semibold"}>
        {l.start_time && l.end_time ? <span className="mr-2 font-mono text-xs text-muted-foreground">{fmtClock(l.start_time)} – {fmtClock(l.end_time)}</span> : null}
        {showName && `${l.employee?.full_name ?? "—"} · `}
        {l.summary}
        <span className="ml-2 text-xs font-normal text-muted-foreground">{mins ? fmtMinutes(mins) : l.hours_worked != null ? `${l.hours_worked}h` : ""}</span>
      </p>
      {!compact && l.work_completed && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{l.work_completed}</p>}
      {!compact && (l.task || l.status) && (
        <p className="mt-1 text-xs text-muted-foreground">
          {l.task && `Task: ${l.task.title}${l.task.task_type ? ` (${taskTypeLabel(l.task.task_type, l.task.task_type_other)})` : ""}`}
          {l.task && l.status && " · "}
          {l.status && l.status.replace("_", " ").toLowerCase()}
        </p>
      )}
      {!compact && l.notes && <p className="mt-1 text-xs italic text-muted-foreground">{l.notes}</p>}
    </div>
  );
}

function EntryDialog({ uid, date, today, log, onClose }: { uid: string; date: string; today: string; log: Log | null; onClose: () => void }) {
  const qc = useQueryClient();
  const tasks = useQuery({
    queryKey: ["work-log-tasks", uid],
    queryFn: async () => {
      const { data } = await supabase.from("tasks").select("id, title, assignee_id, task_assignees(user_id)").order("created_at", { ascending: false }).limit(300);
      return (data ?? []).filter((t) => t.assignee_id === uid || t.task_assignees.some((a) => a.user_id === uid));
    },
  });
  const [f, setF] = useState({
    log_date: log?.log_date ?? date,
    start_time: log?.start_time?.slice(0, 5) ?? "",
    end_time: log?.end_time?.slice(0, 5) ?? "",
    summary: log?.summary ?? "",
    work_completed: log?.work_completed ?? "",
    task_id: log?.task_id ?? "",
    status: log?.status ?? "",
    notes: log?.notes ?? "",
  });
  const mins = entryMinutes(f.start_time, f.end_time);
  const overnight = !!f.start_time && !!f.end_time && f.end_time < f.start_time;
  const save = async () => {
    if (!f.summary.trim()) return toast.error("Please describe the task or activity.");
    if (!f.start_time || !f.end_time) return toast.error("Start and end times are required.");
    if (f.start_time === f.end_time) return toast.error("End time must be later than start time.");
    if (f.log_date > today) return toast.error("You cannot log work for a future date.");
    if (mins > 16 * 60) return toast.error("An entry can't be longer than 16 hours. Check the start and end times.");
    const payload = {
      log_date: f.log_date, start_time: f.start_time, end_time: f.end_time,
      summary: f.summary.trim(), work_completed: f.work_completed.trim() || null,
      hours_worked: Math.round((mins / 60) * 100) / 100,
      task_id: f.task_id || null, status: f.status || null, notes: f.notes.trim() || null,
    };
    const { error } = log
      ? await supabase.from("daily_work_logs").update(payload).eq("id", log.id)
      : await supabase.from("daily_work_logs").insert({ ...payload, employee_id: uid });
    if (error) return toast.error("Could not save this work entry.");
    toast.success("Work entry saved");
    qc.invalidateQueries({ queryKey: ["work-logs"] });
    qc.invalidateQueries({ queryKey: ["my-dashboard"] });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader><DialogTitle>{log ? "Edit work entry" : "Add work entry"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label>Work date</Label><Input type="date" max={today} value={f.log_date} onChange={(e) => setF({ ...f, log_date: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Start time</Label><Input type="time" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>End time</Label><Input type="time" value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} /></div>
          </div>
          <p className="text-sm">Duration: <b>{mins ? fmtMinutes(mins) : "—"}</b>{overnight && <span className="ml-2 text-xs text-muted-foreground">(ends the next day)</span>}</p>
          <div className="space-y-1.5"><Label>Task or activity *</Label><Input value={f.summary} maxLength={300} placeholder="e.g. Client follow-up" onChange={(e) => setF({ ...f, summary: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Details</Label><Textarea value={f.work_completed} maxLength={4000} onChange={(e) => setF({ ...f, work_completed: e.target.value })} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Related task (optional)</Label>
              <SearchSelect aria-label="Related task" noneLabel="No task" value={f.task_id} onChange={(v) => setF({ ...f, task_id: v })}
                options={(tasks.data ?? []).map((t) => ({ value: t.id, label: t.title }))} />
            </div>
            <div className="space-y-1.5"><Label>Status</Label>
              <NativeSelect value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                <option value="">—</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option><option value="BLOCKED">Blocked</option>
              </NativeSelect>
            </div>
          </div>
          <div className="space-y-1.5"><Label>Notes</Label><Input value={f.notes} maxLength={1000} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TeamLogs({ uid }: { uid: string }) {
  const [emp, setEmp] = useState("");
  const [from, setFrom] = useState(daysAgoISO(7));
  const people = useVisiblePeople(uid, true);
  const team = useQuery({
    queryKey: ["work-logs", "team", uid, from],
    queryFn: async () =>
      ((await supabase.from("daily_work_logs").select(`${LOG_SELECT}, employee:profiles!daily_work_logs_employee_id_fkey(full_name)`)
        .neq("employee_id", uid).gte("log_date", from).order("log_date", { ascending: false }).order("employee_id").limit(500)).data ?? []) as unknown as Log[],
  });
  const rows = (team.data ?? []).filter((l) => !emp || l.employee_id === emp);
  return (
    <Panel
      title="Team work logs"
      action={
        <div className="flex flex-wrap gap-2">
          <SearchSelect byRole aria-label="Filter by employee" noneLabel="All employees" value={emp} onChange={setEmp} className="w-full sm:w-52"
            options={(people.data ?? []).map((p) => ({ value: p.id, label: p.full_name, hint: p.employee_code ?? undefined }))} />
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-auto" />
        </div>
      }
    >
      {team.isLoading ? <Loading /> : !rows.length ? <Empty>No work logs found.</Empty> : (
        <ul className="divide-y divide-border">
          {rows.map((l, i) => (
            <li key={l.id} className="py-3 text-sm">
              {rows[i - 1]?.log_date !== l.log_date && <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-primary">{formatDate(l.log_date)}</p>}
              <EntryText l={l} showName />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Minutes after midnight (organization time) for a timestamp on the given date; later days run past 24h. */
function clockMinutes(ts: string, date: string) {
  const local = new Date(new Date(ts).getTime() + 330 * 60000);
  const base = new Date(`${date}T00:00:00Z`).getTime();
  return Math.round((local.getTime() - base) / 60000);
}

type Event =
  | { kind: "in" | "out"; at: number; time: string; auto?: boolean }
  | { kind: "work"; at: number; log: Log };

function Diary({ uid, today, canSeeTeam }: { uid: string; today: string; canSeeTeam: boolean }) {
  const [date, setDate] = useState(today);
  const [emp, setEmp] = useState("");
  const people = useVisiblePeople(uid, canSeeTeam);
  const who = emp || uid;
  const q = useQuery({
    queryKey: ["work-logs", "diary", who, date],
    queryFn: async () => {
      const [att, logs] = await Promise.all([
        supabase.from("attendance").select("id, check_in_time, check_out_time, auto_checked_out, worked_minutes, status").eq("employee_id", who).eq("attendance_date", date).order("check_in_time"),
        supabase.from("daily_work_logs").select(LOG_SELECT).eq("employee_id", who).eq("log_date", date),
      ]);
      if (att.error) throw att.error;
      if (logs.error) throw logs.error;
      return { att: att.data ?? [], logs: (logs.data ?? []) as unknown as Log[] };
    },
  });
  const att = q.data?.att ?? [];
  const logs = q.data?.logs ?? [];
  const attMinutes = att.reduce((m, a) => m + (a.check_in_time ? Math.max(0, Math.round(((a.check_out_time ? new Date(a.check_out_time).getTime() : Date.now()) - new Date(a.check_in_time).getTime()) / 60000)) : 0), 0);
  const events: Event[] = [];
  for (const a of att) {
    if (a.check_in_time) events.push({ kind: "in", at: clockMinutes(a.check_in_time, date), time: a.check_in_time });
    if (a.check_out_time) events.push({ kind: "out", at: clockMinutes(a.check_out_time, date), time: a.check_out_time, auto: a.auto_checked_out });
  }
  for (const l of logs) events.push({ kind: "work", at: toMinutes(l.start_time) ?? 24 * 60 + 1, log: l });
  events.sort((a, b) => a.at - b.at || (a.kind === "in" ? -1 : b.kind === "in" ? 1 : 0));
  return (
    <Panel
      title={`Daily diary · ${formatDate(date)}`}
      action={
        <div className="flex flex-wrap gap-2">
          {canSeeTeam && (
            <SearchSelect byRole aria-label="Employee" value={emp} onChange={setEmp} noneLabel="Me" className="w-full sm:w-56"
              options={(people.data ?? []).map((p) => ({ value: p.id, label: p.full_name, hint: p.employee_code ?? undefined }))} />
          )}
          <Input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value || today)} className="w-auto" />
        </div>
      }
    >
      {q.isLoading ? <Loading /> : q.isError ? <Empty>This diary isn't available to you.</Empty> : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Stat label="Attendance duration" value={att.length ? fmtMinutes(attMinutes) : "Not checked in"} />
            <Stat label="Logged work" value={fmtMinutes(dayLogged(logs))} />
            <Stat label="Work entries" value={String(logs.length)} />
          </div>
          {!events.length ? <Empty>No attendance or work entries for this date.</Empty> : (
            <ol className="relative space-y-3 border-l-2 border-border pl-5">
              {events.map((e, i) => e.kind === "work" ? (
                <li key={e.log.id} className="relative">
                  <span className="absolute -left-[27px] top-2 size-3 rounded-full bg-primary" />
                  <div className="rounded-lg border border-border bg-card p-3 text-sm">
                    <p className="font-mono text-xs text-muted-foreground">
                      {e.log.start_time && e.log.end_time ? `${fmtClock(e.log.start_time)} – ${fmtClock(e.log.end_time)} · ${fmtMinutes(entryMinutes(e.log.start_time, e.log.end_time))}` : `No times recorded${e.log.hours_worked != null ? ` · ${e.log.hours_worked}h` : ""}`}
                    </p>
                    <p className="font-semibold">
                      {e.log.task?.task_type && <span className="mr-1 text-primary">{taskTypeLabel(e.log.task.task_type, e.log.task.task_type_other)} —</span>}
                      {e.log.summary}
                    </p>
                    {e.log.task && <p className="text-xs text-muted-foreground">Task: {e.log.task.title}</p>}
                    {e.log.work_completed && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{e.log.work_completed}</p>}
                    {e.log.notes && <p className="mt-1 text-xs italic text-muted-foreground">{e.log.notes}</p>}
                  </div>
                </li>
              ) : (
                <li key={`${e.kind}-${i}`} className="relative">
                  <span className={`absolute -left-[29px] top-0.5 flex size-4 items-center justify-center rounded-full ${e.kind === "in" ? "bg-success text-success-foreground" : "bg-muted-foreground text-background"}`}>
                    {e.kind === "in" ? <LogIn className="size-2.5" /> : <LogOut className="size-2.5" />}
                  </span>
                  <p className="text-sm font-semibold">
                    {formatTime(e.time)} — {e.kind === "in" ? "Check-in" : "Check-out"}
                    {e.kind === "out" && <span className="ml-2 text-xs font-normal text-muted-foreground">{e.auto ? "Automatic (office closing time)" : "Manual"}</span>}
                  </p>
                </li>
              ))}
            </ol>
          )}
          {!logs.length && att.length > 0 && <p className="mt-3 text-sm text-muted-foreground">No work entries were logged for this day.</p>}
        </>
      )}
    </Panel>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-display text-lg font-semibold">{value}</p>
    </div>
  );
}
