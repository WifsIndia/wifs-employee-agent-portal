import { RequireModule } from "@/components/AppShell";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import { usePermission } from "@/lib/permissions";
import { pageHead } from "@/lib/meta";
import { todayISO } from "@/lib/format";
import { formatDate } from "@/lib/format";
import { Empty, Loading, PageHeader, StatusPill } from "@/components/AppShell";
import { useScopedPeople } from "@/components/TeamOverview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/settings/shared";
import { MultiSearchSelect, OTHER, SearchSelect } from "@/components/ui/search-select";
import { TASK_TYPES, taskCompanyLabel, taskTypeLabel } from "@/lib/tasks";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => pageHead("Tasks", "View, update and assign tasks."),
  component: () => <RequireModule module="tasks"><TasksPage /></RequireModule>,
});

type TaskStatus = Database["public"]["Enums"]["task_status"];
type TaskPriority = Database["public"]["Enums"]["task_priority"];
const STATUSES: TaskStatus[] = ["NOT_STARTED", "IN_PROGRESS", "ON_HOLD", "COMPLETED", "CANCELLED"];
const PRIORITIES: TaskPriority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const label = (s: string) =>
  s === "NOT_STARTED" ? "Pending" : s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  project_id: string | null;
  assignee_id: string;
  created_by: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  progress: number;
  start_date: string | null;
  due_date: string | null;
  assignee: { full_name: string } | null;
  project: { name: string } | null;
  task_type: string | null;
  task_type_other: string | null;
  company_id: string | null;
  company_other: string | null;
  company: { name: string } | null;
  task_assignees: { user_id: string; profile: { full_name: string } | null }[];
}
const assigneeIds = (t: TaskRow) => Array.from(new Set([t.assignee_id, ...(t.task_assignees ?? []).map((a) => a.user_id)]));
const assigneeNames = (t: TaskRow) => {
  const names = new Map<string, string>([[t.assignee_id, t.assignee?.full_name ?? "—"]]);
  for (const a of t.task_assignees ?? []) if (!names.has(a.user_id)) names.set(a.user_id, a.profile?.full_name ?? "—");
  return Array.from(names.values()).join(", ");
};

