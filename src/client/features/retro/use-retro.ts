import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RetroColumn } from "@shared/retro";
import type { RetroCard, RetroPeriod, RetroPerson } from "@shared/types";
import { apiRequest } from "@/lib/api";
import { TASKS_KEY } from "@/features/tasks/use-tasks";

export const RETRO_KEY = "retro";
const cardsKey = (periodId: number | null) => [RETRO_KEY, "cards", periodId] as const;

export function useRetroPeriods() {
  return useQuery({ queryKey: [RETRO_KEY, "periods"], queryFn: () => apiRequest<RetroPeriod[]>("/retro/periods") });
}

export function useRetroPeople() {
  return useQuery({ queryKey: [RETRO_KEY, "people"], queryFn: () => apiRequest<RetroPerson[]>("/retro/people"), staleTime: 5 * 60 * 1000 });
}

export function useRetroCards(periodId: number | null) {
  return useQuery({
    queryKey: cardsKey(periodId),
    queryFn: () => apiRequest<RetroCard[]>(`/retro/cards?periodId=${periodId}`),
    enabled: periodId !== null,
  });
}

function useRefresh() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: [RETRO_KEY] });
}

export function useSaveRetroCard() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id?: number; body: unknown }) =>
      apiRequest<RetroCard>(id ? `/retro/cards/${id}` : "/retro/cards", { method: id ? "PUT" : "POST", body }),
    onSuccess: refresh,
  });
}

export function useDeleteRetroCard() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: number) => apiRequest<null>(`/retro/cards/${id}`, { method: "DELETE" }), onSuccess: refresh });
}

export function useCreateRetroPeriod() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: unknown) => apiRequest<RetroPeriod>("/retro/periods", { body }),
    onSuccess: refresh,
  });
}

export function useCreateRetroTask() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: unknown }) => apiRequest<RetroCard>(`/retro/cards/${id}/task`, { body }),
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: [RETRO_KEY] }), client.invalidateQueries({ queryKey: [TASKS_KEY] })]),
  });
}

/** Thứ tự mới khi thả thẻ ngay trước `beforeId` (null = cuối cột), tính giống server để hiện ngay. */
function placeCard(cards: RetroCard[], id: number, column: RetroColumn, beforeId: number | null): RetroCard[] {
  const others = cards.filter((card) => card.column === column && card.id !== id).sort((a, b) => a.sortOrder - b.sortOrder);
  let sortOrder: number;
  const index = beforeId === null ? -1 : others.findIndex((card) => card.id === beforeId);
  if (index < 0) sortOrder = (others.at(-1)?.sortOrder ?? 0) + 1;
  else if (index === 0) sortOrder = others[0]!.sortOrder - 1;
  else sortOrder = (others[index - 1]!.sortOrder + others[index]!.sortOrder) / 2;
  return cards.map((card) => (card.id === id ? { ...card, column, sortOrder } : card));
}

/** Kéo thả / "Chuyển cột": hiện vị trí mới ngay, lỗi thì trả lại như cũ. */
export function useMoveRetroCard(periodId: number | null) {
  const client = useQueryClient();
  const key = cardsKey(periodId);
  return useMutation({
    mutationFn: ({ id, column, beforeId }: { id: number; column: RetroColumn; beforeId: number | null }) =>
      apiRequest<RetroCard>(`/retro/cards/${id}/move`, { body: { column, beforeId } }),
    onMutate: async ({ id, column, beforeId }) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<RetroCard[]>(key);
      if (previous) client.setQueryData(key, placeCard(previous, id, column, beforeId));
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: [RETRO_KEY] }),
  });
}
