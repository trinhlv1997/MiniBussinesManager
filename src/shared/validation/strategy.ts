import { z } from "zod";
import { MAX_STRATEGIES, STRATEGY_COLORS, STRATEGY_ICONS } from "../strategy";
import { idParam, optionalDate, optionalId, optionalText, requiredText } from "./common";

export const strategySchema = z.object({
  name: requiredText("tên chiến lược", 60),
  color: z.enum(STRATEGY_COLORS, "Chọn màu"),
  icon: z.enum(STRATEGY_ICONS, "Chọn icon"),
  description: optionalText(5000),
  hidden: z.boolean().default(false),
});

/** Thứ tự tab sau khi kéo thả: danh sách id theo thứ tự mới. */
export const strategyOrderSchema = z.object({ ids: z.array(idParam).min(1).max(MAX_STRATEGIES) });

const kpiNumber = z
  .number("Vui lòng nhập số")
  .min(0, "Không được âm")
  .max(1_000_000_000_000, "Số quá lớn");

/** Mục tiêu / KPI: chỉ tiêu và kết quả hiện tại cùng đơn vị (vd: 500 triệu đồng, 30 đại lý, 20%). */
export const strategyGoalSchema = z.object({
  title: requiredText("tên mục tiêu", 200),
  unit: optionalText(30),
  target: kpiNumber.refine((value) => value > 0, "Chỉ tiêu phải lớn hơn 0"),
  current: kpiNumber.default(0),
});

/** Kế hoạch hành động: việc cần làm, người phụ trách (hồ sơ nhân viên), hạn, đã xong. */
export const strategyActionSchema = z.object({
  title: requiredText("việc cần làm", 300),
  ownerEmployeeId: optionalId,
  dueDate: optionalDate,
  done: z.boolean().default(false),
});

/** Một bước trong bảng quy trình; ghi chú theo loại khách để trống = áp dụng chung. */
export const strategyStepSchema = z.object({
  title: requiredText("tên bước", 120),
  description: optionalText(1000),
  timing: optionalText(120),
  output: optionalText(500),
  nppNote: optionalText(500),
  dealerNote: optionalText(500),
  retailNote: optionalText(500),
  optional: z.boolean().default(false),
});

export const stepMoveSchema = z.object({ direction: z.enum(["up", "down"]) });

export type StrategyStepInput = z.output<typeof strategyStepSchema>;
export type StrategyStepFormValues = z.input<typeof strategyStepSchema>;
export type StrategyInput = z.output<typeof strategySchema>;
export type StrategyFormValues = z.input<typeof strategySchema>;
export type StrategyGoalInput = z.output<typeof strategyGoalSchema>;
export type StrategyGoalFormValues = z.input<typeof strategyGoalSchema>;
export type StrategyActionInput = z.output<typeof strategyActionSchema>;
export type StrategyActionFormValues = z.input<typeof strategyActionSchema>;
