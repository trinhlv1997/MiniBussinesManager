import { describe, expect, it } from "vitest";
import {
  DEFAULT_DISCOUNT_TIERS,
  DEFAULT_PRICING_SETTINGS,
  baseCost,
  breakEvenDiscount,
  discountFor,
  discountedPrice,
  formatRate,
  marginOf,
  quote,
} from "../src/shared/pricing-calc";
import { SAMPLE } from "./pricing-sample";


// Mẫu | Giá gốc | % LN ở CK 0% / 5% / 10% / 12% | CK hoà vốn
const EXPECTED: [string, number, string, string, string, string, string][] = [
  ["5W", 10319, "6,6%", "1,3%", "-4,1%", "-6,2%", "6,2%"],
  ["10W", 12121, "7,3%", "1,9%", "-3,5%", "-5,6%", "6,8%"],
  ["15W", 14618, "6,0%", "0,7%", "-4,6%", "-6,7%", "5,7%"],
  ["20W", 17458, "6,0%", "0,7%", "-4,6%", "-6,7%", "5,6%"],
  ["30W", 24048, "6,0%", "0,7%", "-4,6%", "-6,7%", "5,7%"],
  ["40W", 31095, "4,5%", "-0,7%", "-5,9%", "-8,0%", "4,3%"],
  ["50W", 36340, "4,6%", "-0,7%", "-5,9%", "-8,0%", "4,4%"],
  ["60W", 42012, "4,7%", "-0,5%", "-5,7%", "-7,8%", "4,5%"],
];

const settings = DEFAULT_PRICING_SETTINGS;

describe("công thức Bảng giá & Chiết khấu", () => {
  it.each(EXPECTED)("mẫu %s: giá gốc, %% lợi nhuận theo từng mức chiết khấu và chiết khấu hoà vốn", (model, cost, ck0, ck5, ck10, ck12, breakEven) => {
    const sample = SAMPLE.find((row) => row.model === model)!;
    expect(baseCost(sample, settings)).toBe(cost);
    const margins = [0, 0.05, 0.1, 0.12].map((rate) => formatRate(marginOf(discountedPrice(sample.distributorPrice, rate), cost)));
    expect(margins).toEqual([ck0, ck5, ck10, ck12]);
    expect(formatRate(breakEvenDiscount(sample.distributorPrice, cost))).toBe(breakEven);
  });

  it("tắt vỏ thùng thì giá gốc không cộng vỏ thùng (5W = 10.159)", () => {
    expect(baseCost(SAMPLE[0]!, { ...settings, includeCarton: false })).toBe(10159);
  });

  it("nhân tỷ lệ vỏ hộp đúng một lần, từ giá vỏ hộp 100%", () => {
    const withoutBox = baseCost({ ...SAMPLE[0]!, boxCost: 0 }, settings);
    expect(baseCost(SAMPLE[0]!, settings) - withoutBox).toBe(960); // 1.600 × 60%
  });

  it("áp mức chiết khấu theo giá trị đơn trước chiết khấu", () => {
    expect(discountFor(49_999_999, DEFAULT_DISCOUNT_TIERS)).toBe(0);
    expect(discountFor(50_000_000, DEFAULT_DISCOUNT_TIERS)).toBe(0.05);
    expect(discountFor(199_999_999, DEFAULT_DISCOUNT_TIERS)).toBe(0.05);
    expect(discountFor(200_000_000, DEFAULT_DISCOUNT_TIERS)).toBe(0.1);
    expect(discountFor(400_000_000, DEFAULT_DISCOUNT_TIERS)).toBe(0.12);
    expect(discountFor(1_000_000, [])).toBe(0);
  });

  it("giá gốc hoặc giá NPP bằng 0 / trống thì không chia cho 0", () => {
    expect(marginOf(11000, 0)).toBeNull();
    expect(breakEvenDiscount(0, 10319)).toBeNull();
    expect(breakEvenDiscount(null, 10319)).toBeNull();
    expect(formatRate(null)).toBe("—");
  });

  it("báo giá: lợi nhuận tính trên giá SAU chiết khấu, chỉ NPP được chiết khấu", () => {
    // 5W × 20.000 bóng × 11.000 = 220 triệu → mức 10%: 9.900 đ/bóng < giá gốc 10.319 → lỗ.
    const npp = quote("distributor", [{ quantity: 20000, price: 11000, cost: 10319 }], DEFAULT_DISCOUNT_TIERS);
    expect(npp).toMatchObject({ subtotal: 220_000_000, discountRate: 0.1, discountAmount: 22_000_000, total: 198_000_000 });
    expect(npp.lines[0]).toMatchObject({ unitPrice: 9900, profit: -419, belowCost: true });

    // % nhập tay thay cho mức tự động, kể cả với khách không phải NPP.
    expect(quote("distributor", [{ quantity: 20000, price: 11000, cost: 10319 }], DEFAULT_DISCOUNT_TIERS, 0.03)).toMatchObject({ discountRate: 0.03, total: 213_400_000 });
    expect(quote("retail", [{ quantity: 2, price: 25000, cost: 10319 }], DEFAULT_DISCOUNT_TIERS, 0.1)).toMatchObject({ discountRate: 0.1, total: 45000 });
    expect(quote("distributor", [{ quantity: 20000, price: 11000, cost: 10319 }], DEFAULT_DISCOUNT_TIERS, 0).discountRate).toBe(0);

    const dealer = quote("dealer", [{ quantity: 20000, price: 13750, cost: 10319 }], DEFAULT_DISCOUNT_TIERS);
    expect(dealer.discountRate).toBe(0);
    expect(dealer.lines[0]).toMatchObject({ unitPrice: 13750, belowCost: false });
  });
});
