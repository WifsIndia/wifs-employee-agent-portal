import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Plus, Target as TargetIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { rupees } from "@/lib/business";
import { daysLeft, duplicateOf, loadTargets, percent, periodEnd, PERIOD_LABELS, PERIODS, type Period, type Target, type TargetPerson, type TargetProgress } from "@/lib/targets";
import { Empty, Loading } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchSelect } from "@/components/ui/search-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const TARGETS_KEY = ["sales-targets"];
export function useTargets(enabled = true) {
  const { user } = useAuth();
  return useQuery({ queryKey: [...TARGETS_KEY, user?.id], enabled: enabled && !!user?.id, queryFn: loadTargets, staleTime: 30_000 });
}
function useScopeOptions() {
  return useQuery({
    queryKey: ["target-scope-options"], staleTime: 5 * 60_000,
    queryFn: async () => {
      const [c, k] = await Promise.all([
        supabase.from("companies").select("id, name, active").eq("kind", "partner").order("name"),
        supabase.from("product_categories").select("id, name, active").order("sort_order"),
      ]);
      if (c.error) throw c.error; if (k.error) throw k.error;
      return { companies: c.data ?? [], categories: k.data ?? [] };
    },
  });
}
const ROLE_LABEL: Record<string, string> = { manager: "Manager", ado: "ADO", agent: "Agent", employee: "Employee" };

