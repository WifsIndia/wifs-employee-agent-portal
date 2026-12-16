import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Plus, RefreshCw, UserRoundMinus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { AppRole } from "@/lib/auth";
import type { EmpRow } from "@/components/EmployeeEditDialog";
import { isSupportHelperRole, isSupportSubjectRole, SUPPORT_SUBJECT_ROLES } from "@/lib/support-assignment-plan";
import { orderUsers } from "@/lib/user-order";
import { ROLE_LABELS } from "@/lib/employment";
import { Empty, Loading } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/components/ui/search-select";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type AssignmentRow = Database["public"]["Tables"]["support_assignments"]["Row"];
type ActiveAssignmentRow = Pick<AssignmentRow, "id" | "subject_id" | "helper_id" | "is_primary" | "start_date" | "created_by" | "created_at" | "reason">;
type ActionState =
  | { kind: "add"; subject: EmpRow }
  | { kind: "remove"; subject: EmpRow; assignment: ActiveAssignmentRow }
  | { kind: "reassign"; subject: EmpRow; assignment: ActiveAssignmentRow }
  | { kind: "history"; subject: EmpRow }
  | null;

function displayRole(role: AppRole): string {
  return role === "manager" ? "WIFS Manager" : ROLE_LABELS[role];
}

function displayName(people: EmpRow[], id: string | null): string {
  return people.find((person) => person.id === id)?.full_name ?? "User not available";
}

function assignmentError(message: string): string {
  if (message.includes("SUPPORT_ASSIGNMENT_CHANGE_NOT_ALLOWED")) return "Only Admin or Super Admin can change support assignments.";
  if (message.includes("SUPPORT_ASSIGNMENT_REASON_REQUIRED")) return "Enter a reason for this change.";
  if (message.includes("SUPPORT_HELPER_ALREADY_ACTIVE")) return "That helper is already active for this subject.";
  if (message.includes("SUPPORT_HELPER_NOT_ACTIVE")) return "The helper list changed. Refresh and try again.";
  return "Could not save this support assignment. Refresh and try again.";
}

function helperOptions(people: EmpRow[], subjectId: string, excludedIds: string[] = []) {
  const roles = Object.fromEntries(people.map((person) => [person.id, person.role])) as Record<string, AppRole>;
  return orderUsers(
    people.filter((person) => person.id !== subjectId && !excludedIds.includes(person.id) && isSupportHelperRole(person.role)),
    roles,
    (person) => person.id,
    (person) => person.full_name,
  ).map((person) => ({
    value: person.id,
    label: person.full_name || person.email,
    hint: displayRole(person.role),
  }));
}

