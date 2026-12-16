import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("drizzle/migrations/0046_create_support_assignments.sql", "utf8");
const accessMigration = readFileSync("drizzle/migrations/0047_restrict_support_assignment_grants.sql", "utf8");

describe("support assignment database rules", () => {
  it("stores the confirmed subject, helper, primary, date, actor and reason fields", () => {
    expect(migration).toContain("CREATE TABLE public.support_assignments");
    expect(migration).toContain("subject_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT");
    expect(migration).toContain("helper_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT");
    expect(migration).toContain("is_primary boolean NOT NULL DEFAULT false");
    expect(migration).toContain("created_by uuid NOT NULL DEFAULT auth.uid()");
    expect(migration).toContain("reason text NOT NULL");
  });

  it("accepts only the requested subject and helper roles and rejects self-assignment", () => {
    expect(migration).toContain("NEW.subject_id = NEW.helper_id");
    expect(migration).toContain("ur.role IN ('ado', 'agent', 'company_manager')");
    expect(migration).toContain("ur.role IN ('employee', 'manager', 'company_manager')");
  });

  it("prevents duplicate active pairs and multiple active primary helpers", () => {
    expect(migration).toContain("support_assignments_one_active_pair_idx");
    expect(migration).toContain("ON public.support_assignments(subject_id, helper_id)");
    expect(migration).toContain("support_assignments_one_active_primary_idx");
    expect(migration).toContain("WHERE end_date IS NULL AND is_primary");
  });

  it("allows Admin-only creation and one-way closure while preserving history", () => {
    expect(migration).toContain("GRANT SELECT, INSERT, UPDATE ON TABLE public.support_assignments TO authenticated");
    expect(accessMigration).toContain("REVOKE ALL ON TABLE public.support_assignments FROM PUBLIC, anon, authenticated");
    expect(accessMigration).toContain("GRANT SELECT, INSERT, UPDATE ON TABLE public.support_assignments TO authenticated");
    expect(migration).toContain("support_assignments_admin_insert");
    expect(migration).toContain("support_assignments_admin_update");
    expect(migration).toContain("OLD.end_date IS NOT NULL OR NEW.end_date IS NULL");
    expect(migration).toContain("Assignment history is immutable except for setting its end date.");
    expect(migration).toContain("Support assignments are history records and cannot be deleted.");
  });

  it("limits reads to admins, visible people, mapped ADO agents and linked-company staff", () => {
    expect(migration).toContain("support_assignments_scoped_read");
    expect(migration).toContain("public.can_view_employee((select auth.uid()), subject_id)");
    expect(migration).toContain("pc.ado_id = (select auth.uid())");
    expect(migration).toContain("public.wifs_is_cm((select auth.uid()))");
  });
});