import { lazy, Suspense, useState, type ReactNode } from "react";
import { Outlet } from "@tanstack/react-router";
import { Store } from "lucide-react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppTopbar } from "@/components/layout/app-topbar";
import { BottomBar } from "@/components/layout/bottom-bar";
import { OfflineBanner } from "@/components/layout/offline-banner";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { useAuthStore, useCan, useLogout } from "@/features/auth";
import { BusinessTransitionOverlay, useBusinessDocumentTitle, useBusinessStore } from "@/features/business";
import { useModalStore } from "@/components/modals/store/use-modal-store";
import { preloadInModal, preloadOutModal, preloadReturnModal } from "@/components/modals/preload";
import { useSidebarStore } from "@/components/layout/store/use-sidebar-store";

const InModal = lazy(() => preloadInModal().then((module) => ({ default: module.InModal })));
const OutModal = lazy(() => preloadOutModal().then((module) => ({ default: module.OutModal })));
const ReturnModal = lazy(() => preloadReturnModal().then((module) => ({ default: module.ReturnModal })));

function MountOnFirstOpen({ open, children }: { open: boolean; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  return open || opened ? <Suspense fallback={null}>{children}</Suspense> : null;
}

export function AppLayout() {
  const { user, sessionEpoch } = useAuthStore();
  const canOperate = useCan("operations.use");
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  const logout = useLogout();
  if (!user) return null;
  if (!canOperate) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <div className="flex max-w-sm min-w-0 flex-col items-center gap-3 text-center">
          <Store className="text-muted-foreground size-6" aria-hidden="true" />
          <h1 className="font-heading text-lg font-semibold">Sin negocio asignado</h1>
          <p className="text-sm wrap-anywhere">
            {user.fullname} · {user.email}
          </p>
          <p className="text-muted-foreground text-sm">
            Pide a un administrador que te asigne un negocio para acceder a los módulos operativos.
          </p>
          <Button variant="outline" onClick={() => logout.mutate()}>
            Cerrar sesión
          </Button>
        </div>
      </main>
    );
  }
  if (!businessId || !user.businessIds.includes(businessId)) return null;
  return (
    <>
      <AuthorizedLayout key={`${sessionEpoch}:${businessId}`} />
      <BusinessTransitionOverlay key={sessionEpoch} />
    </>
  );
}

function AuthorizedLayout() {
  const isInModalOpen = useModalStore((state) => state.isInModalOpen);
  const isOutModalOpen = useModalStore((state) => state.isOutModalOpen);
  const isReturnModalOpen = useModalStore((state) => state.isReturnModalOpen);
  const returnModalOrigin = useModalStore((state) => state.returnModalOrigin);
  const setInModalOpen = useModalStore((state) => state.setInModalOpen);
  const setOutModalOpen = useModalStore((state) => state.setOutModalOpen);
  const setReturnModalOpen = useModalStore((state) => state.setReturnModalOpen);
  const sidebarOpen = useSidebarStore((state) => state.open);
  const setSidebarOpen = useSidebarStore((state) => state.setOpen);
  useBusinessDocumentTitle();

  return (
    <SidebarProvider className="h-dvh" open={sidebarOpen} onOpenChange={setSidebarOpen}>
      <AppSidebar />
      <SidebarInset className="bg-card overflow-hidden shadow-sm">
        <AppTopbar />

        <OfflineBanner />

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden pb-(--bottombar-height) md:pb-0">
          <Outlet />
        </div>
      </SidebarInset>

      <BottomBar />

      <MountOnFirstOpen open={isInModalOpen}>
        <InModal isOpen={isInModalOpen} onOpenChange={setInModalOpen} />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={isOutModalOpen}>
        <OutModal isOpen={isOutModalOpen} onOpenChange={setOutModalOpen} />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={isReturnModalOpen}>
        <ReturnModal isOpen={isReturnModalOpen} onOpenChange={setReturnModalOpen} origin={returnModalOrigin} />
      </MountOnFirstOpen>
    </SidebarProvider>
  );
}
