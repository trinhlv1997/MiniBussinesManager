import { and, asc, between, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  ATTENDANCE_RETENTION_DAYS,
  DAY_STATUS_INFO,
  DEFAULT_SCHEDULE,
  attendanceFirstDay,
  attendanceStep,
  dayStatus,
  formatWindow,
  dateRange,
  holidayOn,
  isWorkingDay,
  periodOf,
  workPeriod,
  vnClock,
  vnTime,
  vnTimeToUtc,
  windowAt,
  type AttendanceAction,
  type WorkSchedule,
} from "@shared/attendance";
import type { AttendanceRecord, AttendanceToday, Timesheet, TimesheetRow } from "@shared/types";
import type { AttendanceRecordInput } from "@shared/validation/attendance";
import { scheduleOf } from "@shared/validation/reports";
import type { Db } from "../../db/client";
import { adminUsers, attendanceRecords, companySettings, employees, teamMembers, teams } from "../../db/schema";
import type { Actor } from "../env";
import { auditQuery, dbErrorText, notFound, runBatch } from "../lib/db";
import { parseHolidays } from "./settings";
import { ApiError } from "../lib/errors";

const recordColumns = {
  id: attendanceRecords.id,
  employeeId: attendanceRecords.employeeId,
  workDate: attendanceRecords.workDate,
  checkInAt: attendanceRecords.checkInAt,
  checkOutAt: attendanceRecords.checkOutAt,
  source: attendanceRecords.source,
  note: attendanceRecords.note,
};

const withStatus = (row: Omit<AttendanceRecord, "status">, schedule: WorkSchedule): AttendanceRecord => ({
  ...row,
  status: dayStatus(row.checkInAt, row.checkOutAt, schedule),
});

/** Cờ bật chức năng, IP văn phòng và giờ làm việc (không đọc cả dòng Cài đặt vì có logo lớn). */
async function attendanceConfig(db: Db) {
  const [row] = await db
    .select({
      enabled: companySettings.attendanceEnabled,
      officeIps: companySettings.officeIps,
      workMorningStart: companySettings.workMorningStart,
      workMorningEnd: companySettings.workMorningEnd,
      workAfternoonStart: companySettings.workAfternoonStart,
      workAfternoonEnd: companySettings.workAfternoonEnd,
      attendanceWindowMinutes: companySettings.attendanceWindowMinutes,
      holidays: companySettings.holidays,
      workMonthStartDay: companySettings.workMonthStartDay,
    })
    .from(companySettings)
    .limit(1);
  return {
    enabled: row?.enabled ?? false,
    officeIps: row?.officeIps.split("\n").filter(Boolean) ?? [],
    schedule: row ? scheduleOf({ ...row, holidays: parseHolidays(row.holidays) }) : DEFAULT_SCHEDULE,
  };
}

export async function isAttendanceEnabled(db: Db) {
  return (await attendanceConfig(db)).enabled;
}

/** null = chưa cấu hình IP văn phòng nên không kiểm tra. */
const onOfficeNetwork = (officeIps: string[], ip: string | null) => (officeIps.length === 0 ? null : ip !== null && officeIps.includes(ip));

async function findRecord(db: Db, employeeId: number, workDate: string, schedule: WorkSchedule) {
  const [row] = await db
    .select(recordColumns)
    .from(attendanceRecords)
    .where(and(eq(attendanceRecords.employeeId, employeeId), eq(attendanceRecords.workDate, workDate)))
    .limit(1);
  return row ? withStatus(row, schedule) : null;
}

/** Hồ sơ nhân viên của tài khoản, kèm lý do không chấm được (null = được chấm). */
async function ownEmployee(db: Db, actor: Actor) {
  if (!actor.employeeId) return { employee: null, blockedReason: "Tài khoản của bạn chưa gắn với hồ sơ nhân viên. Hãy nhờ Admin gắn ở màn Người dùng." };
  const [employee] = await db
    .select({ id: employees.id, code: employees.code, fullName: employees.fullName, status: employees.status })
    .from(employees)
    .where(eq(employees.id, actor.employeeId))
    .limit(1);
  if (!employee) return { employee: null, blockedReason: "Không tìm thấy hồ sơ nhân viên của tài khoản." };
  const { status, ...profile } = employee;
  return { employee: profile, blockedReason: status === "active" ? null : "Hồ sơ nhân viên của bạn không ở trạng thái Đang làm việc." };
}

export async function getToday(db: Db, actor: Actor, ip: string | null, now = new Date()): Promise<AttendanceToday> {
  const { day } = vnClock(now);
  const [{ employee, blockedReason }, config] = await Promise.all([ownEmployee(db, actor), attendanceConfig(db)]);
  return {
    serverTime: now.toISOString(),
    workDate: day,
    employee,
    blockedReason,
    record: employee ? await findRecord(db, employee.id, day, config.schedule) : null,
    onOfficeNetwork: onOfficeNetwork(config.officeIps, ip),
    schedule: config.schedule,
  };
}

