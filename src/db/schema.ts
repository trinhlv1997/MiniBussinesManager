import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { ROLES } from "../shared/permissions";
import { TASK_PRIORITIES, TASK_STATUSES } from "../shared/tasks";
import { DEFAULT_LEAD_FOLLOW_UP_DAYS, LEAD_POTENTIALS, LEAD_SOURCES, LEAD_STATUSES } from "../shared/leads";
import { STRATEGY_COLORS, STRATEGY_ICONS } from "../shared/strategy";
import { PACKAGING_MOVEMENT_TYPES } from "../shared/packaging";
import { CASHBOOK_TYPES, PAYMENT_METHODS } from "../shared/cashbook";
import { ATTENDANCE_SOURCES, DEFAULT_SCHEDULE } from "../shared/attendance";
import { DEFAULT_RETRO_SLOGAN, RETRO_COLUMNS, RETRO_STATUSES } from "../shared/retro";

/**
 * Conventions
 * - Timestamps are UTC ISO-8601 text; business dates are `YYYY-MM-DD` text.
 * - Money is whole VND stored as INTEGER, never floating point.
 * - Inventory rules are enforced by the triggers in migrations/0001_inventory_rules.sql.
 */
const nowUtc = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

const timestamps = {
  createdAt: text("created_at").notNull().default(nowUtc),
  updatedAt: text("updated_at")
    .notNull()
    .default(nowUtc)
    .$onUpdateFn(() => new Date().toISOString()),
};

/**
 * Who created / last changed a row (user ids). NULL for rows created before multi-user accounts
 * when the audit log had no match. Users are never deleted, only deactivated, so names stay available.
 */
const userRef = (name: string) => integer(name).references((): AnySQLiteColumn => adminUsers.id, { onDelete: "set null" });
const authorship = { createdBy: userRef("created_by"), updatedBy: userRef("updated_by") };



