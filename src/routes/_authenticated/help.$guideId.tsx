import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, MapPinned, ClipboardCheck, Eye, CircleAlert } from "lucide-react";
import { pageHead } from "@/lib/meta";
import { useAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permissions";
import { Loading } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { GUIDES, rolesForUser, visibleTasks } from "@/help";
import { Callout } from "@/components/help/HelpUI";
import { HelpPdfDownload } from "@/components/help/HelpPdfDownload";

export const Route = createFileRoute("/_authenticated/help/$guideId")({
  validateSearch: (s: Record<string, unknown>): { role?: string } => (typeof s["role"] === "string" ? { role: s["role"] } : {}),
  head: () => pageHead("Help guide", "Step-by-step help for the WiFS Employee Portal."),
  component: GuidePage,
});

function GuidePage() {
  const { guideId } = Route.useParams();
  const search = Route.useSearch();
  const { roles } = useAuth();
  const perms = usePermissions();
  if (!perms.ready) return <Loading />;
  const canView = (m: string) => perms.get(m).view;
  const mine = rolesForUser(roles);
  const ordered = [...mine].sort((a, b) => (a === search.role ? -1 : b === search.role ? 1 : 0));
  let role = ordered[0];
  let task;
  for (const r of ordered) {
    const g = GUIDES[r];
    const t = g && visibleTasks(g, canView).find((x) => x.id === guideId);
    if (t) { task = t; role = r; break; }
  }
  const back = <Link to="/help" search={role ? { role } : {}} className="inline-flex min-h-12 items-center font-semibold text-primary hover:underline">← Back to Help</Link>;
  if (!task) return <div className="mx-auto max-w-3xl space-y-3 text-base"><p className="font-semibold">This guide is not part of your help.</p>{back}</div>;

  const box = "rounded-2xl border border-border bg-card p-5";
  const h = "mb-3 flex items-center gap-2 font-display text-lg font-semibold";
  return (
    <article className="mx-auto max-w-3xl space-y-5 text-base">
      <nav aria-label="Breadcrumb" className="break-words text-sm text-muted-foreground">
        <Link to="/help" search={role ? { role } : {}} className="text-primary hover:underline">Help</Link> › {task.title}
      </nav>
      <h1 className="break-words font-display text-2xl font-bold">{task.title}</h1>
      {role && GUIDES[role] && <HelpPdfDownload guide={GUIDES[role]} modules={task.module ? [task.module] : []} task={task} />}
      <section className={box}><h2 className={h}><MapPinned className="size-5 text-primary" aria-hidden />Where to find it</h2><p className="break-words">{task.where}</p></section>
      <section className={box}><h2 className={h}><ClipboardCheck className="size-5 text-primary" aria-hidden />Before you start</h2>
        <ul className="list-disc space-y-1 pl-6">{task.before.map((b) => <li key={b}>{b}</li>)}</ul></section>
      <section>
        <h2 className="mb-3 font-display text-lg font-semibold">Steps</h2>
        <ol className="space-y-3">
          {task.steps.map((s, i) => (
            <li key={s} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 rounded-2xl border border-border bg-card p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-display text-lg font-bold text-primary-foreground">{i + 1}</span>
              <span className="min-w-0 break-words pt-1.5 text-lg">{s}</span>
            </li>
          ))}
        </ol>
      </section>
      {task.callouts?.map((c) => <Callout key={c.text} c={c} />)}
      <section className={box}><h2 className={h}><Eye className="size-5 text-primary" aria-hidden />What you will see</h2><p className="break-words">{task.see}</p></section>
      <section className={box}><h2 className={h}><CircleAlert className="size-5 text-destructive" aria-hidden />Common mistakes</h2>
        <ul className="list-disc space-y-1 pl-6">{task.mistakes.map((m) => <li key={m}>{m}</li>)}</ul></section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button asChild size="lg" className="min-h-12 text-base"><Link to={task.to as "/dashboard"}>Take me there <ArrowRight /></Link></Button>
        {back}
      </div>
    </article>
  );
}
