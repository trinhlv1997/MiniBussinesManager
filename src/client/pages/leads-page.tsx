import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Megaphone, PhoneCall, Plus, Trash2 } from "lucide-react";
import { formatDate, formatNumber } from "@shared/format";
import { LEAD_POTENTIAL_LABELS, LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, LEAD_TIER_LABELS, type LeadPotential, type LeadSource, type LeadStatus } from "@shared/leads";
import type { CustomerTier } from "@shared/labels";
import { managesAllLeads } from "@shared/permissions";
import type { Lead, LeadSummary } from "@shared/types";
import { DataTable, type Column } from "@/components/common/data-table";
import { ConfirmDialog } from "@/components/common/dialogs";
import { ExportButton, FilterSelect, RowActions, SearchInput, Toolbar, optionsFrom } from "@/components/common/list-controls";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useSession } from "@/features/auth/use-auth";
import { LEADS, LeadDetailDialog, LeadFormDialog, LeadStateBadge, PotentialBadge, leadRowClass, useLeadOverdue, usePicOptions, useStartCare } from "@/features/leads/lead-dialogs";
import { LeadDateFilter, useLeadDateFilter } from "@/features/leads/lead-date-filter";
import { InlineDate, InlineSelect, InlineText, useLeadInlineSave } from "@/features/leads/inline-edit";
import { useEntityDialog } from "@/hooks/use-entity-dialog";
import { useListParams } from "@/hooks/use-list-params";
import { apiRequest } from "@/lib/api";
import { toQueryString, useDeleteResource, useResourceList } from "@/lib/resource";
import { cn } from "@/lib/utils";

/**
 * Thẻ số lượng theo trạng thái (bấm để lọc), thẻ "Cần xử lý" (khách đang chăm sóc đã quá hạn trong Cài đặt)
 * và tỷ lệ chuyển đổi = đã thành khách / (đã thành khách + không thành công).
 * Viền trái của thẻ cùng màu với màu tô dòng trong bảng, làm chú thích màu luôn.
 */
function SummaryCards({
  active,
  overdue,
  onPick,
  onPickOverdue,
}: {
  active: string;
  overdue: boolean;
  onPick: (status: LeadStatus | "") => void;
  onPickOverdue: () => void;
}) {
  const summary = useQuery({ queryKey: [LEADS.key, "summary"], queryFn: () => apiRequest<LeadSummary>(`${LEADS.path}/summary`) });
  const s = summary.data;
  const closed = s ? s.converted + s.lost : 0;
  const rate = s && closed > 0 ? Math.round((s.converted / closed) * 100) : null;
  const card = (status: LeadStatus, tone: string) => (
    <button
      key={status}
      type="button"
      onClick={() => onPick(active === status ? "" : status)}
      className={cn("rounded-xl border border-l-4 bg-card p-3 text-left transition-colors hover:bg-muted/50", active === status && "ring-2 ring-primary/50", tone)}
    >
      <p className="text-xs text-muted-foreground">{LEAD_STATUS_LABELS[status]}</p>
      <p className="text-xl font-semibold tabular-nums">{s ? formatNumber(s[status]) : "…"}</p>
    </button>
  );
  return (
    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {card("new", "")}
      {card("caring", "border-l-blue-400")}
      <button
        type="button"
        onClick={onPickOverdue}
        title="Khách đang chăm sóc đã quá số ngày trong Cài đặt mà chưa thành khách"
        className={cn(
          "rounded-xl border border-l-4 border-l-red-500 bg-card p-3 text-left transition-colors hover:bg-muted/50",
          overdue && "ring-2 ring-primary/50",
          s && s.overdue > 0 && "bg-red-50 dark:bg-red-950/40",
        )}
      >
        <p className="text-xs text-muted-foreground">Cần xử lý</p>
        <p className={cn("text-xl font-semibold tabular-nums", s && s.overdue > 0 && "text-red-700 dark:text-red-400")}>
          {s ? formatNumber(s.overdue) : "…"}
        </p>
      </button>
      {card("converted", "border-l-emerald-400")}
      {card("lost", "border-l-muted-foreground/40")}
      <Card className="gap-0 p-3">
        <p className="text-xs text-muted-foreground">Tỷ lệ chuyển đổi</p>
        <p className="text-xl font-semibold tabular-nums">{rate === null ? "—" : `${rate}%`}</p>
      </Card>
    </div>
  );
}

