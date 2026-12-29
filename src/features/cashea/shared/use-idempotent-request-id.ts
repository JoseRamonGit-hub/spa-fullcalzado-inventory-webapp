import { useRef } from "react";

export function useIdempotentRequestId() {
  const pendingRequestRef = useRef<{ signature: string; requestId: string } | null>(null);

  function getRequestId(signatureParts: readonly unknown[]): string {
    const signature = JSON.stringify(signatureParts);
    if (pendingRequestRef.current?.signature !== signature) {
      pendingRequestRef.current = { signature, requestId: crypto.randomUUID() };
    }
    return pendingRequestRef.current.requestId;
  }

  function clearRequestId() {
    pendingRequestRef.current = null;
  }

  return { getRequestId, clearRequestId };
}
