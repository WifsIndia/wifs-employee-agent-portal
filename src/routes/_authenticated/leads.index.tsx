import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { businessQuery } from "@/lib/business.queries";
import { pageHead } from "@/lib/meta";
import { LeadsView, BusinessError, BusinessMissing, type DueFilter } from "@/components/business/Views";

const DUE = ['overdue', 'today', 'upcoming', 'unscheduled'] as const;
type Search = { q?: string; status?: string; due?: Exclude<DueFilter, ''>; owner?: string };
export const Route = createFileRoute("/_authenticated/leads/")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const due = s['due'] ?? (s['overdue'] === true ? 'overdue' : undefined);
    return { ...(typeof s['q'] === 'string' && s['q'] ? { q: s['q'] } : {}), ...(typeof s['status'] === 'string' && s['status'] ? { status: s['status'] } : {}),
      ...(DUE.includes(due as typeof DUE[number]) ? { due: due as typeof DUE[number] } : {}), ...(typeof s['owner'] === 'string' && s['owner'] ? { owner: s['owner'] } : {}) };
  },
  head: () => pageHead('Leads','WiFS insurance and mutual fund leads, owners and follow-ups.'),
  loader: ({ context }) => context.queryClient.ensureQueryData(businessQuery()),
  errorComponent: BusinessError, notFoundComponent: BusinessMissing, component: Page,
});
function Page() {
  const { q = '', status = '', due = '', owner = '' } = Route.useSearch(); const navigate = useNavigate();
  return <LeadsView search={q} status={status} due={due} owner={owner} change={(n) => navigate({ to: '/leads', search: { ...(n.q ? { q: n.q } : {}), ...(n.status ? { status: n.status } : {}), ...(n.due ? { due: n.due } : {}), ...(n.owner ? { owner: n.owner } : {}) }, replace: true })} />;
}
