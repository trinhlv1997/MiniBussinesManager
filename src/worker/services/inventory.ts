import { type SQL, aliasedTable, and, count, eq, exists, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { formatDate, formatDateTime, vnToday } from "@shared/format";
import { TRANSACTION_STATUS_LABELS, TRANSACTION_TYPE_LABELS, type CustomerTier, type TransactionType } from "@shared/labels";
import { canDeleteConfirmedExport, canSeeDistributorPrice, seesAllCustomers, seesTeamScope } from "@shared/permissions";
import { type DiscountType, resolveDiscount } from "@shared/discount";
import { priceForTier } from "@shared/pricing";
import type { InventoryLine, InventoryTransaction, InventoryTransactionDetail } from "@shared/types";
import type {
  AdjustInput,
  ExportDocumentInput,
  PricedDocumentInput,
  TransactionListQuery,
} from "@shared/validation/inventory";
import type { Db } from "../../db/client";
import type { Actor } from "../env";
import {
  customers,
  employees,
  inventoryBalances,
  inventoryShipments as shipments,
  inventoryTransactionItems as items,
  inventoryTransactions as transactions,
  products,
} from "../../db/schema";
import type { ExportColumn } from "../lib/export";
import { isCustomerVisible } from "./customers";
import { getSettings } from "./settings";
import { teamEmployeeIds } from "./team-scope";
import { auditQuery, dbErrorText, matchSearch, notFound, pageOffset, runBatch, toPage } from "../lib/db";
import { ApiError } from "../lib/errors";

type DocumentType = "import" | "export" | "adjust";
type Line = { productId: number; quantityDelta: number; unitPrice: number | null };
type Recipient = { customerId: number | null; employeeId: number | null };
type DocumentFields = Recipient & {
  transactionDate: string;
  reference: string | null;
  note: string | null;
  reason: string | null;
};
type Discount = { type: DiscountType; value: number | null };
type DocumentInput = DocumentFields & { lines: Line[]; confirm: boolean; vat: boolean; discount: Discount };
type ProductFacts = {
  id: number;
  name: string;
  status: string;
  costPrice: number;
  salePrice: number;
  dealerPrice: number | null;
  distributorPrice: number | null;
  quantity: number;
};

const CODE_PREFIX: Record<TransactionType, string> = {
  import: "PN",
  export: "PX",
  adjust: "DC",
  reversal: "DN",
};

/** Lines are inserted in chunks to stay under D1's 100 bound parameters per statement. */
const LINES_PER_STATEMENT = 20;

// Valid only inside a batch, which D1 runs as a single uninterrupted transaction.
const NEWEST_ID = sql<number>`(SELECT MAX(id) FROM inventory_transactions)`;

const subtotalSql = sql`COALESCE(SUM(ABS(${items.quantityDelta}) * ${items.unitPrice}), 0)`;
/** Tiền hàng sau chiết khấu: VAT tính trên số này (shared/discount.ts). */
const netSql = sql`(${subtotalSql} - ${transactions.discountAmount})`;
/** Cùng công thức với vatAmountOf (shared/vat.ts): làm tròn đến đồng bằng phép chia số nguyên. */
const vatAmountSql = (subtotal: SQL) =>
  sql`CASE WHEN ${transactions.vatRate} IS NULL THEN 0 ELSE (${subtotal} * ${transactions.vatRate} + 50) / 100 END`;

const summaryColumns = {
  id: transactions.id,
  code: transactions.code,
  type: transactions.type,
  status: transactions.status,
  transactionDate: transactions.transactionDate,
  reference: transactions.reference,
  customerId: transactions.customerId,
  employeeId: transactions.employeeId,
  // Deleted people stay visible here, so old documents keep their recipient.
  recipientCode: sql<string | null>`COALESCE(${customers.code}, ${employees.code})`.as("recipient_code"),
  recipientName: sql<string | null>`COALESCE(${customers.name}, ${employees.fullName})`.as("recipient_name"),
  reason: transactions.reason,
  note: transactions.note,
  reversalOfId: transactions.reversalOfId,
  confirmedAt: transactions.confirmedAt,
  confirmedBy: transactions.confirmedBy,
  createdBy: transactions.createdBy,
  updatedBy: transactions.updatedBy,
  createdAt: transactions.createdAt,
  lineCount: sql<number>`COUNT(${items.id})`,
  totalQuantity: sql<number>`COALESCE(SUM(ABS(${items.quantityDelta})), 0)`,
  totalAmount: sql<number>`${subtotalSql}`,
  discountPercent: transactions.discountPercent,
  discountAmount: transactions.discountAmount,
  vatRate: transactions.vatRate,
  vatAmount: sql<number>`${vatAmountSql(netSql)}`,
  grandTotal: sql<number>`${netSql} + ${vatAmountSql(netSql)}`,
  shippedAt: shipments.shippedAt,
  shippedBy: shipments.shippedBy,
};

const insufficientStock = (detail?: string) =>
  new ApiError(409, "INSUFFICIENT_STOCK", detail ?? "Không đủ tồn kho để thực hiện giao dịch");

function translateLedgerError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  const text = dbErrorText(error);
  if (text.includes("CHECK constraint failed")) throw insufficientStock();
  if (text.includes("INVENTORY_TRANSACTION_LOCKED")) throw notDraft();
  if (text.includes("INVENTORY_PRODUCT_DELETED")) {
    throw new ApiError(409, "PRODUCT_UNAVAILABLE", "Phiếu có sản phẩm đã bị xóa");
  }
  if (text.includes("inventory_transactions.reversal_of_id")) throw alreadyReversed();
  if (text.includes("INVENTORY_INVALID_REVERSAL")) {
    throw new ApiError(409, "INVALID_REVERSAL", "Phiếu này không thể đảo ngược");
  }
  if (text.includes("INVENTORY_INVALID_RECIPIENT")) {
    throw recipientError("customerId", "Người nhận không hợp lệ");
  }
  throw error;
}

