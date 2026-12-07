import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { CalendarCheck2, CalendarDays, Clock3, Plus, UsersRound } from "lucide-react";
import { Empty, Loading, PageHeader, RequireModule } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { usePermission } from "@/lib/permissions";
import { pageHead } from "@/lib/meta";
import type { Meeting, MeetingParticipant, MeetingPerson } from "@/lib/meetings";
import { bySchedule, formatMeetingDate, istDateKey, meetingEndMs, meetingPlace, meetingStartMs, meetingStatus, meetingTimeRange } from "@/lib/meetings";
import { MeetingCalendar } from "@/components/meetings/MeetingCalendar";
import { MeetingFormDialog } from "@/components/meetings/MeetingFormDialog";
import { MeetingDetailsDialog, MeetingStatusBadge } from "@/components/meetings/MeetingDetailsDialog";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/meetings")({
  validateSearch: (search): { meeting?: string } => typeof search["meeting"] === "string" ? { meeting: search["meeting"] as string } : {},
  head: () => pageHead("Meetings & Schedule", "Schedule internal WIFS meetings, invite participants, and join meetings using IST schedules."),
  component: () => <RequireModule module="meetings"><MeetingsPage /></RequireModule>,
});

type ListTab = "today" | "upcoming" | "past";

function MeetingsPage() {
  const { user, hasRole } = useAuth();
  const permission = usePermission("meetings");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [now, setNow] = useState(Date.now());
  const [view, setView] = useState<"month" | "week">("month");
  const [cursor, setCursor] = useState(istDateKey());
  const [tab, setTab] = useState<ListTab>("today");
  const [selectedId, setSelectedId] = useState<string | null>(search.meeting ?? null);
  const [editing, setEditing] = useState<Meeting | null>(null);
  const [scheduling, setScheduling] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => setSelectedId(search.meeting ?? null), [search.meeting]);

  const query = useQuery({
    queryKey: ["meetings", user?.id],
    enabled: !!user?.id,
    refetchInterval: 60_000,
    queryFn: async () => {
      const [meetingsResult, participantsResult, peopleResult] = await Promise.all([
        supabase.from("meetings").select("*").order("meeting_date").order("start_time"),
        supabase.from("meeting_participants").select("*"),
        supabase.rpc("meeting_employee_directory"),
      ]);
      if (meetingsResult.error) throw meetingsResult.error;
      if (participantsResult.error) throw participantsResult.error;
      if (peopleResult.error) throw peopleResult.error;
      return {
        meetings: meetingsResult.data ?? [],
        participants: participantsResult.data ?? [],
        people: (peopleResult.data ?? []) as MeetingPerson[],
      };
    },
  });

  const meetings = useMemo(() => query.data?.meetings ?? [], [query.data]);
  const participants = query.data?.participants ?? [];
  const people = query.data?.people ?? [];
  const today = istDateKey(now);
  const todaysMeetings = meetings.filter((m) => m.meeting_date === today).sort(bySchedule);
  const upcoming = meetings.filter((m) => {
    const status = meetingStatus(m, now);
    return status === "upcoming" || status === "ongoing" || (status === "cancelled" && meetingEndMs(m) >= now);
  }).sort(bySchedule);
  const past = meetings.filter((m) => {
    const status = meetingStatus(m, now);
    return status === "completed" || (status === "cancelled" && meetingEndMs(m) < now);
  }).sort((a, b) => bySchedule(b, a));
  const ongoing = meetings.filter((m) => meetingStatus(m, now) === "ongoing").length;
  const selected = meetings.find((m) => m.id === selectedId) ?? null;
  const list = tab === "today" ? todaysMeetings : tab === "upcoming" ? upcoming : past;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["meetings", user?.id] });
  const openMeeting = (id: string) => {
    setSelectedId(id);
    void navigate({ to: "/meetings", search: { meeting: id }, replace: true });
  };
  const closeMeeting = () => {
    setSelectedId(null);
    void navigate({ to: "/meetings", search: {}, replace: true });
  };
  const participantsFor = (id: string) => participants.filter((p) => p.meeting_id === id);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Meetings & Schedule"
        description="Your personal meeting schedule in Indian Standard Time (IST)."
        action={permission.create && <Button onClick={() => setScheduling(true)}><Plus /> Schedule Meeting</Button>}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard icon={CalendarDays} label="Today's meetings" value={todaysMeetings.length} />
        <SummaryCard icon={CalendarCheck2} label="Upcoming" value={upcoming.filter((m) => m.status !== "cancelled").length} />
        <SummaryCard icon={Clock3} label="Ongoing now" value={ongoing} />
      </div>

      {query.isLoading ? <Loading /> : query.isError ? (
        <div className="rounded-xl border border-border bg-card"><Empty>Meetings could not be loaded. Please try again.</Empty></div>
      ) : (
        <>
          <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            <MeetingCalendar meetings={meetings} cursor={cursor} view={view} onCursor={setCursor} onView={setView} onOpen={openMeeting} />
            <section className="min-w-0 rounded-xl border border-border bg-card">
              <div className="border-b border-border p-4">
                <h2 className="font-display text-lg font-semibold">Today's meetings</h2>
                <p className="mt-1 text-xs text-muted-foreground">{formatMeetingDate(today)}</p>
              </div>
              <div className="max-h-[32rem] divide-y divide-border overflow-y-auto">
                {todaysMeetings.length ? todaysMeetings.map((meeting) => (
                  <MeetingRow key={meeting.id} meeting={meeting} people={people} participantCount={participantsFor(meeting.id).length} mine={participantsFor(meeting.id).find((p) => p.employee_id === user?.id)} now={now} onOpen={() => openMeeting(meeting.id)} compact />
                )) : <Empty>No meetings scheduled for today.</Empty>}
              </div>
            </section>
          </div>

          <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center gap-1 border-b border-border p-2" aria-label="Meeting lists">
              {(["today", "upcoming", "past"] as ListTab[]).map((item) => (
                <Button key={item} size="sm" variant={tab === item ? "secondary" : "ghost"} onClick={() => setTab(item)}>
                  {item === "today" ? `Today (${todaysMeetings.length})` : item === "upcoming" ? `Upcoming (${upcoming.length})` : `Past (${past.length})`}
                </Button>
              ))}
            </div>
            <div className="divide-y divide-border">
              {list.length ? list.map((meeting) => (
                <MeetingRow key={meeting.id} meeting={meeting} people={people} participantCount={participantsFor(meeting.id).length} mine={participantsFor(meeting.id).find((p) => p.employee_id === user?.id)} now={now} onOpen={() => openMeeting(meeting.id)} />
              )) : <Empty>{tab === "today" ? "No meetings today." : tab === "upcoming" ? "No upcoming meetings. Schedule one to get started." : "No past meetings."}</Empty>}
            </div>
          </section>
        </>
      )}

      {(scheduling || editing) && (
        <MeetingFormDialog
          meeting={editing}
          people={people}
          participants={editing ? participantsFor(editing.id) : []}
          userId={user?.id ?? ""}
          onClose={() => { setScheduling(false); setEditing(null); }}
          onSaved={(id) => {
            setScheduling(false);
            setEditing(null);
            refresh();
            openMeeting(id);
          }}
        />
      )}
      {selected && !editing && user && (
        <MeetingDetailsDialog
          meeting={selected}
          participants={participantsFor(selected.id)}
          people={people}
          userId={user.id}
          isAdmin={hasRole("admin", "super_admin")}
          now={now}
          onClose={closeMeeting}
          onEdit={() => { setEditing(selected); closeMeeting(); }}
          onCancelled={refresh}
          onResponded={refresh}
        />
      )}
    </div>
  );
}

