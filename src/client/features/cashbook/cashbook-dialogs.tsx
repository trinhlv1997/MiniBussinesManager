import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { CASHBOOK_TYPE_LABELS, PAYMENT_METHOD_LABELS, type CashbookType } from "@shared/cashbook";
import { addDays, vnToday } from "@shared/format";
import type { CashbookCategory, CashbookEntry } from "@shared/types";
import { cashbookEntrySchema, type CashbookEntryFormValues, type CashbookEntryInput } from "@shared/validation/cashbook";
import { DatePicker } from "@/components/common/date-picker";
import { AppDialog, FormDialog } from "@/components/common/dialogs";
import { FilterlessSelect } from "@/components/common/filterless-select";
import { DateField, NumberField, SelectField, TextareaField } from "@/components/common/form-controls";
import { optionsFrom } from "@/components/common/list-controls";
import { ErrorState, PageSkeleton } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useListParams } from "@/hooks/use-list-params";
import { useSaveForm } from "@/hooks/use-save-form";
import { apiRequest } from "@/lib/api";
import { refreshAfterChange, useSaveResource } from "@/lib/resource";
import { cn } from "@/lib/utils";

export const CASHBOOK = { key: "cashbook", entries: "/cashbook/entries", categories: "/cashbook/categories", summary: "/cashbook/summary" };

export function useCashbookCategories() {
  return useQuery({
    queryKey: [CASHBOOK.key, "categories"],
    queryFn: () => apiRequest<CashbookCategory[]>(CASHBOOK.categories),
    staleTime: 5 * 60 * 1000,
  });
}

export const categoryOptionsOf = (categories: CashbookCategory[] = [], type?: CashbookType | "") =>
  categories
    .filter((category) => !type || category.type === type)
    .map((category) => ({ value: String(category.id), label: type ? category.name : `${CASHBOOK_TYPE_LABELS[category.type]} · ${category.name}` }));

/* ---------- Kỳ xem: theo tháng là chính, vì tiền điện, nước, mạng… trả theo tháng ---------- */

const PERIOD_PRESETS = [
  { value: "this_month", label: "Tháng này" },
  { value: "last_month", label: "Tháng trước" },
  { value: "this_year", label: "Năm nay" },
  { value: "last_30", label: "30 ngày gần nhất" },
  { value: "custom", label: "Tùy chọn khoảng ngày" },
];

function periodOf(preset: string, today: string): { from: string; to: string } {
  const month = today.slice(0, 7);
  if (preset === "last_month") {
    const lastDay = addDays(`${month}-01`, -1);
    return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
  }
  if (preset === "this_year") return { from: `${today.slice(0, 4)}-01-01`, to: today };
  if (preset === "last_30") return { from: addDays(today, -29), to: today };
  return { from: `${month}-01`, to: today };
}

const RESET_PAGES = { "in.page": undefined, "ex.page": undefined };

export function useCashbookPeriod() {
  const { get, update } = useListParams();
  const preset = get("period") || "this_month";
  const isCustom = preset === "custom";
  const fallback = periodOf(preset, vnToday());
  const from = isCustom && get("from") ? get("from") : fallback.from;
  const to = isCustom && get("to") ? get("to") : fallback.to;
  return {
    preset,
    from,
    to,
    isCustom,
    // Đổi kỳ thì bảng Thu và bảng Chi (phân trang riêng `in.page`, `ex.page`) cùng về trang 1.
    setPreset: (value: string) =>
      update({
        ...RESET_PAGES,
        ...(value === "custom" ? { period: value, from, to } : { period: value === "this_month" ? undefined : value, from: undefined, to: undefined }),
      }),
    setFrom: (value: string) => update({ ...RESET_PAGES, from: value }),
    setTo: (value: string) => update({ ...RESET_PAGES, to: value }),
  };
}

