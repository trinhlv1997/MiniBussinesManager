import { and, asc, count, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { STOCK_STATUS_LABELS, stockStatusOf } from "@shared/labels";
import { packagingCostOf } from "@shared/packaging";
import { toSearchText } from "@shared/text";
import type { PackagingDetail, PackagingItem, PackagingMovement, ProductPackaging } from "@shared/types";
import type { PackagingInput, PackagingListQuery, PackagingMovementInput, ProductPackagingInput } from "@shared/validation/packaging";
import type { Db } from "../../db/client";
import { packagingItems, packagingMovements, productPackaging, products } from "../../db/schema";
import type { Actor } from "../env";
import {
  LAST_INSERT_ID,
  auditQuery,
  dbErrorText,
  duplicate,
  matchSearch,
  nextCode,
  notFound,
  pageOffset,
  runBatch,
  toPage,
} from "../lib/db";
import { ApiError } from "../lib/errors";
import type { ExportColumn } from "../lib/export";

const invalid = (field: string, message: string) => new ApiError(422, "VALIDATION_ERROR", message, { [field]: message });

const columns = {
  id: packagingItems.id,
  code: packagingItems.code,
  name: packagingItems.name,
  unit: packagingItems.unit,
  unitCost: packagingItems.unitCost,
  supplier: packagingItems.supplier,
  minStock: packagingItems.minStock,
  quantity: packagingItems.quantity,
  note: packagingItems.note,
  productCount: sql<number>`(SELECT COUNT(*) FROM ${productPackaging} WHERE ${productPackaging.itemId} = ${packagingItems.id})`,
  createdBy: packagingItems.createdBy,
  updatedBy: packagingItems.updatedBy,
  createdAt: packagingItems.createdAt,
  updatedAt: packagingItems.updatedAt,
};

const withStock = <T extends { quantity: number; minStock: number }>(row: T) => ({
  ...row,
  stockStatus: stockStatusOf(row.quantity, row.minStock),
});

const SORT_COLUMNS = {
  code: packagingItems.code,
  name: packagingItems.name,
  quantity: packagingItems.quantity,
  unitCost: packagingItems.unitCost,
  createdAt: packagingItems.createdAt,
};

const STOCK_FILTERS = {
  out_of_stock: lte(packagingItems.quantity, 0),
  low_stock: and(gt(packagingItems.quantity, 0), lte(packagingItems.quantity, packagingItems.minStock)),
  in_stock: and(gt(packagingItems.quantity, 0), gt(packagingItems.quantity, packagingItems.minStock)),
};

const live = (id: number) => eq(packagingItems.id, id);
const searchTextOf = (input: Pick<PackagingInput, "name" | "supplier" | "note">, code: string) =>
  toSearchText(code, input.name, input.supplier, input.note);

export async function listPackaging(db: Db, query: PackagingListQuery) {
  const where = and(
    query.stockStatus ? STOCK_FILTERS[query.stockStatus] : undefined,
    query.search ? matchSearch(packagingItems.searchText, query.search) : undefined,
  );
  const direction = query.dir === "asc" ? asc : desc;
  const [totals, rows] = await db.batch([
    db.select({ total: count() }).from(packagingItems).where(where),
    db
      .select(columns)
      .from(packagingItems)
      .where(where)
      .orderBy(direction(SORT_COLUMNS[query.sort]), desc(packagingItems.id))
      .limit(query.pageSize)
      .offset(pageOffset(query)),
  ]);
  return toPage<PackagingItem>(rows.map(withStock), totals[0]?.total ?? 0, query);
}

export async function getPackaging(db: Db, id: number): Promise<PackagingDetail> {
  const [items, usage, history] = await db.batch([
    db.select(columns).from(packagingItems).where(live(id)).limit(1),
    db
      .select({ productId: products.id, sku: products.sku, name: products.name, unit: products.unit, quantity: productPackaging.quantity })
      .from(productPackaging)
      .innerJoin(products, eq(products.id, productPackaging.productId))
      .where(eq(productPackaging.itemId, id))
      .orderBy(asc(products.name)),
    db.select({ id: packagingMovements.id }).from(packagingMovements).where(eq(packagingMovements.itemId, id)).limit(1),
  ]);
  const row = items[0];
  if (!row) throw notFound("Không tìm thấy bao bì");
  return { ...withStock(row), products: usage, hasHistory: history.length > 0 };
}

function rethrow(error: unknown): never {
  if (dbErrorText(error).includes("UNIQUE constraint failed: packaging_items.code")) throw duplicate("code", "Mã bao bì đã tồn tại");
  throw error;
}

export async function createPackaging(db: Db, actor: Actor, input: PackagingInput) {
  const code = input.code ?? (await nextCode(db, "packaging_items", "BB"));
  try {
    const [rows] = (await runBatch(db, [
      db
        .insert(packagingItems)
        .values({ ...input, code, searchText: searchTextOf(input, code), createdBy: actor.id, updatedBy: actor.id })
        .returning({ id: packagingItems.id }),
      auditQuery(db, actor.id, "packaging.create", "packaging", LAST_INSERT_ID, { code }),
    ])) as [{ id: number }[]];
    return getPackaging(db, rows[0]!.id);
  } catch (error) {
    rethrow(error);
  }
}

/** Sửa thông tin bao bì; tồn kho không sửa ở đây (chỉ qua nhập / xuất / kiểm kê). */
export async function updatePackaging(db: Db, actor: Actor, id: number, input: PackagingInput) {
  const existing = await getPackaging(db, id);
  const code = input.code ?? existing.code;
  try {
    await runBatch(db, [
      db
        .update(packagingItems)
        .set({ ...input, code, searchText: searchTextOf(input, code), updatedBy: actor.id, updatedAt: new Date().toISOString() })
        .where(live(id)),
      auditQuery(db, actor.id, "packaging.update", "packaging", String(id), { code }),
    ]);
  } catch (error) {
    rethrow(error);
  }
  return getPackaging(db, id);
}

/** Chỉ xoá được bao bì chưa có lịch sử nhập / xuất và chưa nằm trong định mức sản phẩm nào. */
export async function deletePackaging(db: Db, actor: Actor, id: number) {
  const existing = await getPackaging(db, id);
  if (existing.products.length > 0) {
    throw new ApiError(409, "PACKAGING_IN_USE", `Bao bì đang dùng trong định mức của ${existing.products.length} sản phẩm. Hãy bỏ khỏi định mức trước khi xoá.`);
  }
  if (existing.hasHistory) {
    throw new ApiError(409, "PACKAGING_HAS_HISTORY", "Bao bì đã có lịch sử nhập / xuất nên không thể xoá.");
  }
  try {
    await runBatch(db, [
      db.delete(packagingItems).where(live(id)),
      auditQuery(db, actor.id, "packaging.delete", "packaging", String(id), { code: existing.code }),
    ]);
  } catch (error) {
    // Có người vừa nhập / thêm định mức giữa lúc kiểm tra và xoá (FK RESTRICT).
    if (dbErrorText(error).includes("FOREIGN KEY constraint failed")) {
      throw new ApiError(409, "PACKAGING_IN_USE", "Bao bì vừa được sử dụng nên không thể xoá.");
    }
    throw error;
  }
}

const movementColumns = {
  id: packagingMovements.id,
  itemId: packagingMovements.itemId,
  type: packagingMovements.type,
  quantityDelta: packagingMovements.quantityDelta,
  balanceAfter: packagingMovements.balanceAfter,
  unitCost: packagingMovements.unitCost,
  movementDate: packagingMovements.movementDate,
  note: packagingMovements.note,
  createdBy: packagingMovements.createdBy,
  createdAt: packagingMovements.createdAt,
};

export async function listMovements(db: Db, itemId: number, query: { page: number; pageSize: number }) {
  await getPackaging(db, itemId);
  const where = eq(packagingMovements.itemId, itemId);
  const [totals, rows] = await db.batch([
    db.select({ total: count() }).from(packagingMovements).where(where),
    db
      .select(movementColumns)
      .from(packagingMovements)
      .where(where)
      .orderBy(desc(packagingMovements.id))
      .limit(query.pageSize)
      .offset(pageOffset(query)),
  ]);
  return toPage<PackagingMovement>(rows, totals[0]?.total ?? 0, query);
}

/**
 * Ghi một dòng nhập / xuất dùng / kiểm kê và cập nhật tồn trong cùng một lô (atomic).
 * Tồn âm bị CHECK (quantity >= 0) chặn, cả lô bị huỷ. Nhập có đơn giá thì cập nhật đơn giá hiện tại.
 */
export async function addMovement(db: Db, actor: Actor, itemId: number, input: PackagingMovementInput) {
  const item = await getPackaging(db, itemId);
  if (input.type === "adjust" && input.quantity === item.quantity) {
    throw invalid("quantity", "Số đếm thực tế bằng tồn hiện tại, không cần điều chỉnh");
  }
  if (input.type === "export" && input.quantity > item.quantity) {
    throw invalid("quantity", `Tồn hiện tại chỉ còn ${item.quantity} ${item.unit}`);
  }
  const current = sql<number>`(SELECT ${packagingItems.quantity} FROM ${packagingItems} WHERE ${packagingItems.id} = ${itemId})`;
  const delta =
    input.type === "adjust" ? sql<number>`${input.quantity} - ${current}` : sql<number>`${input.type === "import" ? input.quantity : -input.quantity}`;
  const balanceAfter = input.type === "adjust" ? sql<number>`${input.quantity}` : sql<number>`${current} + ${delta}`;
  const unitCost = input.type === "import" ? input.unitCost : null;

  try {
    await runBatch(db, [
      db.insert(packagingMovements).values({
        itemId,
        type: input.type,
        quantityDelta: delta,
        balanceAfter,
        unitCost,
        movementDate: input.movementDate,
        note: input.note,
        createdBy: actor.id,
      }),
      db
        .update(packagingItems)
        .set({
          quantity: input.type === "adjust" ? input.quantity : sql`${packagingItems.quantity} + ${delta}`,
          ...(unitCost !== null ? { unitCost } : {}),
          updatedBy: actor.id,
          updatedAt: new Date().toISOString(),
        })
        .where(live(itemId)),
      auditQuery(db, actor.id, `packaging.${input.type}`, "packaging", String(itemId), { code: item.code, quantity: input.quantity }),
    ]);
  } catch (error) {
    if (dbErrorText(error).includes("packaging_items_quantity_check")) {
      throw invalid("quantity", "Tồn bao bì không đủ để xuất");
    }
    throw error;
  }
  return getPackaging(db, itemId);
}

async function assertProduct(db: Db, productId: number) {
  const [row] = await db.select({ id: products.id }).from(products).where(eq(products.id, productId)).limit(1);
  if (!row) throw notFound("Không tìm thấy sản phẩm");
}

export async function getProductPackaging(db: Db, productId: number): Promise<ProductPackaging> {
  await assertProduct(db, productId);
  const rows = await db
    .select({
      itemId: packagingItems.id,
      code: packagingItems.code,
      name: packagingItems.name,
      unit: packagingItems.unit,
      quantity: productPackaging.quantity,
      unitCost: packagingItems.unitCost,
    })
    .from(productPackaging)
    .innerJoin(packagingItems, eq(packagingItems.id, productPackaging.itemId))
    .where(eq(productPackaging.productId, productId))
    .orderBy(asc(packagingItems.name));
  return {
    lines: rows.map((row) => ({ ...row, cost: packagingCostOf([row]) })),
    totalCost: packagingCostOf(rows),
  };
}

/** Thay toàn bộ định mức bao bì của sản phẩm (danh sách rỗng = bỏ hết). */
export async function setProductPackaging(db: Db, actor: Actor, productId: number, input: ProductPackagingInput) {
  await assertProduct(db, productId);
  const ids = input.lines.map((line) => line.itemId);
  if (ids.length > 0) {
    const found = await db.select({ id: packagingItems.id }).from(packagingItems).where(inArray(packagingItems.id, ids));
    const missing = input.lines.findIndex((line) => !found.some((row) => row.id === line.itemId));
    if (missing >= 0) throw invalid(`lines.${missing}.itemId`, "Bao bì không tồn tại hoặc đã bị xoá");
  }
  await runBatch(db, [
    db.delete(productPackaging).where(eq(productPackaging.productId, productId)),
    ...(input.lines.length > 0
      ? [db.insert(productPackaging).values(input.lines.map((line) => ({ productId, itemId: line.itemId, quantity: line.quantity })))]
      : []),
    auditQuery(db, actor.id, "product.packaging_update", "product", String(productId), { items: input.lines.length }),
  ]);
  return getProductPackaging(db, productId);
}

export const PACKAGING_COST_HEADER = "Đơn giá (VND)";
export const PACKAGING_VALUE_HEADER = "Giá trị tồn (VND)";

export const PACKAGING_EXPORT: ExportColumn<PackagingItem>[] = [
  { header: "Mã bao bì", value: (row) => row.code },
  { header: "Tên bao bì", value: (row) => row.name },
  { header: "Đơn vị tính", value: (row) => row.unit },
  { header: PACKAGING_COST_HEADER, value: (row) => row.unitCost },
  { header: "Nhà cung cấp", value: (row) => row.supplier },
  { header: "Số lượng tồn", value: (row) => row.quantity },
  { header: "Tồn tối thiểu", value: (row) => row.minStock },
  { header: "Tình trạng tồn", value: (row) => STOCK_STATUS_LABELS[row.stockStatus] },
  { header: PACKAGING_VALUE_HEADER, value: (row) => (row.unitCost === null ? null : row.quantity * row.unitCost) },
  { header: "Dùng cho số sản phẩm", value: (row) => row.productCount },
  { header: "Ghi chú", value: (row) => row.note },
];

