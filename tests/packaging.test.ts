import { beforeEach, describe, expect, it } from "vitest";
import { addDays, vnToday } from "../src/shared/format";
import { api, createAdmin, loginAsAdmin, sessionCookie } from "./helpers";

const PASSWORD = "mat-khau-bao-bi-01";
let admin = "";
let staff = "";

const as = (cookie: string) => ({
  get: (path: string) => api(path, { cookie }),
  send: (path: string, method: string, body?: unknown) => api(path, { method, body, cookie }),
});
const data = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
const fieldsOf = async (response: Response) => ((await response.json()) as { error: { fields?: Record<string, string> } }).error.fields ?? {};

type Item = { id: number; code: string; quantity: number; unitCost: number | null; stockStatus: string; productCount: number };
const box = (extra: object = {}) => ({ name: "Hộp giấy bóng đèn 9W", unit: "Hộp", unitCost: 1500, supplier: "Bao bì Minh Long", minStock: 100, ...extra });
const createItem = async (body: object = box()) => {
  const response = await as(admin).send("/api/packaging", "POST", body);
  expect(response.status).toBe(201);
  return data<Item>(response);
};
const move = (id: number, body: object, cookie = admin) =>
  as(cookie).send(`/api/packaging/${id}/movements`, "POST", { movementDate: vnToday(), ...body });

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
  const employee = await data<{ id: number }>(await as(admin).send("/api/employees", "POST", { fullName: "Nhân viên kho", status: "active" }));
  expect((await as(admin).send("/api/users", "POST", { username: "nv.kho", displayName: "NV kho", password: PASSWORD, role: "employee", employeeId: employee.id })).status).toBe(201);
  staff = sessionCookie(await api("/api/auth/login", { body: { username: "nv.kho", password: PASSWORD } }));
});

describe("packaging items", () => {
  it("creates items with generated codes, validates and rejects duplicate codes", async () => {
    const item = await createItem();
    expect(item).toMatchObject({ code: expect.stringMatching(/^BB\d{4}$/), quantity: 0, unitCost: 1500, stockStatus: "out_of_stock", productCount: 0 });
    const dup = await as(admin).send("/api/packaging", "POST", box({ code: item.code }));
    expect(dup.status).toBe(409);
    const bad = await as(admin).send("/api/packaging", "POST", { name: "", unit: "Hộp", unitCost: -1 });
    expect(Object.keys(await fieldsOf(bad)).sort()).toEqual(["name", "unitCost"]);
  });

  it("imports, uses and counts stock in one ledger, never below zero", async () => {
    const item = await createItem();
    expect((await move(item.id, { type: "import", quantity: 500, unitCost: 1700 })).status).toBe(201);
    let current = await data<Item>(await as(admin).get(`/api/packaging/${item.id}`));
    // Nhập có đơn giá thì cập nhật đơn giá hiện tại.
    expect(current).toMatchObject({ quantity: 500, unitCost: 1700, stockStatus: "in_stock" });

    expect((await move(item.id, { type: "export", quantity: 420 })).status).toBe(201);
    expect((await data<Item>(await as(admin).get(`/api/packaging/${item.id}`))).stockStatus).toBe("low_stock");

    const tooMany = await move(item.id, { type: "export", quantity: 81 });
    expect(tooMany.status).toBe(422);
    expect(await fieldsOf(tooMany)).toHaveProperty("quantity");

    expect((await move(item.id, { type: "adjust", quantity: 75, note: "Kiểm kê cuối tháng" })).status).toBe(201);
    expect((await move(item.id, { type: "adjust", quantity: 75 })).status).toBe(422);
    expect((await move(item.id, { type: "import", quantity: 0 })).status).toBe(422);
    expect((await move(item.id, { type: "import", quantity: 1, movementDate: addDays(vnToday(), 1) })).status).toBe(422);

    current = await data<Item>(await as(admin).get(`/api/packaging/${item.id}`));
    expect(current.quantity).toBe(75);
    const history = await data<{ items: { type: string; quantityDelta: number; balanceAfter: number }[] }>(
      await as(admin).get(`/api/packaging/${item.id}/movements`),
    );
    expect(history.items.map((m) => [m.type, m.quantityDelta, m.balanceAfter])).toEqual([
      ["adjust", -5, 75],
      ["export", -420, 80],
      ["import", 500, 500],
    ]);
  });

  it("filters by stock status and search", async () => {
    const a = await createItem(box({ name: "Thùng carton 5 lớp", minStock: 10 }));
    await createItem(box({ name: "Tem bảo hành" }));
    await move(a.id, { type: "import", quantity: 50 });
    const names = async (query: string) =>
      (await data<{ items: { name: string }[] }>(await as(admin).get(`/api/packaging?${query}`))).items.map((i) => i.name);
    expect(await names("stockStatus=in_stock")).toEqual(["Thùng carton 5 lớp"]);
    expect(await names("stockStatus=out_of_stock")).toEqual(["Tem bảo hành"]);
    expect(await names("search=carton")).toEqual(["Thùng carton 5 lớp"]);
  });
});

