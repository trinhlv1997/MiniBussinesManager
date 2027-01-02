import type { AttendanceSource, DayStatus, Holiday, WorkSchedule } from "./attendance";
import type { StrategyColor, StrategyIcon } from "./strategy";
import type { LeadPotential, LeadSource, LeadStatus } from "./leads";
import type { TaskHistoryField, TaskPriority, TaskStatus } from "./tasks";
import type { Role } from "./permissions";
import type { RetroColumn, RetroStatus } from "./retro";
import type { PackagingMovementType } from "./packaging";
import type { CashbookType, PaymentMethod } from "./cashbook";
import type {
  CustomerTier,
  CustomerType,
  EmployeeStatus,
  ProductStatus,
  StockStatus,
  TransactionStatus,
  TransactionType,
} from "./labels";

export type Employee = {
  id: number;
  code: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  position: string | null;
  hireDate: string | null;
  status: EmployeeStatus;
  address: string | null;
  /** Lương cơ bản hằng tháng, VND nguyên; null khi chưa nhập. */
  baseSalary: number | null;
  note: string | null;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
};
export type EmployeeDetail = Employee & { avatar: string | null };

export type Customer = {
  id: number;
  code: string;
  name: string;
  type: CustomerType;
  tier: CustomerTier;
  /** Nhân viên chăm sóc; mã và tên lấy kèm để hiển thị, null khi chưa phân công. */
  careEmployeeId: number | null;
  careEmployeeCode: string | null;
  careEmployeeName: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  taxCode: string | null;
  note: string | null;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
};
export type CustomerNote = { id: number; content: string; createdAt: string };
export type CustomerDetail = Customer & { notes: CustomerNote[] };

export type ProductCategory = {
  id: number;
  code: string;
  name: string;
  description: string | null;
  productCount: number;
};

export type Product = {
  id: number;
  sku: string;
  name: string;
  categoryId: number;
  categoryName: string;
  unit: string;
  /** null khi tài khoản không được xem giá nhập (Nhân viên). */
  costPrice: number | null;
  /** Giá khách lẻ. Giá đại lý / phân phối null = bằng giá lẻ (xem shared/pricing.ts). */
  salePrice: number;
  dealerPrice: number | null;
  distributorPrice: number | null;
  quantity: number;
  minStock: number;
  brand: string | null;
  specifications: string | null;
  warrantyMonths: number;
  description: string | null;
  status: ProductStatus;
  stockStatus: StockStatus;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
};
export type ProductDetail = Product & { image: string | null; hasHistory: boolean };

/** Bao bì. `unitCost` null với tài khoản không được xem giá nhập (Nhân viên). */
export type PackagingItem = {
  id: number;
  code: string;
  name: string;
  unit: string;
  unitCost: number | null;
  supplier: string | null;
  minStock: number;
  quantity: number;
  stockStatus: StockStatus;
  note: string | null;
  /** Số sản phẩm có bao bì này trong định mức. */
  productCount: number;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
};

/** Sản phẩm dùng bao bì này và số lượng cho 1 đơn vị sản phẩm. */
export type PackagingUsage = { productId: number; sku: string; name: string; unit: string; quantity: number };
export type PackagingDetail = PackagingItem & { products: PackagingUsage[]; hasHistory: boolean };

export type PackagingMovement = {
  id: number;
  itemId: number;
  type: PackagingMovementType;
  quantityDelta: number;
  balanceAfter: number;
  /** Đơn giá nhập; null khi không phải phiếu nhập hoặc người xem không được xem giá. */
  unitCost: number | null;
  movementDate: string;
  note: string | null;
  createdBy: number | null;
  createdAt: string;
};

/** Một dòng định mức bao bì của sản phẩm. `unitCost` / `cost` null với Nhân viên. */
export type ProductPackagingLine = {
  itemId: number;
  code: string;
  name: string;
  unit: string;
  quantity: number;
  unitCost: number | null;
  /** quantity × unitCost (VND, làm tròn). */
  cost: number | null;
};
export type ProductPackaging = {
  lines: ProductPackagingLine[];
  /** Tổng chi phí bao bì cho 1 đơn vị sản phẩm; null với Nhân viên. */
  totalCost: number | null;
};

