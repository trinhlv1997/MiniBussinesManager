import { useQuery } from "@tanstack/react-query";
import { ExternalLink, FileDown, Printer } from "lucide-react";
import { useEffect, useRef } from "react";
import type { CompanySettings, InventoryTransactionDetail } from "@shared/types";
import { AppDialog } from "@/components/common/dialogs";
import { ErrorState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { invoiceFileName, invoicePdfBlob } from "./invoice-pdf";

/**
 * Xem trước phiếu xuất kho bán hàng ngay trong app: PDF tạo trên trình duyệt (như khi tải về),
 * hiển thị bằng trình xem PDF có sẵn của trình duyệt. Không gọi thêm API ngoài thông tin khách hàng.
 */
export function InvoicePreviewDialog({
  document,
  company,
  onClose,
}: {
  document: InventoryTransactionDetail;
  company: CompanySettings;
  onClose: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const pdf = useQuery({
    // Cả phiếu trong khoá: phiếu nháp sửa xong mở lại thì tạo bản xem trước mới.
    queryKey: ["invoice-preview", document, company],
    queryFn: async () => URL.createObjectURL(await invoicePdfBlob(document, company)),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const url = pdf.data;

  // Giải phóng bộ nhớ của file PDF tạm khi đóng xem trước.
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const print = () => {
    try {
      frame.current?.contentWindow?.focus();
      frame.current?.contentWindow?.print();
    } catch {
      // Một số trình duyệt (Safari, điện thoại) không cho in từ khung xem trước: mở tab mới để in.
      if (url) window.open(url, "_blank", "noopener");
    }
  };

  return (
    <AppDialog
      open
      size="xl"
      onClose={onClose}
      title={`Xem trước phiếu ${document.code}`}
      description={
        document.status === "draft"
          ? "Phiếu nháp, chưa trừ tồn kho: bản in có chữ chìm \"BẢN NHÁP\"."
          : "Bản xem trước giống hệt file PDF khi tải về."
      }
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
            <a href={url} download={invoiceFileName(document)}>
              <FileDown aria-hidden />
              Tải PDF
            </a>
          </Button>
        </>
      }
    >
      {pdf.isPending && <Skeleton className="h-[70dvh] w-full" />}
      {pdf.error && (
        <ErrorState description={pdf.error.message || "Không tạo được bản xem trước"} onRetry={() => pdf.refetch()} />
      )}
      {url && (
        <iframe
          ref={frame}
          src={url}
          title={`Phiếu xuất kho ${document.code}`}
          className="h-[70dvh] w-full rounded-md border bg-muted"
        />
      )}
    </AppDialog>
  );
}