function SummaryCard({ icon: Icon, label, value }: { icon: typeof CalendarDays; label: string; value: number }) {
  return <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4"><span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5" /></span><div><p className="font-display text-2xl font-bold">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div></div>;
}

function MeetingRow({
  meeting,
  people,
  participantCount,
  mine,
  now,
  onOpen,
  compact = false,
}: {
  mine?: MeetingParticipant;
  meeting: Meeting;
  people: MeetingPerson[];
  participantCount: number;
  now: number;
  onOpen: () => void;
  compact?: boolean;
}) {
  const creator = people.find((p) => p.id === meeting.created_by);
  const status = meetingStatus(meeting, now);
  return (
    <button type="button" onClick={onOpen} className="flex w-full min-w-0 items-start gap-3 p-4 text-left transition-colors hover:bg-muted/40">
      <span className={cn("mt-1 size-2 shrink-0 rounded-full bg-primary", status === "ongoing" && "bg-success", status === "cancelled" && "bg-destructive", status === "completed" && "bg-muted-foreground")} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2"><span className={cn("break-words font-medium", status === "cancelled" && "line-through")}>{meeting.title}</span><MeetingStatusBadge meeting={meeting} now={now} />{status !== "cancelled" && mine && meeting.created_by !== mine.employee_id && mine.attendance_status === "pending" && <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-semibold text-warning-foreground">Response needed</span>}{mine?.attendance_status === "declined" && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">Declined</span>}{status !== "cancelled" && mine?.has_conflict && mine.attendance_status !== "declined" && <span className="rounded-full bg-destructive/15 px-2.5 py-0.5 text-xs font-semibold text-destructive">Overlaps</span>}</span>
        <span className="mt-1 block text-sm text-muted-foreground">{formatMeetingDate(meeting.meeting_date)} · {meetingTimeRange(meeting)} IST</span>
        {!compact && <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span>By {creator?.full_name ?? "User"}</span><span className="inline-flex items-center gap-1"><UsersRound className="size-3" />{participantCount} participants</span><span className="break-all">{meetingPlace(meeting)}</span></span>}
      </span>
      {!compact && meetingStartMs(meeting) > now && <span className="hidden shrink-0 text-xs text-muted-foreground sm:block">View details</span>}
    </button>
  );
}
