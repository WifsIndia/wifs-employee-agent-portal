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