import type { Database } from "@/integrations/supabase/types";

export type Meeting = Database["public"]["Tables"]["meetings"]["Row"];
export type MeetingParticipant = Database["public"]["Tables"]["meeting_participants"]["Row"];
export type MeetingPerson = { id: string; full_name: string; email: string };
export type MeetingType = "online" | "offline";
/** Meetings saved before the type existed are treated as online (they always had a link). */
export function meetingType(meeting: Pick<Meeting, "meeting_type">): MeetingType {
  return meeting.meeting_type === "offline" ? "offline" : "online";
}
export function meetingPlace(meeting: Pick<Meeting, "meeting_type" | "meeting_link" | "meeting_location">): string {
  return meetingType(meeting) === "offline" ? `Offline · ${meeting.meeting_location ?? "Location not set"}` : meeting.meeting_link;
}
export type EffectiveMeetingStatus = "upcoming" | "ongoing" | "completed" | "cancelled";

const IST = "Asia/Kolkata";

/** Meeting wall times are stored separately and always interpreted as IST (UTC+05:30). */
export function meetingStartMs(meeting: Pick<Meeting, "meeting_date" | "start_time">): number {
  return Date.parse(`${meeting.meeting_date}T${meeting.start_time.slice(0, 8)}+05:30`);
}

export function meetingEndMs(meeting: Pick<Meeting, "meeting_date" | "end_time">): number {
  return Date.parse(`${meeting.meeting_date}T${meeting.end_time.slice(0, 8)}+05:30`);
}

export function meetingStatus(meeting: Meeting, now = Date.now()): EffectiveMeetingStatus {
  if (meeting.status === "cancelled") return "cancelled";
  if (now < meetingStartMs(meeting)) return "upcoming";
  if (now < meetingEndMs(meeting)) return "ongoing";
  return "completed";
}

export function istDateKey(value: Date | number = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(value);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function utcDate(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

function keyFromUTC(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(key: string, days: number): string {
  const date = utcDate(key);
  date.setUTCDate(date.getUTCDate() + days);
  return keyFromUTC(date);
}

export function addMonths(key: string, months: number): string {
  const date = utcDate(key);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return keyFromUTC(date);
}

export function monthGrid(cursor: string): string[] {
  const first = `${cursor.slice(0, 7)}-01`;
  const mondayOffset = (utcDate(first).getUTCDay() + 6) % 7;
  const start = addDays(first, -mondayOffset);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function weekGrid(cursor: string): string[] {
  const mondayOffset = (utcDate(cursor).getUTCDay() + 6) % 7;
  const start = addDays(cursor, -mondayOffset);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function formatMeetingDate(key: string, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-IN", options ?? {
    timeZone: IST, weekday: "short", day: "numeric", month: "short", year: "numeric",
  }).format(new Date(`${key}T12:00:00+05:30`));
}

export function formatMonth(cursor: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: IST, month: "long", year: "numeric" })
    .format(new Date(`${cursor.slice(0, 7)}-01T12:00:00+05:30`));
}

export function formatMeetingTime(time: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true,
  }).format(new Date(`1970-01-01T${time.slice(0, 8)}+05:30`));
}

export function meetingTimeRange(meeting: Meeting): string {
  return `${formatMeetingTime(meeting.start_time)} – ${formatMeetingTime(meeting.end_time)}`;
}

export function isValidMeetingUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !!url.hostname;
  } catch {
    return false;
  }
}

export function bySchedule(a: Meeting, b: Meeting): number {
  return meetingStartMs(a) - meetingStartMs(b) || a.title.localeCompare(b.title);
}
