import { canSeeCostPrice } from "@shared/permissions";
import type { PackagingDetail, PackagingItem, PackagingMovement, ProductPackaging } from "@shared/types";
import { movementListQuery, packagingListQuery, packagingMovementSchema, packagingSchema } from "@shared/validation/packaging";
import { createDb } from "../../db/client";
import type { Actor } from "../env";
import { ok, parseJson } from "../lib/http";
import { parseId, parseQuery, resourceRoutes } from "../lib/resource-routes";
import {
  PACKAGING_COST_HEADER,
  PACKAGING_EXPORT,
  PACKAGING_VALUE_HEADER,
  addMovement,
  createPackaging,
  deletePackaging,
  getPackaging,
  listMovements,
  listPackaging,
  updatePackaging,
} from "../services/packaging";

/** Đơn giá bao bì là một phần giá vốn: ẩn với tài khoản không được xem giá nhập (Nhân viên). */
export function maskPackaging<T extends Pick<PackagingItem, "unitCost">>(actor: Actor, item: T): T {
  return canSeeCostPrice(actor.role) ? item : { ...item, unitCost: null };
}

export function maskProductPackaging(actor: Actor, value: ProductPackaging): ProductPackaging {
  if (canSeeCostPrice(actor.role)) return value;
  return { lines: value.lines.map((line) => ({ ...line, unitCost: null, cost: null })), totalCost: null };
}

const maskMovement = (actor: Actor, movement: PackagingMovement): PackagingMovement =>
  canSeeCostPrice(actor.role) ? movement : { ...movement, unitCost: null };

/** Bao bì: ai có module "packaging" cũng xem; ghi bị chặn với Nhân viên ở app.ts (packagingGuard). */
export const packagingRoutes = resourceRoutes({
  querySchema: packagingListQuery,
  bodySchema: packagingSchema,
  exportName: "bao-bi",
  sheetName: "Bao bì",
  columns: (actor) =>
    canSeeCostPrice(actor.role)
      ? PACKAGING_EXPORT
      : PACKAGING_EXPORT.filter((column) => column.header !== PACKAGING_COST_HEADER && column.header !== PACKAGING_VALUE_HEADER),
  list: async (db, query, actor) => {
    const page = await listPackaging(db, canSeeCostPrice(actor.role) || query.sort !== "unitCost" ? query : { ...query, sort: "name" });
    return { ...page, items: page.items.map((item) => maskPackaging(actor, item)) };
  },
  get: async (db, id, actor): Promise<PackagingDetail> => maskPackaging(actor, await getPackaging(db, id)),
  create: createPackaging,
  update: updatePackaging,
  remove: deletePackaging,
})
  .get("/:id{[0-9]+}/movements", async (c) => {
    const page = await listMovements(createDb(c.env.DB), parseId(c), parseQuery(c, movementListQuery));
    return ok(c, { ...page, items: page.items.map((movement) => maskMovement(c.get("admin"), movement)) });
  })
  .post("/:id{[0-9]+}/movements", async (c) => {
    const input = await parseJson(c, packagingMovementSchema);
    const actor = c.get("admin");
    return ok(c, maskPackaging(actor, await addMovement(createDb(c.env.DB), actor, parseId(c), input)), 201);
  });
