import { addDays } from "./format";

/**
 * Khách tiềm năng (lead) từ quảng cáo: chăm sóc đến khi thành khách hàng chính thức hoặc đóng hồ sơ.
 * Loại khách dùng chung hạng của khách hàng (CUSTOMER_TIERS: vip = NPP, normal = Đại lý, basic = Khách lẻ),
 * để khi "Thêm vào danh sách" hạng khách hàng và bảng giá được giữ nguyên.
 */
export const LEAD_POTENTIALS = ["high", "medium", "low"] as const;
export type LeadPotential = (typeof LEAD_POTENTIALS)[number];
export const LEAD_POTENTIAL_LABELS: Record<LeadPotential, string> = {
  high: "Cao",
  medium: "Trung bình",
  low: "Thấp",
};

/**
 * new = Chưa liên hệ (chưa có ngày bắt đầu chăm sóc); caring = Đang chăm sóc (đã có ngày bắt đầu).
 * Hai trạng thái này do ngày bắt đầu chăm sóc quyết định (leadOpenStatus); converted / lost do thao tác.
 */
export const LEAD_STATUSES = ["new", "caring", "converted", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Chưa liên hệ",
  caring: "Đang chăm sóc",
  converted: "Đã thành khách",
  lost: "Không thành công",
};

/** Loại khách theo kênh bán, nhãn ngắn gọn cho màn hình tiềm năng. */
export const LEAD_TIER_LABELS = { vip: "NPP", normal: "Đại lý", basic: "Khách lẻ" } as const;

/** Nguồn khách (kênh quảng cáo), không bắt buộc; giúp biết kênh nào hiệu quả. */
export const LEAD_SOURCES = ["facebook", "zalo", "tiktok", "google", "website", "referral", "other"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  facebook: "Facebook",
  zalo: "Zalo",
  tiktok: "TikTok",
  google: "Google",
  website: "Website",
  referral: "Giới thiệu",
  other: "Khác",
};

/** Trạng thái của hồ sơ đang mở theo ngày bắt đầu chăm sóc: chưa có ngày = Chưa liên hệ. */
export const leadOpenStatus = (startDate: string | null | undefined): "new" | "caring" => (startDate ? "caring" : "new");

/** Số ngày mặc định (Cài đặt → Khách tiềm năng) trước khi khách đang chăm sóc bị báo "Cần xử lý". */
export const DEFAULT_LEAD_FOLLOW_UP_DAYS = 2;
export const MAX_LEAD_FOLLOW_UP_DAYS = 90;

/**
 * Khách đang chăm sóc có ngày bắt đầu CS từ ngày này trở về trước là "Cần xử lý" (đã gọi lần đầu
 * từ `days` ngày trước mà chưa thành khách / chưa đóng). Server lọc và client tô màu cùng một mốc.
 */
export const leadOverdueCutoff = (today: string, days: number) => addDays(today, -days);

export const isLeadOverdue = (lead: { status: LeadStatus; startDate: string | null }, today: string, days: number) =>
  lead.status === "caring" && lead.startDate !== null && lead.startDate <= leadOverdueCutoff(today, days);

/** Hồ sơ còn đang xử lý (chưa thành khách, chưa đóng). */
export const isLeadOpen = (status: LeadStatus) => status === "new" || status === "caring";
