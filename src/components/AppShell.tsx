import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  MapPin,
  ListChecks,
  NotebookPen,
  CalendarDays,
  Megaphone,
  Bell,
  FileText,
  Users,
  BarChart3,
  Settings,
  UserRound,
  LogOut,
  Menu,
  X,
  UsersRound,
  Wallet,
  Link2,
  MonitorPlay,
  CalendarRange,
  Building2,
  Target,
  CircleHelp,
  Inbox,
} from "lucide-react";
import { useAuth, type AppRole } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/lib/permissions";
import { Skeleton } from "@/components/ui/skeleton";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
}

const I = {
  dashboard: { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  team: { to: "/team", label: "Team", icon: UsersRound },
  employees: { to: "/admin/employees", label: "Users", icon: Users },
  customers: { to: "/customers", label: "Customers", icon: Users },
  leads: { to: "/leads", label: "Leads", icon: ListChecks },
  attendance: { to: "/attendance", label: "Attendance", icon: MapPin },
  myTasks: { to: "/tasks", label: "My Tasks", icon: ListChecks },
  tasks: { to: "/tasks", label: "Tasks", icon: ListChecks },
  work: { to: "/work-log", label: "Daily Work", icon: NotebookPen },
  leave: { to: "/leave", label: "Leave", icon: CalendarDays },
  targets: { to: "/targets", label: "Targets", icon: Target },
  meetings: { to: "/meetings", label: "Meetings & Schedule", icon: CalendarRange },
  ann: { to: "/announcements", label: "Announcements", icon: Megaphone },
  reports: { to: "/reports", label: "Reports", icon: BarChart3 },
  notif: { to: "/notifications", label: "Notifications", icon: Bell },
  settings: { to: "/admin/settings/office-location", label: "Office Location", icon: MapPin },
  org: { to: "/super-admin/settings", label: "Settings", icon: Settings },
  leadOptions: { to: "/super-admin/settings", label: "Settings", icon: Settings },
  partners: { to: "/partners", label: "Partners & Products", icon: Building2 },
  payroll: { to: "/payroll", label: "Payroll", icon: Wallet },
  docs: { to: "/documents", label: "Documents", icon: FileText },
  links: { to: "/useful-links", label: "Useful Links", icon: Link2 },
  tutorials: { to: "/tutorials", label: "Tutorial Videos", icon: MonitorPlay },
  profile: { to: "/profile", label: "Profile", icon: UserRound },
  help: { to: "/help", label: "Help", icon: CircleHelp },
} satisfies Record<string, NavItem>;

type NavEntry = { item: NavItem; module: string | null; roles?: AppRole[] };

type AccentName = "leads" | "customers" | "targets" | "tasks" | "people";

const ACCENT_ICON_CLASS: Record<AccentName, string> = {
  leads: "text-leads",
  customers: "text-customers",
  targets: "text-targets",
  tasks: "text-tasks",
  people: "text-people",
};

function accentForPath(path: string): AccentName {
  if (path.startsWith("/leads")) return "leads";
  if (path.startsWith("/customers") || path.startsWith("/partners")) return "customers";
  if (path.startsWith("/targets") || path.startsWith("/reports")) return "targets";
  if (path.startsWith("/tasks") || path.startsWith("/work-log")) return "tasks";
  return "people";
}

// Order of the menu. Each entry is shown only when the user's role has View on its module
// (Roles & Permissions); `roles` limits entries whose pages are tied to a role's place in the org.
const NAV: NavEntry[] = [
  { item: I.dashboard, module: null },
  { item: I.org, module: "settings", roles: ["super_admin"] },
  { item: I.team, module: "staff", roles: ["manager", "ado", "admin", "hr"] },
  { item: I.employees, module: "employees", roles: ["super_admin", "admin", "hr"] },
  { item: I.customers, module: "customers" },
  { item: I.leads, module: "leads" },
  { item: I.targets, module: "targets" },
  { item: I.attendance, module: "attendance" },
  { item: I.tasks, module: "tasks" },
  { item: I.work, module: "work_logs" },
  { item: I.leave, module: "leave" },
  { item: I.meetings, module: "meetings" },
  { item: I.ann, module: "announcements" },
  { item: I.reports, module: "reports" },
  { item: I.notif, module: "notifications" },
  { item: I.payroll, module: "payroll" },
  { item: I.settings, module: "locations", roles: ["super_admin", "admin"] },
  { item: I.leadOptions, module: null, roles: ["admin"] },
  { item: I.partners, module: null, roles: ["super_admin", "admin"] },
  { item: I.docs, module: "documents" },
  { item: I.links, module: "useful_links" },
  { item: I.tutorials, module: "tutorials" },
  { item: I.profile, module: null },
  { item: I.help, module: null },
];

/** Page gate: requires View on a module (Super Admin always passes). The database still enforces access. */
export function RequireModule({ module, children }: { module: string; children: ReactNode }) {
  const perms = usePermissions();
  if (!perms.ready) return <Loading />;
  if (!perms.get(module).view) return <AccessDenied />;
  return <>{children}</>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { profile, primaryRole, signOut, user, roles } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const pageAccent = accentForPath(pathname);
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || "there";
  const todayLabel = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date());

  const { data: unread = 0 } = useQuery({
    queryKey: ["unread-notifications", user?.id],
    enabled: !!user?.id,
    refetchInterval: 60000,
    queryFn: async () => {
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("read", false).or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
      return count ?? 0;
    },
  });

  const handleSignOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await signOut();
    navigate({ to: "/auth", replace: true });
  };

  const perms = usePermissions();
  const items = NAV.filter((e) => !(e.item === I.leadOptions && roles.includes("super_admin")) && (!e.roles || e.roles.some((r) => roles.includes(r))) && (!e.module || perms.get(e.module).view))
    .map((e) => (e.item === I.tasks && (primaryRole === "employee" || primaryRole === "agent") ? I.myTasks : e.item));
  const showNotif = perms.get("notifications").view;

  const sidebar = (
    <div className="flex h-full w-64 max-w-[calc(100vw-3rem)] flex-col bg-sidebar text-sidebar-foreground">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-sidebar-border px-5 py-5">
        <div className="flex min-w-0 items-center gap-3">
        <img src="/favicon.ico" alt="" className="size-10 shrink-0 rounded-lg object-contain" />
        <div className="min-w-0">
          <p className="font-display text-sm font-bold tracking-wide">WiFS INDIA</p>
          <p className="text-xs text-sidebar-foreground/70">Employee Portal</p>
        </div>
        </div>
        <Button variant="ghost" size="icon" className="shrink-0 text-sidebar-foreground lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation"><X className="size-5" /></Button>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {items.map((item) => (
          <SideLink key={item.to + item.label} item={item} pathname={pathname} onNavigate={() => setOpen(false)}>
            {item.to === "/notifications" && unread > 0 ? (
              <span className="ml-auto rounded-full bg-sidebar-accent px-2 py-0.5 text-[11px] font-semibold text-sidebar-accent-foreground">
                {unread}
              </span>
            ) : null}
          </SideLink>
        ))}
      </nav>
      <div className="border-t border-sidebar-border p-4">
        <p className="truncate text-sm font-medium">{profile?.full_name || "Employee"}</p>
        <p className="mb-3 text-xs uppercase tracking-wide text-sidebar-primary">{primaryRole.replace("_", " ")}</p>
        <Button variant="ghost"
          onClick={handleSignOut}
          className="flex w-full items-center gap-2 rounded-md bg-sidebar-accent px-3 py-2 text-sm text-sidebar-accent-foreground transition-colors hover:opacity-90"
        >
          <LogOut className="size-4" /> Logout
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-50 flex h-dvh lg:hidden">
          <div className="absolute inset-0 bg-foreground/50" onClick={() => setOpen(false)} />
          <div className="relative z-10">{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-w-0 items-center gap-2 border-b border-border bg-card px-4 py-3 sm:gap-3 lg:px-8">
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0 lg:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle navigation"
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-semibold">Good to see you, {firstName}</p>
            <p className="truncate text-xs text-muted-foreground">{todayLabel}</p>
          </div>
          <Link to="/help" className="shrink-0 rounded-md p-2 hover:bg-muted" aria-label="Help" title="Help"><CircleHelp className="size-5" /></Link>
          {showNotif && <Link to="/notifications" className="relative shrink-0 rounded-md p-2 hover:bg-muted" aria-label="Notifications">
            <Bell className="size-5" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-sidebar-accent text-[10px] font-bold text-sidebar-accent-foreground">
                {unread}
              </span>
            )}
          </Link>}
        </header>
        <main className="portal-content min-w-0 flex-1 px-4 py-5 sm:py-6 lg:px-8" data-module={pageAccent}>{children}</main>
      </div>
    </div>
  );
}

