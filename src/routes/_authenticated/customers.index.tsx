import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { businessQuery } from "@/lib/business.queries";
import { pageHead } from "@/lib/meta";
import { CustomersView, BusinessError, BusinessMissing } from "@/components/business/Views";
export const Route = createFileRoute("/_authenticated/customers/")({ validateSearch: (s: Record<string, unknown>): { q?: string } => typeof s['q'] === 'string' ? { q: s['q'] } : {}, head: () => pageHead('Customers','WiFS customer directory and linked leads.'), loader: ({ context }) => context.queryClient.ensureQueryData(businessQuery()), errorComponent: BusinessError, notFoundComponent: BusinessMissing, component: Page });
function Page() { const { q = '' } = Route.useSearch(); const navigate = useNavigate(); return <CustomersView search={q} setSearch={(q) => navigate({ to: '/customers', search: { q }, replace: true })} />; }