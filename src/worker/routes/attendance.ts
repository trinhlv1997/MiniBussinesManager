import { Hono, type Context } from "hono";
import { DAY_STATUS_INFO, WEEKDAY_SHORT, dateRange } from "@shared/attendance";
import { canEditAttendance } from "@shared/permissions";
import type { Timesheet, TimesheetRow } from "@shared/types";
import { attendanceRecordSchema, timesheetQuery } from "@shared/validation/attendance";
import { createDb } from "../../db/client";
import type { AppEnv } from "../env";
import { ApiError } from "../lib/errors";
import { excelResponse, type ExportColumn } from "../lib/export";
import { clientIp, ok, parseJson } from "../lib/http";
import { parseId, parseQuery } from "../lib/resource-routes";
import { deleteRecord, getTimesheet, getToday, isAttendanceEnabled, punch, saveRecord } from "../services/attendance";

/** Cột Excel: mã, tên, mỗi ngày của kỳ một cột ký hiệu (1 / S / C / !, ngày nghỉ "Nghỉ"), rồi các cột tổng. */
function timesheetColumns(sheet: Timesheet): ExportColumn<TimesheetRow>[] {
  const days = dateRange(sheet.from, sheet.to).map((day): ExportColumn<TimesheetRow> => ({
    header: `${WEEKDAY_SHORT[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${day.slice(8)}/${day.slice(5, 7)}`,
    value: (row) => {
      const record = row.records.find((item) => item.workDate === day);
      return record ? DAY_STATUS_INFO[record.status].symbol : sheet.holidays[day] ? "Nghỉ" : "";
    },
  }));
  return [
    { header: "Mã NV", value: (row) => row.code },
    { header: "Họ tên", value: (row) => row.fullName },
    ...days,
    { header: `Công thực tế / ${sheet.standardDays}`, value: (row) => row.units },
    { header: "Thiếu giờ ra", value: (row) => row.missingOut },
    { header: "Vắng", value: (row) => row.absent },
  ];
}

const adminOnly = (c: Context<AppEnv>) => {
  if (!canEditAttendance(c.get("admin").role)) throw new ApiError(403, "FORBIDDEN", "Chỉ Admin được nhập tay hoặc sửa chấm công");
};

/** Chấm công: chặn bởi requireModule("attendance") ở app.ts, cộng thêm cờ bật trong Cài đặt (dưới đây). */
export const attendanceRoutes = new Hono<AppEnv>()
  .use("*", async (c, next) => {
    if (!(await isAttendanceEnabled(createDb(c.env.DB)))) {
      throw new ApiError(403, "FEATURE_DISABLED", "Chức năng chấm công chưa được bật trong Cài đặt");
    }
    await next();
  })
  .get("/today", async (c) => ok(c, await getToday(createDb(c.env.DB), c.get("admin"), clientIp(c))))
  .post("/check-in", async (c) => ok(c, await punch(createDb(c.env.DB), c.get("admin"), "check_in", clientIp(c))))
  .post("/check-out", async (c) => ok(c, await punch(createDb(c.env.DB), c.get("admin"), "check_out", clientIp(c))))
  .get("/timesheet", async (c) => {
    const { month } = parseQuery(c, timesheetQuery);
    return ok(c, await getTimesheet(createDb(c.env.DB), c.get("admin"), month));
  })
  .get("/timesheet/export", async (c) => {
    const { month } = parseQuery(c, timesheetQuery);
    const sheet = await getTimesheet(createDb(c.env.DB), c.get("admin"), month);
    return excelResponse(c, { fileName: `bang-cong-${month}`, sheetName: `Công ${month}`, columns: timesheetColumns(sheet), rows: sheet.rows, total: sheet.rows.length });
  })
  .put("/records", async (c) => {
    adminOnly(c);
    const input = await parseJson(c, attendanceRecordSchema);
    return ok(c, await saveRecord(createDb(c.env.DB), c.get("admin"), input));
  })
  .delete("/records/:id{[0-9]+}", async (c) => {
    adminOnly(c);
    await deleteRecord(createDb(c.env.DB), c.get("admin"), parseId(c));
    return ok(c, null);
  });
