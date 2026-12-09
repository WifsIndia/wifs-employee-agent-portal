import { describe, expect, it } from "vitest";
import { customerSummary, normalizeMobile, duplicateCustomers, customerMatches, leadInput, recordFollowUpInput, overdue, type Customer, type Lead, type Activity } from "@/lib/business";
const customer: Customer = { id: '00000000-0000-4000-8000-000000000001', customer_code: 'CUS-TEST', full_name: 'Anita Rao', primary_mobile: '+91 98765-43210', primary_mobile_normalized: '919876543210', alternate_mobile: null, email: null, city: null, created_by: null, created_at: '2026-01-01', updated_at: '2026-01-01' };
const lead = (id: string, status: string, customer_id = customer.id): Lead => ({ id, customer_id, lead_code: id, status, product_interest: 'LIFE_INSURANCE', category_id: null, partner_company_id: null, product_id: null, owner_id: customer.id, referral_id: null, lead_source: null, next_follow_up: '2026-01-02', next_action: null, assigned_by: null, assigned_at: null, previous_owner_id: null, expected_amount: null, requirement: null, lost_reason: null, lost_reason_note: null, converted_amount: null, converted_owner_id: null, converted_date: null, notes: null, created_by: null, created_at: '2026-01-01', updated_at: '2026-01-01' });
const activity = (id: string, lead_id: string, created_at: string): Activity => ({ id, lead_id, created_at, interaction_type: 'CALL', summary: 'Called', created_by: null, interaction_at: created_at, outcome: null, next_action: null, next_follow_up: null, closing_notes: null });
describe('Customer and lead rules', () => {
  it('counts every open pipeline stage as active', () => {
    expect(customerSummary(customer.id, [lead('1','NEW'),lead('2','FOLLOW_UP'),lead('3','CONVERTED'),lead('4','LOST'),lead('5','NEGOTIATION','another')],[])).toMatchObject({ total: 4, active: 2, converted: 1 });
  });
  it('aggregates each linked activity once, newest first, excluding other customers', () => {
    const a = activity('a','1','2026-01-02'); const b = activity('b','2','2026-01-03');
    const result = customerSummary(customer.id,[lead('1','NEW'),lead('2','NEW')],[a,b,a,activity('c','3','2026-01-04')]);
    expect(result.timeline.map((a) => a.id)).toEqual(['b','a']); expect(result.lastInteraction).toBe('2026-01-03');
  });
  it('normalizes punctuation but never conflates country prefixes or different numbers', () => {
    expect(normalizeMobile('+91 (98765) 43210')).toBe('919876543210');
    expect(duplicateCustomers([customer],'+91-98765-43210')).toEqual([customer]);
    expect(duplicateCustomers([customer],'9876543210')).toEqual([]);
    expect(duplicateCustomers([customer],'+91 98765 43211')).toEqual([]);
    expect(duplicateCustomers([customer],customer.primary_mobile,customer.id)).toEqual([]);
  });
  it('searches customer name, ID and formatted mobile', () => {
    expect(customerMatches(customer,'anita')).toBe(true); expect(customerMatches(customer,'CUS-TEST')).toBe(true);
    expect(customerMatches(customer,'98765 43210')).toBe(true); expect(customerMatches(customer,'missing')).toBe(false);
  });
  it('requires exactly one existing customer or inline new customer for lead creation', () => {
    const base = { category_id: customer.id, owner_id: customer.id };
    expect(leadInput.safeParse(base).success).toBe(false);
    expect(leadInput.safeParse({ ...base, customer_id: customer.id }).success).toBe(true);
    expect(leadInput.safeParse({ ...base, customer: { full_name: 'Anita', primary_mobile: '9876543210' } }).success).toBe(true);
    expect(leadInput.safeParse({ ...base, customer_id: customer.id, customer: { full_name: 'Anita', primary_mobile: '9876543210' } }).success).toBe(false);
  });
  it('allows every open stage through follow-up and requires the next step', () => {
    const base = { lead_id: customer.id, interaction_type: 'CALL' as const, interaction_at: new Date().toISOString(), summary: 'Discussed requirement', next_action: 'Send quotation', next_follow_up: '2026-01-03' };
    for (const outcome of ['NEW', 'CONTACTED', 'REQUIREMENT_IDENTIFIED', 'QUOTATION_SHARED', 'FOLLOW_UP', 'NEGOTIATION'] as const) expect(recordFollowUpInput.safeParse({ ...base, outcome }).success).toBe(true);
    expect(recordFollowUpInput.safeParse({ ...base, outcome: 'FOLLOW_UP', next_action: '' }).success).toBe(false);
  });
  it('requires conversion business details and a lost reason', () => {
    const base = { lead_id: customer.id, interaction_type: 'CALL' as const, interaction_at: new Date().toISOString(), summary: 'Closed' };
    expect(recordFollowUpInput.safeParse({ ...base, outcome: 'CONVERTED' }).success).toBe(false);
    expect(recordFollowUpInput.safeParse({ ...base, outcome: 'CONVERTED', partner_company_id: customer.id, converted_amount: 25000, converted_date: '2026-01-03' }).success).toBe(true);
    expect(recordFollowUpInput.safeParse({ ...base, outcome: 'LOST' }).success).toBe(false);
    expect(recordFollowUpInput.safeParse({ ...base, outcome: 'LOST', lost_reason: 'NOT_INTERESTED' }).success).toBe(true);
  });
  it('excludes Converted and Lost leads from overdue follow-ups', () => {
    expect(overdue(lead('1','NEW'),'2026-01-03')).toBe(true);
    expect(overdue(lead('1','NEW'),'2026-01-02')).toBe(false);
    expect(overdue(lead('1','CONVERTED'),'2026-01-03')).toBe(false);
    expect(overdue(lead('1','LOST'),'2026-01-03')).toBe(false);
  });
});