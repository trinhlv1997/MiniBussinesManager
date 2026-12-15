/**
 * Bao bì (thùng, hộp, tem, xốp…): kho riêng, tách khỏi kho hàng hoá nên không tính vào doanh thu / báo cáo kho.
 * Tồn bao bì chỉ đổi qua phiếu nhập / xuất dùng / điều chỉnh (kiểm kê) ở màn Bao bì; xuất hàng hoá không tự trừ.
 * Định mức: mỗi sản phẩm khai báo bao bì dùng kèm cho 1 đơn vị, để biết chi phí bao bì nằm trong giá nhập.
 */
export const PACKAGING_MOVEMENT_TYPES = ["import", "export", "adjust"] as const;
export type PackagingMovementType = (typeof PACKAGING_MOVEMENT_TYPES)[number];
export const PACKAGING_MOVEMENT_LABELS: Record<PackagingMovementType, string> = {
  import: "Nhập bao bì",
  export: "Xuất dùng",
  adjust: "Kiểm kê (điều chỉnh)",
};

export const PACKAGING_UNITS = ["Cái", "Hộp", "Thùng", "Túi", "Tờ", "Cuộn", "Mét", "Kg", "Bộ"] as const;

/** Số loại bao bì tối đa trong định mức của một sản phẩm. */
export const MAX_PACKAGING_LINES = 20;

/** Chi phí bao bì của 1 đơn vị sản phẩm theo định mức (làm tròn đồng). */
export const packagingCostOf = (lines: { quantity: number; unitCost: number }[]) =>
  Math.round(lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0));
