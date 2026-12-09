import { createFileRoute, Link } from "@tanstack/react-router";
import { Search, Rocket, ChevronRight, BookOpen } from "lucide-react";
import { pageHead } from "@/lib/meta";
import { useAuth, type AppRole } from "@/lib/auth";
import { usePermissions } from "@/lib/permissions";
import { PageHeader, Loading } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { GUIDES, ROLE_LABELS, rolesForUser, searchTasks, visibleTasks } from "@/help";
import { APP_ADDRESS, CATEGORY_LABELS, WORDS } from "@/help/shared";
import { CATEGORY_ICONS, FaqList } from "@/components/help/HelpUI";
import { HelpPdfDownload } from "@/components/help/HelpPdfDownload";
import type { HelpCategory, RoleGuide } from "@/help/types";

export const Route = createFileRoute("/_authenticated/help/")({
  validateSearch: (s: Record<string, unknown>): { role?: string; q?: string; view?: string } => ({
    ...(typeof s["role"] === "string" ? { role: s["role"] } : {}),
    ...(typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {}),
    ...(typeof s["view"] === "string" ? { view: s["view"] } : {}),
  }),
  head: () => pageHead("Help", "Step-by-step help for using the WiFS Employee Portal."),
  component: HelpHome,
});

function HelpHome() {
  const { roles } = useAuth();
  const perms = usePermissions();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const mine = rolesForUser(roles);
  const role: AppRole | undefined = mine.find((r) => r === search.role) ?? mine[0];
  if (!perms.ready) return <Loading />;
  if (!role) return <PageHeader title="Help" description="No help guide is available for your account yet." />;
  const guide = GUIDES[role];
  const canView = (m: string) => perms.get(m).view;

  return (
    <div className="mx-auto max-w-3xl text-base">
      <PageHeader title="Help Center" description="Simple, step-by-step guides for your work in this portal." />
      {guide && <HelpPdfDownload guide={guide} modules={[...new Set([...guide.tasks.map((t) => t.module), ...guide.menu.map((m) => m.module)].filter((m): m is string => !!m && canView(m)))]} />}
      {mine.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Your roles">
          {mine.map((r) => (
            <button key={r} role="tab" aria-selected={r === role} type="button"
              onClick={() => navigate({ to: ".", search: { role: r } })}
              className={cn("min-h-11 rounded-full border px-4 text-base font-semibold", r === role ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}>
              {ROLE_LABELS[r]}
            </button>
          ))}
        </div>
      )}
      {!guide ? (
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="font-semibold">The {ROLE_LABELS[role]} guide is being written.</p>
          <p className="mt-1 text-muted-foreground">It will appear here soon.</p>
        </div>
      ) : search.view === "start" ? (
        <StartHere guide={guide} canView={canView} role={role} />
      ) : (
        <Home guide={guide} canView={canView} role={role} q={search.q ?? ""} setQ={(q) => navigate({ to: ".", search: (p) => ({ ...p, ...(q ? { q } : { q: undefined }) }), replace: true })} />
      )}
    </div>
  );
}

function Home({ guide, canView, role, q, setQ }: { guide: RoleGuide; canView: (m: string) => boolean; role: AppRole; q: string; setQ: (q: string) => void }) {
  const tasks = visibleTasks(guide, canView);
  const found = searchTasks(tasks, q);
  const cats = [...new Set(tasks.map((t) => t.category))] as HelpCategory[];
  return (
    <div className="space-y-6">
      <label className="relative block">
        <span className="sr-only">Search my help guides</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. check in, follow-up, leave" className="h-14 rounded-xl pl-12 text-base" />
      </label>

      {q ? (
        <section>
          <h2 className="mb-3 font-display text-lg font-semibold">{found.length} result{found.length === 1 ? "" : "s"}</h2>
          {found.length ? <TaskList tasks={found} role={role} /> : <p className="text-muted-foreground">Nothing found. Try another word, such as "lead" or "attendance".</p>}
        </section>
      ) : (
        <>
          <Link to="/help" search={{ role, view: "start" }} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-2xl bg-primary p-5 text-primary-foreground">
            <Rocket className="size-8 shrink-0" aria-hidden />
            <span className="min-w-0"><span className="block font-display text-xl font-bold">Start here</span><span className="block opacity-90">What this portal is, how to sign in and a tour of your menu.</span></span>
            <ChevronRight className="size-6 shrink-0" aria-hidden />
          </Link>
          <section>
            <h2 className="mb-3 font-display text-lg font-semibold">How do I…?</h2>
            <div className="space-y-5">
              {cats.map((c) => {
                const Icon = CATEGORY_ICONS[c];
                return (
                  <div key={c} className="rounded-2xl border border-border bg-card p-4">
                    <h3 className="mb-2 flex items-center gap-3 font-display text-lg font-semibold">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground"><Icon className="size-5" aria-hidden /></span>
                      {CATEGORY_LABELS[c]}
                    </h3>
                    <TaskList tasks={tasks.filter((t) => t.category === c)} role={role} />
                  </div>
                );
              })}
            </div>
          </section>
          <section>
            <h2 className="mb-3 font-display text-lg font-semibold">Words explained</h2>
            <dl className="space-y-3 rounded-2xl border border-border bg-card p-4">
              {WORDS.map((w) => <div key={w.word}><dt className="font-semibold">{w.word}</dt><dd className="text-muted-foreground">{w.meaning}</dd></div>)}
            </dl>
          </section>
          <section>
            <h2 className="mb-3 font-display text-lg font-semibold">Common problems</h2>
            <FaqList items={guide.faq} />
          </section>
        </>
      )}
    </div>
  );
}

