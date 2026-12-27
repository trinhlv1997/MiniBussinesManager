import type { RetroColumn, RetroStatus } from "@shared/retro";

/**
 * Cỡ chữ của trang Retro (người dùng mắt kém). Mọi cỡ nhân với --retro-scale (nút A− / A+); ở mức nhỏ nhất:
 * tiêu đề 40px, tên cột 32px, nội dung thẻ và PIC 22px, nút và ô nhập 20px, cao tối thiểu 48px.
 * Biến đặt trên <html> để cả hộp thoại (render ngoài trang) cũng to theo.
 */
// Tailwind chỉ nhận lớp viết nguyên văn trong mã nguồn, nên các cỡ chữ được viết đầy đủ (không ghép chuỗi).
export const RT = {
  title: "text-[length:calc(40px*var(--retro-scale,1))] leading-tight",
  column: "text-[length:calc(32px*var(--retro-scale,1))] leading-tight",
  text: "text-[length:calc(22px*var(--retro-scale,1))] leading-snug",
  meta: "text-[length:calc(20px*var(--retro-scale,1))] leading-snug",
  /** Nút: chữ 20px, cao ≥ 48px, xuống dòng thay vì tràn. */
  button:
    "h-auto min-h-12 whitespace-normal px-4 py-2 text-[length:calc(20px*var(--retro-scale,1))] [&_svg:not([class*='size-'])]:size-[1.1em]",
  /** Ô nhập / chọn (thẻ HTML gốc để chữ to đúng cỡ, kể cả danh sách chọn trên điện thoại). */
  control:
    "block w-full min-h-12 rounded-lg border border-input bg-background px-3 py-2 text-foreground text-[length:calc(20px*var(--retro-scale,1))] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive",
  label: "font-semibold text-[length:calc(20px*var(--retro-scale,1))]",
};

/** Hộp thoại chữ to: tiêu đề 26px, mô tả 20px, nút Đóng (×) 48px. */
export const RETRO_DIALOG = {
  content: "[&>button:last-child]:size-12 [&>button:last-child_svg]:size-7",
  title: "pr-12 text-[length:calc(26px*var(--retro-scale,1))] leading-tight font-bold",
  description: "text-[length:calc(20px*var(--retro-scale,1))] leading-snug text-foreground/80 [overflow-wrap:anywhere]",
};

/** Màu cột: nền nhạt, chữ đậm màu (tương phản ≥ 4.5:1 theo WCAG AA), có bản tối. */
export const COLUMN_STYLES: Record<RetroColumn, { column: string; heading: string; card: string }> = {
  issue: {
    column: "bg-pink-50 border-pink-200 dark:bg-pink-950/40 dark:border-pink-900",
    heading: "text-pink-900 dark:text-pink-100",
    card: "border-l-pink-600",
  },
  achieved: {
    column: "bg-green-50 border-green-200 dark:bg-green-950/40 dark:border-green-900",
    heading: "text-green-900 dark:text-green-100",
    card: "border-l-green-700",
  },
  goal: {
    column: "bg-blue-50 border-blue-200 dark:bg-blue-950/40 dark:border-blue-900",
    heading: "text-blue-900 dark:text-blue-100",
    card: "border-l-blue-700",
  },
};

export const STATUS_STYLES: Record<RetroStatus, string> = {
  todo: "bg-slate-100 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600",
  doing: "bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-900 dark:text-amber-50 dark:border-amber-700",
  done: "bg-green-100 text-green-950 border-green-300 dark:bg-green-900 dark:text-green-50 dark:border-green-700",
};
