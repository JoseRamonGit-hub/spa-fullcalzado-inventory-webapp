import { getRelevantCasheaOrder } from "@/features/cashea";
import type { InventoryMovement, InventoryMovementWithRelations } from "@/types";

export type MovementTypeSource = Pick<InventoryMovement, "type" | "return_id"> & {
  is_replacement_exit?: boolean;
  sales?: InventoryMovementWithRelations["sales"];
};

export function isMovementReplacementExit(movement: MovementTypeSource): boolean {
  return (
    movement.type === "exit" &&
    Boolean(movement.return_id || movement.is_replacement_exit || movement.sales?.replacement_returns?.length)
  );
}

export function getMovementCasheaOrder(movement: Pick<InventoryMovementWithRelations, "sales" | "returns">) {
  const fromSale = getRelevantCasheaOrder(movement.sales?.cashea_orders);
  if (fromSale) return fromSale;

  const originOrder = movement.returns?.origin_cashea_order;
  if (originOrder && (originOrder.status !== "voided" || originOrder.void_reason === "customer_return")) {
    return originOrder;
  }

  return getRelevantCasheaOrder(movement.returns?.origin_sale?.cashea_orders);
}

export function getMovementTypeInfo(movement: MovementTypeSource) {
  const { type } = movement;
  const isExchangeExit = isMovementReplacementExit(movement);

  if (type === "entry") {
    return {
      variant: "success" as const,
      label: "Entrada",
      title: "Entrada de inventario",
    };
  }

  if (type === "return") {
    return {
      variant: "refund" as const,
      label: "Entrada",
      reason: "Devolución",
      title: "Entrada por devolución",
      showReturnIcon: true,
    };
  }

  if (type === "edit") {
    return {
      variant: "edit" as const,
      label: "Ajuste",
      title: "Ajuste por edición",
    };
  }

  if (type === "activation") {
    return {
      variant: "success" as const,
      label: "Activación",
      title: "Producto activado",
    };
  }

  if (type === "deactivation") {
    return {
      variant: "destructive" as const,
      label: "Desactivación",
      title: "Producto desactivado",
    };
  }

  if (isExchangeExit) {
    return {
      variant: "exchange" as const,
      label: "Salida",
      reason: "Cambio",
      title: "Salida por cambio",
      showReturnIcon: true,
    };
  }

  return {
    variant: "destructive" as const,
    label: "Salida",
    reason: "Venta",
    title: "Salida por venta",
  };
}

export function getMovementSignedQuantity(movement: Pick<InventoryMovement, "type" | "quantity">): number | null {
  if (movement.type === "activation" || movement.type === "deactivation") return null;
  if (movement.type === "entry" || movement.type === "return") return movement.quantity;
  return movement.type === "exit" ? -movement.quantity : movement.quantity;
}
