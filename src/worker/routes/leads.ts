import { managesAllLeads } from "@shared/permissions";
import { leadConvertSchema, leadListQuery, leadLostSchema, leadSchema } from "@shared/validation/leads";
import { createDb } from "../../db/client";
import { ApiError } from "../lib/errors";
import { ok, parseJson } from "../lib/http";
import { parseId, resourceRoutes } from "../lib/resource-routes";
import {
  LEAD_EXPORT,
  convertLead,
  createLead,
  deleteLead,
  getLead,
  leadSummary,
  listLeads,
  listPicOptions,
  setLeadLost,
  startLeadCare,
  updateLead,
} from "../services/leads";

/** Khách tiềm năng (module "leads": mọi vai trò). Phạm vi và quyền chi tiết kiểm tra trong services/leads.ts. */
export const leadRoutes = resourceRoutes({
  querySchema: leadListQuery,
  bodySchema: leadSchema,
  exportName: "khach-tiem-nang",
  sheetName: "Khách tiềm năng",
  columns: LEAD_EXPORT,
  list: listLeads,
  get: getLead,
  create: createLead,
  update: updateLead,
  remove: deleteLead,
})
  .get("/summary", async (c) => ok(c, await leadSummary(createDb(c.env.DB), c.get("admin"))))
  .get("/pics", async (c) => {
    if (!managesAllLeads(c.get("admin").role)) throw new ApiError(403, "FORBIDDEN", "Chỉ Quản lý hoặc Quản trị viên giao người phụ trách");
    return ok(c, await listPicOptions(createDb(c.env.DB)));
  })
  .post("/:id{[0-9]+}/convert", async (c) => {
    const { type } = await parseJson(c, leadConvertSchema);
    return ok(c, await convertLead(createDb(c.env.DB), c.get("admin"), parseId(c), type));
  })
  .post("/:id{[0-9]+}/lost", async (c) => {
    const { reason } = await parseJson(c, leadLostSchema);
    return ok(c, await setLeadLost(createDb(c.env.DB), c.get("admin"), parseId(c), true, reason));
  })
  .post("/:id{[0-9]+}/start", async (c) => ok(c, await startLeadCare(createDb(c.env.DB), c.get("admin"), parseId(c))))
  .post("/:id{[0-9]+}/reopen", async (c) => ok(c, await setLeadLost(createDb(c.env.DB), c.get("admin"), parseId(c), false, null)));
