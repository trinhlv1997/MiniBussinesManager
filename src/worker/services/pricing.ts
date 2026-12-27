import { and, asc, count, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { ProductStatus } from "@shared/labels";
import { canManagePricing } from "@shared/permissions";
import {
  DEFAULT_PRICING_SETTINGS,
  autoDiscountFor,
  baseCost,
  breakEvenDiscount,
  cartonShare,
  dealerPriceOf,
  discountedPrice,
  listPriceFor,
  marginOf,
  nextDiscountTier,
  quote,
  type DiscountTier,
  type PricingSettings,
} from "@shared/pricing-calc";
import type {
  PriceChange,
  PriceListItem,
  PriceProfit,
  PricingCandidate,
  PricingMatrix,
  PricingProduct,
  QuoteResponse,
} from "@shared/types";
import type {
  DiscountTiersInput,
  PricingProductCreateInput,
  PricingProductInput,
  PricingSettingsInput,
  QuoteInput,
} from "@shared/validation/pricing";
import { vatAmountOf } from "@shared/vat";
import { formatDate, formatNumber, vnToday } from "@shared/format";
import type { PriceExportQuery } from "@shared/validation/pricing";
import type { PriceListQuery } from "@shared/validation/entities";
import { priceSheetXlsx } from "../lib/price-sheet";
import type { Db } from "../../db/client";
import { adminUsers, priceChanges, pricingDiscountTiers, pricingSettings, productCategories, productCosts, products } from "../../db/schema";
import type { Actor } from "../env";
import { ApiError } from "../lib/errors";
import { auditQuery, matchSearch, notFound, pageOffset, runBatch, toPage } from "../lib/db";
import { getSettings } from "./settings";

const SETTINGS_ID = 1;

/* ---------- Đọc dữ liệu đầu vào ---------- */

export async function getPricingSettings(db: Db): Promise<PricingSettings> {
  const [row] = await db
    .select({
      operatingCost: pricingSettings.operatingCost,
      shippingCost: pricingSettings.shippingCost,
      includeCarton: pricingSettings.includeCarton,
      dealerRatio: pricingSettings.dealerRatio,
    })
    .from(pricingSettings)
    .where(eq(pricingSettings.id, SETTINGS_ID))
    .limit(1);
  return row ?? DEFAULT_PRICING_SETTINGS;
}

export function getDiscountTiers(db: Db): Promise<DiscountTier[]> {
  return db
    .select({ minOrderValue: pricingDiscountTiers.minOrderValue, rate: pricingDiscountTiers.rate })
    .from(pricingDiscountTiers)
    .orderBy(asc(pricingDiscountTiers.minOrderValue));
}

const rowColumns = {
  productId: products.id,
  sku: products.sku,
  name: products.name,
  categoryName: productCategories.name,
  unit: products.unit,
  status: products.status,
  salePrice: products.salePrice,
  dealerPrice: products.dealerPrice,
  distributorPrice: products.distributorPrice,
  bulbCost: productCosts.bulbCost,
  boxCost: productCosts.boxCost,
  cartonCost: productCosts.cartonCost,
};
type PricingRow = {
  productId: number;
  sku: string;
  name: string;
  categoryName: string;
  unit: string;
  status: ProductStatus;
  salePrice: number;
  dealerPrice: number | null;
  distributorPrice: number | null;
  bulbCost: number;
  boxCost: number;
  cartonCost: number;
};

/**
 * Sản phẩm nằm trong Bảng giá = có dòng product_costs. Xếp theo danh mục (chữ cái tiếng Việt; SQLite so theo byte
 * nên xếp lại ở đây) rồi theo giá niêm yết tăng dần.
 */
async function pricingRows(db: Db, where?: SQL): Promise<PricingRow[]> {
  const rows = await db
    .select(rowColumns)
    .from(productCosts)
    .innerJoin(products, eq(products.id, productCosts.productId))
    .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
    .where(where)
    .limit(500);
  return rows.sort(
    (a, b) => a.categoryName.localeCompare(b.categoryName, "vi") || a.salePrice - b.salePrice || a.name.localeCompare(b.name, "vi", { numeric: true }),
  );
}

async function pricingRow(db: Db, productId: number): Promise<PricingRow> {
  const [row] = await pricingRows(db, eq(products.id, productId));
  if (!row) throw notFound("Mẫu này chưa có trong bảng giá");
  return row;
}

/* ---------- Tính toán (công thức ở shared/pricing-calc.ts) ---------- */

const profitAt = (price: number, cost: number): PriceProfit => ({ price, profit: price - cost, margin: marginOf(price, cost) });

/** Các mức chiết khấu NPP khác 0, tăng dần (cột "Giá NPP sau CK" của bảng giá). */
const tierRates = (tiers: DiscountTier[]) => [...new Set(tiers.map((tier) => tier.rate).filter((rate) => rate > 0))].sort((a, b) => a - b);

function withCosts(row: PricingRow, settings: PricingSettings, rates: number[]): PricingProduct {
  const cost = baseCost(row, settings);
  return {
    ...sellingView(row, rates),
    costs: {
      bulbCost: row.bulbCost,
      boxCost: row.boxCost,
      cartonCost: row.cartonCost,
      cartonShare: cartonShare(row.cartonCost, settings),
      operatingCost: settings.operatingCost,
      shippingCost: settings.shippingCost,
      baseCost: cost,
      distributor: profitAt(listPriceFor("distributor", row), cost),
      dealer: profitAt(listPriceFor("dealer", row), cost),
      retail: profitAt(row.salePrice, cost),
      breakEvenDiscount: breakEvenDiscount(row.distributorPrice, cost),
    },
  };
}

/** Phần Nhân viên được thấy: chỉ giá bán. Liệt kê từng trường để không lỡ gửi kèm chi phí. */
const sellingView = (row: PricingRow, rates: number[]): PricingProduct => ({
  productId: row.productId,
  sku: row.sku,
  name: row.name,
  categoryName: row.categoryName,
  unit: row.unit,
  status: row.status,
  salePrice: row.salePrice,
  dealerPrice: row.dealerPrice,
  distributorPrice: row.distributorPrice,
  tierPrices: rates.map((rate) => ({ rate, price: discountedPrice(listPriceFor("distributor", row), rate) })),
});

export async function listPricing(db: Db, actor: Actor, query: { search?: string; status?: ProductStatus; categoryId?: number }) {
  const filters = [
    query.search ? matchSearch(products.searchText, query.search) : undefined,
    query.status ? eq(products.status, query.status) : undefined,
    query.categoryId ? eq(products.categoryId, query.categoryId) : undefined,
  ].filter((filter): filter is SQL => Boolean(filter));
  const [rows, tiers] = await Promise.all([pricingRows(db, filters.length ? and(...filters) : undefined), getDiscountTiers(db)]);
  const rates = tierRates(tiers);
  if (!canManagePricing(actor.role)) return rows.map((row) => sellingView(row, rates));
  const settings = await getPricingSettings(db);
  return rows.map((row) => withCosts(row, settings, rates));
}

export function listCandidates(db: Db): Promise<PricingCandidate[]> {
  return db
    .select({ id: products.id, sku: products.sku, name: products.name, salePrice: products.salePrice, distributorPrice: products.distributorPrice })
    .from(products)
    .leftJoin(productCosts, eq(productCosts.productId, products.id))
    .where(and(isNull(productCosts.productId), eq(products.status, "active")))
    .orderBy(asc(products.name))
    .limit(500);
}

export async function getMatrix(db: Db, query: { categoryId?: number } = {}): Promise<PricingMatrix> {
  const where = and(eq(products.status, "active"), query.categoryId ? eq(products.categoryId, query.categoryId) : undefined);
  const [settings, tiers, rows] = await Promise.all([getPricingSettings(db), getDiscountTiers(db), pricingRows(db, where)]);
  const rates = [...new Set(tiers.map((tier) => tier.rate))].sort((a, b) => a - b);
  return {
    rates,
    rows: rows.map((row) => {
      const cost = baseCost(row, settings);
      const npp = listPriceFor("distributor", row);
      return {
        productId: row.productId,
        sku: row.sku,
        name: row.name,
        categoryName: row.categoryName,
        distributorPrice: row.distributorPrice,
        baseCost: cost,
        cells: rates.map((rate) => {
          const price = discountedPrice(npp, rate);
          return { rate, price, profit: price - cost, margin: marginOf(price, cost) };
        }),
        breakEvenDiscount: breakEvenDiscount(row.distributorPrice, cost),
      };
    }),
  };
}

export async function quotePricing(db: Db, actor: Actor, input: QuoteInput): Promise<QuoteResponse> {
  const ids = [...new Set(input.lines.map((line) => line.productId))];
  const [settings, tiers, rows, company] = await Promise.all([
    getPricingSettings(db),
    getDiscountTiers(db),
    pricingRows(db, and(inArray(products.id, ids), eq(products.status, "active"))),
    input.includeVat ? getSettings(db) : null,
  ]);
  const byId = new Map(rows.map((row) => [row.productId, row]));
  const fields: Record<string, string> = {};
  input.lines.forEach((line, index) => {
    if (!byId.has(line.productId)) fields[`lines.${index}.productId`] = "Mẫu không có trong bảng giá hoặc đã ngừng bán";
  });
  if (Object.keys(fields).length) throw new ApiError(422, "VALIDATION_ERROR", "Có mẫu không có trong bảng giá hoặc đã ngừng bán", fields);

  const items = input.lines.map((line) => {
    const row = byId.get(line.productId)!;
    return { line, row, price: listPriceFor(input.customerKind, row), cost: baseCost(row, settings) };
  });
  const result = quote(input.customerKind, items.map(({ line, price, cost }) => ({ quantity: line.quantity, price, cost })), tiers, input.discountRate);
  const manual = input.discountRate !== null;
  const seesCost = canManagePricing(actor.role);
  const vatRate = company ? company.vatRate : null;
  const vatAmount = vatAmountOf(result.total, vatRate);
  const totalCost = items.reduce((sum, item) => sum + item.cost * item.line.quantity, 0);
  const totalProfit = result.total - totalCost;

  return {
    customerKind: input.customerKind,
    lines: items.map(({ line, row, price, cost }, index) => {
      const priced = result.lines[index]!;
      return {
        productId: row.productId,
        sku: row.sku,
        name: row.name,
        unit: row.unit,
        quantity: line.quantity,
        listPrice: price,
        unitPrice: priced.unitPrice,
        amount: priced.amount,
        needsApproval: priced.belowCost,
        ...(seesCost ? { baseCost: cost, profit: priced.profit!, margin: priced.margin } : {}),
      };
    }),
    subtotal: result.subtotal,
    discountRate: result.discountRate,
    discountMode: manual ? "manual" : "auto",
    autoDiscountRate: autoDiscountFor(input.customerKind, result.subtotal, tiers),
    discountAmount: result.discountAmount,
    total: result.total,
    vatRate,
    vatAmount,
    grandTotal: result.total + vatAmount,
    needsApproval: result.lines.some((line) => line.belowCost),
    nextTier: input.customerKind === "distributor" && !manual ? nextDiscountTier(result.subtotal, tiers) : null,
    ...(seesCost ? { totalProfit, totalMargin: marginOf(result.total, totalCost) } : {}),
  };
}

/* ---------- Ghi (chỉ Quản trị; routes/pricing.ts chặn) ---------- */

type HistoryEntry = { scope: "product" | "settings" | "discount"; productId?: number; field: string; oldValue: unknown; newValue: unknown };

const asText = (value: unknown) => (value === null || value === undefined ? null : typeof value === "string" ? value : JSON.stringify(value));

function historyQueries(db: Db, actor: Actor, entries: HistoryEntry[]) {
  return entries
    .filter((entry) => asText(entry.oldValue) !== asText(entry.newValue))
    .map((entry) =>
      db.insert(priceChanges).values({
        scope: entry.scope,
        productId: entry.productId ?? null,
        field: entry.field,
        oldValue: asText(entry.oldValue),
        newValue: asText(entry.newValue),
        changedBy: actor.id,
      }),
    );
}

const PRODUCT_FIELDS = ["salePrice", "distributorPrice", "dealerPrice", "bulbCost", "boxCost", "cartonCost"] as const;

function productHistory(productId: number, before: Partial<PricingRow> | null, after: PricingRow): HistoryEntry[] {
  return PRODUCT_FIELDS.map((field) => ({ scope: "product", productId, field, oldValue: before?.[field] ?? null, newValue: after[field] }));
}

export async function addPricingProduct(db: Db, actor: Actor, input: PricingProductCreateInput) {
  const [product] = await db
    .select({ id: products.id, sku: products.sku, salePrice: products.salePrice, dealerPrice: products.dealerPrice, distributorPrice: products.distributorPrice, enrolled: productCosts.productId })
    .from(products)
    .leftJoin(productCosts, eq(productCosts.productId, products.id))
    .where(eq(products.id, input.productId))
    .limit(1);
  if (!product) throw new ApiError(422, "VALIDATION_ERROR", "Không tìm thấy sản phẩm", { productId: "Không tìm thấy sản phẩm" });
  if (product.enrolled !== null) throw new ApiError(409, "DUPLICATE", "Sản phẩm đã có trong bảng giá", { productId: "Sản phẩm đã có trong bảng giá" });

  const settings = await getPricingSettings(db);
  const dealerPrice = dealerPriceOf(input.salePrice, settings);
  const after = { ...(await productAfter(db, input.productId)), ...input, dealerPrice };
  await runBatch(db, [
    db.insert(productCosts).values({ productId: input.productId, bulbCost: input.bulbCost, boxCost: input.boxCost, cartonCost: input.cartonCost, createdBy: actor.id, updatedBy: actor.id }),
    db.update(products).set({ salePrice: input.salePrice, distributorPrice: input.distributorPrice, dealerPrice, updatedBy: actor.id }).where(eq(products.id, input.productId)),
    ...historyQueries(db, actor, productHistory(input.productId, product, after)),
    auditQuery(db, actor.id, "pricing.product_add", "product", String(input.productId), { sku: product.sku }),
  ]);
  return withCosts(await pricingRow(db, input.productId), settings, tierRates(await getDiscountTiers(db)));
}

/** Thông tin sản phẩm (không chi phí) để dựng dòng "sau khi sửa" cho lịch sử. */
async function productAfter(db: Db, productId: number) {
  const [row] = await db
    .select({ productId: products.id, sku: products.sku, name: products.name, categoryName: productCategories.name, unit: products.unit, status: products.status })
    .from(products)
    .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
    .where(eq(products.id, productId))
    .limit(1);
  if (!row) throw notFound("Không tìm thấy sản phẩm");
  return row;
}

export async function updatePricingProduct(db: Db, actor: Actor, productId: number, input: PricingProductInput) {
  const [before, settings] = await Promise.all([pricingRow(db, productId), getPricingSettings(db)]);
  const after: PricingRow = { ...before, ...input, dealerPrice: dealerPriceOf(input.salePrice, settings) };
  await runBatch(db, [
    db
      .update(productCosts)
      .set({ bulbCost: input.bulbCost, boxCost: input.boxCost, cartonCost: input.cartonCost, updatedBy: actor.id })
      .where(eq(productCosts.productId, productId)),
    db
      .update(products)
      .set({ salePrice: after.salePrice, distributorPrice: after.distributorPrice, dealerPrice: after.dealerPrice, updatedBy: actor.id })
      .where(eq(products.id, productId)),
    ...historyQueries(db, actor, productHistory(productId, before, after)),
    auditQuery(db, actor.id, "pricing.product_update", "product", String(productId), { sku: before.sku }),
  ]);
  return withCosts(await pricingRow(db, productId), settings, tierRates(await getDiscountTiers(db)));
}

export async function setPricingStatus(db: Db, actor: Actor, productId: number, status: ProductStatus) {
  const before = await pricingRow(db, productId);
  await runBatch(db, [
    db.update(products).set({ status, updatedBy: actor.id }).where(eq(products.id, productId)),
    ...historyQueries(db, actor, [{ scope: "product", productId, field: "status", oldValue: before.status, newValue: status }]),
    auditQuery(db, actor.id, "pricing.product_status", "product", String(productId), { sku: before.sku, status }),
  ]);
  return withCosts(await pricingRow(db, productId), await getPricingSettings(db), tierRates(await getDiscountTiers(db)));
}

export async function updatePricingSettings(db: Db, actor: Actor, input: PricingSettingsInput) {
  const before = await getPricingSettings(db);
  const queries: BatchItem<"sqlite">[] = [
    db
      .insert(pricingSettings)
      .values({ id: SETTINGS_ID, ...input, boxRatio: 1, updatedBy: actor.id })
      .onConflictDoUpdate({ target: pricingSettings.id, set: { ...input, updatedBy: actor.id, updatedAt: new Date().toISOString() } }),
    ...historyQueries(
      db,
      actor,
      (Object.keys(input) as (keyof PricingSettingsInput)[]).map((field) => ({ scope: "settings", field, oldValue: before[field], newValue: input[field] })),
    ),
  ];
  // Giá đại lý = niêm yết × tỷ lệ: đổi tỷ lệ thì ghi lại giá đại lý của các mẫu trong bảng giá, để phiếu xuất kho dùng đúng giá.
  if (input.dealerRatio !== before.dealerRatio) {
    for (const row of await pricingRows(db)) {
      const dealerPrice = dealerPriceOf(row.salePrice, input);
      if (dealerPrice === row.dealerPrice) continue;
      queries.push(
        db.update(products).set({ dealerPrice, updatedBy: actor.id }).where(eq(products.id, row.productId)),
        ...historyQueries(db, actor, [{ scope: "product", productId: row.productId, field: "dealerPrice", oldValue: row.dealerPrice, newValue: dealerPrice }]),
      );
    }
  }
  queries.push(auditQuery(db, actor.id, "pricing.settings_update", "pricing_settings", String(SETTINGS_ID)));
  await runBatch(db, queries);
  return getPricingSettings(db);
}

export async function replaceDiscountTiers(db: Db, actor: Actor, input: DiscountTiersInput) {
  const before = await getDiscountTiers(db);
  const tiers = [...input.tiers].sort((a, b) => a.minOrderValue - b.minOrderValue);
  await runBatch(db, [
    db.delete(pricingDiscountTiers),
    db.insert(pricingDiscountTiers).values(tiers),
    ...historyQueries(db, actor, [{ scope: "discount", field: "tiers", oldValue: before, newValue: tiers }]),
    auditQuery(db, actor.id, "pricing.discount_update", "pricing_discount_tiers", "all", { tiers }),
  ]);
  return getDiscountTiers(db);
}

export async function listPriceChanges(db: Db, query: { page: number; pageSize: number; productId?: number }) {
  const where = query.productId ? eq(priceChanges.productId, query.productId) : undefined;
  const [items, [total]] = await Promise.all([
    db
      .select({
        id: priceChanges.id,
        scope: priceChanges.scope,
        productId: priceChanges.productId,
        sku: products.sku,
        productName: products.name,
        field: priceChanges.field,
        oldValue: priceChanges.oldValue,
        newValue: priceChanges.newValue,
        changedBy: adminUsers.displayName,
        changedAt: priceChanges.changedAt,
      })
      .from(priceChanges)
      .leftJoin(products, eq(products.id, priceChanges.productId))
      .leftJoin(adminUsers, eq(adminUsers.id, priceChanges.changedBy))
      .where(where)
      .orderBy(desc(priceChanges.id))
      .limit(query.pageSize)
      .offset(pageOffset(query)),
    db.select({ value: count() }).from(priceChanges).where(where),
  ]);
  return toPage<PriceChange>(items, total?.value ?? 0, query);
}

/* ---------- Xuất Excel bảng giá cho khách (chỉ giá bán, mọi vai trò) ---------- */

const SHEET_TEXT: Record<"distributor" | "dealer" | "retail", { title: string; priceLabel: string; file: string }> = {
  distributor: { title: "BẢNG GIÁ NHÀ PHÂN PHỐI", priceLabel: "Giá NPP", file: "bang-gia-npp" },
  dealer: { title: "BẢNG GIÁ ĐẠI LÝ", priceLabel: "Giá đại lý", file: "bang-gia-dai-ly" },
  retail: { title: "BẢNG GIÁ BÁN LẺ", priceLabel: "Giá bán lẻ", file: "bang-gia-ban-le" },
};

/**
 * Dữ liệu bảng giá PDF (in trên trình duyệt, features/products/price-list-pdf.ts): các mẫu đang kinh doanh trong
 * Bảng giá, lọc theo danh mục / tìm kiếm, nhóm theo danh mục rồi theo giá. Chỉ giá bán, nên mọi vai trò đều xem được.
 */
export async function listPricingPriceList(db: Db, query: PriceListQuery): Promise<PriceListItem[]> {
  const rows = await db
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      unit: products.unit,
      brand: products.brand,
      categoryName: productCategories.name,
      salePrice: products.salePrice,
      dealerPrice: products.dealerPrice,
      distributorPrice: products.distributorPrice,
    })
    .from(productCosts)
    .innerJoin(products, eq(products.id, productCosts.productId))
    .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
    .where(
      and(
        eq(products.status, "active"),
        query.categoryId ? eq(products.categoryId, query.categoryId) : undefined,
        query.search ? matchSearch(products.searchText, query.search) : undefined,
      ),
    )
    .limit(500);
  // SQLite so theo mã byte ("Đ" sau "Z"): xếp danh mục theo chữ cái tiếng Việt, trong danh mục theo giá tăng dần.
  rows.sort((a, b) => a.categoryName.localeCompare(b.categoryName, "vi") || a.salePrice - b.salePrice || a.sku.localeCompare(b.sku, "vi", { numeric: true }));
  return rows.map((row) => ({
    id: row.id,
    sku: row.sku,
    name: row.name,
    unit: row.unit,
    brand: row.brand,
    categoryName: row.categoryName,
    retailPrice: row.salePrice,
    dealerPrice: listPriceFor("dealer", row),
    distributorPrice: listPriceFor("distributor", row),
  }));
}

