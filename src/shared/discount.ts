/**
 * Chiết khấu trên phiếu xuất cho khách hàng (không bắt buộc, theo cả hoá đơn). Trừ TRƯỚC thuế:
 *   tiền sau chiết khấu = tiền hàng − chiết khấu
 *   tiền VAT            = tiền sau chiết khấu × thuế suất (shared/vat.ts)
 *   tổng thanh toán     = tiền sau chiết khấu + tiền VAT
 * Nhập theo % (tối đa 2 chữ số thập phân) hoặc theo số tiền. Server luôn tính lại và lưu số tiền chiết
 * khấu vào phiếu, nên danh sách, báo cáo và PDF chỉ cần trừ số tiền đã lưu.
 */
export const DISCOUNT_TYPES = ["percent", "amount"] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export const MAX_DISCOUNT_PERCENT = 100;

/** % → số tiền, làm tròn đến đồng. Đổi % sang phần trăm của phần trăm để tránh sai số số thực. */
export const discountFromPercent = (subtotal: number, percent: number) =>
  Math.floor((subtotal * Math.round(percent * 100) + 5000) / 10000);

/** Chiết khấu của phiếu từ lựa chọn trên form; giá trị trống hoặc 0 là không chiết khấu. */
export function resolveDiscount(subtotal: number, type: DiscountType, value: number | null | undefined) {
  if (!value) return { percent: null, amount: 0 };
  return type === "percent"
    ? { percent: value, amount: discountFromPercent(subtotal, value) }
    : { percent: null, amount: value };
}

export const discountLabel = (percent: number | null) =>
  percent === null ? "Chiết khấu" : `Chiết khấu ${percent.toLocaleString("vi-VN")}%`;
