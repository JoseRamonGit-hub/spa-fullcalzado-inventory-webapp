import { can } from "@/features/auth/permissions";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { ReconcileCasheaReportPage } from "@/features/cashea/reconcile-cashea-report-page";

export const Route = createFileRoute("/_app/receivables/cashea_/reconcile")({
  beforeLoad: () => {
    if (!can(useAuthStore.getState().user, "cashea.manage")) {
      throw redirect({ to: "/receivables/cashea" });
    }
  },
  component: ReconcileCasheaReportPage,
});