const recipientError = (field: "customerId" | "employeeId" | "discountValue", message: string) =>
  new ApiError(422, "VALIDATION_ERROR", message, { [field]: message });

async function assertRecipientExists(db: Db, { customerId, employeeId }: Recipient, actor: Actor) {
  // Employee chỉ xuất cho khách trong phạm vi của mình, và không cấp phát nội bộ cho nhân viên khác.
  // Quản lý (trưởng nhóm) xuất cho khách của cả nhóm và cấp phát cho chính mình / thành viên nhóm.
  if (!seesAllCustomers(actor.role)) {
    if (employeeId && !seesTeamScope(actor.role)) throw recipientError("employeeId", "Bạn không có quyền xuất kho cho nhân viên");
    if (employeeId && !(await teamEmployeeIds(db, actor)).includes(employeeId)) {
      throw recipientError("employeeId", "Bạn chỉ được xuất kho cho mình hoặc thành viên nhóm mình");
    }
    if (customerId && !(await isCustomerVisible(db, customerId, actor))) {
      throw recipientError("customerId", "Khách hàng không tồn tại hoặc không thuộc phạm vi của bạn");
    }
  }
  if (customerId) {
    const [row] = await db
      .select({ id: customers.id, tier: customers.tier })
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (!row) throw recipientError("customerId", "Khách hàng không tồn tại hoặc đã bị xóa");
    // Nhân viên không bán giá phân phối (NPP) nên không xuất kho cho khách VIP.
    if (row.tier === "vip" && !canSeeDistributorPrice(actor.role)) {
      throw recipientError("customerId", "Nhân viên không được xuất kho cho khách hàng NPP (VIP)");
    }
  }
  if (employeeId) {
    const [row] = await db
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.id, employeeId))
      .limit(1);
    if (!row) throw recipientError("employeeId", "Nhân viên không tồn tại hoặc đã bị xóa");
  }
}

const notDraft = () =>
  new ApiError(409, "TRANSACTION_LOCKED", "Chỉ có thể thay đổi phiếu đang ở trạng thái nháp");
