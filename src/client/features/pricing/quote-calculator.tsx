import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { formatNumber, formatVnd } from "@shared/format";
import { CUSTOMER_KINDS, CUSTOMER_KIND_LABELS, formatRate, percentToRate, type CustomerKind } from "@shared/pricing-calc";
import type { QuoteResponse } from "@shared/types";
import type { QuoteInput } from "@shared/validation/pricing";
import { NumberInput, PercentInput } from "@/components/common/form-controls";
import { ErrorState } from "@/components/common/states";
import { StatusBadge } from "@/components/common/status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { MarginText } from "./pricing-tabs";
import { PRICING_KEY, useDiscountTiers, usePricingProducts } from "./use-pricing";

type Line = { key: number; productId: string; quantity: number | undefined };

/** Gõ số lượng xong 300 ms mới hỏi server, đỡ gửi mỗi phím một lần. */
function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

let nextKey = 1;
const newLine = (): Line => ({ key: nextKey++, productId: "", quantity: undefined });

/**
 * Tính báo giá: chọn loại khách, mẫu, số lượng. Server tính giá, chiết khấu NPP theo giá trị đơn, tổng tiền
 * và cảnh báo bán dưới giá gốc. Quản lý / Nhân viên chỉ thấy "Cần Quản trị duyệt", không thấy giá vốn / lợi nhuận.
 */
