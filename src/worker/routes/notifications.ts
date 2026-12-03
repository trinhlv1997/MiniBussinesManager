import { Hono } from "hono";
import { createDb } from "../../db/client";
import type { AppEnv } from "../env";
import { ok } from "../lib/http";
import { getNotifications } from "../services/notifications";

/** Ai đăng nhập cũng gọi được; nội dung tự lọc theo vai trò và quyền trong service. */
export const notificationRoutes = new Hono<AppEnv>().get("/", async (c) =>
  ok(c, await getNotifications(createDb(c.env.DB), c.get("admin"))),
);
