import { z } from "zod";
import { CUSTOMER_KINDS } from "../pricing-calc";
import { PRODUCT_STATUSES } from "../labels";
import { MAX_QUANTITY, idParam, money, pageQuery, queryEnum, queryId, queryText } from "./common";

/** Tỷ lệ thập phân (0.05 = 5%), tối đa 4 chữ số thập phân (5,25% = 0.0525). */
const rate = (max: number, label: string) =>
  z
    .number(`Vui lòng nhập ${label}`)
    .min(0, `${label} không được âm`)
    .max(max, `${label} tối đa ${max * 100}%`)
    .refine((value) => Math.abs(value * 10000 - Math.round(value * 10000)) < 1e-6, { message: "Tối đa 2 chữ số thập phân của %" });

const prices = {
  /** Giá niêm yết = giá khách lẻ. */
  salePrice: money,
  distributorPrice: money,
  /** Giá đại lý nhập tay (trước đây = niêm yết × tỷ lệ). */
  dealerPrice: money,
  bulbCost: money,
  boxCost: money,
  cartonCost: money,
};

export const pricingProductSchema = z.object(prices);
export const pricingProductCreateSchema = z.object({ productId: idParam, ...prices });

export const pricingStatusSchema = z.object({ status: z.enum(PRODUCT_STATUSES, "Chọn trạng thái") });

export const pricingSettingsSchema = z.object({
  operatingCost: money,
  shippingCost: money,
  includeCarton: z.boolean(),
});

export const discountTiersSchema = z.object({
  tiers: z
    .array(z.object({ minOrderValue: money, rate: rate(0.99, "Chiết khấu") }))
    .min(1, "Cần ít nhất 1 mức")
    .max(10, "Tối đa 10 mức")
    .refine((tiers) => new Set(tiers.map((tier) => tier.minOrderValue)).size === tiers.length, {
      message: "Hai mức không được có cùng giá trị đơn",
    }),
});

export const quoteSchema = z.object({
  customerKind: z.enum(CUSTOMER_KINDS, "Chọn loại khách"),
  includeVat: z.boolean().default(false),
  /** Chiết khấu % do người lập báo giá nhập (thập phân, 0.05 = 5%); null = dùng mức tự động. */
  discountRate: rate(0.99, "Chiết khấu").nullish().transform((value) => value ?? null),
  lines: z
    .array(
      z.object({
        productId: idParam,
        quantity: z.number("Vui lòng nhập số lượng").int("Số lượng phải là số nguyên").min(1, "Số lượng phải lớn hơn 0").max(MAX_QUANTITY, "Số lượng quá lớn"),
      }),
    )
    .min(1, "Chọn ít nhất 1 mẫu")
    .max(50, "Tối đa 50 dòng"),
});

/** Xuất Excel bảng giá cho khách (GET, tham số trên URL). */
const blankToUndefined = (value: unknown) => (value === "" || value === null ? undefined : value);
export const priceExportQuery = z.object({
  customerKind: z.preprocess(blankToUndefined, z.enum(CUSTOMER_KINDS, "Chọn loại khách").default("distributor")),
  discountRate: z.preprocess(blankToUndefined, z.coerce.number("Chiết khấu không hợp lệ").pipe(rate(0.99, "Chiết khấu")).default(0)),
  customerName: queryText,
  search: queryText,
  categoryId: queryId,
});
export type PriceExportQuery = z.infer<typeof priceExportQuery>;

export const pricingListQuery = z.object({ search: queryText, status: queryEnum(PRODUCT_STATUSES), categoryId: queryId });
export const pricingMatrixQuery = z.object({ categoryId: queryId });
export const priceHistoryQuery = z.object({ ...pageQuery, productId: queryId });

export type PricingProductInput = z.infer<typeof pricingProductSchema>;
export type PricingProductCreateInput = z.infer<typeof pricingProductCreateSchema>;
export type PricingSettingsInput = z.infer<typeof pricingSettingsSchema>;
export type DiscountTiersInput = z.infer<typeof discountTiersSchema>;
export type QuoteInput = z.infer<typeof quoteSchema>;
export type QuoteFormValues = z.input<typeof quoteSchema>;