function TasksPage() {
  const { user, hasRole } = useAuth();
  const perm = usePermission("tasks");
  const canManage = hasRole("admin", "manager", "ado") && perm.create;
  const [filter, setFilter] = useState<"ALL" | TaskStatus>("ALL");
  const [mineOnly, setMineOnly] = useState(!canManage);
  const [editing, setEditing] = useState<TaskRow | "new" | null>(null);
  const [viewing, setViewing] = useState<TaskRow | null>(null);
  const [emp, setEmp] = useState("");
  const canFilterEmp = hasRole("admin", "hr", "manager");
  const today = todayISO();

  const { data, isLoading } = useQuery({
    queryKey: ["tasks", user?.id, mineOnly],
    enabled: !!user,
    queryFn: async () => {
      let q = supabase
        .from("tasks")
        .select("*, assignee:profiles!tasks_assignee_id_fkey(full_name), project:projects(name), company:companies(name), task_assignees(user_id, profile:profiles!task_assignees_user_id_fkey(full_name))")
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false });
      const { data, error } = await q;
      if (error) throw error;
      const list = (data ?? []) as unknown as TaskRow[];
      return mineOnly ? list.filter((t) => assigneeIds(t).includes(user!.id)) : list;
    },
  });

  const isOpen = (t: TaskRow) => t.status !== "COMPLETED" && t.status !== "CANCELLED";
  const isOverdue = (t: TaskRow) => !!t.due_date && t.due_date < today && isOpen(t);
  // Employees come from tasks the viewer can already see, so the list stays inside their permitted scope.
  const assignees = Array.from(new Map((data ?? []).flatMap((t) => [[t.assignee_id, t.assignee?.full_name ?? "—"] as [string, string], ...(t.task_assignees ?? []).map((a) => [a.user_id, a.profile?.full_name ?? "—"] as [string, string])])).entries()).sort((a, b) => a[1].localeCompare(b[1]));
  const rows = (data ?? []).filter((t) => (filter === "ALL" || t.status === filter) && (!emp || assigneeIds(t).includes(emp)));
  const overdueCount = rows.filter(isOverdue).length;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={canManage ? "Tasks" : "My Tasks"}
        description={canManage ? "Create, assign and monitor tasks." : "Tasks assigned to you."}
        action={
          canManage && (
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" /> New task
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {(["ALL", ...STATUSES] as const).map((s) => (
          <Button key={s} size="sm" variant={filter === s ? "default" : "outline"} onClick={() => setFilter(s)}>
            {s === "ALL" ? "All" : label(s)}
          </Button>
        ))}
        {canFilterEmp && !mineOnly && (
          <SearchSelect byRole aria-label="Filter by employee" noneLabel="All employees" value={emp} onChange={setEmp} className="w-full sm:w-56"
            options={assignees.map(([id, name]) => ({ value: id, label: name }))} />
        )}
        {canManage && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setMineOnly((v) => !v)}>
            {mineOnly ? "Show all tasks I can see" : "Show only mine"}
          </Button>
        )}
      </div>
      {overdueCount > 0 && (
        <p className="mb-3 rounded-md bg-destructive/10 p-3 text-sm text-destructive">{overdueCount} overdue task{overdueCount > 1 ? "s" : ""} — past the due date and still open.</p>
      )}
      {isLoading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <Empty>No tasks found.</Empty>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map((t) => (
            <button
              key={t.id}
              onClick={() => setViewing(t)}
              className={`min-w-0 rounded-xl border bg-card p-4 text-left transition-shadow hover:shadow-md ${isOverdue(t) ? "border-destructive" : "border-border"}`}
            >
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <p className="min-w-0 break-words font-semibold">{t.title}</p>
                <StatusPill status={t.priority} />
              </div>
              {(t.task_type || taskCompanyLabel(t)) && (
                <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                  {t.task_type && <span className="rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground">{taskTypeLabel(t.task_type, t.task_type_other)}</span>}
                  {taskCompanyLabel(t) && <span className="rounded-full border border-border px-2 py-0.5">{taskCompanyLabel(t)}</span>}
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {assigneeNames(t)}
                {t.project?.name ? ` · ${t.project.name}` : ""}
                {t.due_date ? ` · due ${formatDate(t.due_date)}` : ""}
              </p>
              {isOverdue(t) && <p className="mt-1 text-xs font-semibold text-destructive">Overdue</p>}
              <div className="mt-3 flex items-center gap-3">
                <Progress value={t.progress} className="h-2 min-w-0 flex-1" />
                <span className="text-xs font-semibold">{t.progress}%</span>
                <StatusPill status={t.status} />
              </div>
            </button>
          ))}
        </div>
      )}
      {editing && <TaskForm task={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {viewing && (
        <TaskDetail
          task={viewing}
          onClose={() => setViewing(null)}
          onEdit={
            canManage && (hasRole("admin") || viewing.assignee_id !== user?.id || viewing.created_by === user?.id)
              ? () => {
                  setEditing(viewing);
                  setViewing(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function TaskForm({ task, onClose }: { task: TaskRow | null; onClose: () => void }) {
  const { user, hasRole } = useAuth();
  const qc = useQueryClient();
  const people = useScopedPeople(hasRole("admin") ? "all" : "team");
  const companies = useQuery({
    queryKey: ["task-companies"],
    queryFn: async () => (await supabase.from("companies").select("id, name").eq("active", true).order("name")).data ?? [],
  });
  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: async () => (await supabase.from("projects").select("id, name").eq("active", true).order("name")).data ?? [],
  });
  const [f, setF] = useState({
    title: task?.title ?? "",
    description: task?.description ?? "",
    project_id: task?.project_id ?? "",
    assignee_ids: task ? assigneeIds(task) : ([] as string[]),
    task_type: task?.task_type ?? "",
    task_type_other: task?.task_type_other ?? "",
    company_id: task?.company_id ?? (task?.company_other ? OTHER : ""),
    company_other: task?.company_other ?? "",
    priority: task?.priority ?? ("MEDIUM" as TaskPriority),
    status: task?.status ?? ("NOT_STARTED" as TaskStatus),
    start_date: task?.start_date ?? "",
    due_date: task?.due_date ?? "",
  });
  const [newProject, setNewProject] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!f.title.trim() || !f.assignee_ids.length) return toast.error("Title and at least one assignee are required.");
    if (f.task_type === "OTHER" && !f.task_type_other.trim()) return toast.error("Please specify the task type.");
    if (f.company_id === OTHER && !f.company_other.trim()) return toast.error("Please enter the company name.");
    setSaving(true);
    let projectId = f.project_id || null;
    if (newProject.trim()) {
      const { data, error } = await supabase
        .from("projects")
        .insert({ name: newProject.trim(), created_by: user!.id })
        .select("id")
        .single();
      if (error) {
        setSaving(false);
        return toast.error("Could not create project.");
      }
      projectId = data.id;
    }
    const payload = {
      title: f.title.trim(),
      description: f.description || null,
      project_id: projectId,
      assignee_id: f.assignee_ids[0]!,
      task_type: f.task_type || null,
      task_type_other: f.task_type === "OTHER" ? f.task_type_other.trim() : null,
      company_id: f.company_id && f.company_id !== OTHER ? f.company_id : null,
      company_other: f.company_id === OTHER ? f.company_other.trim() : null,
      priority: f.priority,
      status: f.status,
      start_date: f.start_date || null,
      due_date: f.due_date || null,
    };
    const { data: saved, error } = task
      ? await supabase.from("tasks").update(payload).eq("id", task.id).select("id").single()
      : await supabase.from("tasks").insert({ ...payload, created_by: user!.id }).select("id").single();
    if (error || !saved) {
      setSaving(false);
      return toast.error(error?.message.includes("COMPANY_NOT_ALLOWED") ? "You don't have access to that company." : "You are not allowed to assign this task, or the details are invalid.");
    }
    // Keep the assignee list in step: the first person is the primary assignee.
    const before = new Set(task ? assigneeIds(task) : [f.assignee_ids[0]!]);
    const add = f.assignee_ids.filter((id) => !before.has(id)).map((user_id) => ({ task_id: saved.id, user_id }));
    const remove = [...before].filter((id) => !f.assignee_ids.includes(id));
    const a = add.length ? await supabase.from("task_assignees").upsert(add, { onConflict: "task_id,user_id", ignoreDuplicates: true }) : { error: null };
    const r = remove.length ? await supabase.from("task_assignees").delete().eq("task_id", saved.id).in("user_id", remove) : { error: null };
    setSaving(false);
    if (a.error || r.error) toast.error("The task was saved, but some assignees could not be updated.");
    toast.success(task ? "Task updated" : "Task created and assigned");
    qc.invalidateQueries({ queryKey: ["tasks"] });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{task ? "Edit task" : "New task"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Title">
            <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} />
          </Field>
          <Field label="Description">
            <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={4000} />
          </Field>
          <Field label="Assign to">
            <MultiSearchSelect byRole aria-label="Assignees" value={f.assignee_ids} onChange={(v) => setF({ ...f, assignee_ids: v })}
              placeholder={people.data?.length ? "Search employees…" : "No team members available"}
              options={[
                ...(people.data ?? []).map((p) => ({ value: p.id, label: p.full_name, hint: p.employee_code ?? undefined })),
                ...(task ? task.task_assignees.filter((a) => !(people.data ?? []).some((p) => p.id === a.user_id)).map((a) => ({ value: a.user_id, label: a.profile?.full_name ?? "—" })) : []),
                ...(task && !(people.data ?? []).some((p) => p.id === task.assignee_id) && !task.task_assignees.some((a) => a.user_id === task.assignee_id) ? [{ value: task.assignee_id, label: task.assignee?.full_name ?? "—" }] : []),
              ]} />
            <p className="text-xs text-muted-foreground">Everyone selected sees the task and can update its progress. The first person is the primary assignee.</p>
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Task type">
              <NativeSelect value={f.task_type} onChange={(e) => setF({ ...f, task_type: e.target.value })}>
                <option value="">Not set</option>
                {TASK_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </NativeSelect>
              {f.task_type === "OTHER" && <Input className="mt-2" value={f.task_type_other} maxLength={120} placeholder="Specify task type" onChange={(e) => setF({ ...f, task_type_other: e.target.value })} />}
            </Field>
            <Field label="Company">
              <SearchSelect aria-label="Company" noneLabel="No company" value={f.company_id} onChange={(v) => setF({ ...f, company_id: v })}
                options={[...(companies.data ?? []).map((c) => ({ value: c.id, label: c.name })), { value: OTHER, label: "Other (type name)" }]} />
              {f.company_id === OTHER && <Input className="mt-2" value={f.company_other} maxLength={120} placeholder="Company name" onChange={(e) => setF({ ...f, company_other: e.target.value })} />}
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Project">
              <Select value={f.project_id || "none"} onValueChange={(v) => setF({ ...f, project_id: v === "none" ? "" : v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No project</SelectItem>
                  {(projects.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Or new project">
              <Input value={newProject} onChange={(e) => setNewProject(e.target.value)} placeholder="Project name" />
            </Field>
            <Field label="Priority">
              <Select value={f.priority} onValueChange={(v) => setF({ ...f, priority: v as TaskPriority })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {label(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Status">
              <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v as TaskStatus })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {label(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Start date">
              <Input type="date" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} />
            </Field>
            <Field label="Due date">
              <Input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TaskDetail({ task, onClose, onEdit }: { task: TaskRow; onClose: () => void; onEdit?: () => void }) {
  const { user, hasRole } = useAuth();
  const perm = usePermission("tasks");
  const qc = useQueryClient();
  const [progress, setProgress] = useState(task.progress);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  const comments = useQuery({
    queryKey: ["task-comments", task.id],
    queryFn: async () =>
      (
        await supabase
          .from("task_comments")
          .select("id, comment, created_at, author:profiles!task_comments_author_id_fkey(full_name)")
          .eq("task_id", task.id)
          .order("created_at")
      ).data ?? [],
  });

  const saveProgress = async () => {
    setSaving(true);
    const finalProgress = status === "COMPLETED" ? 100 : progress;
    const { error } = await supabase.from("tasks").update({ progress: finalProgress, status }).eq("id", task.id);
    setSaving(false);
    if (error) return toast.error("You cannot update this task.");
    toast.success("Progress updated");
    qc.invalidateQueries({ queryKey: ["tasks"] });
    onClose();
  };

  const addComment = async () => {
    if (!comment.trim()) return;
    const { error } = await supabase.from("task_comments").insert({ task_id: task.id, author_id: user!.id, comment: comment.trim() });
    if (error) return toast.error("Could not add comment.");
    setComment("");
    comments.refetch();
  };

  const history = useQuery({
    queryKey: ["task-history", task.id],
    queryFn: async () =>
      (
        await supabase
          .from("task_history")
          .select("id, change, created_at, actor:profiles!task_history_actor_id_fkey(full_name)")
          .eq("task_id", task.id)
          .order("created_at", { ascending: false })
      ).data ?? [],
  });

  const canDelete = perm.delete && hasRole("admin", "manager") && task.assignee_id !== user?.id;
  const remove = async () => {
    if (!window.confirm(`Delete task "${task.title}"? This cannot be undone.`)) return;
    const { error } = await supabase.from("tasks").delete().eq("id", task.id);
    if (error) return toast.error("You are not allowed to delete this task.");
    toast.success("Task deleted");
    qc.invalidateQueries({ queryKey: ["tasks"] });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{task.title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          {task.description && <p className="whitespace-pre-wrap text-muted-foreground">{task.description}</p>}
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <p>Assigned to: <b>{assigneeNames(task)}</b></p>
            <p>Task type: <b>{taskTypeLabel(task.task_type, task.task_type_other) || "—"}</b></p>
            <p>Company: <b>{taskCompanyLabel(task) || "—"}</b></p>
            <p>Project: <b>{task.project?.name ?? "—"}</b></p>
            <p>Start: <b>{formatDate(task.start_date)}</b></p>
            <p>Due: <b>{formatDate(task.due_date)}</b></p>
            <p>Priority: <b>{label(task.priority)}</b></p>
          </div>
          <div className="space-y-2 rounded-lg bg-muted/50 p-3">
            <Label>Progress: {status === "COMPLETED" ? 100 : progress}%</Label>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={status === "COMPLETED" ? 100 : progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              className="w-full accent-primary"
            />
            <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {label(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={saveProgress} disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />} Update progress
            </Button>
          </div>
          <div>
            <p className="mb-2 font-semibold">Comments</p>
            <ul className="mb-2 space-y-2">
              {(comments.data ?? []).map((c) => (
                <li key={c.id} className="rounded-md border border-border p-2">
                  <p className="text-xs text-muted-foreground">
                    {(c.author as { full_name: string } | null)?.full_name ?? "Someone"} · {formatDate(c.created_at)}
                  </p>
                  <p className="whitespace-pre-wrap">{c.comment}</p>
                </li>
              ))}
              {comments.data?.length === 0 && <li className="text-xs text-muted-foreground">No comments yet.</li>}
            </ul>
            <div className="flex gap-2">
              <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a comment" maxLength={2000} />
              <Button variant="outline" onClick={addComment}>
                Post
              </Button>
            </div>
          </div>
          <div>
            <p className="mb-2 font-semibold">History</p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {(history.data ?? []).map((h) => (
                <li key={h.id}>
                  {formatDate(h.created_at)} · {(h.actor as { full_name: string } | null)?.full_name ?? "System"} — {h.change}
                </li>
              ))}
              {history.data?.length === 0 && <li>No history recorded yet.</li>}
            </ul>
          </div>
        </div>
        {(onEdit || canDelete) && (
          <DialogFooter>
            {canDelete && (
              <Button variant="destructive" onClick={remove}>
                Delete task
              </Button>
            )}
            {onEdit && (
              <Button variant="outline" onClick={onEdit}>
                Edit task
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
