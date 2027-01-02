import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { PriceChange, PricingMatrix, PricingProduct, QuoteResponse } from "../src/shared/types";
import { api, createAdmin, loginAsAdmin, sessionCookie } from "./helpers";
import { SAMPLE } from "./pricing-sample";
import { unzipStored } from "./xlsx-reader";

const PASSWORD = "mat-khau-nhan-vien-01";
type Page<T> = { items: T[]; pagination: { total: number } };

let admin = "";
let staff = "";
let manager = "";
const ids: Record<string, number> = {};

const data = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
const send = (cookie: string, path: string, body?: unknown, method?: string) => api(path, { cookie, body, method });

/** Bỏ tên mẫu, còn lại đúng phần thân gửi lên API. */
// Giá đại lý nhập tay; mẫu thử dùng 55% giá niêm yết để giữ nguyên các số kỳ vọng.
const bodyOf = ({ model, ...body }: (typeof SAMPLE)[number]) => (void model, { ...body, dealerPrice: Math.round(body.salePrice * 0.55) });

/** Giá vốn / lợi nhuận không được xuất hiện ở bất kỳ đâu trong phản hồi cho Nhân viên. */
const COST_KEYS = /"(costs|baseCost|bulbCost|boxCost|cartonCost|profit|margin|totalProfit|totalMargin|breakEvenDiscount|costPrice)"/;

/** Tải file Excel bảng giá và lấy phần sheet / workbook (XML). */
async function sheetOf(cookie: string, query: string) {
  const response = await send(cookie, `/api/pricing/export${query}`);
  expect(response.status, query).toBe(200);
  expect(response.headers.get("content-type")).toContain("spreadsheetml");
  const files = unzipStored(new Uint8Array(await response.arrayBuffer()));
  return { sheet: files.get("xl/worksheets/sheet1.xml")!, workbook: files.get("xl/workbook.xml")! };
}

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
  await env.DB.prepare("INSERT INTO product_categories (id, code, name) VALUES (1, 'BONG-TRU', 'Bóng Trụ')").run();
  for (const [index, sample] of SAMPLE.entries()) {
    const id = index + 1;
    ids[sample.model] = id;
    await env.DB.prepare(
      "INSERT INTO products (id, sku, name, category_id, unit, cost_price, sale_price, search_text) VALUES (?, ?, ?, 1, 'Cái', 5000, 0, ?)",
    )
      .bind(id, `LM-${sample.model}`, `LED Bulb Trụ ${sample.model}`, `lm-${sample.model.toLowerCase()} led bulb tru ${sample.model.toLowerCase()}`)
      .run();
    const response = await send(admin, "/api/pricing/products", { productId: id, ...bodyOf(sample) });
    expect(response.status, sample.model).toBe(201);
  }
  await send(admin, "/api/users", { username: "nv.ban", displayName: "Nhân viên bán hàng", password: PASSWORD, role: "employee" });
  staff = sessionCookie(await api("/api/auth/login", { body: { username: "nv.ban", password: PASSWORD } }));
  await send(admin, "/api/users", { username: "ql.ban", displayName: "Quản lý bán hàng", password: PASSWORD, role: "manager" });
  manager = sessionCookie(await api("/api/auth/login", { body: { username: "ql.ban", password: PASSWORD } }));
});

