import { z } from "zod";

export const attendanceLocationSchema = z.object({
  code: z.string(),
  office: z.string().nullable(),
  distance: z.number().nullable(),
  accuracy: z.number().nullable(),
  radius: z.number().nullable(),
  max_accuracy: z.number(),
});
export type AttendanceLocation = z.infer<typeof attendanceLocationSchema>;

export const attendanceContextSchema = z.object({
  gpsRequired: z.boolean(), maxAccuracy: z.number(), timezone: z.string(),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export function attendanceTime(value: string | null | undefined, timezone: string): string {
  return value ? new Date(value).toLocaleTimeString("en-IN", {
    hour: "2-digit", minute: "2-digit", timeZone: timezone,
  }) : "—";
}

/** Bound both network requests and token acquisition; never automatically retry a write. */
export async function attendanceRequest<T>(
  request: (signal: AbortSignal) => PromiseLike<T>,
  timeoutMs = 25000,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("REQUEST_TIMEOUT"));
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve(request(controller.signal)), deadline]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export function locationTone(code: string): "success" | "warning" | "error" {
  if (code === "OK") return "success";
  return code === "POOR_ACCURACY" ? "warning" : "error";
}

export const adminAttendanceSchema = z.object({
  employee_id: z.string().uuid(),
  record_id: z.string().uuid().nullable(),
  expected_updated_at: z.string().nullable(),
  attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  check_in_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, "Enter a valid check-in time."),
  check_out_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, "Enter a valid check-out time.").or(z.literal("")),
  checkout_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(1, "A correction reason is required.").max(2000),
}).superRefine((data, ctx) => {
  if (!data.check_out_time) return;
  const start = Date.parse(`${data.attendance_date}T${data.check_in_time}Z`);
  const end = Date.parse(`${data.checkout_date}T${data.check_out_time}Z`);
  const days = (Date.parse(`${data.checkout_date}T00:00:00Z`) - Date.parse(`${data.attendance_date}T00:00:00Z`)) / 86400000;
  if (end < start) ctx.addIssue({ code: "custom", path: ["check_out_time"], message: "Checkout cannot be earlier than check-in." });
  if (days < 0 || days > 1) ctx.addIssue({ code: "custom", path: ["checkout_date"], message: "Checkout must be on the attendance date or the following day." });
});

export function canManageAttendance(roles: readonly string[]): boolean {
  return roles.some((role) => role === "admin" || role === "super_admin");
}

export function attendanceLocalParts(value: string | null, timezone: string) {
  if (!value) return { date: "", time: "" };
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}:${part("second")}` };
}

export const attendanceRefreshKeys = [
  "attendance-rules", "attendance-today", "attendance", "admin-attendance", "attendance-audit",
  "dash-card", "overview", "team-extra", "my-dashboard", "system-stats", "report", "payroll-history", "work-logs",
] as const;