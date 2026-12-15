import { z } from "zod";
import { MAX_PACKAGING_LINES, PACKAGING_MOVEMENT_TYPES } from "../packaging";
import { STOCK_STATUSES } from "../labels";
import {
  MAX_QUANTITY,
  idParam,
  money,
  optionalCode,
  optionalMoney,
  optionalText,
  pageQuery,
  pastOrTodayDate,
  queryEnum,
  requiredText,
  sortQuery,
} from "./common";

const wholeQuantity = (min: number) =>
  z
    .number("Vui lòng nhập số lượng")
    .int("Số lượng phải là số nguyên")
    .min(min, min > 0 ? "Số lượng phải lớn hơn 0" : "Số lượng không được âm")
    .max(MAX_QUANTITY, "Số lượng quá lớn");

export const packagingSchema = z.object({
  code: optionalCode,
  name: requiredText("tên bao bì", 200),
  unit: requiredText("đơn vị tính", 20),
  unitCost: money,
  supplier: optionalText(200),
  minStock: wholeQuantity(0).default(0),
  note: optionalText(1000),
});

export const packagingListQuery = z.object({
  ...pageQuery,
  stockStatus: queryEnum(STOCK_STATUSES),
  sort: sortQuery(["code", "name", "quantity", "unitCost", "createdAt"], "name"),
});

/**
 * Nhập / xuất dùng: `quantity` > 0 là số nhập vào / lấy ra.
 * Kiểm kê: `quantity` là số đếm thực tế (có thể 0), server ghi phần chênh lệch.
 */
export const packagingMovementSchema = z
  .object({
    type: z.enum(PACKAGING_MOVEMENT_TYPES, "Chọn loại phiếu"),
    quantity: wholeQuantity(0),
    /** Chỉ dùng cho phiếu nhập: đơn giá lần nhập này, cập nhật đơn giá hiện tại của bao bì. */
    unitCost: optionalMoney,
    movementDate: pastOrTodayDate,
    note: optionalText(500),
  })
  .superRefine((value, context) => {
    if (value.type !== "adjust" && value.quantity === 0) {
      context.addIssue({ code: "custom", path: ["quantity"], message: "Số lượng phải lớn hơn 0" });
    }
  });

export const movementListQuery = z.object({ ...pageQuery });

/** Định mức: số lượng bao bì cho 1 đơn vị sản phẩm, cho phép số lẻ tới 2 chữ số (vd 0,5 m băng keo). */
export const productPackagingSchema = z
  .object({
    lines: z
      .array(
        z.object({
          itemId: idParam,
          quantity: z
            .number("Vui lòng nhập số lượng")
            .positive("Số lượng phải lớn hơn 0")
            .max(10_000, "Số lượng quá lớn")
            .refine((value) => Math.round(value * 100) === value * 100, { message: "Tối đa 2 chữ số thập phân" }),
        }),
      )
      .max(MAX_PACKAGING_LINES, `Tối đa ${MAX_PACKAGING_LINES} loại bao bì`),
  })
  .superRefine((value, context) => {
    const seen = new Set<number>();
    value.lines.forEach((line, index) => {
      if (seen.has(line.itemId)) {
        context.addIssue({ code: "custom", path: ["lines", index, "itemId"], message: "Bao bì này đã có trong định mức" });
      }
      seen.add(line.itemId);
    });
  });

export type PackagingInput = z.output<typeof packagingSchema>;
export type PackagingFormValues = z.input<typeof packagingSchema>;
export type PackagingListQuery = z.output<typeof packagingListQuery>;
export type PackagingMovementInput = z.output<typeof packagingMovementSchema>;
export type PackagingMovementFormValues = z.input<typeof packagingMovementSchema>;
export type ProductPackagingInput = z.output<typeof productPackagingSchema>;
