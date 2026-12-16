import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SCHEDULE, attendanceFirstDay, dayStatus, isWorkday, periodOf, vnTimeToUtc, workPeriod } from "../src/shared/attendance";
import { createDb } from "../src/db/client";
import { runMaintenance } from "../src/worker/services/maintenance";
import { buildAttendanceDemoSql } from "../scripts/attendance-demo";
import { api, createAdmin, loginAsAdmin, sessionCookie } from "./helpers";
import { readXlsx } from "./xlsx-reader";

const PASSWORD = "mat-khau-cham-cong-01";
const OFFICE_IP = "203.0.113.10";
const MONDAY = "2026-12-07";
const SUNDAY = "2026-12-13";

let admin = "";
const as = (cookie: string, ip = OFFICE_IP) => ({
  get: (path: string) => api(path, { cookie, ip }),
  send: (path: string, method: string, body?: unknown) => api(path, { method, body, cookie, ip }),
});
const data = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
const errorCode = async (response: Response) => ((await response.json()) as { error: { code: string } }).error.code;

type Account = { id: number; employeeId: number; cookie: string };
async function account(username: string, role: "manager" | "employee", status = "active"): Promise<Account> {
  const employee = await data<{ id: number }>(await as(admin).send("/api/employees", "POST", { fullName: username, status }));
  const user = await as(admin).send("/api/users", "POST", { username, displayName: username, password: PASSWORD, role, employeeId: employee.id });
  expect(user.status, username).toBe(201);
  const login = await api("/api/auth/login", { body: { username, password: PASSWORD } });
  return { id: (await data<{ id: number }>(user)).id, employeeId: employee.id, cookie: sessionCookie(login) };
}

const enable = (officeIps = OFFICE_IP) =>
  env.DB.prepare("INSERT INTO company_settings (id, company_name, attendance_enabled, office_ips) VALUES (1, 'Công ty', 1, ?)").bind(officeIps).run();

/** Giờ Việt Nam giả lập cho server. */
const at = (day: string, time: string) => vi.setSystemTime(new Date(vnTimeToUtc(day, time)));
const punch = (cookie: string, action: "check-in" | "check-out", ip = OFFICE_IP) => as(cookie, ip).send(`/api/attendance/${action}`, "POST");

type Today = { record: { checkInAt: string; checkOutAt: string | null; status: string } | null; onOfficeNetwork: boolean | null; blockedReason: string | null };
type Timesheet = { standardDays: number; rows: { employeeId: number; units: number; missingOut: number; absent: number; records: { id: number; workDate: string; status: string }[] }[] };

let staff: Account;

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
  staff = await account("nv.cham-cong", "employee");
});
afterEach(() => vi.useRealTimers());

describe("attendance feature switch", () => {
  it("is off until enabled in Settings, and only Admin sees the office IPs", async () => {
    const off = await as(staff.cookie).get("/api/attendance/today");
    expect(off.status).toBe(403);
    expect(await errorCode(off)).toBe("FEATURE_DISABLED");

    const saved = await as(admin).send("/api/settings", "PUT", {
      companyName: "Công ty",
      appName: "Quản lý",
      vatRate: 8,
      attendanceEnabled: true,
      officeIps: `${OFFICE_IP}\n2001:db8::1\n${OFFICE_IP}`,
    });
    expect(saved.status).toBe(200);
    expect(await data(saved)).toMatchObject({ attendanceEnabled: true, officeIps: [OFFICE_IP, "2001:db8::1"] });
    expect(await data(await as(staff.cookie).get("/api/settings"))).toMatchObject({ attendanceEnabled: true, officeIps: [] });
    expect((await as(staff.cookie).get("/api/attendance/today")).status).toBe(200);

    const bad = await as(admin).send("/api/settings", "PUT", { companyName: "Công ty", appName: "Quản lý", vatRate: 8, officeIps: "khong-phai-ip" });
    expect(bad.status).toBe(422);
  });
});

