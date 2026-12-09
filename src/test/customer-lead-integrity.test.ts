import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("drizzle/migrations/0043_customer_history_and_lead_write_integrity.sql", "utf8");
const readOnly = readFileSync("drizzle/migrations/0044_customer_history_read_only_grants.sql", "utf8");
const ui = readFileSync("src/components/business/LeadWorkflow.tsx", "utf8");
const validation = readFileSync("src/lib/business.ts", "utf8");

describe("customer and lead write integrity", () => {
  it("checks both customer mobile fields on direct inserts and updates", () => {
    expect(migration).toContain("BEFORE INSERT OR UPDATE ON public.customers");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.guard_customer_mobiles()");
    expect(migration).toContain("c.primary_mobile_normalized IN (_mobile, nullif(_alternate, ''))");
    expect(migration).toContain("current_setting('wifs.customer_duplicate_confirmed', true)");
  });

  it("records customer inserts, updates and deletes in administrator/manager read-only history", () => {
    expect(migration).toContain("AFTER INSERT OR UPDATE OR DELETE ON public.customers");
    expect(migration).toContain("GRANT SELECT ON public.customer_history TO authenticated");
    expect(migration).not.toContain("GRANT INSERT, UPDATE, DELETE ON public.customer_history TO authenticated");
    expect(migration).toContain("public.is_admin(auth.uid())");
    expect(migration).toContain("public.has_role(auth.uid(), 'manager')");
    expect(migration).toContain("o.value IS DISTINCT FROM n.value");
    expect(readOnly).toContain("REVOKE ALL ON TABLE public.customer_history FROM public, anon, authenticated");
    expect(readOnly).toContain("GRANT SELECT ON public.customer_history TO authenticated");
  });

  it("uses the actual lead update checks for edit and assignment access", () => {
    expect(migration).toContain("public.wifs_can_edit_lead(auth.uid(), l.id)");
    expect(migration).toContain("l.owner_id = _viewer");
    expect(migration).toContain("public.can_view_employee(_viewer, l.owner_id) AND public.in_company_scope(_viewer, l.owner_id)");
    expect(migration).toContain("public.has_permission(auth.uid(), 'leads', 'create') AND public.can_access_lead(auth.uid(), l.id, 'edit')");
  });

  it("requires a reason for every owner change and in the reassignment form", () => {
    expect(migration).toContain("RAISE EXCEPTION 'REASSIGN_REASON_REQUIRED'");
    expect(migration).toContain("current_setting('wifs.lead_reason', true)");
    expect(migration).toContain("IF NOT _row.owner_id = ANY(_new) THEN RAISE EXCEPTION 'REASSIGN_REASON_REQUIRED'");
    expect(validation).toContain('reason: z.string().trim().min(1, "Enter a reason for reassignment").max(1000)');
    expect(ui).toContain("disabled={!picked || !reason.trim()}");
  });
});
