import { PackageOpen, Plus } from "lucide-react";
import { useState } from "react";
import { formatNumber, formatVnd } from "@shared/format";
import { STOCK_STATUS_LABELS } from "@shared/labels";
import type { PackagingMovementType } from "@shared/packaging";
import { canManageCatalog, canSeeCostPrice } from "@shared/permissions";
import type { PackagingItem } from "@shared/types";
import { DataTable, type Column } from "@/components/common/data-table";
import { ConfirmDialog } from "@/components/common/dialogs";
import { ExportButton, FilterSelect, RowActions, SearchInput, Toolbar, optionsFrom } from "@/components/common/list-controls";
import { PageHeader } from "@/components/common/page-header";
import { StockBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/use-auth";
import {
  MOVEMENT_ICONS,
  PACKAGING,
  PackagingDetailDialog,
  PackagingFormDialog,
  PackagingMovementDialog,
} from "@/features/packaging/packaging-dialogs";
import { useEntityDialog } from "@/hooks/use-entity-dialog";
import { useListParams } from "@/hooks/use-list-params";
import { toQueryString, useDeleteResource, useResourceList } from "@/lib/resource";

type Movement = { item: Pick<PackagingItem, "id" | "code" | "name" | "unit" | "quantity" | "unitCost">; type: PackagingMovementType };

export default function PackagingPage() {
  const params = useListParams();
  const dialog = useEntityDialog<PackagingItem>();
  const [movement, setMovement] = useState<Movement | null>(null);
  const { data: me } = useSession();
  const manages = me ? canManageCatalog(me.role) : false;
  const seesCost = me ? canSeeCostPrice(me.role) : false;
  const list = useResourceList<PackagingItem>(PACKAGING.key, PACKAGING.path, params.values);
  const remove = useDeleteResource(PACKAGING.key, PACKAGING.path, ["products"]);
  const filters = { search: params.get("search"), stockStatus: params.get("stockStatus") };

  const quickMove = (row: PackagingItem, type: PackagingMovementType, label: string) => {
    const Icon = MOVEMENT_ICONS[type];
    return (
      <Button size="sm" variant="outline" className="hidden sm:inline-flex" title={label} onClick={() => setMovement({ item: row, type })}>
        <Icon aria-hidden />
        <span className="hidden 2xl:inline">{label}</span>
      </Button>
    );
  };

  const columns: Column<PackagingItem>[] = [
    { key: "code", header: "Mã", sortKey: "code", className: "hidden sm:table-cell", cardHidden: true, cell: (row) => <span className="font-medium">{row.code}</span> },
    {
      key: "name",
      header: "Bao bì",
      sortKey: "name",
      className: "min-w-40 whitespace-normal",
      cell: (row) => (
        <div>
          <p>{row.name}</p>
          <p className="text-xs text-muted-foreground">
            <span className="sm:hidden">{row.code} · </span>
            {row.supplier ?? "Chưa có nhà cung cấp"}
          </p>
        </div>
      ),
    },
    { key: "unit", header: "ĐVT", className: "hidden md:table-cell", cell: (row) => row.unit },
    ...(seesCost
      ? [
          {
            key: "unitCost",
            header: "Đơn giá",
            sortKey: "unitCost",
            className: "text-right tabular-nums",
            cell: (row: PackagingItem) => (row.unitCost === null ? "—" : formatVnd(row.unitCost)),
          },
        ]
      : []),
    {
      key: "quantity",
      header: "Tồn",
      sortKey: "quantity",
      className: "text-right tabular-nums",
      cell: (row) => (
        <div>
          <p className="font-medium">{formatNumber(row.quantity)}</p>
          <p className="text-xs text-muted-foreground">Tối thiểu {formatNumber(row.minStock)}</p>
        </div>
      ),
    },
    { key: "stock", header: "Tình trạng", cell: (row) => <StockBadge status={row.stockStatus} /> },
    {
      key: "products",
      header: "Dùng cho",
      className: "hidden lg:table-cell",
      cell: (row) => (row.productCount > 0 ? `${formatNumber(row.productCount)} sản phẩm` : <span className="text-muted-foreground">Chưa gắn</span>),
    },
    ...(seesCost
      ? [
          {
            key: "value",
            header: "Giá trị tồn",
            className: "hidden xl:table-cell text-right tabular-nums",
            cell: (row: PackagingItem) => (row.unitCost === null ? "—" : formatVnd(row.quantity * row.unitCost)),
          },
        ]
      : []),
    {
      key: "actions",
      header: "",
      className: "w-px whitespace-nowrap",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1" onClick={(event) => event.stopPropagation()}>
          {manages && quickMove(row, "import", "Nhập")}
          {manages && row.quantity > 0 && quickMove(row, "export", "Xuất dùng")}
          <RowActions
            label={row.name}
            onView={() => dialog.view(row)}
            onEdit={manages ? () => dialog.edit(row) : undefined}
            onDelete={manages ? () => dialog.remove(row) : undefined}
          />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Bao bì"
        description="Thùng, hộp, tem, xốp… dùng để đóng gói sản phẩm. Kho bao bì tách riêng với kho hàng hoá; chi phí bao bì đã nằm trong giá nhập sản phẩm."
        actions={
          <div className="flex flex-wrap gap-2">
            <ExportButton path={`${PACKAGING.path}/export${toQueryString(filters)}`} fileName="bao-bi" />
            {manages && (
              <Button onClick={dialog.create}>
                <Plus aria-hidden />
                Thêm bao bì
              </Button>
            )}
          </div>
        }
      />
      <Toolbar>
        <SearchInput placeholder="Tìm tên, mã, nhà cung cấp" value={filters.search} onChange={(search) => params.update({ search })} />
        <FilterSelect
          label="Lọc theo tình trạng tồn"
          allLabel="Mọi tình trạng tồn"
          value={filters.stockStatus}
          options={optionsFrom(STOCK_STATUS_LABELS)}
          onChange={(stockStatus) => params.update({ stockStatus })}
        />
      </Toolbar>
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
        emptyIcon={PackageOpen}
        emptyTitle="Chưa có bao bì phù hợp"
        emptyDescription={manages ? "Bấm “Thêm bao bì” để khai báo thùng, hộp, tem… dùng đóng gói sản phẩm." : undefined}
      />

      {dialog.mode === "create" && <PackagingFormDialog onClose={dialog.close} />}
      {dialog.mode === "edit" && <PackagingFormDialog id={dialog.row?.id} onClose={dialog.close} />}
      {dialog.mode === "view" && dialog.row && (
        <PackagingDetailDialog
          id={dialog.row.id}
          onClose={dialog.close}
          onMove={(item, type) => {
            dialog.close();
            setMovement({ item, type });
          }}
        />
      )}
      {dialog.mode === "delete" && dialog.row && (
        <ConfirmDialog
          open
          title="Xoá bao bì?"
          description={`${dialog.row.name} sẽ bị xoá. Bao bì đã có lịch sử nhập / xuất hoặc đang nằm trong định mức sản phẩm thì không xoá được.`}
          successMessage="Đã xoá bao bì"
          onConfirm={() => remove.mutateAsync(dialog.row!.id)}
          onClose={dialog.close}
        />
      )}
      {movement && <PackagingMovementDialog item={movement.item} type={movement.type} onClose={() => setMovement(null)} />}
    </>
  );
}
