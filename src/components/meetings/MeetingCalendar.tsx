import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { Meeting } from "@/lib/meetings";
import { addDays, addMonths, bySchedule, formatMeetingDate, formatMeetingTime, formatMonth, istDateKey, meetingStatus, monthGrid, weekGrid } from "@/lib/meetings";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function MeetingCalendar({
  meetings,
  cursor,
  view,
  onCursor,
  onView,
  onOpen,
}: {
  meetings: Meeting[];
  cursor: string;
  view: "month" | "week";
  onCursor: (key: string) => void;
  onView: (view: "month" | "week") => void;
  onOpen: (id: string) => void;
}) {
  const days = view === "month" ? monthGrid(cursor) : weekGrid(cursor);
  const today = istDateKey();
  const move = (direction: number) => onCursor(view === "month" ? addMonths(cursor, direction) : addDays(cursor, direction * 7));

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card" aria-label="Meeting calendar">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label={view === "month" ? "Previous month" : "Previous week"} onClick={() => move(-1)}><ChevronLeft /></Button>
          <Button variant="outline" size="icon" aria-label={view === "month" ? "Next month" : "Next week"} onClick={() => move(1)}><ChevronRight /></Button>
          <Button variant="ghost" size="sm" onClick={() => onCursor(today)}>Today</Button>
        </div>
        <h2 className="min-w-0 flex-1 truncate text-center font-display text-base font-semibold">
          {view === "month" ? formatMonth(cursor) : `Week of ${formatMeetingDate(days[0] ?? cursor, { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}`}
        </h2>
        <div className="flex rounded-md border border-border p-0.5" aria-label="Calendar view">
          <Button size="sm" variant={view === "month" ? "secondary" : "ghost"} onClick={() => onView("month")}>Month</Button>
          <Button size="sm" variant={view === "week" ? "secondary" : "ghost"} onClick={() => onView("week")}>Week</Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[560px]">
          <div className="grid grid-cols-7 border-b border-border bg-muted/40">
            {WEEKDAYS.map((day) => <div key={day} className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">{day}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day, index) => {
              const events = meetings.filter((m) => m.meeting_date === day).sort(bySchedule);
              const outside = view === "month" && day.slice(0, 7) !== cursor.slice(0, 7);
              return (
                <div key={day} className={cn(
                  "min-h-28 border-b border-r border-border p-1.5 last:border-r-0 sm:min-h-32",
                  view === "week" && "min-h-56 sm:min-h-64",
                  outside && "bg-muted/20 text-muted-foreground",
                  day === today && "bg-primary/5 ring-1 ring-inset ring-primary",
                  index % 7 === 6 && "border-r-0",
                  index >= days.length - 7 && "border-b-0",
                )}>
                  <div className={cn("mb-1 flex items-center justify-between px-1 text-xs", day === today && "font-bold text-primary")}>
                    <span>{Number(day.slice(-2))}</span>
                    {day === today && <span className="text-[10px] uppercase">Today</span>}
                  </div>
                  <div className="space-y-1">
                    {events.map((meeting) => {
                      const status = meetingStatus(meeting);
                      return (
                        <button
                          key={meeting.id}
                          type="button"
                          onClick={() => onOpen(meeting.id)}
                          className={cn(
                            "block w-full min-w-0 rounded border-l-2 border-primary bg-primary/10 px-1.5 py-1 text-left text-[11px] hover:bg-primary/20",
                            status === "cancelled" && "border-muted-foreground bg-muted text-muted-foreground line-through",
                            status === "completed" && "opacity-65",
                            status === "ongoing" && "border-success bg-success/10",
                          )}
                          title={`${meeting.title}, ${formatMeetingTime(meeting.start_time)} IST`}
                        >
                          <span className="block font-semibold">{formatMeetingTime(meeting.start_time)}</span>
                          <span className="block truncate">{meeting.title}</span>
                        </button>
                      );
                    })}
                    {!events.length && view === "week" && <CalendarDays className="mx-auto mt-8 size-4 text-muted-foreground/40" />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
