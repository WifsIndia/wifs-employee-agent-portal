import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("drizzle/migrations/0048_support_assignment_functions.sql", "utf8");

function functionSql(name: string) {
  const start = migration.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) return "";
  const end = migration.indexOf("\n$$;", start);
  return end < 0 ? "" : migration.slice(start, end);
}

describe("support assignment RPC rules", () => {
  it("provides all requested read and write operations", () => {
    for (const name of [
      "wifs_support_active_helpers",
      "wifs_support_active_subjects",
      "wifs_support_add_helper",
      "wifs_support_remove_helper",
      "wifs_support_transfer_helper",
      "wifs_support_change_primary",
      "wifs_support_assignment_history",
    ]) expect(migration).toContain(`CREATE OR REPLACE FUNCTION public.${name}(`);
  });

  it("keeps reads as invoker functions so existing row visibility remains enforced", () => {
    for (const name of ["wifs_support_active_helpers", "wifs_support_active_subjects", "wifs_support_assignment_history"]) {
      expect(functionSql(name)).toContain("SECURITY INVOKER");
      expect(functionSql(name)).toContain("SET search_path TO 'public'");
    }
    expect(functionSql("wifs_support_active_helpers")).toContain("sa.end_date IS NULL");
    expect(functionSql("wifs_support_active_subjects")).toContain("sa.end_date IS NULL");
    expect(functionSql("wifs_support_assignment_history")).toContain("LIMIT _limit OFFSET _offset");
  });

  it("requires Admin or Super Admin, a reason, and a per-subject transaction lock for every change", () => {
    for (const name of ["wifs_support_add_helper", "wifs_support_remove_helper", "wifs_support_transfer_helper", "wifs_support_change_primary"]) {
      const body = functionSql(name);
      expect(body).toContain("IF _actor IS NULL OR NOT public.is_admin(_actor)");
      expect(body).toContain("IF _why IS NULL THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_REASON_REQUIRED'");
      expect(body).toContain("pg_advisory_xact_lock(hashtextextended('support_assignments:' || _subject::text, 0))");
    }
  });

  it("records closure actor and reason separately while preserving original assignment reasons", () => {
    expect(migration).toContain("ADD COLUMN end_reason text");
    expect(migration).toContain("ADD COLUMN ended_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT");
    expect(migration).toContain("SET end_date = current_date, end_reason = _why, ended_by = _actor");
    expect(migration).toContain("INSERT INTO public.support_assignments(subject_id, helper_id, is_primary, created_by, reason)");
    expect(functionSql("wifs_support_transfer_helper")).toContain("VALUES (_subject, _new_helper, _assignment.is_primary, _actor, _why)");
  });

  it("limits RPC execution to signed-in users and rechecks authorization inside write functions", () => {
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.wifs_support_add_helper(uuid, uuid, text, boolean) FROM PUBLIC, anon, service_role");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.wifs_support_add_helper(uuid, uuid, text, boolean) TO authenticated");
    expect(migration).toContain("SUPPORT_ASSIGNMENT_READ_NOT_ALLOWED");
  });
});