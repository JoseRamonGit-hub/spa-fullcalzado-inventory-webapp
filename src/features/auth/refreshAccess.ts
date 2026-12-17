import { useModalStore } from "@/components/modals/store/useModalStore";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";
import { authService } from "@/services/authService";
import { useAuthStore } from "./store/useAuthStore";

let latestRequest = 0;

function clearScopedData() {
  useModalStore.setState(useModalStore.getInitialState());
  queryClient.clear();
}

export function clearSession() {
  useAuthStore.getState().clearAuth();
  useBusinessStore.getState().clear();
  clearScopedData();
}

type RefreshOptions = {
  userId?: string;
  afterAccountEdit?: boolean;
};

export async function refreshAccess({ userId, afterAccountEdit = false }: RefreshOptions = {}) {
  const { user } = useAuthStore.getState();
  if (!user) return false;

  const switchingAccount = userId !== undefined && userId !== user.id;
  if (switchingAccount) clearSession();

  const { sessionEpoch } = useAuthStore.getState();
  const request = ++latestRequest;
  const profile = await authService.getProfile(userId ?? user.id).catch(() => undefined);
  const current = useAuthStore.getState();
  if (current.sessionEpoch !== sessionEpoch || request !== latestRequest) return false;

  if (profile === undefined && !afterAccountEdit) return switchingAccount;
  if (!profile) {
    clearSession();
    await authService.logout();
    return true;
  }

  current.setAuth(profile);
  if (useAuthStore.getState().sessionEpoch === sessionEpoch) return false;

  if (!switchingAccount) clearScopedData();
  useBusinessStore.getState().syncBusinessContext(profile, profile.businessIds);
  return true;
}
