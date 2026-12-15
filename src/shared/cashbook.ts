/**
 * Sổ thu - chi nội bộ (chỉ Admin): các khoản thu / chi ngoài phiếu kho như tiền điện, nước, mạng, thuê mặt bằng…
 * Ghi tay, không tự lấy doanh thu bán hàng hay tiền nhập hàng từ Quản lý kho (đã có ở Báo cáo).
 */
export const CASHBOOK_TYPES = ["income", "expense"] as const;
export type CashbookType = (typeof CASHBOOK_TYPES)[number];
export const CASHBOOK_TYPE_LABELS: Record<CashbookType, string> = { income: "Thu", expense: "Chi" };

export const PAYMENT_METHODS = ["cash", "bank"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = { cash: "Tiền mặt", bank: "Chuyển khoản" };