export function CashbookPeriodFilter() {
  const period = useCashbookPeriod();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterlessSelect label="Kỳ" value={period.preset} options={PERIOD_PRESETS} onChange={period.setPreset} />
      {period.isCustom && (
        <>
          <div className="w-40">
            <DatePicker label="Từ ngày" value={period.from} onChange={period.setFrom} />
          </div>
          <div className="w-40">
            <DatePicker label="Đến ngày" value={period.to} onChange={period.setTo} />
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- Ghi / sửa một khoản thu chi ---------- */

export function CashbookEntryDialog({ type, entry, onClose }: { type: CashbookType; entry?: CashbookEntry; onClose: () => void }) {
  const categories = useCashbookCategories();
  const form = useForm<CashbookEntryFormValues, unknown, CashbookEntryInput>({
    resolver: zodResolver(cashbookEntrySchema),
    defaultValues: {
      categoryId: entry?.categoryId ?? "",
      amount: entry?.amount,
      entryDate: entry?.entryDate ?? vnToday(),
      paymentMethod: entry?.paymentMethod ?? "cash",
      note: entry?.note ?? "",
    },
  });
  // Khi sửa được chuyển sang danh mục của loại kia (ghi nhầm thu thành chi): chọn loại trước, danh mục lọc theo.
  const [kind, setKind] = useState<CashbookType>(entry?.type ?? type);
  const categoryId = useWatch({ control: form.control, name: "categoryId" });
  const { save, formError, pending } = useSaveForm({
    mutation: useSaveResource(CASHBOOK.key, CASHBOOK.entries),
    id: entry?.id,
    setError: form.setError,
    successMessage: entry ? "Đã cập nhật khoản thu chi" : `Đã ghi khoản ${CASHBOOK_TYPE_LABELS[kind].toLowerCase()}`,
    onDone: onClose,
  });
  const switchKind = (next: CashbookType) => {
    setKind(next);
    const current = categories.data?.find((category) => String(category.id) === String(categoryId));
    if (current && current.type !== next) form.setValue("categoryId", "");
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      title={entry ? "Sửa khoản thu chi" : kind === "expense" ? "Ghi khoản chi" : "Ghi khoản thu"}
      error={formError}
      pending={pending}
      onSubmit={form.handleSubmit(save)}
    >
      <div role="radiogroup" aria-label="Loại" className="grid grid-cols-2 gap-2">
        {(["expense", "income"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={kind === option}
            onClick={() => switchKind(option)}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm font-medium transition-colors hover:bg-muted/50",
              kind === option && option === "expense" && "border-red-400 bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-300",
              kind === option && option === "income" && "border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
            )}
          >
            Khoản {CASHBOOK_TYPE_LABELS[option].toLowerCase()}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          control={form.control}
          name="categoryId"
          label="Danh mục"
          placeholder="Chọn danh mục"
          options={categoryOptionsOf(categories.data, kind)}
        />
        <NumberField control={form.control} name="amount" label="Số tiền (₫)" />
        <DateField control={form.control} name="entryDate" label="Ngày" />
        <SelectField control={form.control} name="paymentMethod" label="Hình thức" options={optionsFrom(PAYMENT_METHOD_LABELS)} />
      </div>
      <TextareaField
        label="Ghi chú"
        placeholder={kind === "expense" ? "Ví dụ: Hoá đơn tiền điện tháng 11, mã KH PD0123…" : "Nội dung khoản thu"}
        error={form.formState.errors.note}
        {...form.register("note")}
      />
    </FormDialog>
  );
}

/* ---------- Danh mục thu / chi ---------- */

function CategoryRow({ category }: { category: CashbookCategory }) {
  const client = useQueryClient();
  const [name, setName] = useState<string | null>(null);
  const refresh = () => refreshAfterChange(client, CASHBOOK.key);
  const rename = useMutation({
    mutationFn: (value: string) => apiRequest(`${CASHBOOK.categories}/${category.id}`, { method: "PUT", body: { type: category.type, name: value } }),
    onSuccess: () => {
      setName(null);
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: () => apiRequest(`${CASHBOOK.categories}/${category.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Đã xoá danh mục");
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  if (name !== null) {
    return (
      <li className="flex items-center gap-2 p-2">
        <Input
          autoFocus
          aria-label="Tên danh mục"
          value={name}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") rename.mutate(name);
            if (event.key === "Escape") setName(null);
          }}
        />
        <Button size="icon" variant="ghost" aria-label="Lưu" disabled={rename.isPending || !name.trim()} onClick={() => rename.mutate(name)}>
          <Check aria-hidden />
        </Button>
        <Button size="icon" variant="ghost" aria-label="Huỷ" onClick={() => setName(null)}>
          <X aria-hidden />
        </Button>
      </li>
    );
  }
  return (
    <li className="flex items-center gap-2 p-2 pl-3">
      <span className="min-w-0 flex-1 text-sm">{category.name}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{category.entryCount} khoản</span>
      <Button size="icon" variant="ghost" aria-label={`Đổi tên ${category.name}`} onClick={() => setName(category.name)}>
        <Pencil aria-hidden />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        className="text-destructive"
        aria-label={`Xoá ${category.name}`}
        title={category.entryCount > 0 ? "Danh mục đã có khoản thu chi nên không xoá được" : undefined}
        disabled={category.entryCount > 0 || remove.isPending}
        onClick={() => remove.mutate()}
      >
        <Trash2 aria-hidden />
      </Button>
    </li>
  );
}

function AddCategory({ type }: { type: CashbookType }) {
  const client = useQueryClient();
  const [name, setName] = useState("");
  const create = useMutation({
    mutationFn: () => apiRequest(CASHBOOK.categories, { method: "POST", body: { type, name } }),
    onSuccess: () => {
      setName("");
      toast.success("Đã thêm danh mục");
      refreshAfterChange(client, CASHBOOK.key);
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) create.mutate();
      }}
    >
      <Input
        aria-label={`Tên danh mục ${CASHBOOK_TYPE_LABELS[type].toLowerCase()} mới`}
        placeholder={type === "expense" ? "Ví dụ: Phí ngân hàng" : "Ví dụ: Thanh lý tài sản"}
        value={name}
        maxLength={100}
        onChange={(event) => setName(event.target.value)}
      />
      <Button type="submit" variant="outline" disabled={create.isPending || !name.trim()}>
        <Plus aria-hidden />
        Thêm
      </Button>
    </form>
  );
}

export function CashbookCategoriesDialog({ onClose }: { onClose: () => void }) {
  const categories = useCashbookCategories();
  return (
    <AppDialog open onClose={onClose} title="Danh mục thu chi" description="Đổi tên được mọi lúc. Chỉ xoá được danh mục chưa có khoản thu chi nào.">
      {categories.error && <ErrorState description={categories.error.message} onRetry={() => categories.refetch()} />}
      {categories.isPending && <PageSkeleton />}
      {categories.data && (
        <div className="grid gap-5 sm:grid-cols-2">
          {(["expense", "income"] as const).map((type) => (
            <section key={type} className="space-y-2">
              <h3 className="text-sm font-medium">Danh mục {CASHBOOK_TYPE_LABELS[type].toLowerCase()}</h3>
              <ul className="divide-y rounded-lg border">
                {categories.data
                  .filter((category) => category.type === type)
                  .map((category) => (
                    <CategoryRow key={category.id} category={category} />
                  ))}
              </ul>
              <AddCategory type={type} />
            </section>
          ))}
        </div>
      )}
    </AppDialog>
  );
}