function SideLink({
  item,
  pathname,
  onNavigate,
  children,
}: {
  item: NavItem;
  pathname: string;
  onNavigate: () => void;
  children?: ReactNode;
}) {
  const Icon = item.icon;
  const active = pathname === item.to || pathname === item.to + "/" || (pathname.startsWith(item.to + "/"));
  const accent = accentForPath(item.to);
  return (
    <Link
      to={item.to as "/dashboard"}
      onClick={onNavigate}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
        active
          ? "bg-sidebar-primary font-semibold text-sidebar-primary-foreground shadow-sm"
          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60",
      )}
    >
      <Icon className={cn("size-4 shrink-0", active ? "text-sidebar-primary-foreground" : ACCENT_ICON_CLASS[accent])} />
      <span className="truncate">{item.label}</span>
      {children}
    </Link>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <div className="min-w-0">
        <h1 data-page-heading className="break-words font-display text-2xl font-bold">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="flex min-w-0 flex-wrap items-center gap-2 [&>button]:max-w-full">{action}</div>}
    </div>
  );
}

export function AccessDenied() {
  return (
    <div className="mx-auto max-w-md rounded-xl border border-border bg-card p-8 text-center">
      <p className="font-display text-4xl font-bold text-destructive">403</p>
      <h2 className="mt-2 text-lg font-semibold">Access denied</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        You do not have permission to view this page. Contact your administrator if you believe this is a
        mistake.
      </p>
      <Link to="/dashboard" className="mt-5 inline-block text-sm font-semibold text-primary hover:underline">
        Back to dashboard
      </Link>
    </div>
  );
}

