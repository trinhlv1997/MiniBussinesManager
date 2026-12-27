import { useQuery } from "@tanstack/react-query";
import { ExternalLink, FileDown, Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PRICE_LIST_KIND_INFO, priceListKindsFor, type PriceListKind } from "@shared/price-list";
import type { PriceListItem } from "@shared/types";
import { AppDialog } from "@/components/common/dialogs";
import { FilterSelect } from "@/components/common/list-controls";
import { ErrorState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/features/auth/use-auth";
import { useSettings } from "@/features/settings/use-settings";
import { apiRequest } from "@/lib/api";
import { toQueryString } from "@/lib/resource";
import { cn } from "@/lib/utils";
import { PRODUCTS, categoryOptions, useCategories } from "./product-dialogs";
import { priceListFileName, priceListPdfBlob } from "./price-list-pdf";

/** Nguồn sản phẩm: mọi sản phẩm đang kinh doanh (màn Sản phẩm) hoặc chỉ các mẫu trong Bảng giá & Chiết khấu. */
const SOURCES = {
  products: { key: PRODUCTS.key, path: `${PRODUCTS.path}/price-list` },
  pricing: { key: "pricing", path: "/pricing/price-list" },
} as const;

/**
 * Bảng giá PDF: chọn 1 trong 4 kiểu (Đầy đủ / NPP / Đại lý / Giá niêm yết) và danh mục (hoặc tất cả, nhóm theo
 * danh mục), xem trước ngay trong app rồi in hoặc tải. Chỉ lấy sản phẩm đang kinh doanh, theo tìm kiếm đang có.
 */
export function PriceListDialog({
  source = "products",
  search,
  categoryId: initialCategoryId = "",
  onClose,
}: {
  source?: keyof typeof SOURCES;
  search: string;
  categoryId?: string;
  onClose: () => void;
}) {
  const { data: me } = useSession();
  const kinds = me ? priceListKindsFor(me.role) : [];
  const [kind, setKind] = useState<PriceListKind>(kinds.includes("full") ? "full" : "dealer");
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const categories = useCategories();
  const categoryName = categories.data?.find((category) => String(category.id) === categoryId)?.name ?? null;
  const settings = useSettings();
  const frame = useRef<HTMLIFrameElement>(null);
  const { key, path } = SOURCES[source];

  const items = useQuery({
    queryKey: [key, "price-list", search, categoryId],
    queryFn: () => apiRequest<PriceListItem[]>(`${path}${toQueryString({ search, categoryId })}`),
  });
  const scope = [categoryName && `Danh mục: ${categoryName}`, search && `Tìm: “${search}”`].filter(Boolean).join(" · ") || null;

  const pdf = useQuery({
    queryKey: ["price-list-pdf", kind, items.data, settings.data, scope],
    queryFn: async () => URL.createObjectURL(await priceListPdfBlob({ kind, items: items.data!, company: settings.data!, scope })),
    enabled: Boolean(items.data && settings.data),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const url = pdf.data;

  // Giải phóng bộ nhớ của file PDF tạm khi đổi kiểu bảng giá hoặc đóng hộp thoại.
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const print = () => {
    try {
      frame.current?.contentWindow?.focus();
      frame.current?.contentWindow?.print();
    } catch {
      // Safari, điện thoại không cho in từ khung xem trước: mở tab mới để in.
      if (url) window.open(url, "_blank", "noopener");
    }
  };

  const error = items.error ?? settings.error ?? pdf.error;
  const loading = !error && !url;

  return (
    <AppDialog
      open
      size="xl"
      onClose={onClose}
      title="Bảng giá sản phẩm (PDF)"
      description={`Sản phẩm đang kinh doanh${scope ? ` · ${scope}` : ""}${items.data ? ` · ${items.data.length} sản phẩm` : ""}. Giá đại lý / NPP để trống được tính bằng giá niêm yết.`}
      footer={
        <>
          <Button variant="outline" asChild disabled={!url}>
            <a href={url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden />
              Mở tab mới
            </a>
          </Button>
          <Button variant="outline" disabled={!url} onClick={print}>
            <Printer aria-hidden />
            In
          </Button>
          <Button asChild disabled={!url}>
            <a href={url} download={priceListFileName(kind)}>
              <FileDown aria-hidden />
              Tải PDF
            </a>
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-col gap-1.5 sm:flex-row sm:items-center">
        <span className="text-sm font-medium">Danh mục</span>
        <FilterSelect
          label="Danh mục in trong bảng giá"
          allLabel="Tất cả danh mục"
          value={categoryId}
          options={categoryOptions(categories.data)}
          onChange={setCategoryId}
        />
      </div>
      <div role="radiogroup" aria-label="Kiểu bảng giá" className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {kinds.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={kind === option}
            onClick={() => setKind(option)}
            className={cn(
              "rounded-lg border px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50",
              kind === option && "border-primary bg-accent font-medium ring-2 ring-primary/30",
            )}
          >
            {PRICE_LIST_KIND_INFO[option].label}
          </button>
        ))}
      </div>
      {loading && <Skeleton className="h-[62dvh] w-full" />}
      {error && (
        <ErrorState
          description={error.message || "Không tạo được bảng giá"}
          onRetry={() => (items.error ? items.refetch() : settings.error ? settings.refetch() : pdf.refetch())}
        />
      )}
      {url && <iframe ref={frame} src={url} title="Xem trước bảng giá" className="h-[62dvh] w-full rounded-md border bg-muted" />}
    </AppDialog>
  );
}
