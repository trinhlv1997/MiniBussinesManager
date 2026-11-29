import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Strategy } from "@shared/types";
import { apiRequest } from "@/lib/api";

export const STRATEGIES_KEY = ["strategies"] as const;

export function useStrategies() {
  return useQuery({ queryKey: STRATEGIES_KEY, queryFn: () => apiRequest<Strategy[]>("/strategies") });
}

/** Mọi thao tác ghi đều tải lại danh sách tab (dữ liệu nhỏ, một request). */
export function useStrategyMutation<V>(request: (variables: V) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: request, onSettled: () => client.invalidateQueries({ queryKey: STRATEGIES_KEY }) });
}

/** Thao tác dạng form (useSaveForm): `{ id?, body }`, id = tab / mục đang sửa. */
export function useSaveStrategyItem(path: (id?: number) => string) {
  return useStrategyMutation(({ id, body }: { id?: number; body: unknown }) =>
    apiRequest<Strategy>(path(id), { method: id ? "PUT" : "POST", body }),
  );
}

export function useOwnerOptions(enabled: boolean) {
  const query = useQuery({
    queryKey: [...STRATEGIES_KEY, "owners"],
    queryFn: () => apiRequest<{ id: number; code: string; fullName: string }[]>("/strategies/owners"),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
  return (query.data ?? []).map((employee) => ({ value: String(employee.id), label: `${employee.code} · ${employee.fullName}` }));
}
