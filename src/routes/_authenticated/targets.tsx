import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/meta";
import { PageHeader, RequireModule } from "@/components/AppShell";
import { HelpLink } from "@/components/help/HelpUI";
import { TargetsPage } from "@/components/targets/Targets";

export const Route = createFileRoute("/_authenticated/targets")({
  head: () => pageHead("Targets", "Conversion and business targets with live progress."),
  component: () => (
    <RequireModule module="targets">
      <PageHeader title="Targets" description="Conversion and business targets with live progress from converted leads" />
      <HelpLink guideIds={["my-target"]} />
      <TargetsPage />
    </RequireModule>
  ),
});