function TaskList({ tasks, role }: { tasks: RoleGuide["tasks"]; role: AppRole }) {
  return (
    <ul className="divide-y divide-border">
      {tasks.map((t) => (
        <li key={t.id}>
          <Link to="/help/$guideId" params={{ guideId: t.id }} search={{ role }} className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3 text-base hover:text-primary">
            <BookOpen className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 break-words font-medium">{t.title}</span>
            <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function StartHere({ guide, canView, role }: { guide: RoleGuide; canView: (m: string) => boolean; role: AppRole }) {
  const box = "rounded-2xl border border-border bg-card p-5 space-y-3";
  const h = "font-display text-lg font-semibold";
  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground"><Link to="/help" search={{ role }} className="text-primary hover:underline">Help</Link> › Start here</nav>
      <h2 className="font-display text-2xl font-bold">Start here — {guide.label}</h2>
      <section className={box}><h3 className={h}>What this portal is</h3>{guide.purpose.map((p) => <p key={p}>{p}</p>)}</section>
      <section className={box}>
        <h3 className={h}>Open the portal</h3>
        <ol className="list-decimal space-y-2 pl-6">
          <li>Open your phone or computer browser (such as Chrome).</li>
          <li>Type this address: <span className="break-all font-semibold">{APP_ADDRESS}</span></li>
          <li>On an Android phone: tap the ⋮ menu → <b>Add to Home screen</b>. On an iPhone (Safari): tap Share → <b>Add to Home Screen</b>. Now you can open it like an app.</li>
        </ol>
      </section>
      <section className={box}>
        <h3 className={h}>Sign in and sign out</h3>
        <ol className="list-decimal space-y-2 pl-6">
          <li>In <b>Username or email</b>, type your WiFS username or your work email.</li>
          <li>Type your <b>Password</b> and tap sign in.</li>
          <li>Forgot your password? Tap <b>Forgot password?</b>, type your work email, and follow the email. No email? Ask your office Admin.</li>
          <li>To sign out, open the menu and tap <b>Logout</b> at the bottom. Always sign out on a shared phone or computer.</li>
        </ol>
      </section>
      <section className={box}>
        <h3 className={h}>Your menu</h3>
        <p className="text-muted-foreground">On a phone, tap the ☰ button at the top left to open the menu.</p>
        <ul className="space-y-2">
          {guide.menu.filter((m) => !m.module || canView(m.module)).map((m) => (
            <li key={m.label}><b>{m.label}</b> — {m.text}</li>
          ))}
        </ul>
      </section>
      <section className={box}>
        <h3 className={h}>Basic help</h3>
        <ul className="list-disc space-y-2 pl-6">
          <li>On a phone, hold it upright. Scroll up and down; long tables can be scrolled inside their box.</li>
          <li>Tap the <b>?</b> at the top of any page to come back to Help.</li>
          <li>If a page says <b>Access denied</b>, your role cannot open it. Tap <b>Back to dashboard</b>.</li>
          <li>If a page shows an error, tap <b>Try again</b> or refresh the page. Check your internet.</li>
          <li>Still stuck? Contact your manager or your office Admin, and tell them which page and what message you saw.</li>
        </ul>
      </section>
      <Link to="/help" search={{ role }} className="inline-flex min-h-12 items-center font-semibold text-primary hover:underline">← Back to Help</Link>
    </div>
  );
}
