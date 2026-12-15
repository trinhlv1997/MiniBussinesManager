import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Inbox, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Pagination } from "@shared/api";
import { formatNumber } from "@shared/format";
import { EmptyState, ErrorState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { useListParams } from "@/hooks/use-list-params";
import { cn } from "@/lib/utils";

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortKey?: string;
  className?: string;
  /** Dùng làm tiêu đề thẻ trên điện thoại (mặc định: cột đầu tiên không bị ẩn). */
  cardTitle?: boolean;
  /** Không hiện trong dạng thẻ trên điện thoại (vd thông tin đã gộp vào cột đầu ở màn hẹp). */
  cardHidden?: boolean;
};

/** Cột thao tác (nút ⋯, nút nhanh): không có tiêu đề hoặc key "actions"; dạng thẻ đặt ở góc phải. */
const isActions = <T,>(column: Column<T>) => column.key === "actions" || column.header === "";

type DataTableProps<T> = {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => number | string;
  pagination?: Pagination;
  params?: ReturnType<typeof useListParams>;
  isLoading: boolean;
  error?: Error | null;
  onRetry?: () => void;
  onRowClick?: (row: T) => void;
  /** Tô màu từng dòng (vd theo trạng thái), áp cho cả dòng bảng và thẻ trên điện thoại. */
  rowClassName?: (row: T) => string | undefined;
  emptyIcon?: LucideIcon;
  emptyTitle?: string;
  emptyDescription?: string;
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  pagination,
  params,
  isLoading,
  error,
  onRetry,
  onRowClick,
  rowClassName,
  emptyIcon = Inbox,
  emptyTitle = "Chưa có dữ liệu",
  emptyDescription = "Không có bản ghi nào phù hợp với bộ lọc hiện tại.",
}: DataTableProps<T>) {
  if (error) return <ErrorState description={error.message} onRetry={onRetry} />;
  if (!isLoading && rows?.length === 0) {
    return <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} />;
  }

  // Dạng thẻ: tiêu đề = cột đầu tiên không bị ẩn; các cột hiện còn lại thành chi tiết.
  const cardColumns = columns.filter((column) => !isActions(column) && !column.cardHidden);
  const titleColumn = cardColumns.find((column) => column.cardTitle) ?? cardColumns[0];
  const detailColumns = cardColumns.filter((column) => column !== titleColumn);
  const actionsColumn = columns.find(isActions);

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {/*
        Điện thoại (< 768px): mỗi dòng là một thẻ — cột đầu làm tiêu đề, các cột còn lại thành cặp
        "nhãn: giá trị", nút thao tác ở góc phải. Từ 768px trở lên: bảng như thường.
      */}
      <div className="md:hidden">
        {params && <MobileSort columns={columns} params={params} />}
        <ul className="divide-y">
          {isLoading || !rows
            ? Array.from({ length: 4 }, (_, index) => (
                <li key={index} className="space-y-2 p-3">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-full" />
                </li>
              ))
            : rows.map((row) => (
                <li
                  key={rowKey(row)}
                  className={cn("p-3", onRowClick && "cursor-pointer active:bg-muted/60", rowClassName?.(row))}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere] [&_*]:whitespace-normal">{titleColumn?.cell(row)}</div>
                    {actionsColumn && <div className="-mt-1 -mr-1 shrink-0">{actionsColumn.cell(row)}</div>}
                  </div>
                  {detailColumns.length > 0 && (
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                      {detailColumns.map((column) => (
                        <div key={column.key} className="min-w-0">
                          <dt className="text-xs text-muted-foreground">{column.header}</dt>
                          <dd className="mt-0.5 [overflow-wrap:anywhere] [&_*]:whitespace-normal">{column.cell(row)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              ))}
        </ul>
      </div>
      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              {columns.map((column) => (
                <TableHead key={column.key} className={column.className}>
                  {column.sortKey && params ? (
                    <SortButton column={column} params={params} />
                  ) : (
                    column.header
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading || !rows
              ? Array.from({ length: 6 }, (_, index) => (
                  <TableRow key={index}>
                    {columns.map((column) => (
                      <TableCell key={column.key} className={column.className}>
                        <Skeleton className="h-5 w-full min-w-10" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : rows.map((row) => (
                  <TableRow
                    key={rowKey(row)}
                    className={cn(onRowClick && "cursor-pointer", rowClassName?.(row))}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                  >
                    {columns.map((column) => (
                      <TableCell key={column.key} className={column.className}>
                        {column.cell(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </div>
      {pagination && params && <PaginationBar pagination={pagination} params={params} />}
    </div>
  );
}

/** Dạng thẻ không có tiêu đề cột để bấm sắp xếp: chọn cột và chiều sắp xếp ở đây. */
function MobileSort<T>({ columns, params }: { columns: Column<T>[]; params: ReturnType<typeof useListParams> }) {
  const sortable = columns.filter((column) => column.sortKey);
  if (sortable.length === 0) return null;
  const current = params.get("sort");
  const ascending = params.get("dir") === "asc";
  return (
    <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2 text-sm">
      <label htmlFor="mobile-sort" className="text-muted-foreground">
        Sắp xếp
      </label>
      <select
        id="mobile-sort"
        className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2"
        value={current}
        onChange={(event) => params.update({ sort: event.target.value || undefined, dir: event.target.value ? params.get("dir") || "asc" : undefined })}
      >
        <option value="">Mặc định</option>
        {sortable.map((column) => (
          <option key={column.key} value={column.sortKey}>
            {column.header}
          </option>
        ))}
      </select>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8"
        disabled={!current}
        aria-label={ascending ? "Đang tăng dần, bấm để giảm dần" : "Đang giảm dần, bấm để tăng dần"}
        onClick={() => params.update({ dir: ascending ? "desc" : "asc" })}
      >
        {ascending ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
        {ascending ? "Tăng" : "Giảm"}
      </Button>
    </div>
  );
}

function SortButton<T>({
  column,
  params,
}: {
  column: Column<T>;
  params: ReturnType<typeof useListParams>;
}) {
  const active = params.get("sort") === column.sortKey;
  const ascending = params.get("dir") === "asc";
  const Icon = !active ? ChevronsUpDown : ascending ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded hover:text-foreground"
      aria-label={`Sắp xếp theo ${column.header}`}
      onClick={() =>
        params.update({ sort: column.sortKey, dir: active && ascending ? "desc" : "asc" })
      }
    >
      {column.header}
      <Icon className={cn("size-3.5", !active && "opacity-40")} aria-hidden />
    </button>
  );
}

function PaginationBar({
  pagination,
  params,
}: {
  pagination: Pagination;
  params: ReturnType<typeof useListParams>;
}) {
  const { page, pageSize, total, totalPages } = pagination;
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const go = (target: number) => params.update({ page: target }, { keepPage: true });

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-sm text-muted-foreground">
      <span>
        {formatNumber(first)}–{formatNumber(last)} trong {formatNumber(total)} bản ghi
      </span>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="icon"
          className="size-8"
          aria-label="Trang trước"
          disabled={page <= 1}
          onClick={() => go(page - 1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <span className="px-2 tabular-nums">
          Trang {page}/{totalPages}
        </span>
        <Button
          variant="outline"
          size="icon"
          className="size-8"
          aria-label="Trang sau"
          disabled={page >= totalPages}
          onClick={() => go(page + 1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}
