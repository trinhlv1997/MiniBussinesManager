/**
 * Vai trò và quyền truy cập theo chức năng. Đây là nơi DUY NHẤT định nghĩa ai được vào đâu:
 * server dùng để chặn API (middleware requireModule), giao diện dùng để ẩn menu / trang.
 * Thêm vai trò mới: thêm vào ROLES, ROLE_LABELS và ROLE_MODULES.
 */
export const ROLES = ["admin", "manager", "employee"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Quản trị (toàn quyền)",
  manager: "Quản lý",
  employee: "Nhân viên",
};

export const MODULES = [
  "dashboard",
  "strategy",
  "tasks",
  "retro",
  "attendance",
  "teams",
  "employees",
  "customers",
  "leads",
  "products",
  "packaging",
  "pricing",
  "inventory",
  "reports",
  "cashbook",
  "settings",
  "users",
  "audit",
] as const;
export type Module = (typeof MODULES)[number];

const ROLE_MODULES: Record<Role, readonly Module[]> = {
  admin: MODULES,
  // Quản lý: như Nhân viên + Báo cáo, và quản lý công việc của nhóm mình (xem shared/tasks.ts).
  // "teams" với Quản lý: chỉ xem nhóm mình và thêm / bớt thành viên (services/teams.ts kiểm tra).
  // "employees" với Quản lý: chỉ xem hồ sơ của mình + thành viên nhóm mình (xem seesTeamScope).
  manager: ["strategy", "tasks", "retro", "attendance", "teams", "employees", "customers", "leads", "products", "packaging", "pricing", "inventory", "reports"],
  // "retro" với Nhân viên: xem, thêm thẻ, sửa thẻ mình tạo / mình là PIC (shared/retro.ts).
  // "pricing" với Quản lý / Nhân viên: chỉ xem giá bán, xuất bảng giá và tính báo giá (canManagePricing).
  employee: ["strategy", "tasks", "retro", "attendance", "customers", "leads", "products", "packaging", "pricing", "inventory"],
};

export function canAccess(role: Role | null | undefined, module: Module): boolean {
  return Boolean(role && ROLE_MODULES[role].includes(module));
}

/**
 * Chức năng bật / tắt trong Cài đặt (mặc định tắt). Khi tắt, không vai trò nào dùng được, kể cả Admin:
 * server chặn API (app.ts), giao diện ẩn menu, trang và mục hướng dẫn (useCan).
 */
export type FeatureFlags = { attendanceEnabled: boolean };
const FEATURE_OF: Partial<Record<Module, keyof FeatureFlags>> = { attendance: "attendanceEnabled" };
export const isFeatureModule = (module: Module) => module in FEATURE_OF;
export function isModuleEnabled(module: Module, flags: FeatureFlags | undefined): boolean {
  const flag = FEATURE_OF[module];
  return !flag || Boolean(flags?.[flag]);
}

/** Chấm công: ai cũng xem bảng công trong phạm vi của mình; chỉ Admin nhập tay / sửa / xoá. */
export const canEditAttendance = (role: Role) => role === "admin";

/**
 * Phạm vi khách hàng: vai trò "employee" chỉ thấy khách mình được phân công chăm sóc
 * hoặc khách do chính mình tạo. Admin thấy tất cả.
 */
export const seesAllCustomers = (role: Role) => role === "admin";

/**
 * Trưởng nhóm (vai trò Quản lý): phạm vi = chính mình + thành viên những nhóm mình làm trưởng
 * (services/team-scope.ts). Trong phạm vi đó: xem hồ sơ Nhân viên (không thấy lương, không thêm / sửa / xoá),
 * toàn quyền Khách hàng của các thành viên (xem, sửa, xoá, giao người chăm sóc trong nhóm) và xuất kho
 * cho khách / thành viên trong nhóm. Quản lý chưa làm trưởng nhóm nào thì phạm vi chỉ có chính mình.
 */
export const seesTeamScope = (role: Role) => role === "manager";

