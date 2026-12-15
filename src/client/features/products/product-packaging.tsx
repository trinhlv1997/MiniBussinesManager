import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PackageOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { formatVnd } from "@shared/format";
import { MAX_PACKAGING_LINES, packagingCostOf } from "@shared/packaging";
import { canManageCatalog } from "@shared/permissions";
import type { ProductDetail, ProductPackaging } from "@shared/types";
import { FormDialog } from "@/components/common/dialogs";
import { ErrorState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/features/auth/use-auth";
import { PACKAGING, formatQuantity, usePackagingOptions } from "@/features/packaging/packaging-dialogs";
import { apiRequest } from "@/lib/api";
import { refreshAfterChange } from "@/lib/resource";
import { PRODUCTS } from "./product-dialogs";

const packagingKey = (productId: number) => [PRODUCTS.key, "packaging", productId];

/** "Bao bì đi kèm" trong chi tiết sản phẩm: định mức cho 1 đơn vị và chi phí bao bì (đã nằm trong giá nhập). */
export function ProductPackagingSection({ product }: { product: ProductDetail }) {
  const { data: me } = useSession();
  const manages = me ? canManageCatalog(me.role) : false;
  const [editing, setEditing] = useState(false);
  const query = useQuery({
    queryKey: packagingKey(product.id),
    queryFn: () => apiRequest<ProductPackaging>(`${PRODUCTS.path}/${product.id}/packaging`),
  });
  const data = query.data;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-medium">
          <PackageOpen aria-hidden className="size-4 text-muted-foreground" />
          Bao bì đi kèm (cho 1 {product.unit.toLowerCase()})
        </h3>
        {manages && data && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            <Pencil aria-hidden />
            Sửa định mức
          </Button>
        )}
      </div>
      {query.isPending && <Skeleton className="h-16 w-full" />}
      {query.error && <ErrorState description={query.error.message} onRetry={() => query.refetch()} />}
      {data && data.lines.length === 0 && (
        <p className="text-sm text-muted-foreground">Chưa khai báo bao bì cho sản phẩm này.</p>
      )}
      {data && data.lines.length > 0 && (
        <div className="rounded-lg border text-sm">
          <ul className="divide-y">
            {data.lines.map((line) => (
              <li key={line.itemId} className="flex items-center justify-between gap-3 p-2.5">
                <span className="min-w-0">
                  {line.name} <span className="text-xs text-muted-foreground">· {line.code}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  {formatQuantity(line.quantity)} {line.unit}
                  {line.cost !== null && <span className="block text-xs text-muted-foreground">{formatVnd(line.cost)}</span>}
                </span>
              </li>
            ))}
          </ul>
          {data.totalCost !== null && (
            <div className="space-y-0.5 border-t bg-muted/40 p-2.5">
              <p className="flex justify-between font-medium">
                <span>Chi phí bao bì / {product.unit.toLowerCase()}</span>
                <span className="tabular-nums">{formatVnd(data.totalCost)}</span>
              </p>
              {product.costPrice !== null && (
                <p className="flex justify-between text-xs text-muted-foreground">
                  <span>Giá nhập {formatVnd(product.costPrice)} đã gồm bao bì → giá hàng chưa gồm bao bì</span>
                  <span className="tabular-nums">{formatVnd(Math.max(0, product.costPrice - data.totalCost))}</span>
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {editing && data && <PackagingEditor product={product} current={data} onClose={() => setEditing(false)} />}
    </section>
  );
}

type Row = { key: number; itemId: string; quantity: string };
const parseQuantity = (text: string) => Number(text.trim().replace(",", "."));

function PackagingEditor({ product, current, onClose }: { product: ProductDetail; current: ProductPackaging; onClose: () => void }) {
  const client = useQueryClient();
  const options = usePackagingOptions();
  const [rows, setRows] = useState<Row[]>(() =>
    current.lines.map((line, index) => ({ key: index, itemId: String(line.itemId), quantity: formatQuantity(line.quantity) })),
  );
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (lines: { itemId: number; quantity: number }[]) =>
      apiRequest<ProductPackaging>(`${PRODUCTS.path}/${product.id}/packaging`, { method: "PUT", body: { lines } }),
    onSuccess: () => refreshAfterChange(client, PRODUCTS.key, PACKAGING.key),
  });

  const items = options.data ?? [];
  const itemOf = (id: string) => items.find((item) => String(item.id) === id);
  const seesCost = items.every((item) => item.unitCost !== null);
  const total = packagingCostOf(
    rows.flatMap((row) => {
      const item = itemOf(row.itemId);
      const quantity = parseQuantity(row.quantity);
      return item?.unitCost != null && quantity > 0 ? [{ quantity, unitCost: item.unitCost }] : [];
    }),
  );
  const update = (key: number, change: Partial<Row>) => setRows((all) => all.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const filled = rows.filter((row) => row.itemId || row.quantity.trim());
    const invalid = filled.find((row) => !row.itemId || !(parseQuantity(row.quantity) > 0));
    if (invalid) return setError("Mỗi dòng cần chọn bao bì và nhập số lượng lớn hơn 0.");
    const lines = filled.map((row) => ({ itemId: Number(row.itemId), quantity: parseQuantity(row.quantity) }));
    save.mutate(lines, {
      onSuccess: () => {
        toast.success("Đã lưu định mức bao bì");
        onClose();
      },
      onError: (failure) => setError(failure.message),
    });
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      title={`Bao bì đi kèm: ${product.name}`}
      description={`Số lượng bao bì dùng cho 1 ${product.unit.toLowerCase()} sản phẩm. Cho phép số lẻ, ví dụ 0,5 mét băng keo.`}
      error={error}
      pending={save.isPending}
      onSubmit={submit}
    >
      {options.error && <ErrorState description={options.error.message} onRetry={() => options.refetch()} />}
      {options.data && items.length === 0 && (
        <p className="text-sm text-muted-foreground">Chưa có bao bì nào. Vào màn Bao bì để thêm trước.</p>
      )}
      <ul className="space-y-2">
        {rows.map((row) => {
          const item = itemOf(row.itemId);
          const taken = new Set(rows.filter((other) => other.key !== row.key).map((other) => other.itemId));
          return (
            <li key={row.key} className="flex items-end gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <Select value={row.itemId} onValueChange={(itemId) => update(row.key, { itemId })}>
                  <SelectTrigger className="w-full" aria-label="Bao bì">
                    <SelectValue placeholder="Chọn bao bì" />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((option) => (
                      <SelectItem key={option.id} value={String(option.id)} disabled={taken.has(String(option.id))}>
                        {option.name} · {option.code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="w-28 shrink-0">
                <Input
                  inputMode="decimal"
                  aria-label="Số lượng"
                  placeholder="SL"
                  className="tabular-nums"
                  value={row.quantity}
                  onChange={(event) => update(row.key, { quantity: event.target.value.replace(/[^\d.,]/g, "") })}
                />
              </div>
              <span className="w-12 shrink-0 pb-2 text-xs text-muted-foreground">{item?.unit ?? ""}</span>
              <Button type="button" variant="ghost" size="icon" aria-label="Bỏ dòng" onClick={() => setRows((all) => all.filter((other) => other.key !== row.key))}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= MAX_PACKAGING_LINES || items.length === 0}
          onClick={() => setRows((all) => [...all, { key: Math.max(0, ...all.map((row) => row.key)) + 1, itemId: "", quantity: "1" }])}
        >
          <Plus aria-hidden />
          Thêm bao bì
        </Button>
        {seesCost && rows.length > 0 && (
          <p className="text-sm">
            Chi phí bao bì: <span className="font-medium tabular-nums">{formatVnd(total)}</span> / {product.unit.toLowerCase()}
          </p>
        )}
      </div>
    </FormDialog>
  );
}
