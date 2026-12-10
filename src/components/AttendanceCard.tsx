import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, LogIn, LogOut, MapPin, AlertTriangle, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { friendlyError, getCurrentPosition } from "@/lib/geo";
import { attendanceContextSchema, attendanceLocationSchema, attendanceRefreshKeys, attendanceRequest, attendanceTime, locationTone, type AttendanceLocation } from "@/lib/attendance";
import { duration } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { useAsyncAction } from "@/components/ui/pending";
import { StatusPill } from "@/components/AppShell";

export function useAttendanceRules() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["attendance-rules", user?.id], enabled: !!user, retry: false,
    networkMode: "always", refetchInterval: 30000,
    queryFn: async () => {
      const { data, error } = await attendanceRequest((signal) => supabase.rpc("attendance_context").abortSignal(signal));
      if (error) throw new Error(error.message);
      return attendanceContextSchema.parse(data);
    },
  });
}

/** All of today's sessions, refreshed on focus, reconnect and while the page is open. */
export function useTodayAttendance() {
  const { user } = useAuth();
  const rules = useAttendanceRules();
  const today = rules.data?.today;
  return useQuery({
    queryKey: ["attendance-today", user?.id, today],
    enabled: !!user && !!today,
    networkMode: "always",
    retry: false,
    refetchInterval: 30000,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    queryFn: async () => {
      if (!user || !today) throw new Error("NOT_AUTHENTICATED");
      const { data, error } = await attendanceRequest((signal) => supabase
        .from("attendance").select("*").eq("employee_id", user.id)
        .eq("attendance_date", today).order("check_in_time", { ascending: true }).abortSignal(signal));
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

type Feedback = { tone: "success" | "warning" | "error"; text: string };

function locationFeedback(loc: AttendanceLocation): Feedback {
  const place = loc.office ? `: ${loc.office}` : "";
  const distance = loc.distance === null ? "" : ` (about ${Math.round(loc.distance)} m from the office point)`;
  const accuracy = loc.accuracy === null ? "" : ` Location accuracy: ±${Math.round(loc.accuracy)} m.`;
  let text = friendlyError(loc.code);
  if (loc.code === "OK") {
    text = loc.accuracy === null ? "Attendance recorded. GPS is not required by your organization's settings."
      : `Your location passed the office and GPS accuracy checks${place}${distance}.${accuracy}`;
  } else if (loc.code === "POOR_ACCURACY") {
    text = `Your reported location is near an authorized office${place}${distance}, but GPS accuracy is insufficient.${accuracy} Accuracy must be ±${loc.max_accuracy} m or better. Move near a window or outdoors and try again.`;
  }
  return { tone: locationTone(loc.code), text };
}

export function AttendanceCard() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const today = useTodayAttendance();
  const list = today.data ?? [];
  const open = list.find((r) => r.status === "checked_in" && !r.check_out_time) ?? null;
  const row = open ?? list[list.length - 1] ?? null;
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const action = useAsyncAction<"in" | "out">();
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((x) => x + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  const rules = useAttendanceRules();
  const formatTime = (value: string | null | undefined) => attendanceTime(value, rules.data?.timezone ?? "Asia/Kolkata");

  const refreshRelated = () => {
    for (const key of attendanceRefreshKeys) {
      // Refresh errors are displayed by the read query, not treated as a failed attendance write.
      void qc.invalidateQueries({ queryKey: [key] }).catch(() => undefined);
    }
  };

  const act = async (kind: "in" | "out") => {
    if (action.pending) return;
    setFeedback(null);
    const validation: { current: AttendanceLocation | null } = { current: null };
    let submitted = false;
    try {
      const outcome = await action.run(kind, async () => {
      if (!user) throw new Error("NOT_AUTHENTICATED");
      if (!rules.data) throw new Error("RULES_UNAVAILABLE");
      if (!navigator.onLine) throw new Error("NETWORK_UNAVAILABLE");
      let c: { latitude: number | null; longitude: number | null; accuracy: number | null };
      if (!rules.data.gpsRequired) c = { latitude: null, longitude: null, accuracy: null };
      else c = await getCurrentPosition(rules.data.maxAccuracy);
      // PostgreSQL accepts null for optional GPS; generated numeric RPC types omit nullability.
      const args = { _lat: c.latitude as number, _lon: c.longitude as number, _accuracy: c.accuracy as number };
      const check = await attendanceRequest((signal) => supabase.rpc("attendance_location_status", args).abortSignal(signal));
      if (check.error) throw new Error(check.error.message);
      const validated = attendanceLocationSchema.parse(check.data);
      validation.current = validated;
      if (validated.code !== "OK") throw new Error(validated.code);
      submitted = true;
      const result = await attendanceRequest((signal) => supabase.rpc(kind === "in" ? "check_in" : "check_out", args).abortSignal(signal));
      if (result.error) throw new Error(result.error.message);
      const saved = result.data;
      if (!saved?.id) throw new Error("SAVE_UNCONFIRMED");
      return { saved, validated, userId: user.id };
      });
      if (!outcome) return;
      const { saved, validated: accepted, userId } = outcome;
      // Loading has already been released. Cache updates and refresh do not own button state.
      qc.setQueryData<NonNullable<typeof today.data>>(["attendance-today", userId, saved.attendance_date], (previous) => {
        const updated = [...(previous ?? []).filter((r) => r.id !== saved.id), saved];
        return updated.sort((a, b) => (a.check_in_time ?? "").localeCompare(b.check_in_time ?? ""));
      });
      setFeedback(locationFeedback(accepted));
      toast.success(kind === "in" ? "Checked in successfully" : "Checked out successfully");
      refreshRelated();
    } catch (error) {
      const code = error instanceof Error ? error.message : "NETWORK_UNAVAILABLE";
      const locationCode = ["POOR_ACCURACY", "OUTSIDE_OFFICE", "NO_AUTHORIZED_LOCATION", "OFFICE_NOT_CONFIGURED", "LOCATION_REQUIRED", "INVALID_LOCATION"].find((value) => code.includes(value));
      const lastLocation = validation.current;
      const message = locationCode && lastLocation
        ? locationFeedback({ ...lastLocation, code: locationCode })
        : { tone: "error" as const, text: friendlyError(code) };
      setFeedback(message);
      toast.error(message.text);
      if (submitted) {
        // Reconcile a lost response in the background, never keep Processing tied to a read.
        void today.refetch({ throwOnError: true }).catch(() => {
          setFeedback({ tone: "error", text: `${message.text} Today's attendance could not be refreshed. Restore your connection and use Refresh attendance before retrying.` });
        });
        refreshRelated();
      }
    }
  };

  const status = !row ? "Not checked in" : open ? "Working" : "Checked out — you can check in again";
  const readError = today.error || rules.error;
  const blocked = !today.data || !!readError || !rules.data;
  const totalMinutes = Math.floor(list.reduce((minutes, r) => minutes + (r.check_in_time
    ? Math.max(0, ((r.check_out_time ? new Date(r.check_out_time).getTime() : Date.now()) - new Date(r.check_in_time).getTime()) / 60000) : 0), 0));

  return (
    <div className="rounded-xl border border-people/20 bg-people/5 p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">Today's attendance</h2>
        {row ? <StatusPill status={row.status} /> : <StatusPill status="Not checked in" />}
      </div>
      {today.isLoading || rules.isLoading ? <div className="py-6 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></div> : (
        <>
          <div className="mt-4 grid grid-cols-1 gap-2 text-center min-[400px]:grid-cols-3 sm:gap-3">
            <Info label="Check-in" value={formatTime(row?.check_in_time)} />
            <Info label="Check-out" value={formatTime(row?.check_out_time)} />
            <Info label="Duration" value={duration(row?.check_in_time ?? null, row?.check_out_time ?? null)} />
          </div>
          {list.length > 1 && <div className="mt-3 rounded-md border border-border p-3 text-sm">
            <p className="mb-1 font-medium">Today's sessions ({list.length})</p>
            <ul className="space-y-0.5 text-muted-foreground">{list.map((r, i) => <li key={r.id}>{i + 1}. {formatTime(r.check_in_time)} – {r.check_out_time ? formatTime(r.check_out_time) : "open"}{r.check_out_time && ` · ${duration(r.check_in_time, r.check_out_time)}`}</li>)}</ul>
          </div>}
          <p className="mt-3 text-sm text-muted-foreground">Status: <span className="font-medium text-foreground">{status}</span></p>
          <p className="mt-1 text-sm text-muted-foreground">Today's working duration: <span className="font-medium text-foreground">{Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m</span></p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Button size="lg" className="h-14 text-base" autoLoading={false} loading={action.pending === "in"} loadingText="Processing…" disabled={blocked || !!action.pending || !!open} onClick={() => act("in")}><LogIn className="size-5" />Check In</Button>
              <Button size="lg" variant="secondary" className="h-14 text-base" autoLoading={false} loading={action.pending === "out"} loadingText="Processing…" disabled={blocked || !!action.pending || !open} onClick={() => act("out")}><LogOut className="size-5" />Check Out</Button>
            </div>
          {readError && <div className="mt-3 space-y-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive" role="alert">
            <p>{feedback?.tone !== "success" && feedback ? feedback.text : "Attendance or location rules could not be refreshed. Check your connection before retrying."}</p>
            <Button variant="outline" size="sm" onClick={async () => { setFeedback(null); await Promise.all([today.refetch(), rules.refetch()]); }}>Refresh attendance</Button>
          </div>}
          {feedback && !readError && <p role={feedback.tone === "success" ? "status" : "alert"} className={`mt-3 flex items-start gap-2 rounded-md p-3 text-sm ${feedback.tone === "success" ? "bg-success/10 text-success" : feedback.tone === "warning" ? "bg-warning/15 text-foreground" : "bg-destructive/10 text-destructive"}`}>
            {feedback.tone === "success" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}<span>{feedback.text}</span>
          </p>}
          <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground"><MapPin className="mt-0.5 size-3.5 shrink-0" />Your location is read only when you tap Check In or Check Out. Please allow location access when your browser asks.</p>
        </>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 rounded-lg bg-muted/60 p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-0.5 break-words font-display text-base font-semibold">{value}</p></div>;
}
