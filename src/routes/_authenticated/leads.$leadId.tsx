import { createFileRoute } from "@tanstack/react-router";
import { businessQuery } from "@/lib/business.queries";
import { pageHead } from "@/lib/meta";
import { LeadView, BusinessError, BusinessMissing } from "@/components/business/Views";
export const Route = createFileRoute("/_authenticated/leads/$leadId")({ head: () => pageHead('Lead Profile','WiFS lead details and interaction history.'), loader: ({ context }) => context.queryClient.ensureQueryData(businessQuery()), errorComponent: BusinessError, notFoundComponent: BusinessMissing, component: Page });
function Page() { const { leadId } = Route.useParams(); return <LeadView id={leadId} />; }