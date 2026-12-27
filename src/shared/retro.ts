import type { Role } from "./permissions";

/**
 * Retro công việc: các cột, trạng thái thẻ và quy tắc quyền, dùng chung cho server (chặn thật)
 * và giao diện (ẩn nút). Sửa quy tắc chỉ ở file này.
 */

export const RETRO_COLUMNS = ["issue", "achieved", "goal"] as const;
export type RetroColumn = (typeof RETRO_COLUMNS)[number];
export const RETRO_COLUMN_LABELS: Record<RetroColumn, string> = {
  issue: "Khúc mắc",
  achieved: "Đang đạt được",
  goal: "Hướng tới",
};

export const RETRO_STATUSES = ["todo", "doing", "done"] as const;
export type RetroStatus = (typeof RETRO_STATUSES)[number];
export const RETRO_STATUS_LABELS: Record<RetroStatus, string> = {
  todo: "Chưa làm",
  doing: "Đang làm",
  done: "Xong",
};

export const DEFAULT_RETRO_SLOGAN = "Win Win – Ai ai cũng phải cố gắng";

/** Cỡ chữ: hệ số nhân, mức thấp nhất (1) đã đạt cỡ tối thiểu (nội dung 22px, tên cột 32px, tiêu đề 40px). */
export const RETRO_FONT_SCALES = [1, 1.15, 1.3, 1.5] as const;

/** Quản trị / Quản lý: sửa, xoá mọi thẻ và tạo kỳ mới. */
export const canManageRetro = (role: Role) => role === "admin" || role === "manager";

export type RetroCardOwnership = { createdBy: number | null; picUserId: number | null };

/** Nhân viên chỉ sửa (kể cả kéo sang cột khác / đổi thứ tự) thẻ mình tạo hoặc mình là PIC. */
export const canEditRetroCard = (actor: { id: number; role: Role }, card: RetroCardOwnership) =>
  canManageRetro(actor.role) || card.createdBy === actor.id || card.picUserId === actor.id;

/** Nhân viên không xoá thẻ, kể cả thẻ mình tạo. */
export const canDeleteRetroCard = (role: Role) => canManageRetro(role);
