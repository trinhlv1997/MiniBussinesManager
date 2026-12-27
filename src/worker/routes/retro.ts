import { Hono } from "hono";
import { retroCardCreateSchema, retroCardSchema, retroCardsQuery, retroMoveSchema, retroPeriodSchema, retroTaskSchema } from "@shared/validation/retro";
import { createDb } from "../../db/client";
import type { AppEnv } from "../env";
import { ApiError } from "../lib/errors";
import { ok, parseJson } from "../lib/http";
import { parseId, parseQuery } from "../lib/resource-routes";
import {
  createRetroCard,
  createRetroPeriod,
  createTaskFromRetroCard,
  deleteRetroCard,
  listRetroCards,
  listRetroPeople,
  listRetroPeriods,
  moveRetroCard,
  updateRetroCard,
} from "../services/retro";

/**
 * Retro công việc (module "retro", mọi vai trò đã đăng nhập). Quyền sửa / xoá thẻ, tạo kỳ và tạo công việc
 * được kiểm tra trong services/retro.ts theo shared/retro.ts, không dựa vào việc giao diện ẩn nút.
 */
export const retroRoutes = new Hono<AppEnv>()
  .get("/periods", async (c) => ok(c, await listRetroPeriods(createDb(c.env.DB))))
  .post("/periods", async (c) => {
    const input = await parseJson(c, retroPeriodSchema);
    return ok(c, await createRetroPeriod(createDb(c.env.DB), c.get("admin"), input), 201);
  })
  .get("/people", async (c) => ok(c, await listRetroPeople(createDb(c.env.DB))))
  .get("/cards", async (c) => {
    const { periodId } = parseQuery(c, retroCardsQuery);
    if (!periodId) throw new ApiError(422, "VALIDATION_ERROR", "Chọn kỳ retro", { periodId: "Chọn kỳ retro" });
    return ok(c, await listRetroCards(createDb(c.env.DB), c.get("admin"), periodId));
  })
  .post("/cards", async (c) => {
    const input = await parseJson(c, retroCardCreateSchema);
    return ok(c, await createRetroCard(createDb(c.env.DB), c.get("admin"), input), 201);
  })
  .put("/cards/:id{[0-9]+}", async (c) => {
    const input = await parseJson(c, retroCardSchema);
    return ok(c, await updateRetroCard(createDb(c.env.DB), c.get("admin"), parseId(c), input));
  })
  .post("/cards/:id{[0-9]+}/move", async (c) => {
    const input = await parseJson(c, retroMoveSchema);
    return ok(c, await moveRetroCard(createDb(c.env.DB), c.get("admin"), parseId(c), input));
  })
  .post("/cards/:id{[0-9]+}/task", async (c) => {
    const input = await parseJson(c, retroTaskSchema);
    return ok(c, await createTaskFromRetroCard(createDb(c.env.DB), c.get("admin"), parseId(c), input), 201);
  })
  .delete("/cards/:id{[0-9]+}", async (c) => {
    await deleteRetroCard(createDb(c.env.DB), c.get("admin"), parseId(c));
    return ok(c, null);
  });
