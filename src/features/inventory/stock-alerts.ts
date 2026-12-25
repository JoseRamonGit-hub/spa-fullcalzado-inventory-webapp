export const stockAlertCriteria = {
  low_stock: {
    title: "Stock bajo",
    definition: "Productos activos con 0 a 3 unidades.",
    recommendedOrder: "menor stock primero",
  },
  stagnant: {
    title: "Estancado",
    definition:
      "Productos activos o inactivos con existencias y al menos 30 días completos desde la última venta o salida por cambio. Si nunca hubo salidas, se cuenta desde la primera existencia positiva.",
    recommendedOrder: "mayor tiempo sin salida primero",
  },
} as const;

export function stockQuantityClass({ stock, active }: { stock: number; active: boolean }) {
  if (stock === 0) return "text-destructive";
  return active && stock <= 3 ? "text-warning-foreground dark:text-warning" : "text-foreground";
}

export function formatProductStagnantDays(stagnantDays: number | null): string {
  if (stagnantDays === null) return "—";
  const days = Math.max(0, stagnantDays);
  return `${days} ${days === 1 ? "día" : "días"}`;
}