export type CashbookCategory = {
  id: number;
  type: CashbookType;
  name: string;
  /** Số khoản thu / chi đã ghi vào danh mục (có thì không xoá được). */
  entryCount: number;
};

export type CashbookEntry = {
  id: number;
  type: CashbookType;
  categoryId: number;
  categoryName: string;
  amount: number;
  entryDate: string;
  paymentMethod: PaymentMethod;
  note: string | null;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
};

/** Tổng thu / chi trong kỳ và theo từng danh mục (danh mục không có khoản nào thì bỏ). */
export type CashbookSummary = {
  income: number;
  expense: number;
  /** income - expense */
  balance: number;
  byCategory: { categoryId: number; name: string; type: CashbookType; total: number; count: number }[];
};

/** Một dòng bảng giá PDF: sản phẩm đang kinh doanh, giá đã quy đổi (để trống giá đại lý / NPP = giá lẻ). */
export type PriceListItem = {
  id: number;
  sku: string;
  name: string;
  unit: string;
  brand: string | null;
  categoryName: string;
  retailPrice: number;
  dealerPrice: number;
  /** null khi tài khoản không được xem giá NPP (Nhân viên). */
  distributorPrice: number | null;
};

export type InventoryTransaction = {
  id: number;
  code: string;
  type: TransactionType;
  status: TransactionStatus;
  transactionDate: string;
  reference: string | null;
  customerId: number | null;
  employeeId: number | null;
  recipientCode: string | null;
  recipientName: string | null;
  reason: string | null;
  note: string | null;
  reversalOfId: number | null;
  confirmedAt: string | null;
  confirmedBy: number | null;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  lineCount: number;
  totalQuantity: number;
  /** Tiền hàng (chưa thuế). null khi phiếu có giá nhập mà tài khoản không được xem (Nhân viên). */
  totalAmount: number | null;
  /** Chiết khấu nhập theo % (null khi nhập theo số tiền hoặc không có). */
  discountPercent: number | null;
  /** Tiền chiết khấu trừ trước VAT (0 khi không có); null khi bị ẩn như totalAmount. */
  discountAmount: number | null;
  /** Thuế suất VAT (%) chốt trên phiếu; null = không tính VAT. */
  vatRate: number | null;
  /** Tiền VAT (0 khi không tính VAT); null khi bị ẩn như totalAmount. */
  vatAmount: number | null;
  /** Tổng thanh toán = tiền hàng − chiết khấu + VAT; null khi bị ẩn như totalAmount. */
  grandTotal: number | null;
  /** Phiếu xuất đã đóng gói gửi đi: thời điểm đánh dấu (null = chưa gửi) và người đánh dấu. */
  shippedAt: string | null;
  shippedBy: number | null;
};

export type InventoryLine = {
  id: number;
  productId: number;
  sku: string;
  productName: string;
  unit: string;
  quantityDelta: number;
  unitPrice: number | null;
  amount: number | null;
};

export type InventoryTransactionDetail = InventoryTransaction & {
  lines: InventoryLine[];
  reversalOfCode: string | null;
  reversedBy: { id: number; code: string } | null;
};

export type CompanySettings = {
  companyName: string;
  logo: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  taxCode: string | null;
  appName: string;
  dateFormat: string;
  currency: string;
  timezone: string;
  /** Thuế suất VAT (%) dùng cho phiếu nhập / xuất có tick VAT. */
  vatRate: number;
  /** Phiếu mới có tick VAT sẵn. */
  vatDefault: boolean;
  /** Khách tiềm năng đang chăm sóc quá số ngày này kể từ ngày bắt đầu CS thì báo "Cần xử lý". */
  leadFollowUpDays: number;
  /** Bật chức năng Chấm công. */
  attendanceEnabled: boolean;
  /** IP wifi văn phòng được chấm công (rỗng = không kiểm tra). Chỉ trả về cho Admin, người khác nhận []. */
  officeIps: string[];
  /** Giờ làm việc "HH:MM" và khung chấm công ± phút. */
  workMorningStart: string;
  workMorningEnd: string;
  workAfternoonStart: string;
  workAfternoonEnd: string;
  attendanceWindowMinutes: number;
  /** Ngày nghỉ (lễ, Tết…), áp cho chấm công. */
  holidays: Holiday[];
  /** Ngày bắt đầu kỳ công (1-28; 1 = tháng dương lịch). */
  workMonthStartDay: number;
};

