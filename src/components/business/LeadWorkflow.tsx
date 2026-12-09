import { useState } from "react";
import { useUserRoles, orderUsers, ROLE_NAMES } from "@/lib/user-order";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CalendarClock, CheckCircle2, PhoneCall, UserRoundCog, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { StatusPill } from "@/components/AppShell";
import { recordFollowUp, rescheduleFollowUp, reassignLead } from "@/lib/business.functions";
import type { BusinessData } from "@/lib/business.queries";
import { companiesFor, daysBetween, followUpState, interactionLabel, label, recordFollowUpInput, rescheduleInput, INTERACTIONS, OPEN_STATUSES, OUTCOMES, OUTCOME_LABELS, type Lead, type LeadHistory } from "@/lib/business";
import { formatDate, todayISO } from "@/lib/format";
import { Field, message, selectClass, useRefresh } from "./Editors";

type Outcome = typeof OUTCOMES[number];
type Person = BusinessData["people"][number];
const personName = (data: BusinessData, id: string | null | undefined) => (id && data.people.find((p) => p.id === id)?.full_name) || (id ? "Employee unavailable" : "—");
const localNow = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

/** Shown on every open lead: the overdue state is unmissable, and nothing changes until an action is saved. */
export function FollowUpPanel({ lead, data }: { lead: Lead; data: BusinessData }) {
  const [dialog, setDialog] = useState<null | { kind: "record"; outcome: Outcome } | { kind: "reschedule" } | { kind: "assign" }>(null);
  const today = todayISO(); const state = followUpState(lead, today);
  const access = data.access[lead.id];
  const customer = data.customers.find((c) => c.id === lead.customer_id);
  if (state === "closed") return null;
  const isOverdue = state === "overdue";
  const tone = isOverdue ? "border-destructive bg-destructive/10" : state === "today" ? "border-warning bg-warning/10" : "border-primary bg-primary/5";
  const title = isOverdue ? `Follow-up overdue by ${daysBetween(lead.next_follow_up!, today)} day(s) — action required`
    : state === "today" ? "Follow-up due today" : state === "upcoming" ? "Upcoming follow-up" : "No follow-up scheduled — schedule the next step";
  const canAct = !!access?.followUp; const canReschedule = !!access?.edit; const canAssign = !!access?.assign;
  return <section role={isOverdue ? "alert" : "region"} aria-label="Follow-up" className={`mb-6 space-y-4 rounded-xl border-l-4 p-4 ${tone}`}>
    <div className="flex items-start gap-2">{isOverdue ? <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" /> : <CalendarClock className="mt-0.5 size-5 shrink-0" />}<div><h2 className="font-semibold">{title}</h2>{isOverdue && <p className="text-sm">Contact the customer and record the result, or reschedule if the follow-up must move. Opening this lead does not change it.</p>}</div></div>
    <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {([["Lead ID", lead.lead_code], ["Customer", customer?.full_name ?? "Customer unavailable"], [isOverdue ? "Previous follow-up date" : "Follow-up date", lead.next_follow_up ? formatDate(lead.next_follow_up) : "Not scheduled"], ["Lead owner", personName(data, lead.owner_id)], [isOverdue ? "Previous next action" : "Next action", lead.next_action || "Not recorded"]] as const).map(([k, v]) => <div key={k}><dt className="text-xs uppercase text-muted-foreground">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}
      <div><dt className="text-xs uppercase text-muted-foreground">Current status</dt><dd><StatusPill status={lead.status} /></dd></div>
    </dl>
    {canAct || canReschedule || canAssign ? <div className="flex flex-wrap gap-2">
      {canAct && <Button onClick={() => setDialog({ kind: "record", outcome: "FOLLOW_UP" })}><PhoneCall />Record follow-up</Button>}
      {canReschedule && <Button variant="outline" onClick={() => setDialog({ kind: "reschedule" })}><CalendarClock />{lead.next_follow_up ? "Reschedule follow-up" : "Schedule follow-up"}</Button>}
      {canAct && !data.companyManager && <Button variant="outline" onClick={() => setDialog({ kind: "record", outcome: "CONVERTED" })}><CheckCircle2 />Mark as converted</Button>}
      {canAct && !data.companyManager && <Button variant="outline" onClick={() => setDialog({ kind: "record", outcome: "LOST" })}><XCircle />Mark as lost</Button>}
      {canAssign && <Button variant="outline" onClick={() => setDialog({ kind: "assign" })}><UserRoundCog />Reassign lead</Button>}
    </div> : <p className="text-sm text-muted-foreground">You can view this lead and its history, but your role cannot update follow-ups. Ask your manager or administrator.</p>}
    {canReschedule && !canAct && <p className="text-xs text-muted-foreground">Recording interactions needs Business Activity Create and Edit permission.</p>}
    {dialog?.kind === "record" && <FollowUpDialog lead={lead} data={data} outcome={dialog.outcome} closeAllowed={!data.companyManager} onClose={() => setDialog(null)} />}
    {dialog?.kind === "reschedule" && <RescheduleDialog lead={lead} onClose={() => setDialog(null)} />}
    {dialog?.kind === "assign" && <ReassignDialog lead={lead} data={data} onClose={() => setDialog(null)} />}
  </section>;
}

export function FollowUpDialog({ lead, data, outcome: initial, onClose, closeAllowed = true }: { lead: Lead; data: BusinessData; outcome: Outcome; onClose: () => void; closeAllowed?: boolean }) {
  const [f, setF] = useState({
    interaction_type: "CALL" as typeof INTERACTIONS[number], interaction_at: localNow(), outcome: initial,
    summary: "", next_action: "", next_follow_up: "", closing_notes: "",
    partner_company_id: lead.partner_company_id ?? "", converted_amount: "", converted_date: todayISO(),
    lost_reason: "", lost_reason_note: "",
  });
  const [error, setError] = useState(""); const save = useServerFn(recordFollowUp); const refresh = useRefresh();
  const open = f.outcome !== "CONVERTED" && f.outcome !== "LOST";
  const stages = closeAllowed ? OUTCOMES : OPEN_STATUSES;
  const category = data.catalog.categories.find((c) => c.id === lead.category_id)?.name ?? "Category unavailable";
  return <Dialog open onOpenChange={(value) => !value && onClose()}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{initial === "CONVERTED" ? "Mark as converted" : initial === "LOST" ? "Mark as lost" : "Record follow-up"}</DialogTitle><DialogDescription>{lead.lead_code} · saves one interaction and updates the lead together</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field title="Interaction type *">{(id) => <select id={id} className={selectClass} value={f.interaction_type} onChange={(e) => setF({ ...f, interaction_type: e.target.value as typeof f.interaction_type })}>{INTERACTIONS.map((v) => <option key={v} value={v}>{interactionLabel(v)}</option>)}</select>}</Field>
      <Field title="Interaction date and time *">{(id) => <Input id={id} type="datetime-local" max={localNow()} value={f.interaction_at} onChange={(e) => setF({ ...f, interaction_at: e.target.value })} />}</Field>
    </div>
    <Field title="Lead stage after this follow-up *">{(id) => <select id={id} className={selectClass} value={f.outcome} onChange={(e) => setF({ ...f, outcome: e.target.value as Outcome })}>{stages.map((stage) => <option key={stage} value={stage}>{OUTCOME_LABELS[stage]}</option>)}</select>}</Field>
    <Field title="Interaction notes *">{(id) => <Textarea id={id} value={f.summary} maxLength={5000} placeholder="What was discussed with the customer?" onChange={(e) => setF({ ...f, summary: e.target.value })} />}</Field>
    {open && <div className="grid gap-3 sm:grid-cols-2">
      <Field title="Next action *">{(id) => <Input id={id} value={f.next_action} maxLength={500} placeholder="e.g. Share policy brochure" onChange={(e) => setF({ ...f, next_action: e.target.value })} />}</Field>
      <Field title="Next follow-up date *">{(id) => <Input id={id} type="date" min={todayISO()} value={f.next_follow_up} onChange={(e) => setF({ ...f, next_follow_up: e.target.value })} />}</Field>
    </div>}
    {f.outcome === "CONVERTED" && <div className="space-y-3 rounded-lg border border-border p-3">
      <p className="text-sm font-semibold">Business details · {category}</p>
      <Field title="Partner company *">{(id) => <select id={id} className={selectClass} value={f.partner_company_id} onChange={(e) => setF({ ...f, partner_company_id: e.target.value })}><option value="">Choose a company</option>{companiesFor(data.catalog, lead.category_id ?? "", lead.partner_company_id ?? "").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field title="Converted amount (₹) *">{(id) => <Input id={id} type="number" min="0.01" step="0.01" inputMode="decimal" value={f.converted_amount} onChange={(e) => setF({ ...f, converted_amount: e.target.value })} />}</Field>
        <Field title="Converted date *">{(id) => <Input id={id} type="date" value={f.converted_date} onChange={(e) => setF({ ...f, converted_date: e.target.value })} />}</Field>
      </div>
      <Field title="Conversion note">{(id) => <Textarea id={id} value={f.closing_notes} maxLength={5000} onChange={(e) => setF({ ...f, closing_notes: e.target.value })} />}</Field>
    </div>}
    {f.outcome === "LOST" && <div className="space-y-3 rounded-lg border border-border p-3">
      <Field title="Lost reason *">{(id) => <select id={id} className={selectClass} value={f.lost_reason} onChange={(e) => setF({ ...f, lost_reason: e.target.value })}><option value="">Choose a reason</option>{data.catalog.lostReasons.filter((r) => r.active).map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}</select>}</Field>
      <Field title="Lost reason note">{(id) => <Textarea id={id} value={f.lost_reason_note} maxLength={5000} onChange={(e) => setF({ ...f, lost_reason_note: e.target.value })} />}</Field>
    </div>}
    {!open && <p className="text-sm text-muted-foreground">The lead will be marked {label(f.outcome)} and removed from active follow-up lists.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button onClick={async () => {
      setError(""); const at = f.interaction_at ? new Date(f.interaction_at) : null;
      const parsed = recordFollowUpInput.safeParse({ ...f, converted_amount: f.converted_amount ? Number(f.converted_amount) : "", lead_id: lead.id, interaction_at: at && !Number.isNaN(at.getTime()) ? at.toISOString() : "" });
      if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Complete the required details"); return; }
      if (open && parsed.data.next_follow_up < todayISO()) { setError("The next follow-up date cannot be in the past."); return; }
      try { await save({ data: parsed.data }); await refresh(); toast.success(open ? `Follow-up recorded · ${label(parsed.data.outcome)}` : `Lead marked ${label(parsed.data.outcome)}`); onClose(); }
      catch (e) { setError(message(e)); await refresh(); }
    }}>Save follow-up</Button>
  </DialogContent></Dialog>;
}

export function RescheduleDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const [f, setF] = useState({ next_follow_up: "", next_action: lead.next_action ?? "", reason: "" });
  const [error, setError] = useState(""); const save = useServerFn(rescheduleFollowUp); const refresh = useRefresh();
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent><DialogHeader><DialogTitle>{lead.next_follow_up ? "Reschedule follow-up" : "Schedule follow-up"}</DialogTitle><DialogDescription>{lead.lead_code}{lead.next_follow_up ? ` · currently ${formatDate(lead.next_follow_up)}` : ""}</DialogDescription></DialogHeader>
    <p className="text-sm text-muted-foreground">This does not record an interaction. If you contacted the customer, use Record follow-up instead.</p>
    <Field title="New follow-up date *">{(id) => <Input id={id} type="date" min={todayISO()} value={f.next_follow_up} onChange={(e) => setF({ ...f, next_follow_up: e.target.value })} />}</Field>
    <Field title="Next action *">{(id) => <Input id={id} value={f.next_action} maxLength={500} onChange={(e) => setF({ ...f, next_action: e.target.value })} />}</Field>
    <Field title="Reason for rescheduling">{(id) => <Textarea id={id} value={f.reason} maxLength={1000} onChange={(e) => setF({ ...f, reason: e.target.value })} />}</Field>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button onClick={async () => {
      setError("");
      const parsed = rescheduleInput.safeParse({ ...f, lead_id: lead.id });
      if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Complete the required details"); return; }
      if (parsed.data.next_follow_up < todayISO()) { setError("The new follow-up date cannot be in the past."); return; }
      try { await save({ data: parsed.data }); await refresh(); toast.success(`Follow-up set for ${formatDate(parsed.data.next_follow_up)}`); onClose(); }
      catch (e) { setError(message(e)); await refresh(); }
    }}>Save new follow-up</Button>
  </DialogContent></Dialog>;
}

const matches = (p: Person, q: string) => !q || [p.full_name, p.employee_code, p.designation, p.department, p.manager_name].some((v) => v?.toLowerCase().includes(q.toLowerCase()));
export function ReassignDialog({ lead, data, onClose }: { lead: Lead; data: BusinessData; onClose: () => void }) {
  const [search, setSearch] = useState(""); const [owner, setOwner] = useState(""); const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false); const [error, setError] = useState("");
  const save = useServerFn(reassignLead); const refresh = useRefresh();
  const roles = useUserRoles().data ?? {};
  const candidates = orderUsers(data.people.filter((p) => p.assignable && p.id !== lead.owner_id), roles, (p) => p.id, (p) => p.full_name);
  const picked = candidates.find((p) => p.id === owner);
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{confirming ? "Confirm reassignment" : "Reassign lead"}</DialogTitle><DialogDescription>{lead.lead_code} · current owner {personName(data, lead.owner_id)}</DialogDescription></DialogHeader>
    {!confirming ? <>
      <Field title="Search eligible employees">{(id) => <Input id={id} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, employee code, designation or team" />}</Field>
      <p className="text-xs text-muted-foreground">Only active employees with Business Activity access inside your company and reporting scope are listed.</p>
      <ul className="max-h-72 space-y-1 overflow-y-auto" aria-label="Eligible employees">{candidates.filter((p) => matches(p, search)).map((p) => <li key={p.id}><button type="button" onClick={() => setOwner(p.id)} aria-pressed={owner === p.id} className={`w-full rounded-md border px-3 py-2 text-left text-sm ${owner === p.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted"}`}><span className="font-semibold">{p.full_name}</span>{roles[p.id] && <span className="ml-2 text-xs text-muted-foreground">{ROLE_NAMES[roles[p.id]!]}</span>}{p.employee_code && <span className="text-muted-foreground"> · {p.employee_code}</span>}<span className="block text-xs text-muted-foreground">{[p.designation, p.department, p.manager_name && `Reports to ${p.manager_name}`].filter(Boolean).join(" · ") || "No team details"}{!p.can_follow_up && " · View only — cannot record follow-ups"}</span></button></li>)}</ul>
      {!candidates.some((p) => matches(p, search)) && <p className="text-sm text-muted-foreground">No eligible employees match.</p>}
      <Field title="Reason or handover note *">{(id) => <Textarea id={id} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />}</Field>
      <Button disabled={!picked || !reason.trim()} onClick={() => setConfirming(true)}>Continue</Button>
    </> : picked && <>
      <div className="space-y-1 rounded-md border border-border p-3 text-sm"><p>Move <strong>{lead.lead_code}</strong> from <strong>{personName(data, lead.owner_id)}</strong> to <strong>{picked.full_name}</strong>?</p><p className="text-muted-foreground">{picked.full_name} becomes responsible for the next follow-up{lead.next_follow_up ? ` on ${formatDate(lead.next_follow_up)}` : ""} and will get an in-app notification. The customer details and history stay unchanged.</p>{!picked.can_follow_up && <p className="text-destructive">This employee can view the lead but their role cannot record follow-ups.</p>}</div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setConfirming(false)}>Back</Button><Button onClick={async () => {
        try { const r = await save({ data: { lead_id: lead.id, owner_id: picked.id, reason } }); await refresh(); toast.success(r.notified ? `Lead reassigned. ${picked.full_name} has been notified.` : "Lead reassigned to you."); onClose(); }
        catch (e) { setError(message(e)); await refresh(); }
      }}>Confirm reassignment</Button></div>
    </>}
  </DialogContent></Dialog>;
}

const EVENT_LABELS: Record<string, string> = { CREATED: "Lead created", REASSIGNED: "Lead reassigned", RESCHEDULED: "Follow-up rescheduled", FOLLOW_UP_RECORDED: "Follow-up recorded", STATUS_CHANGED: "Status changed", UPDATED: "Lead updated", ASSIGNEE_ADDED: "User assigned", ASSIGNEE_REMOVED: "User unassigned" };
export function LeadHistoryList({ history, data }: { history: LeadHistory[]; data: BusinessData }) {
  if (!history.length) return <p className="py-4 text-sm text-muted-foreground">No history recorded yet.</p>;
  return <ol className="divide-y divide-border">{history.map((h) => {
    const parts = [
      h.event === "REASSIGNED" || h.event === "CREATED" ? (h.event === "CREATED" ? `Owner: ${personName(data, h.to_owner_id)}` : `${personName(data, h.from_owner_id)} → ${personName(data, h.to_owner_id)}`) : null,
      h.event === "ASSIGNEE_ADDED" ? personName(data, h.to_owner_id) : h.event === "ASSIGNEE_REMOVED" ? personName(data, h.from_owner_id) : null,
      h.from_status !== h.to_status && h.to_status ? `Status: ${h.from_status ? `${label(h.from_status)} → ` : ""}${label(h.to_status)}` : null,
      h.event !== "CREATED" && h.from_follow_up !== h.to_follow_up ? `Follow-up: ${h.from_follow_up ? formatDate(h.from_follow_up) : "none"} → ${h.to_follow_up ? formatDate(h.to_follow_up) : "none"}` : h.event === "CREATED" && h.to_follow_up ? `Follow-up: ${formatDate(h.to_follow_up)}` : null,
      h.event !== "CREATED" && h.from_next_action !== h.to_next_action && h.to_next_action ? `Next action: ${h.to_next_action}` : null,
    ].filter(Boolean);
    return <li key={h.id} className="space-y-1 py-3 text-sm"><div className="flex flex-wrap gap-2"><span className="font-semibold">{EVENT_LABELS[h.event] ?? label(h.event)}</span><time className="text-muted-foreground">{new Date(h.created_at).toLocaleString("en-IN")}</time><span className="text-muted-foreground">by {h.actor_id ? personName(data, h.actor_id) : "System"}</span></div>{parts.length > 0 && <p className="break-words">{parts.join(" · ")}</p>}{h.reason && <p className="break-words text-muted-foreground">Reason: {h.reason}</p>}</li>;
  })}</ol>;
}
