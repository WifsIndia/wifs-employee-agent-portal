import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { businessQuery } from "@/lib/business.queries";
import { pageHead } from "@/lib/meta";
import { LeadsView, BusinessError, BusinessMissing, type DueFilter } from "@/components/business/Views";

const DUE = ['overdue', 'today', 'upcoming', 'unscheduled'] as const;
type Search = { q?: string; status?: string; due?: Exclude<DueFilter, ''>; owner?: string; category?: string; company?: string; product?: string; source?: string };
export const Route = createFileRoute("/_authenticated/leads/")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const due = s['due'] ?? (s['overdue'] === true ? 'overdue' : undefined);
    return { ...(typeof s['q'] === 'string' && s['q'] ? { q: s['q'] } : {}), ...(typeof s['status'] === 'string' && s['status'] ? { status: s['status'] } : {}),
      ...(DUE.includes(due as typeof DUE[number]) ? { due: due as typeof DUE[number] } : {}), ...(typeof s['owner'] === 'string' && s['owner'] ? { owner: s['owner'] } : {}),
      ...(['category', 'company', 'product', 'source'] as const).reduce<Partial<Search>>((out, key) => typeof s[key] === 'string' && s[key] ? { ...out, [key]: s[key] } : out, {}) };
  },
  head: () => pageHead('Leads','WiFS insurance and mutual fund leads, owners and follow-ups.'),
  loader: ({ context }) => context.queryClient.ensureQueryData(businessQuery()),
  errorComponent: BusinessError, notFoundComponent: BusinessMissing, component: Page,
});
function Page() {
  const { q = '', status = '', due = '', owner = '', category = '', company = '', product = '', source = '' } = Route.useSearch(); const navigate = useNavigate();
  return <LeadsView search={q} status={status} due={due} owner={owner} category={category} company={company} product={product} source={source} change={(n) => navigate({ to: '/leads', search: {
    ...(n.q ? { q: n.q } : {}), ...(n.status ? { status: n.status } : {}), ...(n.due ? { due: n.due } : {}), ...(n.owner ? { owner: n.owner } : {}),
    ...(n.category ? { category: n.category } : {}), ...(n.company ? { company: n.company } : {}), ...(n.product ? { product: n.product } : {}), ...(n.source ? { source: n.source } : {}),
  }, replace: true })} />;
}
