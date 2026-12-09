import { useState } from "react";
import { useUserRoles, orderUsers, ROLE_NAMES } from "@/lib/user-order";
import { useAuth } from "@/lib/auth";
import { BulkImport } from "@/components/BulkImport";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Plus, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { HelpLink } from "@/components/help/HelpUI";
import { PageHeader, Empty, AccessDenied, StatCard, StatusPill, RequireModule } from "@/components/AppShell";
import { businessQuery, type BusinessData } from "@/lib/business.queries";
import { byInteraction, customerMatches, customerSummary, followUpState, interactionLabel, interactionTime, isClosed, label, leadProductLabel, lostReasonLabel, overdue, rupees, sourceLabel, OUTCOME_LABELS, STATUSES, type Lead, type Activity, type CustomerHistory } from "@/lib/business";
import { formatDate, todayISO } from "@/lib/format";
import { CustomerEditor, LeadEditor, ActivityEditor, DeleteRecord, useRefresh } from "./Editors";
import { FollowUpPanel, FollowUpDialog, ReassignDialog, LeadHistoryList } from "./LeadWorkflow";

export function BusinessError() { const router = useRouter(); return <div role="alert" className="space-y-3"><p>Could not load customer and lead records.</p><Button onClick={() => router.invalidate()}>Try again</Button></div>; }
export function BusinessMissing() { return <Empty>Record not found or not available to your account.</Empty>; }
export function CustomersView({ search, setSearch }: { search: string; setSearch: (value: string) => void }) {
  const { data } = useSuspenseQuery(businessQuery()); const [create, setCreate] = useState(false); const [lead, setLead] = useState(false); const navigate = useNavigate(); const isAdmin = useAuth().hasRole('admin');
  if (!data.allowed) return <AccessDenied />;
  return <RequireModule module="customers"><PageHeader title="Customers" action={<>{isAdmin && <CustomerImport />}{data.customerCreate && <><Button variant="outline" onClick={() => setCreate(true)}><Plus />New customer</Button><Button onClick={() => setLead(true)}><Plus />New lead</Button></>}</>} /><div className="mb-4 max-w-md"><Input aria-label="Search customers" placeholder="Search name, mobile or Customer ID" value={search} onChange={(e) => setSearch(e.target.value)} /></div><Table><TableHeader><TableRow>{['Customer','Customer ID','Primary mobile','Leads','Active leads','Last interaction','City'].map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{data.customers.filter((c) => customerMatches(c, search)).map((c) => { const summary = customerSummary(c.id, data.leads, data.activities); return <TableRow key={c.id}><TableCell><Link className="font-semibold text-primary hover:underline" to="/customers/$customerId" params={{ customerId: c.id }}>{c.full_name}</Link></TableCell><TableCell>{c.customer_code}</TableCell><TableCell>{c.primary_mobile}</TableCell><TableCell>{summary.total}</TableCell><TableCell>{summary.active}</TableCell><TableCell>{summary.lastInteraction ? formatDate(summary.lastInteraction) : '—'}</TableCell><TableCell>{c.city ?? '—'}</TableCell></TableRow>; })}</TableBody></Table>{!data.customers.some((c) => customerMatches(c, search)) && <Empty>{search ? 'No customers match your search.' : 'No customers yet.'}</Empty>}{create && <CustomerEditor data={data} onClose={() => setCreate(false)} onSaved={(id) => navigate({ to: "/customers/$customerId", params: { customerId: id } })} />}{lead && <LeadEditor data={data} onClose={() => setLead(false)} onCreated={(id) => navigate({ to: '/leads/$leadId', params: { leadId: id } })} />}</RequireModule>;
}
function LeadTable({ leads, data }: { leads: Lead[]; data: BusinessData }) {
  const person = (id: string | null) => id ? data.people.find((p) => p.id === id)?.full_name ?? 'Unavailable' : '—';
  const category = (l: Lead) => data.catalog.categories.find((c) => c.id === l.category_id)?.name ?? label(l.product_interest);
  const company = (l: Lead) => l.partner_company_id ? data.catalog.companies.find((c) => c.id === l.partner_company_id)?.name ?? 'Unavailable' : 'Not decided';
  const product = (l: Lead) => l.product_id ? data.catalog.products.find((p) => p.id === l.product_id)?.name ?? 'Unavailable' : 'Not decided';
  const customer = (l: Lead) => data.customers.find((c) => c.id === l.customer_id)?.full_name ?? 'Customer unavailable';
  const followUp = (l: Lead) => {
    const state = followUpState(l, todayISO());
    return <span className={state === 'overdue' ? 'font-semibold text-destructive' : state === 'today' ? 'font-semibold' : ''}>{l.next_follow_up && state !== 'closed' ? formatDate(l.next_follow_up) : '—'}{state === 'overdue' ? ' · Overdue' : state === 'today' ? ' · Due today' : ''}</span>;
  };
  return <>
    <div className="space-y-3 md:hidden">{leads.map((l) => <article key={l.id} className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3"><div><Link className="font-semibold text-primary hover:underline" to="/leads/$leadId" params={{ leadId: l.id }}>{l.lead_code}</Link><p className="text-sm">{customer(l)}</p></div><StatusPill status={l.status} /></div>
      <dl className="grid grid-cols-2 gap-3 text-sm">{[['Category', category(l)], ['Company', company(l)], ['Product', product(l)], ['Expected amount', rupees(l.expected_amount)], ['Created by', person(l.created_by)], ['Owner', person(l.owner_id)], ['Source', sourceLabel(data.catalog, l.lead_source)], ['Next follow-up', l.next_follow_up && !isClosed(l) ? formatDate(l.next_follow_up) : '—']].map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>)}</dl>
    </article>)}</div>
    <div className="hidden overflow-x-auto md:block"><Table><TableHeader><TableRow>{['Lead ID','Customer','Stage','Category','Company','Product','Expected amount','Created by','Owner','Source','Next action','Next follow-up'].map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{leads.map((l) => <TableRow key={l.id}>
      <TableCell><Link className="font-semibold text-primary hover:underline" to="/leads/$leadId" params={{ leadId: l.id }}>{l.lead_code}</Link></TableCell>
      <TableCell>{data.customersView ? <Link className="text-primary hover:underline" to="/customers/$customerId" params={{ customerId: l.customer_id }}>{customer(l)}</Link> : customer(l)}</TableCell>
      <TableCell><StatusPill status={l.status} /></TableCell><TableCell>{category(l)}</TableCell><TableCell>{company(l)}</TableCell><TableCell>{product(l)}</TableCell>
      <TableCell>{rupees(l.expected_amount)}</TableCell><TableCell>{person(l.created_by)}</TableCell><TableCell>{person(l.owner_id)}</TableCell>
      <TableCell>{[l.lead_source ? sourceLabel(data.catalog, l.lead_source) : '', person(l.referral_id) !== '—' ? person(l.referral_id) : ''].filter(Boolean).join(' · ') || '—'}</TableCell>
      <TableCell className="max-w-56 break-words">{isClosed(l) ? '—' : l.next_action || '—'}</TableCell><TableCell>{followUp(l)}</TableCell>
    </TableRow>)}</TableBody></Table></div>
    {!leads.length && <Empty>No leads for these filters.</Empty>}
  </>;
}
export type DueFilter = '' | 'overdue' | 'today' | 'upcoming' | 'unscheduled';
export type LeadFilters = { q: string; status: string; due: DueFilter; owner: string; category: string; company: string; product: string; source: string };
export function LeadsView({ search, status, due, owner, category, company, product, source, change }: { search: string; status: string; due: DueFilter; owner: string; category: string; company: string; product: string; source: string; change: (next: LeadFilters) => void }) {
  const { data } = useSuspenseQuery(businessQuery()); const [create, setCreate] = useState(false); const navigate = useNavigate(); const roles = useUserRoles().data ?? {};
  if (!data.allowed) return <AccessDenied />;
  const today = todayISO(); const current: LeadFilters = { q: search, status, due, owner, category, company, product, source };
  const ownerId = owner === 'me' ? data.userId : owner;
  const assignedTo = (l: { id: string; owner_id: string }, uid: string) => l.owner_id === uid || data.assignees.some((a) => a.lead_id === l.id && a.user_id === uid);
  const leads = data.leads.filter((l) => (!status || l.status === status) && (!category || l.category_id === category) && (!company || (company === 'undecided' ? !l.partner_company_id : l.partner_company_id === company)) && (!product || (product === 'undecided' ? !l.product_id : l.product_id === product)) && (!source || l.lead_source === source) && (!due || followUpState(l, today) === due) && (!ownerId || assignedTo(l, ownerId)) && (!search || l.lead_code.toLowerCase().includes(search.toLowerCase()) || !!data.customers.find((c) => c.id === l.customer_id && customerMatches(c, search))))
    .sort((a, b) => due ? (a.next_follow_up ?? '9999').localeCompare(b.next_follow_up ?? '9999') : 0);
  const mine = data.leads.filter((l) => assignedTo(l, data.userId));
  const count = (state: DueFilter) => mine.filter((l) => followUpState(l, today) === state).length;
  const owners = orderUsers(data.people.filter((p) => p.id !== data.userId && data.leads.some((l) => assignedTo(l, p.id))), roles, (p) => p.id, (p) => p.full_name);
  return <RequireModule module="leads"><PageHeader title="Leads" action={data.create && <Button onClick={() => setCreate(true)}><Plus />New lead</Button>} /><HelpLink guideIds={["add-lead", "cm-company-leads"]} />
    <h2 className="mb-2 text-sm font-semibold text-muted-foreground">My follow-ups</h2>
    <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{([['overdue','Overdue'],['unscheduled','Pending: no follow-up date'],['today','Due today'],['upcoming','Upcoming']] as const).map(([key, title]) => <button key={key} type="button" className="text-left" aria-pressed={due === key && owner === 'me'} onClick={() => change({ ...current, due: due === key && owner === 'me' ? '' : key, owner: 'me' })}><StatCard label={title} value={count(key)} hint={due === key && owner === 'me' ? 'Showing these leads' : 'Show my leads'} /></button>)}</div>
    <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Input aria-label="Search leads" value={search} onChange={(e) => change({ ...current, q: e.target.value })} placeholder="Customer, mobile or Lead ID" />
      <select aria-label="Lead stage" className="min-h-11 rounded-md border border-input bg-background px-3 text-sm" value={status} onChange={(e) => change({ ...current, status: e.target.value })}><option value="">All stages</option>{STATUSES.map((s) => <option value={s} key={s}>{label(s)}</option>)}</select>
      <select aria-label="Category filter" className="min-h-11 rounded-md border border-input bg-background px-3 text-sm" value={category} onChange={(e) => change({ ...current, category: e.target.value, company: '', product: '' })}><option value="">All categories</option>{data.catalog.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select aria-label="Partner company filter" className="min-h-11 rounded-md border border-input bg-background px-3 text-sm" value={company} onChange={(e) => change({ ...current, company: e.target.value, product: '' })}><option value="">All companies</option><option value="undecided">Company not decided</option>{data.catalog.companies.filter((c) => !category || data.catalog.offers.some((o) => o.company_id === c.id && o.category_id === category)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select aria-label="Product filter" className="min-h-11 rounded-md border border-input bg-background px-3 text-sm" value={product} onChange={(e) => change({ ...current, product: e.target.value })}><option value="">All products</option><option value="undecided">Product not decided</option>{data.catalog.products.filter((p) => (!category || p.category_id === category) && (!company || company === 'undecided' || p.company_id === company)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <select aria-label="Lead source filter" className="min-h-11 rounded-md border border-input bg-background px-3 text-sm" value={source} onChange={(e) => change({ ...current, source: e.target.value })}><option value="">All sources</option>{data.catalog.sources.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}</select>
      <select aria-label="Follow-up" className="min-h-11 rounded-md border border-input bg-background px-3 text-sm" value={due} onChange={(e) => change({ ...current, due: e.target.value as DueFilter })}><option value="">All follow-ups</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="upcoming">Upcoming</option><option value="unscheduled">Pending: no follow-up date</option></select>
      <select aria-label="Assigned user" className="min-h-11 rounded-md border border-input bg-background px-3 text-sm" value={owner} onChange={(e) => change({ ...current, owner: e.target.value })}><option value="">All visible users</option><option value="me">Assigned to me</option>{owners.map((p) => <option key={p.id} value={p.id}>{p.full_name}{roles[p.id] ? ` · ${ROLE_NAMES[roles[p.id]!]}` : ''}</option>)}</select></div>
    <LeadTable leads={leads} data={data} />{create && <LeadEditor data={data} onClose={() => setCreate(false)} onCreated={(id) => navigate({ to: '/leads/$leadId', params: { leadId: id } })} />}</RequireModule>;
}
function Timeline({ activities, data, lead }: { activities: Activity[]; data: BusinessData; lead?: Lead }) {
  const [edit, setEdit] = useState<Activity | null>(null);
  return <><ol className="divide-y divide-border">{activities.map((a) => <li key={a.id} className="space-y-2 py-4"><div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">{interactionLabel(a.interaction_type)}</span><time className="text-muted-foreground">{new Date(interactionTime(a)).toLocaleString('en-IN')}</time><span className="text-muted-foreground">{data.people.find((p) => p.id === a.created_by)?.full_name ?? 'Employee unavailable'}</span><Link className="text-primary hover:underline" to="/leads/$leadId" params={{ leadId: a.lead_id }}>{data.leads.find((l) => l.id === a.lead_id)?.lead_code ?? 'Lead'}</Link>{a.outcome && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{OUTCOME_LABELS[a.outcome as keyof typeof OUTCOME_LABELS] ?? label(a.outcome)}</span>}</div><p className="whitespace-pre-wrap break-words text-sm">{a.summary}</p>{(a.next_action || a.next_follow_up) && <p className="break-words text-sm text-muted-foreground">Next: {[a.next_action, a.next_follow_up && formatDate(a.next_follow_up)].filter(Boolean).join(' · ')}</p>}{a.closing_notes && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">Closing notes: {a.closing_notes}</p>}{lead && <div className="flex gap-2">{data.access[lead.id]?.edit && <Button variant="outline" size="sm" onClick={() => setEdit(a)}>Edit interaction</Button>}{data.access[lead.id]?.delete && <DeleteRecord table="lead_activities" id={a.id} />}</div>}</li>)}</ol>{!activities.length && <Empty>No interactions recorded.</Empty>}{edit && <ActivityEditor activity={edit} onClose={() => setEdit(null)} />}</>;
}
const CUSTOMER_HISTORY_LABELS: Record<string, string> = {
  id: "Customer record ID", customer_code: "Customer ID", full_name: "Full name",
  primary_mobile: "Primary mobile", alternate_mobile: "Alternate mobile", email: "Email",
  city: "City", created_by: "Created by user ID", created_at: "Created",
};
function historyValues(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function historyValue(key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "created_at" && typeof value === "string") return new Date(value).toLocaleString("en-IN");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
function CustomerHistoryList({ history }: { history: CustomerHistory[] }) {
  return <section className="mt-8"><h2 className="text-lg font-semibold">Customer history</h2><p className="text-sm text-muted-foreground">Read-only old and new values. Changes are recorded automatically from now on.</p>
    {!history.length ? <Empty>No customer changes recorded yet.</Empty> : <ol className="divide-y divide-border">{history.map((h) => {
      const oldValues = historyValues(h.old_values); const newValues = historyValues(h.new_values);
      const keys = [...new Set([...Object.keys(oldValues), ...Object.keys(newValues)])].filter((key) => key !== "primary_mobile_normalized");
      return <li key={h.id} className="py-4"><div className="flex flex-wrap gap-2 text-sm"><span className="font-semibold">{h.action === "INSERT" ? "Customer created" : h.action === "DELETE" ? "Customer deleted" : "Customer updated"}</span><time className="text-muted-foreground">{new Date(h.changed_at).toLocaleString("en-IN")}</time><span className="text-muted-foreground">by {h.actor_name ?? (h.actor_id ? "User unavailable" : "System")}</span></div>
        <div className="mt-3 space-y-2">{keys.map((key) => <div key={key} className="grid gap-1 rounded-md bg-muted/40 p-3 text-sm sm:grid-cols-[minmax(8rem,0.7fr)_1fr_1fr]"><span className="font-medium">{CUSTOMER_HISTORY_LABELS[key] ?? label(key)}</span><span className="break-words"><span className="text-muted-foreground">Old: </span>{historyValue(key, oldValues[key])}</span><span className="break-words"><span className="text-muted-foreground">New: </span>{historyValue(key, newValues[key])}</span></div>)}</div>
      </li>;
    })}</ol>}
  </section>;
}
export function CustomerView({ id }: { id: string }) {
  const { data } = useSuspenseQuery(businessQuery()); const [edit, setEdit] = useState(false); const [create, setCreate] = useState(false); const navigate = useNavigate();
  if (!data.allowed) return <AccessDenied />; const c = data.customers.find((c) => c.id === id); if (!c) return <BusinessMissing />;
  const summary = customerSummary(id, data.leads, data.activities);
  return <RequireModule module="customers"><Button asChild variant="link" className="mb-3 px-0"><Link to="/customers"><ArrowLeft />Customers</Link></Button><PageHeader title={c.full_name} description={c.customer_code} action={<>{data.access[id]?.edit && <Button variant="outline" onClick={() => setEdit(true)}>Edit customer</Button>}{data.access[id]?.delete && <DeleteRecord table="customers" id={id} onDone={() => navigate({ to: '/customers' })} />}</>} /><dl className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[['Primary mobile',c.primary_mobile],['Alternate mobile',c.alternate_mobile],['Email',c.email],['City',c.city],['Created by',data.people.find((p) => p.id === c.created_by)?.full_name],['Created',formatDate(c.created_at)],['Updated',formatDate(c.updated_at)]].map(([k,v]) => <div key={k}><dt className="text-xs uppercase text-muted-foreground">{k}</dt><dd className="break-words text-sm">{v || '—'}</dd></div>)}</dl><div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><StatCard label="Total leads" value={summary.total} /><StatCard label="Active leads" value={summary.active} /><StatCard label="Converted leads" value={summary.converted} /><StatCard label="Last interaction" value={summary.lastInteraction ? formatDate(summary.lastInteraction) : '—'} /></div><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Associated leads</h2>{data.create && <Button onClick={() => setCreate(true)}><Plus />Create New Lead for This Customer</Button>}</div><LeadTable leads={data.leads.filter((l) => l.customer_id === id)} data={data} /><section className="mt-8"><h2 className="text-lg font-semibold">Customer interaction timeline</h2><Timeline activities={summary.timeline} data={data} /></section>{data.canViewCustomerHistory && <CustomerHistoryList history={data.customerHistory.filter((h) => h.customer_id === id)} />}{edit && <CustomerEditor data={data} customer={c} onClose={() => setEdit(false)} />}{create && <LeadEditor data={data} customer={c} onClose={() => setCreate(false)} onCreated={(leadId) => navigate({ to: '/leads/$leadId', params: { leadId } })} />}</RequireModule>;
}
export function LeadView({ id }: { id: string }) {
  const { data } = useSuspenseQuery(businessQuery()); const [edit, setEdit] = useState(false); const [record, setRecord] = useState(false); const [assign, setAssign] = useState(false); const navigate = useNavigate();
  if (!data.allowed) return <AccessDenied />; const lead = data.leads.find((l) => l.id === id); if (!lead) return <BusinessMissing />;
  const customer = data.customers.find((c) => c.id === lead.customer_id);
  const activities = [...new Map(data.activities.filter((a) => a.lead_id === id).map((a) => [a.id,a])).values()].sort(byInteraction);
  const history = data.history.filter((h) => h.lead_id === id);
  const name = (pid: string | null) => pid ? data.people.find((p) => p.id === pid)?.full_name ?? 'Employee unavailable' : null;
  const access = data.access[id];
  return <RequireModule module="leads"><Button asChild variant="link" className="mb-3 px-0"><Link to="/leads"><ArrowLeft />Leads</Link></Button><PageHeader title={lead.lead_code} description={leadProductLabel(data.catalog, lead)} action={<>{access?.edit && <Button variant="outline" onClick={() => setEdit(true)}>Edit lead</Button>}{access?.assign && isClosed(lead) && <Button variant="outline" onClick={() => setAssign(true)}>Reassign lead</Button>}{access?.delete && <DeleteRecord table="leads" id={id} onDone={() => navigate({ to: '/leads' })} />}</>} />
    <FollowUpPanel lead={lead} data={data} />
    {customer && <div className="mb-6 border-l-2 border-primary pl-3">{data.customersView ? <Link className="font-semibold text-primary hover:underline" to="/customers/$customerId" params={{ customerId: customer.id }}>{customer.full_name} · {customer.customer_code}</Link> : <p className="font-semibold">{customer.full_name}</p>}<p className="text-sm">{customer.primary_mobile}{customer.alternate_mobile ? ` · ${customer.alternate_mobile}` : ''}{customer.city ? ` · ${customer.city}` : ''}{customer.email ? ` · ${customer.email}` : ''}</p></div>}
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><div><dt className="text-xs uppercase text-muted-foreground">Status</dt><dd><StatusPill status={lead.status} /></dd></div>{[['Owner',name(lead.owner_id)],['Assigned users',data.assignees.filter((a) => a.lead_id === lead.id).map((a) => name(a.user_id)).join(', ') || null],['Assigned by',name(lead.assigned_by)],['Assigned on',lead.assigned_at ? formatDate(lead.assigned_at) : null],['Previous owner',name(lead.previous_owner_id)],['Next action',isClosed(lead) ? null : lead.next_action],['Next follow-up',lead.next_follow_up && !isClosed(lead) ? `${formatDate(lead.next_follow_up)}${overdue(lead,todayISO()) ? ' · Overdue' : ''}` : null],['Lead source',sourceLabel(data.catalog, lead.lead_source)],['Expected amount',rupees(lead.expected_amount)],['Requirement',lead.requirement],['Converted amount',rupees(lead.converted_amount)],['Converted date',lead.converted_date ? formatDate(lead.converted_date) : null],['Lost reason',lostReasonLabel(data.catalog, lead.lost_reason)],['Lost reason note',lead.lost_reason_note],['Referred by',name(lead.referral_id)],['Created by',name(lead.created_by)],['Created',formatDate(lead.created_at)],['Updated',formatDate(lead.updated_at)]].map(([k,v]) => <div key={k}><dt className="text-xs uppercase text-muted-foreground">{k}</dt><dd className="break-words text-sm">{v || '—'}</dd></div>)}</dl>
    {lead.notes && <section className="mt-6"><h2 className="font-semibold">Notes</h2><p className="mt-2 whitespace-pre-wrap break-words text-sm">{lead.notes}</p></section>}
    <section className="mt-8"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Lead interactions</h2>{access?.followUp && !isClosed(lead) && <Button onClick={() => setRecord(true)}><Plus />Record follow-up</Button>}</div><Timeline activities={activities} data={data} lead={lead} /></section>
    <section className="mt-8"><h2 className="text-lg font-semibold">Lead history</h2><p className="text-sm text-muted-foreground">Assignments, rescheduling and status changes are recorded automatically.</p><LeadHistoryList history={history} data={data} /></section>
    {edit && <LeadEditor data={data} lead={lead} onClose={() => setEdit(false)} />}{record && <FollowUpDialog lead={lead} data={data} outcome="FOLLOW_UP" closeAllowed={!data.companyManager} onClose={() => setRecord(false)} />}{assign && <ReassignDialog lead={lead} data={data} onClose={() => setAssign(false)} />}</RequireModule>;
}

function CustomerImport() { const refresh = useRefresh(); return <BulkImport kind="customers" onDone={() => { void refresh(); }} />; }
