import { useContext, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save, RefreshCw, ShieldCheck } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import { adminAttendanceSchema, attendanceLocalParts, attendanceRefreshKeys, attendanceRequest, attendanceTime, canManageAttendance } from "@/lib/attendance";
import { duration } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/components/ui/search-select";
import { PendingContext } from "@/components/ui/pending";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAttendanceRules } from "@/components/AttendanceCard";

type Attendance = Database["public"]["Tables"]["attendance"]["Row"];
const resultSchema = z.object({ record: z.object({ id: z.string(), attendance_date: z.string() }).passthrough(), payroll_review_months: z.array(z.string()) });
const snapshotSchema = z.object({ attendance_date: z.string(), check_in_time: z.string().nullable(), check_out_time: z.string().nullable() });
const auditSchema = z.object({ reason: z.string(), before: snapshotSchema.nullable(), after: snapshotSchema });

export function AdminAttendanceManagement() {
  const { roles } = useAuth();
  const [open, setOpen] = useState(false);
  if (!canManageAttendance(roles)) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button onClick={() => setOpen(true)}><ShieldCheck />Manage Employee Attendance</Button>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>Manage Employee Attendance</DialogTitle>
          <DialogDescription>Select a user and date to add or correct attendance. Every change requires a reason and is recorded in the correction history.</DialogDescription>
        </DialogHeader>
        <Management />
      </DialogContent>
    </Dialog>
  );
}