describe("checking in and out", () => {
  beforeEach(async () => {
    await enable();
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  it("opens each button only inside its ±30 minute window, once per day", async () => {
    at(MONDAY, "07:29");
    expect(await errorCode(await punch(staff.cookie, "check-in"))).toBe("OUTSIDE_WINDOW");
    expect(await errorCode(await punch(staff.cookie, "check-out"))).toBe("CONFLICT");

    at(MONDAY, "08:30");
    const checkedIn = await punch(staff.cookie, "check-in");
    expect(checkedIn.status).toBe(200);
    expect((await data<Today>(checkedIn)).record).toMatchObject({ checkOutAt: null, status: "missing_out" });
    expect(await errorCode(await punch(staff.cookie, "check-in"))).toBe("CONFLICT");

    at(MONDAY, "14:00");
    expect(await errorCode(await punch(staff.cookie, "check-out"))).toBe("OUTSIDE_WINDOW");
    at(MONDAY, "17:30");
    expect((await data<Today>(await punch(staff.cookie, "check-out"))).record).toMatchObject({ status: "full" });
    expect(await errorCode(await punch(staff.cookie, "check-out"))).toBe("CONFLICT");

    at(SUNDAY, "08:00");
    expect(await errorCode(await punch(staff.cookie, "check-in"))).toBe("NOT_WORKDAY");
  });

  it("counts half days by which windows were used", async () => {
    at(MONDAY, "08:00");
    await punch(staff.cookie, "check-in");
    at(MONDAY, "12:10");
    expect((await data<Today>(await punch(staff.cookie, "check-out"))).record?.status).toBe("morning");

    // Vào trưa: khung Ra trưa không mở, chỉ Ra chiều.
    at("2026-12-08", "12:45");
    await punch(staff.cookie, "check-in");
    at("2026-12-08", "12:50");
    expect(await errorCode(await punch(staff.cookie, "check-out"))).toBe("OUTSIDE_WINDOW");
    at("2026-12-08", "16:45");
    expect((await data<Today>(await punch(staff.cookie, "check-out"))).record?.status).toBe("afternoon");

    expect(dayStatus(vnTimeToUtc(MONDAY, "09:00"), vnTimeToUtc(MONDAY, "11:00"), DEFAULT_SCHEDULE)).toBe("none");
  });

  it("requires the office wifi and an active employee profile", async () => {
    at(MONDAY, "08:00");
    const away = await punch(staff.cookie, "check-in", "198.51.100.7");
    expect(away.status).toBe(403);
    expect(await errorCode(away)).toBe("NOT_OFFICE_NETWORK");
    expect((await data<Today>(await as(staff.cookie, "198.51.100.7").get("/api/attendance/today"))).onOfficeNetwork).toBe(false);

    const onLeave = await account("nv.tam-nghi", "employee", "on_leave");
    expect((await data<Today>(await as(onLeave.cookie).get("/api/attendance/today"))).blockedReason).toBeTruthy();
    expect((await punch(onLeave.cookie, "check-in")).status).toBe(403);
  });

  it("skips the network check when no office IP is configured", async () => {
    await env.DB.prepare("UPDATE company_settings SET office_ips = ''").run();
    at(MONDAY, "08:00");
    expect((await punch(staff.cookie, "check-in", "198.51.100.7")).status).toBe(200);
  });
});

describe("work schedule", () => {
  const settings = { companyName: "Công ty", appName: "Quản lý", vatRate: 8, attendanceEnabled: true };

  it("uses the hours and window set in Settings", async () => {
    const saved = await as(admin).send("/api/settings", "PUT", {
      ...settings,
      workMorningStart: "07:30",
      workMorningEnd: "11:30",
      workAfternoonStart: "13:30",
      workAfternoonEnd: "17:30",
      attendanceWindowMinutes: "60",
    });
    expect(saved.status).toBe(200);
    expect(await data(saved)).toMatchObject({ workMorningStart: "07:30", attendanceWindowMinutes: 60 });

    vi.useFakeTimers({ toFake: ["Date"] });
    at(MONDAY, "06:29");
    expect(await errorCode(await punch(staff.cookie, "check-in", "any"))).toBe("OUTSIDE_WINDOW");
    at(MONDAY, "06:30");
    expect((await punch(staff.cookie, "check-in", "any")).status).toBe(200);
    at(MONDAY, "18:30");
    const today = await data<Today & { schedule: { windowMinutes: number } }>(await punch(staff.cookie, "check-out", "any"));
    expect(today).toMatchObject({ record: { status: "full" }, schedule: { windowMinutes: 60 } });
  });

  it("rejects hours that are out of order or windows that overlap", async () => {
    const put = (body: object) => as(admin).send("/api/settings", "PUT", { ...settings, ...body });
    const fieldsOf = async (response: Response) => Object.keys(((await response.json()) as { error: { fields: object } }).error.fields);
    expect(await fieldsOf(await put({ workMorningStart: "12:00", workMorningEnd: "08:00" }))).toEqual(["workMorningEnd"]);
    expect(await fieldsOf(await put({ workMorningEnd: "13:30" }))).toEqual(["workAfternoonStart"]);
    expect(await fieldsOf(await put({ workMorningStart: "08:00", workMorningEnd: "09:00", attendanceWindowMinutes: 60 }))).toEqual(["attendanceWindowMinutes"]);
    expect(await fieldsOf(await put({ attendanceWindowMinutes: 20 }))).toEqual(["attendanceWindowMinutes"]);
    expect(await fieldsOf(await put({ workAfternoonEnd: "25:00" }))).toEqual(["workAfternoonEnd"]);
  });
});

describe("timesheet", () => {
  let manager: Account;
  let outsider: Account;

  beforeEach(async () => {
    await enable();
    manager = await account("ql.cham-cong", "manager");
    outsider = await account("nv.ngoai-nhom", "employee");
    expect((await as(admin).send("/api/teams", "POST", { name: "Kho", managerId: manager.id, memberIds: [staff.id] })).status).toBe(201);
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  const rowsOf = async (cookie: string) =>
    (await data<Timesheet>(await as(cookie).get("/api/attendance/timesheet?month=2026-12"))).rows.map((row) => row.employeeId).sort();

  it("scopes rows by role and lets only Admin edit", async () => {
    at(MONDAY, "08:00");
    await punch(staff.cookie, "check-in");

    at("2026-12-09", "10:00");
    expect(await rowsOf(staff.cookie)).toEqual([staff.employeeId]);
    expect(await rowsOf(manager.cookie)).toEqual([staff.employeeId, manager.employeeId].sort());
    expect(await rowsOf(admin)).toEqual([staff.employeeId, manager.employeeId, outsider.employeeId].sort());

    const sheet = await data<Timesheet>(await as(admin).get("/api/attendance/timesheet?month=2026-12"));
    expect(sheet.standardDays).toBe(27);
    const row = sheet.rows.find((item) => item.employeeId === staff.employeeId)!;
    // Ngày 1-8/12 là 7 ngày làm việc đã qua; ngày 7 có chấm (thiếu giờ ra), còn 6 ngày vắng.
    expect(row).toMatchObject({ units: 0, missingOut: 1, absent: 6 });

    const fix = { employeeId: staff.employeeId, workDate: MONDAY, checkIn: "08:00", checkOut: "17:00", note: "Quên bấm ra" };
    expect((await as(staff.cookie).send("/api/attendance/records", "PUT", fix)).status).toBe(403);
    expect((await as(manager.cookie).send("/api/attendance/records", "PUT", fix)).status).toBe(403);
    expect((await as(admin).send("/api/attendance/records", "PUT", { ...fix, checkOut: "07:00" })).status).toBe(422);
    const saved = await data<{ id: number; status: string; source: string }>(await as(admin).send("/api/attendance/records", "PUT", fix));
    expect(saved).toMatchObject({ status: "full", source: "admin" });
    const added = await as(admin).send("/api/attendance/records", "PUT", { ...fix, workDate: "2026-12-08", checkOut: "12:00", note: "Đi công tác" });
    expect(await data(added)).toMatchObject({ status: "morning" });

    const after = (await data<Timesheet>(await as(staff.cookie).get("/api/attendance/timesheet?month=2026-12"))).rows[0]!;
    expect(after).toMatchObject({ units: 1.5, missingOut: 0, absent: 5 });

    const log = await data<{ items: { action: string }[] }>(await as(admin).get("/api/audit-logs?entityType=attendance"));
    expect(log.items.map((item) => item.action)).toContain("attendance.update");

    expect((await as(manager.cookie).send(`/api/attendance/records/${saved.id}`, "DELETE")).status).toBe(403);
    expect((await as(admin).send(`/api/attendance/records/${saved.id}`, "DELETE")).status).toBe(200);
  });

  it("exports the month to Excel with one column per day", async () => {
    at(MONDAY, "08:00");
    await punch(staff.cookie, "check-in");
    at(MONDAY, "17:00");
    await punch(staff.cookie, "check-out");

    const response = await as(manager.cookie).get("/api/attendance/timesheet/export?month=2026-12");
    expect(response.status).toBe(200);
    const sheet = await readXlsx(response);
    expect(sheet.headers.slice(0, 3)).toEqual(["Mã NV", "Họ tên", "T3 01/12"]);
    expect(sheet.headers.at(-3)).toBe("Công thực tế / 27");
    const index = sheet.dataRows.findIndex((cells) => cells[1]?.value === "nv.cham-cong");
    expect(sheet.cell(index, "T2 07/12")?.value).toBe("1");
    expect(sheet.cell(index, "Công thực tế / 27")).toMatchObject({ type: "number", value: "1" });
  });
});

describe("90-day retention", () => {
  const NOW = new Date(vnTimeToUtc("2026-12-16", "02:00"));
  const insertDay = (employeeId: number, day: string) =>
    env.DB.prepare("INSERT INTO attendance_records (employee_id, work_date, check_in_at) VALUES (?, ?, ?)")
      .bind(employeeId, day, vnTimeToUtc(day, "08:00"))
      .run();
  const days = async () =>
    (await env.DB.prepare("SELECT work_date FROM attendance_records ORDER BY work_date").all<{ work_date: string }>()).results.map((row) => row.work_date);

  it("deletes days older than 90 days in the nightly job", async () => {
    // Giữ 90 ngày tính cả hôm nay: 16/12 → ngày cũ nhất còn giữ là 18/09.
    expect(attendanceFirstDay("2026-12-16")).toBe("2026-09-18");
    for (const day of ["2026-06-01", "2026-09-17", "2026-09-18", "2026-12-15"]) await insertDay(staff.employeeId, day);
    const result = await runMaintenance(createDb(env.DB), NOW);
    expect(result.attendanceDeleted).toBe(2);
    expect(await days()).toEqual(["2026-09-18", "2026-12-15"]);
  });

  it("only shows and edits the last 90 days", async () => {
    await enable();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    expect((await as(admin).get("/api/attendance/timesheet?month=2026-08")).status).toBe(422);
    const september = await data<Timesheet & { firstDay: string }>(await as(admin).get("/api/attendance/timesheet?month=2026-09"));
    expect(september.firstDay).toBe("2026-09-18");
    // Vắng chỉ tính từ ngày cũ nhất còn giữ: 18-30/09 có 11 ngày làm việc.
    expect(september.rows.find((row) => row.employeeId === staff.employeeId)?.absent).toBe(11);

    const old = { employeeId: staff.employeeId, workDate: "2026-09-17", checkIn: "08:00", checkOut: "17:00", note: "Bổ sung" };
    expect((await as(admin).send("/api/attendance/records", "PUT", old)).status).toBe(422);
    expect((await as(admin).send("/api/attendance/records", "PUT", { ...old, workDate: "2026-09-18" })).status).toBe(200);
  });
});

describe("demo data", () => {
  it("builds varied sample days that load in small statements", async () => {
    for (let index = 0; index < 3; index += 1) await as(admin).send("/api/employees", "POST", { fullName: `Mẫu ${index}`, status: "active" });
    const sql = buildAttendanceDemoSql("2026-12-16");
    const statements = sql.split(/;\n(?=INSERT)/).map((statement) => statement.replace(/;$/, ""));
    expect(Math.max(...statements.map((statement) => statement.length))).toBeLessThan(100_000);
    await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));
    await env.DB.batch(statements.map((statement) => env.DB.prepare(statement))); // chạy lại không nhân đôi

    const rows = (await env.DB.prepare("SELECT work_date, check_in_at, check_out_at FROM attendance_records").all<{ work_date: string; check_in_at: string; check_out_at: string | null }>()).results;
    const codes = (await env.DB.prepare("SELECT COUNT(*) AS n FROM employees WHERE code IN ('NV0001','NV0002','NV0003')").first<{ n: number }>())!.n;
    expect(codes).toBe(3);
    expect(rows.length).toBeGreaterThan(100);
    expect(rows.every((row) => isWorkday(row.work_date) && row.work_date < "2026-12-16" && row.work_date >= attendanceFirstDay("2026-12-16"))).toBe(true);
    const statuses = new Set(rows.map((row) => dayStatus(row.check_in_at, row.check_out_at, DEFAULT_SCHEDULE)));
    expect([...statuses].sort()).toEqual(["afternoon", "full", "missing_out", "morning"]);
  });
});

describe("holidays and work month", () => {
  const settings = { companyName: "Công ty", appName: "Quản lý", vatRate: 8, attendanceEnabled: true };
  const put = (body: object) => as(admin).send("/api/settings", "PUT", { ...settings, ...body });

  it("blocks check-in on holidays and leaves them out of standard and absent days", async () => {
    const holiday = { from: "2026-12-08", to: "2026-12-09", name: "Nghỉ thành lập công ty" };
    const saved = await put({ holidays: [{ from: "2026-12-24", to: "2026-12-24", name: "Giáng sinh" }, holiday] });
    expect(saved.status).toBe(200);
    // Lưu theo thứ tự ngày.
    expect((await data<{ holidays: { name: string }[] }>(saved)).holidays.map((item) => item.name)).toEqual(["Nghỉ thành lập công ty", "Giáng sinh"]);

    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-12-08", "08:00");
    const blocked = await punch(staff.cookie, "check-in");
    expect(await errorCode(blocked)).toBe("NOT_WORKDAY");

    at("2026-12-10", "10:00");
    const sheet = await data<Timesheet & { holidays: Record<string, string> }>(await as(admin).get("/api/attendance/timesheet?month=2026-12"));
    // Tháng 12/2026 có 27 ngày làm việc, trừ 3 ngày nghỉ (8, 9, 24).
    expect(sheet.standardDays).toBe(24);
    expect(sheet.holidays).toEqual({ "2026-12-08": "Nghỉ thành lập công ty", "2026-12-09": "Nghỉ thành lập công ty", "2026-12-24": "Giáng sinh" });
    // 1-9/12: 8 ngày làm việc trừ 2 ngày nghỉ = 6 ngày vắng.
    expect(sheet.rows.find((row) => row.employeeId === staff.employeeId)?.absent).toBe(6);

    const bad = await put({ holidays: [{ from: "2026-12-10", to: "2026-12-01", name: "Sai" }, { from: "2026-12-01", to: "2026-12-01", name: "" }] });
    expect(bad.status).toBe(422);
    expect(Object.keys(((await bad.json()) as { error: { fields: object } }).error.fields).sort()).toEqual(["holidays.0.to", "holidays.1.name"]);
  });

  it("builds the timesheet over the work month (15th to 14th)", async () => {
    expect(workPeriod("2026-11", 15)).toEqual({ from: "2026-10-15", to: "2026-11-14" });
    expect(workPeriod("2026-02", 1)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(workPeriod("2027-01", 15)).toEqual({ from: "2026-12-15", to: "2027-01-14" });
    expect(periodOf("2026-12-14", 15)).toBe("2026-12");
    expect(periodOf("2026-12-15", 15)).toBe("2027-01");

    expect((await put({ workMonthStartDay: 15 })).status).toBe(200);
    expect((await put({ workMonthStartDay: 29 })).status).toBe(422);
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-12-10", "10:00");
    const sheet = await data<Timesheet & { from: string; to: string }>(await as(admin).get("/api/attendance/timesheet?month=2026-12"));
    expect(sheet).toMatchObject({ from: "2026-11-15", to: "2026-12-14" });
    const export_ = await readXlsx(await as(admin).get("/api/attendance/timesheet/export?month=2026-12"));
    expect(export_.headers.slice(2, 4)).toEqual(["CN 15/11", "T2 16/11"]);
  });
});
