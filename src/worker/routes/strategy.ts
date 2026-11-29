import { Hono } from "hono";
import { stepMoveSchema, strategyActionSchema, strategyGoalSchema, strategyOrderSchema, strategySchema, strategyStepSchema } from "@shared/validation/strategy";
import { createDb } from "../../db/client";
import type { AppEnv } from "../env";
import { ok, parseJson } from "../lib/http";
import { parseId } from "../lib/resource-routes";
import {
  addAction,
  addGoal,
  addStep,
  createStrategy,
  deleteAction,
  deleteGoal,
  deleteStep,
  deleteStrategy,
  listOwnerOptions,
  listStrategies,
  moveStep,
  reorderStrategies,
  updateAction,
  updateGoal,
  updateStep,
  updateStrategy,
} from "../services/strategy";

/** Chiến lược (module "strategy": mọi vai trò xem). Ghi chỉ Quản trị, kiểm tra trong services/strategy.ts. */
export const strategyRoutes = new Hono<AppEnv>()
  .get("/", async (c) => ok(c, await listStrategies(createDb(c.env.DB), c.get("admin"))))
  .get("/owners", async (c) => ok(c, await listOwnerOptions(createDb(c.env.DB), c.get("admin"))))
  .post("/", async (c) => ok(c, await createStrategy(createDb(c.env.DB), c.get("admin"), await parseJson(c, strategySchema)), 201))
  .put("/order", async (c) => {
    const { ids } = await parseJson(c, strategyOrderSchema);
    return ok(c, await reorderStrategies(createDb(c.env.DB), c.get("admin"), ids));
  })
  .put("/:id{[0-9]+}", async (c) => ok(c, await updateStrategy(createDb(c.env.DB), c.get("admin"), parseId(c), await parseJson(c, strategySchema))))
  .delete("/:id{[0-9]+}", async (c) => {
    await deleteStrategy(createDb(c.env.DB), c.get("admin"), parseId(c));
    return ok(c, null);
  })
  .post("/:id{[0-9]+}/goals", async (c) => ok(c, await addGoal(createDb(c.env.DB), c.get("admin"), parseId(c), await parseJson(c, strategyGoalSchema)), 201))
  .put("/goals/:id{[0-9]+}", async (c) => ok(c, await updateGoal(createDb(c.env.DB), c.get("admin"), parseId(c), await parseJson(c, strategyGoalSchema))))
  .delete("/goals/:id{[0-9]+}", async (c) => ok(c, await deleteGoal(createDb(c.env.DB), c.get("admin"), parseId(c))))
  .post("/:id{[0-9]+}/actions", async (c) => ok(c, await addAction(createDb(c.env.DB), c.get("admin"), parseId(c), await parseJson(c, strategyActionSchema)), 201))
  .put("/actions/:id{[0-9]+}", async (c) => ok(c, await updateAction(createDb(c.env.DB), c.get("admin"), parseId(c), await parseJson(c, strategyActionSchema))))
  .delete("/actions/:id{[0-9]+}", async (c) => ok(c, await deleteAction(createDb(c.env.DB), c.get("admin"), parseId(c))))
  .post("/:id{[0-9]+}/steps", async (c) => ok(c, await addStep(createDb(c.env.DB), c.get("admin"), parseId(c), await parseJson(c, strategyStepSchema)), 201))
  .put("/steps/:id{[0-9]+}", async (c) => ok(c, await updateStep(createDb(c.env.DB), c.get("admin"), parseId(c), await parseJson(c, strategyStepSchema))))
  .delete("/steps/:id{[0-9]+}", async (c) => ok(c, await deleteStep(createDb(c.env.DB), c.get("admin"), parseId(c))))
  .post("/steps/:id{[0-9]+}/move", async (c) => {
    const { direction } = await parseJson(c, stepMoveSchema);
    return ok(c, await moveStep(createDb(c.env.DB), c.get("admin"), parseId(c), direction));
  });
