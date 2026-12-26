/**
 * Bảng giá & Chiết khấu: nơi DUY NHẤT chứa công thức giá. Server gọi các hàm này để tính rồi trả kết quả;
 * giao diện chỉ hiển thị số server trả về. DB chỉ lưu dữ liệu đầu vào (giá bóng, vỏ hộp, vỏ thùng, giá bán,
 * thông số chung, các mức chiết khấu); mọi giá trị dưới đây đều tính lại mỗi lần đọc.
 *
 *   Giá gốc        = giá bóng + vỏ hộp 100% × tỷ lệ vỏ hộp + vỏ thùng (nếu bật) + vận hành + vận chuyển
 *   Giá khách lẻ   = giá niêm yết
 *   Giá đại lý     = giá niêm yết × tỷ lệ giá đại lý
 *   Giá NPP sau CK = giá NPP × (1 − chiết khấu)
 *   Lợi nhuận/bóng = giá bán thực tế (sau chiết khấu) − giá gốc
 *   % lợi nhuận    = lợi nhuận / giá gốc
 *   CK hoà vốn     = 1 − giá gốc / giá NPP
 *
 * Tiền là số nguyên VND, làm tròn đến đồng. Tỷ lệ lưu dạng thập phân (0.05), hiển thị 5%.
 */

export type PricingSettings = {
  /** Chi phí vận hành mỗi bóng (VND). */
  operatingCost: number;
  /** Chi phí vận chuyển mỗi bóng (VND). */
  shippingCost: number;
  /** Phần giá vỏ hộp tính vào giá gốc, 0..1 (0.6 = 60%). Luôn nhân với giá vỏ hộp 100%. */
  boxRatio: number;
  /** Có cộng vỏ thùng vào giá gốc không. */
  includeCarton: boolean;
  /** Giá đại lý = giá niêm yết × tỷ lệ này, 0..1 (0.55 = 55%). */
  dealerRatio: number;
};

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  operatingCost: 1746,
  shippingCost: 1250,
  boxRatio: 0.6,
  includeCarton: true,
  dealerRatio: 0.55,
};

/** Mức chiết khấu NPP: đơn (tiền hàng trước chiết khấu) từ `minOrderValue` trở lên được `rate`. */
export type DiscountTier = { minOrderValue: number; rate: number };

export const DEFAULT_DISCOUNT_TIERS: DiscountTier[] = [
  { minOrderValue: 0, rate: 0 },
  { minOrderValue: 50_000_000, rate: 0.05 },
  { minOrderValue: 200_000_000, rate: 0.1 },
  { minOrderValue: 400_000_000, rate: 0.12 },
];

/** Chi phí đầu vào của một mẫu (VND/bóng). */
export type CostInputs = {
  bulbCost: number;
  /** Giá vỏ hộp 100% (chưa nhân tỷ lệ). */
  boxCost: number;
  /** Vỏ thùng chia cho mỗi bóng. */
  cartonCost: number;
};

export const CUSTOMER_KINDS = ["distributor", "dealer", "retail"] as const;
export type CustomerKind = (typeof CUSTOMER_KINDS)[number];
export const CUSTOMER_KIND_LABELS: Record<CustomerKind, string> = {
  distributor: "Nhà phân phối (NPP)",
  dealer: "Đại lý",
  retail: "Khách lẻ",
};

const money = (value: number) => Math.round(value);

/** Phần vỏ hộp tính vào giá gốc: nhân tỷ lệ đúng MỘT lần, luôn từ giá vỏ hộp 100%. */
export const boxShare = (boxCost: number, settings: PricingSettings) => money(boxCost * settings.boxRatio);

export const cartonShare = (cartonCost: number, settings: PricingSettings) => (settings.includeCarton ? cartonCost : 0);

export function baseCost(inputs: CostInputs, settings: PricingSettings): number {
  return money(
    inputs.bulbCost +
      inputs.boxCost * settings.boxRatio +
      cartonShare(inputs.cartonCost, settings) +
      settings.operatingCost +
      settings.shippingCost,
  );
}

export const dealerPriceOf = (listPrice: number, settings: Pick<PricingSettings, "dealerRatio">) => money(listPrice * settings.dealerRatio);

/** Giá sau chiết khấu, làm tròn đến đồng. */
export const discountedPrice = (price: number, rate: number) => money(price * (1 - rate));

/** Lợi nhuận mỗi bóng khi bán ở giá `price` (đã trừ chiết khấu). */
export const profitOf = (price: number, cost: number) => price - cost;

