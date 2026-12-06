import { describe, expect, it } from "vitest";
import { getBusinessRuleErrorMessage, ServiceError, toServiceError } from "./errors";

describe("errors", () => {
  it("convierte un error de Supabase en ServiceError conservando código y mensaje", () => {
    const error = toServiceError({ message: "Ya existe una Orden Cashea", code: "P0001" });

    expect(error).toBeInstanceOf(ServiceError);
    expect(error.message).toBe("Ya existe una Orden Cashea");
    expect(error.code).toBe("P0001");
    expect(toServiceError({ message: "Sin código", code: "" }).code).toBeUndefined();
  });

  it("expone el mensaje del servidor solo para reglas de negocio (P0001) y usa el genérico en otros errores", () => {
    const fallback = "Error genérico";

    expect(getBusinessRuleErrorMessage(new ServiceError("Regla incumplida", "P0001"), fallback)).toBe(
      "Regla incumplida",
    );
    expect(getBusinessRuleErrorMessage(new ServiceError("Error técnico", "42501"), fallback)).toBe(fallback);
    expect(getBusinessRuleErrorMessage(new Error("Fallo de red"), fallback)).toBe(fallback);
  });
});