function Management() {
  const { user } = useAuth();
  const rules = useAttendanceRules();
  const scope = useContext(PendingContext);
  const busy = !!scope?.busy;
  const [employee, setEmployee] = useState("");
  const [date, setDate] = useState("");
  const selectedDate = date || rules.data?.today || "";
  const timezone = rules.data?.timezone ?? "Asia/Kolkata";
  const people = useQuery({
    queryKey: ["admin-attendance-people", user?.id], retry: false, networkMode: "always",
    queryFn: async () => {
      if (!user) throw new Error("Sign in is required.");
      const permitted = await attendanceRequest((signal) => supabase.rpc("is_admin", { _user_id: user.id }).abortSignal(signal));
      if (permitted.error || !permitted.data) throw new Error("Only Admin and Super Admin can manage attendance.");
      const rows: { id: string; full_name: string; email: string; employee_code: string | null }[] = [];
      for (let offset = 0; ; offset += 500) {
        const result = await attendanceRequest((signal) => supabase.from("profiles").select("id,full_name,email,employee_code")
          .order("full_name").order("id").range(offset, offset + 499).abortSignal(signal));
        if (result.error) throw new Error(result.error.message);
        rows.push(...(result.data ?? []));
        if ((result.data?.length ?? 0) < 500) return rows;
      }
    },
  });
  const records = useQuery({
    queryKey: ["admin-attendance", user?.id, employee, selectedDate],
    enabled: !!employee && !!selectedDate && !!people.data, retry: false, networkMode: "always", refetchOnWindowFocus: false,
    queryFn: async () => {
      const result = await attendanceRequest((signal) => supabase.from("attendance").select("*").eq("employee_id", employee)
        .eq("attendance_date", selectedDate).order("check_in_time").order("id").abortSignal(signal));
      if (result.error) throw new Error(result.error.message);
      return result.data ?? [];
    },
  });
  const audit = useQuery({
    queryKey: ["attendance-audit", user?.id, employee], enabled: !!employee && !!people.data,
    retry: false, networkMode: "always",
    queryFn: async () => {
      const result = await attendanceRequest((signal) => supabase.from("audit_logs").select("id,actor_id,created_at,details")
        .eq("entity", "attendance").in("action", ["ATTENDANCE_ADMIN_CREATED", "ATTENDANCE_ADMIN_UPDATED"])
        .eq("details->>employee_id", employee).order("created_at", { ascending: false }).limit(30).abortSignal(signal));
      if (result.error) throw new Error(result.error.message);
      return result.data ?? [];
    },
  });

  return <section>
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-2"><Label>User</Label><SearchSelect byRole aria-label="Attendance user" options={(people.data ?? []).map((p) => ({ value: p.id, label: `${p.full_name}${p.employee_code ? ` (${p.employee_code})` : ""}`, hint: p.email }))} value={employee} onChange={setEmployee} placeholder={people.isLoading ? "Loading users…" : "Search users…"} disabled={busy || !people.data} /></div>
      <div className="space-y-2"><Label htmlFor="attendance-lookup-date">Attendance date</Label><Input id="attendance-lookup-date" type="date" value={selectedDate} max={rules.data?.today} onChange={(e) => setDate(e.target.value)} disabled={busy} /></div>
    </div>
    {(people.error || records.error || rules.error) && <div className="mt-3 space-y-2 text-sm text-destructive" role="alert"><p>Attendance could not be loaded. Check your connection and try again.</p><Button variant="outline" onClick={async () => { await Promise.all([people.refetch(), records.refetch(), rules.refetch()]); }}><RefreshCw />Retry</Button></div>}
    {employee && records.isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading attendance…</p>}
    {employee && records.data && !records.error && rules.data && <Editor key={`${employee}:${selectedDate}:${records.dataUpdatedAt}`} employee={employee} date={selectedDate} records={records.data} timezone={timezone} today={rules.data.today} onDateChanged={setDate} />}
    {employee && <div className="mt-6 border-t border-border pt-4">
      <h3 className="font-semibold">Correction history</h3>
      {audit.isLoading ? <p className="mt-2 text-sm text-muted-foreground">Loading correction history…</p> : audit.error ? <p className="mt-2 text-sm text-destructive" role="alert">Correction history could not be loaded.</p> : !audit.data?.length ? <p className="mt-2 text-sm text-muted-foreground">No administrator corrections recorded.</p> : <ul className="mt-3 divide-y divide-border">{audit.data.map((entry) => {
        const parsed = auditSchema.safeParse(entry.details);
        if (!parsed.success) return null;
        const details = parsed.data;
        const administrator = people.data?.find((p) => p.id === entry.actor_id)?.full_name ?? "Administrator";
        const times = (snapshot: z.infer<typeof snapshotSchema> | null) => {
          if (!snapshot) return "No previous record";
          const checkout = attendanceLocalParts(snapshot.check_out_time, timezone);
          const nextDay = checkout.date && checkout.date !== snapshot.attendance_date ? ` (${checkout.date})` : "";
          return `${snapshot.attendance_date} · ${attendanceTime(snapshot.check_in_time, timezone)} → ${attendanceTime(snapshot.check_out_time, timezone)}${nextDay}`;
        };
        return <li key={entry.id} className="space-y-1 py-3 text-sm"><p className="font-medium">{administrator} · {new Date(entry.created_at).toLocaleString("en-IN", { timeZone: timezone })}</p><p className="break-words">{details.reason}</p><p className="text-muted-foreground">Before: {times(details.before)}</p><p>After: {times(details.after)}</p></li>;
      })}</ul>}
    </div>}
  </section>;
}