/** % lợi nhuận trên giá gốc; giá gốc 0 (chưa nhập chi phí) thì không tính được → null. */
export const marginOf = (price: number, cost: number): number | null => (cost > 0 ? (price - cost) / cost : null);

/** Chiết khấu tối đa để không lỗ; giá NPP 0 hoặc trống → null. Âm nghĩa là giá NPP đã thấp hơn giá gốc. */
export const breakEvenDiscount = (distributorPrice: number | null | undefined, cost: number): number | null =>
  distributorPrice && distributorPrice > 0 ? 1 - cost / distributorPrice : null;

/** Mức chiết khấu cao nhất mà đơn đạt được (so với tiền hàng TRƯỚC chiết khấu). */
export function discountFor(orderValue: number, tiers: readonly DiscountTier[]): number {
  let rate = 0;
  let reached = -1;
  for (const tier of tiers) {
    if (orderValue >= tier.minOrderValue && tier.minOrderValue > reached) {
      reached = tier.minOrderValue;
      rate = tier.rate;
    }
  }
  return rate;
}

/** Mức chiết khấu kế tiếp (để báo "mua thêm X đ được Y%"), null nếu đã ở mức cao nhất. */
export function nextDiscountTier(orderValue: number, tiers: readonly DiscountTier[]): (DiscountTier & { remaining: number }) | null {
  const next = [...tiers].filter((tier) => tier.minOrderValue > orderValue).sort((a, b) => a.minOrderValue - b.minOrderValue)[0];
  return next ? { ...next, remaining: next.minOrderValue - orderValue } : null;
}

/** Giá bán trước chiết khấu theo loại khách. */
export function listPriceFor(kind: CustomerKind, prices: { salePrice: number; dealerPrice: number | null; distributorPrice: number | null }) {
  if (kind === "distributor") return prices.distributorPrice ?? prices.salePrice;
  if (kind === "dealer") return prices.dealerPrice ?? prices.salePrice;
  return prices.salePrice;
}

export type QuoteInputLine = {
  quantity: number;
  /** Giá trước chiết khấu theo loại khách. */
  price: number;
  /** Giá gốc; null nếu sản phẩm chưa có chi phí. */
  cost: number | null;
};

export type QuoteResult = {
  subtotal: number;
  discountRate: number;
  discountAmount: number;
  total: number;
  lines: {
    unitPrice: number;
    amount: number;
    profit: number | null;
    margin: number | null;
    /** Bán dưới giá gốc. */
    belowCost: boolean;
  }[];
};

/** Mức chiết khấu tự động: chỉ khách NPP, theo giá trị đơn trước chiết khấu. */
export const autoDiscountFor = (kind: CustomerKind, subtotal: number, tiers: readonly DiscountTier[]) =>
  kind === "distributor" ? discountFor(subtotal, tiers) : 0;

/**
 * Báo giá. Chiết khấu: `manualRate` (người lập báo giá nhập %, áp cho mọi loại khách) THAY cho mức tự động;
 * để null thì dùng mức tự động. Chiết khấu áp vào đơn giá từng dòng (làm tròn đồng),
 * nên tổng = Σ đơn giá sau CK × số lượng. Lợi nhuận tính trên giá sau chiết khấu.
 */
export function quote(
  kind: CustomerKind,
  lines: readonly QuoteInputLine[],
  tiers: readonly DiscountTier[],
  manualRate: number | null = null,
): QuoteResult {
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const discountRate = manualRate ?? autoDiscountFor(kind, subtotal, tiers);
  const priced = lines.map((line) => {
    const unitPrice = discountedPrice(line.price, discountRate);
    return {
      unitPrice,
      amount: unitPrice * line.quantity,
      profit: line.cost === null ? null : profitOf(unitPrice, line.cost),
      margin: line.cost === null ? null : marginOf(unitPrice, line.cost),
      belowCost: line.cost !== null && unitPrice < line.cost,
    };
  });
  const total = priced.reduce((sum, line) => sum + line.amount, 0);
  return { subtotal, discountRate, discountAmount: subtotal - total, total, lines: priced };
}

/** 0.0525 → "5,25%"; null → "—". */
export function formatRate(rate: number | null | undefined, digits = 1): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return "—";
  return `${(rate * 100).toLocaleString("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

/** Ô nhập %: 5 → 0.05, làm tròn 4 chữ số thập phân để tránh 0.07000000000000001. */
export const percentToRate = (percent: number) => Math.round(percent * 100) / 10000;
export const rateToPercent = (rate: number) => Math.round(rate * 10000) / 100;
