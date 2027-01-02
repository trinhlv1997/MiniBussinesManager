import { beforeEach, describe, expect, it } from "vitest";
import { addDays, vnToday } from "../src/shared/format";
import { api, createAdmin, loginAsAdmin, sessionCookie, testEnv } from "./helpers";

const PASSWORD = "mat-khau-tiem-nang";
let admin = "";

const as = (cookie: string) => ({
  get: (path: string) => api(path, { cookie }),
  send: (path: string, method: string, body?: unknown) => api(path, { method, body, cookie }),
});
const data = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
const fieldsOf = async (response: Response) => ((await response.json()) as { error: { fields?: Record<string, string> } }).error.fields ?? {};

/** Tài khoản gắn với hồ sơ nhân viên (để làm PIC). */
async function account(username: string, role: "manager" | "employee") {
  const staff = await data<{ id: number }>(await as(admin).send("/api/employees", "POST", { fullName: username, status: "active" }));
  const created = await as(admin).send("/api/users", "POST", { username, displayName: username, password: PASSWORD, role, employeeId: staff.id });
  expect(created.status).toBe(201);
  const login = await api("/api/auth/login", { body: { username, password: PASSWORD } });
  return { employeeId: staff.id, cookie: sessionCookie(login) };
}

const lead = (extra: object = {}) => ({
  name: "Anh Tuấn - Cửa hàng điện Minh Phát",
  phone: "0912 345 678",
  address: "Hà Đông, Hà Nội",
  note: "Hỏi giá ổ cắm thông minh",
  potential: "high",
  startDate: vnToday(),
  tier: "normal",
  source: "facebook",
  ...extra,
});
const create = async (cookie: string, body: object) => {
  const response = await as(cookie).send("/api/leads", "POST", body);
  expect(response.status).toBe(201);
  return data<{ id: number; phone: string; picEmployeeId: number | null; status: string }>(response);
};

let manager: Awaited<ReturnType<typeof account>>;
let staffA: Awaited<ReturnType<typeof account>>;
let staffB: Awaited<ReturnType<typeof account>>;

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
  manager = await account("ql.kd", "manager");
  staffA = await account("nv.a", "employee");
  staffB = await account("nv.b", "employee");
});

describe("leads: scope and validation", () => {
  it("assigns an employee's own leads to them and hides them from other employees", async () => {
    const mine = await create(staffA.cookie, lead({ picEmployeeId: staffB.employeeId }));
    expect(mine).toMatchObject({ picEmployeeId: staffA.employeeId, phone: "0912345678", status: "caring" });
    expect((await as(staffB.cookie).get(`/api/leads/${mine.id}`)).status).toBe(404);
    expect((await as(manager.cookie).get(`/api/leads/${mine.id}`)).status).toBe(200);

    // Quản lý giao cho nhân viên B: B thấy, A (người nhập) vẫn thấy.
    const assigned = await as(manager.cookie).send(`/api/leads/${mine.id}`, "PUT", lead({ picEmployeeId: staffB.employeeId }));
    expect((await data<{ picEmployeeId: number }>(assigned)).picEmployeeId).toBe(staffB.employeeId);
    expect((await as(staffB.cookie).get(`/api/leads/${mine.id}`)).status).toBe(200);
    expect((await as(staffA.cookie).get(`/api/leads/${mine.id}`)).status).toBe(200);
    // Nhân viên sửa không đổi được PIC.
    await as(staffB.cookie).send(`/api/leads/${mine.id}`, "PUT", lead({ picEmployeeId: staffA.employeeId, note: "Đã gọi lần 2" }));
    expect((await data<{ picEmployeeId: number }>(await as(admin).get(`/api/leads/${mine.id}`))).picEmployeeId).toBe(staffB.employeeId);
  });

  it("requires name and phone, and rejects a phone already used by a lead or customer", async () => {
    const missing = await as(staffA.cookie).send("/api/leads", "POST", lead({ name: "", phone: "" }));
    expect(Object.keys(await fieldsOf(missing)).sort()).toEqual(["name", "phone"]);

    await create(staffA.cookie, lead());
    const sameLead = await as(staffB.cookie).send("/api/leads", "POST", lead({ name: "Người khác", phone: "0912.345.678" }));
    expect(sameLead.status).toBe(422);
    expect((await fieldsOf(sameLead)).phone).toContain("Anh Tuấn");

    await as(admin).send("/api/customers", "POST", { name: "Điện Quang", type: "business", phone: "0987654321" });
    const sameCustomer = await as(staffA.cookie).send("/api/leads", "POST", lead({ phone: "0987 654 321" }));
    expect((await fieldsOf(sameCustomer)).phone).toContain("đã là khách hàng");
  });

  it("only lets managers and admins delete leads or list PIC options", async () => {
    const row = await create(staffA.cookie, lead());
    expect((await as(staffA.cookie).send(`/api/leads/${row.id}`, "DELETE")).status).toBe(403);
    expect((await as(staffA.cookie).get("/api/leads/pics")).status).toBe(403);
    expect((await as(manager.cookie).get("/api/leads/pics")).status).toBe(200);
    expect((await as(manager.cookie).send(`/api/leads/${row.id}`, "DELETE")).status).toBe(200);
    expect((await as(admin).get(`/api/leads/${row.id}`)).status).toBe(404);
  });
});