/** Ngoài khoảng lưu: dữ liệu đã (hoặc sắp) bị tác vụ hằng đêm xoá. */
const tooOld = (field: string) => {
  const message = `Chỉ xem / sửa được chấm công trong ${ATTENDANCE_RETENTION_DAYS} ngày gần nhất`;
  return new ApiError(422, "VALIDATION_ERROR", message, { [field]: message });
};

const ACTION_LABEL: Record<AttendanceAction, string> = { check_in: "vào", check_out: "ra" };
const refuse = (status: 403 | 409 | 422, code: string, message: string) => new ApiError(status, code, message);

/** Nhân viên tự bấm Vào / Ra. Giờ, khung giờ và mạng đều do server kiểm tra. */
export async function punch(db: Db, actor: Actor, action: AttendanceAction, ip: string | null, now = new Date()) {
  const { day, minute } = vnClock(now);
  const [{ employee, blockedReason }, config] = await Promise.all([ownEmployee(db, actor), attendanceConfig(db)]);
  if (!employee || blockedReason) throw refuse(403, "FORBIDDEN", blockedReason ?? "Không chấm công được");
  if (onOfficeNetwork(config.officeIps, ip) === false) {
    throw refuse(403, "NOT_OFFICE_NETWORK", "Bạn cần kết nối wifi văn phòng để chấm công.");
  }

  const record = await findRecord(db, employee.id, day, config.schedule);
  const step = attendanceStep(record, day, config.schedule);
  if (!isWorkingDay(day, config.schedule)) {
    const holiday = holidayOn(day, config.schedule);
    throw refuse(422, "NOT_WORKDAY", holiday ? `Hôm nay là ngày nghỉ (${holiday}), không chấm công.` : "Chủ nhật không chấm công.");
  }
  if (!step || step.action !== action) {
    const message = record?.checkOutAt
      ? `Hôm nay bạn đã chấm ra lúc ${vnTime(record.checkOutAt)}.`
      : record
        ? `Hôm nay bạn đã chấm vào lúc ${vnTime(record.checkInAt)}.`
        : "Bạn chưa chấm vào hôm nay.";
    throw refuse(409, "CONFLICT", message);
  }
  if (!windowAt(step.windows, minute).open) {
    throw refuse(422, "OUTSIDE_WINDOW", `Chỉ chấm ${ACTION_LABEL[action]} trong khung ${step.windows.map(formatWindow).join(" hoặc ")}.`);
  }

  const at = now.toISOString();
  if (action === "check_in") {
    try {
      await db.insert(attendanceRecords).values({ employeeId: employee.id, workDate: day, checkInAt: at, checkInIp: ip, createdBy: actor.id, updatedBy: actor.id });
    } catch (error) {
      if (dbErrorText(error).includes("UNIQUE")) throw refuse(409, "CONFLICT", "Hôm nay bạn đã chấm vào rồi.");
      throw error;
    }
  } else {
    const updated = await db
      .update(attendanceRecords)
      .set({ checkOutAt: at, checkOutIp: ip, updatedBy: actor.id })
      .where(and(eq(attendanceRecords.id, record!.id), isNull(attendanceRecords.checkOutAt)))
      .returning({ id: attendanceRecords.id });
    if (updated.length === 0) throw refuse(409, "CONFLICT", "Hôm nay bạn đã chấm ra rồi.");
  }
  return getToday(db, actor, ip, now);
}

/**
 * PHẠM VI BẢNG CÔNG: Admin thấy mọi nhân viên; Quản lý thấy mình và thành viên nhóm mình quản lý;
 * Nhân viên chỉ thấy mình. Trả về id hồ sơ nhân viên, hoặc "all".
 */
async function visibleEmployeeIds(db: Db, actor: Actor): Promise<number[] | "all"> {
  if (actor.role === "admin") return "all";
  const own = actor.employeeId ? [actor.employeeId] : [];
  if (actor.role !== "manager") return own;
  const members = await db
    .select({ employeeId: adminUsers.employeeId })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .innerJoin(adminUsers, eq(adminUsers.id, teamMembers.userId))
    .where(eq(teams.managerId, actor.id));
  return [...new Set([...own, ...members.flatMap((member) => (member.employeeId ? [member.employeeId] : []))])];
}

const byCode = (a: { code: string }, b: { code: string }) => a.code.localeCompare(b.code, "vi", { numeric: true });

/**
 * Bảng công một kỳ công (`month` = tháng kết thúc kỳ, xem workPeriod). Ngày nghỉ và Chủ nhật không tính công
 * chuẩn, không tính vắng. Nhân viên đã nghỉ việc chỉ hiện khi có chấm công trong kỳ.
 */
