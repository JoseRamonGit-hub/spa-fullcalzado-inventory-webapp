import { useMutation, useQueryClient } from "@tanstack/react-query";
import { can, refreshAccess, useAuthStore } from "@/features/auth";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { businessKeys } from "@/features/business";
import { usersService } from "@/services/users-service";
import type { CreateUserInput, UpdateUserInput } from "@/types";
import { userKeys } from "./use-user-queries";

export function useCreateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateUserInput) => usersService.createUser(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: userKeys.managed() });
      await queryClient.invalidateQueries({ queryKey: businessKeys.all });
      toast.success("Usuario creado correctamente.");
    },
    onError: (error) => toast.error(error.message),
  });
}

export function useUpdateUser() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateUserInput) => usersService.updateUser(input),
    onSuccess: async (user) => {
      const editingOwnAccount = useAuthStore.getState().user?.id === user.id;
      if (editingOwnAccount && (await refreshAccess({ afterAccountEdit: true }))) {
        await router.invalidate();
      }

      const currentUser = useAuthStore.getState().user;
      if (can(currentUser, "users.manage")) {
        await queryClient.invalidateQueries({ queryKey: userKeys.managed() });
      }
      if (currentUser) {
        await queryClient.invalidateQueries({ queryKey: businessKeys.all });
      }
      toast.success("Usuario actualizado correctamente.");
    },
    onError: (error) => toast.error(error.message),
  });
}
