import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";

afterEach(cleanup);

describe("shared attendance button pending lifecycle", () => {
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