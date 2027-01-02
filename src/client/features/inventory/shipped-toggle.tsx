import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PackageCheck } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { formatDateTime } from "@shared/format";
import type { InventoryTransaction } from "@shared/types";
import { ConfirmDialog } from "@/components/common/dialogs";
import { apiRequest } from "@/lib/api";
import { refreshAfterChange } from "@/lib/resource";
import { cn } from "@/lib/utils";
import { useUserNames } from "@/features/users/use-user-names";

/** Chỉ phiếu xuất đã xác nhận mới có hàng để đóng gói gửi đi. */
export const canMarkShipped = (row: Pick<InventoryTransaction, "type" | "status">) =>
  row.type === "export" && row.status === "confirmed";

/**
 * Ô tích "Đã gửi" cho phiếu xuất: tích là lưu ngay; bỏ tích phải xác nhận để tránh bấm nhầm.
 * Bọc trong span chặn click để bấm ô tích (và hộp xác nhận, vốn nổi bọt qua portal) không mở chi tiết dòng.
 */
export function ShippedToggle({ row, showMeta = false }: { row: InventoryTransaction; showMeta?: boolean }) {
  const client = useQueryClient();
  const nameOf = useUserNames();
  const inputId = useId();
  const [confirming, setConfirming] = useState(false);
  const shipped = row.shippedAt !== null;
  const save = useMutation({
    mutationFn: (next: boolean) =>
      apiRequest(`/inventory/transactions/${row.id}/shipped`, { method: "POST", body: { shipped: next } }),
    onSuccess: () => refreshAfterChange(client, "inventory"),
  });
  const meta = shipped ? [nameOf(row.shippedBy), formatDateTime(row.shippedAt)].filter(Boolean).join(" · ") : "";

  return (
    <span className="inline-flex flex-col items-start gap-0.5" onClick={(event) => event.stopPropagation()}>
      <label
        htmlFor={inputId}
        title={shipped ? `Đã gửi: ${meta}` : "Tích khi đã đóng gói và gửi hàng đi"}
        className={cn(
          "inline-flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1 text-sm whitespace-nowrap select-none",
          shipped
            ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
          save.isPending && "opacity-60",
        )}
      >
        <input
          id={inputId}
          type="checkbox"
          className="size-4 accent-emerald-600"
          checked={shipped}
          disabled={save.isPending}
          onChange={(event) => {
            if (!event.target.checked) {
              setConfirming(true);
              return;
            }
            save.mutate(true, {
              onSuccess: () => toast.success(`Đã đánh dấu ${row.code} đã gửi hàng`),
              onError: (failure) => toast.error(failure.message),
            });
          }}
        />
        {shipped ? <PackageCheck className="size-4" aria-hidden /> : null}
        {shipped ? "Đã gửi" : "Chưa gửi"}
      </label>
      {showMeta && shipped && <span className="text-xs text-muted-foreground">{meta}</span>}
      {confirming && (
        <ConfirmDialog
          open
          title={`Bỏ đánh dấu đã gửi ${row.code}?`}
          description="Phiếu sẽ trở lại danh sách Chưa gửi. Chỉ làm khi hàng thực sự chưa được gửi đi."
          confirmLabel="Bỏ đánh dấu"
          successMessage={`Đã chuyển ${row.code} về Chưa gửi`}
          onConfirm={() => save.mutateAsync(false)}
          onClose={() => setConfirming(false)}
        />
      )}
    </span>
  );
}
