import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { CircleHelp, Lightbulb, TriangleAlert, Sparkles, ChevronDown, ListChecks, Target, MapPin, CalendarDays, NotebookPen, UsersRound, Settings, FileText, BarChart3, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permissions";
import { GUIDES, rolesForUser, visibleTasks } from "@/help";
import type { Callout as CalloutT, Faq, HelpCategory } from "@/help/types";

export const CATEGORY_ICONS: Record<HelpCategory, LucideIcon> = {
  leads: ListChecks, targets: Target, attendance: MapPin, leave: CalendarDays, work: NotebookPen, team: UsersRound,
  administration: Settings, content: FileText, reports: BarChart3,
};

const CALLOUT: Record<CalloutT["kind"], { label: string; icon: LucideIcon; cls: string }> = {
  tip: { label: "Tip", icon: Lightbulb, cls: "border-success/40 bg-success/10" },
  warning: { label: "Warning", icon: TriangleAlert, cls: "border-warning/50 bg-warning/15" },
  example: { label: "Example", icon: Sparkles, cls: "border-primary/30 bg-primary/5" },
};

export function Callout({ c }: { c: CalloutT }) {
  const s = CALLOUT[c.kind];
  const Icon = s.icon;
  return (
    <div className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border p-4 text-base", s.cls)}>
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p className="min-w-0 break-words"><span className="font-semibold">{s.label}: </span>{c.text}</p>
    </div>
  );
}

export function FaqList({ items }: { items: Faq[] }) {
  return <div className="space-y-2">{items.map((f) => <FaqItem key={f.q} f={f} />)}</div>;
}

function FaqItem({ f }: { f: Faq }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-border bg-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left text-base font-semibold">
        <span className="min-w-0 break-words">{f.q}</span>
        <ChevronDown className={cn("size-5 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && <p className="break-words px-4 pb-4 text-base text-muted-foreground">{f.a}</p>}
    </div>
  );
}

/** Small "How to use this page" link; shown only when the user's own guides include it. */
export function HelpLink({ guideIds }: { guideIds: string[] }) {
  const { roles } = useAuth();
  const perms = usePermissions();
  let role: string | undefined;
  let guideId: string | undefined;
  for (const r of rolesForUser(roles)) {
    const g = GUIDES[r];
    const ids = g ? visibleTasks(g, (m) => perms.get(m).view).map((t) => t.id) : [];
    guideId = guideIds.find((id) => ids.includes(id));
    if (guideId) { role = r; break; }
  }
  if (!role || !guideId) return null;
  return (
    <Link to="/help/$guideId" params={{ guideId }} search={{ role }} className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary hover:underline">
      <CircleHelp className="size-4" aria-hidden /> How to use this page
    </Link>
  );
}