const alreadyReversed = () =>
  new ApiError(409, "ALREADY_REVERSED", "Phiếu này đã được đảo ngược");

async function loadProducts(db: Db, productIds: number[]): Promise<Map<number, ProductFacts>> {
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      status: products.status,
      costPrice: products.costPrice,
      salePrice: products.salePrice,
      dealerPrice: products.dealerPrice,
      distributorPrice: products.distributorPrice,
      quantity: inventoryBalances.quantity,
    })
    .from(products)
    .innerJoin(inventoryBalances, eq(inventoryBalances.productId, products.id))
    .where(inArray(products.id, productIds));
  return new Map(rows.map((row) => [row.id, row]));
}

function lineError(index: number, message: string) {
  return new ApiError(422, "VALIDATION_ERROR", "Dữ liệu không hợp lệ", {
    [`lines.${index}.productId`]: message,
  });
}

/** Gives a precise message. The database CHECK remains the guarantee against races. */
function assertStockAvailable(lines: Line[], facts: Map<number, ProductFacts>) {
  for (const line of lines) {
    const product = facts.get(line.productId);
    if (product && product.quantity + line.quantityDelta < 0) {
      throw insufficientStock(
        `Không đủ tồn kho cho "${product.name}": còn ${product.quantity}, cần ${-line.quantityDelta}`,
      );
    }
  }
}

/** Hạng của khách nhận hàng, để chọn giá bán mặc định (null: xuất cho nhân viên hoặc chưa có người nhận). */
async function recipientTier(db: Db, type: DocumentType, input: DocumentInput): Promise<CustomerTier | null> {
  const customerId = type === "export" ? input.customerId : null;
  if (!customerId) return null;
  const [row] = await db.select({ tier: customers.tier }).from(customers).where(eq(customers.id, customerId)).limit(1);
  return row?.tier ?? null;
}

/**
 * Validates the products, fills default prices and, when confirming, checks stock.
 * An export line without a price gets the price for the customer's tier (same rule as the form).
 */
async function prepareLines(db: Db, type: DocumentType, input: DocumentInput): Promise<Line[]> {
  const [facts, tier] = await Promise.all([
    loadProducts(db, input.lines.map((line) => line.productId)),
    recipientTier(db, type, input),
  ]);
  const lines = input.lines.map((line, index) => {
    const product = facts.get(line.productId);
    if (!product) throw lineError(index, "Sản phẩm không tồn tại");
    if (type === "import" && product.status !== "active") {
      throw lineError(index, "Sản phẩm đã ngừng kinh doanh");
    }
    const defaultPrice = { import: product.costPrice, export: priceForTier(product, tier), adjust: null }[type];
    return { ...line, unitPrice: line.unitPrice ?? defaultPrice };
  });
  if (input.confirm) assertStockAvailable(lines, facts);
  return lines;
}

function lineInserts(db: Db, transactionId: number | typeof NEWEST_ID, lines: Line[]) {
  const statements = [];
  for (let start = 0; start < lines.length; start += LINES_PER_STATEMENT) {
    statements.push(
      db.insert(items).values(
        lines.slice(start, start + LINES_PER_STATEMENT).map((line) => ({ ...line, transactionId })),
      ),
    );
  }
  return statements;
}

const confirmQuery = (db: Db, actor: Actor, where: ReturnType<typeof eq>) =>
  db
    .update(transactions)
    .set({ status: "confirmed", confirmedAt: new Date().toISOString(), confirmedBy: actor.id, updatedBy: actor.id })
    .where(and(where, eq(transactions.status, "draft")))
    .returning({ id: transactions.id });

/** Runs while the document is still a draft, because confirmed lines are locked. */
const snapshotCosts = (db: Db, transactionId: number | typeof NEWEST_ID) =>
  db
    .update(items)
    .set({
      unitCost: sql`(SELECT ${products.costPrice} FROM ${products} WHERE ${products.id} = ${items.productId})`,
    })
    .where(eq(items.transactionId, transactionId));

