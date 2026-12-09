import { describe, expect, it } from "vitest";
import { daysLeft, duplicateOf, percent, periodEnd, type Target } from "@/lib/targets";

describe("target periods", () => {
  it("fills the end date from period type and start date", () => {
    expect(periodEnd("2026-04-01", "MONTHLY")).toBe("2026-04-30");
    expect(periodEnd("2026-04-01", "QUARTERLY")).toBe("2026-06-30");
    expect(periodEnd("2026-04-01", "HALF_YEARLY")).toBe("2026-09-30");
    expect(periodEnd("2026-04-01", "YEARLY")).toBe("2027-03-31");
    expect(periodEnd("2026-01-15", "MONTHLY")).toBe("2026-02-14");
  });
  it("counts days left including today, never negative", () => {
    expect(daysLeft("2026-04-30", "2026-04-30")).toBe(1);
    expect(daysLeft("2026-04-30", "2026-04-01")).toBe(30);
    expect(daysLeft("2026-04-30", "2026-05-02")).toBe(0);
  });
  it("percent is achieved over target, none when no target value", () => {
    expect(percent(5, 10)).toBe(50);
    expect(percent(3, null)).toBeNull();
  });
  it("warns only for an active target of the same person, period and scope", () => {
    const base = { id: "a", employee_id: "u", start_date: "2026-04-01", end_date: "2026-04-30", partner_company_id: null, category_id: null, status: "ACTIVE" } as Target;
    const input = { employee_id: "u", start_date: "2026-04-01", end_date: "2026-04-30", partner_company_id: null, category_id: null };
    expect(duplicateOf([base], input)).toBe(base);
    expect(duplicateOf([{ ...base, status: "CLOSED" }], input)).toBeUndefined();
    expect(duplicateOf([{ ...base, category_id: "c" }], input)).toBeUndefined();
    expect(duplicateOf([base], { ...input, id: "a" })).toBeUndefined();
  });
});