export default function LeadsPage() {
  const { data: me } = useSession();
  const manages = me ? managesAllLeads(me.role) : false;
  const params = useListParams();
  const dialog = useEntityDialog<Lead>();
  const dates = useLeadDateFilter();
  const list = useResourceList<Lead>(LEADS.key, LEADS.path, { ...params.values, ...dates.apiFilters });
  const remove = useDeleteResource(LEADS.key, LEADS.path);
  const pics = usePicOptions(manages);
  const start = useStartCare();
  // Sửa nhanh ngay trên bảng (song song với nút "Sửa" mở hộp thoại đầy đủ). Lead đã thành khách thì khoá.
  const saveInline = useLeadInlineSave();
  const overdueDays = useLeadOverdue();
  const filters = {
    search: params.get("search"),
    status: params.get("status"),
    overdue: params.get("overdue"),
    potential: params.get("potential"),
    tier: params.get("tier"),
    source: params.get("source"),
    picEmployeeId: params.get("picEmployeeId"),
    ...dates.apiFilters,
  };

  /**
   * Bố cục bảng theo độ rộng màn hình, để không phải cuộn ngang:
   * - Khách: tên + địa chỉ; thông tin không đủ chỗ thành cột riêng thì hiện thu nhỏ ngay dưới tên
   *   (SĐT dưới lg, PIC và ghi chú dưới xl, trạng thái trên điện thoại).
   * - Phân loại: Loại (NPP / Đại lý / Khách lẻ) và mức tiềm năng xếp chồng; Bắt đầu CS kèm nguồn.
   * - Ghi chú: cột riêng từ xl (≥ 1280px), tối đa 2 dòng, rê chuột xem đầy đủ.
   */
  const columns: Column<Lead>[] = [
    {
      key: "name",
      header: "Khách",
      sortKey: "name",
      className: "min-w-40 max-w-64",
      cell: (row) => (
        <div className="whitespace-normal">
          <p className="font-medium">{row.name}</p>
          <p className="text-xs text-muted-foreground">
            <span className="tabular-nums lg:hidden">{row.phone}</span>
            {row.address && <span className="lg:hidden"> · </span>}
            {row.address}
          </p>
          <p className="text-xs text-muted-foreground xl:hidden">PIC: {row.picEmployeeName ?? "chưa giao"}</p>
          {row.note && (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground italic xl:hidden" title={row.note}>
              {row.note}
            </p>
          )}
          {/* Điện thoại: cột Trạng thái bị ẩn nên hiện ngay dưới tên. */}
          <div className="mt-1 sm:hidden">
            <LeadStateBadge status={row.status} overdueDays={overdueDays(row)} />
          </div>
        </div>
      ),
    },
    { key: "phone", cardHidden: true, header: "Số điện thoại", className: "hidden lg:table-cell whitespace-nowrap tabular-nums", cell: (row) => row.phone },
    {
      key: "potential",
      header: "Phân loại",
      sortKey: "potential",
      cell: (row) => {
        const locked = row.status === "converted";
        return (
          <div className="flex flex-col items-start gap-1">
            <span className="hidden sm:inline">
              <InlineSelect
                value={row.tier}
                options={optionsFrom(LEAD_TIER_LABELS)}
                disabled={locked}
                onSave={(v) => saveInline(row, { tier: v as CustomerTier })}
              >
                <StatusBadge tone="info">{LEAD_TIER_LABELS[row.tier]}</StatusBadge>
              </InlineSelect>
            </span>
            <InlineSelect
              value={row.potential}
              options={optionsFrom(LEAD_POTENTIAL_LABELS)}
              disabled={locked}
              onSave={(v) => saveInline(row, { potential: v as LeadPotential })}
            >
              <PotentialBadge potential={row.potential} />
            </InlineSelect>
          </div>
        );
      },
    },
    {
      key: "pic", cardHidden: true,
      header: "PIC",
      className: "hidden xl:table-cell whitespace-normal min-w-28",
      cell: (row) => (
        <InlineSelect
          value={row.picEmployeeId ? String(row.picEmployeeId) : ""}
          options={pics}
          placeholder="Chưa giao"
          disabled={!manages || row.status === "converted"}
          onSave={(v) => saveInline(row, { picEmployeeId: v ? Number(v) : null })}
        >
          {row.picEmployeeName ?? <span className="text-muted-foreground">Chưa giao</span>}
        </InlineSelect>
      ),
    },
    {
      key: "startDate",
      header: "Bắt đầu CS",
      sortKey: "startDate",
      className: "hidden lg:table-cell whitespace-nowrap",
      cell: (row) => {
        const locked = row.status === "converted";
        return (
          <div className="space-y-0.5">
            {locked ? (
              <p className="tabular-nums">{row.startDate ? formatDate(row.startDate) : "—"}</p>
            ) : (
              <InlineDate value={row.startDate} onSave={(v) => saveInline(row, { startDate: v })}>
                {row.startDate ? (
                  <span className="tabular-nums">{formatDate(row.startDate)}</span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-400">Chưa liên hệ</span>
                )}
              </InlineDate>
            )}
            <InlineSelect
              value={row.source ?? ""}
              options={optionsFrom(LEAD_SOURCE_LABELS)}
              placeholder="Chưa rõ nguồn"
              disabled={locked}
              onSave={(v) => saveInline(row, { source: (v || null) as LeadSource | null })}
            >
              <span className="text-xs text-muted-foreground">{row.source ? LEAD_SOURCE_LABELS[row.source] : "Chưa rõ nguồn"}</span>
            </InlineSelect>
          </div>
        );
      },
    },
    {
      key: "note", cardHidden: true,
      header: "Ghi chú",
      className: "hidden xl:table-cell w-full min-w-40 max-w-80",
      cell: (row) =>
        row.status === "converted" ? (
          <p className="line-clamp-2 text-sm whitespace-normal text-muted-foreground [overflow-wrap:anywhere]" title={row.note ?? undefined}>
            {row.note ?? "—"}
          </p>
        ) : (
          <InlineText value={row.note ?? ""} placeholder="Thêm ghi chú…" onSave={(v) => saveInline(row, { note: v || null })}>
            {row.note ? (
              <span className="line-clamp-2 text-sm whitespace-normal text-muted-foreground [overflow-wrap:anywhere]" title={row.note}>
                {row.note}
              </span>
            ) : (
              <span className="text-muted-foreground">Thêm ghi chú…</span>
            )}
          </InlineText>
        ),
    },
    {
      key: "createdAt", cardHidden: true,
      header: "Ngày nhập",
      sortKey: "createdAt",
      className: "hidden xl:table-cell whitespace-nowrap tabular-nums",
      cell: (row) => formatDate(row.createdAt),
    },
    { key: "status", cardHidden: true, header: "Trạng thái", className: "hidden sm:table-cell", cell: (row) => <LeadStateBadge status={row.status} overdueDays={overdueDays(row)} /> },
    {
      key: "actions",
      header: "",
      className: "w-px whitespace-nowrap",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1" onClick={(event) => event.stopPropagation()}>
          {row.status === "new" && (
            <Button size="sm" variant="outline" className="hidden sm:inline-flex" title="Bắt đầu chăm sóc (ngày hôm nay)" disabled={start.isPending} onClick={() => start.mutate(row)}>
              <PhoneCall aria-hidden />
              <span className="hidden 2xl:inline">Bắt đầu CS</span>
            </Button>
          )}
          {row.status === "caring" && (
            <Button size="sm" variant="outline" className="hidden sm:inline-flex" title="Thêm vào danh sách khách hàng" onClick={() => dialog.view(row)}>
              <CheckCircle2 aria-hidden />
              <span className="hidden 2xl:inline">Thêm vào DS</span>
            </Button>
          )}
          {manages && overdueDays(row) !== null && (
            <Button size="sm" variant="outline" className="hidden text-destructive sm:inline-flex" title="Xoá khách không còn tiềm năng" onClick={() => dialog.remove(row)}>
              <Trash2 aria-hidden />
              <span className="hidden 2xl:inline">Xoá</span>
            </Button>
          )}
          <RowActions
            label={row.name}
            onView={() => dialog.view(row)}
            onEdit={row.status !== "converted" ? () => dialog.edit(row) : undefined}
            onDelete={manages ? () => dialog.remove(row) : undefined}
          />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Khách tiềm năng"
        description="Khách lấy được từ quảng cáo. Chăm sóc và bấm “Thêm vào danh sách” khi khách đồng ý mua."
        actions={
          <div className="flex flex-wrap gap-2">
            <ExportButton path={`${LEADS.path}/export${toQueryString(filters)}`} fileName="khach-tiem-nang" />
            <Button onClick={dialog.create}>
              <Plus aria-hidden />
              Thêm khách
            </Button>
          </div>
        }
      />
      <SummaryCards
        active={filters.status}
        overdue={filters.overdue === "1"}
        onPick={(status) => params.update({ status, overdue: "" })}
        onPickOverdue={() => params.update(filters.overdue === "1" ? { overdue: "" } : { overdue: "1", status: "" })}
      />
      <Toolbar>
        <SearchInput value={filters.search} onChange={(search) => params.update({ search })} placeholder="Tìm tên, số điện thoại, ghi chú" />
        <FilterSelect label="Trạng thái" allLabel="Mọi trạng thái" value={filters.status} options={optionsFrom(LEAD_STATUS_LABELS)} onChange={(status) => params.update({ status, overdue: "" })} />
        <FilterSelect label="Tiềm năng" allLabel="Mọi mức tiềm năng" value={filters.potential} options={optionsFrom(LEAD_POTENTIAL_LABELS)} onChange={(potential) => params.update({ potential })} />
        <FilterSelect label="Loại khách" allLabel="Mọi loại khách" value={filters.tier} options={optionsFrom(LEAD_TIER_LABELS)} onChange={(tier) => params.update({ tier })} />
        <FilterSelect label="Nguồn" allLabel="Mọi nguồn" value={filters.source} options={optionsFrom(LEAD_SOURCE_LABELS)} onChange={(source) => params.update({ source })} />
        {manages && (
          <FilterSelect label="PIC" allLabel="Mọi PIC" value={filters.picEmployeeId} options={pics} onChange={(picEmployeeId) => params.update({ picEmployeeId })} />
        )}
        <LeadDateFilter filter={dates} />
      </Toolbar>
      {dates.active && (dates.from || dates.to) && list.data && (
        <p className="mb-3 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">{formatNumber(list.data.pagination.total)}</span> khách{" "}
          {dates.dateBy === "created" ? "được nhập" : "bắt đầu chăm sóc"} {dates.description}
        </p>
      )}
      <DataTable
        columns={columns}
        rows={list.data?.items}
        rowKey={(row) => row.id}
        pagination={list.data?.pagination}
        params={params}
        isLoading={list.isPending}
        error={list.error}
        onRetry={() => list.refetch()}
        onRowClick={dialog.view}
        rowClassName={(row) => leadRowClass(row.status, overdueDays(row) !== null)}
        emptyIcon={Megaphone}
        emptyTitle="Chưa có khách tiềm năng phù hợp"
      />

      {dialog.mode === "create" && <LeadFormDialog onClose={dialog.close} />}
      {dialog.mode === "edit" && <LeadFormDialog lead={dialog.row} onClose={dialog.close} />}
      {dialog.mode === "view" && dialog.row && <LeadDetailDialog id={dialog.row.id} onEdit={dialog.edit} onClose={dialog.close} />}
      {dialog.mode === "delete" && dialog.row && (
        <ConfirmDialog
          open
          title="Xoá khách tiềm năng?"
          description={`${dialog.row.name} sẽ bị xoá khỏi danh sách tiềm năng.`}
          successMessage="Đã xoá khách tiềm năng"
          onConfirm={() => remove.mutateAsync(dialog.row!.id)}
          onClose={dialog.close}
        />
      )}
    </>
  );
}