/** Thêm / sửa / xoá hồ sơ nhân viên và xem lương cơ bản: chỉ Quản trị. */
export const canEditEmployees = (role: Role) => role === "admin";

/**
 * Hạng khách hàng chỉ Quản trị và Quản lý được đặt (thêm mới hoặc đổi sang / đổi khỏi hạng này).
 * Hiện để trống: Nhân viên cũng được thêm / đổi khách NPP (VIP) như Quản lý.
 */
export const RESTRICTED_TIERS: readonly string[] = [];

/** Vai trò có được đặt / thay đổi hạng `tier` cho khách hàng không. */
export const canAssignTier = (role: Role, tier: string) => role === "admin" || role === "manager" || !RESTRICTED_TIERS.includes(tier);

/** Thêm / sửa / xoá Sản phẩm và Danh mục: Quản trị và Quản lý. Nhân viên chỉ xem. */
export const canManageCatalog = (role: Role) => role !== "employee";

/**
 * Giá nhập (giá vốn) chỉ Quản trị và Quản lý được xem. Với Nhân viên, server bỏ giá nhập khỏi mọi phản hồi:
 * sản phẩm, tồn kho (giá trị tồn), đơn giá / thành tiền của phiếu nhập và phiếu đảo ngược, file Excel.
 */
export const canSeeCostPrice = (role: Role) => role !== "employee";

/**
 * Vai trò được xem giá phân phối (giá NPP, hạng VIP) và xuất kho cho khách NPP. Hiện mọi vai trò đều được,
 * kể cả Nhân viên (giống Quản lý). Bỏ một vai trò khỏi danh sách thì server bỏ giá này khỏi sản phẩm trả về
 * và giao diện ẩn theo vai trò (không theo null, vì distributorPrice = null vốn nghĩa là "bằng giá lẻ").
 */
const DISTRIBUTOR_PRICE_ROLES: readonly Role[] = ["admin", "manager", "employee"];
export const canSeeDistributorPrice = (role: Role) => DISTRIBUTOR_PRICE_ROLES.includes(role);

/**
 * Bảng giá & Chiết khấu: chỉ Quản trị xem giá vốn, lợi nhuận, ma trận chiết khấu, thông số chung, lịch sử
 * và sửa giá. Quản lý và Nhân viên chỉ xem giá bán, xuất bảng giá và tính báo giá; dòng bán lỗ chỉ báo
 * "Cần Quản trị duyệt". Server bỏ hẳn các trường giá vốn / lợi nhuận khỏi phản hồi cho họ (services/pricing.ts).
 */
export const canManagePricing = (role: Role) => role === "admin";

/**
 * Phiếu nhập kho (tạo, sửa nháp, xác nhận, hủy, đảo ngược): chỉ Quản trị và Quản lý, vì đơn giá phiếu nhập
 * chính là giá nhập. Nhân viên vẫn xem được danh sách phiếu nhập (đã ẩn tiền), vẫn Xuất kho và Điều chỉnh.
 */
export const canImportStock = (role: Role) => role !== "employee";

/**
 * Xoá phiếu xuất ĐÃ XÁC NHẬN (vd khách từ chối nhận hàng sau khi đã xuất): chỉ Quản trị. Tồn kho được cộng lại;
 * phiếu đã bị đảo ngược thì không xoá được. Phiếu nháp thì ai được hủy cũng được xoá.
 */
export const canDeleteConfirmedExport = (role: Role) => role === "admin";

/**
 * Khách tiềm năng: Quản trị và Quản lý thấy tất cả, giao người phụ trách (PIC) và xoá hồ sơ.
 * Nhân viên chỉ thấy khách mình phụ trách hoặc tự nhập; khách mới tự giao cho chính họ.
 * Chuyển khách NPP (VIP) thành khách hàng theo canAssignTier.
 */
export const managesAllLeads = (role: Role) => role !== "employee";

/** Chiến lược: mọi vai trò xem; chỉ Quản trị thêm / đổi tên / ẩn / xoá / sắp xếp tab và sửa nội dung. */
export const canEditStrategy = (role: Role) => role === "admin";