describe("product packaging (định mức)", () => {
  let productId = 0;
  beforeEach(async () => {
    const category = await data<{ id: number }>(await as(admin).send("/api/product-categories", "POST", { name: "Đèn LED" }));
    const product = await as(admin).send("/api/products", "POST", {
      name: "Bóng LED 9W", categoryId: category.id, unit: "Cái", costPrice: 30000, salePrice: 49000, minStock: 0, status: "active",
    });
    productId = (await data<{ id: number }>(product)).id;
  });

  it("stores the packaging per unit and its cost, and blocks deleting used items", async () => {
    const boxItem = await createItem();
    const tape = await createItem(box({ name: "Băng keo", unit: "Mét", unitCost: 300 }));
    const saved = await as(admin).send(`/api/products/${productId}/packaging`, "PUT", {
      lines: [{ itemId: boxItem.id, quantity: 1 }, { itemId: tape.id, quantity: 0.5 }],
    });
    expect(saved.status).toBe(200);
    expect(await data(saved)).toMatchObject({ totalCost: 1650, lines: [{ name: "Băng keo", cost: 150 }, { name: "Hộp giấy bóng đèn 9W", cost: 1500 }] });

    const dupe = await as(admin).send(`/api/products/${productId}/packaging`, "PUT", { lines: [{ itemId: tape.id, quantity: 1 }, { itemId: tape.id, quantity: 2 }] });
    expect(dupe.status).toBe(422);
    expect((await as(admin).send(`/api/products/${productId}/packaging`, "PUT", { lines: [{ itemId: 9999, quantity: 1 }] })).status).toBe(422);
    expect((await as(admin).send(`/api/products/${productId}/packaging`, "PUT", { lines: [{ itemId: tape.id, quantity: 0.125 }] })).status).toBe(422);

    const detail = await data<{ products: { name: string; quantity: number }[]; productCount: number }>(await as(admin).get(`/api/packaging/${tape.id}`));
    expect(detail).toMatchObject({ productCount: 1, products: [{ name: "Bóng LED 9W", quantity: 0.5 }] });

    const inUse = await as(admin).send(`/api/packaging/${tape.id}`, "DELETE");
    expect(inUse.status).toBe(409);
    expect(await inUse.json()).toMatchObject({ error: { code: "PACKAGING_IN_USE" } });

    // Bỏ định mức thì xoá được (chưa có lịch sử nhập / xuất); có lịch sử thì không.
    expect((await as(admin).send(`/api/products/${productId}/packaging`, "PUT", { lines: [] })).status).toBe(200);
    expect((await as(admin).send(`/api/packaging/${tape.id}`, "DELETE")).status).toBe(200);
    await move(boxItem.id, { type: "import", quantity: 10 });
    const used = await as(admin).send(`/api/packaging/${boxItem.id}`, "DELETE");
    expect(await used.json()).toMatchObject({ error: { code: "PACKAGING_HAS_HISTORY" } });

    // Xoá sản phẩm thì định mức đi theo.
    await as(admin).send(`/api/products/${productId}/packaging`, "PUT", { lines: [{ itemId: boxItem.id, quantity: 2 }] });
    expect((await as(admin).send(`/api/products/${productId}`, "DELETE")).status).toBe(200);
    expect((await data<{ productCount: number }>(await as(admin).get(`/api/packaging/${boxItem.id}`))).productCount).toBe(0);
  });

  it("lets employees view packaging without costs, but not change anything", async () => {
    const item = await createItem();
    await move(item.id, { type: "import", quantity: 10, unitCost: 1600 });
    await as(admin).send(`/api/products/${productId}/packaging`, "PUT", { lines: [{ itemId: item.id, quantity: 1 }] });

    const list = await data<{ items: Item[] }>(await as(staff).get("/api/packaging"));
    expect(list.items[0]).toMatchObject({ quantity: 10, unitCost: null });
    const history = await data<{ items: { unitCost: number | null }[] }>(await as(staff).get(`/api/packaging/${item.id}/movements`));
    expect(history.items[0]!.unitCost).toBeNull();
    expect(await data(await as(staff).get(`/api/products/${productId}/packaging`))).toMatchObject({ totalCost: null, lines: [{ unitCost: null, cost: null }] });

    expect((await as(staff).send("/api/packaging", "POST", box())).status).toBe(403);
    expect((await move(item.id, { type: "export", quantity: 1 }, staff)).status).toBe(403);
    expect((await as(staff).send(`/api/products/${productId}/packaging`, "PUT", { lines: [] })).status).toBe(403);
  });
});
