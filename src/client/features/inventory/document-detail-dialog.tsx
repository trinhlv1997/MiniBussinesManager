import { useMutation, useQueryClient } from "@tanstack/react-query";
import { canDeleteConfirmedExport, canImportStock } from "@shared/permissions";
import { useSession } from "@/features/auth/use-auth";
import { Eye, FileDown, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { formatDate, formatDateTime, formatNumber, formatVnd } from "@shared/format";
import type { InventoryTransactionDetail } from "@shared/types";
import { discountLabel } from "@shared/discount";
import { vatLabel } from "@shared/vat";
import { AppDialog, ConfirmDialog, DetailGrid } from "@/components/common/dialogs";
import { ErrorState, PageSkeleton } from "@/components/common/states";
import { DocumentStatusBadge, DocumentTypeBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSettings } from "@/features/settings/use-settings";
import { apiRequest } from "@/lib/api";
import { refreshAfterChange, useResourceDetail } from "@/lib/resource";
import { DocumentFormDialog, type DocumentKind } from "./document-form-dialog";
import { canExportInvoice, downloadInvoicePdf } from "./invoice-pdf";
import { InvoicePreviewDialog } from "./invoice-preview-dialog";
import { RecordHistory } from "@/features/audit/record-history";
import { useUserNames } from "@/features/users/use-user-names";
import { ShippedToggle, canMarkShipped } from "./shipped-toggle";

const BASE = "/inventory/transactions";

function RecipientLink({ document }: { document: InventoryTransactionDetail }) {
  if (!document.recipientCode) return null;
  const page = document.customerId ? "/khach-hang" : "/nhan-vien";
  return (
    <Link
      to={`${page}?search=${encodeURIComponent(document.recipientCode)}`}
      className="text-primary hover:underline"
    >
      {document.recipientCode} · {document.recipientName}
    </Link>
  );
}

function InvoiceButtons({ document }: { document: InventoryTransactionDetail }) {
  const settings = useSettings();
  const [previewing, setPreviewing] = useState(false);
  const download = useMutation({
    mutationFn: () => downloadInvoicePdf(document, settings.data!),
    onSuccess: () => toast.success(`Đã tạo phiếu xuất kho bán hàng ${document.code}`),
    onError: (failure) => toast.error(failure.message || "Không tạo được phiếu PDF"),
  });
  return (
    <>
      <Button variant="outline" disabled={!settings.data} onClick={() => setPreviewing(true)}>
        <Eye aria-hidden />
        Xem trước phiếu
      </Button>
      <Button variant="outline" disabled={!settings.data || download.isPending} onClick={() => download.mutate()}>
        <FileDown aria-hidden />
        {download.isPending ? "Đang tạo PDF..." : "In phiếu xuất kho (PDF)"}
      </Button>
      {previewing && settings.data && (
        <InvoicePreviewDialog document={document} company={settings.data} onClose={() => setPreviewing(false)} />
      )}
    </>
  );
}

function ReverseForm({ onSubmit, pending }: { onSubmit: (reason: string) => void; pending: boolean }) {
  const [reason, setReason] = useState("");
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <Label htmlFor="reverse-reason">Lý do đảo ngược</Label>
      <Textarea id="reverse-reason" rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
      <Button variant="destructive" size="sm" disabled={!reason.trim() || pending} onClick={() => onSubmit(reason)}>
        Xác nhận đảo ngược
      </Button>
    </div>
  );
}