const confirmSteps = (db: Db, actor: Actor, type: TransactionType, id: number | typeof NEWEST_ID) => [
  ...(type === "export" ? [snapshotCosts(db, id)] : []),
  confirmQuery(db, actor, eq(transactions.id, id)),
];

type DiscountFields = { discountPercent: number | null; discountAmount: number };

const documentFields = (input: DocumentFields & { vatRate: number | null } & DiscountFields) => ({
  vatRate: input.vatRate,
  discountPercent: input.discountPercent,
  discountAmount: input.discountAmount,
  transactionDate: input.transactionDate,
  reference: input.reference,
  customerId: input.customerId,
  employeeId: input.employeeId,
  note: input.note,
  reason: input.reason,
});

const NO_RECIPIENT: Recipient = { customerId: null, employeeId: null };
const NO_DISCOUNT: Discount = { type: "percent", value: null };

/**
 * Chiết khấu theo cả phiếu, chỉ cho phiếu xuất cho khách: tính lại từ các dòng đã có đơn giá mỗi lần lưu,
 * nên sửa số lượng hay đơn giá trên phiếu nháp thì tiền chiết khấu theo % cũng đổi theo.
 */
function discountFor(type: DocumentType, input: DocumentInput, lines: Line[]): DiscountFields {
  if (type !== "export" || input.discount.value === null) return { discountPercent: null, discountAmount: 0 };
  if (input.employeeId) throw recipientError("discountValue", "Chiết khấu chỉ áp dụng khi xuất cho khách hàng");
  const subtotal = lines.reduce((sum, line) => sum + Math.abs(line.quantityDelta) * (line.unitPrice ?? 0), 0);
  const { percent, amount } = resolveDiscount(subtotal, input.discount.type, input.discount.value);
  if (amount > subtotal) throw recipientError("discountValue", "Chiết khấu không được lớn hơn tiền hàng");
  return { discountPercent: percent, discountAmount: amount };
}

const pricedLines = (input: PricedDocumentInput, sign: 1 | -1): Line[] =>
  input.lines.map((line) => ({
    productId: line.productId,
    quantityDelta: sign * line.quantity,
    unitPrice: line.unitPrice,
  }));

export const toDocument = {
  import: (input: PricedDocumentInput): DocumentInput => ({
    ...input,
    ...NO_RECIPIENT,
    discount: NO_DISCOUNT,
    reason: null,
    lines: pricedLines(input, 1),
  }),
  export: (input: ExportDocumentInput): DocumentInput => ({
    ...input,
    discount: { type: input.discountType, value: input.discountValue },
    reason: null,
    lines: pricedLines(input, -1),
  }),
  adjust: (input: AdjustInput): DocumentInput => ({
    ...input,
    ...NO_RECIPIENT,
    vat: false,
    discount: NO_DISCOUNT,
    lines: input.lines.map((line) => ({
      productId: line.productId,
      quantityDelta: line.delta,
      unitPrice: null,
    })),
  }),
};

const nextDocumentCode = (type: TransactionType) =>
  sql<string>`${CODE_PREFIX[type]} || '-' || printf('%06d', COALESCE((SELECT MAX(id) FROM inventory_transactions), 0) + 1)`;

/**
 * Thuế suất chốt vào phiếu khi tick VAT: phiếu nháp đã có thuế suất thì giữ nguyên (đổi Cài đặt
 * không làm đổi phiếu đang làm dở), chưa có thì lấy thuế suất hiện tại trong Cài đặt.
 */
async function vatRateFor(db: Db, type: DocumentType, input: DocumentInput, current: number | null = null) {
  if (type === "adjust" || !input.vat) return null;
  return current ?? (await getSettings(db)).vatRate;
}