export async function exportPriceSheet(db: Db, query: PriceExportQuery) {
  const filters = [
    eq(products.status, "active"),
    query.search ? matchSearch(products.searchText, query.search) : undefined,
    query.categoryId ? eq(products.categoryId, query.categoryId) : undefined,
  ].filter(
    (filter): filter is SQL => Boolean(filter),
  );
  const [rows, tiers, company] = await Promise.all([pricingRows(db, and(...filters)), getDiscountTiers(db), getSettings(db)]);
  const kind = query.customerKind;
  const text = SHEET_TEXT[kind];
  const steps = tiers.filter((tier) => tier.rate > 0);
  const notes =
    kind === "distributor" && steps.length
      ? [
          `Chiết khấu thêm theo giá trị đơn hàng (tiền hàng trước chiết khấu, chưa VAT): ${steps
            .map((tier) => `từ ${formatNumber(tier.minOrderValue)} ₫ được ${formatNumber(Math.round(tier.rate * 10000) / 100)}%`)
            .join("; ")}.`,
        ]
      : [];
  const body = priceSheetXlsx({
    title: text.title,
    company: { name: company.companyName, address: company.address, phone: company.phone, email: company.email },
    customerName: query.customerName ?? null,
    date: formatDate(vnToday()),
    priceLabel: text.priceLabel,
    showListPrice: kind !== "retail",
    discountRate: query.discountRate,
    rows: rows.map((row) => ({ sku: row.sku, name: row.name, unit: row.unit, listPrice: row.salePrice, price: listPriceFor(kind, row) })),
    notes,
  });
  return { body, fileName: `${text.file}-${vnToday()}` };
}
