import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { addDays, vnToday } from "../src/shared/format";
import type { PersonalDashboard } from "../src/shared/types";
import { api, createAdmin, loginAsAdmin, sessionCookie } from "./helpers";

const PASSWORD = "mat-khau-nhan-vien-01";
const today = vnToday();
const range = `?from=${addDays(today, -29)}&to=${today}`;
let admin = "";

const send = (cookie: string, path: string, body?: unknown, method?: string) => api(path, { cookie, body, method });
const data = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
async function created<T = { id: number }>(cookie: string, path: string, body: unknown) {
  const response = await send(cookie, path, body);
  expect(response.status, path).toBe(201);
  return data<T>(response);
}
async function employeeAccount(username: string, fullName: string) {
  const staff = await created(admin, "/api/employees", { fullName, status: "active" });
  const user = await created(admin, "/api/users", { username, displayName: fullName, password: PASSWORD, role: "employee", employeeId: staff.id });
  const login = await api("/api/auth/login", { body: { username, password: PASSWORD } });
  return { employeeId: staff.id, userId: user.id, cookie: sessionCookie(login) };
}
const dashboard = async (cookie: string) => {
  const response = await api(`/api/me/dashboard${range}`, { cookie });
  expect(response.status).toBe(200);
  return data<PersonalDashboard>(response);
};

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO product_categories (id, code, name) VALUES (1, 'DM1', 'Chung')"),
    env.DB.prepare("INSERT INTO products (id, sku, name, category_id, unit, cost_price, sale_price) VALUES (1, 'SP1', 'Bóng đèn', 1, 'Cái', 10000, 20000)"),
  ]);
  await created(admin, "/api/inventory/import", { transactionDate: today, confirm: true, lines: [{ productId: 1, quantity: 50, unitPrice: 10000 }] });
});

describe("personal dashboard (Tổng quan của tôi)", () => {
  it("shows each account only its own tasks, customers, leads, exports and sales", async () => {
    const a = await employeeAccount("nv.a", "Nhân viên A");
    const b = await employeeAccount("nv.b", "Nhân viên B");

    // Khách A chăm sóc: Admin xuất bán 2 cái (doanh số của A), A tự lập 1 phiếu nháp.
    const mine = await created(admin, "/api/customers", { name: "Đại lý của A", type: "business", tier: "basic", careEmployeeId: a.employeeId });
    await created(admin, "/api/inventory/export", { transactionDate: today, customerId: mine.id, confirm: true, lines: [{ productId: 1, quantity: 2 }] });
    const draft = await created<{ code: string }>(a.cookie, "/api/inventory/export", { transactionDate: today, customerId: mine.id, confirm: false, lines: [{ productId: 1, quantity: 1 }] });

    // Việc: 1 quá hạn và 1 còn hạn giao cho A, 1 giao cho B.
    await created(admin, "/api/tasks", { title: "Việc quá hạn", assigneeId: a.userId, priority: "high", dueDate: addDays(today, -2) });
    await created(admin, "/api/tasks", { title: "Việc sắp tới", assigneeId: a.userId, priority: "low", dueDate: addDays(today, 3) });
    await created(admin, "/api/tasks", { title: "Việc của B", assigneeId: b.userId, priority: "low", dueDate: addDays(today, 3) });

    // Khách tiềm năng A nhập, bắt đầu chăm sóc từ lâu nên đã quá hạn.
    await created(a.cookie, "/api/leads", { name: "Anh Tuấn", phone: "0912345678", potential: "high", startDate: addDays(today, -20), tier: "normal", source: "facebook" });

    const forA = await dashboard(a.cookie);
    expect(forA.sales).toMatchObject({ revenue: 40000, documents: 1 });
    expect(forA.sales!.series.reduce((sum, point) => sum + point.revenue, 0)).toBe(40000);
    expect(forA.customers).toEqual({ total: 1, newInRange: 1 });
    expect(forA.exports).toEqual({ drafts: 1, confirmedInRange: 0 });
    expect(forA.recentExports.map((row) => row.code)).toEqual([draft.code]);
    expect(forA.tasks).toMatchObject({ open: 2, overdue: 1 });
    expect(forA.upcomingTasks.map((task) => task.title)).toEqual(["Việc quá hạn", "Việc sắp tới"]);
    expect(forA.leads).toMatchObject({ caring: 1, overdue: 1 });
    expect(forA.overdueLeads.map((lead) => lead.name)).toEqual(["Anh Tuấn"]);

    const forB = await dashboard(b.cookie);
    expect(forB.sales).toMatchObject({ revenue: 0, documents: 0 });
    expect(forB.customers.total).toBe(0);
    expect(forB.exports.drafts).toBe(0);
    expect(forB.tasks.open).toBe(1);
    expect(forB.leads.caring).toBe(0);
  });

  it("has no sales for an account without an employee profile, and is open to every role", async () => {
    const forAdmin = await dashboard(admin);
    expect(forAdmin.sales).toBeNull();
    // Admin lập phiếu nhập trong beforeEach, nhưng đó không phải phiếu xuất.
    expect(forAdmin.exports).toEqual({ drafts: 0, confirmedInRange: 0 });

    await created(admin, "/api/users", { username: "ql.a", displayName: "Quản lý", password: PASSWORD, role: "manager" });
    const manager = sessionCookie(await api("/api/auth/login", { body: { username: "ql.a", password: PASSWORD } }));
    expect((await api(`/api/me/dashboard${range}`, { cookie: manager })).status).toBe(200);
    expect((await api(`/api/me/dashboard${range}`)).status).toBe(401);
  });
});