export async function createDocument(db: Db, actor: Actor, type: DocumentType, input: DocumentInput) {
  await assertRecipientExists(db, input, actor);
  const [lines, vatRate] = await Promise.all([prepareLines(db, type, input), vatRateFor(db, type, input)]);
  const discount = discountFor(type, input, lines);
  let results: unknown[] = [];
  try {
    results = await runBatch(db, [
      db
        .insert(transactions)
        .values({ ...documentFields({ ...input, vatRate, ...discount }), code: nextDocumentCode(type), type, createdBy: actor.id, updatedBy: actor.id })
        .returning({ id: transactions.id }),
      ...lineInserts(db, NEWEST_ID, lines),
      ...(input.confirm ? confirmSteps(db, actor, type, NEWEST_ID) : []),
      auditQuery(db, actor.id, `inventory.${type}`, "inventory_transaction", sql<string>`CAST(${NEWEST_ID} AS TEXT)`, {
        confirmed: input.confirm,
      }),
    ]);
  } catch (error) {
    translateLedgerError(error);
  }
  return getTransaction(db, (results[0] as { id: number }[])[0]!.id);
}

async function findDraftHeader(db: Db, id: number) {
  const [row] = await db
    .select({
      code: transactions.code,
      type: transactions.type,
      status: transactions.status,
      customerId: transactions.customerId,
      employeeId: transactions.employeeId,
      vatRate: transactions.vatRate,
    })
    .from(transactions)
    .where(eq(transactions.id, id))
    .limit(1);
  if (!row) throw notFound("Không tìm thấy phiếu kho");
  if (row.status !== "draft") throw notDraft();
  return row;
}

export async function updateDraft(
  db: Db,
  actor: Actor,
  id: number,
  type: DocumentType,
  input: DocumentInput,
) {
  const header = await findDraftHeader(db, id);
  if (header.type !== type) throw notFound("Không tìm thấy phiếu kho");
  await assertRecipientExists(db, input, actor);
  const [lines, vatRate] = await Promise.all([
    prepareLines(db, type, input),
    vatRateFor(db, type, input, header.vatRate),
  ]);
  const discount = discountFor(type, input, lines);

  try {
    await runBatch(db, [
      db
        .update(transactions)
        .set({ ...documentFields({ ...input, vatRate, ...discount }), updatedBy: actor.id })
        .where(and(eq(transactions.id, id), eq(transactions.status, "draft"))),
      db.delete(items).where(eq(items.transactionId, id)),
      ...lineInserts(db, id, lines),
      ...(input.confirm ? confirmSteps(db, actor, type, id) : []),
      auditQuery(db, actor.id, "inventory.draft_update", "inventory_transaction", String(id), {
        confirmed: input.confirm,
      }),
    ]);
  } catch (error) {
    translateLedgerError(error);
  }
  return getTransaction(db, id);
}

export async function confirmTransaction(db: Db, actor: Actor, id: number) {
  const header = await findDraftHeader(db, id);
  if (header.type === "export" && !header.customerId && !header.employeeId) {
    throw recipientError("customerId", "Phiếu xuất kho cần có người nhận trước khi xác nhận");
  }
  await assertRecipientExists(db, header, actor);
  const lines = await db
    .select({ productId: items.productId, quantityDelta: items.quantityDelta, unitPrice: items.unitPrice })
    .from(items)
    .where(eq(items.transactionId, id));
  if (lines.length === 0) {
    throw new ApiError(409, "EMPTY_TRANSACTION", "Phiếu chưa có sản phẩm nào");
  }
  assertStockAvailable(lines, await loadProducts(db, lines.map((line) => line.productId)));

  const steps = confirmSteps(db, actor, header.type, id);
  let results: unknown[] = [];
  try {
    results = await runBatch(db, [
      ...steps,
      auditQuery(db, actor.id, "inventory.confirm", "inventory_transaction", String(id)),
    ]);
  } catch (error) {
    translateLedgerError(error);
  }
  // A concurrent request may have confirmed it between the read and this write.
  if ((results[steps.length - 1] as unknown[]).length === 0) throw notDraft();
  return getTransaction(db, id);
}

export async function cancelTransaction(db: Db, actor: Actor, id: number) {
  await findDraftHeader(db, id);
  await runBatch(db, [
    db
      .update(transactions)
      .set({ status: "cancelled", updatedBy: actor.id })
      .where(and(eq(transactions.id, id), eq(transactions.status, "draft"))),
    auditQuery(db, actor.id, "inventory.cancel", "inventory_transaction", String(id)),
  ]);
  return getTransaction(db, id);
}