export async function getTimesheet(db: Db, actor: Actor, month: string, today = vnClock(new Date()).day): Promise<Timesheet> {
  const [scope, { schedule }] = await Promise.all([visibleEmployeeIds(db, actor), attendanceConfig(db)]);
  const firstDay = attendanceFirstDay(today);
  if (month < periodOf(firstDay, schedule.monthStartDay)) throw tooOld("month");
  const { from, to } = workPeriod(month, schedule.monthStartDay);
  const days = dateRange(from, to);
  // Kỳ đầu của khoảng lưu chỉ còn một phần: chỉ đọc từ ngày cũ nhất còn giữ.
  const first = from < firstDay ? firstDay : from;
  const last = to;
  const holidays = Object.fromEntries(days.flatMap((day) => {
    const name = holidayOn(day, schedule);
    return name ? [[day, name]] : [];
  }));
  const standardDays = days.filter((day) => isWorkingDay(day, schedule)).length;
  const sheet = { month, from, to, holidays, firstDay, standardDays };
  if (scope !== "all" && scope.length === 0) return { ...sheet, rows: [] };

  const inScope = scope === "all" ? undefined : inArray(employees.id, scope);
  const inMonth = between(attendanceRecords.workDate, first, last);
  const [people, records] = await Promise.all([
    db
      .select({ id: employees.id, code: employees.code, fullName: employees.fullName, hireDate: employees.hireDate })
      .from(employees)
      .where(
        and(
          inScope,
          or(
            ne(employees.status, "resigned"),
            sql`EXISTS (SELECT 1 FROM ${attendanceRecords} WHERE ${attendanceRecords.employeeId} = ${employees.id} AND ${inMonth})`,
          ),
        ),
      ),
    db
      .select(recordColumns)
      .from(attendanceRecords)
      .where(and(inMonth, scope === "all" ? undefined : inArray(attendanceRecords.employeeId, scope)))
      .orderBy(asc(attendanceRecords.workDate)),
  ]);

  const recordsOf = new Map<number, AttendanceRecord[]>();
  for (const row of records) {
    const list = recordsOf.get(row.employeeId) ?? [];
    list.push(withStatus(row, schedule));
    recordsOf.set(row.employeeId, list);
  }

  const rows = people.sort(byCode).map(({ id, code, fullName, hireDate }): TimesheetRow => {
    const own = recordsOf.get(id) ?? [];
    const recorded = new Set(own.map((record) => record.workDate));
    return {
      employeeId: id,
      code,
      fullName,
      records: own,
      units: own.reduce((sum, record) => sum + DAY_STATUS_INFO[record.status].units, 0),
      missingOut: own.filter((record) => record.status === "missing_out").length,
      // Ngày làm việc đã qua (không tính hôm nay, chưa hết ngày), từ ngày vào làm, không có chấm công.
      absent: days.filter((day) => isWorkingDay(day, schedule) && day >= first && day < today && (!hireDate || day >= hireDate) && !recorded.has(day)).length,
    };
  });
  return { ...sheet, rows };
}

/** Admin nhập tay hoặc sửa giờ Vào / Ra của một ngày (ghi nhật ký kèm lý do). */
export async function saveRecord(db: Db, actor: Actor, input: AttendanceRecordInput): Promise<AttendanceRecord> {
  if (input.workDate < attendanceFirstDay(vnClock(new Date()).day)) throw tooOld("workDate");
  const [employee] = await db.select({ id: employees.id }).from(employees).where(eq(employees.id, input.employeeId)).limit(1);
  if (!employee) throw new ApiError(422, "VALIDATION_ERROR", "Nhân viên không tồn tại", { employeeId: "Nhân viên không tồn tại" });

  const times = {
    checkInAt: vnTimeToUtc(input.workDate, input.checkIn),
    checkOutAt: input.checkOut ? vnTimeToUtc(input.workDate, input.checkOut) : null,
    source: "admin" as const,
    note: input.note,
    updatedBy: actor.id,
  };
  const sameDay = and(eq(attendanceRecords.employeeId, input.employeeId), eq(attendanceRecords.workDate, input.workDate));
  await runBatch(db, [
    db
      .insert(attendanceRecords)
      .values({ employeeId: input.employeeId, workDate: input.workDate, ...times, createdBy: actor.id })
      .onConflictDoUpdate({ target: [attendanceRecords.employeeId, attendanceRecords.workDate], set: { ...times, updatedAt: new Date().toISOString() } }),
    auditQuery(
      db,
      actor.id,
      "attendance.update",
      "attendance",
      sql<string>`(SELECT CAST(${attendanceRecords.id} AS TEXT) FROM ${attendanceRecords} WHERE ${sameDay})`,
      { employeeId: input.employeeId, workDate: input.workDate, checkIn: input.checkIn, checkOut: input.checkOut, note: input.note },
    ),
  ]);
  return (await findRecord(db, input.employeeId, input.workDate, (await attendanceConfig(db)).schedule))!;
}

export async function deleteRecord(db: Db, actor: Actor, id: number) {
  const [row] = await db.select(recordColumns).from(attendanceRecords).where(eq(attendanceRecords.id, id)).limit(1);
  if (!row) throw notFound("Không tìm thấy ngày chấm công");
  await runBatch(db, [
    db.delete(attendanceRecords).where(eq(attendanceRecords.id, id)),
    auditQuery(db, actor.id, "attendance.delete", "attendance", String(id), {
      employeeId: row.employeeId,
      workDate: row.workDate,
      checkIn: vnTime(row.checkInAt),
      checkOut: row.checkOutAt ? vnTime(row.checkOutAt) : null,
    }),
  ]);
}