describe("leads: Thêm vào danh sách (convert to customer)", () => {
  it("creates the customer with tier, PIC and note, and locks the lead", async () => {
    const row = await create(staffA.cookie, lead());
    const converted = await as(staffA.cookie).send(`/api/leads/${row.id}/convert`, "POST", { type: "business" });
    expect(converted.status).toBe(200);
    const result = await data<{ status: string; customerId: number; customerCode: string }>(converted);
    expect(result).toMatchObject({ status: "converted", customerCode: expect.stringMatching(/^KH\d{4}$/) });

    const customer = await data<{ name: string; type: string; tier: string; phone: string; careEmployeeId: number; note: string }>(
      await as(staffA.cookie).get(`/api/customers/${result.customerId}`),
    );
    expect(customer).toMatchObject({ name: "Anh Tuấn - Cửa hàng điện Minh Phát", type: "business", tier: "normal", phone: "0912345678", careEmployeeId: staffA.employeeId });
    expect(customer.note).toContain("Hỏi giá ổ cắm thông minh");

    expect((await as(staffA.cookie).send(`/api/leads/${row.id}`, "PUT", lead({ note: "sửa" }))).status).toBe(422);
    expect((await as(staffA.cookie).send(`/api/leads/${row.id}/convert`, "POST", { type: "business" })).status).toBe(422);
    expect((await as(staffA.cookie).send(`/api/leads/${row.id}/lost`, "POST", {})).status).toBe(422);
  });

  it("lets employees and managers convert NPP (VIP) leads", async () => {
    for (const [who, phone] of [[staffA.cookie, "0901111222"], [manager.cookie, "0901111333"]] as const) {
      const npp = await create(staffA.cookie, lead({ tier: "vip", phone }));
      const done = await as(who).send(`/api/leads/${npp.id}/convert`, "POST", { type: "business" });
      expect(done.status).toBe(200);
      const customerId = (await data<{ customerId: number }>(done)).customerId;
      expect((await data<{ tier: string }>(await as(admin).get(`/api/customers/${customerId}`))).tier).toBe("vip");
    }
  });

  it("marks leads lost with a reason, reopens them, and counts them by status", async () => {
    const a = await create(staffA.cookie, lead({ phone: "0901000001" }));
    const b = await create(staffA.cookie, lead({ phone: "0901000002" }));
    await create(staffA.cookie, lead({ phone: "0901000003" }));

    const lost = await data<{ status: string; lostReason: string }>(await as(staffA.cookie).send(`/api/leads/${a.id}/lost`, "POST", { reason: "Chê giá cao" }));
    expect(lost).toMatchObject({ status: "lost", lostReason: "Chê giá cao" });
    expect((await as(staffA.cookie).send(`/api/leads/${a.id}/convert`, "POST", { type: "individual" })).status).toBe(422);
    await as(staffA.cookie).send(`/api/leads/${b.id}/convert`, "POST", { type: "individual" });

    expect(await data(await as(staffA.cookie).get("/api/leads/summary"))).toEqual({ new: 0, caring: 1, converted: 1, lost: 1, overdue: 0 });
    expect(await data(await as(staffB.cookie).get("/api/leads/summary"))).toEqual({ new: 0, caring: 0, converted: 0, lost: 0, overdue: 0 });

    const reopened = await data<{ status: string; lostReason: string | null }>(await as(staffA.cookie).send(`/api/leads/${a.id}/reopen`, "POST"));
    expect(reopened).toMatchObject({ status: "caring", lostReason: null });
    const filtered = await data<{ items: { id: number }[] }>(await as(manager.cookie).get("/api/leads?status=caring&potential=high&source=facebook"));
    expect(filtered.items.map((item) => item.id).sort()).toHaveLength(2);
  });
});

