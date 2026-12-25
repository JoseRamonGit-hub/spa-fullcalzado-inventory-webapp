import { useEffect, useRef } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { SportShoe } from "lucide-react";
import { toast } from "sonner";
import { useBusinesses } from "@/features/business/hooks/use-business-queries";
import { useBusinessTransitionStore } from "@/features/business/store/use-business-transition-store";
import { getBusinessIconStyle, getBusinessTheme } from "@/features/business/utils/business-theme";

const MINIMUM_VISIBLE_TIME = 1000;
const MAXIMUM_VISIBLE_TIME = 3000;
const FADE_OUT_TIME = 180;
const TENANT_QUERY_ROOTS = new Set([
  "dashboard",
  "products",
  "movements",
  "transactions",
  "returns",
  "cash-closes",
  "cashea",
  "exchangeRate",
]);

export function BusinessTransitionOverlay() {
  const overlay = useRef<HTMLDivElement>(null);
  const targetBusinessId = useBusinessTransitionStore((state) => state.targetBusinessId);
  const targetBusinessName = useBusinessTransitionStore((state) => state.targetBusinessName);
  const startedAt = useBusinessTransitionStore((state) => state.startedAt);
  const finishTransition = useBusinessTransitionStore((state) => state.finishTransition);
  const { data: businesses = [] } = useBusinesses();
  const targetBusiness = businesses.find((business) => business.id === targetBusinessId) ?? null;
  const targetTheme = getBusinessTheme(targetBusiness);
  const activeBusinessFetches = useIsFetching({
    predicate: (query) =>
      !!targetBusinessId &&
      typeof query.queryKey[0] === "string" &&
      TENANT_QUERY_ROOTS.has(query.queryKey[0]) &&
      query.queryKey[1] === targetBusinessId,
  });

  useEffect(() => {
    if (!targetBusinessName || startedAt === null) return;

    const elapsed = Date.now() - startedAt;
    const deadline = Math.max(0, MAXIMUM_VISIBLE_TIME - elapsed);
    const fadeTime = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : Math.min(FADE_OUT_TIME, deadline);
    const remaining = activeBusinessFetches ? deadline : Math.max(fadeTime, MINIMUM_VISIBLE_TIME - elapsed);
    const fadeOut = overlay.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], {
      delay: remaining - fadeTime,
      duration: fadeTime,
      easing: "ease-in",
      fill: "forwards",
    });
    void fadeOut?.finished?.catch(() => undefined);
    const timer = window.setTimeout(() => {
      finishTransition();
      toast.success(`Ahora estás operando en ${targetBusinessName}`);
    }, remaining);

    return () => {
      fadeOut?.cancel();
      window.clearTimeout(timer);
    };
  }, [activeBusinessFetches, finishTransition, startedAt, targetBusinessName]);

  useEffect(() => () => finishTransition(), [finishTransition]);

  if (!targetBusinessName) return null;

  return (
    <div
      ref={overlay}
      className="bg-background motion-safe:animate-in motion-safe:fade-in fixed inset-0 z-60 flex items-center justify-center overflow-hidden px-6 motion-safe:duration-150"
      role="status"
      aria-live="polite"
      aria-label={`Cambiando a ${targetBusinessName}`}
    >
      <div className="flex max-w-sm flex-col items-center gap-5 text-center">
        <div
          className="relative grid size-24 place-items-center"
          style={{ color: targetTheme.accent }}
          aria-hidden="true"
        >
          <div
            className="absolute size-96 rounded-full"
            style={{ background: `radial-gradient(closest-side, ${targetTheme.accentSurface}, transparent)` }}
          />
          <svg viewBox="0 0 96 96" className="absolute inset-0 size-full fill-none stroke-current" strokeWidth="2">
            <circle cx="48" cy="48" r="46" opacity="0.15" />
            <circle
              cx="48"
              cy="48"
              r="46"
              pathLength="100"
              strokeDasharray="28 72"
              strokeLinecap="round"
              className="origin-center motion-safe:animate-spin"
            />
          </svg>
          <div
            className="relative grid size-16 place-items-center overflow-hidden rounded-[1.25rem] motion-safe:animate-[business-arrive_480ms_ease-out_both]"
            style={getBusinessIconStyle(targetTheme)}
          >
            <SportShoe className="size-8" strokeWidth={1.75} />
            <span className="absolute inset-0 -skew-x-12 bg-linear-to-r from-transparent via-white/25 to-transparent opacity-0 motion-safe:animate-[business-shine_520ms_240ms_ease-out_both]" />
          </div>
        </div>
        <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 relative flex flex-col gap-1 motion-safe:duration-300">
          <p className="text-muted-foreground text-sm">Cambiando de negocio</p>
          <p className="font-heading text-foreground text-xl font-semibold tracking-tight">{targetBusinessName}</p>
        </div>
      </div>
    </div>
  );
}
