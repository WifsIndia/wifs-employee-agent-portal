import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/meta";
import { RequireRole, PageHeader } from "@/components/AppShell";
import { PartnersAdmin } from "@/components/partners/PartnersAdmin";

export const Route = createFileRoute("/_authenticated/partners")({
  head: () => pageHead("Partners & Products", "Partner companies, categories and products."),
  component: PartnersPage,
});

function PartnersPage() {
  return (
    <RequireRole roles={["super_admin", "admin"]}>
      <PageHeader title="Partners & Products" description="Insurers, mutual fund houses, banks and NBFCs, with the categories and products they offer" />
      <PartnersAdmin />
    </RequireRole>
  );
}