export function TargetsPage() {
  const { user } = useAuth();
  const perm = usePermissions().get("targets");
  const q = useTargets();
  const scope = useScopeOptions();
  const [tab, setTab] = useState<"mine" | "team">("mine");
  const [period, setPeriod] = useState("ALL");
  const [person, setPerson] = useState("");
  const [company, setCompany] = useState("ALL");
  const [status, setStatus] = useState("ACTIVE");
  const [editing, setEditing] = useState<Target | "new" | null>(null);
  const uid = user?.id ?? "";

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Empty>Couldn't load targets. {q.error instanceof Error ? q.error.message : ""}</Empty>;
  const { targets, progress, people } = q.data;
  const settable = people.filter((p) => p.can_set);
  const hasTeam = settable.length > 0;
  const canCreate = perm.create && hasTeam;
  const names = Object.fromEntries(people.map((p) => [p.id, p]));
  const companies = scope.data?.companies ?? [];
  const categories = scope.data?.categories ?? [];

  const list = targets.filter((t) => (tab === "mine" ? t.employee_id === uid : t.employee_id !== uid)
    && (period === "ALL" || t.period_type === period)
    && (!person || t.employee_id === person)
    && (company === "ALL" || (company === "NONE" ? !t.partner_company_id : t.partner_company_id === company))
    && (status === "ALL" || t.status === status));

  return (
    <div className="space-y-4">
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <Tabs value={tab} onValueChange={(v) => { setTab(v as "mine" | "team"); setPerson(""); }}>
          <TabsList>
            <TabsTrigger value="mine">My targets</TabsTrigger>
            {hasTeam && <TabsTrigger value="team">Team targets</TabsTrigger>}
          </TabsList>
        </Tabs>
        {canCreate && <Button onClick={() => setEditing("new")}><Plus className="size-4" /> New target</Button>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger aria-label="Period"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="ALL">All periods</SelectItem>{PERIODS.map((p) => <SelectItem key={p} value={p}>{PERIOD_LABELS[p]}</SelectItem>)}</SelectContent>
        </Select>
        {tab === "team" && (
          <SearchSelect aria-label="Person" byRole value={person} onChange={setPerson} noneLabel="All people"
            options={[{ value: "", label: "All people" }, ...settable.map((p) => ({ value: p.id, label: p.full_name }))]} />
        )}
        <Select value={company} onValueChange={setCompany}>
          <SelectTrigger aria-label="Company"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All companies</SelectItem><SelectItem value="NONE">Any company (no scope)</SelectItem>
            {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="ACTIVE">Active</SelectItem><SelectItem value="CLOSED">Closed</SelectItem><SelectItem value="ALL">All statuses</SelectItem></SelectContent>
        </Select>
      </div>
      {list.length === 0 ? <Empty>No targets to show.</Empty> : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((t) => (
            <TargetCard key={t.id} t={t} p={progress[t.id]} person={names[t.employee_id]}
              companyName={companies.find((c) => c.id === t.partner_company_id)?.name}
              categoryName={categories.find((c) => c.id === t.category_id)?.name}
              setBy={t.set_by ? names[t.set_by]?.full_name : undefined}
              onEdit={perm.edit && names[t.employee_id]?.can_set ? () => setEditing(t) : undefined} />
          ))}
        </div>
      )}
      {editing && (
        <TargetDialog target={editing === "new" ? null : editing} people={settable} targets={targets}
          companies={companies} categories={categories} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

export function TargetBars({ t, p }: { t: Target; p?: TargetProgress }) {
  const conv = p?.conversions ?? 0, amt = p?.amount ?? 0;
  const cp = percent(conv, t.target_conversions), ap = percent(amt, t.target_amount === null ? null : Number(t.target_amount));
  const progressTone = (value: number) => value >= 80 ? "bg-targets" : value >= 50 ? "bg-warning" : "bg-destructive";
  return (
    <div className="space-y-2">
      {cp !== null && (
        <div>
          <div className="flex justify-between gap-2 text-xs"><span>Conversions {conv} / {t.target_conversions}</span><span className="font-semibold">{cp}%</span></div>
          <Progress value={Math.min(cp, 100)} indicatorClassName={progressTone(cp)} aria-label="Conversions progress" />
        </div>
      )}
      {ap !== null && (
        <div>
          <div className="flex justify-between gap-2 text-xs"><span className="min-w-0 truncate">Amount {rupees(amt)} / {rupees(t.target_amount)}</span><span className="shrink-0 font-semibold">{ap}%</span></div>
          <Progress value={Math.min(ap, 100)} indicatorClassName={progressTone(ap)} aria-label="Amount progress" />
        </div>
      )}
    </div>
  );
}

function TargetCard({ t, p, person, companyName, categoryName, setBy, onEdit }: {
  t: Target; p?: TargetProgress; person?: TargetPerson; companyName?: string; categoryName?: string; setBy?: string; onEdit?: () => void;
}) {
  const left = daysLeft(t.end_date, todayISO());
  return (
    <div className="min-w-0 space-y-3 rounded-xl border border-targets/20 bg-targets/5 p-4 shadow-card">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{person?.full_name ?? "Unknown"} {person?.role && <span className="text-xs font-normal text-muted-foreground">· {ROLE_LABEL[person.role] ?? person.role}</span>}</p>
          <p className="text-xs text-muted-foreground">{PERIOD_LABELS[t.period_type as Period]} · {t.start_date} to {t.end_date}</p>
        </div>
        <Badge variant="outline" className={`shrink-0 ${t.status === "ACTIVE" ? "border-success/30 bg-success/10 text-success" : "border-border bg-muted text-muted-foreground"}`}>{t.status === "ACTIVE" ? "Active" : "Closed"}</Badge>
      </div>
      <TargetBars t={t} p={p} />
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{t.status === "ACTIVE" ? (left > 0 ? `${left} days left` : "Period ended") : "Closed"}</span>
        <span>{companyName ?? "All companies"}</span>
        <span>{categoryName ?? "All categories"}</span>
        {t.include_team && <span>Includes team's conversions</span>}
        {setBy && <span>Set by {setBy}</span>}
      </div>
      {t.notes && <p className="break-words text-sm">{t.notes}</p>}
      {onEdit && <Button variant="outline" size="sm" onClick={onEdit}>Edit</Button>}
    </div>
  );
}

function TargetDialog({ target, people, targets, companies, categories, onClose }: {
  target: Target | null; people: TargetPerson[]; targets: Target[];
  companies: { id: string; name: string; active: boolean }[]; categories: { id: string; name: string; active: boolean }[]; onClose: () => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState(() => ({
    employee_id: target?.employee_id ?? "",
    period_type: (target?.period_type ?? "MONTHLY") as Period,
    start_date: target?.start_date ?? todayISO().slice(0, 8) + "01",
    end_date: target?.end_date ?? periodEnd(todayISO().slice(0, 8) + "01", "MONTHLY"),
    target_conversions: target?.target_conversions?.toString() ?? "",
    target_amount: target?.target_amount?.toString() ?? "",
    partner_company_id: target?.partner_company_id ?? "",
    category_id: target?.category_id ?? "",
    include_team: target?.include_team ?? false,
    notes: target?.notes ?? "",
    status: target?.status ?? "ACTIVE",
  }));
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const role = people.find((p) => p.id === f.employee_id)?.role;
  const teamAllowed = role === "ado" || role === "manager";
  const dup = useMemo(() => f.employee_id ? duplicateOf(targets, {
    id: target?.id, employee_id: f.employee_id, start_date: f.start_date, end_date: f.end_date,
    partner_company_id: f.partner_company_id || null, category_id: f.category_id || null,
  }) : undefined, [f, targets, target]);

  const save = async () => {
    const conv = f.target_conversions ? Number(f.target_conversions) : null;
    const amt = f.target_amount ? Number(f.target_amount) : null;
    if (!f.employee_id) return void toast.error("Choose a person");
    if (!f.start_date || !f.end_date || f.end_date < f.start_date) return void toast.error("End date must be on or after the start date");
    if (!(conv && conv > 0) && !(amt && amt > 0)) return void toast.error("Enter a conversion target, an amount target, or both");
    if ((conv !== null && (!Number.isInteger(conv) || conv < 0)) || (amt !== null && amt < 0)) return void toast.error("Targets must be positive numbers");
    const row = {
      employee_id: f.employee_id, period_type: f.period_type, start_date: f.start_date, end_date: f.end_date,
      target_conversions: conv, target_amount: amt, partner_company_id: f.partner_company_id || null, category_id: f.category_id || null,
      include_team: teamAllowed && f.include_team, notes: f.notes.trim() || null, status: f.status,
    };
    const { error } = target ? await supabase.from("sales_targets").update(row).eq("id", target.id) : await supabase.from("sales_targets").insert(row);
    if (error) return void toast.error(error.message);
    toast.success(target ? "Target updated" : "Target created");
    await qc.invalidateQueries({ queryKey: TARGETS_KEY });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><TargetIcon className="size-4" /> {target ? "Edit target" : "New target"}</DialogTitle>
          <DialogDescription>Progress is counted from converted leads in the period.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label>Person</Label>
            <SearchSelect aria-label="Person" byRole disabled={!!target} value={f.employee_id} onChange={(v) => set({ employee_id: v })} placeholder="Choose a person"
              options={people.map((p) => ({ value: p.id, label: p.full_name }))} />
          </div>
          <div className="space-y-1">
            <Label>Period type</Label>
            <Select value={f.period_type} onValueChange={(v) => set({ period_type: v as Period, end_date: periodEnd(f.start_date, v as Period) })}>
              <SelectTrigger aria-label="Period type"><SelectValue /></SelectTrigger>
              <SelectContent>{PERIODS.map((p) => <SelectItem key={p} value={p}>{PERIOD_LABELS[p]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="t-start">Start date</Label>
            <Input id="t-start" type="date" value={f.start_date} onChange={(e) => set({ start_date: e.target.value, end_date: e.target.value ? periodEnd(e.target.value, f.period_type) : f.end_date })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="t-end">End date</Label>
            <Input id="t-end" type="date" value={f.end_date} onChange={(e) => set({ end_date: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>Status</Label>
            <Select value={f.status} onValueChange={(v) => set({ status: v })}>
              <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="ACTIVE">Active</SelectItem><SelectItem value="CLOSED">Closed</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="t-conv">Conversions target</Label>
            <Input id="t-conv" type="number" min={0} step={1} inputMode="numeric" value={f.target_conversions} onChange={(e) => set({ target_conversions: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="t-amt">Business amount target (₹)</Label>
            <Input id="t-amt" type="number" min={0} inputMode="decimal" value={f.target_amount} onChange={(e) => set({ target_amount: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>Partner company</Label>
            <SearchSelect aria-label="Partner company" value={f.partner_company_id} onChange={(v) => set({ partner_company_id: v })} noneLabel="All companies"
              options={[{ value: "", label: "All companies" }, ...companies.filter((c) => c.active || c.id === f.partner_company_id).map((c) => ({ value: c.id, label: c.name }))]} />
          </div>
          <div className="space-y-1">
            <Label>Category</Label>
            <SearchSelect aria-label="Category" value={f.category_id} onChange={(v) => set({ category_id: v })} noneLabel="All categories"
              options={[{ value: "", label: "All categories" }, ...categories.filter((c) => c.active || c.id === f.category_id).map((c) => ({ value: c.id, label: c.name }))]} />
          </div>
          {teamAllowed && (
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <Checkbox checked={f.include_team} onCheckedChange={(v) => set({ include_team: v === true })} className="mt-0.5" />
              <span>Include team's conversions<span className="block text-xs text-muted-foreground">{role === "ado" ? "Also counts agents mapped under this ADO through active partner codes." : "Also counts everyone in this manager's reporting chain."}</span></span>
            </label>
          )}
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="t-notes">Notes</Label>
            <Textarea id="t-notes" rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
          </div>
        </div>
        {dup && f.status === "ACTIVE" && (
          <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 p-2 text-sm text-warning-foreground">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /> This person already has an active target for the same period and scope. You can still save.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>{target ? "Save changes" : "Create target"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Dashboard card: current active targets of the signed-in person; hidden when there are none. */
export function MyTargetCard() {
  const { user } = useAuth();
  const perms = usePermissions();
  const q = useTargets(perms.ready && perms.get("targets").view);
  const today = todayISO();
  const mine = (q.data?.targets ?? []).filter((t) => t.employee_id === user?.id && t.status === "ACTIVE" && t.start_date <= today && t.end_date >= today);
  if (!mine.length) return null;
  return (
    <div className="min-w-0 space-y-3 rounded-xl border border-targets/20 bg-targets/5 p-4 shadow-card">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><TargetIcon className="size-4" /> My target</p>
      <div className="grid gap-4 md:grid-cols-2">
        {mine.map((t) => (
          <div key={t.id} className="min-w-0 space-y-2">
            <p className="text-xs text-muted-foreground">{PERIOD_LABELS[t.period_type as Period]} · {daysLeft(t.end_date, today)} days left</p>
            <TargetBars t={t} p={q.data?.progress[t.id]} />
          </div>
        ))}
      </div>
    </div>
  );
}