describe("Bảng giá & Chiết khấu (API)", () => {
  it("tính giá gốc, giá đại lý 55% và ma trận chiết khấu ở server", async () => {
    const list = await data<PricingProduct[]>(await send(admin, "/api/pricing/products"));
    const five = list.find((row) => row.sku === "LM-5W")!;
    expect(five).toMatchObject({ salePrice: 25000, distributorPrice: 11000, dealerPrice: 13750 });
    expect(five.categoryName).toBe("Bóng Trụ");
    // Vỏ hộp tính đủ giá (không nhân tỷ lệ): 6.203 + 1.600 + 160 + 1.746 + 1.250 = 10.959.
    expect(five.costs).toMatchObject({ boxCost: 1600, cartonShare: 160, baseCost: 10959 });
    expect(five.costs!.distributor.profit).toBe(41);

    const matrix = await data<PricingMatrix>(await send(admin, "/api/pricing/matrix"));
    expect(matrix.rates).toEqual([0, 0.05, 0.1, 0.12]);
    const forty = matrix.rows.find((row) => row.sku === "LM-40W")!;
    expect(forty).toMatchObject({ categoryName: "Bóng Trụ", baseCost: 32935 });
    expect(forty.cells.map((cell) => cell.price)).toEqual([32500, 30875, 29250, 28600]);
    expect(forty.cells[1]!.profit).toBeLessThan(0);

    // Tắt vỏ thùng: giá gốc 5W = 10.159.
    const settings = { operatingCost: 1746, shippingCost: 1250, includeCarton: false };
    expect((await send(admin, "/api/pricing/settings", settings, "PUT")).status).toBe(200);
    const after = await data<PricingProduct[]>(await send(admin, "/api/pricing/products?search=lm-5w"));
    expect(after.map((row) => row.costs!.baseCost)).toEqual([10799]);
  });

  it("báo giá NPP tự áp mức chiết khấu theo giá trị đơn trước chiết khấu", async () => {
    const quoteFor = async (quantity: number) =>
      data<QuoteResponse>(await send(admin, "/api/pricing/quote", { customerKind: "distributor", lines: [{ productId: ids["5W"], quantity }] }));
    // 4.545 × 11.000 = 49.995.000 → 0%; 4.546 × 11.000 = 50.006.000 → 5%.
    expect((await quoteFor(4545)).discountRate).toBe(0);
    const five = await quoteFor(4546);
    // Giá gốc 5W = 10.959 (vỏ hộp tính đủ) nên mức 5% (10.450 đ/bóng) đã dưới giá gốc → cần duyệt.
    expect(five).toMatchObject({ subtotal: 50_006_000, discountRate: 0.05, total: 4546 * 10450, needsApproval: true });
    expect(five.nextTier).toMatchObject({ minOrderValue: 200_000_000, rate: 0.1 });

    const big = await quoteFor(20000);
    expect(big).toMatchObject({ discountRate: 0.1, needsApproval: true });
    expect(big.lines[0]).toMatchObject({ unitPrice: 9900, baseCost: 10959, profit: -1059, needsApproval: true });

    // Chiết khấu % nhập tay thay cho mức tự động, áp cho cả khách lẻ / đại lý; không còn gợi ý mức kế tiếp.
    const manual = await data<QuoteResponse>(
      await send(admin, "/api/pricing/quote", { customerKind: "distributor", discountRate: 0.002, lines: [{ productId: ids["5W"], quantity: 20000 }] }),
    );
    // 11.000 × 99,8% = 10.978 ≥ giá gốc 10.959 → không cần duyệt.
    expect(manual).toMatchObject({ discountMode: "manual", discountRate: 0.002, autoDiscountRate: 0.1, total: 20000 * 10978, needsApproval: false, nextTier: null });
    const dealerManual = await data<QuoteResponse>(
      await send(admin, "/api/pricing/quote", { customerKind: "dealer", discountRate: 0.25, lines: [{ productId: ids["5W"], quantity: 10 }] }),
    );
    // Giá đại lý 13.750 × 75% = 10.313 < giá gốc 10.959 → lỗ.
    expect(dealerManual).toMatchObject({ discountMode: "manual", autoDiscountRate: 0, total: 103130, needsApproval: true });
    expect(dealerManual.lines[0]).toMatchObject({ unitPrice: 10313, profit: -646 });
    const tooMuch = await send(admin, "/api/pricing/quote", { customerKind: "retail", discountRate: 1, lines: [{ productId: ids["5W"], quantity: 1 }] });
    expect(tooMuch.status).toBe(422);

    const retail = await data<QuoteResponse>(
      await send(admin, "/api/pricing/quote", { customerKind: "retail", includeVat: true, lines: [{ productId: ids["5W"], quantity: 2 }] }),
    );
    expect(retail).toMatchObject({ discountRate: 0, total: 50000, vatRate: 8, vatAmount: 4000, grandTotal: 54000 });
  });

  it("Quản lý và Nhân viên chỉ xem giá bán và tính báo giá, không nhận được giá vốn, bán lỗ chỉ báo cần duyệt", async () => {
    for (const viewer of [staff, manager]) {
      const listResponse = await send(viewer, "/api/pricing/products");
      expect(listResponse.status).toBe(200);
      const listText = await listResponse.text();
      expect(listText).not.toMatch(COST_KEYS);
      expect(JSON.parse(listText).data[0]).toEqual({
        productId: 1,
        sku: "LM-5W",
        name: "LED Bulb Trụ 5W",
        categoryName: "Bóng Trụ",
        unit: "Cái",
        status: "active",
        salePrice: 25000,
        dealerPrice: 13750,
        distributorPrice: 11000,
        tierPrices: [
          { rate: 0.05, price: 10450 },
          { rate: 0.1, price: 9900 },
          { rate: 0.12, price: 9680 },
        ],
      });

      const quoteResponse = await send(viewer, "/api/pricing/quote", { customerKind: "distributor", lines: [{ productId: ids["5W"], quantity: 20000 }] });
      expect(quoteResponse.status).toBe(200);
      const quoteText = await quoteResponse.text();
      expect(quoteText).not.toMatch(COST_KEYS);
      expect(JSON.parse(quoteText).data).toMatchObject({ needsApproval: true, lines: [{ unitPrice: 9900, needsApproval: true }] });
      // Nhân viên cũng nhập được % chiết khấu; bán lỗ vẫn chỉ báo cần duyệt, không lộ giá vốn.
      const staffManual = await send(viewer, "/api/pricing/quote", { customerKind: "retail", discountRate: 0.6, lines: [{ productId: ids["5W"], quantity: 1 }] });
      const staffManualText = await staffManual.text();
      expect(staffManualText).not.toMatch(COST_KEYS);
      expect(JSON.parse(staffManualText).data).toMatchObject({ discountMode: "manual", total: 10000, needsApproval: true });

      expect((await send(viewer, "/api/pricing/discount-tiers")).status).toBe(200);
      for (const path of ["/api/pricing/matrix", "/api/pricing/settings", "/api/pricing/history", "/api/pricing/candidates"]) {
        expect((await send(viewer, path)).status, path).toBe(403);
      }
      const writes: [string, string, unknown][] = [
        [`/api/pricing/products/${ids["5W"]}`, "PUT", { ...SAMPLE[0], distributorPrice: 1 }],
        [`/api/pricing/products/${ids["5W"]}/status`, "PUT", { status: "discontinued" }],
        ["/api/pricing/settings", "PUT", { operatingCost: 0, shippingCost: 0, includeCarton: false }],
        ["/api/pricing/discount-tiers", "PUT", { tiers: [{ minOrderValue: 0, rate: 0.5 }] }],
        ["/api/pricing/products", "POST", { productId: 1, ...SAMPLE[0] }],
      ];
      for (const [path, method, body] of writes) {
        expect((await send(viewer, path, body, method)).status, `${method} ${path}`).toBe(403);
      }
    }
    // Không đi vòng qua API Sản phẩm để đọc giá vốn.
    expect(await (await send(staff, `/api/products/${ids["5W"]}`)).text()).not.toMatch(/"costPrice":\d/);
  });

  it("ghi lịch sử sửa giá (ai, lúc nào, giá cũ, giá mới) và lưu giá đại lý nhập tay cho phiếu xuất", async () => {
    const five = bodyOf(SAMPLE[0]!);
    expect((await send(admin, `/api/pricing/products/${ids["5W"]}`, { ...five, salePrice: 26000, distributorPrice: 11500, dealerPrice: 14300 }, "PUT")).status).toBe(200);
    const product = await data<{ salePrice: number; dealerPrice: number; distributorPrice: number }>(await send(admin, `/api/products/${ids["5W"]}`));
    expect(product).toMatchObject({ salePrice: 26000, dealerPrice: 14300, distributorPrice: 11500 });

    const history = await data<Page<PriceChange>>(await send(admin, `/api/pricing/history?productId=${ids["5W"]}`));
    // Mới nhất trước: 3 dòng của lần sửa này (chi phí không đổi nên không ghi), sau đó là các dòng lúc thêm vào bảng giá.
    const latest = history.items.slice(0, 3).map((row) => [row.field, row.oldValue, row.newValue]);
    expect(latest).toEqual(
      expect.arrayContaining([
        ["salePrice", "25000", "26000"],
        ["distributorPrice", "11000", "11500"],
        ["dealerPrice", "13750", "14300"],
      ]),
    );
    expect(history.items[3]).toMatchObject({ oldValue: null });
    expect(history.items[0]).toMatchObject({ changedBy: "Quản trị viên", sku: "LM-5W" });
    expect(history.items[0]!.changedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // Giá đại lý không theo tỷ lệ nữa: giữ nguyên khi đổi giá niêm yết hoặc thông số chung.
    expect((await send(admin, `/api/pricing/products/${ids["5W"]}`, { ...five, salePrice: 30000, distributorPrice: 11500, dealerPrice: 14300 }, "PUT")).status).toBe(200);
    await send(admin, "/api/pricing/settings", { operatingCost: 1746, shippingCost: 1250, includeCarton: false }, "PUT");
    const list = await data<PricingProduct[]>(await send(admin, "/api/pricing/products"));
    expect(list.find((row) => row.sku === "LM-5W")!.dealerPrice).toBe(14300);
    // Thiếu giá đại lý thì báo lỗi ở đúng ô.
    const missing = await send(admin, `/api/pricing/products/${ids["5W"]}`, { ...five, dealerPrice: undefined }, "PUT");
    expect(missing.status).toBe(422);
    expect(((await missing.json()) as { error: { fields: Record<string, string> } }).error.fields.dealerPrice).toBeTruthy();

    // Sửa mức chiết khấu: lưu tỷ lệ thập phân, lịch sử giữ danh sách cũ / mới.
    const tiers = [{ minOrderValue: 0, rate: 0 }, { minOrderValue: 100_000_000, rate: 0.03 }];
    expect((await send(admin, "/api/pricing/discount-tiers", { tiers }, "PUT")).status).toBe(200);
    expect(await data(await send(admin, "/api/pricing/discount-tiers"))).toEqual(tiers);
    const tierHistory = (await data<Page<PriceChange>>(await send(admin, "/api/pricing/history"))).items[0]!;
    expect(tierHistory).toMatchObject({ scope: "discount", field: "tiers" });
    expect(JSON.parse(tierHistory.newValue!)).toEqual(tiers);
  });

  it("ngừng bán: ẩn khỏi ma trận và báo giá, vẫn xem được trong bảng giá", async () => {
    expect((await send(admin, `/api/pricing/products/${ids["60W"]}/status`, { status: "discontinued" }, "PUT")).status).toBe(200);
    const matrix = await data<PricingMatrix>(await send(admin, "/api/pricing/matrix"));
    expect(matrix.rows.map((row) => row.sku)).not.toContain("LM-60W");
    const stopped = await data<PricingProduct[]>(await send(admin, "/api/pricing/products?status=discontinued"));
    expect(stopped.map((row) => row.sku)).toEqual(["LM-60W"]);
    const response = await send(admin, "/api/pricing/quote", { customerKind: "retail", lines: [{ productId: ids["60W"], quantity: 1 }] });
    expect(response.status).toBe(422);
  });

  it("không thêm trùng mẫu đã có trong bảng giá và kiểm tra dữ liệu nhập", async () => {
    expect((await send(admin, "/api/pricing/products", { productId: ids["5W"], ...bodyOf(SAMPLE[0]!) })).status).toBe(409);
    const bad = await send(admin, "/api/pricing/settings", { operatingCost: -1, shippingCost: 0, includeCarton: true }, "PUT");
    expect(bad.status).toBe(422);
    const duplicateTier = await send(admin, "/api/pricing/discount-tiers", { tiers: [{ minOrderValue: 0, rate: 0 }, { minOrderValue: 0, rate: 0.1 }] }, "PUT");
    expect(duplicateTier.status).toBe(422);
  });

  it("xuất Excel bảng giá cho khách: chỉ giá bán, % chiết khấu và số lượng sửa được, giá tự tính bằng công thức", async () => {
    // Nhân viên cũng xuất được vì file chỉ có giá bán.
    const { sheet, workbook } = await sheetOf(staff, "?customerKind=distributor&discountRate=0.05&customerName=Đại%20lý%20A");
    expect(sheet).toContain("BẢNG GIÁ NHÀ PHÂN PHỐI");
    expect(sheet).toContain("Khách hàng: Đại lý A");
    expect(sheet).toContain("LED Bulb Trụ 5W");
    // Ô chiết khấu chung G7 = 5%, mỗi dòng mặc định lấy theo ô này và sửa được (style mở khoá).
    expect(sheet).toMatch(/<c r="G7" s="7"><v>0.05<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="G10" s="7"><f>\$G\$7<\/f><v>0.05<\/v><\/c>/);
    // Giá NPP 5W = 11.000, sau 5% = 10.450 (công thức + giá trị tính sẵn).
    expect(sheet).toMatch(/<c r="F10" s="6"><v>11000<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="H10" s="6"><f>ROUND\(F10\*\(1-G10\),0\)<\/f><v>10450<\/v><\/c>/);
    expect(sheet).toContain("<f>IF(I10=&quot;&quot;,&quot;&quot;,H10*I10)</f>");
    expect(sheet).toContain('<sheetProtection sheet="1"');
    expect(sheet).toContain("từ 50.000.000 ₫ được 5%");
    expect(workbook).toContain('fullCalcOnLoad="1"');
    // Không có giá vốn: giá gốc 10.319, giá bóng 6.203, giá nhập 5.000.
    for (const secret of ["10959", "6203", ">5000<"]) expect(sheet).not.toContain(secret);

    // Khách lẻ: không có cột giá niêm yết riêng, không ghi mức chiết khấu NPP.
    const retail = await sheetOf(admin, "?customerKind=retail");
    expect(retail.sheet).toContain("BẢNG GIÁ BÁN LẺ");
    expect(retail.sheet).not.toContain("Giá niêm yết (₫)");
    expect(retail.sheet).not.toContain("từ 50.000.000");

    // Ngừng bán thì không xuất; lọc theo tìm kiếm.
    await send(admin, `/api/pricing/products/${ids["60W"]}/status`, { status: "discontinued" }, "PUT");
    expect((await sheetOf(admin, "")).sheet).not.toContain("LED Bulb Trụ 60W");
    const filtered = await sheetOf(admin, "?search=lm-10w");
    expect(filtered.sheet).toContain("LED Bulb Trụ 10W");
    expect(filtered.sheet).not.toContain("LED Bulb Trụ 5W");

    expect((await send(admin, "/api/pricing/export?discountRate=1")).status).toBe(422);
  });

  it("bảng giá PDF theo danh mục: mẫu đang bán trong Bảng giá, nhóm theo danh mục, chỉ giá bán, mọi vai trò", async () => {
    type Item = { sku: string; categoryName: string; retailPrice: number; dealerPrice: number; distributorPrice: number | null };
    await env.DB.prepare("INSERT INTO product_categories (id, code, name) VALUES (2, 'DEN-AM-TRAN', 'Đèn âm trần')").run();
    await env.DB.prepare(
      "INSERT INTO products (id, sku, name, category_id, unit, cost_price, sale_price, search_text) VALUES (20, 'AT-9', 'Âm trần 9W', 2, 'Cái', 5000, 50000, 'at-9 am tran 9w')",
    ).run();
    // Sản phẩm chưa có trong Bảng giá thì không in.
    await env.DB.prepare(
      "INSERT INTO products (id, sku, name, category_id, unit, cost_price, sale_price, search_text) VALUES (21, 'AT-12', 'Âm trần 12W', 2, 'Cái', 5000, 60000, 'at-12 am tran 12w')",
    ).run();
    expect((await send(admin, "/api/pricing/products", { productId: 20, salePrice: 50000, distributorPrice: 27500, dealerPrice: 27500, bulbCost: 10000, boxCost: 0, cartonCost: 0 })).status).toBe(201);
    await send(admin, `/api/pricing/products/${ids["60W"]}/status`, { status: "discontinued" }, "PUT");

    for (const viewer of [staff, manager]) {
      const response = await send(viewer, "/api/pricing/price-list");
      expect(response.status).toBe(200);
      const text = await response.text();
      expect(text).not.toMatch(COST_KEYS);
      const items = JSON.parse(text).data as Item[];
      // "Bóng Trụ" trước "Đèn âm trần"; trong danh mục xếp theo giá; mẫu ngừng bán bị bỏ.
      expect(items.map((item) => item.sku)).toEqual(["LM-5W", "LM-10W", "LM-15W", "LM-20W", "LM-30W", "LM-40W", "LM-50W", "AT-9"]);
      expect(items[0]).toMatchObject({ categoryName: "Bóng Trụ", retailPrice: 25000, dealerPrice: 13750, distributorPrice: 11000 });
    }
    const one = await data<Item[]>(await send(staff, "/api/pricing/price-list?categoryId=2"));
    expect(one).toEqual([expect.objectContaining({ sku: "AT-9", categoryName: "Đèn âm trần", dealerPrice: 27500, distributorPrice: 27500 })]);

    // Lọc theo danh mục ở Bảng giá, ma trận Chiết khấu và file Excel gửi khách.
    const listed = await data<PricingProduct[]>(await send(staff, "/api/pricing/products?categoryId=2"));
    expect(listed.map((row) => [row.sku, row.categoryName])).toEqual([["AT-9", "Đèn âm trần"]]);
    expect((await data<PricingProduct[]>(await send(admin, "/api/pricing/products?categoryId=1"))).map((row) => row.sku)).toEqual(
      ["LM-5W", "LM-10W", "LM-15W", "LM-20W", "LM-30W", "LM-40W", "LM-50W", "LM-60W"],
    );
    const matrix = await data<PricingMatrix>(await send(admin, "/api/pricing/matrix?categoryId=2"));
    expect(matrix.rows.map((row) => row.sku)).toEqual(["AT-9"]);
    const sheet = await sheetOf(staff, "?categoryId=2");
    expect(sheet.sheet).toContain("Âm trần 9W");
    expect(sheet.sheet).not.toContain("LED Bulb Trụ 5W");
  });
});
