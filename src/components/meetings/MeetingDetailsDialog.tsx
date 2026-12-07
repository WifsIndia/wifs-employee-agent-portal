import { useState } from "react";
import { CalendarDays, Clock3, ExternalLink, Link2, Pencil, UserRound, UsersRound, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Meeting, MeetingParticipant, MeetingPerson } from "@/lib/meetings";
import { formatMeetingDate, isValidMeetingUrl, meetingType, meetingStartMs, meetingStatus, meetingTimeRange } from "@/lib/meetings";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export function MeetingStatusBadge({ meeting, now }: { meeting: Meeting; now: number }) {
  const status = meetingStatus(meeting, now);
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return <span className={cn(
    "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
    status === "ongoing" && "bg-success/15 text-success",
    status === "cancelled" && "bg-destructive/15 text-destructive",
    status === "upcoming" && "bg-primary/10 text-primary",
    status === "completed" && "bg-muted text-muted-foreground",
  )}>{label}</span>;
}

export function MeetingDetailsDialog({
  meeting,
  participants,
  people,
  userId,
  isAdmin,
  now,
  onClose,
  onEdit,
  onCancelled,
  onResponded,
}: {
  onResponded: () => void;
  meeting: Meeting;
  participants: MeetingParticipant[];
  people: MeetingPerson[];
  userId: string;
  isAdmin: boolean;
  now: number;
  onClose: () => void;
  onEdit: () => void;
  onCancelled: () => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const status = meetingStatus(meeting, now);
  const canManage = meeting.created_by === userId || isAdmin;
  const offline = meetingType(meeting) === "offline";
  const canJoin = !offline && status === "ongoing" && isValidMeetingUrl(meeting.meeting_link);
  const person = (id: string) => people.find((p) => p.id === id);
  const creator = person(meeting.created_by);

  const mine = participants.find((p) => p.employee_id === userId);
  const canRespond = !!mine && meeting.created_by !== userId && (status === "upcoming" || status === "ongoing");
  const respond = async (response: "accepted" | "declined") => {
    const { error } = await supabase.rpc("respond_meeting", { _meeting: meeting.id, _response: response });
    if (error) {
      toast.error(error.message || "Could not save your response.");
      return;
    }
    toast.success(response === "accepted" ? "Invitation accepted" : "Invitation declined");
    onResponded();
  };

  const cancel = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("cancel_meeting", { _meeting: meeting.id });
    setBusy(false);
    if (error) {
      toast.error(error.message || "Could not cancel the meeting.");
      return;
    }
    toast.success("Meeting cancelled");
    setConfirmOpen(false);
    onCancelled();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className={cn(status === "cancelled" && "line-through")}>{meeting.title}</DialogTitle>
            <MeetingStatusBadge meeting={meeting} now={now} />
          </div>
          <DialogDescription>Meeting details and participant schedule.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="flex min-w-0 gap-2"><CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" /><div><p className="font-medium">Date</p><p className="text-muted-foreground">{formatMeetingDate(meeting.meeting_date)}</p></div></div>
          <div className="flex min-w-0 gap-2"><Clock3 className="mt-0.5 size-4 shrink-0 text-primary" /><div><p className="font-medium">Time</p><p className="text-muted-foreground">{meetingTimeRange(meeting)} IST</p></div></div>
          <div className="flex min-w-0 gap-2"><UserRound className="mt-0.5 size-4 shrink-0 text-primary" /><div><p className="font-medium">Created by</p><p className="break-words text-muted-foreground">{creator?.full_name ?? "User"}{creator?.email ? ` (${creator.email})` : ""}</p></div></div>
          <div className="flex min-w-0 gap-2"><Link2 className="mt-0.5 size-4 shrink-0 text-primary" /><div className="min-w-0"><p className="font-medium">{offline ? "Offline meeting · Location" : "Online meeting · Link"}</p><p className="break-all text-muted-foreground">{offline ? meeting.meeting_location : meeting.meeting_link}</p></div></div>
        </div>
        {meeting.description && <div><p className="mb-1 text-sm font-medium">Description / Agenda</p><p className="whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">{meeting.description}</p></div>}
        {canRespond && mine && (
          <div className={cn("rounded-lg border p-3 text-sm", mine.has_conflict ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/30")}>
            <p className="font-medium">Your response: <span className="capitalize">{mine.attendance_status}</span></p>
            {mine.has_conflict && <p className="mt-1 text-muted-foreground">This meeting overlaps with another meeting already in your schedule. Accepting means accepting an overlapping meeting.</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" disabled={mine.attendance_status === "accepted"} onClick={() => respond("accepted")}>Accept</Button>
              <Button size="sm" variant="outline" disabled={mine.attendance_status === "declined"} onClick={() => respond("declined")}>Decline</Button>
            </div>
          </div>
        )}
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium"><UsersRound className="size-4 text-primary" /> Participants ({participants.length})</p>
          <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {participants.length ? participants.map((p) => {
              const member = person(p.employee_id);
              return <div key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm"><div className="min-w-0 flex-1"><p className="truncate font-medium">{member?.full_name ?? "User"}</p><p className="truncate text-xs text-muted-foreground">{member?.email ?? p.employee_id}</p></div>{p.has_conflict && p.attendance_status !== "declined" && <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">Overlap</span>}<span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", p.attendance_status === "accepted" && "bg-success/15 text-success", p.attendance_status === "declined" && "bg-muted text-muted-foreground", p.attendance_status === "pending" && "bg-warning/15 text-warning-foreground")}>{p.employee_id === meeting.created_by ? "Organiser" : p.attendance_status === "pending" ? "Pending" : p.attendance_status === "accepted" ? "Accepted" : "Declined"}</span></div>;
            }) : <p className="p-3 text-sm text-muted-foreground">No participants are currently linked.</p>}
          </div>
        </div>
        <div className={offline ? "hidden" : "rounded-lg border border-border bg-muted/30 p-3"}>
          {canJoin ? (
            <Button asChild className="w-full"><a href={meeting.meeting_link} target="_blank" rel="noopener noreferrer">Join Meeting <ExternalLink /></a></Button>
          ) : (
            <Button className="w-full" disabled>Join Meeting</Button>
          )}
          <p className="mt-2 text-center text-xs text-muted-foreground">
            {status === "upcoming" && `Joining opens at ${meetingTimeRange(meeting).split(" – ")[0]} IST on ${formatMeetingDate(meeting.meeting_date)}.`}
            {status === "ongoing" && "The meeting is ongoing. Joining closes at the scheduled end time."}
            {status === "completed" && "This meeting has ended."}
            {status === "cancelled" && "This meeting was cancelled."}
          </p>
        </div>
        <DialogFooter className="items-center">
          {canManage && status !== "cancelled" && (
            <>
              <AlertDialog open={confirmOpen} onOpenChange={(open) => !busy && setConfirmOpen(open)}>
                <AlertDialogTrigger asChild><Button variant="destructive" size="sm"><XCircle /> Cancel meeting</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader><AlertDialogTitle>Cancel {meeting.title}?</AlertDialogTitle><AlertDialogDescription>The meeting will remain visible as cancelled and all participants will be notified. This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep meeting</AlertDialogCancel><Button variant="destructive" loading={busy} loadingText="Cancelling..." onClick={cancel}>Cancel meeting</Button></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button variant="outline" size="sm" disabled={meetingStartMs(meeting) <= now} onClick={onEdit}><Pencil /> Edit</Button>
            </>
          )}
          <span className="flex-1" />
          <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
