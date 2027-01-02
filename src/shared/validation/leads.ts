import { z } from "zod";
import { CUSTOMER_TIERS, CUSTOMER_TYPES } from "../labels";
import { LEAD_POTENTIALS, LEAD_SOURCES, LEAD_STATUSES } from "../leads";
import { optionalDate, optionalId, optionalPhone, optionalText, pageQuery, queryDate, queryEnum, queryId, requiredText, sortQuery } from "./common";

/** Số điện thoại là thông tin chính lấy từ quảng cáo nên bắt buộc (chuẩn hoá giống khách hàng). */
const phone = optionalPhone.refine((value) => value !== null, { message: "Vui lòng nhập số điện thoại" });

export const leadSchema = z.object({
  name: requiredText("tên khách", 200),
  phone,
  address: optionalText(300),
  note: optionalText(2000),
  /** Nhân viên phụ trách (PIC). Nhân viên tự nhập thì server tự giao cho chính họ. */
  picEmployeeId: optionalId,
  potential: z.enum(LEAD_POTENTIALS, "Mức tiềm năng không hợp lệ").default("medium"),
  /** Để trống khi chưa liên hệ được khách (trạng thái "Chưa liên hệ"). */
  startDate: optionalDate,
  tier: z.enum(CUSTOMER_TIERS, "Loại khách không hợp lệ").default("normal"),
  source: z.preprocess((value) => (value === "" || value === undefined ? null : value), z.enum(LEAD_SOURCES).nullable()),
});

export const leadListQuery = z.object({
  ...pageQuery,
  status: queryEnum(LEAD_STATUSES),
  /** "1" = chỉ khách Cần xử lý: đang chăm sóc quá số ngày trong Cài đặt kể từ ngày bắt đầu CS. */
  overdue: queryEnum(["1"]),
  potential: queryEnum(LEAD_POTENTIALS),
  tier: queryEnum(CUSTOMER_TIERS),
  source: queryEnum(LEAD_SOURCES),
  picEmployeeId: queryId,
  /** Lọc theo ngày bắt đầu chăm sóc. */
  from: queryDate,
  to: queryDate,
  /** Lọc theo ngày nhập khách vào hệ thống (created_at, tính theo giờ Việt Nam). */
  createdFrom: queryDate,
  createdTo: queryDate,
  sort: sortQuery(["name", "potential", "startDate", "createdAt"], "createdAt"),
});

/** "Thêm vào danh sách": chọn cá nhân / doanh nghiệp cho hồ sơ khách hàng chính thức. */
export const leadConvertSchema = z.object({ type: z.enum(CUSTOMER_TYPES, "Chọn loại khách hàng") });

export const leadLostSchema = z.object({ reason: optionalText(500) });

export type LeadInput = z.output<typeof leadSchema>;
export type LeadFormValues = z.input<typeof leadSchema>;
export type LeadListQuery = z.output<typeof leadListQuery>;