describe("leads: Chưa liên hệ (no care start date yet)", () => {
  type Row = { id: number; status: string; startDate: string | null };
  it("starts as Chưa liên hệ without a start date, and follows the date while open", async () => {
    const fresh = await create(staffA.cookie, lead({ startDate: null, phone: "0902000001" }));
    expect(fresh).toMatchObject({ status: "new" });
    expect((await data<Row>(await as(staffA.cookie).get(`/api/leads/${fresh.id}`))).startDate).toBeNull();

    // Điền ngày khi sửa → Đang chăm sóc; xoá ngày → về Chưa liên hệ.
    const dated = await data<Row>(await as(staffA.cookie).send(`/api/leads/${fresh.id}`, "PUT", lead({ phone: "0902000001", startDate: vnToday() })));
    expect(dated).toMatchObject({ status: "caring", startDate: vnToday() });
    const cleared = await data<Row>(await as(staffA.cookie).send(`/api/leads/${fresh.id}`, "PUT", lead({ phone: "0902000001", startDate: "" })));
    expect(cleared).toMatchObject({ status: "new", startDate: null });

    // "Bắt đầu chăm sóc" lấy ngày hôm nay; bấm lần nữa thì báo đã liên hệ.
    const started = await data<Row>(await as(staffA.cookie).send(`/api/leads/${fresh.id}/start`, "POST"));
    expect(started).toMatchObject({ status: "caring", startDate: vnToday() });
    expect((await as(staffA.cookie).send(`/api/leads/${fresh.id}/start`, "POST")).status).toBe(422);
    expect((await as(staffB.cookie).send(`/api/leads/${fresh.id}/start`, "POST")).status).toBe(404);
  });

  it("can be closed, reopened back to Chưa liên hệ, converted, and is counted", async () => {
    const a = await create(staffA.cookie, lead({ startDate: null, phone: "0902000002" }));
    const b = await create(staffA.cookie, lead({ startDate: null, phone: "0902000003" }));
    expect((await data<Row>(await as(staffA.cookie).send(`/api/leads/${a.id}/lost`, "POST", { reason: "Sai số" }))).status).toBe("lost");
    expect((await data<Row>(await as(staffA.cookie).send(`/api/leads/${a.id}/reopen`, "POST"))).status).toBe("new");
    expect(await data(await as(staffA.cookie).get("/api/leads/summary"))).toEqual({ new: 2, caring: 0, converted: 0, lost: 0, overdue: 0 });
    expect((await data<{ items: Row[] }>(await as(manager.cookie).get("/api/leads?status=new"))).items).toHaveLength(2);
    // Khách gọi lại và chốt ngay: thêm vào danh sách được cả khi chưa có ngày chăm sóc.
    const converted = await as(staffA.cookie).send(`/api/leads/${b.id}/convert`, "POST", { type: "individual" });
    expect(converted.status).toBe(200);
    expect((await data<Row>(converted)).status).toBe("converted");
  });
});

describe("leads: Cần xử lý (follow-up overdue)", () => {
  type Row = { name: string };
  const names = async (query: string) =>
    (await data<{ items: Row[] }>(await as(manager.cookie).get(`/api/leads?${query}`))).items.map((row) => row.name).sort();
  const summary = async (cookie = manager.cookie) => data<Record<string, number>>(await as(cookie).get("/api/leads/summary"));

  beforeEach(async () => {
    const today = vnToday();
    await create(staffA.cookie, lead({ name: "Hôm nay", phone: "0900000001", startDate: today }));
    await create(staffA.cookie, lead({ name: "Hôm qua", phone: "0900000002", startDate: addDays(today, -1) }));
    await create(staffA.cookie, lead({ name: "Hai ngày", phone: "0900000003", startDate: addDays(today, -2) }));
    await create(staffB.cookie, lead({ name: "Năm ngày", phone: "0900000004", startDate: addDays(today, -5) }));
    await create(staffA.cookie, lead({ name: "Chưa gọi", phone: "0900000005", startDate: null }));
    const closed = await create(staffA.cookie, lead({ name: "Đã đóng", phone: "0900000006", startDate: addDays(today, -9) }));
    expect((await as(manager.cookie).send(`/api/leads/${closed.id}/lost`, "POST", { reason: "Chê giá" })).status).toBe(200);
  });

  it("flags caring leads called at least the configured days ago (default 2)", async () => {
    expect(await names("overdue=1")).toEqual(["Hai ngày", "Năm ngày"]);
    expect((await summary()).overdue).toBe(2);
    // Nhân viên chỉ đếm khách trong phạm vi của mình.
    expect((await summary(staffA.cookie)).overdue).toBe(1);
  });

  it("follows the number of days in settings", async () => {
    const settings = { companyName: "Công ty", appName: "App", vatRate: 8, vatDefault: false };
    expect((await as(admin).send("/api/settings", "PUT", { ...settings, leadFollowUpDays: 1 })).status).toBe(200);
    expect(await names("overdue=1")).toEqual(["Hai ngày", "Hôm qua", "Năm ngày"]);
    expect((await as(admin).send("/api/settings", "PUT", { ...settings, leadFollowUpDays: 5 })).status).toBe(200);
    expect(await names("overdue=1")).toEqual(["Năm ngày"]);
    expect((await summary()).overdue).toBe(1);
  });
});

