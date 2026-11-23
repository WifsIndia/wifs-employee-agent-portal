import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const base = readFileSync('drizzle/migrations/0007_attendance_sessions_security_customers.sql','utf8');
const workflow = readFileSync('drizzle/migrations/0009_complete_customer_lead_workflow.sql','utf8');
const readback = readFileSync('drizzle/migrations/0010_fix_business_insert_readback.sql','utf8');
describe('Business Activity database security contracts', () => {
  it('requires View for all three record types in addition to action policies', () => {
    for (const table of ['customers','leads','lead_activities']) expect(workflow).toContain(`ON public.${table} AS RESTRICTIVE FOR ALL TO authenticated`);
    expect(workflow.match(/WITH CHECK \(public.has_permission\(auth.uid\(\),'business_activity','view'\)\)/g)).toHaveLength(3);
  });
  it('retains scoped Create, Edit and Delete checks for each record type', () => {
    for (const table of ['customers','leads','lead_activities']) for (const action of ['insert','update','delete']) expect(base).toContain(`CREATE POLICY ${table}_scoped_${action}`);
    expect(base).toContain("public.has_permission(auth.uid(), 'business_activity', 'create')");
    expect(base).toContain("public.can_access_lead(auth.uid(), lead_id, 'edit')");
    expect(base).toContain("public.can_access_lead(auth.uid(), lead_id, 'delete')");
    expect(base).toContain('public.in_company_scope(_viewer, l.owner_id)');
    expect(readback).toContain('public.can_view_employee(auth.uid(),owner_id) AND public.in_company_scope(auth.uid(),owner_id)');
  });
  it('keeps atomic save caller-scoped and rejects absent customer input', () => {
    expect(workflow).toContain('SECURITY INVOKER'); expect(workflow).not.toContain('SECURITY DEFINER');
    expect(workflow).toContain("RAISE EXCEPTION 'CUSTOMER_REQUIRED'");
    expect(base).toContain('customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT');
  });
});