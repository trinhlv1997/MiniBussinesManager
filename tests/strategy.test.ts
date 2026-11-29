import { beforeEach, describe, expect, it } from "vitest";
import { api, createAdmin, loginAsAdmin, sessionCookie } from "./helpers";

const PASSWORD = "mat-khau-chien-luoc";
let admin = "";
let employee = "";
let manager = "";

const as = (cookie: string) => ({
  get: (path: string) => api(path, { cookie }),
  send: (path: string, method: string, body?: unknown) => api(path, { method, body, cookie }),
});
const data = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
type Tab = { id: number; name: string; hidden: boolean; goals: { id: number; current: number }[]; actions: { id: number; done: boolean; ownerName: string | null }[] };

async function login(username: string, role: "manager" | "employee") {
  await as(admin).send("/api/users", "POST", { username, displayName: username, password: PASSWORD, role });
  return sessionCookie(await api("/api/auth/login", { body: { username, password: PASSWORD } }));
}
const tab = (name: string, extra: object = {}) => ({ name, color: "blue", icon: "target", ...extra });
const create = async (body: object) => {
  const response = await as(admin).send("/api/strategies", "POST", body);
  expect(response.status).toBe(201);
  return data<Tab>(response);
};
const names = async (cookie: string) => (await data<Tab[]>(await as(cookie).get("/api/strategies"))).map((t) => t.name);

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
  employee = await login("nv.cl", "employee");
  manager = await login("ql.cl", "manager");
});

describe("strategy tabs", () => {
  it("lets everyone read but only admins write", async () => {
    const sale = await create(tab("Sale"));
    expect(await names(employee)).toEqual(["Sale"]);
    expect(await names(manager)).toEqual(["Sale"]);
    for (const cookie of [employee, manager]) {
      expect((await as(cookie).send("/api/strategies", "POST", tab("X"))).status).toBe(403);
      expect((await as(cookie).send(`/api/strategies/${sale.id}`, "PUT", tab("Đổi"))).status).toBe(403);
      expect((await as(cookie).send(`/api/strategies/${sale.id}`, "DELETE")).status).toBe(403);
      expect((await as(cookie).send(`/api/strategies/${sale.id}/goals`, "POST", { title: "Doanh số", target: 100 })).status).toBe(403);
      expect((await as(cookie).send("/api/strategies/order", "PUT", { ids: [sale.id] })).status).toBe(403);
    }
  });

  it("renames, hides (admins still see hidden tabs), reorders and deletes", async () => {
    const a = await create(tab("Sale"));
    const b = await create(tab("CSKH", { color: "emerald", icon: "heart-handshake" }));
    const c = await create(tab("Marketing"));
    expect(await names(admin)).toEqual(["Sale", "CSKH", "Marketing"]);

    const renamed = await data<Tab>(await as(admin).send(`/api/strategies/${b.id}`, "PUT", tab("Chăm sóc khách hàng", { hidden: true })));
    expect(renamed).toMatchObject({ name: "Chăm sóc khách hàng", hidden: true });
    expect(await names(employee)).toEqual(["Sale", "Marketing"]);
    expect(await names(admin)).toEqual(["Sale", "Chăm sóc khách hàng", "Marketing"]);

    const ordered = await data<Tab[]>(await as(admin).send("/api/strategies/order", "PUT", { ids: [c.id, a.id, b.id] }));
    expect(ordered.map((t) => t.name)).toEqual(["Marketing", "Sale", "Chăm sóc khách hàng"]);
    // Thiếu tab trong danh sách thứ tự thì từ chối (tránh mất tab khi hai người cùng sửa).
    expect((await as(admin).send("/api/strategies/order", "PUT", { ids: [c.id, a.id] })).status).toBe(422);

    await as(admin).send(`/api/strategies/${a.id}/goals`, "POST", { title: "Doanh số", unit: "triệu", target: 500, current: 120 });
    expect((await as(admin).send(`/api/strategies/${a.id}`, "DELETE")).status).toBe(200);
    expect(await names(admin)).toEqual(["Marketing", "Chăm sóc khách hàng"]);
  });

  it("validates names, colors and icons", async () => {
    const bad = await as(admin).send("/api/strategies", "POST", { name: "", color: "pink", icon: "rocket-ship" });
    expect(bad.status).toBe(422);
    expect(Object.keys(((await bad.json()) as { error: { fields: object } }).error.fields).sort()).toEqual(["color", "icon", "name"]);
  });
});