export function DocumentDetailDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const client = useQueryClient();
  const { data, error } = useResourceDetail<InventoryTransactionDetail>("inventory", BASE, id);
  const nameOf = useUserNames();
  const { data: me } = useSession();
  const byWhom = (userId: number | null, at: string | null) =>
    at ? [nameOf(userId), formatDateTime(at)].filter(Boolean).join(" · ") : null;
  const [panel, setPanel] = useState<"edit" | "cancel" | "delete" | "reverse" | null>(null);

  const act = useMutation({
    mutationFn: ({ action, body }: { action: string; body?: unknown }) =>
      apiRequest(`${BASE}/${id}/${action}`, { method: "POST", body }),
    onSuccess: () => refreshAfterChange(client, "inventory", "products"),
  });
  const remove = useMutation({
    mutationFn: () => apiRequest(`${BASE}/${id}`, { method: "DELETE" }),
    onSuccess: () => refreshAfterChange(client, "inventory", "products"),
  });
  const run = (action: string, message: string, body?: unknown) =>
    act.mutate(
      { action, body },
      {
        onSuccess: () => {
          toast.success(message);
          setPanel(null);
        },
        onError: (failure) => toast.error(failure.message),
      },
    );

  if (panel === "edit" && data && data.type !== "reversal") {
    return <DocumentFormDialog kind={data.type as DocumentKind} document={data} onClose={() => setPanel(null)} />;
  }

  // Phiếu nhập: Nhân viên chỉ xem, không xác nhận / sửa / hủy / đảo ngược (server cũng chặn).
  const locked = data?.type === "import" && !(me && canImportStock(me.role));
  const isDraft = data?.status === "draft" && !locked;
  const canReverse = data?.status === "confirmed" && data.type !== "reversal" && !data.reversedBy && !locked;
  const canInvoice = data ? canExportInvoice(data) : false;
  // Phiếu xuất đã xác nhận, chưa đảo ngược: chỉ Quản trị được xoá (tồn kho được cộng lại; server cũng chặn).
  const canDeleteConfirmed = Boolean(
    data && me && data.type === "export" && data.status === "confirmed" && !data.reversedBy && canDeleteConfirmedExport(me.role),
  );

  return (
    <>
      <AppDialog
        open
        size="xl"
        onClose={onClose}
        title={data ? `Phiếu ${data.code}` : "Chi tiết phiếu kho"}
        footer={
          data && (isDraft || canReverse || canInvoice || canDeleteConfirmed) ? (
            <>
              {canInvoice && <InvoiceButtons document={data} />}
              {isDraft && (
                <>
                  <Button variant="outline" className="text-destructive" onClick={() => setPanel("delete")}>
                    <Trash2 aria-hidden />
                    Xoá phiếu
                  </Button>
                  <Button variant="outline" onClick={() => setPanel("cancel")}>Hủy phiếu</Button>
                  <Button variant="secondary" onClick={() => setPanel("edit")}>Chỉnh sửa</Button>
                  <Button disabled={act.isPending} onClick={() => run("confirm", "Đã xác nhận phiếu và cập nhật tồn kho")}>
                    Xác nhận phiếu
                  </Button>
                </>
              )}
              {canDeleteConfirmed && (
                <Button variant="outline" className="text-destructive" onClick={() => setPanel("delete")}>
                  <Trash2 aria-hidden />
                  Xoá phiếu
                </Button>
              )}
              {canReverse && panel !== "reverse" && (
                <Button variant="outline" onClick={() => setPanel("reverse")}>Đảo ngược phiếu</Button>
              )}
            </>
          ) : undefined
        }
      >
        {error && <ErrorState description={error.message} />}
        {!data && !error && <PageSkeleton />}
        {data && (
          <div className="space-y-4">
            <DetailGrid
              items={[
                ["Loại phiếu", <DocumentTypeBadge key="type" type={data.type} />],
                ["Trạng thái", <DocumentStatusBadge key="status" status={data.status} />],
                ["Ngày chứng từ", formatDate(data.transactionDate)],
                ["Lập phiếu", byWhom(data.createdBy, data.createdAt)],
                ["Xác nhận", byWhom(data.confirmedBy, data.confirmedAt)],
                ...(canMarkShipped(data) ? ([["Gửi hàng", <ShippedToggle key="shipped" row={data} showMeta />]] as [string, ReactNode][]) : []),
                ...(data.type === "export"
                  ? ([["Người nhận", data.recipientCode && <RecipientLink key="recipient" document={data} />]] as [string, ReactNode][])
                  : []),
                ["Tham chiếu", data.reference],
                ["Lý do", data.reason],
                ["Đảo ngược của phiếu", data.reversalOfCode],
                ["Đã được đảo ngược bởi", data.reversedBy?.code],
                ["Ghi chú", data.note],
              ]}
            />
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sản phẩm</TableHead>
                    <TableHead className="text-right">Thay đổi tồn</TableHead>
                    <TableHead className="text-right">Đơn giá</TableHead>
                    <TableHead className="text-right">Thành tiền</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell>
                        <p>{line.productName}</p>
                        <p className="text-xs text-muted-foreground">{line.sku}</p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {line.quantityDelta > 0 ? "+" : "-"}
                        {formatNumber(Math.abs(line.quantityDelta))} {line.unit}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {line.unitPrice === null ? "—" : formatVnd(line.unitPrice)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {line.amount === null ? "—" : formatVnd(line.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {data.totalAmount === null && (
              <p className="text-right text-xs text-muted-foreground">Đơn giá phiếu nhập là giá nhập, chỉ Quản lý và Quản trị viên xem được.</p>
            )}
            {data.totalAmount !== null && data.totalAmount > 0 && data.vatRate === null && !data.discountAmount && (
              <p className="text-right text-sm">
                Tổng thành tiền: <span className="font-semibold tabular-nums">{formatVnd(data.totalAmount)}</span>
              </p>
            )}
            {data.totalAmount !== null && (data.vatRate !== null || Boolean(data.discountAmount)) && (
              <dl className="ml-auto grid w-fit grid-cols-[auto_auto] gap-x-6 gap-y-1 text-sm tabular-nums">
                <dt className="text-muted-foreground">Tiền hàng (chưa VAT)</dt>
                <dd className="text-right">{formatVnd(data.totalAmount)}</dd>
                {Boolean(data.discountAmount) && (
                  <>
                    <dt className="text-muted-foreground">{discountLabel(data.discountPercent)}</dt>
                    <dd className="text-right">−{formatVnd(data.discountAmount ?? 0)}</dd>
                    <dt className="text-muted-foreground">Sau chiết khấu</dt>
                    <dd className="text-right">{formatVnd(data.totalAmount - (data.discountAmount ?? 0))}</dd>
                  </>
                )}
                {data.vatRate !== null && (
                  <>
                    <dt className="text-muted-foreground">{vatLabel(data.vatRate)}</dt>
                    <dd className="text-right">{formatVnd(data.vatAmount ?? 0)}</dd>
                  </>
                )}
                <dt className="font-medium">Tổng thanh toán</dt>
                <dd className="text-right font-semibold">{formatVnd(data.grandTotal ?? 0)}</dd>
              </dl>
            )}
            <RecordHistory entityType="inventory_transaction" entityId={data.id} />
            {panel === "reverse" && (
              <ReverseForm
                pending={act.isPending}
                onSubmit={(reason) => run("reverse", "Đã tạo phiếu đảo ngược", { reason })}
              />
            )}
          </div>
        )}
      </AppDialog>
      {panel === "cancel" && (
        <ConfirmDialog
          open
          title="Hủy phiếu nháp?"
          description="Phiếu sẽ chuyển sang trạng thái đã hủy và không thể xác nhận nữa."
          confirmLabel="Hủy phiếu"
          successMessage="Đã hủy phiếu"
          onConfirm={() => act.mutateAsync({ action: "cancel" })}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === "delete" && data && (
        <ConfirmDialog
          open
          title={data.status === "draft" ? `Xoá phiếu nháp ${data.code}?` : `Xoá phiếu xuất đã xác nhận ${data.code}?`}
          description={
            data.status === "draft"
              ? "Phiếu bị xoá hẳn khỏi danh sách (vd khách từ chối nhận hàng). Phiếu nháp chưa trừ tồn kho nên không cần hoàn kho. Không thể khôi phục."
              : `Phiếu bị xoá hẳn và ${data.lines.length} sản phẩm (SL ${data.totalQuantity}) được cộng lại vào tồn kho; doanh thu của phiếu cũng không còn tính. Nhật ký vẫn ghi lại việc xoá. Không thể khôi phục.`
          }
          confirmLabel="Xoá phiếu"
          successMessage={`Đã xoá phiếu ${data.code}`}
          onConfirm={() => remove.mutateAsync().then(onClose)}
          onClose={() => setPanel(null)}
        />
      )}
    </>
  );
}
