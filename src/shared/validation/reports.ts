import { z } from "zod";
import { DEFAULT_LEAD_FOLLOW_UP_DAYS, MAX_LEAD_FOLLOW_UP_DAYS } from "../leads";
import { MAX_VAT_RATE } from "../vat";
import {
  DEFAULT_SCHEDULE,
  MAX_HOLIDAYS,
  MAX_HOLIDAY_DAYS,
  MAX_MONTH_START_DAY,
  WINDOW_MINUTE_OPTIONS,
  scheduleProblem,
  type Holiday,
  type WorkSchedule,
} from "../attendance";
import { daysBetween } from "../format";
import {
  dateRangeQuery,
  optionalEmail,
  optionalImage,
  optionalPhone,
  optionalText,
  queryId,
  dateString,
  requiredText,
  TIME_OF_DAY,
  timeOfDay,
} from "./common";

export const reportQuery = z
  .object({
    productId: queryId,
    categoryId: queryId,
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .and(dateRangeQuery);

/** Một đợt nghỉ: từ ngày đến ngày (một ngày thì hai ô bằng nhau), kèm tên. */
const holidaySchema = z
  .object({
    from: dateString,
    to: dateString,
    name: requiredText("tên ngày nghỉ", 60),
  })
  .superRefine((value, context) => {
    if (value.to < value.from) context.addIssue({ code: "custom", path: ["to"], message: "Đến ngày phải sau hoặc bằng từ ngày" });
    else if (daysBetween(value.from, value.to) >= MAX_HOLIDAY_DAYS) {
      context.addIssue({ code: "custom", path: ["to"], message: `Mỗi đợt nghỉ tối đa ${MAX_HOLIDAY_DAYS} ngày` });
    }
  });

/** Số IP wifi văn phòng tối đa (vài đường mạng, cả IPv4 và IPv6). */
export const MAX_OFFICE_IPS = 20;

export const settingsSchema = z
  .object({
    companyName: requiredText("tên công ty", 200),
    logo: optionalImage,
    address: optionalText(300),
    phone: optionalPhone,
    email: optionalEmail,
    taxCode: optionalText(20),
    appName: requiredText("tên ứng dụng", 60),
    vatRate: z
      .number("Vui lòng nhập thuế suất VAT")
      .int("Thuế suất VAT phải là số nguyên")
      .min(0, "Thuế suất VAT không được âm")
      .max(MAX_VAT_RATE, `Thuế suất VAT tối đa ${MAX_VAT_RATE}%`),
    vatDefault: z.boolean().default(false),
    leadFollowUpDays: z
      .number("Vui lòng nhập số ngày")
      .int("Số ngày phải là số nguyên")
      .min(1, "Số ngày tối thiểu là 1")
      .max(MAX_LEAD_FOLLOW_UP_DAYS, `Số ngày tối đa là ${MAX_LEAD_FOLLOW_UP_DAYS}`)
      .default(DEFAULT_LEAD_FOLLOW_UP_DAYS),
    attendanceEnabled: z.boolean().default(false),
    /** Ô nhập mỗi dòng một IP (form gửi chuỗi, server lưu và trả về mảng). */
    officeIps: z.preprocess(
      (value) => (typeof value === "string" ? value.split(/[\s,;]+/).filter(Boolean) : value ?? []),
      z.array(z.union([z.ipv4(), z.ipv6()], "IP không hợp lệ")).max(MAX_OFFICE_IPS, `Tối đa ${MAX_OFFICE_IPS} IP`),
    ),
    workMorningStart: timeOfDay("giờ bắt đầu ca sáng").default(DEFAULT_SCHEDULE.morningStart),
    workMorningEnd: timeOfDay("giờ kết thúc ca sáng").default(DEFAULT_SCHEDULE.morningEnd),
    workAfternoonStart: timeOfDay("giờ bắt đầu ca chiều").default(DEFAULT_SCHEDULE.afternoonStart),
    workAfternoonEnd: timeOfDay("giờ kết thúc ca chiều").default(DEFAULT_SCHEDULE.afternoonEnd),
    attendanceWindowMinutes: z.coerce
      .number()
      .refine((value) => (WINDOW_MINUTE_OPTIONS as readonly number[]).includes(value), `Chọn ${WINDOW_MINUTE_OPTIONS.join(", ")} phút`)
      .default(DEFAULT_SCHEDULE.windowMinutes),
    holidays: z
      .array(holidaySchema)
      .max(MAX_HOLIDAYS, `Tối đa ${MAX_HOLIDAYS} ngày nghỉ`)
      .default([])
      .transform((list) => [...list].sort((a, b) => a.from.localeCompare(b.from))),
    workMonthStartDay: z.coerce
      .number("Chọn ngày bắt đầu kỳ công")
      .int()
      .min(1, "Từ ngày 1")
      .max(MAX_MONTH_START_DAY, `Tối đa ngày ${MAX_MONTH_START_DAY}`)
      .default(DEFAULT_SCHEDULE.monthStartDay),
  })
  .superRefine((value, context) => {
    // Ô giờ sai định dạng đã có lỗi riêng; chỉ so thứ tự / khung khi cả 4 giờ hợp lệ.
    const times = [value.workMorningStart, value.workMorningEnd, value.workAfternoonStart, value.workAfternoonEnd];
    if (!times.every((time) => TIME_OF_DAY.test(time))) return;
    const problem = scheduleProblem(scheduleOf(value));
    if (problem) context.addIssue({ code: "custom", path: [SCHEDULE_FIELDS[problem[0]]], message: problem[1] });
  });

/** Ô trong Cài đặt của từng phần lịch làm việc. */
const SCHEDULE_FIELDS = {
  morningStart: "workMorningStart",
  morningEnd: "workMorningEnd",
  afternoonStart: "workAfternoonStart",
  afternoonEnd: "workAfternoonEnd",
  windowMinutes: "attendanceWindowMinutes",
} as const;

/** Lịch làm việc từ các ô Cài đặt (dùng cả ở server lẫn form). */
export const scheduleOf = (settings: {
  workMorningStart: string;
  workMorningEnd: string;
  workAfternoonStart: string;
  workAfternoonEnd: string;
  attendanceWindowMinutes: number;
  holidays?: Holiday[];
  workMonthStartDay?: number;
}): WorkSchedule => ({
  morningStart: settings.workMorningStart,
  morningEnd: settings.workMorningEnd,
  afternoonStart: settings.workAfternoonStart,
  afternoonEnd: settings.workAfternoonEnd,
  windowMinutes: settings.attendanceWindowMinutes,
  holidays: settings.holidays ?? [],
  monthStartDay: settings.workMonthStartDay ?? DEFAULT_SCHEDULE.monthStartDay,
});

export type ReportQuery = z.output<typeof reportQuery>;
export type DateRange = z.output<typeof dateRangeQuery>;
export type SettingsInput = z.output<typeof settingsSchema>;
export type SettingsFormValues = z.input<typeof settingsSchema>;
