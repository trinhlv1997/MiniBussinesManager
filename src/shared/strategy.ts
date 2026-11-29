/**
 * Màn hình "Chiến lược": mỗi chiến lược là một tab có màu và icon riêng. Màu / icon chọn từ danh sách
 * cố định (lưu mã, không lưu mã màu tuỳ ý) để giao diện luôn đọc rõ ở cả chế độ sáng và tối.
 */
export const STRATEGY_COLORS = ["blue", "emerald", "amber", "rose", "violet", "cyan", "orange", "slate"] as const;
export type StrategyColor = (typeof STRATEGY_COLORS)[number];
export const STRATEGY_COLOR_LABELS: Record<StrategyColor, string> = {
  blue: "Xanh dương",
  emerald: "Xanh lá",
  amber: "Vàng",
  rose: "Hồng đỏ",
  violet: "Tím",
  cyan: "Xanh ngọc",
  orange: "Cam",
  slate: "Xám",
};

/** Mã icon (lucide) được phép chọn; giao diện ánh xạ sang component. */
export const STRATEGY_ICONS = [
  "trending-up",
  "heart-handshake",
  "map-pinned",
  "megaphone",
  "factory",
  "target",
  "users",
  "store",
  "truck",
  "lightbulb",
  "rocket",
  "award",
] as const;
export type StrategyIcon = (typeof STRATEGY_ICONS)[number];

/** Tối đa số tab, số mục tiêu và số việc mỗi tab (giữ màn hình gọn, truy vấn nhẹ). */
export const MAX_STRATEGIES = 20;
export const MAX_STRATEGY_ITEMS = 50;
