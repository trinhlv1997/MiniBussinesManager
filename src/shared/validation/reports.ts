import { z } from "zod";
import { DEFAULT_LEAD_FOLLOW_UP_DAYS, MAX_LEAD_FOLLOW_UP_DAYS } from "../leads";
import { MAX_VAT_RATE } from "../vat";
import {
  dateRangeQuery,
  optionalEmail,
  optionalImage,
  optionalPhone,
  optionalText,
  queryId,
  requiredText,
} from "./common";

export const reportQuery = z
  .object({
    productId: queryId,
    categoryId: queryId,
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .and(dateRangeQuery);

export const settingsSchema = z.object({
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
});

export type ReportQuery = z.output<typeof reportQuery>;
export type DateRange = z.output<typeof dateRangeQuery>;
export type SettingsInput = z.output<typeof settingsSchema>;
export type SettingsFormValues = z.input<typeof settingsSchema>;
