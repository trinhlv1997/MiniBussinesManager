import { z } from "zod";
import { DEFAULT_RETRO_SLOGAN, RETRO_COLUMNS, RETRO_STATUSES } from "../retro";
import { dateString, idParam, optionalId, queryId, requiredText } from "./common";

const column = z.enum(RETRO_COLUMNS, "Cột không hợp lệ");

/**
 * PIC: đúng một trong ba cách (tài khoản, cả team "All", hoặc tên dạng chữ khi chưa có tài khoản).
 * Bỏ trống cả ba = chưa có người phụ trách.
 */
const pic = {
  picUserId: optionalId,
  picAll: z.boolean().default(false),
  picName: z
    .string()
    .trim()
    .max(100, "Tối đa 100 ký tự")
    .nullish()
    .transform((value) => value || null),
};

export const retroCardSchema = z
  .object({
    column,
    content: requiredText("nội dung", 1000),
    ...pic,
    progress: z.preprocess(
      (value) => (value === "" || value === undefined ? null : value),
      z.coerce.number("Tiến độ không hợp lệ").int("Tiến độ là số nguyên").min(0, "Từ 0 đến 100").max(100, "Từ 0 đến 100").nullable(),
    ),
    status: z.enum(RETRO_STATUSES, "Trạng thái không hợp lệ"),
  })
  .superRefine((value, context) => {
    if ([value.picUserId !== null, value.picAll, value.picName !== null].filter(Boolean).length > 1) {
      context.addIssue({ code: "custom", path: ["picUserId"], message: "Chọn một người phụ trách, hoặc All, hoặc nhập tên" });
    }
  });

export const retroCardCreateSchema = retroCardSchema.and(z.object({ periodId: idParam }));

/** Kéo thả: chuyển sang cột `column`, đứng ngay trước thẻ `beforeId` (null = cuối cột). */
export const retroMoveSchema = z.object({ column, beforeId: optionalId });

export const retroPeriodSchema = z.object({
  name: requiredText("tên kỳ", 100),
  retroDate: dateString,
  slogan: z
    .string()
    .trim()
    .max(200, "Tối đa 200 ký tự")
    .nullish()
    .transform((value) => value || DEFAULT_RETRO_SLOGAN),
  /** Thẻ chưa xong của kỳ trước được chép sang kỳ mới. */
  copyCardIds: z.array(idParam).max(500).default([]),
});

export const retroTaskSchema = z.object({
  title: requiredText("tiêu đề", 200),
  assigneeId: idParam,
  dueDate: dateString,
});

export const retroCardsQuery = z.object({ periodId: queryId });

export type RetroCardInput = z.infer<typeof retroCardSchema>;
export type RetroCardFormValues = z.input<typeof retroCardSchema>;
export type RetroCardCreateInput = z.infer<typeof retroCardCreateSchema>;
export type RetroMoveInput = z.infer<typeof retroMoveSchema>;
export type RetroPeriodInput = z.infer<typeof retroPeriodSchema>;
export type RetroTaskInput = z.infer<typeof retroTaskSchema>;