/**
 * Xoá hẳn một phiếu kho, ghi lại vào nhật ký kèm mã phiếu:
 * - Phiếu nháp (vd khách từ chối nhận trước khi xác nhận): chưa đụng tới tồn kho nên không phải hoàn kho.
 * - Phiếu XUẤT đã xác nhận, chưa bị đảo ngược: chỉ Quản trị (canDeleteConfirmedExport). Xoá từng dòng thì trigger
 *   trg_items_delete_restores_stock cộng lại tồn kho, rồi mới xoá phiếu (migration 0031).
 * Phiếu nhập / điều chỉnh / đảo ngược đã xác nhận và phiếu đã hủy vẫn bị khoá; muốn hoàn hàng thì Đảo ngược phiếu.
 */
export async function deleteTransaction(db: Db, actor: Actor, id: number) {
  const document = await getTransaction(db, id);
  const confirmedExport = document.status === "confirmed" && document.type === "export";
  if (document.status !== "draft" && !confirmedExport) throw notDraft();
  if (confirmedExport) {
    if (!canDeleteConfirmedExport(actor.role)) {
      throw new ApiError(403, "FORBIDDEN", "Chỉ Quản trị viên được xoá phiếu xuất đã xác nhận");
    }
    if (document.reversedBy) throw alreadyReversed();
  }
  let results: unknown[] = [];
  try {
    // Cả hai lệnh chỉ chạy khi phiếu vẫn ở trạng thái vừa đọc, để phiếu vừa bị người khác xác nhận
    // không bị mất dòng (và hoàn kho) mà vẫn còn phiếu.
    const unchanged = sql`(SELECT status FROM inventory_transactions WHERE id = ${id}) = ${document.status}`;
    results = await runBatch(db, [
      db.delete(items).where(and(eq(items.transactionId, id), unchanged)),
      db
        .delete(transactions)
        .where(and(eq(transactions.id, id), eq(transactions.status, document.status)))
        .returning({ id: transactions.id }),
      auditQuery(db, actor.id, confirmedExport ? "inventory.delete_confirmed" : "inventory.delete", "inventory_transaction", String(id), {
        code: document.code,
        ...(confirmedExport
          ? { recipient: document.recipientName, quantity: document.totalQuantity, grandTotal: document.grandTotal }
          : {}),
      }),
    ]);
  } catch (error) {
    translateLedgerError(error);
  }
  // A concurrent request may have confirmed or reversed it between the read and this write.
  if ((results[1] as unknown[]).length === 0) throw notDraft();
}

export async function reverseTransaction(db: Db, actor: Actor, id: number, reason: string) {
  const original = await getTransaction(db, id);
  if (original.status !== "confirmed") {
    throw new ApiError(409, "INVALID_REVERSAL", "Chỉ có thể đảo ngược phiếu đã xác nhận");
  }
  if (original.type === "reversal") {
    throw new ApiError(409, "INVALID_REVERSAL", "Không thể đảo ngược một phiếu đảo ngược");
  }
  if (original.reversedBy) throw alreadyReversed();

  const lines: Line[] = original.lines.map((line) => ({
    productId: line.productId,
    quantityDelta: -line.quantityDelta,
    unitPrice: line.unitPrice,
  }));
  assertStockAvailable(lines, await loadProducts(db, lines.map((line) => line.productId)));

  try {
    await runBatch(db, [
      db.insert(transactions).values({
        code: nextDocumentCode("reversal"),
        type: "reversal",
        reversalOfId: id,
        // Đảo ngược đúng số tiền của phiếu gốc, kể cả chiết khấu và VAT.
        vatRate: original.vatRate,
        discountPercent: original.discountPercent,
        discountAmount: original.discountAmount ?? 0,
        transactionDate: vnToday(),
        reason,
        reference: original.code,
        createdBy: actor.id,
        updatedBy: actor.id,
      }),
      ...lineInserts(db, NEWEST_ID, lines),
      confirmQuery(db, actor, eq(transactions.id, NEWEST_ID)),
      auditQuery(db, actor.id, "inventory.reverse", "inventory_transaction", String(id)),
    ]);
  } catch (error) {
    translateLedgerError(error);
  }
  return getTransaction(db, id);
}

