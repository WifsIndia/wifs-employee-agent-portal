import { afterEach, describe, expect, it, vi } from "vitest";
import { adminAttendanceSchema, attendanceLocalParts, attendanceRequest, attendanceTime, canManageAttendance, locationTone } from "@/lib/attendance";

afterEach(() => vi.useRealTimers());

describe("attendance validation and recovery", () => {
  it("displays attendance timestamps in the configured office timezone", () => {
    expect(attendanceTime("2026-12-05T19:00:00Z", "Asia/Kolkata"))
      .toMatch(/12:30\s*am/i);
  });
  it("only accepts a server-approved location as success", () => {
    expect(locationTone("OK")).toBe("success");
    expect(locationTone("POOR_ACCURACY")).toBe("warning");
    expect(locationTone("OUTSIDE_OFFICE")).toBe("error");
  });

  it("bounds a stalled request and aborts it", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const request = attendanceRequest((value) => {
      signal = value;
      return new Promise<never>(() => {});
    }, 25000);
    const failure = expect(request).rejects.toThrow("REQUEST_TIMEOUT");
    await vi.advanceTimersByTimeAsync(25000);
    await failure;
    expect(signal?.aborted).toBe(true);
  });

  it("propagates failed requests without retrying", async () => {
    const send = vi.fn(() => Promise.reject(new Error("POOR_ACCURACY")));
    await expect(attendanceRequest(send)).rejects.toThrow("POOR_ACCURACY");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("returns the actual saved result", async () => {
    await expect(attendanceRequest(() => Promise.resolve({ status: "checked_out" })))
      .resolves.toEqual({ status: "checked_out" });
  });
});

describe("manual attendance correction rules", () => {
  it("shows attendance management only to Admin and Super Admin", () => {
    expect(canManageAttendance(["admin"])).toBe(true);
    expect(canManageAttendance(["super_admin"])).toBe(true);
    for (const role of ["hr", "manager", "ado", "agent", "employee"]) {
      expect(canManageAttendance([role])).toBe(false);
    }
    expect(canManageAttendance([])).toBe(false);
  });
  const payload = {
    employee_id: "00000000-0000-4000-8000-000000000001", record_id: null, expected_updated_at: null,
    attendance_date: "2026-12-04", check_in_time: "09:00", check_out_time: "18:00", checkout_date: "2026-12-04", reason: "Correct missed checkout",
  };
  it("requires a nonblank correction reason", () => {
    expect(adminAttendanceSchema.safeParse({ ...payload, reason: "   " }).success).toBe(false);
    expect(adminAttendanceSchema.safeParse(payload).success).toBe(true);
  });
  it("rejects checkout earlier than check-in on the same date", () => {
    expect(adminAttendanceSchema.safeParse({ ...payload, check_out_time: "08:00" }).success).toBe(false);
  });
  it("accepts explicit next-day checkout for an overnight session", () => {
    expect(adminAttendanceSchema.safeParse({ ...payload, check_in_time: "22:00", check_out_time: "06:00", checkout_date: "2026-12-05" }).success).toBe(true);
  });
  it("rejects a checkout date beyond the next day", () => {
    expect(adminAttendanceSchema.safeParse({ ...payload, checkout_date: "2026-12-06" }).success).toBe(false);
  });
  it("preserves the office-local midnight date and seconds when editing", () => {
    expect(attendanceLocalParts("2026-12-04T19:01:23Z", "Asia/Kolkata"))
      .toEqual({ date: "2026-12-05", time: "00:31:23" });
  });
});