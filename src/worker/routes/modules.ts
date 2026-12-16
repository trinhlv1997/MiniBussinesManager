import { Hono } from "hono";
import {
  categorySchema,
  customerListQuery,
  customerNoteSchema,
  customerSchema,
  employeeListQuery,
  employeeSchema,
  priceListQuery,
  productListQuery,
  productSchema,
} from "@shared/validation/entities";
import { settingsSchema } from "@shared/validation/reports";
import { createDb } from "../../db/client";
import type { AppEnv } from "../env";
import { clientIp, ok, parseJson } from "../lib/http";
import { parseId, parseQuery, resourceRoutes } from "../lib/resource-routes";
import {
  CUSTOMER_EXPORT,
  addCustomerNote,
  createCustomer,
  deleteCustomer,
  deleteCustomerNote,
  getCustomer,
  listCustomers,
  updateCustomer,
} from "../services/customers";
import {
  EMPLOYEE_EXPORT,
  createEmployee,
  deleteEmployee,
  getEmployee,
  listEmployees,
  updateEmployee,
} from "../services/employees";
import {
  PRODUCT_COST_HEADER,
  PRODUCT_DISTRIBUTOR_HEADER,
  PRODUCT_EXPORT,
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  getProduct,
  listCategories,
  listPriceList,
  listProducts,
  updateCategory,
  updateProduct,
} from "../services/products";
import { getSettings, saveSettings } from "../services/settings";
import { getProductPackaging, setProductPackaging } from "../services/packaging";
import { maskProductPackaging } from "./packaging";
import { productPackagingSchema } from "@shared/validation/packaging";
import { canAccess, canSeeCostPrice, canSeeDistributorPrice } from "@shared/permissions";
import { maskProduct, withoutCostSort } from "../lib/cost-visibility";

export const employeeRoutes = resourceRoutes({
  querySchema: employeeListQuery,
  bodySchema: employeeSchema,
  exportName: "nhan-vien",
  sheetName: "Nhân viên",
  columns: EMPLOYEE_EXPORT,
  list: listEmployees,
  get: getEmployee,
  create: createEmployee,
  update: updateEmployee,
  remove: deleteEmployee,
});

export const customerRoutes = resourceRoutes({
  querySchema: customerListQuery,
  bodySchema: customerSchema,
  exportName: "khach-hang",
  sheetName: "Khách hàng",
  columns: CUSTOMER_EXPORT,
  list: listCustomers,
  get: getCustomer,
  create: createCustomer,
  update: updateCustomer,
  remove: deleteCustomer,
})
  .post("/:id{[0-9]+}/notes", async (c) => {
    const { content } = await parseJson(c, customerNoteSchema);
    const note = await addCustomerNote(createDb(c.env.DB), c.get("admin"), parseId(c), content);
    return ok(c, note, 201);
  })
  .delete("/:id{[0-9]+}/notes/:noteId{[0-9]+}", async (c) => {
    await deleteCustomerNote(createDb(c.env.DB), c.get("admin"), parseId(c), parseId(c, "noteId"));
    return ok(c, null);
  });

/** Sản phẩm: Nhân viên chỉ xem và không thấy giá nhập (ghi bị chặn bởi catalogGuard ở app.ts). */
export const productRoutes = resourceRoutes({
  querySchema: productListQuery,
  bodySchema: productSchema,
  exportName: "san-pham",
  sheetName: "Sản phẩm",
  columns: (actor) => {
    const hidden = new Set<string>();
    if (!canSeeCostPrice(actor.role)) hidden.add(PRODUCT_COST_HEADER);
    if (!canSeeDistributorPrice(actor.role)) hidden.add(PRODUCT_DISTRIBUTOR_HEADER);
    return hidden.size ? PRODUCT_EXPORT.filter((column) => !hidden.has(column.header)) : PRODUCT_EXPORT;
  },
  list: async (db, query, actor) => {
    const page = await listProducts(db, withoutCostSort(actor, query));
    return { ...page, items: page.items.map((product) => maskProduct(actor, product)) };
  },
  get: async (db, id, actor) => maskProduct(actor, await getProduct(db, id)),
  create: createProduct,
  update: updateProduct,
  remove: deleteProduct,
})
  .get("/price-list", async (c) => ok(c, await listPriceList(createDb(c.env.DB), parseQuery(c, priceListQuery), c.get("admin"))))
  /** Định mức bao bì của sản phẩm (chi phí bao bì ẩn với Nhân viên). */
  .get("/:id{[0-9]+}/packaging", async (c) => {
    const actor = c.get("admin");
    return ok(c, maskProductPackaging(actor, await getProductPackaging(createDb(c.env.DB), parseId(c))));
  })
  .put("/:id{[0-9]+}/packaging", async (c) => {
    const input = await parseJson(c, productPackagingSchema);
    const actor = c.get("admin");
    return ok(c, maskProductPackaging(actor, await setProductPackaging(createDb(c.env.DB), actor, parseId(c), input)));
  });

export const categoryRoutes = new Hono<AppEnv>()
  .get("/", async (c) => ok(c, await listCategories(createDb(c.env.DB))))
  .post("/", async (c) => {
    const input = await parseJson(c, categorySchema);
    return ok(c, await createCategory(createDb(c.env.DB), c.get("admin"), input), 201);
  })
  .put("/:id{[0-9]+}", async (c) => {
    const input = await parseJson(c, categorySchema);
    return ok(c, await updateCategory(createDb(c.env.DB), c.get("admin"), parseId(c), input));
  })
  .delete("/:id{[0-9]+}", async (c) => {
    await deleteCategory(createDb(c.env.DB), c.get("admin"), parseId(c));
    return ok(c, null);
  });

export const settingsRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const settings = await getSettings(createDb(c.env.DB));
    // IP văn phòng chỉ Admin cần (để cấu hình); người khác không cần biết.
    return ok(c, canAccess(c.get("admin").role, "settings") ? settings : { ...settings, officeIps: [] });
  })
  /** IP của chính người đang xem, để Admin thêm nhanh IP wifi văn phòng. */
  .get("/my-ip", (c) => ok(c, { ip: clientIp(c) }))
  .put("/", async (c) => {
    const input = await parseJson(c, settingsSchema);
    return ok(c, await saveSettings(createDb(c.env.DB), c.get("admin"), input));
  });
