import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { AppRole } from "@/lib/auth";
import {
  isReportingManagerAllowed,
  reportingAssignmentsChanged,
  reportingWouldCreateCycle,
  REPORTING_MANAGER_ROLES,
} from "@/lib/reporting";

const roles: AppRole[] = ["super_admin", "admin", "hr", "manager", "ado", "agent", "employee", "company_manager"];
const migration = readFileSync("drizzle/migrations/0045_reporting_hierarchy_history.sql", "utf8");
const userImports = readFileSync("src/lib/import.functions.ts", "utf8");

describe("reporting hierarchy rules", () => {
  it.each([
    ["super_admin", []],
    ["admin", ["super_admin"]],
    ["manager", ["admin", "super_admin"]],
    ["company_manager", ["admin", "super_admin"]],
    ["ado", ["admin", "super_admin"]],
    ["agent", ["ado"]],
    ["hr", ["admin", "super_admin"]],
    ["employee", ["manager", "admin"]],
  ] as const satisfies ReadonlyArray<readonly [AppRole, readonly AppRole[]]>) (
    "%s may report only to its confirmed roles",
    (employeeRole, expected) => {
      expect(REPORTING_MANAGER_ROLES[employeeRole]).toEqual(expected);
      for (const managerRole of roles) {
        expect(isReportingManagerAllowed(employeeRole, managerRole)).toBe((expected as readonly AppRole[]).includes(managerRole));
      }
    },
  );

  it("detects self-reporting and indirect cycles while allowing an acyclic chain", () => {
    const links = [
      { employeeId: "agent-a", managerId: "ado-a" },
      { employeeId: "ado-a", managerId: "admin-a" },
    ];
    expect(reportingWouldCreateCycle("agent-a", "agent-a", links)).toBe(true);
    expect(reportingWouldCreateCycle("admin-a", "agent-a", links)).toBe(true);
    expect(reportingWouldCreateCycle("employee-a", "manager-a", links)).toBe(false);
  });

  it("requires history when the manager set or primary manager changes", () => {
    expect(reportingAssignmentsChanged("manager-a", ["manager-a", "manager-b"], ["manager-a", "manager-b"])).toBe(false);
    expect(reportingAssignmentsChanged("manager-a", ["manager-a", "manager-b"], ["manager-b", "manager-a"])).toBe(true);
    expect(reportingAssignmentsChanged("manager-a", ["manager-a"], [])).toBe(true);
  });

  it("keeps validation, edit access and history enforced in the database", () => {
    expect(migration).toContain("CREATE TABLE public.reporting_history");
    expect(migration).toContain("GRANT SELECT ON TABLE public.reporting_history TO authenticated");
    expect(migration).toContain("REVOKE ALL ON TABLE public.employee_managers FROM PUBLIC, anon, authenticated");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.wifs_update_user_reporting");
    expect(migration).toContain("IF _reporting_changed AND _why IS NULL THEN RAISE EXCEPTION 'REPORTING_REASON_REQUIRED'");
    expect(migration).toContain("RAISE EXCEPTION 'REPORTING_CYCLE'");
    expect(migration).toContain("UPDATE public.reporting_history rh SET end_date = current_date");
    expect(migration).toContain("INSERT INTO public.reporting_history(employee_id, manager_id, is_primary, start_date, created_by, reason)");
    expect(migration).toContain("UPDATE public.profiles SET manager_id = _new_primary");
    expect(migration).toContain("CREATE TRIGGER employee_managers_guard_reporting");
    expect(migration).toContain("CREATE TRIGGER user_roles_guard_reporting");
  });

  it("keeps the database role matrix aligned with all eight roles", () => {
    for (const rule of [
      "WHEN 'admin' THEN _manager_role = 'super_admin'",
      "WHEN 'manager' THEN _manager_role IN ('admin', 'super_admin')",
      "WHEN 'company_manager' THEN _manager_role IN ('admin', 'super_admin')",
      "WHEN 'ado' THEN _manager_role IN ('admin', 'super_admin')",
      "WHEN 'agent' THEN _manager_role = 'ado'",
      "WHEN 'hr' THEN _manager_role IN ('admin', 'super_admin')",
      "WHEN 'employee' THEN _manager_role IN ('manager', 'admin')",
      "ELSE false",
    ]) expect(migration).toContain(rule);
  });

  it("routes imported reporting assignments through the reasoned database transaction", () => {
    expect(userImports).toContain('db.rpc("wifs_update_user_reporting"');
    expect(userImports).toContain("Initial reporting assignment during user import");
    expect(userImports).not.toContain('from("employee_managers").upsert');
  });
});