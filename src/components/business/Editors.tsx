import { useId, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { customerInput, leadInput, duplicateCustomers, customerMatches, label, PRODUCTS, STATUSES, INTERACTIONS, type Customer, type Lead, type Activity } from "@/lib/business";
import { createLead, editLead, saveCustomer, saveActivity, deleteBusinessRecord } from "@/lib/business.functions";
import type { BusinessData } from "@/lib/business.queries";
import { useAuth } from "@/lib/auth";
import { ConfirmDelete } from "@/components/settings/shared";
import { toast } from "sonner";

const selectClass = "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm";
const blankCustomer = { full_name: "", primary_mobile: "", alternate_mobile: "", email: "", city: "", allow_duplicate: false };
type CustomerForm = typeof blankCustomer;
export function Field({ title, children }: { title: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="min-w-0 space-y-1.5"><label htmlFor={id} className="text-sm font-medium">{title}</label>{children(id)}</div>;
}
function CustomerFields({ value, change }: { value: CustomerForm; change: (v: CustomerForm) => void }) {
  return <div className="grid gap-3 sm:grid-cols-2">{([['full_name','Full name *'],['primary_mobile','Primary mobile *'],['alternate_mobile','Alternate mobile'],['email','Email'],['city','City']] as const).map(([key, title]) => <Field key={key} title={title}>{(id) => <Input id={id} type={key === 'email' ? 'email' : 'text'} inputMode={key.includes('mobile') ? 'tel' : undefined} value={value[key]} onChange={(e) => change({ ...value, [key]: e.target.value, allow_duplicate: key === 'primary_mobile' ? false : value.allow_duplicate })} maxLength={key === 'full_name' || key === 'city' ? 120 : key === 'email' ? 255 : 40} />}</Field>)}</div>;
}
function Duplicates({ data, mobile, excludeId, confirmed, onConfirm, onSelect }: { data: BusinessData; mobile: string; excludeId?: string; confirmed: boolean; onConfirm: (v: boolean) => void; onSelect?: (c: Customer) => void }) {
  const matches = duplicateCustomers(data.customers, mobile, excludeId);
  if (!matches.length) return null;
  return <div className="space-y-3 border-l-4 border-warning bg-warning/10 p-3" role="alert"><p className="font-semibold">Matching mobile number — possible duplicate customer</p>{matches.map((c) => <div key={c.id} className="space-y-1 text-sm"><p>{c.full_name} · {c.customer_code} · {c.primary_mobile}</p><ul>{data.leads.filter((l) => l.customer_id === c.id).map((l) => <li key={l.id}>{l.lead_code} · {label(l.product_interest)} · {label(l.status)}</li>)}</ul>{onSelect && <Button variant="outline" size="sm" onClick={() => onSelect(c)}>Use {c.full_name}</Button>}</div>)}<label className="flex items-start gap-2 text-sm"><Checkbox checked={confirmed} onCheckedChange={(v) => onConfirm(v === true)} />Create or save a separate customer with this mobile deliberately</label></div>;
}
const message = (e: unknown) => e instanceof Error ? e.message : "Could not save. Please try again.";
function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["business-activity"] });
}
export function CustomerEditor({ data, customer, onClose }: { data: BusinessData; customer?: Customer; onClose: () => void }) {
  const [value, setValue] = useState<CustomerForm>(customer ? { ...blankCustomer, full_name: customer.full_name, primary_mobile: customer.primary_mobile, alternate_mobile: customer.alternate_mobile ?? '', email: customer.email ?? '', city: customer.city ?? '' } : blankCustomer);
  const [error, setError] = useState(''); const save = useServerFn(saveCustomer); const refresh = useRefresh();
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent><DialogHeader><DialogTitle>{customer ? 'Edit customer' : 'New customer'}</DialogTitle><DialogDescription>Customer contact information</DialogDescription></DialogHeader><CustomerFields value={value} change={setValue} /><Duplicates data={data} mobile={value.primary_mobile} {...(customer ? { excludeId: customer.id } : {})} confirmed={value.allow_duplicate} onConfirm={(v) => setValue({ ...value, allow_duplicate: v })} />{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button onClick={async () => { try { const parsed = customerInput.safeParse({ ...value, ...(customer ? { id: customer.id } : {}) }); if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Check customer details'); return; } await save({ data: parsed.data }); await refresh(); onClose(); } catch (e) { setError(message(e)); } }}>Save customer</Button></DialogContent></Dialog>;
}
type LeadForm = { product_interest: typeof PRODUCTS[number]; status: typeof STATUSES[number]; owner_id: string; lead_source: string; next_follow_up: string; notes: string };
export function LeadEditor({ data, customer, lead, onClose, onCreated }: { data: BusinessData; customer?: Customer; lead?: Lead; onClose: () => void; onCreated?: (id: string) => void }) {
  const { user } = useAuth();
  const [mode, setMode] = useState<'existing' | 'new'>('existing'); const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(customer?.id ?? lead?.customer_id ?? '');
  const [newCustomer, setNewCustomer] = useState(blankCustomer);
  const [f, setF] = useState<LeadForm>({ product_interest: lead && PRODUCTS.includes(lead.product_interest as typeof PRODUCTS[number]) ? lead.product_interest as typeof PRODUCTS[number] : 'LIFE_INSURANCE', status: lead ? lead.status as typeof STATUSES[number] : 'NEW', owner_id: lead?.owner_id ?? user?.id ?? '', lead_source: lead?.lead_source ?? '', next_follow_up: lead?.next_follow_up ?? '', notes: lead?.notes ?? '' });
  const [error, setError] = useState(''); const create = useServerFn(createLead); const edit = useServerFn(editLead); const refresh = useRefresh();
  const picked = data.customers.find((c) => c.id === selected);
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{lead ? 'Edit lead' : 'Create new lead'}</DialogTitle><DialogDescription>{lead?.lead_code ?? 'Customer and lead details'}</DialogDescription></DialogHeader>
    {!lead && !customer && <div className="flex flex-wrap gap-2"><Button variant={mode === 'existing' ? 'default' : 'outline'} onClick={() => setMode('existing')}>Existing customer</Button><Button variant={mode === 'new' ? 'default' : 'outline'} onClick={() => { setMode('new'); setSelected(''); }}>New customer</Button></div>}
    {mode === 'new' && !lead && !customer ? <><CustomerFields value={newCustomer} change={setNewCustomer} /><Duplicates data={data} mobile={newCustomer.primary_mobile} confirmed={newCustomer.allow_duplicate} onConfirm={(v) => setNewCustomer({ ...newCustomer, allow_duplicate: v })} onSelect={(c) => { setSelected(c.id); setMode('existing'); }} /></> : <div className="space-y-3">{!lead && !customer && <><Field title="Search customers">{(id) => <Input id={id} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, mobile or Customer ID" />}</Field><div className="max-h-40 space-y-1 overflow-y-auto">{data.customers.filter((c) => customerMatches(c, search)).map((c) => <Button key={c.id} variant={selected === c.id ? 'secondary' : 'ghost'} className="w-full justify-start text-left" onClick={() => setSelected(c.id)}>{c.full_name} · {c.primary_mobile} · {c.customer_code}</Button>)}{!data.customers.some((c) => customerMatches(c, search)) && <p className="text-sm text-muted-foreground">No visible customers match.</p>}</div></>}{picked && <div className="border-l-2 border-primary pl-3 text-sm"><p className="font-semibold">{picked.full_name} · {picked.customer_code}</p><p>{picked.primary_mobile}{picked.email ? ` · ${picked.email}` : ''}{picked.city ? ` · ${picked.city}` : ''}</p></div>}</div>}
    <div className="grid gap-3 sm:grid-cols-2"><Field title="Product interest">{(id) => <select id={id} className={selectClass} value={f.product_interest} onChange={(e) => setF({ ...f, product_interest: e.target.value as LeadForm['product_interest'] })}>{PRODUCTS.map((v) => <option key={v} value={v}>{label(v)}</option>)}</select>}</Field><Field title="Status">{(id) => <select id={id} className={selectClass} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as LeadForm['status'] })}>{STATUSES.map((v) => <option key={v} value={v}>{label(v)}</option>)}</select>}</Field><Field title="Lead owner">{(id) => <select id={id} className={selectClass} value={f.owner_id} onChange={(e) => setF({ ...f, owner_id: e.target.value })}>{data.people.filter((p) => p.assignable || p.id === lead?.owner_id).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>}</Field><Field title="Lead source / referral">{(id) => <Input id={id} value={f.lead_source} maxLength={200} onChange={(e) => setF({ ...f, lead_source: e.target.value })} />}</Field><Field title="Next follow-up">{(id) => <Input id={id} type="date" value={f.next_follow_up} onChange={(e) => setF({ ...f, next_follow_up: e.target.value })} />}</Field></div><Field title="Notes">{(id) => <Textarea id={id} value={f.notes} maxLength={5000} onChange={(e) => setF({ ...f, notes: e.target.value })} />}</Field>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button onClick={async () => { try { let id: string; if (lead) { id = await edit({ data: { id: lead.id, ...f } }); } else { const parsed = leadInput.safeParse({ ...f, ...(mode === 'new' ? { customer: newCustomer } : { customer_id: selected }) }); if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Choose a customer and complete the details'); return; } id = await create({ data: parsed.data }); } await refresh(); onClose(); onCreated?.(id); } catch (e) { setError(message(e)); } }}>{lead ? 'Save lead' : 'Create lead'}</Button>
  </DialogContent></Dialog>;
}
export function ActivityEditor({ leadId, activity, onClose }: { leadId: string; activity?: Activity; onClose: () => void }) {
  const [type, setType] = useState<typeof INTERACTIONS[number]>(activity?.interaction_type as typeof INTERACTIONS[number] ?? 'CALL');
  const [summary, setSummary] = useState(activity?.summary ?? ''); const [error, setError] = useState('');
  const save = useServerFn(saveActivity); const refresh = useRefresh();
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent><DialogHeader><DialogTitle>{activity ? 'Edit interaction' : 'Record interaction'}</DialogTitle><DialogDescription>Lead interaction details</DialogDescription></DialogHeader><Field title="Interaction type">{(id) => <select id={id} className={selectClass} value={type} onChange={(e) => setType(e.target.value as typeof type)}>{INTERACTIONS.map((v) => <option key={v} value={v}>{label(v)}</option>)}</select>}</Field><Field title="Details">{(id) => <Textarea id={id} value={summary} maxLength={5000} onChange={(e) => setSummary(e.target.value)} />}</Field>{error && <p role="alert" className="text-destructive">{error}</p>}<Button disabled={!summary.trim()} onClick={async () => { try { await save({ data: { lead_id: leadId, interaction_type: type, summary, ...(activity ? { id: activity.id } : {}) } }); await refresh(); onClose(); } catch (e) { setError(message(e)); } }}>Save interaction</Button></DialogContent></Dialog>;
}
export function DeleteRecord({ table, id, onDone }: { table: 'customers' | 'leads' | 'lead_activities'; id: string; onDone?: () => void }) {
  const remove = useServerFn(deleteBusinessRecord); const refresh = useRefresh();
  return <ConfirmDelete what={table === 'lead_activities' ? 'interaction' : table === 'leads' ? 'lead' : 'customer'} label="Delete" onConfirm={async () => { try { await remove({ data: { table, id } }); await refresh(); onDone?.(); } catch (e) { toast.error(message(e)); } }} />;
}