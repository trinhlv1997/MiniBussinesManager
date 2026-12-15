import { FileText, FolderTree, Package, Plus } from "lucide-react";
import { useState } from "react";
import { formatNumber, formatVnd } from "@shared/format";
import { priceForTier } from "@shared/pricing";
import { PRODUCT_STATUS_LABELS, STOCK_STATUS_LABELS } from "@shared/labels";
import { canManageCatalog, canSeeCostPrice, canSeeDistributorPrice } from "@shared/permissions";
import type { Product } from "@shared/types";
import { DataTable, type Column } from "@/components/common/data-table";
import { ConfirmDialog } from "@/components/common/dialogs";
import {
  ExportButton,
  FilterSelect,
  RowActions,
  SearchInput,
  Toolbar,
  optionsFrom,
} from "@/components/common/list-controls";
import { PageHeader } from "@/components/common/page-header";
import { ProductStatusBadge, StockBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/use-auth";
import { CategoryDialog } from "@/features/products/category-dialog";
import { PriceListDialog } from "@/features/products/price-list-dialog";
import {
  CATEGORIES,
  PRODUCTS,
  ProductDetailDialog,
  ProductFormDialog,
  categoryOptions,
  useCategories,
} from "@/features/products/product-dialogs";
import { useEntityDialog } from "@/hooks/use-entity-dialog";
import { useListParams } from "@/hooks/use-list-params";
import { toQueryString, useDeleteResource, useResourceList } from "@/lib/resource";

export default function ProductsPage() {
  const params = useListParams();
  const dialog = useEntityDialog<Product>();
  const { data: me } = useSession();
  // Nhân viên chỉ xem sản phẩm và không thấy giá nhập (server cũng chặn / ẩn).
  const manages = me ? canManageCatalog(me.role) : false;
  const seesCost = me ? canSeeCostPrice(me.role) : false;
  // Nhân viên không xem giá phân phối (NPP): bỏ phần "PP …" ở cột Giá bán.
  const seesDistributor = me ? canSeeDistributorPrice(me.role) : false;
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [priceListOpen, setPriceListOpen] = useState(false);
  const categories = useCategories();
  const list = useResourceList<Product>(PRODUCTS.key, PRODUCTS.path, params.values);
  const remove = useDeleteResource(PRODUCTS.key, PRODUCTS.path, ["inventory", CATEGORIES.key]);

  const allColumns: Column<Product>[] = [
    { key: "sku", header: "Mã SKU", sortKey: "sku", className: "hidden sm:table-cell", cardHidden: true, cell: (row) => <span className="font-medium">{row.sku}</span> },
    {
      key: "name",
      header: "Sản phẩm",
      className: "min-w-40 whitespace-normal",
      sortKey: "name",
      cell: (row) => (
        <div className="min-w-28">
          <p>{row.name}</p>
          <p className="text-xs text-muted-foreground">
            <span className="sm:hidden">{row.sku} · </span>
            {row.brand && `${row.brand} · `}
            {row.categoryName}
          </p>
        </div>
      ),
    },
    {
      key: "warranty",
      header: "Bảo hành",
      className: "hidden whitespace-nowrap 2xl:table-cell",
      cell: (row) => (row.warrantyMonths > 0 ? `${row.warrantyMonths} tháng` : "—"),
    },
    {
      key: "costPrice",
      header: "Giá nhập",
      sortKey: "costPrice",
      className: "hidden text-right lg:table-cell",
      cell: (row) => <span className="tabular-nums">{row.costPrice === null ? "—" : formatVnd(row.costPrice)}</span>,
    },
    {
      key: "salePrice",
      header: "Giá bán",
      sortKey: "salePrice",
      className: "hidden text-right md:table-cell",
      cell: (row) => (
        <div className="tabular-nums leading-tight">
          <p title="Giá khách lẻ">{formatVnd(row.salePrice)}</p>
          <p className="text-xs whitespace-nowrap text-muted-foreground" title={seesDistributor ? "Giá đại lý · Giá phân phối" : "Giá đại lý"}>
            ĐL {formatNumber(priceForTier(row, "normal"))}
            {seesDistributor && ` · PP ${formatNumber(priceForTier(row, "vip"))}`}
          </p>
        </div>
      ),
    },
    {
      key: "quantity",
      header: "Tồn kho",
      sortKey: "quantity",
      className: "text-right",
      cell: (row) => (
        <div className="space-y-1">
          <p className="tabular-nums whitespace-nowrap">
            {formatNumber(row.quantity)} {row.unit}
          </p>
          <div className="sm:hidden">
            <StockBadge status={row.stockStatus} />
          </div>
        </div>
      ),
    },
    { key: "stock", header: "Tình trạng", className: "hidden sm:table-cell", cardHidden: true, cell: (row) => <StockBadge status={row.stockStatus} /> },
    {
      key: "status",
      header: "Trạng thái",
      className: "hidden xl:table-cell",
      cell: (row) => <ProductStatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "",
      className: "w-10",
      cell: (row) => (
        <RowActions
          label={row.name}
          onView={() => dialog.view(row)}
          onEdit={manages ? () => dialog.edit(row) : undefined}
          onDelete={manages ? () => dialog.remove(row) : undefined}
        />
      ),
    },
  ];
  const columns = seesCost ? allColumns : allColumns.filter((column) => column.key !== "costPrice");

  const filters = {
    search: params.get("search"),
    categoryId: params.get("categoryId"),
    stockStatus: params.get("stockStatus"),
    status: params.get("status"),
  };

  return (
    <>
      <PageHeader
        title="Sản phẩm"
        description={
          manages
            ? "Quản lý thiết bị điện, đồ điện tử, thương hiệu, bảo hành và giá bán."
            : "Tra cứu thiết bị điện, đồ điện tử, bảo hành, giá bán và tồn kho."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {manages && (
              <Button variant="outline" onClick={() => setCategoriesOpen(true)}>
                <FolderTree aria-hidden />
                Danh mục
              </Button>
            )}
            <Button variant="outline" onClick={() => setPriceListOpen(true)}>
              <FileText aria-hidden />
              Bảng giá
            </Button>
            <ExportButton path={`/products/export${toQueryString(filters)}`} fileName="san-pham" />
            {manages && (
              <Button onClick={dialog.create}>
                <Plus aria-hidden />
                Thêm mới
              </Button>
            )}
          </div>
        }
      />
      <Toolbar>
        <SearchInput
          placeholder="Tìm tên, SKU, thương hiệu"
          value={filters.search}
          onChange={(search) => params.update({ search })}
        />
        <FilterSelect
          label="Lọc theo danh mục"
          allLabel="Tất cả danh mục"
          value={filters.categoryId}
          options={categoryOptions(categories.data)}
          onChange={(categoryId) => params.update({ categoryId })}
        />
        <FilterSelect
          label="Lọc theo tình trạng tồn kho"
          allLabel="Mọi tình trạng tồn"
          value={filters.stockStatus}
          options={optionsFrom(STOCK_STATUS_LABELS)}
          onChange={(stockStatus) => params.update({ stockStatus })}
        />
        <FilterSelect
          label="Lọc theo trạng thái"
          allLabel="Tất cả trạng thái"
          value={filters.status}
          options={optionsFrom(PRODUCT_STATUS_LABELS)}
          onChange={(status) => params.update({ status })}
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
        emptyIcon={Package}
        emptyTitle="Chưa có sản phẩm phù hợp"
      />

      {categoriesOpen && <CategoryDialog onClose={() => setCategoriesOpen(false)} />}
      {priceListOpen && (
        <PriceListDialog
          search={filters.search}
          categoryId={filters.categoryId}
          categoryName={categories.data?.find((category) => String(category.id) === filters.categoryId)?.name ?? null}
          onClose={() => setPriceListOpen(false)}
        />
      )}
      {dialog.mode === "create" && <ProductFormDialog onClose={dialog.close} />}
      {dialog.mode === "edit" && <ProductFormDialog id={dialog.row?.id} onClose={dialog.close} />}
      {dialog.mode === "view" && dialog.row && (
        <ProductDetailDialog id={dialog.row.id} onClose={dialog.close} />
      )}
      {dialog.mode === "delete" && dialog.row && (
        <ConfirmDialog
          open
          title="Xóa sản phẩm?"
          description={`${dialog.row.name} sẽ bị xóa. Sản phẩm đã có giao dịch kho thì không xóa được.`}
          successMessage="Đã xóa sản phẩm"
          onConfirm={() => remove.mutateAsync(dialog.row!.id)}
          onClose={dialog.close}
        />
      )}
    </>
  );
}