function Editor({ employee, date, records, timezone, today, onDateChanged }: { employee: string; date: string; records: Attendance[]; timezone: string; today: string; onDateChanged: (date: string) => void }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const scope = useContext(PendingContext);
  const first = records[0];
  const [recordId, setRecordId] = useState(first?.id ?? "");
  const selected = records.find((r) => r.id === recordId);
  const [editDate, setEditDate] = useState(first?.attendance_date ?? date);
  const [checkIn, setCheckIn] = useState(attendanceLocalParts(first?.check_in_time ?? null, timezone).time);
  const initialOut = attendanceLocalParts(first?.check_out_time ?? null, timezone);
  const [checkOut, setCheckOut] = useState(initialOut.time);
  const [checkoutDate, setCheckoutDate] = useState(initialOut.date || date);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const choose = (id: string) => {
    const record = records.find((r) => r.id === id);
    if (!record) return;
    setRecordId(id); setEditDate(record.attendance_date);
    setCheckIn(attendanceLocalParts(record.check_in_time, timezone).time);
    const out = attendanceLocalParts(record.check_out_time, timezone);
    setCheckOut(out.time); setCheckoutDate(out.date || record.attendance_date); setReason(""); setError("");
  };
  const save = async () => {
    setError("");
    try {
      const payload = adminAttendanceSchema.parse({ employee_id: employee, record_id: selected?.id ?? null, expected_updated_at: selected?.updated_at ?? null, attendance_date: editDate, check_in_time: checkIn, check_out_time: checkOut, checkout_date: checkoutDate, reason });
      const response = await attendanceRequest((signal) => supabase.rpc("admin_save_attendance", { _payload: payload }).abortSignal(signal));
      if (response.error) throw new Error(response.error.message);
      const result = resultSchema.parse(response.data);
      const saved = result.record as Attendance;
      qc.setQueryData<Attendance[]>(["attendance-today", employee, saved.attendance_date], (previous) => [...(previous ?? []).filter((r) => r.id !== saved.id), saved].sort((a, b) => (a.check_in_time ?? "").localeCompare(b.check_in_time ?? "")));
      if (user) qc.setQueryData<Attendance[]>(["admin-attendance", user.id, employee, saved.attendance_date], (previous) => [...(previous ?? []).filter((r) => r.id !== saved.id), saved]);
      toast.success("Attendance saved");
      if (result.payroll_review_months.length) toast.warning(`Finalized payroll needs review for ${result.payroll_review_months.map((m) => m.slice(0, 7)).join(", ")}. Reopen and recalculate it; finalized amounts were not changed.`);
      for (const key of attendanceRefreshKeys) void qc.invalidateQueries({ queryKey: [key] }).catch(() => undefined);
      onDateChanged(saved.attendance_date);
    } catch (failure) {
      const message = failure instanceof z.ZodError ? failure.issues[0]?.message ?? "Check the attendance fields." : failure instanceof Error ? failure.message : "Attendance could not be saved.";
      setError(message); toast.error(message);
      // A failed/lost response must not trigger a second automatic write.
      void qc.invalidateQueries({ queryKey: ["admin-attendance"] }).catch(() => undefined);
    }
  };
  const busy = !!scope?.busy;
  return <div className="mt-4 space-y-4">
    {records.length > 1 && <div className="space-y-2"><Label>Attendance session</Label><SearchSelect aria-label="Attendance session" value={recordId} onChange={choose} disabled={busy} options={records.map((r, i) => ({ value: r.id, label: `Session ${i + 1}: ${attendanceTime(r.check_in_time, timezone)} → ${attendanceTime(r.check_out_time, timezone)}` }))} /></div>}
    <p className="text-sm text-muted-foreground">{selected ? `Existing attendance · ${duration(selected.check_in_time, selected.check_out_time)} · ${selected.status === "checked_in" ? "Working" : "Checked out"}` : "No attendance recorded for this user and date."}</p>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="space-y-2"><Label htmlFor="admin-att-date">Record date</Label><Input id="admin-att-date" type="date" value={editDate} max={today} disabled={busy} onChange={(e) => { if (checkoutDate === editDate) setCheckoutDate(e.target.value); setEditDate(e.target.value); }} /></div>
      <div className="space-y-2"><Label htmlFor="admin-att-in">Check-in time</Label><Input id="admin-att-in" type="time" step="1" value={checkIn} disabled={busy} onChange={(e) => setCheckIn(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="admin-att-out">Check-out time</Label><Input id="admin-att-out" type="time" step="1" value={checkOut} disabled={busy} onChange={(e) => setCheckOut(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="admin-att-out-date">Check-out date</Label><Input id="admin-att-out-date" type="date" value={checkoutDate} min={editDate} max={today} disabled={busy || !checkOut} onChange={(e) => setCheckoutDate(e.target.value)} /></div>
    </div>
    <p className="text-xs text-muted-foreground">Office timezone: {timezone}</p>
    <div className="space-y-2"><Label htmlFor="admin-att-reason">Correction reason (required)</Label><Textarea id="admin-att-reason" value={reason} maxLength={2000} disabled={busy} onChange={(e) => setReason(e.target.value)} /></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button onClick={save} disabled={!checkIn || !reason.trim()}><Save />Save Changes</Button>
  </div>;
}