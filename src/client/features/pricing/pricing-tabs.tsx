import { Ban, FileSpreadsheet, FileText, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { formatDateTime, formatNumber, formatVnd } from "@shared/format";
import { PRODUCT_STATUS_LABELS } from "@shared/labels";
import { formatRate, percentToRate, rateToPercent, type DiscountTier, type PricingSettings } from "@shared/pricing-calc";
import type { PriceChange, PricingMatrix, PricingProduct } from "@shared/types";
import { DataTable, type Column } from "@/components/common/data-table";
import { ConfirmDialog } from "@/components/common/dialogs";
import { NumberInput, PercentInput } from "@/components/common/form-controls";
import { FilterSelect, SearchInput, Toolbar, optionsFrom } from "@/components/common/list-controls";
import { ErrorState } from "@/components/common/states";
import { ProductStatusBadge } from "@/components/common/status";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useListParams } from "@/hooks/use-list-params";
import { ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { PriceListDialog } from "@/features/products/price-list-dialog";
import { categoryOptions, useCategories } from "@/features/products/product-dialogs";
import { ExportPriceSheetDialog } from "./export-price-sheet-dialog";
import { ProductPricingDialog } from "./product-pricing-dialog";
import { useDiscountTiers, usePriceHistory, usePricingMatrix, usePricingMutation, usePricingProducts, usePricingSettings } from "./use-pricing";

/** % lợi nhuận: âm (bán lỗ) tô đỏ. */
export function MarginText({ value, className }: { value: number | null | undefined; className?: string }) {
  const loss = value !== null && value !== undefined && value < 0;
  return <span className={cn("tabular-nums", loss && "font-semibold text-destructive", className)}>{formatRate(value)}</span>;
}

const money = (value: number | null | undefined) => (value === null || value === undefined ? "—" : formatVnd(value));
const right = "text-right tabular-nums";
const modelColumn: Column<{ sku: string; name: string }> = {
  key: "model",
  header: "Mẫu",
  className: "min-w-40 whitespace-normal",
  cell: (row) => (
    <div>
      <p className="font-medium">{row.name}</p>
      <p className="text-xs text-muted-foreground">{row.sku}</p>
    </div>
  ),
};

/** Cột Danh mục (bảng đã xếp theo danh mục rồi theo giá, server sắp sẵn). */
const categoryColumn: Column<{ categoryName: string }> = {
  key: "category",
  header: "Danh mục",
  className: "min-w-32 whitespace-normal font-medium",
  cell: (row) => row.categoryName,
};

function usePricingList() {
  const params = useListParams();
  const filters = {
    search: params.get("search") || undefined,
    status: params.get("status") || undefined,
    categoryId: params.get("category") || undefined,
  };
  return { params, filters, list: usePricingProducts(filters) };
}

/** Lọc theo danh mục (tham số URL "category"), dùng chung cho Bảng giá, Giá vốn và ma trận Chiết khấu. */
function CategoryFilter({ params }: { params: ReturnType<typeof useListParams> }) {
  const categories = useCategories();
  return (
    <FilterSelect
      label="Lọc theo danh mục"
      allLabel="Tất cả danh mục"
      value={params.get("category")}
      options={categoryOptions(categories.data)}
      onChange={(category) => params.update({ category })}
    />
  );
}

function PricingToolbar({ params, actions }: { params: ReturnType<typeof useListParams>; actions?: ReactNode }) {
  return (
    <Toolbar>
      <SearchInput placeholder="Tìm tên mẫu, mã SKU" value={params.get("search")} onChange={(search) => params.update({ search })} />
      <CategoryFilter params={params} />
      <FilterSelect
        label="Lọc theo trạng thái"
        allLabel="Mọi trạng thái"
        value={params.get("status")}
        options={optionsFrom(PRODUCT_STATUS_LABELS)}
        onChange={(status) => params.update({ status })}
      />
      {actions}
    </Toolbar>
  );
}

/* ---------- 1. Bảng giá ---------- */

export function PriceListTab({ manages }: { manages: boolean }) {
  const { params, list } = usePricingList();
  const [editing, setEditing] = useState<PricingProduct | "new" | null>(null);
  const [toggling, setToggling] = useState<PricingProduct | null>(null);
  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const setStatus = usePricingMutation<{ id: number; status: string }>((body) => `/pricing/products/${body.id}/status`);

  const settings = usePricingSettings(manages).data;
  const rates = list.data?.[0]?.tierPrices.map((tier) => tier.rate) ?? [];
  const nowrap = cn(right, "whitespace-nowrap");
  const costColumn = (key: string, header: string, value: (costs: NonNullable<PricingProduct["costs"]>) => number, className?: string): Column<PricingProduct> => ({
    key,
    header,
    className: cn(nowrap, className),
    cell: (row) => money(row.costs ? value(row.costs) : null),
  });
  const carton = settings && !settings.includeCarton;

  const columns: Column<PricingProduct>[] = [
    categoryColumn,
    { ...modelColumn, cardTitle: true },
    { key: "unit", header: "ĐVT", className: "whitespace-nowrap", cell: (row) => row.unit },
    // Chi phí và giá gốc: server chỉ gửi cho Quản trị.
    ...(manages
      ? [
          costColumn("bulb", "Giá bóng", (c) => c.bulbCost),
          costColumn("box", "Vỏ hộp", (c) => c.boxCost),
          costColumn("carton", carton ? "Vỏ thùng (tắt)" : "Vỏ thùng", (c) => c.cartonShare, carton ? "text-muted-foreground" : undefined),
          costColumn("ops", "Vận hành", (c) => c.operatingCost),
          costColumn("ship", "Vận chuyển", (c) => c.shippingCost),
          costColumn("base", "Giá gốc", (c) => c.baseCost, "font-semibold"),
        ]
      : []),
    { key: "sale", header: "Giá niêm yết", className: nowrap, cell: (row) => formatVnd(row.salePrice) },
    {
      key: "dealer",
      header: "Giá đại lý",
      className: nowrap,
      cell: (row) => money(row.dealerPrice ?? row.salePrice),
    },
    { key: "npp", header: "Giá NPP", className: cn(nowrap, "font-medium"), cell: (row) => money(row.distributorPrice ?? row.salePrice) },
    ...rates.map((rate, index) => ({
      key: `npp-${index}`,
      header: `NPP −${formatRate(rate, rate * 100 % 1 ? 2 : 0)}`,
      className: nowrap,
      cell: (row: PricingProduct) => {
        const price = row.tierPrices[index]?.price;
        const loss = row.costs && price !== undefined && price < row.costs.baseCost;
        return <span className={cn(loss && "font-semibold text-destructive")}>{money(price)}</span>;
      },
    })),
    ...(manages
      ? [
          {
            key: "profit",
            header: "LN/bóng (NPP)",
            className: nowrap,
            cell: (row: PricingProduct) => (
              <span className={cn(row.costs && row.costs.distributor.profit < 0 && "font-semibold text-destructive")}>{money(row.costs?.distributor.profit)}</span>
            ),
          },
          { key: "margin", header: "% LN (NPP)", className: nowrap, cell: (row: PricingProduct) => <MarginText value={row.costs?.distributor.margin} /> },
          { key: "breakEven", header: "CK hoà vốn", className: nowrap, cell: (row: PricingProduct) => <MarginText value={row.costs?.breakEvenDiscount} /> },
        ]
      : []),
    { key: "status", header: "Trạng thái", cell: (row) => <ProductStatusBadge status={row.status} /> },
    ...(manages
      ? [
          {
            key: "actions",
            header: "",
            className: "w-px whitespace-nowrap",
            cell: (row: PricingProduct) => (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="outline" onClick={() => setEditing(row)}>
                  Sửa giá
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  title={row.status === "active" ? "Ngừng bán" : "Bán lại"}
                  aria-label={row.status === "active" ? `Ngừng bán ${row.name}` : `Bán lại ${row.name}`}
                  onClick={() => setToggling(row)}
                >
                  {row.status === "active" ? <Ban aria-hidden /> : <RotateCcw aria-hidden />}
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PricingToolbar
        params={params}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPrinting(true)}>
              <FileText aria-hidden />
              Xuất PDF theo danh mục
            </Button>
            <Button variant="outline" onClick={() => setExporting(true)}>
              <FileSpreadsheet aria-hidden />
              Xuất Excel cho khách
            </Button>
            {manages && (
              <Button onClick={() => setEditing("new")}>
                <Plus aria-hidden />
                Thêm mẫu
              </Button>
            )}
          </div>
        }
      />
      <p className="mb-3 text-sm text-muted-foreground">
        {manages
          ? "Giá gốc = giá bóng + vỏ hộp + vỏ thùng (nếu bật) + vận hành + vận chuyển. Cột NPP −% là giá NPP sau từng mức chiết khấu; số đỏ là thấp hơn giá gốc. Kéo ngang để xem hết các cột."
          : "Giá bán (₫) theo loại khách. Cột NPP −% là giá NPP sau từng mức chiết khấu theo giá trị đơn."}
      </p>
      <DataTable
        columns={columns}
        rows={list.data}
        rowKey={(row) => row.productId}
        isLoading={list.isPending}
        error={list.error}
        onRetry={() => list.refetch()}
        emptyTitle="Chưa có mẫu trong bảng giá"
        emptyDescription={manages ? "Bấm Thêm mẫu để đưa sản phẩm có sẵn vào bảng giá." : "Không có mẫu nào phù hợp."}
      />
      {printing && (
        <PriceListDialog source="pricing" search={params.get("search") || ""} categoryId={params.get("category") || ""} onClose={() => setPrinting(false)} />
      )}
      {exporting && (
        <ExportPriceSheetDialog
          search={params.get("search") || undefined}
          categoryId={params.get("category") || undefined}
          onClose={() => setExporting(false)}
        />
      )}
      {editing && <ProductPricingDialog product={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      {toggling && (
        <ConfirmDialog
          open
          title={toggling.status === "active" ? `Ngừng bán ${toggling.name}?` : `Bán lại ${toggling.name}?`}
          description={
            toggling.status === "active"
              ? "Mẫu chuyển sang Ngừng kinh doanh: không còn trong ma trận chiết khấu và màn Tính báo giá. Giá và lịch sử vẫn giữ."
              : "Mẫu chuyển lại Đang kinh doanh."
          }
          confirmLabel={toggling.status === "active" ? "Ngừng bán" : "Bán lại"}
          successMessage="Đã đổi trạng thái"
          onConfirm={() => setStatus.mutateAsync({ id: toggling.productId, status: toggling.status === "active" ? "discontinued" : "active" })}
          onClose={() => setToggling(null)}
        />
      )}
    </>
  );
}

/* ---------- 2. Giá vốn & lợi nhuận ---------- */

export function CostTab() {
  const { params, list } = usePricingList();
  const settings = usePricingSettings();
  const s = settings.data;
  const columns: Column<PricingProduct>[] = [
    categoryColumn,
    { ...modelColumn, cardTitle: true },
    { key: "bulb", header: "Giá bóng", className: right, cell: (row) => money(row.costs?.bulbCost) },
    { key: "box", header: "Vỏ hộp", className: right, cell: (row) => money(row.costs?.boxCost) },
    {
      key: "carton",
      header: s && !s.includeCarton ? "Vỏ thùng (đang tắt)" : "Vỏ thùng",
      className: right,
      cell: (row) => (
        <span className={cn(s && !s.includeCarton && "text-muted-foreground line-through")}>{money(row.costs?.cartonCost)}</span>
      ),
    },
    { key: "ops", header: "Vận hành + vận chuyển", className: cn(right, "hidden lg:table-cell"), cell: (row) => money(row.costs ? row.costs.operatingCost + row.costs.shippingCost : null) },
    { key: "base", header: "Giá gốc", className: cn(right, "font-semibold"), cell: (row) => money(row.costs?.baseCost) },
    {
      key: "npp",
      header: "NPP: lợi nhuận / bóng",
      className: right,
      cell: (row) => (
        <div>
          <p className={cn(row.costs && row.costs.distributor.profit < 0 && "text-destructive")}>{money(row.costs?.distributor.profit)}</p>
          <MarginText value={row.costs?.distributor.margin} className="text-xs" />
          <p className="text-xs text-muted-foreground">giá {money(row.costs?.distributor.price)}</p>
        </div>
      ),
    },
    { key: "dealer", header: "% LN đại lý", className: right, cell: (row) => <MarginText value={row.costs?.dealer.margin} /> },
    { key: "retail", header: "% LN khách lẻ", className: right, cell: (row) => <MarginText value={row.costs?.retail.margin} /> },
  ];
  return (
    <>
      <PricingToolbar params={params} />
      <p className="mb-3 text-sm text-muted-foreground">
        Giá gốc = giá bóng + vỏ hộp + vỏ thùng (nếu bật) + vận hành + vận chuyển. % lợi nhuận = lợi nhuận / giá gốc. Đổi chi phí chung ở tab Thông số chung.
      </p>
      <DataTable columns={columns} rows={list.data} rowKey={(row) => row.productId} isLoading={list.isPending} error={list.error} onRetry={() => list.refetch()} />
    </>
  );
}

/* ---------- 3. Chiết khấu ---------- */

type TierDraft = { minOrderValue: number | undefined; percent: number | undefined };

export function DiscountTab() {
  const params = useListParams();
  const tiers = useDiscountTiers();
  const matrix = usePricingMatrix(params.get("category") || undefined);
  return (
    <div className="space-y-6">
      {tiers.error ? <ErrorState description={tiers.error.message} onRetry={() => tiers.refetch()} /> : tiers.data ? <TierEditor tiers={tiers.data} /> : <Skeleton className="h-48 w-full" />}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">% lợi nhuận theo mức chiết khấu NPP</CardTitle>
          <p className="text-sm text-muted-foreground">Tính trên giá NPP sau chiết khấu. Ô đỏ là bán lỗ. Cột cuối là chiết khấu tối đa để hoà vốn.</p>
        </CardHeader>
        <CardContent className="space-y-3">
          <CategoryFilter params={params} />
          <MatrixTable matrix={matrix.data} loading={matrix.isPending} error={matrix.error} onRetry={() => matrix.refetch()} />
        </CardContent>
      </Card>
    </div>
  );
}

function TierEditor({ tiers }: { tiers: DiscountTier[] }) {
  const initial = () => tiers.map((tier) => ({ minOrderValue: tier.minOrderValue, percent: rateToPercent(tier.rate) }));
  const [rows, setRows] = useState<TierDraft[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const save = usePricingMutation<{ tiers: DiscountTier[] }>(() => "/pricing/discount-tiers");
  const update = (index: number, change: Partial<TierDraft>) => setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));

  const submit = () => {
    if (rows.some((row) => row.minOrderValue === undefined || row.percent === undefined)) {
      setError("Nhập đủ giá trị đơn và % chiết khấu cho mọi mức");
      return;
    }
    setError(null);
    save.mutate(
      { tiers: rows.map((row) => ({ minOrderValue: row.minOrderValue!, rate: percentToRate(row.percent!) })) },
      {
        onSuccess: () => toast.success("Đã lưu các mức chiết khấu"),
        onError: (failure) => setError(failure instanceof ApiClientError && failure.fields ? Object.values(failure.fields)[0]! : failure.message),
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Chiết khấu thêm cho NPP theo giá trị đơn</CardTitle>
        <p className="text-sm text-muted-foreground">So với tiền hàng trước chiết khấu (chưa VAT). Đơn đạt mức nào thì áp % của mức cao nhất đạt được.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {rows.map((row, index) => (
          <div key={index} className="grid grid-cols-[1fr_7rem_auto] items-end gap-2">
            <div className="space-y-1">
              {index === 0 && <Label className="text-xs">Đơn từ (₫)</Label>}
              <NumberInput aria-label={`Giá trị đơn mức ${index + 1}`} value={row.minOrderValue} onChange={(minOrderValue) => update(index, { minOrderValue })} />
            </div>
            <div className="space-y-1">
              {index === 0 && <Label className="text-xs">Chiết khấu (%)</Label>}
              <PercentInput aria-label={`% chiết khấu mức ${index + 1}`} value={row.percent} onChange={(percent) => update(index, { percent })} />
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Xoá mức ${index + 1}`}
              disabled={rows.length === 1}
              onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="outline" disabled={rows.length >= 10} onClick={() => setRows((current) => [...current, { minOrderValue: undefined, percent: undefined }])}>
            <Plus aria-hidden />
            Thêm mức
          </Button>
          <Button onClick={submit} disabled={save.isPending}>
            <Save aria-hidden />
            {save.isPending ? "Đang lưu…" : "Lưu các mức"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

type MatrixRow = PricingMatrix["rows"][number];

function MatrixTable({ matrix, loading, error, onRetry }: { matrix?: PricingMatrix; loading: boolean; error: Error | null; onRetry: () => void }) {
  const columns: Column<MatrixRow>[] = [
    categoryColumn,
    { ...modelColumn, cardTitle: true },
    {
      key: "cost",
      header: "Giá gốc / NPP",
      className: right,
      cell: (row) => (
        <div>
          <p>{formatVnd(row.baseCost)}</p>
          <p className="text-xs text-muted-foreground">NPP {money(row.distributorPrice)}</p>
        </div>
      ),
    },
    ...(matrix?.rates ?? []).map((rate, index) => ({
      key: `rate-${index}`,
      header: `CK ${formatRate(rate, rate * 100 % 1 ? 2 : 0)}`,
      className: right,
      cell: (row: MatrixRow) => {
        const cell = row.cells[index]!;
        const loss = cell.profit < 0;
        return (
          <div className={cn("rounded-md px-2 py-1", loss && "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300")} title={`Giá ${formatVnd(cell.price)} · lợi nhuận ${formatVnd(cell.profit)}/bóng`}>
            <MarginText value={cell.margin} className={loss ? "text-inherit" : undefined} />
            <p className="text-xs opacity-70">{formatVnd(cell.price)}</p>
          </div>
        );
      },
    })),
    {
      key: "breakEven",
      header: "CK tối đa hoà vốn",
      className: cn(right, "font-semibold"),
      cell: (row) => <MarginText value={row.breakEvenDiscount} />,
    },
  ];
  return <DataTable columns={columns} rows={matrix?.rows} rowKey={(row) => row.productId} isLoading={loading} error={error} onRetry={onRetry} emptyTitle="Chưa có mẫu đang kinh doanh" />;
}

/* ---------- 5. Thông số chung ---------- */

export function SettingsTab() {
  const settings = usePricingSettings();
  if (settings.error) return <ErrorState description={settings.error.message} onRetry={() => settings.refetch()} />;
  if (!settings.data) return <Skeleton className="h-72 w-full" />;
  return <SettingsForm settings={settings.data} />;
}

type SettingsDraft = { operatingCost?: number; shippingCost?: number; includeCarton: boolean; dealerPercent?: number };

function SettingsForm({ settings }: { settings: PricingSettings }) {
  const [draft, setDraft] = useState<SettingsDraft>({
    operatingCost: settings.operatingCost,
    shippingCost: settings.shippingCost,
    includeCarton: settings.includeCarton,
    dealerPercent: rateToPercent(settings.dealerRatio),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = usePricingMutation<PricingSettings>(() => "/pricing/settings");
  const set = (change: Partial<SettingsDraft>) => setDraft((current) => ({ ...current, ...change }));

  const submit = () => {
    const missing: Record<string, string> = {};
    for (const key of ["operatingCost", "shippingCost", "dealerPercent"] as const) if (draft[key] === undefined) missing[key] = "Vui lòng nhập";
    setErrors(missing);
    if (Object.keys(missing).length) return;
    save.mutate(
      {
        operatingCost: draft.operatingCost!,
        shippingCost: draft.shippingCost!,
        includeCarton: draft.includeCarton,
        dealerRatio: percentToRate(draft.dealerPercent!),
      },
      {
        onSuccess: () => toast.success("Đã lưu thông số chung"),
        onError: (failure) => {
          const fields = failure instanceof ApiClientError ? failure.fields ?? {} : {};
          setErrors({
            operatingCost: fields.operatingCost ?? "",
            shippingCost: fields.shippingCost ?? "",
            dealerPercent: fields.dealerRatio ?? "",
          });
          toast.error(failure.message);
        },
      },
    );
  };

  const field = (key: keyof typeof errors, label: string, hint: string, input: ReactNode) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {input}
      <p className={errors[key] ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{errors[key] || hint}</p>
    </div>
  );

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle className="text-base">Thông số chung</CardTitle>
        <p className="text-sm text-muted-foreground">Áp cho mọi mẫu. Đổi tỷ lệ giá đại lý sẽ tính lại giá đại lý của các mẫu trong bảng giá (phiếu xuất kho dùng giá này). Mọi thay đổi đều lưu lịch sử.</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {field("operatingCost", "Chi phí vận hành (₫/bóng)", "Cộng vào giá gốc mỗi bóng", <NumberInput aria-label="Chi phí vận hành" value={draft.operatingCost} onChange={(operatingCost) => set({ operatingCost })} />)}
          {field("shippingCost", "Chi phí vận chuyển (₫/bóng)", "Cộng vào giá gốc mỗi bóng", <NumberInput aria-label="Chi phí vận chuyển" value={draft.shippingCost} onChange={(shippingCost) => set({ shippingCost })} />)}
          {field("dealerPercent", "Giá đại lý (% giá niêm yết)", "Giá đại lý = giá niêm yết × tỷ lệ này", <PercentInput aria-label="Tỷ lệ giá đại lý" value={draft.dealerPercent} onChange={(dealerPercent) => set({ dealerPercent })} />)}
        </div>
        <div className="flex items-start gap-2.5 rounded-lg border p-3">
          <input id="include-carton" type="checkbox" className="mt-0.5 size-4 accent-primary" checked={draft.includeCarton} onChange={(event) => set({ includeCarton: event.target.checked })} />
          <Label htmlFor="include-carton" className="block font-normal leading-snug">
            <span className="font-medium">Tính vỏ thùng vào giá gốc</span>
            <span className="block text-muted-foreground">Bỏ tick thì giá gốc không cộng vỏ thùng.</span>
          </Label>
        </div>
        <Button onClick={submit} disabled={save.isPending}>
          <Save aria-hidden />
          {save.isPending ? "Đang lưu…" : "Lưu thông số"}
        </Button>
      </CardContent>
    </Card>
  );
}

/* ---------- Lịch sử sửa giá ---------- */

const FIELD_LABELS: Record<string, string> = {
  salePrice: "Giá niêm yết",
  distributorPrice: "Giá NPP",
  dealerPrice: "Giá đại lý",
  bulbCost: "Giá bóng",
  boxCost: "Vỏ hộp",
  cartonCost: "Vỏ thùng",
  status: "Trạng thái",
  operatingCost: "Chi phí vận hành",
  shippingCost: "Chi phí vận chuyển",
  boxRatio: "Tỷ lệ vỏ hộp",
  includeCarton: "Tính vỏ thùng",
  dealerRatio: "Tỷ lệ giá đại lý",
  tiers: "Mức chiết khấu NPP",
};

function formatValue(field: string, value: string | null): string {
  if (value === null) return "—";
  if (field === "status") return PRODUCT_STATUS_LABELS[value as keyof typeof PRODUCT_STATUS_LABELS] ?? value;
  if (field === "includeCarton") return value === "true" ? "Có" : "Không";
  if (field === "boxRatio" || field === "dealerRatio") return formatRate(Number(value), 0);
  if (field === "tiers") {
    try {
      return (JSON.parse(value) as DiscountTier[]).map((tier) => `từ ${formatNumber(tier.minOrderValue)} ₫: ${formatRate(tier.rate, 0)}`).join("; ");
    } catch {
      return value;
    }
  }
  return formatVnd(Number(value));
}

export function HistoryTab() {
  const params = useListParams();
  const history = usePriceHistory(Number(params.get("page")) || 1);
  const columns: Column<PriceChange>[] = [
    { key: "at", header: "Thời gian", className: "whitespace-nowrap", cell: (row) => formatDateTime(row.changedAt) },
    {
      key: "what",
      header: "Nội dung",
      className: "min-w-40 whitespace-normal",
      cell: (row) => (
        <div>
          <p className="font-medium">{FIELD_LABELS[row.field] ?? row.field}</p>
          <p className="text-xs text-muted-foreground">{row.scope === "product" ? `${row.sku ?? "Sản phẩm đã xoá"} · ${row.productName ?? ""}` : row.scope === "settings" ? "Thông số chung" : "Chiết khấu"}</p>
        </div>
      ),
    },
    { key: "old", header: "Giá cũ", className: "whitespace-normal tabular-nums", cell: (row) => formatValue(row.field, row.oldValue) },
    { key: "new", header: "Giá mới", className: "whitespace-normal font-medium tabular-nums", cell: (row) => formatValue(row.field, row.newValue) },
    { key: "by", header: "Người sửa", cell: (row) => row.changedBy ?? "—" },
  ];
  return (
    <DataTable
      columns={columns}
      rows={history.data?.items}
      rowKey={(row) => row.id}
      pagination={history.data?.pagination}
      params={params}
      isLoading={history.isPending}
      error={history.error}
      onRetry={() => history.refetch()}
      emptyTitle="Chưa có lần sửa giá nào"
    />
  );
}
