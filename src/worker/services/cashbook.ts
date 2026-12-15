import { and, asc, count, desc, eq, gte, lte, sql } from "drizzle-orm";
import { CASHBOOK_TYPE_LABELS, PAYMENT_METHOD_LABELS } from "@shared/cashbook";
import { formatDate } from "@shared/format";
import { toSearchText } from "@shared/text";
import type { CashbookCategory, CashbookEntry, CashbookSummary } from "@shared/types";
import type { CashbookCategoryInput, CashbookEntryInput, CashbookListQuery, CashbookSummaryQuery } from "@shared/validation/cashbook";
import type { Db } from "../../db/client";
import { cashbookCategories, cashbookEntries } from "../../db/schema";
import type { Actor } from "../env";
import { LAST_INSERT_ID, auditQuery, dbErrorText, duplicate, matchSearch, notFound, pageOffset, runBatch, toPage } from "../lib/db";
import { ApiError } from "../lib/errors";
import type { ExportColumn } from "../lib/export";

const invalid = (field: string, message: string) => new ApiError(422, "VALIDATION_ERROR", message, { [field]: message });

// ---------- Danh mục ----------

const categoryColumns = {
  id: cashbookCategories.id,
  type: cashbookCategories.type,
  name: cashbookCategories.name,
  entryCount: sql<number>`(SELECT COUNT(*) FROM ${cashbookEntries} WHERE ${cashbookEntries.categoryId} = ${cashbookCategories.id})`,
};

export async function listCashbookCategories(db: Db): Promise<CashbookCategory[]> {
  const rows = await db.select(categoryColumns).from(cashbookCategories).limit(500);
  // SQLite so theo mã byte ("Đ" đứng sau "Z"): xếp theo chữ cái tiếng Việt, Chi trước Thu.
  return rows.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, "vi"));
}

async function findCategory(db: Db, id: number): Promise<CashbookCategory> {
  const [row] = await db.select(categoryColumns).from(cashbookCategories).where(eq(cashbookCategories.id, id)).limit(1);
  if (!row) throw notFound("Không tìm thấy danh mục thu chi");
  return row;
}

function rethrowCategory(error: unknown): never {
  if (dbErrorText(error).includes("UNIQUE constraint failed: cashbook_categories")) throw duplicate("name", "Tên danh mục đã có");
  throw error;
}

export async function createCashbookCategory(db: Db, actor: Actor, input: CashbookCategoryInput) {
  try {
    const [rows] = (await runBatch(db, [
      db.insert(cashbookCategories).values(input).returning({ id: cashbookCategories.id }),
      auditQuery(db, actor.id, "cashbook_category.create", "cashbook_category", LAST_INSERT_ID, { code: input.name }),
    ])) as [{ id: number }[]];
    return findCategory(db, rows[0]!.id);
  } catch (error) {
    rethrowCategory(error);
  }
}

/** Chỉ đổi tên; loại thu / chi cố định vì các khoản đã ghi chép loại theo danh mục. */
export async function renameCashbookCategory(db: Db, actor: Actor, id: number, input: CashbookCategoryInput) {
  const existing = await findCategory(db, id);
  if (input.type !== existing.type) throw invalid("type", "Không đổi được loại thu / chi của danh mục đã tạo");
  try {
    await runBatch(db, [
      db.update(cashbookCategories).set({ name: input.name, updatedAt: new Date().toISOString() }).where(eq(cashbookCategories.id, id)),
      auditQuery(db, actor.id, "cashbook_category.update", "cashbook_category", String(id), { code: input.name }),
    ]);
  } catch (error) {
    rethrowCategory(error);
  }
  return findCategory(db, id);
}

export async function deleteCashbookCategory(db: Db, actor: Actor, id: number) {
  const existing = await findCategory(db, id);
  if (existing.entryCount > 0) {
    throw new ApiError(409, "CATEGORY_IN_USE", `Danh mục đã có ${existing.entryCount} khoản thu chi nên không thể xoá. Hãy đổi tên nếu cần.`);
  }
  try {
    await runBatch(db, [
      db.delete(cashbookCategories).where(eq(cashbookCategories.id, id)),
      auditQuery(db, actor.id, "cashbook_category.delete", "cashbook_category", String(id), { code: existing.name }),
    ]);
  } catch (error) {
    if (dbErrorText(error).includes("FOREIGN KEY constraint failed")) {
      throw new ApiError(409, "CATEGORY_IN_USE", "Danh mục vừa được dùng nên không thể xoá.");
    }
    throw error;
  }
}

// ---------- Khoản thu / chi ----------

const entryColumns = {
  id: cashbookEntries.id,
  type: cashbookEntries.type,
  categoryId: cashbookEntries.categoryId,
  categoryName: sql<string>`${cashbookCategories.name}`.as("category_name"),
  amount: cashbookEntries.amount,
  entryDate: cashbookEntries.entryDate,
  paymentMethod: cashbookEntries.paymentMethod,
  note: cashbookEntries.note,
  createdBy: cashbookEntries.createdBy,
  updatedBy: cashbookEntries.updatedBy,
  createdAt: cashbookEntries.createdAt,
  updatedAt: cashbookEntries.updatedAt,
};

const SORT_COLUMNS = { entryDate: cashbookEntries.entryDate, amount: cashbookEntries.amount, createdAt: cashbookEntries.createdAt };

