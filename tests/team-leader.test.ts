import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { vnToday } from "../src/shared/format";
import { api, createAdmin, loginAsAdmin, sessionCookie } from "./helpers";
import { readXlsx } from "./xlsx-reader";

/**
 * Trưởng nhóm (Quản lý): xem hồ sơ Nhân viên của mình + thành viên nhóm (không lương, không sửa),
 * toàn quyền Khách hàng của thành viên, xuất kho cho khách / thành viên trong nhóm.
 */
const PASSWORD = "mat-khau-truong-nhom-01";
type Page<T> = { items: T[]; pagination: { total: number } };
type Account = { userId: number; employeeId: number; cookie: string };

let admin = "";
const as = (cookie: string) => ({
  get: (path: string) => api(path, { cookie }),
  send: (path: string, method: string, body?: unknown) => api(path, { method, body, cookie }),
});
const data = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
const fieldsOf = async (response: Response) => ((await response.json()) as { error: { fields?: Record<string, string> } }).error.fields ?? {};

/** Hồ sơ nhân viên (có lương) + tài khoản gắn với hồ sơ đó. */
async function account(username: string, role: "manager" | "employee"): Promise<Account> {
  const staff = await data<{ id: number }>(
    await as(admin).send("/api/employees", "POST", { fullName: username, status: "active", baseSalary: 9_000_000 }),
  );
  const created = await as(admin).send("/api/users", "POST", { username, displayName: username, password: PASSWORD, role, employeeId: staff.id });
  expect(created.status, username).toBe(201);
  const login = await api("/api/auth/login", { body: { username, password: PASSWORD } });
  expect(login.status).toBe(200);
  return { userId: (await data<{ id: number }>(created)).id, employeeId: staff.id, cookie: sessionCookie(login) };
}

const createCustomer = async (cookie: string, name: string, extra: object = {}) => {
  const response = await as(cookie).send("/api/customers", "POST", { name, type: "business", ...extra });
  expect(response.status, name).toBe(201);
  return data<{ id: number; careEmployeeId: number | null }>(response);
};
const names = async (cookie: string, path: string, key: string) =>
  (await data<Page<Record<string, string>>>(await as(cookie).get(path))).items.map((row) => row[key]).sort();

let leader: Account;
let member: Account;
let outsider: Account;

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
  leader = await account("ql.truong-nhom", "manager");
  member = await account("nv.trong-nhom", "employee");
  outsider = await account("nv.ngoai-nhom", "employee");
  const team = await as(admin).send("/api/teams", "POST", { name: "Bán hàng", managerId: leader.userId, memberIds: [member.userId] });
  expect(team.status).toBe(201);
});

describe("employee profiles for team leaders", () => {
  it("lists only the leader and their members, without salary", async () => {
    const list = await data<Page<{ id: number; baseSalary: number | null }>>(await as(leader.cookie).get("/api/employees?pageSize=100"));
    expect(list.items.map((row) => row.id).sort()).toEqual([leader.employeeId, member.employeeId].sort());
    expect(list.items.every((row) => row.baseSalary === null)).toBe(true);

    const detail = await data<{ baseSalary: number | null }>(await as(leader.cookie).get(`/api/employees/${member.employeeId}`));
    expect(detail.baseSalary).toBeNull();
    expect((await as(leader.cookie).get(`/api/employees/${outsider.employeeId}`)).status).toBe(404);

    // Admin vẫn thấy tất cả, kèm lương.
    const all = await data<Page<{ baseSalary: number | null }>>(await as(admin).get("/api/employees?pageSize=100"));
    expect(all.items).toHaveLength(3);
    expect(all.items.every((row) => row.baseSalary === 9_000_000)).toBe(true);
  });

  it("exports the same scope without the salary column, in Nhân viên and Báo cáo", async () => {
    for (const path of ["/api/employees/export", "/api/reports/employees/export"]) {
      const sheet = await readXlsx(await as(leader.cookie).get(path));
      expect(sheet.dataRows, path).toHaveLength(2);
      expect(sheet.headers.some((header) => header.startsWith("Lương")), path).toBe(false);
    }
    expect((await readXlsx(await as(admin).get("/api/employees/export"))).headers).toContain("Lương cơ bản (VND)");
  });

  it("does not let a leader add, edit or delete profiles", async () => {
    const body = { fullName: "Đổi tên", status: "active" };
    expect((await as(leader.cookie).send("/api/employees", "POST", body)).status).toBe(403);
    expect((await as(leader.cookie).send(`/api/employees/${member.employeeId}`, "PUT", body)).status).toBe(403);
    expect((await as(leader.cookie).send(`/api/employees/${member.employeeId}`, "DELETE")).status).toBe(403);
  });

  it("gives a manager who leads no team only their own profile", async () => {
    const lone = await account("ql.chua-co-nhom", "manager");
    expect(await names(lone.cookie, "/api/employees", "fullName")).toEqual(["ql.chua-co-nhom"]);
  });

  it("keeps employees out of the module", async () => {
    expect((await as(member.cookie).get("/api/employees")).status).toBe(403);
  });
});