/** Một ngày chấm công của một nhân viên (giờ là UTC ISO). */
export type AttendanceRecord = {
  id: number;
  employeeId: number;
  workDate: string;
  checkInAt: string;
  checkOutAt: string | null;
  source: AttendanceSource;
  note: string | null;
  status: DayStatus;
};

/** Thẻ "Hôm nay" của người đang đăng nhập. */
export type AttendanceToday = {
  /** Giờ server, để giao diện bật / tắt nút theo giờ thật thay vì đồng hồ máy. */
  serverTime: string;
  workDate: string;
  employee: { id: number; code: string; fullName: string } | null;
  /** Lý do không chấm được (chưa gắn nhân viên, không còn làm việc); null = được chấm. */
  blockedReason: string | null;
  record: AttendanceRecord | null;
  /** null = chưa cấu hình IP văn phòng (không kiểm tra). */
  onOfficeNetwork: boolean | null;
  /** Giờ làm việc hiện tại, để giao diện tính khung giờ giống server. */
  schedule: WorkSchedule;
};

export type TimesheetRow = {
  employeeId: number;
  code: string;
  fullName: string;
  records: AttendanceRecord[];
  units: number;
  missingOut: number;
  /** Ngày làm việc đã qua (tính từ ngày vào làm) không có công. */
  absent: number;
};

export type Timesheet = {
  month: string;
  /** Kỳ công: từ ngày đến ngày (xem workPeriod). */
  from: string;
  to: string;
  /** Ngày nghỉ trong kỳ: ngày → tên. */
  holidays: Record<string, string>;
  /** Ngày cũ nhất còn lưu (giữ ATTENDANCE_RETENTION_DAYS ngày); ngày trước đó không có dữ liệu. */
  firstDay: string;
  /** Số ngày phải đi làm trong kỳ (thứ 2 - thứ 7, trừ ngày nghỉ). */
  standardDays: number;
  rows: TimesheetRow[];
};

export type StockAlertProduct = {
  id: number;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  minStock: number;
};

export type DashboardSummary = {
  employees: number;
  customers: number;
  products: number;
  stockQuantity: number;
  stockValue: number;
  lowStock: number;
  outOfStock: number;
  importTransactions: number;
  exportTransactions: number;
  /** Doanh thu gồm VAT (tổng thanh toán của phiếu bán). */
  revenue: number;
  grossProfit: number;
  salesDocuments: number;
  /** VAT đầu ra (trên phiếu bán) và đầu vào (trên phiếu nhập) trong khoảng đã chọn. */
  outputVat: number;
  inputVat: number;
  lowStockProducts: StockAlertProduct[];
  outOfStockProducts: StockAlertProduct[];
  newCustomers: Pick<Customer, "id" | "code" | "name" | "type" | "createdAt">[];
  recentTransactions: Pick<
    InventoryTransaction,
    "id" | "code" | "type" | "transactionDate" | "totalQuantity"
  >[];
};

export type StockPoint = {
  period: string;
  imported: number;
  exported: number;
  adjusted: number;
  net: number;
  stock: number;
  value: number;
};

export type CategoryStock = {
  id: number;
  name: string;
  products: number;
  quantity: number;
  value: number;
};

export type SalesPoint = { period: string; revenue: number; grossProfit: number };

export type DashboardCharts = { series: StockPoint[]; categories: CategoryStock[]; sales: SalesPoint[] };

export type CountPoint = { period: string; count: number };

export type EmployeeReport = {
  total: number;
  active: number;
  onLeave: number;
  resigned: number;
  /** Tổng lương cơ bản của nhân viên đang làm việc. */
  activePayroll: number;
  hires: CountPoint[];
};