export function RequireRole({ roles, children }: { roles: AppRole[]; children: ReactNode }) {
  const { hasRole } = useAuth();
  if (!hasRole(...roles)) return <AccessDenied />;
  return <>{children}</>;
}

export function Loading() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 py-10" role="status" aria-label="Loading">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="hidden h-24 sm:block" />
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 px-4 py-8 text-center" role="status">
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground"><Inbox className="size-5" aria-hidden="true" /></span>
      <p className="break-words text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-border/80 border-l-4 border-l-page-accent bg-card p-4 shadow-card">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const s = status.toUpperCase();
  const stageTone: Record<string, string> = {
    NEW: "bg-leads/10 text-leads border-leads/25",
    CONTACTED: "bg-leads/15 text-leads border-leads/30",
    REQUIREMENT_IDENTIFIED: "bg-leads/20 text-leads border-leads/30",
    QUOTATION_SHARED: "bg-leads/25 text-leads border-leads/35",
    FOLLOW_UP: "bg-leads/30 text-leads border-leads/35",
    NEGOTIATION: "bg-leads/35 text-leads border-leads/40",
    CONVERTED: "bg-success/10 text-success border-success/25",
    LOST: "bg-destructive/10 text-destructive border-destructive/25",
  };
  const tone = stageTone[s]
    ?? (["APPROVED", "COMPLETED", "CHECKED_OUT", "ACTIVE"].includes(s) ? "bg-success/10 text-success border-success/25"
      : ["PENDING", "ON_HOLD", "HIGH", "URGENT", "OVERDUE"].includes(s) ? "bg-warning/15 text-warning-foreground border-warning/30"
        : ["REJECTED", "FAILED", "ERROR"].includes(s) ? "bg-destructive/10 text-destructive border-destructive/25"
          : ["IN_PROGRESS", "NOT_STARTED"].includes(s) ? "bg-tasks/10 text-tasks border-tasks/25"
            : ["CHECKED_IN", "ABSENT"].includes(s) ? "bg-people/10 text-people border-people/25"
              : "bg-muted text-muted-foreground border-border");
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold", tone)}>
      {s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
    </span>
  );
}
