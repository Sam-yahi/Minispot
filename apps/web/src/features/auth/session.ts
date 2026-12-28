import type { LoginInput, MeResponse, RegisterInput } from "@minispot/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../../lib/api";

export const sessionKey = ["me"] as const;

/**
 * Who is logged in. The cookie is httpOnly, so the only way to know is to ask
 * the API: null means "not logged in".
 */
export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: async () => {
      try {
        return await api<MeResponse>("/auth/me");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) =>
      api<MeResponse>("/auth/login", { method: "POST", body: input }),
    onSuccess: (me) => queryClient.setQueryData(sessionKey, me),
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      api<MeResponse>("/auth/register", { method: "POST", body: input }),
    onSuccess: (me) => queryClient.setQueryData(sessionKey, me),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSettled: () => {
      // Forget every cached response from this session, then mark "logged out".
      queryClient.clear();
      queryClient.setQueryData(sessionKey, null);
    },
  });
}

export function useSwitchOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (organizationId: string) =>
      api<MeResponse>("/auth/active-organization", { method: "POST", body: { organizationId } }),
    onSuccess: async (me) => {
      // Data from the previous daycare must not be shown: drop it all.
      queryClient.clear();
      queryClient.setQueryData(sessionKey, me);
    },
  });
}