describe("leads: updating the note restarts care", () => {
  type Row = { status: string; startDate: string | null; note: string | null };
  const put = async (id: number, body: object) => {
    const response = await as(admin).send(`/api/leads/${id}`, "PUT", body);
    expect(response.status).toBe(200);
    return data<Row>(response);
  };
  const old = addDays(vnToday(), -10);

  it("moves the start date to today when the note changes", async () => {
    const row = await create(admin, lead({ startDate: old }));
    expect(await put(row.id, lead({ startDate: old, note: "Đã gọi lại, hẹn tuần sau" }))).toMatchObject({ startDate: vnToday(), status: "caring" });
  });

  it("starts care for a lead not contacted yet", async () => {
    const row = await create(admin, lead({ startDate: null }));
    expect(row.status).toBe("new");
    expect(await put(row.id, lead({ startDate: null, note: "Đã nhắn Zalo" }))).toMatchObject({ startDate: vnToday(), status: "caring" });
  });

  it("keeps the date when the note is unchanged or cleared, or the date is set in the same save", async () => {
    const row = await create(admin, lead({ startDate: old }));
    expect((await put(row.id, lead({ startDate: old, address: "Cầu Giấy" }))).startDate).toBe(old);
    expect((await put(row.id, lead({ startDate: old, note: "" }))).startDate).toBe(old);
    const picked = addDays(vnToday(), -3);
    expect((await put(row.id, lead({ startDate: picked, note: "Ghi chú mới" }))).startDate).toBe(picked);
  });

  it("does not touch lost leads", async () => {
    const row = await create(admin, lead({ startDate: old }));
    expect((await as(admin).send(`/api/leads/${row.id}/lost`, "POST", { reason: "Chê giá" })).status).toBe(200);
    expect(await put(row.id, lead({ startDate: old, note: "Gọi lại vẫn chê" }))).toMatchObject({ startDate: old, status: "lost" });
  });
});

describe("leads: created-date filter", () => {
  it("counts leads entered in a Vietnam-time date range", async () => {
    const setCreated = (id: number, at: string) => testEnv.DB.prepare("UPDATE leads SET created_at = ? WHERE id = ?").bind(at, id).run();
    const endOfMonth = await create(admin, lead({ phone: "0912 000 001" }));
    const earlyNextDay = await create(admin, lead({ phone: "0912 000 002" }));
    const lastMonth = await create(admin, lead({ phone: "0912 000 003" }));
    // 2026-12-31 23:30 giờ VN = 16:30Z; 2027-01-01 06:30 giờ VN = 2026-12-31 23:30Z.
    await setCreated(endOfMonth.id, "2026-12-31T16:30:00.000Z");
    await setCreated(earlyNextDay.id, "2026-12-31T23:30:00.000Z");
    await setCreated(lastMonth.id, "2026-11-30T10:00:00.000Z");

    const ids = async (query: string) =>
      (await data<{ items: { id: number }[]; pagination: { total: number } }>(await as(admin).get(`/api/leads?${query}`)));
    const december = await ids("createdFrom=2026-12-01&createdTo=2026-12-31");
    expect(december.pagination.total).toBe(1);
    expect(december.items.map((row) => row.id)).toEqual([endOfMonth.id]);
    const january = await ids("createdFrom=2027-01-01");
    expect(january.items.map((row) => row.id)).toEqual([earlyNextDay.id]);
    expect((await as(admin).get("/api/leads?createdFrom=31-12-2026")).status).toBe(422);
  });
});
