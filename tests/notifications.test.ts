import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { addDays, vnToday } from "../src/shared/format";
import type { AppNotification } from "../src/shared/types";
import { api, createAdmin, loginAsAdmin, sessionCookie } from "./helpers";

const PASSWORD = "mat-khau-thong-bao-01";
const today = vnToday();
let admin = "";

type Account = { id: number; cookie: string };
async function account(username: string, role: "manager" | "employee"): Promise<Account> {
  const created = await api("/api/users", {
    body: { username, displayName: username, password: PASSWORD, role },
    cookie: admin,
  });
  expect(created.status, username).toBe(201);
  const { id } = ((await created.json()) as { data: { id: number } }).data;
  const login = await api("/api/auth/login", { body: { username, password: PASSWORD } });
  return { id, cookie: sessionCookie(login) };
}

async function notifications(cookie: string) {
  const response = await api("/api/notifications", { cookie });
  expect(response.status).toBe(200);
  const items = ((await response.json()) as { data: AppNotification[] }).data;
  return Object.fromEntries(items.map((item) => [item.id, item.count]));
}

const insertTask = (assigneeId: number, assignerId: number, dueDate: string, status = "open", extra = "") =>
  env.DB.prepare(
    `INSERT INTO tasks (title, assignee_id, assigner_id, status, due_date${extra ? ", cancel_requested_at" : ""})
     VALUES ('Việc', ?, ?, ?, ?${extra ? ", ?" : ""})`,
  )
    .bind(assigneeId, assignerId, status, dueDate, ...(extra ? [extra] : []))
    .run();

let manager: Account;
let member: Account;
let outsider: Account;

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
  manager = await account("ql.thong-bao", "manager");
  member = await account("nv.trong-nhom", "employee");
  outsider = await account("nv.ngoai-nhom", "employee");
  const team = await api("/api/teams", { body: { name: "Bán hàng", managerId: manager.id, memberIds: [member.id] }, cookie: admin });
  expect(team.status).toBe(201);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO product_categories (id, code, name) VALUES (1, 'DM1', 'Đèn')"),
    env.DB.prepare(`INSERT INTO products (id, sku, name, category_id, unit, cost_price, sale_price, min_stock, status)
      VALUES (1, 'A', 'Hết', 1, 'Cái', 1, 2, 5, 'active'), (2, 'B', 'Ngừng', 1, 'Cái', 1, 2, 5, 'discontinued')`),
  ]);
});

describe("notifications by role", () => {
  it("returns nothing to act on for a fresh account except the admin's stock alert", async () => {
    expect(await notifications(outsider.cookie)).toEqual({});
    // Sản phẩm đang kinh doanh tồn 0 là cảnh báo; sản phẩm ngừng kinh doanh thì không.
    expect(await notifications(admin)).toEqual({ "stock-out": 1 });
  });

  it("tells an employee about their own tasks and leads only", async () => {
    await insertTask(member.id, manager.id, addDays(today, -2));
    await insertTask(member.id, manager.id, today, "in_progress");
    await insertTask(member.id, manager.id, addDays(today, -5), "done");
    await insertTask(outsider.id, 1, addDays(today, -1));
    const lead = await api("/api/leads", { body: { name: "Khách A", phone: "0912345678", potential: "high", tier: "normal" }, cookie: member.cookie });
    expect(lead.status).toBe(201);

    expect(await notifications(member.cookie)).toEqual({
      "my-tasks-overdue": 1,
      "my-tasks-due-today": 1,
      "my-tasks-not-started": 1,
      "leads-new": 1,
    });
    // Nhân viên không thấy cảnh báo tồn kho hay việc của người khác.
    expect(await notifications(outsider.cookie)).toEqual({ "my-tasks-overdue": 1, "my-tasks-not-started": 1 });
  });

  it("tells a manager about their team, but not other teams", async () => {
    await insertTask(member.id, manager.id, addDays(today, 3), "review");
    await insertTask(member.id, 1, addDays(today, -1), "in_progress");
    await insertTask(member.id, manager.id, addDays(today, 3), "in_progress", new Date().toISOString());
    await insertTask(outsider.id, 1, addDays(today, -1), "review");

    expect(await notifications(manager.cookie)).toEqual({
      "team-tasks-review": 1,
      "team-tasks-overdue": 1,
      "team-tasks-cancel": 1,
      "stock-out": 1,
    });
    const all = await notifications(admin);
    expect(all).toMatchObject({ "team-tasks-review": 2, "team-tasks-overdue": 2, "team-tasks-cancel": 1 });
  });

  it("requires a session", async () => {
    expect((await api("/api/notifications")).status).toBe(401);
  });
});
