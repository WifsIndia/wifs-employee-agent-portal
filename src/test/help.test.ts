import { describe, expect, it } from "vitest";
import { GUIDES, searchTasks, visibleTasks } from "@/help";

describe("help center", () => {
  it("Company Manager guide only covers what Company Managers can open", () => {
    const cm = GUIDES.company_manager!;
    const allowed = ["dashboard", "leads", "notifications"];
    expect(cm.tasks.every((t) => !t.module || allowed.includes(t.module))).toBe(true);
    expect(cm.menu.every((m) => !m.module || allowed.includes(m.module))).toBe(true);
  });
  it("hides guides for screens the user cannot open", () => {
    const tasks = visibleTasks(GUIDES.employee!, (m) => m !== "leave");
    expect(tasks.some((t) => t.module === "leave")).toBe(false);
  });
  it("search matches only the given guides", () => {
    expect(searchTasks(GUIDES.agent!.tasks, "check in").map((t) => t.id)).toContain("check-in-out");
  });
});
