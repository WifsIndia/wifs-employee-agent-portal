import { createFileRoute } from "@tanstack/react-router";
import { businessQuery } from "@/lib/business.queries";
import { pageHead } from "@/lib/meta";
import { CustomerView, BusinessError, BusinessMissing } from "@/components/business/Views";
export const Route = createFileRoute("/_authenticated/customers/$customerId")({ head: () => pageHead('Customer Profile','WiFS customer contacts, linked leads and interaction timeline.'), loader: ({ context }) => context.queryClient.ensureQueryData(businessQuery()), errorComponent: BusinessError, notFoundComponent: BusinessMissing, component: Page });
function Page() { const { customerId } = Route.useParams(); return <CustomerView id={customerId} />; }