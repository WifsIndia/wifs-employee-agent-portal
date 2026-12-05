import { afterEach, describe, expect, it, vi } from "vitest";
import { attendanceRequest, attendanceTime, locationTone } from "@/lib/attendance";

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