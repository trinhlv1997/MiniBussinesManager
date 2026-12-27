import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Paginated } from "@shared/api";
import type { DiscountTier, PricingSettings } from "@shared/pricing-calc";
import type { PriceChange, PricingCandidate, PricingMatrix, PricingProduct } from "@shared/types";
import { apiRequest } from "@/lib/api";
import { refreshAfterChange, toQueryString } from "@/lib/resource";

/** Mọi dữ liệu Bảng giá dùng chung khoá "pricing"; sửa giá còn làm mới Sản phẩm (giá bán nằm ở bảng products). */
export const PRICING_KEY = "pricing";

export function usePricingProducts(params: { search?: string; status?: string; categoryId?: string } = {}) {
  return useQuery({
    queryKey: [PRICING_KEY, "products", params],
    queryFn: () => apiRequest<PricingProduct[]>(`/pricing/products${toQueryString(params)}`),
    placeholderData: keepPreviousData,
  });
}

export const useDiscountTiers = () =>
  useQuery({ queryKey: [PRICING_KEY, "tiers"], queryFn: () => apiRequest<DiscountTier[]>("/pricing/discount-tiers") });

/** Chỉ Quản trị đọc được (Quản lý / Nhân viên bị 403), nên truyền `enabled = false` cho họ. */
export const usePricingSettings = (enabled = true) =>
  useQuery({ queryKey: [PRICING_KEY, "settings"], queryFn: () => apiRequest<PricingSettings>("/pricing/settings"), enabled });

export const usePricingMatrix = (categoryId?: string) =>
  useQuery({
    queryKey: [PRICING_KEY, "matrix", categoryId ?? ""],
    queryFn: () => apiRequest<PricingMatrix>(`/pricing/matrix${toQueryString({ categoryId })}`),
    placeholderData: keepPreviousData,
  });

export const usePricingCandidates = (enabled: boolean) =>
  useQuery({ queryKey: [PRICING_KEY, "candidates"], queryFn: () => apiRequest<PricingCandidate[]>("/pricing/candidates"), enabled });

export function usePriceHistory(page: number) {
  return useQuery({
    queryKey: [PRICING_KEY, "history", page],
    queryFn: () => apiRequest<Paginated<PriceChange>>(`/pricing/history${toQueryString({ page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });
}

/** Ghi dữ liệu Bảng giá rồi làm mới mọi màn hình liên quan. */
export function usePricingMutation<TBody>(path: (body: TBody) => string, method: "POST" | "PUT" = "PUT") {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) => apiRequest<unknown>(path(body), { method, body }),
    onSuccess: () => refreshAfterChange(client, PRICING_KEY, "products"),
  });
}