/** Login accounts (table name kept from the single-admin era). Role decides what each account may do. */
export const adminUsers = sqliteTable(
  "admin_users",
  {
    id: integer("id").primaryKey(),
    username: text("username").notNull().unique(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    passwordChangedAt: text("password_changed_at").notNull().default(nowUtc),
    /**
     * Vai trò thật (admin / manager / employee), cột `user_role` từ migration 0012.
     * Cột cũ `role` có CHECK chỉ nhận admin/employee mà SQLite không sửa được (dựng lại bảng sẽ
     * kéo theo SET NULL trên phiếu kho đã khoá), nên giữ lại làm `legacyRole` và ghi song song.
     */
    role: text("user_role", { enum: ROLES }).notNull().default("admin"),
    legacyRole: text("role", { enum: ["admin", "employee"] }).notNull().default("admin"),
    /** Employee profile of this account; customers "picked" for that employee are visible to it. */
    employeeId: integer("employee_id").references((): AnySQLiteColumn => employees.id, { onDelete: "set null" }),
    /** Deactivated accounts cannot log in; they are kept so audit history keeps their name. */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    /** Stored here, not derived from audit_logs, because the audit log is only kept for a limited time. */
    lastLoginAt: text("last_login_at"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("admin_users_employee_unique").on(t.employeeId).where(sql`${t.employeeId} IS NOT NULL`),
    check("admin_users_role_check", sql`${t.legacyRole} IN ('admin', 'employee')`),
    check("admin_users_user_role_check", sql`${t.role} IN ('admin', 'manager', 'employee')`),
  ],
);

export const adminSessions = sqliteTable(
  "admin_sessions",
  {
    /** SHA-256 of the cookie token; the token itself is never stored. */
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull().default(nowUtc),
  },
  (t) => [index("admin_sessions_expires_idx").on(t.expiresAt)],
);

/** Fixed-window counters for login throttling (Workers have no shared memory). */
export const authRateLimits = sqliteTable(
  "auth_rate_limits",
  {
    key: text("key").primaryKey(),
    attempts: integer("attempts").notNull(),
    windowStartedAt: text("window_started_at").notNull(),
  },
  (t) => [index("auth_rate_limits_window_idx").on(t.windowStartedAt)],
);

export const employees = sqliteTable(
  "employees",
  {
    id: integer("id").primaryKey(),
    code: text("code").notNull(),
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    email: text("email"),
    position: text("position"),
    hireDate: text("hire_date"),
    status: text("status", { enum: ["active", "on_leave", "resigned"] })
      .notNull()
      .default("active"),
    address: text("address"),
    /** Monthly base salary in whole VND; NULL when not entered. */
    baseSalary: integer("base_salary"),
    note: text("note"),
    /** Small resized image as a data URL; the MVP does not use R2. */
    avatar: text("avatar"),
    /** Lowercase text without diacritics, so search ignores case and Vietnamese accents. */
    searchText: text("search_text").notNull().default(""),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    uniqueIndex("employees_code_unique").on(t.code),
    index("employees_status_idx").on(t.status),
    index("employees_name_idx").on(t.fullName),
    check("employees_status_check", sql`${t.status} IN ('active', 'on_leave', 'resigned')`),
    check("employees_base_salary_check", sql`${t.baseSalary} IS NULL OR ${t.baseSalary} >= 0`),
  ],
);

export const customers = sqliteTable(
  "customers",
  {
    id: integer("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    type: text("type", { enum: ["individual", "business"] }).notNull(),
    /** Customer tier: 'vip' (distributor), 'normal' (dealer) or 'basic' (retail). */
    tier: text("tier", { enum: ["basic", "normal", "vip"] }).notNull().default("normal"),
    /** Employee who looks after this customer (optional). Cleared when the employee is deleted. */
    careEmployeeId: integer("care_employee_id").references(() => employees.id, { onDelete: "set null" }),
    contactName: text("contact_name"),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    taxCode: text("tax_code"),
    note: text("note"),
    /** Lowercase text without diacritics, so search ignores case and Vietnamese accents. */
    searchText: text("search_text").notNull().default(""),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    index("customers_created_by_idx").on(t.createdBy),
    uniqueIndex("customers_code_unique").on(t.code),
    index("customers_type_idx").on(t.type),
    index("customers_tier_idx").on(t.tier),
    index("customers_care_employee_idx").on(t.careEmployeeId),
    index("customers_created_idx").on(t.createdAt),
    index("customers_name_idx").on(t.name),
    check("customers_type_check", sql`${t.type} IN ('individual', 'business')`),
    check("customers_tier_check", sql`${t.tier} IN ('basic', 'normal', 'vip')`),
  ],
);

export const customerNotes = sqliteTable(
  "customer_notes",
  {
    id: integer("id").primaryKey(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    createdBy: userRef("created_by"),
    ...timestamps,
  },
  (t) => [index("customer_notes_customer_idx").on(t.customerId, t.createdAt)],
);

export const productCategories = sqliteTable("product_categories", {
  id: integer("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull().unique(),
  description: text("description"),
  ...authorship,
  ...timestamps,
});

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey(),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => productCategories.id, { onDelete: "restrict" }),
    unit: text("unit").notNull(),
    costPrice: integer("cost_price").notNull().default(0),
    /** Giá khách lẻ (giá niêm yết). */
    salePrice: integer("sale_price").notNull().default(0),
    /** Giá đại lý; NULL = bằng giá lẻ (tính lúc dùng, nên đổi giá lẻ thì giá này đổi theo). */
    dealerPrice: integer("dealer_price"),
    /** Giá nhà phân phối; NULL = bằng giá lẻ. */
    distributorPrice: integer("distributor_price"),
    minStock: integer("min_stock").notNull().default(0),
    brand: text("brand"),
    specifications: text("specifications"),
    warrantyMonths: integer("warranty_months").notNull().default(0),
    description: text("description"),
    status: text("status", { enum: ["active", "discontinued"] })
      .notNull()
      .default("active"),
    image: text("image"),
    /** Lowercase text without diacritics, so search ignores case and Vietnamese accents. */
    searchText: text("search_text").notNull().default(""),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    uniqueIndex("products_sku_unique").on(t.sku),
    index("products_category_idx").on(t.categoryId),
    index("products_status_idx").on(t.status),
    index("products_name_idx").on(t.name),
    check("products_cost_price_check", sql`${t.costPrice} >= 0`),
    check("products_sale_price_check", sql`${t.salePrice} >= 0`),
    check("products_dealer_price_check", sql`${t.dealerPrice} IS NULL OR (typeof(${t.dealerPrice}) = 'integer' AND ${t.dealerPrice} >= 0)`),
    check("products_distributor_price_check", sql`${t.distributorPrice} IS NULL OR (typeof(${t.distributorPrice}) = 'integer' AND ${t.distributorPrice} >= 0)`),
    check("products_min_stock_check", sql`${t.minStock} >= 0`),
    check("products_status_check", sql`${t.status} IN ('active', 'discontinued')`),
  ],
);

export const inventoryTransactions = sqliteTable(
  "inventory_transactions",
  {
    id: integer("id").primaryKey(),
    code: text("code").notNull().unique(),
    type: text("type", { enum: ["import", "export", "adjust", "reversal"] }).notNull(),
    status: text("status", { enum: ["draft", "confirmed", "cancelled"] })
      .notNull()
      .default("draft"),
    transactionDate: text("transaction_date").notNull(),
    /** External reference of the document, such as an order number. */
    reference: text("reference"),
    /** Recipient of an export: one customer or one employee. */
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "restrict" }),
    employeeId: integer("employee_id").references(() => employees.id, { onDelete: "restrict" }),
    reason: text("reason"),
    note: text("note"),
    /**
     * Thuế suất VAT (%) chốt lúc lập phiếu; NULL = phiếu không tính VAT. Đơn giá luôn là giá chưa thuế,
     * tiền VAT = tổng tiền hàng × thuế suất, làm tròn đến đồng (shared/vat.ts).
     */
    vatRate: integer("vat_rate"),
    /** Chiết khấu nhập theo % (chỉ để hiển thị); NULL khi nhập theo số tiền hoặc không chiết khấu. */
    discountPercent: real("discount_percent"),
    /** Tiền chiết khấu (đồng) trừ trước VAT, server tính khi lưu phiếu (shared/discount.ts); 0 = không có. */
    discountAmount: integer("discount_amount").notNull().default(0),
    reversalOfId: integer("reversal_of_id")
      .unique()
      .references((): AnySQLiteColumn => inventoryTransactions.id, { onDelete: "restrict" }),
    confirmedAt: text("confirmed_at"),
    confirmedBy: userRef("confirmed_by"),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    index("inventory_tx_list_idx").on(t.status, t.transactionDate),
    index("inventory_tx_type_idx").on(t.type, t.transactionDate),
    index("inventory_tx_customer_idx").on(t.customerId),
    index("inventory_tx_employee_idx").on(t.employeeId),
    check("inventory_tx_type_check", sql`${t.type} IN ('import', 'export', 'adjust', 'reversal')`),
    check("inventory_tx_status_check", sql`${t.status} IN ('draft', 'confirmed', 'cancelled')`),
    check(
      "inventory_tx_reversal_check",
      sql`(${t.type} = 'reversal') = (${t.reversalOfId} IS NOT NULL)`,
    ),
    check("inventory_tx_reason_check", sql`${t.type} <> 'adjust' OR ${t.reason} IS NOT NULL`),
    check("inventory_tx_discount_amount_check", sql`${t.discountAmount} >= 0`),
    check(
      "inventory_tx_discount_percent_check",
      sql`${t.discountPercent} IS NULL OR (${t.discountPercent} > 0 AND ${t.discountPercent} <= 100)`,
    ),
  ],
);

