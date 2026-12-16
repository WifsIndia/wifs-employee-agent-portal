import { describe, expect, it } from "vitest";
import {
  canEditSupportAssignments,
  planSupportAssignmentChanges,
  SUPPORT_HELPER_ROLES,
  SUPPORT_SUBJECT_ROLES,
} from "@/lib/support-assignment-plan";

describe("support helper form saves", () => {
  it("uses only the confirmed subject and helper roles", () => {
    expect(SUPPORT_SUBJECT_ROLES).toEqual(["ado", "agent", "company_manager"]);
    expect(SUPPORT_HELPER_ROLES).toEqual(["employee", "manager", "company_manager"]);
  });

  it("allows support assignment edits only for Admin or Super Admin on supported subject roles", () => {
    expect(canEditSupportAssignments(true, "ado", "ado")).toBe(true);
    expect(canEditSupportAssignments(true, "agent", "agent")).toBe(true);
    expect(canEditSupportAssignments(true, "company_manager", "company_manager")).toBe(true);
    expect(canEditSupportAssignments(false, "ado", "ado")).toBe(false);
    expect(canEditSupportAssignments(true, "employee", "employee")).toBe(false);
    expect(canEditSupportAssignments(true, "agent", "employee")).toBe(false);
  });

  it("does nothing when selected helpers and primary are unchanged", () => {
    expect(planSupportAssignmentChanges(
      [{ helper_id: "helper-a", is_primary: true }, { helper_id: "helper-b", is_primary: false }],
      ["helper-b", "helper-a"],
      "helper-a",
    )).toEqual([]);
  });

  it("adds multiple helpers and marks the chosen one primary", () => {
    expect(planSupportAssignmentChanges([], ["helper-a", "helper-b"], "helper-b")).toEqual([
      { type: "add", helper_id: "helper-a", is_primary: false },
      { type: "add", helper_id: "helper-b", is_primary: true },
    ]);
  });

  it("keeps the previous primary selected when changing to another existing helper", () => {
    expect(planSupportAssignmentChanges(
      [{ helper_id: "helper-a", is_primary: true }, { helper_id: "helper-b", is_primary: false }],
      ["helper-a", "helper-b"],
      "helper-b",
    )).toEqual([{ type: "change-primary", helper_id: "helper-b" }]);
  });

  it("transfers a single replaced primary in one history-preserving operation", () => {
    expect(planSupportAssignmentChanges([{ helper_id: "helper-a", is_primary: true }], ["helper-b"], "helper-b"))
      .toEqual([{ type: "transfer", old_helper: "helper-a", new_helper: "helper-b" }]);
  });

  it("clears the primary designation without removing that helper", () => {
    expect(planSupportAssignmentChanges([{ helper_id: "helper-a", is_primary: true }], ["helper-a"], ""))
      .toEqual([{ type: "clear-primary", helper_id: "helper-a" }]);
  });

  it("rejects a primary helper who is not in the selected helper list", () => {
    expect(() => planSupportAssignmentChanges([{ helper_id: "helper-a", is_primary: true }], [], "helper-a"))
      .toThrow("The primary helper must also be selected.");
  });
});