export function QuoteCalculator({ seesCost }: { seesCost: boolean }) {
  const products = usePricingProducts({ status: "active" });
  const tiers = useDiscountTiers();
  const [kind, setKind] = useState<CustomerKind>("distributor");
  const [includeVat, setIncludeVat] = useState(false);
  /** % chiết khấu nhập tay; trống = mức tự động. */
  const [manualPercent, setManualPercent] = useState<number | undefined>(undefined);
  const [lines, setLines] = useState<Line[]>(() => [newLine()]);

  const valid = lines.filter((line) => line.productId && line.quantity && line.quantity > 0);
  const input: QuoteInput | null = valid.length
    ? {
        customerKind: kind,
        includeVat,
        discountRate: manualPercent === undefined ? null : percentToRate(manualPercent),
        lines: valid.map((line) => ({ productId: Number(line.productId), quantity: line.quantity! })),
      }
    : null;
  const request = useDebounced(input);
  const result = useQuery({
    queryKey: [PRICING_KEY, "quote", request],
    queryFn: () => apiRequest<QuoteResponse>("/pricing/quote", { body: request }),
    enabled: request !== null,
    placeholderData: keepPreviousData,
  });
  const quote = input ? result.data : undefined;
  const autoHint = quote
    ? `Để trống: tự động ${formatRate(quote.autoDiscountRate, quote.autoDiscountRate * 100 % 1 ? 2 : 0)}${kind === "distributor" ? " theo giá trị đơn" : ""}`
    : kind === "distributor"
      ? "Để trống: tự động theo giá trị đơn"
      : "Để trống: không chiết khấu";

  const update = (key: number, change: Partial<Line>) => setLines((current) => current.map((line) => (line.key === key ? { ...line, ...change } : line)));
  // Kết quả theo thứ tự các dòng hợp lệ; lúc đang chờ server (số cũ) thì chỉ hiện nếu cùng mẫu.
  const lineResult = (line: Line) => {
    const priced = quote?.lines[valid.indexOf(line)];
    return priced && String(priced.productId) === line.productId ? priced : undefined;
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="text-base">Đơn hàng</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label>Loại khách</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Loại khách">
              {CUSTOMER_KINDS.map((option) => (
                <Button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={kind === option}
                  variant={kind === option ? "default" : "outline"}
                  className="h-auto min-h-9 whitespace-normal px-2 py-1.5 text-xs sm:text-sm"
                  onClick={() => setKind(option)}
                >
                  {CUSTOMER_KIND_LABELS[option]}
                </Button>
              ))}
            </div>
            {kind === "distributor" && tiers.data && (
              <p className="text-xs text-muted-foreground">
                Chiết khấu tự áp theo tiền hàng trước chiết khấu:{" "}
                {tiers.data.filter((tier) => tier.rate > 0).map((tier) => `từ ${formatNumber(tier.minOrderValue)} ₫ được ${formatRate(tier.rate, 0)}`).join(", ")}.
              </p>
            )}
          </div>

          <div className="grid gap-1.5 sm:max-w-xs">
            <Label htmlFor="quote-discount">Chiết khấu (%)</Label>
            <div className="flex gap-2">
              <PercentInput
                id="quote-discount"
                placeholder="Tự động"
                value={manualPercent}
                onChange={(value) => setManualPercent(value !== undefined && value > 99 ? 99 : value)}
              />
              {manualPercent !== undefined && (
                <Button type="button" variant="outline" onClick={() => setManualPercent(undefined)}>
                  Tự động
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{manualPercent === undefined ? autoHint : "Đang dùng % nhập tay thay cho mức tự động, áp cho mọi dòng."}</p>
          </div>

          <div className="space-y-3">
            {lines.map((line, index) => {
              const priced = lineResult(line);
              return (
                <div key={line.key} className="rounded-lg border p-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_auto] items-end gap-2">
                    <div className="min-w-0 space-y-1">
                      {index === 0 && <Label className="text-xs">Mẫu</Label>}
                      <Select value={line.productId} onValueChange={(productId) => update(line.key, { productId })}>
                        <SelectTrigger className="w-full" aria-label={`Mẫu dòng ${index + 1}`}>
                          <SelectValue placeholder={products.isPending ? "Đang tải…" : "Chọn mẫu"} />
                        </SelectTrigger>
                        <SelectContent>
                          {products.data?.map((product) => (
                            <SelectItem key={product.productId} value={String(product.productId)}>
                              {product.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      {index === 0 && <Label className="text-xs">Số lượng</Label>}
                      <NumberInput aria-label={`Số lượng dòng ${index + 1}`} placeholder="0" value={line.quantity} onChange={(quantity) => update(line.key, { quantity })} />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Xoá dòng ${index + 1}`}
                      disabled={lines.length === 1}
                      onClick={() => setLines((current) => current.filter((row) => row.key !== line.key))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                  {priced && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                      <span className="text-muted-foreground">
                        {formatVnd(priced.unitPrice)}/{priced.unit}
                        {priced.unitPrice !== priced.listPrice && <span className="ml-1 line-through">{formatVnd(priced.listPrice)}</span>}
                      </span>
                      <span className="font-medium tabular-nums">{formatVnd(priced.amount)}</span>
                      {seesCost && priced.baseCost !== undefined && (
                        <span className="w-full text-xs text-muted-foreground">
                          Giá gốc {formatVnd(priced.baseCost)} · lợi nhuận{" "}
                          <span className={cn(priced.profit! < 0 && "font-semibold text-destructive")}>{formatVnd(priced.profit!)}</span>/bóng (
                          <MarginText value={priced.margin} />)
                        </span>
                      )}
                      {priced.needsApproval && (
                        <span className="w-full">
                          <StatusBadge tone="danger">{seesCost ? "Bán dưới giá gốc" : "Cần Quản trị duyệt"}</StatusBadge>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="outline" disabled={lines.length >= 50} onClick={() => setLines((current) => [...current, newLine()])}>
              <Plus aria-hidden />
              Thêm dòng
            </Button>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={includeVat} onChange={(event) => setIncludeVat(event.target.checked)} />
              Tính VAT (theo thuế suất trong Cài đặt)
            </label>
          </div>
        </CardContent>
      </Card>

      <Card className="h-fit min-w-0 lg:sticky lg:top-4">
        <CardHeader>
          <CardTitle className="text-base">Báo giá · {CUSTOMER_KIND_LABELS[kind]}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!input ? (
            <p className="text-sm text-muted-foreground">Chọn mẫu và nhập số lượng để xem tổng tiền.</p>
          ) : result.error ? (
            <ErrorState description={result.error.message} onRetry={() => result.refetch()} />
          ) : !quote ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <QuoteSummary quote={quote} seesCost={seesCost} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function QuoteSummary({ quote, seesCost }: { quote: QuoteResponse; seesCost: boolean }) {
  const row = (label: string, value: string, strong = false) => (
    <div className={cn("flex justify-between gap-4", strong && "text-base font-semibold")}>
      <dt className={strong ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
  return (
    <>
      {quote.needsApproval &&
        (seesCost ? (
          <Alert variant="destructive">
            <AlertTriangle aria-hidden />
            <AlertTitle>Có dòng bán dưới giá gốc</AlertTitle>
            <AlertDescription>Kiểm tra lại mức chiết khấu hoặc giá trước khi gửi báo giá.</AlertDescription>
          </Alert>
        ) : (
          <Alert variant="destructive">
            <ShieldAlert aria-hidden />
            <AlertTitle>Cần Quản trị duyệt</AlertTitle>
            <AlertDescription>Báo giá này cần Quản trị duyệt trước khi gửi khách.</AlertDescription>
          </Alert>
        ))}
      <dl className="space-y-2 text-sm">
        {row("Tiền hàng", formatVnd(quote.subtotal))}
        {(quote.discountRate > 0 || quote.discountMode === "manual") &&
          row(
            `Chiết khấu ${formatRate(quote.discountRate, quote.discountRate * 100 % 1 ? 2 : 0)} (${quote.discountMode === "manual" ? "nhập tay" : "tự động"})`,
            `−${formatVnd(quote.discountAmount)}`,
          )}
        {row(quote.vatRate === null ? "Tổng tiền (chưa VAT)" : "Tiền sau chiết khấu", formatVnd(quote.total), quote.vatRate === null)}
        {quote.vatRate !== null && (
          <>
            {row(`VAT ${quote.vatRate}%`, formatVnd(quote.vatAmount))}
            {row("Tổng thanh toán", formatVnd(quote.grandTotal), true)}
          </>
        )}
      </dl>
      {quote.nextTier && (
        <p className="rounded-md bg-accent px-3 py-2 text-sm text-accent-foreground">
          Mua thêm {formatVnd(quote.nextTier.remaining)} tiền hàng để được chiết khấu {formatRate(quote.nextTier.rate, 0)}.
        </p>
      )}
      {seesCost && quote.totalProfit !== undefined && (
        <p className="text-sm text-muted-foreground">
          Lợi nhuận cả đơn: <span className={cn("font-medium", quote.totalProfit < 0 && "text-destructive")}>{formatVnd(quote.totalProfit)}</span> (
          <MarginText value={quote.totalMargin} />)
        </p>
      )}
    </>
  );
}
