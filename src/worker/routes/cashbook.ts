import { Hono } from "hono";
import { cashbookCategorySchema, cashbookEntrySchema, cashbookListQuery, cashbookSummaryQuery } from "@shared/validation/cashbook";
import { createDb } from "../../db/client";
import type { AppEnv } from "../env";
import { ok, parseJson } from "../lib/http";
import { parseId, parseQuery, resourceRoutes } from "../lib/resource-routes";
import {
  CASHBOOK_EXPORT,
  cashbookSummary,
  createCashbookCategory,
  createCashbookEntry,
  deleteCashbookCategory,
  deleteCashbookEntry,
  getCashbookEntry,
  listCashbookCategories,
  listCashbookEntries,
  renameCashbookCategory,
  updateCashbookEntry,
} from "../services/cashbook";

const entryRoutes = resourceRoutes({
  querySchema: cashbookListQuery,
  bodySchema: cashbookEntrySchema,
  exportName: "thu-chi",
  sheetName: "Thu chi",
  columns: CASHBOOK_EXPORT,
  list: (db, query) => listCashbookEntries(db, query),
  get: (db, id) => getCashbookEntry(db, id),
  create: createCashbookEntry,
  update: updateCashbookEntry,
  remove: deleteCashbookEntry,
});

const categoryRoutes = new Hono<AppEnv>()
  .get("/", async (c) => ok(c, await listCashbookCategories(createDb(c.env.DB))))
  .post("/", async (c) => {
    const input = await parseJson(c, cashbookCategorySchema);
    return ok(c, await createCashbookCategory(createDb(c.env.DB), c.get("admin"), input), 201);
  })
  .put("/:id{[0-9]+}", async (c) => {
    const input = await parseJson(c, cashbookCategorySchema);
    return ok(c, await renameCashbookCategory(createDb(c.env.DB), c.get("admin"), parseId(c), input));
  })
  .delete("/:id{[0-9]+}", async (c) => {
    await deleteCashbookCategory(createDb(c.env.DB), c.get("admin"), parseId(c));
    return ok(c, null);
  });

/** Thu - Chi (chỉ Admin, chặn bằng requireModule("cashbook") ở app.ts). */
export const cashbookRoutes = new Hono<AppEnv>()
  .get("/summary", async (c) => ok(c, await cashbookSummary(createDb(c.env.DB), parseQuery(c, cashbookSummaryQuery))))
  .route("/entries", entryRoutes)
  .route("/categories", categoryRoutes);
