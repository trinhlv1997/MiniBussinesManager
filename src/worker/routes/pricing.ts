import { Hono } from "hono";
import { canManagePricing } from "@shared/permissions";
import {
  discountTiersSchema,
  priceExportQuery,
  priceHistoryQuery,
  pricingListQuery,
  pricingMatrixQuery,
  pricingProductCreateSchema,
  pricingProductSchema,
  pricingSettingsSchema,
  pricingStatusSchema,
  quoteSchema,
} from "@shared/validation/pricing";
import { priceListQuery } from "@shared/validation/entities";
import { createDb } from "../../db/client";
import type { AppEnv } from "../env";
import { ApiError } from "../lib/errors";
import { ok, parseJson } from "../lib/http";
import { parseId, parseQuery } from "../lib/resource-routes";
import { XLSX_TYPE } from "../lib/export";
import {
  addPricingProduct,
  exportPriceSheet,
  getDiscountTiers,
  getMatrix,
  getPricingSettings,
  listCandidates,
  listPriceChanges,
  listPricing,
  listPricingPriceList,
  quotePricing,
  replaceDiscountTiers,
  setPricingStatus,
  updatePricingProduct,
  updatePricingSettings,
} from "../services/pricing";

const forbidden = () => new ApiError(403, "FORBIDDEN", "Chỉ Quản trị được xem giá vốn và sửa giá");

/** Phần chỉ Quản trị: giá vốn, ma trận, thông số, lịch sử và mọi thao tác sửa. */
const managerRoutes = new Hono<AppEnv>()
  .use("*", async (c, next) => {
    if (!canManagePricing(c.get("admin").role)) throw forbidden();
    await next();
  })
  .get("/candidates", async (c) => ok(c, await listCandidates(createDb(c.env.DB))))
  .post("/products", async (c) => {
    const input = await parseJson(c, pricingProductCreateSchema);
    return ok(c, await addPricingProduct(createDb(c.env.DB), c.get("admin"), input), 201);
  })
  .put("/products/:id{[0-9]+}", async (c) => {
    const input = await parseJson(c, pricingProductSchema);
    return ok(c, await updatePricingProduct(createDb(c.env.DB), c.get("admin"), parseId(c), input));
  })
  .put("/products/:id{[0-9]+}/status", async (c) => {
    const { status } = await parseJson(c, pricingStatusSchema);
    return ok(c, await setPricingStatus(createDb(c.env.DB), c.get("admin"), parseId(c), status));
  })
  .get("/matrix", async (c) => ok(c, await getMatrix(createDb(c.env.DB), parseQuery(c, pricingMatrixQuery))))
  .get("/settings", async (c) => ok(c, await getPricingSettings(createDb(c.env.DB))))
  .put("/settings", async (c) => {
    const input = await parseJson(c, pricingSettingsSchema);
    return ok(c, await updatePricingSettings(createDb(c.env.DB), c.get("admin"), input));
  })
  .put("/discount-tiers", async (c) => {
    const input = await parseJson(c, discountTiersSchema);
    return ok(c, await replaceDiscountTiers(createDb(c.env.DB), c.get("admin"), input));
  })
  .get("/history", async (c) => ok(c, await listPriceChanges(createDb(c.env.DB), parseQuery(c, priceHistoryQuery))));

/**
 * Bảng giá & Chiết khấu (module "pricing", mọi vai trò). Quản lý / Nhân viên chỉ xem giá bán, các mức chiết khấu, xuất bảng giá và tính báo giá;
 * services/pricing.ts không gửi giá vốn / lợi nhuận cho họ.
 */
export const pricingRoutes = new Hono<AppEnv>()
  .get("/products", async (c) => ok(c, await listPricing(createDb(c.env.DB), c.get("admin"), parseQuery(c, pricingListQuery))))
  .get("/discount-tiers", async (c) => ok(c, await getDiscountTiers(createDb(c.env.DB))))
  // Bảng giá PDF theo danh mục (tạo PDF trên trình duyệt): chỉ giá bán, mọi vai trò.
  .get("/price-list", async (c) => ok(c, await listPricingPriceList(createDb(c.env.DB), parseQuery(c, priceListQuery))))
  // File gửi khách: chỉ giá bán, không giá vốn, nên mọi vai trò đều xuất được.
  .get("/export", async (c) => {
    const { body, fileName } = await exportPriceSheet(createDb(c.env.DB), parseQuery(c, priceExportQuery));
    return c.body(body.buffer as ArrayBuffer, 200, { "Content-Type": XLSX_TYPE, "Content-Disposition": `attachment; filename="${fileName}.xlsx"` });
  })
  .post("/quote", async (c) => {
    const input = await parseJson(c, quoteSchema);
    return ok(c, await quotePricing(createDb(c.env.DB), c.get("admin"), input));
  })
  .route("/", managerRoutes);
