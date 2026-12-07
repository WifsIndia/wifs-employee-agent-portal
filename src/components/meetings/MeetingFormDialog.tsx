import { useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Meeting, MeetingParticipant, MeetingPerson, MeetingType } from "@/lib/meetings";
import { addDays, isValidMeetingUrl, istDateKey, meetingStartMs, meetingType } from "@/lib/meetings";
import { MultiSearchSelect } from "@/components/ui/search-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Draft {
  meeting_type: MeetingType | "";
  meeting_location: string;
  title: string;
  description: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  meeting_link: string;
  participant_ids: string[];
}

export function MeetingFormDialog({
  meeting,
  people,
  participants,
  userId,
  onClose,
  onSaved,
}: {
  userId: string;
  meeting: Meeting | null;
  people: MeetingPerson[];
  participants: MeetingParticipant[];
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => meeting ? {
    meeting_type: meetingType(meeting),
    meeting_location: meeting.meeting_location ?? "",
    title: meeting.title,
    description: meeting.description ?? "",
    meeting_date: meeting.meeting_date,
    start_time: meeting.start_time.slice(0, 5),
    end_time: meeting.end_time.slice(0, 5),
    meeting_link: meeting.meeting_link,
    participant_ids: participants.map((p) => p.employee_id),
  } : {
    meeting_type: "",
    meeting_location: "",
    title: "",
    description: "",
    meeting_date: addDays(istDateKey(), 1),
    start_time: "09:00",
    end_time: "10:00",
    meeting_link: "",
    participant_ids: [],
  });

  const organiser = meeting?.created_by ?? userId;
  type Avail = { availability: string; free_slots: { start: string; end: string }[] };
  const [avail, setAvail] = useState<Map<string, Avail> | null>(null);
  const busyIds = avail ? new Set([...avail].filter(([, a]) => a.availability === "busy").map(([id]) => id)) : null;
  const [allowOverlap, setAllowOverlap] = useState(false);
  const everyone = Array.from(new Set([organiser, ...draft.participant_ids]));
  const everyoneKey = everyone.join(",");
  const timeValid = !!draft.meeting_date && !!draft.start_time && !!draft.end_time && draft.end_time > draft.start_time;
  useEffect(() => {
    if (!timeValid) { setAvail(null); return; }
    let live = true;
    const handle = window.setTimeout(async () => {
      const { data, error } = await supabase.rpc("meeting_availability", {
        _date: draft.meeting_date, _start: draft.start_time, _end: draft.end_time,
        _users: everyoneKey.split(","), _exclude: meeting?.id ?? undefined,
      });
      if (!live) return;
      setAvail(error ? null : new Map((data ?? []).map((r) => [r.user_id, { availability: r.availability, free_slots: (r.free_slots ?? []) as Avail["free_slots"] }])));
    }, 300);
    return () => { live = false; window.clearTimeout(handle); };
  }, [draft.meeting_date, draft.start_time, draft.end_time, everyoneKey, timeValid, meeting?.id]);
  const timeChanged = !meeting || meeting.meeting_date !== draft.meeting_date
    || meeting.start_time.slice(0, 5) !== draft.start_time || meeting.end_time.slice(0, 5) !== draft.end_time;
  const organiserBusy = !!busyIds?.has(organiser) && timeChanged;
  const busyOthers = draft.participant_ids.filter((id) => id !== organiser && busyIds?.has(id));
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const pickSlot = (slot: { start: string; end: string }) => {
    const duration = Math.max(15, toMin(draft.end_time) - toMin(draft.start_time) || 60);
    const start = toMin(slot.start);
    const end = Math.min(start + duration, toMin(slot.end));
    setDraft((old) => ({ ...old, start_time: slot.start, end_time: toTime(end) }));
  };
  const nameOf = (id: string) => people.find((p) => p.id === id)?.full_name ?? "User";

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((old) => ({ ...old, [key]: value }));

  const submit = () => {
    const invalid = validateDraft(draft);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    if (organiserBusy && !allowOverlap) {
      toast.error(meeting && meeting.created_by !== userId ? "The organiser already has a meeting at this time. Confirm the overlap to continue." : "You already have a meeting at this time. Confirm the overlap to continue.");
      return;
    }
    return save();
  };

  const save = async () => {
    const title = draft.title.trim();
    const online = draft.meeting_type === "online";
    const link = online ? draft.meeting_link.trim() : "";
    const payload = {
      meeting_type: draft.meeting_type,
      meeting_location: online ? null : draft.meeting_location.trim(),
      title,
      description: draft.description.trim() || null,
      meeting_date: draft.meeting_date,
      start_time: draft.start_time,
      end_time: draft.end_time,
      meeting_link: link,
      participant_ids: everyone,
      allow_overlap: allowOverlap,
      ...(meeting ? { id: meeting.id } : {}),
    };
    const { data, error } = meeting
      ? await supabase.rpc("update_meeting", { _payload: payload })
      : await supabase.rpc("create_meeting", { _payload: payload });
    if (error) {
      toast.error(error.message || "Could not save the meeting.");
      return;
    }
    toast.success(meeting ? "Meeting updated" : "Meeting scheduled");
    onSaved(data);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{meeting ? "Edit meeting" : "Schedule Meeting"}</DialogTitle>
          <DialogDescription>All meeting times use Indian Standard Time (IST).</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label id="meeting-type-label">Meeting Type *</Label>
            <div role="radiogroup" aria-labelledby="meeting-type-label" className="grid grid-cols-2 gap-2">
              {(["online", "offline"] as const).map((t) => (
                <Button key={t} type="button" role="radio" aria-checked={draft.meeting_type === t}
                  variant={draft.meeting_type === t ? "default" : "outline"} onClick={() => set("meeting_type", t)}>
                  {t === "online" ? "Online" : "Offline"}
                </Button>
              ))}
            </div>
          </div>
          {draft.meeting_type === "online" && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="meeting-link">Meeting Link *</Label>
              <Input id="meeting-link" type="url" value={draft.meeting_link} maxLength={2048} onChange={(e) => set("meeting_link", e.target.value)} placeholder="https://meet.example.com/your-meeting" />
              <p className="text-xs text-muted-foreground">Paste an existing meeting URL. No link is generated automatically.</p>
            </div>
          )}
          {draft.meeting_type === "offline" && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="meeting-location">Meeting Location *</Label>
              <Input id="meeting-location" value={draft.meeting_location} maxLength={500} onChange={(e) => set("meeting_location", e.target.value)} placeholder="e.g. Pune office, Conference Room 2" />
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="meeting-title">Meeting Title *</Label>
            <Input id="meeting-title" value={draft.title} maxLength={200} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Monthly team review" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="meeting-description">Description / Agenda</Label>
            <Textarea id="meeting-description" value={draft.description} maxLength={5000} rows={4} onChange={(e) => set("description", e.target.value)} placeholder="What will be discussed?" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="meeting-date">Meeting Date *</Label>
            <Input id="meeting-date" type="date" value={draft.meeting_date} min={istDateKey()} onChange={(e) => set("meeting_date", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="meeting-start">Start Time *</Label>
            <Input id="meeting-start" type="time" value={draft.start_time} onChange={(e) => set("start_time", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="meeting-end">End Time *</Label>
            <Input id="meeting-end" type="time" value={draft.end_time} onChange={(e) => set("end_time", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Participants *</Label>
            <MultiSearchSelect
              byRole
              aria-label="Meeting participants"
              options={people.map((p) => ({ value: p.id, label: p.full_name, hint: p.email }))}
              value={draft.participant_ids}
              onChange={(ids) => set("participant_ids", Array.from(new Set(ids)))}
              placeholder="Search users by name or email"
            />
            <p className="text-xs text-muted-foreground">{meeting && meeting.created_by !== userId ? "The organiser" : "You"} are always included. Invited users must Accept or Decline.</p>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Availability</Label>
            <div className="max-h-44 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {everyone.map((id) => {
                const a = avail?.get(id);
                const state = !a ? "checking" : a.availability;
                return (
                  <div key={id} className="space-y-1 px-3 py-2 text-sm">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                      <span className="truncate">{nameOf(id)}{id === organiser ? " (organiser)" : ""}</span>
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold",
                        state === "checking" && "text-muted-foreground",
                        state === "busy" && "bg-destructive/15 text-destructive",
                        state === "pending" && "bg-warning/15 text-warning-foreground",
                        state === "available" && "bg-success/15 text-success")}>
                        {state === "checking" ? "Checking…" : state === "busy" ? "Not available" : state === "pending" ? "Awaiting response" : "Available"}
                      </span>
                    </div>
                    {state === "busy" && <p className="text-xs text-destructive">This time is not available for {nameOf(id)}.</p>}
                    {state === "pending" && <p className="text-xs text-muted-foreground">{nameOf(id)} has an unanswered invitation at this time.</p>}
                    {a && state !== "available" && (
                      a.free_slots.length ? (
                        <div className="flex flex-wrap gap-1">
                          <span className="text-xs text-muted-foreground">Available slots:</span>
                          {a.free_slots.map((slot) => (
                            <button key={slot.start} type="button" onClick={() => pickSlot(slot)}
                              className="rounded-md border border-border px-1.5 py-0.5 text-xs hover:bg-muted">
                              {slot.start}–{slot.end}
                            </button>
                          ))}
                        </div>
                      ) : <p className="text-xs text-muted-foreground">No free slots within office hours on this date.</p>
                    )}
                  </div>
                );
              })}
            </div>
            {busyOthers.length > 0 && (
              <p className="rounded-md bg-warning/10 p-2 text-xs text-warning-foreground">
                {busyOthers.map(nameOf).join(", ")} already {busyOthers.length === 1 ? "has" : "have"} another meeting at this time. You can still invite them — they will be told about the conflict and decide whether to accept.
              </p>
            )}
            {organiserBusy && (
              <label className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm">
                <Checkbox checked={allowOverlap} onCheckedChange={(v) => setAllowOverlap(v === true)} className="mt-0.5" />
                <span>{meeting && meeting.created_by !== userId ? "The organiser already has" : "You already have"} another meeting at this time. Schedule this overlapping meeting anyway.</span>
              </label>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={submit}>{meeting ? "Save changes" : "Schedule Meeting"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function validateDraft(draft: Draft): string | null {
  if (!draft.title.trim()) return "Meeting title is required.";
  if (!draft.meeting_date || !draft.start_time || !draft.end_time) return "Date, start time and end time are required.";
  if (draft.end_time <= draft.start_time) return "End time must be later than start time.";
  if (!draft.meeting_type) return "Choose Online or Offline as the meeting type.";
  if (draft.meeting_type === "offline" && !draft.meeting_location.trim()) return "Enter the meeting location.";
  if (draft.meeting_type === "online" && !isValidMeetingUrl(draft.meeting_link.trim())) return "Enter a valid meeting URL beginning with http:// or https://.";
  const scheduledStart = meetingStartMs({ meeting_date: draft.meeting_date, start_time: draft.start_time });
  if (scheduledStart <= Date.now()) return "Meetings cannot be scheduled in the past (IST).";
  return null;
}
