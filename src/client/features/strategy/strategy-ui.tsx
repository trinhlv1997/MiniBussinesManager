import {
  Award,
  Factory,
  HeartHandshake,
  Lightbulb,
  MapPinned,
  Megaphone,
  Rocket,
  Store,
  Target,
  TrendingUp,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { StrategyColor, StrategyIcon } from "@shared/strategy";
import { cn } from "@/lib/utils";

export const STRATEGY_ICON_COMPONENTS: Record<StrategyIcon, LucideIcon> = {
  "trending-up": TrendingUp,
  "heart-handshake": HeartHandshake,
  "map-pinned": MapPinned,
  megaphone: Megaphone,
  factory: Factory,
  target: Target,
  users: Users,
  store: Store,
  truck: Truck,
  lightbulb: Lightbulb,
  rocket: Rocket,
  award: Award,
};

/**
 * Lớp Tailwind theo màu tab (phải là chuỗi cố định để Tailwind sinh CSS).
 * solid: tab đang chọn / chip icon; soft: nền nhạt; bar: thanh tiến độ; edge: viền trái thẻ.
 */
export const STRATEGY_COLOR_CLASSES: Record<StrategyColor, { solid: string; soft: string; bar: string; edge: string; swatch: string }> = {
  blue: { solid: "bg-blue-600 text-white", soft: "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200", bar: "bg-blue-500", edge: "border-l-blue-500", swatch: "bg-blue-500" },
  emerald: { solid: "bg-emerald-600 text-white", soft: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200", bar: "bg-emerald-500", edge: "border-l-emerald-500", swatch: "bg-emerald-500" },
  amber: { solid: "bg-amber-500 text-amber-950", soft: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200", bar: "bg-amber-500", edge: "border-l-amber-500", swatch: "bg-amber-500" },
  rose: { solid: "bg-rose-600 text-white", soft: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200", bar: "bg-rose-500", edge: "border-l-rose-500", swatch: "bg-rose-500" },
  violet: { solid: "bg-violet-600 text-white", soft: "bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200", bar: "bg-violet-500", edge: "border-l-violet-500", swatch: "bg-violet-500" },
  cyan: { solid: "bg-cyan-600 text-white", soft: "bg-cyan-50 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200", bar: "bg-cyan-500", edge: "border-l-cyan-500", swatch: "bg-cyan-500" },
  orange: { solid: "bg-orange-500 text-white", soft: "bg-orange-50 text-orange-800 dark:bg-orange-950 dark:text-orange-200", bar: "bg-orange-500", edge: "border-l-orange-500", swatch: "bg-orange-500" },
  slate: { solid: "bg-slate-600 text-white", soft: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200", bar: "bg-slate-500", edge: "border-l-slate-500", swatch: "bg-slate-500" },
};

export function StrategyIconChip({ icon, color, size = "md" }: { icon: StrategyIcon; color: StrategyColor; size?: "sm" | "md" | "lg" }) {
  const Icon = STRATEGY_ICON_COMPONENTS[icon];
  const box = { sm: "size-6", md: "size-8", lg: "size-11" }[size];
  const glyph = { sm: "size-3.5", md: "size-4", lg: "size-5" }[size];
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-lg", box, STRATEGY_COLOR_CLASSES[color].solid)}>
      <Icon className={glyph} aria-hidden />
    </span>
  );
}

/** Số KPI: tối đa 2 chữ số thập phân, dấu phân cách kiểu Việt Nam (1.250.000 / 12,5). */
export const formatKpi = (value: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(value);
