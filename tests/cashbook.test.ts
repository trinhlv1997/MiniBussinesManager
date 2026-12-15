import { beforeEach, describe, expect, it } from "vitest";
import { addDays, vnToday } from "../src/shared/format";
import { api, createAdmin, loginAsAdmin, sessionCookie } from "./helpers";

let admin = "";
const as = (cookie: string) => ({
  get: (path: string) => api(path, { cookie }),
  send: (path: string, method: string, body?: unknown) => api(path, { method, body, cookie }),
});
const data = async <T>(response: Response) => ((await response.json()) as { data: T }).data;

type Category = { id: number; type: string; name: string; entryCount: number };
type Summary = { income: number; expense: number; balance: number; byCategory: { name: string; type: string; total: number; count: number }[] };

const categories = async () => data<Category[]>(await as(admin).get("/api/cashbook/categories"));
const categoryId = async (name: string) => (await categories()).find((c) => c.name === name)!.id;
const record = async (body: object) => {
  const response = await as(admin).send("/api/cashbook/entries", "POST", { entryDate: vnToday(), ...body });
  expect(response.status).toBe(201);
  return data<{ id: number; type: string; categoryName: string }>(response);
};

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
});

describe("cashbook (Thu - Chi)", () => {
  it("ships default categories and records entries typed by their category", async () => {
    const names = (await categories()).map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["Tiền điện", "Tiền nước", "Tiền mạng", "Thu khác"]));

    const power = await record({ categoryId: await categoryId("Tiền điện"), amount: 1_250_000, paymentMethod: "bank", note: "Hoá đơn EVN tháng 11" });
    expect(power).toMatchObject({ type: "expense", categoryName: "Tiền điện" });
    await record({ categoryId: await categoryId("Tiền nước"), amount: 180_000 });
    await record({ categoryId: await categoryId("Thu khác"), amount: 500_000, entryDate: addDays(vnToday(), -40) });

    const bad = await as(admin).send("/api/cashbook/entries", "POST", { categoryId: 9999, amount: 0, entryDate: "2026-02-30" });
    expect(bad.status).toBe(422);
    expect(Object.keys(((await bad.json()) as { error: { fields: object } }).error.fields).sort()).toEqual(["amount", "entryDate"]);

    const list = await data<{ items: { categoryName: string }[]; pagination: { total: number } }>(await as(admin).get("/api/cashbook/entries?type=expense"));
    expect(list.pagination.total).toBe(2);
    const search = await data<{ items: { categoryName: string }[] }>(await as(admin).get("/api/cashbook/entries?search=evn"));
    expect(search.items.map((i) => i.categoryName)).toEqual(["Tiền điện"]);
  });

  it("sums income, expense and balance per period and category", async () => {
    const today = vnToday();
    await record({ categoryId: await categoryId("Tiền điện"), amount: 1_000_000 });
    await record({ categoryId: await categoryId("Tiền điện"), amount: 200_000 });
    await record({ categoryId: await categoryId("Tiền mạng"), amount: 300_000 });
    await record({ categoryId: await categoryId("Thu khác"), amount: 2_000_000 });
    await record({ categoryId: await categoryId("Tiền nước"), amount: 99_000, entryDate: addDays(today, -60) });

    const summary = await data<Summary>(await as(admin).get(`/api/cashbook/summary?from=${addDays(today, -7)}&to=${today}`));
    expect(summary).toMatchObject({ income: 2_000_000, expense: 1_500_000, balance: 500_000 });
    expect(summary.byCategory.map((c) => [c.name, c.total, c.count])).toEqual([
      ["Thu khác", 2_000_000, 1],
      ["Tiền điện", 1_200_000, 2],
      ["Tiền mạng", 300_000, 1],
    ]);
    expect((await data<Summary>(await as(admin).get("/api/cashbook/summary"))).expense).toBe(1_599_000);
    expect((await as(admin).get(`/api/cashbook/summary?from=${today}&to=${addDays(today, -1)}`)).status).toBe(422);
  });

  it("edits and deletes entries; categories keep their type and cannot be deleted while used", async () => {
    const entry = await record({ categoryId: await categoryId("Tiền điện"), amount: 100_000 });
    // Chuyển sang danh mục thu thì loại đổi theo.
    const moved = await as(admin).send(`/api/cashbook/entries/${entry.id}`, "PUT", { categoryId: await categoryId("Thu khác"), amount: 100_000, entryDate: vnToday() });
    expect(await data(moved)).toMatchObject({ type: "income", categoryName: "Thu khác" });

    const created = await as(admin).send("/api/cashbook/categories", "POST", { type: "expense", name: "Phí ngân hàng" });
    expect(created.status).toBe(201);
    const fee = await data<Category>(created);
    expect((await as(admin).send("/api/cashbook/categories", "POST", { type: "expense", name: "Phí ngân hàng" })).status).toBe(409);
    expect((await as(admin).send(`/api/cashbook/categories/${fee.id}`, "PUT", { type: "income", name: "Phí NH" })).status).toBe(422);
    expect(await data(await as(admin).send(`/api/cashbook/categories/${fee.id}`, "PUT", { type: "expense", name: "Phí NH" }))).toMatchObject({ name: "Phí NH" });

    const used = await as(admin).send(`/api/cashbook/categories/${await categoryId("Thu khác")}`, "DELETE");
    expect(used.status).toBe(409);
    expect((await as(admin).send(`/api/cashbook/categories/${fee.id}`, "DELETE")).status).toBe(200);

    expect((await as(admin).send(`/api/cashbook/entries/${entry.id}`, "DELETE")).status).toBe(200);
    expect((await as(admin).get(`/api/cashbook/entries/${entry.id}`)).status).toBe(404);
  });

  it("is only for admins", async () => {
    for (const role of ["manager", "employee"] as const) {
      const username = `tk.${role}`;
      await as(admin).send("/api/users", "POST", { username, displayName: role, password: "mat-khau-thu-chi", role });
      const cookie = sessionCookie(await api("/api/auth/login", { body: { username, password: "mat-khau-thu-chi" } }));
      expect((await as(cookie).get("/api/cashbook/entries")).status, role).toBe(403);
      expect((await as(cookie).get("/api/cashbook/summary")).status, role).toBe(403);
      expect((await as(cookie).send("/api/cashbook/categories", "POST", { type: "expense", name: "X" })).status, role).toBe(403);
    }
  });
});
