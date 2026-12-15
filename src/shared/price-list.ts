import type { Role } from "./permissions";
import { canSeeDistributorPrice } from "./permissions";

/**
 * Bảng giá PDF ở màn Sản phẩm, 4 kiểu theo người nhận:
 * full = đủ 3 giá (nội bộ), distributor = gửi NPP, dealer = gửi Đại lý, retail = giá niêm yết (gửi khách lẻ).
 */
export const PRICE_LIST_KINDS = ["full", "distributor", "dealer", "retail"] as const;
export type PriceListKind = (typeof PRICE_LIST_KINDS)[number];

/** Cột giá, theo thứ tự in từ trái sang phải. */
export type PriceColumn = "distributor" | "dealer" | "retail";

export const PRICE_COLUMN_LABELS: Record<PriceColumn, string> = {
  distributor: "Giá NPP",
  dealer: "Giá đại lý",
  retail: "Giá niêm yết",
};

export const PRICE_LIST_KIND_INFO: Record<PriceListKind, { label: string; title: string; columns: PriceColumn[] }> = {
  full: { label: "Đầy đủ (NPP, Đại lý, Niêm yết)", title: "BẢNG GIÁ SẢN PHẨM", columns: ["distributor", "dealer", "retail"] },
  distributor: { label: "NPP (Giá NPP và Giá niêm yết)", title: "BẢNG GIÁ NHÀ PHÂN PHỐI", columns: ["distributor", "retail"] },
  dealer: { label: "Đại lý (Giá đại lý và Giá niêm yết)", title: "BẢNG GIÁ ĐẠI LÝ", columns: ["dealer", "retail"] },
  retail: { label: "Giá niêm yết (chỉ Giá niêm yết)", title: "BẢNG GIÁ NIÊM YẾT", columns: ["retail"] },
};

/** Nhân viên không được xem giá NPP nên chỉ in được bảng giá Đại lý và Giá niêm yết. */
export const priceListKindsFor = (role: Role): PriceListKind[] =>
  canSeeDistributorPrice(role) ? [...PRICE_LIST_KINDS] : PRICE_LIST_KINDS.filter((kind) => !PRICE_LIST_KIND_INFO[kind].columns.includes("distributor"));