describe("customers of team members", () => {
  it("sees, edits and deletes customers cared for or created by members", async () => {
    await createCustomer(admin, "Khách giao cho thành viên", { careEmployeeId: member.employeeId });
    const created = await createCustomer(member.cookie, "Khách thành viên tự tạo");
    const foreign = await createCustomer(admin, "Khách ngoài nhóm", { careEmployeeId: outsider.employeeId });
    await createCustomer(admin, "Khách chưa giao");

    expect(await names(leader.cookie, "/api/customers", "name")).toEqual(["Khách giao cho thành viên", "Khách thành viên tự tạo"]);
    expect((await as(leader.cookie).get(`/api/customers/${foreign.id}`)).status).toBe(404);

    const edited = await as(leader.cookie).send(`/api/customers/${created.id}`, "PUT", { name: "Đã sửa", type: "business", careEmployeeId: member.employeeId });
    expect(edited.status).toBe(200);
    expect((await as(leader.cookie).send(`/api/customers/${created.id}/notes`, "POST", { content: "Đã gọi" })).status).toBe(201);
    expect((await as(leader.cookie).send(`/api/customers/${created.id}`, "DELETE")).status).toBe(200);
    // Thành viên vẫn chỉ thấy khách của mình.
    expect(await names(member.cookie, "/api/customers", "name")).toEqual(["Khách giao cho thành viên"]);
  });

  it("assigns care only to the leader or members", async () => {
    const own = await createCustomer(leader.cookie, "Khách giao thành viên", { careEmployeeId: member.employeeId });
    expect(own.careEmployeeId).toBe(member.employeeId);
    expect(await names(member.cookie, "/api/customers", "name")).toEqual(["Khách giao thành viên"]);

    const outside = await as(leader.cookie).send("/api/customers", "POST", { name: "X", type: "business", careEmployeeId: outsider.employeeId });
    expect(outside.status).toBe(422);
    expect(await fieldsOf(outside)).toHaveProperty("careEmployeeId");
    const moved = await as(leader.cookie).send(`/api/customers/${own.id}`, "PUT", { name: "X", type: "business", careEmployeeId: outsider.employeeId });
    expect(moved.status).toBe(422);
  });

  it("loses access once the member leaves the team", async () => {
    await createCustomer(admin, "Khách của thành viên", { careEmployeeId: member.employeeId });
    const [team] = await data<{ id: number }[]>(await as(leader.cookie).get("/api/teams"));
    expect((await as(leader.cookie).send(`/api/teams/${team!.id}/members`, "PUT", { memberIds: [] })).status).toBe(200);
    expect(await names(leader.cookie, "/api/customers", "name")).toEqual([]);
    expect(await names(leader.cookie, "/api/employees", "fullName")).toEqual(["ql.truong-nhom"]);
  });
});

describe("stock exports by team leaders", () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO product_categories (id, code, name) VALUES (1, 'DM1', 'Đèn')"),
      env.DB.prepare(`INSERT INTO products (id, sku, name, category_id, unit, cost_price, sale_price, min_stock)
        VALUES (1, 'DEN', 'Đèn LED', 1, 'Cái', 30000, 50000, 0)`),
    ]);
  });
  const exportTo = (recipient: object) =>
    as(leader.cookie).send("/api/inventory/export", "POST", {
      transactionDate: vnToday(),
      confirm: false,
      ...recipient,
      lines: [{ productId: 1, quantity: 1 }],
    });

  it("exports to members' customers and issues stock to members, not outsiders", async () => {
    const theirs = await createCustomer(member.cookie, "Khách thành viên");
    const foreign = await createCustomer(admin, "Khách ngoài nhóm", { careEmployeeId: outsider.employeeId });
    expect((await exportTo({ customerId: theirs.id })).status).toBe(201);
    expect((await exportTo({ employeeId: member.employeeId })).status).toBe(201);
    expect((await exportTo({ employeeId: leader.employeeId })).status).toBe(201);

    expect(await fieldsOf(await exportTo({ customerId: foreign.id }))).toHaveProperty("customerId");
    expect(await fieldsOf(await exportTo({ employeeId: outsider.employeeId }))).toHaveProperty("employeeId");
    // Nhân viên vẫn không cấp phát nội bộ được.
    const byMember = await as(member.cookie).send("/api/inventory/export", "POST", {
      transactionDate: vnToday(),
      confirm: false,
      employeeId: member.employeeId,
      lines: [{ productId: 1, quantity: 1 }],
    });
    expect(byMember.status).toBe(422);
  });
});