describe("goals and action plans", () => {
  it("adds, updates and deletes KPIs and actions inside a tab", async () => {
    const sale = await create(tab("Sale"));
    const staff = await data<{ id: number }>(await as(admin).send("/api/employees", "POST", { fullName: "Vũ Thị Mai", status: "active" }));

    let current = await data<Tab>(await as(admin).send(`/api/strategies/${sale.id}/goals`, "POST", { title: "Doanh số quý", unit: "triệu đồng", target: 500, current: 125.5 }));
    expect(current.goals).toEqual([{ id: expect.any(Number), title: "Doanh số quý", unit: "triệu đồng", target: 500, current: 125.5 }]);
    const goalId = current.goals[0]!.id;
    current = await data<Tab>(await as(admin).send(`/api/strategies/goals/${goalId}`, "PUT", { title: "Doanh số quý", unit: "triệu đồng", target: 500, current: 300 }));
    expect(current.goals[0]!.current).toBe(300);
    expect((await as(admin).send(`/api/strategies/${sale.id}/goals`, "POST", { title: "X", target: 0 })).status).toBe(422);

    current = await data<Tab>(await as(admin).send(`/api/strategies/${sale.id}/actions`, "POST", { title: "Gọi 20 đại lý mới", ownerEmployeeId: staff.id, dueDate: "2026-12-31" }));
    expect(current.actions[0]).toMatchObject({ title: "Gọi 20 đại lý mới", ownerName: "Vũ Thị Mai", done: false });
    const actionId = current.actions[0]!.id;
    current = await data<Tab>(await as(admin).send(`/api/strategies/actions/${actionId}`, "PUT", { title: "Gọi 20 đại lý mới", ownerEmployeeId: staff.id, dueDate: "2026-12-31", done: true }));
    expect(current.actions[0]!.done).toBe(true);

    // Nhân viên xem được nội dung nhưng không sửa.
    expect((await data<Tab[]>(await as(employee).get("/api/strategies")))[0]!.actions[0]!.done).toBe(true);
    expect((await as(employee).send(`/api/strategies/actions/${actionId}`, "PUT", { title: "x", done: false })).status).toBe(403);

    await as(admin).send(`/api/strategies/goals/${goalId}`, "DELETE");
    current = await data<Tab>(await as(admin).send(`/api/strategies/actions/${actionId}`, "DELETE"));
    expect(current).toMatchObject({ goals: [], actions: [] });
  });
});

describe("process table (steps)", () => {
  type Steps = { steps: { id: number; title: string; nppNote: string | null; optional: boolean }[] };
  const step = (title: string, extra: object = {}) => ({ title, description: "Việc cần làm", timing: "Trong 24 giờ", output: "Kết quả", ...extra });

  it("adds steps with per-customer-type notes, reorders, edits and deletes them (admin only)", async () => {
    const sale = await create(tab("Sale"));
    await as(admin).send(`/api/strategies/${sale.id}/steps`, "POST", step("Liên hệ"));
    await as(admin).send(`/api/strategies/${sale.id}/steps`, "POST", step("Gửi mẫu", { nppNote: "Miễn phí", dealerNote: "Giá đại lý", retailNote: "Giá khách lẻ" }));
    let current = await data<Steps>(await as(admin).send(`/api/strategies/${sale.id}/steps`, "POST", step("Liên hệ lại", { optional: true })));
    expect(current.steps.map((s) => s.title)).toEqual(["Liên hệ", "Gửi mẫu", "Liên hệ lại"]);
    expect(current.steps[1]).toMatchObject({ nppNote: "Miễn phí" });
    expect(current.steps[2]).toMatchObject({ optional: true, nppNote: null });

    const last = current.steps[2]!.id;
    current = await data<Steps>(await as(admin).send(`/api/strategies/steps/${last}/move`, "POST", { direction: "up" }));
    expect(current.steps.map((s) => s.title)).toEqual(["Liên hệ", "Liên hệ lại", "Gửi mẫu"]);
    current = await data<Steps>(await as(admin).send(`/api/strategies/steps/${current.steps[0]!.id}/move`, "POST", { direction: "up" }));
    expect(current.steps[0]!.title).toBe("Liên hệ");

    expect((await as(employee).get("/api/strategies")).status).toBe(200);
    expect((await as(employee).send(`/api/strategies/${sale.id}/steps`, "POST", step("X"))).status).toBe(403);
    expect((await as(manager).send(`/api/strategies/steps/${last}/move`, "POST", { direction: "down" })).status).toBe(403);
    expect((await as(admin).send(`/api/strategies/${sale.id}/steps`, "POST", step(""))).status).toBe(422);

    current = await data<Steps>(await as(admin).send(`/api/strategies/steps/${last}`, "PUT", step("Liên hệ lại để chốt", { optional: true })));
    expect(current.steps.find((s) => s.id === last)!.title).toBe("Liên hệ lại để chốt");
    current = await data<Steps>(await as(admin).send(`/api/strategies/steps/${last}`, "DELETE"));
    expect(current.steps).toHaveLength(2);
  });
});
