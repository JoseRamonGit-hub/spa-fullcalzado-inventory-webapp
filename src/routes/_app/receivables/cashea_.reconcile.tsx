import { can, useAuthStore } from "@/features/auth";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ReconcileCasheaReportPage } from "@/features/cashea/reconcile-cashea-report-page";

export const Route = createFileRoute("/_app/receivables/cashea_/reconcile")({
  beforeLoad: () => {
    if (!can(useAuthStore.getState().user, "cashea.manage")) {
      throw redirect({ to: "/receivables/cashea" });
    }
  },
  component: ReconcileCasheaReportPage,
});
