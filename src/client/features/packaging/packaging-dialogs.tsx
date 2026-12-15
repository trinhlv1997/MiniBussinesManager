import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import type { Paginated } from "@shared/api";
import { formatDate, formatNumber, formatVnd, vnToday } from "@shared/format";
import { PACKAGING_MOVEMENT_LABELS, PACKAGING_UNITS, type PackagingMovementType } from "@shared/packaging";
import { canManageCatalog } from "@shared/permissions";
import type { PackagingDetail, PackagingItem, PackagingMovement } from "@shared/types";
import {
  packagingMovementSchema,
  packagingSchema,
  type PackagingFormValues,
  type PackagingInput,
  type PackagingMovementFormValues,
  type PackagingMovementInput,
} from "@shared/validation/packaging";
import { AppDialog, DetailGrid, FormDialog } from "@/components/common/dialogs";
import { DateField, NumberField, SelectField, TextareaField } from "@/components/common/form-controls";
import { FormField } from "@/components/common/form-field";
import { optionsFrom } from "@/components/common/list-controls";
import { ErrorState, PageSkeleton } from "@/components/common/states";
import { StatusBadge, StockBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/use-auth";
import { RecordHistory } from "@/features/audit/record-history";
import { useAuthorshipItems, useUserNames } from "@/features/users/use-user-names";
import { useSaveForm } from "@/hooks/use-save-form";
import { apiRequest } from "@/lib/api";
import { applyServerErrors } from "@/lib/form-errors";
import { refreshAfterChange, useResourceDetail, useSaveResource } from "@/lib/resource";

export const PACKAGING = { key: "packaging", path: "/packaging" };

/** Số lượng có thể lẻ (định mức 0,5 m băng keo): hiện theo kiểu Việt Nam, tối đa 2 chữ số thập phân. */
export const formatQuantity = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Tất cả bao bì (ít, tối đa 100) để chọn trong định mức sản phẩm. */
export function usePackagingOptions() {
  return useQuery({
    queryKey: [PACKAGING.key, "options"],
    queryFn: () => apiRequest<Paginated<PackagingItem>>(`${PACKAGING.path}?pageSize=100&sort=name&dir=asc`),
    select: (page) => page.items,
    staleTime: 60 * 1000,
  });
}

function PackagingForm({ item, onClose }: { item?: PackagingDetail; onClose: () => void }) {
  const form = useForm<PackagingFormValues, unknown, PackagingInput>({
    resolver: zodResolver(packagingSchema),
    defaultValues: {
      code: item?.code ?? "",
      name: item?.name ?? "",
      unit: item?.unit ?? "Cái",
      unitCost: item?.unitCost ?? 0,
      supplier: item?.supplier ?? "",
      minStock: item?.minStock ?? 0,
      note: item?.note ?? "",
    },
  });
  const { errors } = form.formState;
  const { save, formError, pending } = useSaveForm({
    mutation: useSaveResource(PACKAGING.key, PACKAGING.path, ["products"]),
    id: item?.id,
    setError: form.setError,
    successMessage: item ? "Đã cập nhật bao bì" : "Đã thêm bao bì",
    onDone: onClose,
  });
  const units = [...PACKAGING_UNITS, ...(item && !(PACKAGING_UNITS as readonly string[]).includes(item.unit) ? [item.unit] : [])].map(
    (unit) => ({ value: unit, label: unit }),
  );

  return (
    <FormDialog
      open
      onClose={onClose}
      title={item ? "Chỉnh sửa bao bì" : "Thêm bao bì"}
      description="Số lượng tồn chỉ thay đổi qua Nhập bao bì, Xuất dùng hoặc Kiểm kê."
      error={formError}
      pending={pending}
      onSubmit={form.handleSubmit(save)}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Tên bao bì" placeholder="Ví dụ: Hộp giấy bóng đèn 9W" error={errors.name} {...form.register("name")} />
        <FormField label="Mã bao bì" placeholder="Để trống để tự tạo" error={errors.code} {...form.register("code")} />
        <SelectField control={form.control} name="unit" label="Đơn vị tính" options={units} />
        <NumberField control={form.control} name="unitCost" label="Đơn giá (₫)" hint="Tự cập nhật theo giá của lần nhập gần nhất" />
        <FormField label="Nhà cung cấp" error={errors.supplier} {...form.register("supplier")} />
        <NumberField control={form.control} name="minStock" label="Tồn tối thiểu" hint="Còn ít hơn hoặc bằng số này thì báo Sắp hết" />
      </div>
      <TextareaField label="Ghi chú" placeholder="Kích thước, chất liệu, quy cách…" error={errors.note} {...form.register("note")} />
    </FormDialog>
  );
}

const useDetail = (id?: number) => useResourceDetail<PackagingDetail>(PACKAGING.key, PACKAGING.path, id);

export function PackagingFormDialog({ id, onClose }: { id?: number; onClose: () => void }) {
  const detail = useDetail(id);
  if (!id) return <PackagingForm onClose={onClose} />;
  if (detail.data) return <PackagingForm item={detail.data} onClose={onClose} />;
  return (
    <AppDialog open onClose={onClose} title="Chỉnh sửa bao bì">
      {detail.error ? <ErrorState description={detail.error.message} /> : <PageSkeleton />}
    </AppDialog>
  );
}

export const MOVEMENT_ICONS: Record<PackagingMovementType, typeof ArrowDownToLine> = {
  import: ArrowDownToLine,
  export: ArrowUpFromLine,
  adjust: ClipboardCheck,
};

/** Nhập bao bì / Xuất dùng / Kiểm kê một loại bao bì. */
export function PackagingMovementDialog({
  item,
  type,
  onClose,
}: {
  item: Pick<PackagingItem, "id" | "code" | "name" | "unit" | "quantity" | "unitCost">;
  type: PackagingMovementType;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PackagingMovementFormValues, unknown, PackagingMovementInput>({
    resolver: zodResolver(packagingMovementSchema),
    defaultValues: {
      type,
      quantity: type === "adjust" ? item.quantity : undefined,
      unitCost: type === "import" ? item.unitCost : null,
      movementDate: vnToday(),
      note: "",
    },
  });
  const current = useWatch({ control: form.control, name: "type" });
  const quantity = useWatch({ control: form.control, name: "quantity" });
  const save = useMutation({
    mutationFn: (body: PackagingMovementInput) => apiRequest<PackagingDetail>(`${PACKAGING.path}/${item.id}/movements`, { method: "POST", body }),
    onSuccess: () => refreshAfterChange(client, PACKAGING.key),
  });
  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    save.mutate(values, {
      onSuccess: () => {
        toast.success(`Đã ghi ${PACKAGING_MOVEMENT_LABELS[values.type].toLowerCase()}`);
        onClose();
      },
      onError: (error) => setFormError(applyServerErrors(error, form.setError)),
    });
  });

  const after =
    typeof quantity === "number"
      ? current === "adjust"
        ? quantity
        : item.quantity + (current === "import" ? quantity : -quantity)
      : null;

  return (
    <FormDialog
      open
      onClose={onClose}
      title={`${PACKAGING_MOVEMENT_LABELS[current]}: ${item.name}`}
      description={`Mã ${item.code} · Tồn hiện tại ${formatNumber(item.quantity)} ${item.unit}`}
      error={formError}
      pending={save.isPending}
      onSubmit={onSubmit}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField control={form.control} name="type" label="Loại phiếu" options={optionsFrom(PACKAGING_MOVEMENT_LABELS)} />
        <DateField control={form.control} name="movementDate" label="Ngày" />
        <NumberField
          control={form.control}
          name="quantity"
          label={current === "adjust" ? `Số đếm thực tế (${item.unit})` : `Số lượng (${item.unit})`}
          hint={current === "adjust" ? "Hệ thống ghi phần chênh lệch so với tồn hiện tại" : undefined}
        />
        {current === "import" && item.unitCost !== null && (
          <NumberField control={form.control} name="unitCost" label="Đơn giá nhập (₫)" hint="Để trống nếu giữ đơn giá hiện tại" />
        )}
      </div>
      <TextareaField
        label="Ghi chú"
        placeholder={current === "export" ? "Ví dụ: đóng gói lô 200 bóng LED 9W" : current === "import" ? "Ví dụ: số hoá đơn, nhà cung cấp" : "Lý do chênh lệch"}
        error={form.formState.errors.note}
        {...form.register("note")}
      />
      {after !== null && (
        <p className={after < 0 ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          Tồn sau khi ghi: <span className="font-medium tabular-nums">{formatNumber(after)} {item.unit}</span>
          {after < 0 && " (không đủ để xuất)"}
        </p>
      )}
    </FormDialog>
  );
}

const MOVEMENT_TONES: Record<PackagingMovementType, "import" | "export" | "neutral"> = { import: "import", export: "export", adjust: "neutral" };

function MovementHistory({ itemId, unit }: { itemId: number; unit: string }) {
  const [pageSize, setPageSize] = useState(10);
  const nameOf = useUserNames();
  const history = useQuery({
    queryKey: [PACKAGING.key, "movements", itemId, pageSize],
    queryFn: () => apiRequest<Paginated<PackagingMovement>>(`${PACKAGING.path}/${itemId}/movements?pageSize=${pageSize}`),
    placeholderData: (previous) => previous,
  });
  const rows = history.data?.items ?? [];
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">Lịch sử nhập / xuất</h3>
      {history.error && <ErrorState description={history.error.message} onRetry={() => history.refetch()} />}
      {history.data && rows.length === 0 && <p className="text-sm text-muted-foreground">Chưa có lần nhập / xuất nào.</p>}
      {rows.length > 0 && (
        <ul className="divide-y rounded-lg border text-sm">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 p-2.5">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={MOVEMENT_TONES[row.type]}>{PACKAGING_MOVEMENT_LABELS[row.type]}</StatusBadge>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(row.movementDate)}
                    {nameOf(row.createdBy) && ` · ${nameOf(row.createdBy)}`}
                  </span>
                </div>
                {row.note && <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.note}</p>}
              </div>
              <div className="text-right tabular-nums">
                <p className={row.quantityDelta < 0 ? "font-medium text-orange-700 dark:text-orange-400" : "font-medium text-blue-700 dark:text-blue-400"}>
                  {row.quantityDelta > 0 ? "+" : ""}
                  {formatNumber(row.quantityDelta)} {unit}
                </p>
                <p className="text-xs text-muted-foreground">
                  Tồn {formatNumber(row.balanceAfter)}
                  {row.unitCost !== null && ` · ${formatVnd(row.unitCost)}/${unit}`}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {history.data && history.data.pagination.total > rows.length && (
        <Button variant="outline" size="sm" disabled={history.isFetching} onClick={() => setPageSize((size) => Math.min(100, size + 20))}>
          Xem thêm ({formatNumber(history.data.pagination.total - rows.length)})
        </Button>
      )}
    </section>
  );
}

export function PackagingDetailDialog({
  id,
  onClose,
  onMove,
}: {
  id: number;
  onClose: () => void;
  onMove: (item: PackagingDetail, type: PackagingMovementType) => void;
}) {
  const { data, error } = useDetail(id);
  const authorship = useAuthorshipItems();
  const { data: me } = useSession();
  const manages = me ? canManageCatalog(me.role) : false;
  return (
    <AppDialog
      open
      onClose={onClose}
      title={data?.name ?? "Chi tiết bao bì"}
      footer={
        data && manages ? (
          <div className="flex flex-wrap justify-end gap-2">
            {(["adjust", "export", "import"] as const).map((type) => {
              const Icon = MOVEMENT_ICONS[type];
              return (
                <Button key={type} variant={type === "import" ? "default" : "outline"} onClick={() => onMove(data, type)}>
                  <Icon aria-hidden />
                  {PACKAGING_MOVEMENT_LABELS[type]}
                </Button>
              );
            })}
          </div>
        ) : undefined
      }
    >
      {error && <ErrorState description={error.message} />}
      {!data && !error && <PageSkeleton />}
      {data && (
        <div className="space-y-5">
          <DetailGrid
            items={[
              ["Mã bao bì", data.code],
              ["Đơn vị tính", data.unit],
              ["Số lượng tồn", `${formatNumber(data.quantity)} ${data.unit}`],
              ["Tình trạng tồn", <StockBadge key="stock" status={data.stockStatus} />],
              ["Tồn tối thiểu", formatNumber(data.minStock)],
              ["Nhà cung cấp", data.supplier],
              ...(data.unitCost === null
                ? []
                : ([
                    ["Đơn giá", formatVnd(data.unitCost)],
                    ["Giá trị tồn", formatVnd(data.quantity * data.unitCost)],
                  ] as [string, string][])),
              ["Ghi chú", data.note],
              ...authorship(data),
            ]}
          />
          <section className="space-y-2">
            <h3 className="text-sm font-medium">Dùng cho sản phẩm ({data.products.length})</h3>
            {data.products.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có sản phẩm nào khai báo bao bì này. Khai báo ở chi tiết sản phẩm → Bao bì đi kèm.</p>
            ) : (
              <ul className="divide-y rounded-lg border text-sm">
                {data.products.map((product) => (
                  <li key={product.productId} className="flex items-center justify-between gap-3 p-2.5">
                    <span className="min-w-0">
                      {product.name} <span className="text-xs text-muted-foreground">· {product.sku}</span>
                    </span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {formatQuantity(product.quantity)} {data.unit} / {product.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <MovementHistory itemId={data.id} unit={data.unit} />
          <RecordHistory entityType="packaging" entityId={data.id} />
        </div>
      )}
    </AppDialog>
  );
}