const inPeriod = (query: { from?: string; to?: string }) =>
  and(query.from ? gte(cashbookEntries.entryDate, query.from) : undefined, query.to ? lte(cashbookEntries.entryDate, query.to) : undefined);

const baseQuery = (db: Db) =>
  db.select(entryColumns).from(cashbookEntries).innerJoin(cashbookCategories, eq(cashbookCategories.id, cashbookEntries.categoryId));

export async function listCashbookEntries(db: Db, query: CashbookListQuery) {
  const where = and(
    inPeriod(query),
    query.type ? eq(cashbookEntries.type, query.type) : undefined,
    query.categoryId ? eq(cashbookEntries.categoryId, query.categoryId) : undefined,
    query.paymentMethod ? eq(cashbookEntries.paymentMethod, query.paymentMethod) : undefined,
    query.search ? matchSearch(cashbookEntries.searchText, query.search) : undefined,
  );
  const direction = query.dir === "asc" ? asc : desc;
  const [totals, items] = await db.batch([
    db.select({ total: count() }).from(cashbookEntries).where(where),
    baseQuery(db).where(where).orderBy(direction(SORT_COLUMNS[query.sort]), direction(cashbookEntries.id)).limit(query.pageSize).offset(pageOffset(query)),
  ]);
  return toPage<CashbookEntry>(items, totals[0]?.total ?? 0, query);
}

export async function getCashbookEntry(db: Db, id: number): Promise<CashbookEntry> {
  const [row] = await baseQuery(db).where(eq(cashbookEntries.id, id)).limit(1);
  if (!row) throw notFound("Không tìm thấy khoản thu chi");
  return row;
}

/** Loại thu / chi lấy theo danh mục, để khoản ghi luôn khớp danh mục. */
async function prepare(db: Db, input: CashbookEntryInput) {
  const [category] = await db
    .select({ type: cashbookCategories.type, name: cashbookCategories.name })
    .from(cashbookCategories)
    .where(eq(cashbookCategories.id, input.categoryId))
    .limit(1);
  if (!category) throw invalid("categoryId", "Danh mục không tồn tại hoặc đã bị xoá");
  return { ...input, type: category.type, searchText: toSearchText(category.name, input.note) };
}

export async function createCashbookEntry(db: Db, actor: Actor, input: CashbookEntryInput) {
  const values = await prepare(db, input);
  const [rows] = (await runBatch(db, [
    db.insert(cashbookEntries).values({ ...values, createdBy: actor.id, updatedBy: actor.id }).returning({ id: cashbookEntries.id }),
    auditQuery(db, actor.id, `cashbook.${values.type}`, "cashbook_entry", LAST_INSERT_ID, { amount: input.amount }),
  ])) as [{ id: number }[]];
  return getCashbookEntry(db, rows[0]!.id);
}

export async function updateCashbookEntry(db: Db, actor: Actor, id: number, input: CashbookEntryInput) {
  await getCashbookEntry(db, id);
  const values = await prepare(db, input);
  await runBatch(db, [
    db.update(cashbookEntries).set({ ...values, updatedBy: actor.id, updatedAt: new Date().toISOString() }).where(eq(cashbookEntries.id, id)),
    auditQuery(db, actor.id, "cashbook.update", "cashbook_entry", String(id), { amount: input.amount }),
  ]);
  return getCashbookEntry(db, id);
}

export async function deleteCashbookEntry(db: Db, actor: Actor, id: number) {
  const existing = await getCashbookEntry(db, id);
  await runBatch(db, [
    db.delete(cashbookEntries).where(eq(cashbookEntries.id, id)),
    auditQuery(db, actor.id, "cashbook.delete", "cashbook_entry", String(id), { amount: existing.amount, category: existing.categoryName }),
  ]);
}

export async function cashbookSummary(db: Db, query: CashbookSummaryQuery): Promise<CashbookSummary> {
  const rows = await db
    .select({
      categoryId: cashbookEntries.categoryId,
      name: sql<string>`${cashbookCategories.name}`.as("category_name"),
      type: cashbookEntries.type,
      total: sql<number>`SUM(${cashbookEntries.amount})`.as("total"),
      count: count(),
    })
    .from(cashbookEntries)
    .innerJoin(cashbookCategories, eq(cashbookCategories.id, cashbookEntries.categoryId))
    .where(inPeriod(query))
    .groupBy(cashbookEntries.categoryId, cashbookEntries.type);
  const sum = (type: "income" | "expense") => rows.filter((row) => row.type === type).reduce((total, row) => total + row.total, 0);
  const income = sum("income");
  const expense = sum("expense");
  return { income, expense, balance: income - expense, byCategory: rows.sort((a, b) => b.total - a.total) };
}

export const CASHBOOK_EXPORT: ExportColumn<CashbookEntry>[] = [
  { header: "Ngày", value: (row) => formatDate(row.entryDate) },
  { header: "Loại", value: (row) => CASHBOOK_TYPE_LABELS[row.type] },
  { header: "Danh mục", value: (row) => row.categoryName },
  { header: "Số tiền (VND)", value: (row) => (row.type === "expense" ? -row.amount : row.amount) },
  { header: "Hình thức", value: (row) => PAYMENT_METHOD_LABELS[row.paymentMethod] },
  { header: "Ghi chú", value: (row) => row.note },
];