export type CustomerReport = {
  total: number;
  individual: number;
  business: number;
  vip: number;
  normal: number;
  basic: number;
  newInRange: number;
  series: CountPoint[];
};

export type ProductReport = {
  total: number;
  active: number;
  discontinued: number;
  lowStock: number;
  outOfStock: number;
  categories: CategoryStock[];
  lowStockProducts: StockAlertProduct[];
  outOfStockProducts: StockAlertProduct[];
};

export type InventoryHistoryRow = {
  id: number;
  code: string;
  type: TransactionType;
  transactionDate: string;
  sku: string;
  productName: string;
  categoryName: string;
  unit: string;
  quantityDelta: number;
  unitPrice: number | null;
  reference: string | null;
};

export type InventoryReport = {
  imported: number;
  exported: number;
  adjusted: number;
  stockQuantity: number;
  stockValue: number;
  series: StockPoint[];
  history: { items: InventoryHistoryRow[]; total: number; page: number; pageSize: number };
};

/** Tài khoản đăng nhập (màn hình Người dùng, chỉ Admin). */
export type UserAccount = {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  employeeId: number | null;
  employeeCode: string | null;
  employeeName: string | null;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

/** Tên người dùng để hiển thị "Tạo bởi …" (mọi tài khoản đăng nhập đều xem được). */
export type UserName = { id: number; displayName: string; active: boolean };

/** Ai tạo / sửa cuối bản ghi; thời gian lấy từ createdAt / updatedAt của bản ghi. */
export type Authorship = { createdBy: number | null; updatedBy: number | null };

export type AuditEntry = {
  id: number;
  createdAt: string;
  actorId: number | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  /** Mã đối tượng (KH0001, PX-000012…) nếu nhật ký có lưu. */
  entityCode: string | null;
};

/** Thẻ công việc trên Kanban / danh sách. Tên, ảnh người nhận lấy từ danh sách TaskPerson. */
export type Task = {
  id: number;
  title: string;
  description: string | null;
  assigneeId: number;
  assignerId: number | null;
  priority: TaskPriority;
  status: TaskStatus;
  startDate: string | null;
  dueDate: string;
  requiresReview: boolean;
  /** Nhân viên đã gửi yêu cầu hủy, đang chờ Quản lý / Admin xử lý. */
  cancelRequestedAt: string | null;
  cancelRequestReason: string | null;
  cancelRequestedBy: number | null;
  completedAt: string | null;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
};

export type TaskHistoryEntry = {
  id: number;
  actorId: number | null;
  field: TaskHistoryField;
  oldValue: string | null;
  newValue: string | null;
  /** Lý do người dùng ghi khi đổi trạng thái (không bắt buộc). */
  note: string | null;
  createdAt: string;
};

export type TaskDetail = Task & { history: TaskHistoryEntry[] };

/** Người xuất hiện trên task (người nhận / người giao) mà tài khoản hiện tại được thấy. */
export type TaskPerson = {
  id: number;
  displayName: string;
  role: Role;
  active: boolean;
  /** Ảnh đại diện của hồ sơ nhân viên gắn với tài khoản (data URL), nếu có. */
  avatar: string | null;
  /** Tài khoản hiện tại có được giao việc cho người này không. */
  assignable: boolean;
};

export type Team = {
  id: number;
  name: string;
  description: string | null;
  managerId: number | null;
  memberIds: number[];
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
};

/**
 * Người có thể đưa vào nhóm: mọi tài khoản và mọi hồ sơ nhân viên chưa có tài khoản
 * (userId = null; Quản trị tạo tài khoản cho họ ngay khi thêm vào nhóm).
 */
export type TeamCandidate = {
  key: string;
  userId: number | null;
  username: string | null;
  role: Role | null;
  active: boolean;
  employeeId: number | null;
  employeeCode: string | null;
  name: string;
  position: string | null;
  /** Nhóm hiện tại của tài khoản (null = chưa thuộc nhóm nào). */
  teamId: number | null;
};

/** Khách tiềm năng (từ quảng cáo). PIC = nhân viên phụ trách; mã, tên lấy kèm để hiển thị. */
export type Lead = {
  id: number;
  name: string;
  phone: string;
  address: string | null;
  note: string | null;
  picEmployeeId: number | null;
  picEmployeeCode: string | null;
  picEmployeeName: string | null;
  potential: LeadPotential;
  /** null = chưa liên hệ (trạng thái "Chưa liên hệ"). */
  startDate: string | null;
  tier: CustomerTier;
  source: LeadSource | null;
  status: LeadStatus;
  lostReason: string | null;
  /** Khách hàng chính thức được tạo khi "Thêm vào danh sách". */
  customerId: number | null;
  customerCode: string | null;
  convertedAt: string | null;
  convertedBy: number | null;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
};

/** Số khách theo trạng thái, kèm `overdue` = số khách đang chăm sóc đã quá hạn (Cần xử lý). */
export type LeadSummary = Record<LeadStatus | "overdue", number>;

export type StrategyGoal = { id: number; title: string; unit: string | null; target: number; current: number };

export type StrategyAction = {
  id: number;
  title: string;
  ownerEmployeeId: number | null;
  ownerName: string | null;
  dueDate: string | null;
  done: boolean;
};

/** Bước trong bảng quy trình (vd quy trình tìm kiếm khách hàng); ghi chú theo loại khách null = áp dụng chung. */
export type StrategyStep = {
  id: number;
  title: string;
  description: string | null;
  timing: string | null;
  output: string | null;
  nppNote: string | null;
  dealerNote: string | null;
  retailNote: string | null;
  optional: boolean;
};

/** Một tab chiến lược kèm mục tiêu / KPI và kế hoạch hành động (ít dữ liệu nên trả cả trong một lần). */
export type Strategy = {
  id: number;
  name: string;
  color: StrategyColor;
  icon: StrategyIcon;
  description: string | null;
  hidden: boolean;
  sortOrder: number;
  steps: StrategyStep[];
  goals: StrategyGoal[];
  actions: StrategyAction[];
  updatedBy: number | null;
  updatedAt: string;
};

/** Mức độ của thông báo: quyết định màu và thứ tự (nghiêm trọng lên trước). */
export type NotificationTone = "danger" | "warning" | "info";

/**
 * Thông báo do hệ thống tự tổng hợp theo vai trò (không lưu DB, tính lại mỗi lần gọi).
 * `id` ổn định theo loại thông báo; giao diện ghép `id` với `count` để biết đã xem hay chưa.
 */
export type AppNotification = {
  id: string;
  tone: NotificationTone;
  title: string;
  description: string;
  count: number;
  /** Đường dẫn màn hình chi tiết (trong app, không gồm base path). */
  to: string;
};

/**
 * Tổng quan của tôi: số liệu của riêng tài khoản đang đăng nhập (mọi vai trò), không theo phạm vi nhóm.
 * Doanh số tính từ khách hàng mà hồ sơ nhân viên của tài khoản đang chăm sóc (null khi tài khoản chưa gắn nhân viên).
 */
export type PersonalDashboard = {
  sales: { revenue: number; documents: number; series: { period: string; revenue: number }[] } | null;
  customers: { total: number; newInRange: number };
  leads: LeadSummary & { convertedInRange: number };
  tasks: { open: number; inProgress: number; review: number; overdue: number; doneInRange: number };
  exports: { drafts: number; confirmedInRange: number };
  upcomingTasks: { id: number; title: string; status: TaskStatus; priority: TaskPriority; dueDate: string }[];
  overdueLeads: { id: number; name: string; phone: string; startDate: string | null }[];
  recentExports: {
    id: number;
    code: string;
    status: TransactionStatus;
    transactionDate: string;
    recipientName: string | null;
    totalQuantity: number;
  }[];
};

/* ---------- Bảng giá & Chiết khấu (shared/pricing-calc.ts) ---------- */

export type PriceProfit = { price: number; profit: number; margin: number | null };

/** Giá vốn và lợi nhuận của một mẫu: chỉ có trong phản hồi cho Quản trị / Quản lý. */
export type PricingCosts = {
  bulbCost: number;
  boxCost: number;
  cartonCost: number;
  /** Vỏ thùng tính vào giá (0 khi tắt). */
  cartonShare: number;
  operatingCost: number;
  shippingCost: number;
  baseCost: number;
  distributor: PriceProfit;
  dealer: PriceProfit;
  retail: PriceProfit;
  breakEvenDiscount: number | null;
};

export type PricingProduct = {
  productId: number;
  sku: string;
  name: string;
  /** Tên danh mục sản phẩm (cột Danh mục, xếp bảng theo danh mục rồi theo giá). */
  categoryName: string;
  unit: string;
  status: ProductStatus;
  /** Giá niêm yết = giá khách lẻ. */
  salePrice: number;
  dealerPrice: number | null;
  distributorPrice: number | null;
  /** Giá NPP sau từng mức chiết khấu đang cài (giá bán, ai cũng xem được). */
  tierPrices: { rate: number; price: number }[];
  /** Không có với Nhân viên (server không gửi). */
  costs?: PricingCosts;
};

export type PricingCandidate = { id: number; sku: string; name: string; salePrice: number; distributorPrice: number | null; dealerPrice: number | null };

export type PricingMatrix = {
  rates: number[];
  rows: {
    productId: number;
    sku: string;
    name: string;
    categoryName: string;
    distributorPrice: number | null;
    baseCost: number;
    cells: { rate: number; price: number; profit: number; margin: number | null }[];
    breakEvenDiscount: number | null;
  }[];
};

export type QuoteLineResult = {
  productId: number;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  /** Giá trước chiết khấu theo loại khách. */
  listPrice: number;
  unitPrice: number;
  amount: number;
  /** Bán dưới giá gốc: Nhân viên chỉ thấy cờ này ("Cần quản lý duyệt"). */
  needsApproval: boolean;
  /** Chỉ Quản trị / Quản lý. */
  baseCost?: number;
  profit?: number;
  margin?: number | null;
};

export type QuoteResponse = {
  customerKind: import("./pricing-calc").CustomerKind;
  lines: QuoteLineResult[];
  subtotal: number;
  /** Chiết khấu đã áp. */
  discountRate: number;
  /** "manual" = người lập báo giá nhập %; "auto" = mức tự động (NPP theo giá trị đơn, loại khác 0%). */
  discountMode: "auto" | "manual";
  /** Mức tự động mà đơn này đạt được (để so khi nhập tay). */
  autoDiscountRate: number;
  discountAmount: number;
  total: number;
  vatRate: number | null;
  vatAmount: number;
  grandTotal: number;
  needsApproval: boolean;
  nextTier: { minOrderValue: number; rate: number; remaining: number } | null;
  /** Chỉ Quản trị / Quản lý. */
  totalProfit?: number;
  totalMargin?: number | null;
};

export type PriceChange = {
  id: number;
  scope: "product" | "settings" | "discount";
  productId: number | null;
  sku: string | null;
  productName: string | null;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  changedBy: string | null;
  changedAt: string;
};

export type RetroPeriod = {
  id: number;
  name: string;
  retroDate: string;
  slogan: string;
  cardCount: number;
};

export type RetroCard = {
  id: number;
  periodId: number;
  column: RetroColumn;
  content: string;
  picUserId: number | null;
  picAll: boolean;
  /** Tên dạng chữ (người chưa có tài khoản, hoặc tên lưu kèm khi seed). */
  picName: string | null;
  /** Tên hiển thị: tên tài khoản nếu có, "All", hoặc picName. null = chưa có PIC. */
  picLabel: string | null;
  progress: number | null;
  status: RetroStatus;
  sortOrder: number;
  taskId: number | null;
  taskStatus: TaskStatus | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  /** Người đang xem được sửa / xoá thẻ này không (server tính, cũng chặn ở API). */
  canEdit: boolean;
  canDelete: boolean;
};

export type RetroPerson = { id: number; displayName: string };

