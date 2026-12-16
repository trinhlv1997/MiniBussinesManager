import { inArray, lt, lte } from "drizzle-orm";
import { attendanceFirstDay } from "@shared/attendance";
import { AUDIT_RETENTION_DAYS } from "@shared/audit";
import { vnToday } from "@shared/format";
import type { Db } from "../../db/client";
import { adminSessions, attendanceRecords, auditLogs } from "../../db/schema";
import { deleteExpiredAttemptsQuery } from "./rate-limit";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Mốc thời gian: nhật ký trước mốc này bị xoá (giữ AUDIT_RETENTION_DAYS ngày gần nhất). */
export const auditCutoff = (now = new Date()) => new Date(now.getTime() - AUDIT_RETENTION_DAYS * DAY_MS).toISOString();

/**
 * Số ngày chấm công cũ xoá tối đa mỗi đêm. Bình thường mỗi đêm chỉ có một ngày hết hạn (~20 dòng);
 * giới hạn để một lần dọn bị dồn (vd sau khi khôi phục dữ liệu) vẫn nằm trong giới hạn CPU / ghi của gói Free.
 */
export const MAX_ATTENDANCE_DELETE = 2000;

/**
 * Dọn dẹp hằng đêm (Cron Trigger trong wrangler.jsonc): nhật ký cũ hơn 30 ngày, chấm công cũ hơn 90 ngày,
 * phiên đăng nhập hết hạn và bộ đếm chống dò mật khẩu đã quá hạn. Một batch, các câu lệnh đều theo chỉ mục.
 */
export async function runMaintenance(db: Db, now = new Date()) {
  const oldAttendance = db
    .select({ id: attendanceRecords.id })
    .from(attendanceRecords)
    .where(lt(attendanceRecords.workDate, attendanceFirstDay(vnToday(now))))
    .limit(MAX_ATTENDANCE_DELETE);
  const [audit, sessions, , attendance] = await db.batch([
    db.delete(auditLogs).where(lt(auditLogs.createdAt, auditCutoff(now))),
    db.delete(adminSessions).where(lte(adminSessions.expiresAt, now.toISOString())),
    deleteExpiredAttemptsQuery(db),
    db.delete(attendanceRecords).where(inArray(attendanceRecords.id, oldAttendance)),
  ]);
  return {
    auditLogsDeleted: audit.meta.changes ?? 0,
    sessionsDeleted: sessions.meta.changes ?? 0,
    attendanceDeleted: attendance.meta.changes ?? 0,
  };
}
