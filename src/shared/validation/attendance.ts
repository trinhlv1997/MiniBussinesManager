import { z } from "zod";
import { vnToday } from "../format";
import { TIME_OF_DAY, idParam, pastOrTodayDate, requiredText, timeOfDay } from "./common";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Tháng `YYYY-MM`; bỏ trống = tháng hiện tại. */
export const timesheetQuery = z.object({
  month: z.preprocess(
    (value) => (value === "" || value === undefined ? vnToday().slice(0, 7) : value),
    z.string().regex(MONTH, "Tháng không hợp lệ"),
  ),
});

/** Admin nhập tay / sửa một ngày chấm công (giờ Việt Nam, HH:MM). */
export const attendanceRecordSchema = z
  .object({
    employeeId: idParam,
    workDate: pastOrTodayDate,
    checkIn: timeOfDay("giờ vào"),
    checkOut: z
      .string()
      .nullish()
      .transform((value) => value || null)
      .refine((value) => value === null || TIME_OF_DAY.test(value), "Giờ ra không hợp lệ (HH:MM)"),
    note: requiredText("lý do", 200),
  })
  .refine((value) => value.checkOut === null || value.checkOut > value.checkIn, {
    path: ["checkOut"],
    message: "Giờ ra phải sau giờ vào",
  });

export type TimesheetQuery = z.output<typeof timesheetQuery>;
export type AttendanceRecordInput = z.output<typeof attendanceRecordSchema>;
export type AttendanceRecordFormValues = z.input<typeof attendanceRecordSchema>;
