import { describe, expect, it } from "vitest";
import { GUIDES, searchTasks, visibleTasks } from "@/help";
import { buildHelpPdf } from "@/help/pdf";
import { PDFDocument } from "pdf-lib";

describe("help center", () => {
  it("Company Manager guide only covers what Company Managers can open", () => {
    const cm = GUIDES.company_manager;
    const allowed = ["dashboard", "leads", "notifications"];
    expect(cm.tasks.every((t) => !t.module || allowed.includes(t.module))).toBe(true);
    expect(cm.menu.every((m) => !m.module || allowed.includes(m.module))).toBe(true);
  });
  it("hides guides for screens the user cannot open", () => {
    const tasks = visibleTasks(GUIDES.employee, (m) => m !== "leave");
    expect(tasks.some((t) => t.module === "leave")).toBe(false);
  });
  it("search matches only the given guides", () => {
    expect(searchTasks(GUIDES.agent.tasks, "check in").map((t) => t.id)).toContain("check-in-out");
  });
  it("keeps HR guides out of Admin-only and Super-Admin-only pages", () => {
    const destinations = GUIDES.hr.tasks.map((t) => t.to);
    expect(destinations).not.toContain("/partners");
    expect(destinations).not.toContain("/super-admin/settings");
    expect(destinations).not.toContain("/payroll");
    expect(GUIDES.hr.tasks.some((t) => t.id === "correct-attendance")).toBe(false);
    expect(GUIDES.hr.tasks.some((t) => t.id === "bulk-import")).toBe(false);
  });
  it("keeps Admin guides out of other Settings tabs and payroll", () => {
    expect(GUIDES.admin.tasks.filter((t) => t.to === "/super-admin/settings").map((t) => t.id)).toEqual(["manage-lead-options"]);
    expect(GUIDES.admin.tasks.some((t) => t.to === "/payroll")).toBe(false);
  });
  it("filters Manager task destinations by page access", () => {
    const allowed = visibleTasks(GUIDES.manager, (m) => m === "leads");
    expect(allowed.length).toBeGreaterThan(0);
    expect(allowed.every((t) => t.to === "/leads")).toBe(true);
  });
  it("creates a valid PDF for a permitted single task", async () => {
    const task = GUIDES.company_manager.tasks[0];
    if (!task) throw new Error("Company Manager task is missing");
    const bytes = await buildHelpPdf(GUIDES.company_manager, (m) => m === "leads", task);
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBeGreaterThan(0);
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
