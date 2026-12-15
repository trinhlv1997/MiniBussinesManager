import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, FolderTree, Minus, Plus, Scale, Wallet } from "lucide-react";
import { useState } from "react";
import { PAYMENT_METHOD_LABELS, type CashbookType } from "@shared/cashbook";
import { formatDate, formatVnd } from "@shared/format";
import type { CashbookEntry, CashbookSummary } from "@shared/types";
import { DataTable, type Column } from "@/components/common/data-table";
import { ConfirmDialog } from "@/components/common/dialogs";
import { ExportButton, FilterSelect, RowActions, SearchInput, Toolbar, optionsFrom } from "@/components/common/list-controls";
import { PageHeader } from "@/components/common/page-header";
import { ErrorState } from "@/components/common/states";
import { StatCard } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  CASHBOOK,
  CashbookCategoriesDialog,
  CashbookEntryDialog,
  CashbookPeriodFilter,
  categoryOptionsOf,
  useCashbookCategories,
  useCashbookPeriod,
} from "@/features/cashbook/cashbook-dialogs";
import { useListParams, useScopedListParams } from "@/hooks/use-list-params";
import { apiRequest } from "@/lib/api";
import { toQueryString, useDeleteResource, useResourceList } from "@/lib/resource";
import { cn } from "@/lib/utils";

type Dialog = { kind: "create"; type: CashbookType } | { kind: "edit" | "delete"; entry: CashbookEntry } | { kind: "categories" } | null;

const signed = (entry: Pick<CashbookEntry, "type" | "amount">) => `${entry.type === "expense" ? "−" : "+"}${formatVnd(entry.amount)}`;