export const inventoryTransactionItems = sqliteTable(
  "inventory_transaction_items",
  {
    id: integer("id").primaryKey(),
    transactionId: integer("transaction_id")
      .notNull()
      .references(() => inventoryTransactions.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    /** Signed stock movement: positive adds stock, negative removes it. */
    quantityDelta: integer("quantity_delta").notNull(),
    unitPrice: integer("unit_price"),
    /** Cost price when an export was confirmed, so later cost changes keep past profit intact. */
    unitCost: integer("unit_cost"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("inventory_items_tx_product_unique").on(t.transactionId, t.productId),
    index("inventory_items_product_idx").on(t.productId),
    check("inventory_items_delta_check", sql`${t.quantityDelta} <> 0`),
    check("inventory_items_price_check", sql`${t.unitPrice} IS NULL OR ${t.unitPrice} >= 0`),
  ],
);

/**
 * Đánh dấu phiếu XUẤT đã xác nhận là "đã đóng gói, gửi đi" để khỏi gửi nhầm / gửi trùng.
 * Bảng riêng vì phiếu đã xác nhận bị trigger khoá (trg_tx_locked_update): có dòng = đã gửi.
 * Xoá phiếu xuất (Quản trị) thì dòng tự xoá theo.
 */
export const inventoryShipments = sqliteTable("inventory_shipments", {
  transactionId: integer("transaction_id")
    .primaryKey()
    .references(() => inventoryTransactions.id, { onDelete: "cascade" }),
  shippedAt: text("shipped_at").notNull().default(nowUtc),
  shippedBy: userRef("shipped_by"),
});

/** Current stock per product. Rows are maintained only by database triggers. */
export const inventoryBalances = sqliteTable(
  "inventory_balances",
  {
    productId: integer("product_id")
      .primaryKey()
      .references(() => products.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(0),
    updatedAt: text("updated_at").notNull().default(nowUtc),
  },
  (t) => [
    index("inventory_balances_quantity_idx").on(t.quantity),
    check("inventory_balances_non_negative", sql`${t.quantity} >= 0`),
  ],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: integer("id").primaryKey(),
    actorId: integer("actor_id").references(() => adminUsers.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    /** JSON text. Never put passwords, tokens or other secrets here. */
    metadata: text("metadata"),
    createdAt: text("created_at").notNull().default(nowUtc),
  },
  (t) => [
    index("audit_logs_created_idx").on(t.createdAt),
    index("audit_logs_entity_idx").on(t.entityType, t.entityId),
  ],
);

export const companySettings = sqliteTable(
  "company_settings",
  {
    id: integer("id").primaryKey(),
    companyName: text("company_name").notNull(),
    logo: text("logo"),
    address: text("address"),
    phone: text("phone"),
    email: text("email"),
    taxCode: text("tax_code"),
    appName: text("app_name").notNull().default("Mini Business Manager"),
    dateFormat: text("date_format").notNull().default("DD/MM/YYYY"),
    currency: text("currency").notNull().default("VND"),
    timezone: text("timezone").notNull().default("Asia/Ho_Chi_Minh"),
    /** Thuế suất VAT (%) áp cho phiếu nhập / xuất có tick VAT. */
    vatRate: integer("vat_rate").notNull().default(8),
    /** Phiếu mới có tick VAT sẵn hay không. */
    vatDefault: integer("vat_default", { mode: "boolean" }).notNull().default(false),
    /** Khách tiềm năng đang chăm sóc quá số ngày này (tính từ ngày bắt đầu CS) thì báo "Cần xử lý". */
    leadFollowUpDays: integer("lead_follow_up_days").notNull().default(DEFAULT_LEAD_FOLLOW_UP_DAYS),
    /** Bật chức năng Chấm công (shared/permissions.ts FeatureFlags). */
    attendanceEnabled: integer("attendance_enabled", { mode: "boolean" }).notNull().default(false),
    /** IP wifi văn phòng được phép chấm công, mỗi dòng một IP; rỗng = không kiểm tra. Chỉ Admin đọc. */
    officeIps: text("office_ips").notNull().default(""),
    /** Giờ làm việc "HH:MM" và khung chấm công ± phút (shared/attendance.ts WorkSchedule). */
    workMorningStart: text("work_morning_start").notNull().default(DEFAULT_SCHEDULE.morningStart),
    workMorningEnd: text("work_morning_end").notNull().default(DEFAULT_SCHEDULE.morningEnd),
    workAfternoonStart: text("work_afternoon_start").notNull().default(DEFAULT_SCHEDULE.afternoonStart),
    workAfternoonEnd: text("work_afternoon_end").notNull().default(DEFAULT_SCHEDULE.afternoonEnd),
    attendanceWindowMinutes: integer("attendance_window_minutes").notNull().default(DEFAULT_SCHEDULE.windowMinutes),
    /** Ngày nghỉ dạng JSON [{ from, to, name }] (vài chục dòng, đọc cả cụm cùng Cài đặt). */
    holidays: text("holidays").notNull().default("[]"),
    /** Ngày bắt đầu kỳ công 1-28 (1 = tháng dương lịch). */
    workMonthStartDay: integer("work_month_start_day").notNull().default(DEFAULT_SCHEDULE.monthStartDay),
    ...timestamps,
  },
  (t) => [check("company_settings_single_row", sql`${t.id} = 1`)],
);

/**
 * Chấm công (shared/attendance.ts): mỗi nhân viên một dòng mỗi ngày, giờ Vào / Ra là UTC ISO.
 * Công không lưu sẵn mà tính từ giờ Vào / Ra khi xem bảng công.
 */
export const attendanceRecords = sqliteTable(
  "attendance_records",
  {
    id: integer("id").primaryKey(),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    workDate: text("work_date").notNull(),
    checkInAt: text("check_in_at").notNull(),
    checkOutAt: text("check_out_at"),
    checkInIp: text("check_in_ip"),
    checkOutIp: text("check_out_ip"),
    /** self = nhân viên tự bấm; admin = Admin nhập tay hoặc đã sửa. */
    source: text("source", { enum: ATTENDANCE_SOURCES }).notNull().default("self"),
    note: text("note"),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    uniqueIndex("attendance_employee_day_unique").on(t.employeeId, t.workDate),
    index("attendance_work_date_idx").on(t.workDate),
    check("attendance_source_check", sql`${t.source} IN ('self', 'admin')`),
    check("attendance_out_after_in_check", sql`${t.checkOutAt} IS NULL OR ${t.checkOutAt} > ${t.checkInAt}`),
  ],
);

/** Nhóm làm việc: một Quản lý phụ trách, nhiều thành viên. Quản lý thấy và giao việc cho thành viên nhóm mình. */
export const teams = sqliteTable("teams", {
  id: integer("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
  managerId: integer("manager_id").references(() => adminUsers.id, { onDelete: "set null" }),
  ...authorship,
  ...timestamps,
});

/** Bao bì (shared/packaging.ts). `quantity` là tồn hiện tại, chỉ đổi cùng một dòng packaging_movements. */
export const packagingItems = sqliteTable(
  "packaging_items",
  {
    id: integer("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    /** Đơn giá hiện tại (VND); nhập bao bì có đơn giá thì cập nhật theo giá mới nhất. */
    unitCost: integer("unit_cost").notNull().default(0),
    supplier: text("supplier"),
    minStock: integer("min_stock").notNull().default(0),
    quantity: integer("quantity").notNull().default(0),
    note: text("note"),
    searchText: text("search_text").notNull().default(""),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    uniqueIndex("packaging_items_code_unique").on(t.code),
    check("packaging_items_unit_cost_check", sql`${t.unitCost} >= 0`),
    check("packaging_items_min_stock_check", sql`${t.minStock} >= 0`),
    // Xuất / kiểm kê làm tồn âm thì cả lô ghi bị huỷ.
    check("packaging_items_quantity_check", sql`${t.quantity} >= 0`),
  ],
);

/** Lịch sử nhập / xuất / kiểm kê bao bì; không sửa, không xoá (sai thì lập dòng kiểm kê). */
export const packagingMovements = sqliteTable(
  "packaging_movements",
  {
    id: integer("id").primaryKey(),
    itemId: integer("item_id")
      .notNull()
      .references(() => packagingItems.id, { onDelete: "restrict" }),
    type: text("type", { enum: PACKAGING_MOVEMENT_TYPES }).notNull(),
    quantityDelta: integer("quantity_delta").notNull(),
    /** Tồn sau khi ghi dòng này. */
    balanceAfter: integer("balance_after").notNull(),
    /** Đơn giá lúc nhập (chỉ dòng nhập). */
    unitCost: integer("unit_cost"),
    movementDate: text("movement_date").notNull(),
    note: text("note"),
    createdBy: userRef("created_by"),
    createdAt: text("created_at").notNull().default(nowUtc),
  },
  (t) => [
    index("packaging_movements_item_idx").on(t.itemId, t.id),
    check("packaging_movements_type_check", sql`${t.type} IN ('import', 'export', 'adjust')`),
  ],
);

/** Định mức bao bì: 1 đơn vị sản phẩm dùng `quantity` (có thể lẻ, vd 0,5 m băng keo) đơn vị bao bì. */
export const productPackaging = sqliteTable(
  "product_packaging",
  {
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => packagingItems.id, { onDelete: "restrict" }),
    quantity: real("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.itemId] }),
    index("product_packaging_item_idx").on(t.itemId),
    check("product_packaging_quantity_check", sql`${t.quantity} > 0`),
  ],
);

/** Danh mục thu / chi (Tiền điện, Tiền nước…). Loại thu / chi cố định sau khi tạo. */
/**
 * Bảng giá & Chiết khấu (shared/pricing-calc.ts). Chỉ lưu dữ liệu đầu vào; giá gốc, lợi nhuận, giá sau chiết khấu
 * luôn tính lại. Giá niêm yết / NPP / đại lý vẫn nằm ở `products` để phiếu xuất kho dùng chung một nguồn.
 */
export const pricingSettings = sqliteTable(
  "pricing_settings",
  {
    id: integer("id").primaryKey(),
    operatingCost: integer("operating_cost").notNull(),
    shippingCost: integer("shipping_cost").notNull(),
    /** Không còn dùng: vỏ hộp giờ tính đủ 100% vào giá gốc. Giữ cột vì không xoá dữ liệu (SQLite không bỏ cột NOT NULL nhẹ nhàng). */
    boxRatio: real("box_ratio").notNull(),
    includeCarton: integer("include_carton", { mode: "boolean" }).notNull(),
    /** Không còn dùng: giá đại lý giờ nhập tay từng mẫu. Giữ cột như box_ratio. */
    dealerRatio: real("dealer_ratio").notNull(),
    updatedBy: userRef("updated_by"),
    updatedAt: text("updated_at").notNull().default(nowUtc),
  },
  (t) => [
    check("pricing_settings_single_row", sql`${t.id} = 1`),
    check("pricing_settings_costs_check", sql`${t.operatingCost} >= 0 AND ${t.shippingCost} >= 0`),
    check("pricing_settings_ratio_check", sql`${t.boxRatio} BETWEEN 0 AND 1 AND ${t.dealerRatio} BETWEEN 0 AND 1`),
  ],
);

/** Chiết khấu NPP theo giá trị đơn (tiền hàng trước chiết khấu). */
export const pricingDiscountTiers = sqliteTable(
  "pricing_discount_tiers",
  {
    id: integer("id").primaryKey(),
    minOrderValue: integer("min_order_value").notNull(),
    rate: real("rate").notNull(),
  },
  (t) => [
    uniqueIndex("pricing_discount_tiers_min_unique").on(t.minOrderValue),
    check("pricing_discount_tiers_min_check", sql`${t.minOrderValue} >= 0`),
    check("pricing_discount_tiers_rate_check", sql`${t.rate} >= 0 AND ${t.rate} < 1`),
  ],
);

/** Chi phí đầu vào mỗi bóng; có dòng ở đây nghĩa là sản phẩm nằm trong Bảng giá. */
export const productCosts = sqliteTable(
  "product_costs",
  {
    productId: integer("product_id")
      .primaryKey()
      .references(() => products.id, { onDelete: "cascade" }),
    bulbCost: integer("bulb_cost").notNull().default(0),
    /** Giá vỏ hộp 100% (chưa nhân tỷ lệ vỏ hộp). */
    boxCost: integer("box_cost").notNull().default(0),
    /** Vỏ thùng chia cho mỗi bóng. */
    cartonCost: integer("carton_cost").notNull().default(0),
    ...authorship,
    ...timestamps,
  },
  (t) => [check("product_costs_check", sql`${t.bulbCost} >= 0 AND ${t.boxCost} >= 0 AND ${t.cartonCost} >= 0`)],
);

/** Lịch sử sửa giá: ai sửa, lúc nào, trường nào, giá cũ → giá mới. Chỉ thêm, không sửa / xoá. */
export const priceChanges = sqliteTable(
  "price_changes",
  {
    id: integer("id").primaryKey(),
    /** product | settings | discount */
    scope: text("scope", { enum: ["product", "settings", "discount"] }).notNull(),
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    field: text("field").notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    changedBy: userRef("changed_by"),
    changedAt: text("changed_at").notNull().default(nowUtc),
  },
  (t) => [
    index("price_changes_product_idx").on(t.productId, t.id),
    index("price_changes_changed_idx").on(t.changedAt),
    check("price_changes_scope_check", sql`${t.scope} IN ('product', 'settings', 'discount')`),
  ],
);

export const cashbookCategories = sqliteTable(
  "cashbook_categories",
  {
    id: integer("id").primaryKey(),
    type: text("type", { enum: CASHBOOK_TYPES }).notNull(),
    name: text("name").notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("cashbook_categories_type_name_unique").on(t.type, t.name),
    check("cashbook_categories_type_check", sql`${t.type} IN ('income', 'expense')`),
  ],
);

/** Một khoản thu / chi. `type` chép từ danh mục để lọc, tổng hợp không cần nối bảng. */
export const cashbookEntries = sqliteTable(
  "cashbook_entries",
  {
    id: integer("id").primaryKey(),
    type: text("type", { enum: CASHBOOK_TYPES }).notNull(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => cashbookCategories.id, { onDelete: "restrict" }),
    amount: integer("amount").notNull(),
    /** `YYYY-MM-DD` theo giờ Việt Nam. */
    entryDate: text("entry_date").notNull(),
    paymentMethod: text("payment_method", { enum: PAYMENT_METHODS }).notNull().default("cash"),
    note: text("note"),
    searchText: text("search_text").notNull().default(""),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    index("cashbook_entries_date_idx").on(t.entryDate),
    index("cashbook_entries_category_idx").on(t.categoryId),
    check("cashbook_entries_type_check", sql`${t.type} IN ('income', 'expense')`),
    check("cashbook_entries_amount_check", sql`${t.amount} > 0`),
    check("cashbook_entries_method_check", sql`${t.paymentMethod} IN ('cash', 'bank')`),
  ],
);

/** Thành viên nhóm. Mỗi tài khoản thuộc tối đa một nhóm (unique user_id). */
export const teamMembers = sqliteTable(
  "team_members",
  {
    teamId: integer("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull().default(nowUtc),
  },
  (t) => [uniqueIndex("team_members_user_unique").on(t.userId), index("team_members_team_idx").on(t.teamId)],
);

/** Công việc. Ngày là `YYYY-MM-DD` theo giờ Việt Nam; tài khoản không bao giờ bị xoá nên người nhận dùng RESTRICT. */
export const tasks = sqliteTable(
  "tasks",
  {
    id: integer("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    assigneeId: integer("assignee_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "restrict" }),
    assignerId: userRef("assigner_id"),
    priority: text("priority", { enum: TASK_PRIORITIES }).notNull().default("medium"),
    status: text("status", { enum: TASK_STATUSES }).notNull().default("open"),
    startDate: text("start_date"),
    dueDate: text("due_date").notNull(),
    requiresReview: integer("requires_review", { mode: "boolean" }).notNull().default(false),
    cancelRequestedAt: text("cancel_requested_at"),
    cancelRequestReason: text("cancel_request_reason"),
    cancelRequestedBy: userRef("cancel_requested_by"),
    completedAt: text("completed_at"),
    searchText: text("search_text").notNull().default(""),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    index("tasks_assignee_status_idx").on(t.assigneeId, t.status),
    index("tasks_due_date_idx").on(t.dueDate),
    check("tasks_priority_check", sql`${t.priority} IN ('low', 'medium', 'high', 'urgent')`),
    check("tasks_status_check", sql`${t.status} IN ('open', 'in_progress', 'review', 'done', 'cancelled')`),
    check("tasks_dates_check", sql`${t.startDate} IS NULL OR ${t.startDate} <= ${t.dueDate}`),
  ],
);

/** Lịch sử thay đổi từng task: ai đổi trường nào, từ giá trị gì sang giá trị gì. Xoá task thì xoá theo. */
export const taskHistory = sqliteTable(
  "task_history",
  {
    id: integer("id").primaryKey(),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    actorId: userRef("actor_id"),
    field: text("field").notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    /** Lý do / ghi chú người dùng nhập khi đổi trạng thái (không bắt buộc). */
    note: text("note"),
    createdAt: text("created_at").notNull().default(nowUtc),
  },
  (t) => [index("task_history_task_idx").on(t.taskId, t.id)],
);

/**
 * Khách tiềm năng từ quảng cáo. Khi chốt được, "Thêm vào danh sách" tạo khách hàng chính thức
 * (customer_id) và hồ sơ này giữ lại làm lịch sử, không sửa được nữa.
 */
export const leads = sqliteTable(
  "leads",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    /** Đã chuẩn hoá (bỏ khoảng trắng, dấu chấm…) giống số điện thoại khách hàng, để so trùng. */
    phone: text("phone").notNull(),
    address: text("address"),
    note: text("note"),
    picEmployeeId: integer("pic_employee_id").references(() => employees.id, { onDelete: "set null" }),
    potential: text("potential", { enum: LEAD_POTENTIALS }).notNull().default("medium"),
    /** Ngày bắt đầu chăm sóc, `YYYY-MM-DD` theo giờ Việt Nam; NULL = chưa liên hệ (status "new"). */
    startDate: text("start_date"),
    tier: text("tier", { enum: ["basic", "normal", "vip"] }).notNull().default("normal"),
    source: text("source", { enum: LEAD_SOURCES }),
    status: text("status", { enum: LEAD_STATUSES }).notNull().default("new"),
    lostReason: text("lost_reason"),
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
    convertedAt: text("converted_at"),
    convertedBy: userRef("converted_by"),
    searchText: text("search_text").notNull().default(""),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    index("leads_status_idx").on(t.status, t.startDate),
    index("leads_pic_idx").on(t.picEmployeeId),
    index("leads_phone_idx").on(t.phone),
    check("leads_potential_check", sql`${t.potential} IN ('high', 'medium', 'low')`),
    check("leads_tier_check", sql`${t.tier} IN ('basic', 'normal', 'vip')`),
    check("leads_status_check", sql`${t.status} IN ('new', 'caring', 'converted', 'lost')`),
    check(
      "leads_source_check",
      sql`${t.source} IS NULL OR ${t.source} IN ('facebook', 'zalo', 'tiktok', 'google', 'website', 'referral', 'other')`,
    ),
  ],
);

/** Tab chiến lược kinh doanh (Sale, CSKH, Đi thị trường…). Xoá tab thì xoá theo mục tiêu và kế hoạch của tab. */
export const strategies = sqliteTable(
  "strategies",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    color: text("color", { enum: STRATEGY_COLORS }).notNull().default("blue"),
    icon: text("icon", { enum: STRATEGY_ICONS }).notNull().default("target"),
    description: text("description"),
    /** Tab ẩn chỉ Quản trị thấy (để soạn trước hoặc tạm ngưng). */
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    ...authorship,
    ...timestamps,
  },
  (t) => [index("strategies_order_idx").on(t.sortOrder, t.id)],
);

/** Mục tiêu / KPI của một chiến lược: chỉ tiêu và kết quả hiện tại (số thực, vd 2,5 tỷ hoặc 30%). */
export const strategyGoals = sqliteTable(
  "strategy_goals",
  {
    id: integer("id").primaryKey(),
    strategyId: integer("strategy_id")
      .notNull()
      .references(() => strategies.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    unit: text("unit"),
    target: real("target").notNull(),
    current: real("current").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("strategy_goals_strategy_idx").on(t.strategyId, t.sortOrder)],
);

/** Kế hoạch hành động của một chiến lược: việc, người phụ trách, hạn, đã xong. */
export const strategyActions = sqliteTable(
  "strategy_actions",
  {
    id: integer("id").primaryKey(),
    strategyId: integer("strategy_id")
      .notNull()
      .references(() => strategies.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    ownerEmployeeId: integer("owner_employee_id").references(() => employees.id, { onDelete: "set null" }),
    dueDate: text("due_date"),
    done: integer("done", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("strategy_actions_strategy_idx").on(t.strategyId, t.sortOrder)],
);

/**
 * Bảng quy trình của một chiến lược (vd: quy trình tìm kiếm khách hàng trong tab Sale).
 * Mỗi dòng là một bước; ghi chú riêng cho từng loại khách NPP / Đại lý / Khách lẻ (để trống = áp dụng chung).
 */
export const strategySteps = sqliteTable(
  "strategy_steps",
  {
    id: integer("id").primaryKey(),
    strategyId: integer("strategy_id")
      .notNull()
      .references(() => strategies.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** Việc cần làm (áp dụng cho mọi loại khách). */
    description: text("description"),
    /** Thời hạn / thời điểm thực hiện, vd "Trong 24 giờ", "Sau 2 ngày giao mẫu". */
    timing: text("timing"),
    /** Kết quả cần có để coi là xong bước. */
    output: text("output"),
    nppNote: text("npp_note"),
    dealerNote: text("dealer_note"),
    retailNote: text("retail_note"),
    optional: integer("optional", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("strategy_steps_strategy_idx").on(t.strategyId, t.sortOrder)],
);

/** Kỳ retro công việc (mỗi buổi retro một kỳ). Kỳ cũ giữ nguyên để xem lại. */
export const retroPeriods = sqliteTable(
  "retro_periods",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    /** Ngày họp retro, YYYY-MM-DD. */
    retroDate: text("retro_date").notNull(),
    slogan: text("slogan").notNull().default(DEFAULT_RETRO_SLOGAN),
    ...authorship,
    ...timestamps,
  },
  (t) => [uniqueIndex("retro_periods_name_unique").on(t.name), index("retro_periods_date_idx").on(t.retroDate)],
);

/**
 * Thẻ ý kiến của một kỳ retro. PIC là một trong ba: tài khoản (pic_user_id), cả team (pic_all = 1)
 * hoặc tên dạng chữ khi người đó chưa có tài khoản (pic_name). sort_order là số thực để chèn / kéo thả
 * chỉ cập nhật đúng thẻ được kéo.
 */
export const retroCards = sqliteTable(
  "retro_cards",
  {
    id: integer("id").primaryKey(),
    periodId: integer("period_id")
      .notNull()
      .references(() => retroPeriods.id, { onDelete: "cascade" }),
    column: text("column_key", { enum: RETRO_COLUMNS }).notNull(),
    content: text("content").notNull(),
    picUserId: integer("pic_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    picAll: integer("pic_all", { mode: "boolean" }).notNull().default(false),
    picName: text("pic_name"),
    /** 0-100, NULL khi không theo dõi tiến độ. */
    progress: integer("progress"),
    status: text("status", { enum: RETRO_STATUSES }).notNull().default("todo"),
    sortOrder: real("sort_order").notNull().default(0),
    /** Công việc tạo từ thẻ (mục Công việc). Xoá task thì thẻ chỉ mất liên kết. */
    taskId: integer("task_id").references(() => tasks.id, { onDelete: "set null" }),
    ...authorship,
    ...timestamps,
  },
  (t) => [
    index("retro_cards_period_idx").on(t.periodId, t.column, t.sortOrder),
    index("retro_cards_task_idx").on(t.taskId),
    check("retro_cards_column_check", sql`${t.column} IN ('issue', 'achieved', 'goal')`),
    check("retro_cards_status_check", sql`${t.status} IN ('todo', 'doing', 'done')`),
    check("retro_cards_progress_check", sql`${t.progress} IS NULL OR (${t.progress} BETWEEN 0 AND 100)`),
  ],
);

