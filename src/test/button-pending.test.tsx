import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { useAsyncAction } from "@/components/ui/pending";

afterEach(cleanup);

describe("shared attendance button pending lifecycle", () => {
  it("releases each attendance button after success even when background refresh never settles", async () => {
    let complete: (() => void) | undefined;
    let fail: ((reason: Error) => void) | undefined;
    const write = vi.fn(() => new Promise<void>((resolve, reject) => { complete = resolve; fail = reject; }));
    const refresh = vi.fn(() => new Promise<void>(() => {}));
    function Controls() {
      const action = useAsyncAction<"in" | "out">();
      const run = (key: "in" | "out") => action.run(key, write).then(() => refresh());
      return <>
        <Button aria-label="Check in" autoLoading={false} loading={action.pending === "in"} disabled={!!action.pending} onClick={() => run("in")}>Check In</Button>
        <Button aria-label="Check out" autoLoading={false} loading={action.pending === "out"} disabled={!!action.pending} onClick={() => run("out")}>Check Out</Button>
      </>;
    }
    render(<StrictMode><Controls /></StrictMode>);
    const checkIn = screen.getByRole("button", { name: "Check in" });
    const checkOut = screen.getByRole("button", { name: "Check out" });
    fireEvent.click(checkIn);
    fireEvent.click(checkIn);
    expect(write).toHaveBeenCalledTimes(1);
    expect(checkIn).toBeDisabled();
    expect(checkOut).toBeDisabled();
    await act(async () => { complete?.(); });
    expect(checkIn).toBeEnabled();
    expect(checkOut).toBeEnabled();
    expect(refresh).toHaveBeenCalledTimes(1);
    fireEvent.click(checkOut);
    expect(write).toHaveBeenCalledTimes(2);
    await act(async () => { complete?.(); });
    expect(checkIn).toBeEnabled();
    expect(checkOut).toBeEnabled();
    fireEvent.click(checkIn);
    await act(async () => { fail?.(new Error("REQUEST_TIMEOUT")); });
    expect(checkIn).toBeEnabled();
    expect(checkOut).toBeEnabled();
  });
  it("unlocks after rejection under Strict Mode and prevents repeat submissions", async () => {
    let reject: ((reason: Error) => void) | undefined;
    const send = vi.fn(() => new Promise<void>((_, fail) => { reject = fail; }));
    render(<StrictMode><Button onClick={send}>Check In</Button></StrictMode>);
    const button = screen.getByRole("button");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(send).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    await act(async () => { reject?.(new Error("POOR_ACCURACY")); });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(send).toHaveBeenCalledTimes(2);
    await act(async () => { reject?.(new Error("NETWORK_UNAVAILABLE")); });
    expect(button).toBeEnabled();
  });
});