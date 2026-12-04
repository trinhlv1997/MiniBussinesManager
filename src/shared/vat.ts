/**
 * Thuế VAT của phiếu nhập / xuất kho. Đơn giá trên phiếu luôn là giá CHƯA thuế:
 *   tiền hàng = Σ số lượng × đơn giá
 *   tiền VAT  = tiền hàng × thuế suất / 100, làm tròn đến đồng (từ 0,5 trở lên làm tròn lên)
 *   tổng thanh toán = tiền hàng + tiền VAT
 * Doanh thu và lợi nhuận gộp tính GỒM VAT (tổng thanh toán; công ty quyết toán thuế riêng).
 * Giá vốn và giá trị tồn kho vẫn theo giá nhập của sản phẩm.
 * Công thức này phải khớp với SQL trong worker (vatAmountSql) để giao diện và báo cáo ra cùng một số.
 */
export const MAX_VAT_RATE = 100;

export const vatAmountOf = (subtotal: number, rate: number | null | undefined) =>
  rate ? Math.floor((subtotal * rate + 50) / 100) : 0;

export const vatLabel = (rate: number) => `VAT ${rate.toLocaleString("vi-VN")}%`;