/** Tổng theo danh mục: thanh ngang tỉ lệ với danh mục lớn nhất cùng loại; bấm để lọc danh sách. */
function CategoryBreakdown({ summary, active, onPick }: { summary: CashbookSummary; active: string; onPick: (categoryId: string) => void }) {
  const groups = (["expense", "income"] as const)
    .map((type) => ({ type, rows: summary.byCategory.filter((row) => row.type === type) }))
    .filter((group) => group.rows.length > 0);
  if (groups.length === 0) return null;
  return (
    <Card className="mb-4 gap-4 p-4 sm:grid sm:grid-cols-2 sm:gap-6">
      {groups.map(({ type, rows }) => {
        const max = Math.max(...rows.map((row) => row.total));
        return (
          <section key={type} className="space-y-2">
            <h2 className="text-sm font-medium">{type === "expense" ? "Chi theo danh mục" : "Thu theo danh mục"}</h2>
            <ul className="space-y-1.5">
              {rows.map((row) => (
                <li key={row.categoryId}>
                  <button
                    type="button"
                    onClick={() => onPick(active === String(row.categoryId) ? "" : String(row.categoryId))}
                    className={cn("w-full rounded-md p-1.5 text-left transition-colors hover:bg-muted/60", active === String(row.categoryId) && "bg-muted ring-1 ring-primary/40")}
                  >
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">
                        {row.name} <span className="text-xs text-muted-foreground">· {row.count} khoản</span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">{formatVnd(row.total)}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn("h-full rounded-full", type === "expense" ? "bg-red-500/80" : "bg-emerald-500/80")}
                        style={{ width: `${Math.max(2, (row.total / max) * 100)}%` }}
                      />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Card>
  );
}

/** Tiền tố tham số URL của từng bảng (trang, sắp xếp riêng). */
const SCOPES: Record<CashbookType, string> = { income: "in.", expense: "ex." };

/** Một bảng Thu hoặc Chi: tiêu đề kèm tổng kỳ, nút ghi nhanh; phân trang / sắp xếp riêng trên URL. */
function EntryTable({
  type,
  filters,
  total,
  filtered,
  onCreate,
  onEdit,
  onDelete,
}: {
  type: CashbookType;
  filters: Record<string, string>;
  total: number | undefined;
  /** Đang lọc theo danh mục / hình thức / tìm kiếm: tổng trên đầu bảng vẫn là tổng cả kỳ. */
  filtered: boolean;
  onCreate: () => void;
  onEdit: (entry: CashbookEntry) => void;
  onDelete: (entry: CashbookEntry) => void;
}) {
  const params = useScopedListParams(SCOPES[type]);
  const list = useResourceList<CashbookEntry>(CASHBOOK.key, CASHBOOK.entries, { ...params.values, ...filters, type });
  const expense = type === "expense";

  const columns: Column<CashbookEntry>[] = [
    { key: "date", header: "Ngày", sortKey: "entryDate", className: "whitespace-nowrap tabular-nums", cell: (row) => formatDate(row.entryDate) },
    {
      key: "category",
      header: "Danh mục",
      cardTitle: true,
      className: "min-w-36 whitespace-normal",
      cell: (row) => (
        <div>
          <p className="font-medium">{row.categoryName}</p>
          <p className="text-xs text-muted-foreground">
            {PAYMENT_METHOD_LABELS[row.paymentMethod]}
            {row.note && (
              <span className="line-clamp-2 [overflow-wrap:anywhere]" title={row.note}>
                {row.note}
              </span>
            )}
          </p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Số tiền",
      sortKey: "amount",
      className: "text-right whitespace-nowrap tabular-nums",
      cell: (row) => (
        <span className={cn("font-medium", expense ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400")}>{signed(row)}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "w-10",
      cell: (row) => (
        <RowActions label={`${row.categoryName} ${formatDate(row.entryDate)}`} onEdit={() => onEdit(row)} onDelete={() => onDelete(row)} />
      ),
    },
  ];

  return (
    <section className="min-w-0 space-y-2">
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-l-4 bg-card px-3 py-2",
          expense ? "border-l-red-500" : "border-l-emerald-500",
        )}
      >
        <div>
          <h2 className="text-sm font-semibold">{expense ? "Khoản chi" : "Khoản thu"}</h2>
          <p className={cn("text-lg font-semibold tabular-nums", expense ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400")}>
            {total === undefined ? "…" : formatVnd(total)}
            {list.data && (
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                {filtered ? `tổng cả kỳ · ${list.data.pagination.total} khoản khớp bộ lọc` : `${list.data.pagination.total} khoản`}
              </span>
            )}
          </p>
        </div>
        <Button size="sm" variant={expense ? "default" : "outline"} onClick={onCreate}>
          {expense ? <Minus aria-hidden /> : <Plus aria-hidden />}
          {expense ? "Ghi khoản chi" : "Ghi khoản thu"}
        </Button>
      </div>
      <DataTable
        columns={columns}
        rows={list.data?.items}
        rowKey={(row) => row.id}
        pagination={list.data?.pagination}
        params={params}
        isLoading={list.isPending}
        error={list.error}
        onRetry={() => list.refetch()}
        onRowClick={onEdit}
        emptyIcon={Wallet}
        emptyTitle={expense ? "Chưa có khoản chi" : "Chưa có khoản thu"}
        emptyDescription="Không có khoản nào trong kỳ / bộ lọc đang chọn."
      />
    </section>
  );
}

export default function CashbookPage() {
  const params = useListParams();
  const period = useCashbookPeriod();
  const [dialog, setDialog] = useState<Dialog>(null);
  const categories = useCashbookCategories();
  const remove = useDeleteResource(CASHBOOK.key, CASHBOOK.entries);
  const filters = {
    search: params.get("search"),
    categoryId: params.get("categoryId"),
    paymentMethod: params.get("paymentMethod"),
    from: period.from,
    to: period.to,
  };
  const summary = useQuery({
    queryKey: [CASHBOOK.key, "summary", period.from, period.to],
    queryFn: () => apiRequest<CashbookSummary>(`${CASHBOOK.summary}${toQueryString({ from: period.from, to: period.to })}`),
  });
  const s = summary.data;
  const range = `${formatDate(period.from)} – ${formatDate(period.to)}`;

  // Đổi bộ lọc chung thì cả hai bảng về trang 1.
  const setFilter = (changes: Record<string, string>) => params.update({ ...changes, "in.page": undefined, "ex.page": undefined });
  const tableFilters = { search: filters.search, categoryId: filters.categoryId, paymentMethod: filters.paymentMethod, from: period.from, to: period.to };

  return (
    <>
      <PageHeader
        title="Thu - Chi"
        description="Sổ thu chi nội bộ: tiền điện, nước, mạng, thuê mặt bằng… Chỉ Admin xem được. Doanh thu bán hàng và tiền nhập hàng theo phiếu kho xem ở Báo cáo."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDialog({ kind: "categories" })}>
              <FolderTree aria-hidden />
              Danh mục
            </Button>
            <ExportButton path={`${CASHBOOK.entries}/export${toQueryString(filters)}`} fileName="thu-chi" />
          </div>
        }
      />
      <div className="mb-3">
        <CashbookPeriodFilter />
      </div>
      {summary.error ? (
        <ErrorState description={summary.error.message} onRetry={() => summary.refetch()} />
      ) : (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <StatCard label="Tổng thu" value={s ? formatVnd(s.income) : "…"} icon={ArrowDownLeft} tone="success" note={range} loading={summary.isPending} />
          <StatCard label="Tổng chi" value={s ? formatVnd(s.expense) : "…"} icon={ArrowUpRight} tone="danger" note={range} loading={summary.isPending} />
          <StatCard
            label={s && s.balance < 0 ? "Chi nhiều hơn thu" : "Thu - Chi"}
            value={s ? formatVnd(s.balance) : "…"}
            icon={Scale}
            tone={s && s.balance < 0 ? "warning" : "primary"}
            note={range}
            loading={summary.isPending}
          />
        </div>
      )}
      {s && <CategoryBreakdown summary={s} active={filters.categoryId} onPick={(categoryId) => setFilter({ categoryId })} />}
      <Toolbar>
        <SearchInput placeholder="Tìm danh mục, ghi chú" value={filters.search} onChange={(search) => setFilter({ search })} />
        <FilterSelect
          label="Danh mục"
          allLabel="Mọi danh mục"
          value={filters.categoryId}
          options={categoryOptionsOf(categories.data)}
          onChange={(categoryId) => setFilter({ categoryId })}
        />
        <FilterSelect
          label="Hình thức"
          allLabel="Mọi hình thức"
          value={filters.paymentMethod}
          options={optionsFrom(PAYMENT_METHOD_LABELS)}
          onChange={(paymentMethod) => setFilter({ paymentMethod })}
        />
      </Toolbar>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {(["income", "expense"] as const).map((type) => (
          <EntryTable
            key={type}
            type={type}
            filters={tableFilters}
            total={s?.[type]}
            filtered={Boolean(filters.search || filters.categoryId || filters.paymentMethod)}
            onCreate={() => setDialog({ kind: "create", type })}
            onEdit={(entry) => setDialog({ kind: "edit", entry })}
            onDelete={(entry) => setDialog({ kind: "delete", entry })}
          />
        ))}
      </div>

      {dialog?.kind === "create" && <CashbookEntryDialog type={dialog.type} onClose={() => setDialog(null)} />}
      {dialog?.kind === "edit" && <CashbookEntryDialog type={dialog.entry.type} entry={dialog.entry} onClose={() => setDialog(null)} />}
      {dialog?.kind === "categories" && <CashbookCategoriesDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "delete" && (
        <ConfirmDialog
          open
          title="Xoá khoản thu chi?"
          description={`${dialog.entry.categoryName} ngày ${formatDate(dialog.entry.entryDate)}: ${signed(dialog.entry)} sẽ bị xoá.`}
          successMessage="Đã xoá khoản thu chi"
          onConfirm={() => remove.mutateAsync(dialog.entry.id)}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