export function SupportAssignmentsManagement({ people, canEdit }: { people: EmpRow[]; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [action, setAction] = useState<ActionState>(null);
  const roleMap = useMemo(() => new Map(people.map((person) => [person.id, person.role])), [people]);

  const assignments = useQuery({
    queryKey: ["support-assignment-management-active"],
    queryFn: async () => {
      const all: ActiveAssignmentRow[] = [];
      const pageSize = 500;
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from("support_assignments")
          .select("id, subject_id, helper_id, is_primary, start_date, created_by, created_at, reason")
          .is("end_date", null)
          .order("subject_id", { ascending: true })
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + pageSize - 1);
        if (error) throw error;
        all.push(...(data ?? []));
        if ((data ?? []).length < pageSize) break;
      }
      return all;
    },
  });

  const assignmentGroups = useMemo(() => {
    const groups = new Map<string, ActiveAssignmentRow[]>();
    for (const assignment of assignments.data ?? []) {
      const group = groups.get(assignment.subject_id) ?? [];
      group.push(assignment);
      groups.set(assignment.subject_id, group);
    }
    for (const group of groups.values()) {
      group.sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.created_at.localeCompare(b.created_at));
    }
    return groups;
  }, [assignments.data]);

  const subjects = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return people
      .filter((person) => isSupportSubjectRole(person.role))
      .filter((person) => !roleFilter || person.role === roleFilter)
      .filter((person) => {
        if (!needle) return true;
        const helperNames = (assignmentGroups.get(person.id) ?? [])
          .map((assignment) => displayName(people, assignment.helper_id))
          .join(" ");
        return `${person.full_name} ${person.email} ${displayRole(person.role)} ${helperNames}`.toLowerCase().includes(needle);
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name, undefined, { sensitivity: "base" }));
  }, [assignmentGroups, people, roleFilter, search]);

  const onSaved = async () => {
    setAction(null);
    await queryClient.invalidateQueries({ queryKey: ["support-assignment-management-active"] });
  };

  if (assignments.isLoading) return <Loading />;
  if (assignments.isError) return <p role="alert" className="text-sm text-destructive">Support assignments could not be loaded. Refresh and try again.</p>;

  return (
    <section className="space-y-4" aria-label="Support Assignments">
      {!canEdit && <p className="text-sm text-muted-foreground">You can view assignments here; only Admin or Super Admin can change them.</p>}
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_15rem]">
        <Input aria-label="Search support assignments" placeholder="Search subjects or helpers" value={search} onChange={(event) => setSearch(event.target.value)} />
        <SearchSelect
          aria-label="Filter by subject role"
          noneLabel="All subject roles"
          value={roleFilter}
          onChange={setRoleFilter}
          options={SUPPORT_SUBJECT_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
        />
      </div>
      {subjects.length === 0 ? <Empty>No matching support subjects.</Empty> : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="p-3">Subject</th>
                <th scope="col" className="p-3">Assigned helpers</th>
                <th scope="col" className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {subjects.map((subject) => {
                const active = assignmentGroups.get(subject.id) ?? [];
                return (
                  <tr key={subject.id}>
                    <td className="min-w-40 p-3 align-top">
                      <p className="font-medium">{subject.full_name || subject.email}</p>
                      <p className="text-xs text-muted-foreground">{displayRole(subject.role)}</p>
                    </td>
                    <td className="min-w-72 p-3 align-top">
                      {active.length === 0 ? <p className="text-muted-foreground">No active helpers</p> : (
                        <ul className="space-y-2">
                          {active.map((assignment) => {
                            const helperRole = roleMap.get(assignment.helper_id);
                            const helper = people.find((person) => person.id === assignment.helper_id);
                            return (
                              <li key={assignment.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                                <span className="min-w-0">
                                  <span className="font-medium">{helper?.full_name ?? "User not available"}</span>
                                  <span className="ml-2 text-xs text-muted-foreground">{helperRole ? displayRole(helperRole) : "Role unavailable"}</span>
                                  {assignment.is_primary && <span className="ml-2 inline-flex rounded-sm bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">Primary</span>}
                                </span>
                                {canEdit && (
                                  <span className="flex flex-wrap gap-1">
                                    <Button size="sm" variant="outline" onClick={() => setAction({ kind: "reassign", subject, assignment })}>
                                      <RefreshCw /> Reassign
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => setAction({ kind: "remove", subject, assignment })}>
                                      <UserRoundMinus /> Remove
                                    </Button>
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </td>
                    <td className="p-3 align-top">
                      <div className="flex flex-wrap gap-2">
                        {canEdit && <Button size="sm" onClick={() => setAction({ kind: "add", subject })}><Plus /> Add helper</Button>}
                        <Button size="sm" variant="outline" onClick={() => setAction({ kind: "history", subject })}><History /> History</Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {action?.kind === "add" && <AddHelperDialog subject={action.subject} people={people} onClose={() => setAction(null)} onSaved={onSaved} />}
      {action?.kind === "remove" && <RemoveHelperDialog subject={action.subject} assignment={action.assignment} people={people} onClose={() => setAction(null)} onSaved={onSaved} />}
      {action?.kind === "reassign" && <ReassignHelperDialog subject={action.subject} assignment={action.assignment} people={people} activeHelperIds={(assignmentGroups.get(action.subject.id) ?? []).map((assignment) => assignment.helper_id)} onClose={() => setAction(null)} onSaved={onSaved} />}
      {action?.kind === "history" && <AssignmentHistoryDialog subject={action.subject} people={people} onClose={() => setAction(null)} />}
    </section>
  );
}

function AddHelperDialog({ subject, people, onClose, onSaved }: { subject: EmpRow; people: EmpRow[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [helperId, setHelperId] = useState("");
  const [primary, setPrimary] = useState(false);
  const [reason, setReason] = useState("");
  const options = helperOptions(people, subject.id);
  const submit = async () => {
    const { error } = await supabase.rpc("wifs_support_add_helper", {
      _subject: subject.id, _helper: helperId, _reason: reason.trim(), _is_primary: primary,
    });
    if (error) {
      toast.error(assignmentError(error.message));
      return;
    }
    toast.success("Support helper added");
    await onSaved();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add support helper</DialogTitle>
          <DialogDescription>For {subject.full_name || subject.email} · {displayRole(subject.role)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-2">
            <Label>Helper</Label>
            <SearchSelect aria-label="Support helper" noneLabel="Choose a helper" value={helperId} onChange={setHelperId} options={options} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="support-helper-primary">Make this the primary helper</Label>
            <Switch id="support-helper-primary" checked={primary} onCheckedChange={setPrimary} />
          </div>
          <ReasonInput value={reason} onChange={setReason} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={!helperId || !reason.trim()}>Add helper</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RemoveHelperDialog({ subject, assignment, people, onClose, onSaved }: { subject: EmpRow; assignment: ActiveAssignmentRow; people: EmpRow[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [reason, setReason] = useState("");
  const submit = async () => {
    const { error } = await supabase.rpc("wifs_support_remove_helper", {
      _subject: subject.id, _helper: assignment.helper_id, _reason: reason.trim(),
    });
    if (error) {
      toast.error(assignmentError(error.message));
      return;
    }
    toast.success("Support helper removed");
    await onSaved();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove support helper</DialogTitle>
          <DialogDescription>{displayName(people, assignment.helper_id)} will be removed from {subject.full_name || subject.email}; the assignment history will remain.</DialogDescription>
        </DialogHeader>
        <ReasonInput value={reason} onChange={setReason} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" onClick={submit} disabled={!reason.trim()}>Remove helper</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReassignHelperDialog({ subject, assignment, people, activeHelperIds, onClose, onSaved }: { subject: EmpRow; assignment: ActiveAssignmentRow; people: EmpRow[]; activeHelperIds: string[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [helperId, setHelperId] = useState("");
  const [reason, setReason] = useState("");
  const excluded = activeHelperIds.filter((id) => id !== assignment.helper_id);
  const options = helperOptions(people, subject.id, excluded);
  const submit = async () => {
    const { error } = await supabase.rpc("wifs_support_transfer_helper", {
      _subject: subject.id, _old_helper: assignment.helper_id, _new_helper: helperId, _reason: reason.trim(),
    });
    if (error) {
      toast.error(assignmentError(error.message));
      return;
    }
    toast.success("Support helper reassigned");
    await onSaved();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reassign support helper</DialogTitle>
          <DialogDescription>Replace {displayName(people, assignment.helper_id)} for {subject.full_name || subject.email}. The primary designation is retained.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-2">
            <Label>New helper</Label>
            <SearchSelect aria-label="New support helper" noneLabel="Choose a helper" value={helperId} onChange={setHelperId} options={options} />
          </div>
          <ReasonInput value={reason} onChange={setReason} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={!helperId || !reason.trim()}>Reassign helper</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AssignmentHistoryDialog({ subject, people, onClose }: { subject: EmpRow; people: EmpRow[]; onClose: () => void }) {
  const [limit, setLimit] = useState(100);
  const history = useQuery({
    queryKey: ["support-assignment-history", subject.id, limit],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("wifs_support_assignment_history", {
        _subject: subject.id, _limit: limit, _offset: 0,
      });
      if (error) throw error;
      return data ?? [];
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Support assignment history</DialogTitle>
          <DialogDescription>{subject.full_name || subject.email} · {displayRole(subject.role)}</DialogDescription>
        </DialogHeader>
        {history.isLoading ? <Loading /> : history.isError ? <p role="alert" className="text-sm text-destructive">Assignment history could not be loaded.</p> : history.data?.length ? (
          <ol className="space-y-3">
            {history.data.map((entry) => (
              <li key={entry.id} className="border-l-2 border-border pl-3 text-sm">
                <p className="font-medium">{displayName(people, entry.helper_id)} · {entry.is_primary ? "Primary" : "Additional"}</p>
                <p className="text-xs text-muted-foreground">{entry.start_date} – {entry.end_date ?? "Current"}</p>
                <p>{entry.reason}</p>
                <p className="text-xs text-muted-foreground">Added {new Date(entry.created_at).toLocaleString()} by {displayName(people, entry.created_by)}</p>
                {entry.end_date && <p className="text-xs text-muted-foreground">Closed by {displayName(people, entry.ended_by)}: {entry.end_reason}</p>}
              </li>
            ))}
          </ol>
        ) : <Empty>No assignment history.</Empty>}
        {history.data && history.data.length === limit && <Button variant="outline" onClick={() => setLimit((current) => Math.min(current + 100, 500))} disabled={limit >= 500}>Load more</Button>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReasonInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="space-y-2">
      <Label>Reason (required)</Label>
      <Textarea maxLength={1000} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Why is this support assignment changing?" />
    </div>
  );
}