function searchDocuments(term: string) {
  const pattern = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  return sql`(${transactions.code} LIKE ${pattern} ESCAPE '\\'
    OR ${transactions.reference} LIKE ${pattern} ESCAPE '\\'
    OR ${matchSearch(customers.searchText, term)}
    OR ${matchSearch(employees.searchText, term)})`;
}

export async function listTransactions(db: Db, query: TransactionListQuery) {
  const where = and(
    query.type ? eq(transactions.type, query.type) : undefined,
    query.status ? eq(transactions.status, query.status) : undefined,
    query.from ? gte(transactions.transactionDate, query.from) : undefined,
    query.to ? lte(transactions.transactionDate, query.to) : undefined,
    query.customerId ? eq(transactions.customerId, query.customerId) : undefined,
    query.employeeId ? eq(transactions.employeeId, query.employeeId) : undefined,
    query.shipped === "1" ? isNotNull(shipments.transactionId) : undefined,
    // "Chưa gửi" chỉ có nghĩa với phiếu xuất đã xác nhận (nháp / đã hủy thì không gửi hàng).
    query.shipped === "0"
      ? and(eq(transactions.type, "export"), eq(transactions.status, "confirmed"), isNull(shipments.transactionId))
      : undefined,
    query.search ? searchDocuments(query.search) : undefined,
    query.productId
      ? exists(
          db
            .select({ id: items.id })
            .from(items)
            .where(and(eq(items.transactionId, transactions.id), eq(items.productId, query.productId))),
        )
      : undefined,
  );
  const order = query.dir === "asc" ? sql`ASC` : sql`DESC`;
  const [totals, rows] = await db.batch([
    db
      .select({ total: count() })
      .from(transactions)
      .leftJoin(customers, eq(customers.id, transactions.customerId))
      .leftJoin(employees, eq(employees.id, transactions.employeeId))
      .leftJoin(shipments, eq(shipments.transactionId, transactions.id))
      .where(where),
    db
      .select(summaryColumns)
      .from(transactions)
      .leftJoin(items, eq(items.transactionId, transactions.id))
      .leftJoin(customers, eq(customers.id, transactions.customerId))
      .leftJoin(employees, eq(employees.id, transactions.employeeId))
      .leftJoin(shipments, eq(shipments.transactionId, transactions.id))
      .where(where)
      .groupBy(transactions.id)
      .orderBy(sql`${transactions.transactionDate} ${order}`, sql`${transactions.id} ${order}`)
      .limit(query.pageSize)
      .offset(pageOffset(query)),
  ]);
  return toPage<InventoryTransaction>(rows, totals[0]?.total ?? 0, query);
}

