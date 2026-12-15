import { z } from "zod";
import { CASHBOOK_TYPES, PAYMENT_METHODS } from "../cashbook";
import { MAX_DATE_RANGE_DAYS, dateString, idParam, optionalText, pageQuery, queryDate, queryEnum, queryId, requiredText, sortQuery } from "./common";
import { daysBetween } from "../format";

export const cashbookCategorySchema = z.object({
  type: z.enum(CASHBOOK_TYPES, "Chọn loại thu hoặc chi"),
  name: requiredText("tên danh mục", 100),
});

export const cashbookEntrySchema = z.object({
  categoryId: idParam,
  amount: z
    .number("Vui lòng nhập số tiền")
    .int("Số tiền phải là số nguyên")
    .positive("Số tiền phải lớn hơn 0")
    .max(1_000_000_000_000, "Số tiền quá lớn"),
  entryDate: dateString,
  paymentMethod: z.enum(PAYMENT_METHODS, "Chọn hình thức thanh toán").default("cash"),
  note: optionalText(500),
});

/** Khoảng ngày không bắt buộc; có cả hai thì từ ngày phải trước đến ngày và tối đa 366 ngày (tổng hợp nhẹ trên D1). */
const period = { from: queryDate, to: queryDate };
const checkPeriod = (value: { from?: string; to?: string }, context: z.RefinementCtx) => {
  if (value.from && value.to) {
    if (value.from > value.to) context.addIssue({ code: "custom", path: ["from"], message: "Từ ngày phải trước đến ngày" });
    else if (daysBetween(value.from, value.to) > MAX_DATE_RANGE_DAYS) {
      context.addIssue({ code: "custom", path: ["from"], message: `Khoảng ngày tối đa ${MAX_DATE_RANGE_DAYS} ngày` });
    }
  }
};

export const cashbookListQuery = z
  .object({
    ...pageQuery,
    ...period,
    type: queryEnum(CASHBOOK_TYPES),
    categoryId: queryId,
    paymentMethod: queryEnum(PAYMENT_METHODS),
    sort: sortQuery(["entryDate", "amount", "createdAt"], "entryDate"),
  })
  .superRefine(checkPeriod);

export const cashbookSummaryQuery = z.object(period).superRefine(checkPeriod);

export type CashbookCategoryInput = z.output<typeof cashbookCategorySchema>;
export type CashbookEntryInput = z.output<typeof cashbookEntrySchema>;
export type CashbookEntryFormValues = z.input<typeof cashbookEntrySchema>;
export type CashbookListQuery = z.output<typeof cashbookListQuery>;
export type CashbookSummaryQuery = z.output<typeof cashbookSummaryQuery>;