export async function getTransaction(db: Db, id: number): Promise<InventoryTransactionDetail> {
  const original = aliasedTable(transactions, "original");
  const reversal = aliasedTable(transactions, "reversal");
  const [headers, lines, links] = await db.batch([
    db
      .select(summaryColumns)
      .from(transactions)
      .leftJoin(items, eq(items.transactionId, transactions.id))
      .leftJoin(customers, eq(customers.id, transactions.customerId))
      .leftJoin(employees, eq(employees.id, transactions.employeeId))
      .leftJoin(shipments, eq(shipments.transactionId, transactions.id))
      .where(eq(transactions.id, id))
      .groupBy(transactions.id),
    db
      .select({
        id: items.id,
        productId: items.productId,
        sku: products.sku,
        productName: products.name,
        unit: products.unit,
        quantityDelta: items.quantityDelta,
        unitPrice: items.unitPrice,
      })
      .from(items)
      .innerJoin(products, eq(products.id, items.productId))
      .where(eq(items.transactionId, id))
      .orderBy(items.id),
    db
      .select({
        // Aliased because D1 batches merge result columns that share a name.
        reversalOfCode: sql<string | null>`${original.code}`.as("reversal_of_code"),
        reversedById: sql<number | null>`${reversal.id}`.as("reversed_by_id"),
        reversedByCode: sql<string | null>`${reversal.code}`.as("reversed_by_code"),
      })
      .from(transactions)
      .leftJoin(original, eq(original.id, transactions.reversalOfId))
      .leftJoin(reversal, eq(reversal.reversalOfId, transactions.id))
      .where(eq(transactions.id, id)),
  ]);
  const header = headers[0];
  if (!header?.id) throw notFound("Không tìm thấy phiếu kho");
  const link = links[0] as
    | { reversalOfCode: string | null; reversedById: number | null; reversedByCode: string | null }
    | undefined;
  return {
    ...header,
    lines: lines.map(
      (line): InventoryLine => ({
        ...line,
        amount: line.unitPrice === null ? null : Math.abs(line.quantityDelta) * line.unitPrice,
      }),
    ),
    reversalOfCode: link?.reversalOfCode ?? null,
    reversedBy:
      link?.reversedById && link.reversedByCode
        ? { id: link.reversedById, code: link.reversedByCode }
        : null,
  };
}

/**
 * Đánh dấu phiếu xuất đã đóng gói gửi đi (hoặc bỏ đánh dấu khi lỡ tay). Chỉ phiếu XUẤT đã xác nhận:
 * phiếu nháp chưa trừ kho nên chưa được gửi. Bảng riêng nên không đụng tới phiếu đã khoá.
 */
export async function setShipped(db: Db, actor: Actor, id: number, shipped: boolean) {
  const document = await getTransaction(db, id);
  if (document.type !== "export" || document.status !== "confirmed") {
    throw new ApiError(409, "NOT_SHIPPABLE", "Chỉ đánh dấu đã gửi cho phiếu xuất kho đã xác nhận");
  }
  if (shipped === (document.shippedAt !== null)) return document;
  await runBatch(db, [
    shipped
      ? db.insert(shipments).values({ transactionId: id, shippedBy: actor.id }).onConflictDoNothing()
      : db.delete(shipments).where(eq(shipments.transactionId, id)),
    auditQuery(db, actor.id, shipped ? "inventory.ship" : "inventory.unship", "inventory_transaction", String(id), {
      code: document.code,
    }),
  ]);
  return getTransaction(db, id);
}

export const TRANSACTION_EXPORT: ExportColumn<InventoryTransaction>[] = [
  { header: "Mã phiếu", value: (row) => row.code },
  { header: "Loại phiếu", value: (row) => TRANSACTION_TYPE_LABELS[row.type] },
  { header: "Trạng thái", value: (row) => TRANSACTION_STATUS_LABELS[row.status] },
  {
    header: "Đã gửi hàng",
    value: (row) => (row.type !== "export" || row.status !== "confirmed" ? null : row.shippedAt ? formatDateTime(row.shippedAt) : "Chưa gửi"),
  },
  { header: "Ngày", value: (row) => formatDate(row.transactionDate) },
  { header: "Số dòng", value: (row) => row.lineCount },
  { header: "Tổng số lượng", value: (row) => row.totalQuantity },
  { header: "Tiền hàng chưa VAT (VND)", value: (row) => row.totalAmount },
  { header: "Chiết khấu (%)", value: (row) => row.discountPercent },
  { header: "Chiết khấu (VND)", value: (row) => row.discountAmount },
  { header: "Thuế suất VAT (%)", value: (row) => row.vatRate },
  { header: "Tiền VAT (VND)", value: (row) => row.vatAmount },
  { header: "Tổng thanh toán (VND)", value: (row) => row.grandTotal },
  { header: "Mã người nhận", value: (row) => row.recipientCode },
  { header: "Người nhận", value: (row) => row.recipientName },
  { header: "Tham chiếu", value: (row) => row.reference },
  { header: "Lý do", value: (row) => row.reason },
  { header: "Ghi chú", value: (row) => row.note },
];
