import { FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { formatNumber } from "@shared/format";
import { CUSTOMER_KINDS, CUSTOMER_KIND_LABELS, formatRate, percentToRate, type CustomerKind } from "@shared/pricing-calc";
import { AppDialog } from "@/components/common/dialogs";
import { PercentInput } from "@/components/common/form-controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadExcel } from "@/lib/download";
import { toQueryString } from "@/lib/resource";
import { useCategories } from "@/features/products/product-dialogs";
import { useDiscountTiers } from "./use-pricing";

const FILE_NAMES: Record<CustomerKind, string> = { distributor: "bang-gia-npp", dealer: "bang-gia-dai-ly", retail: "bang-gia-ban-le" };

/**
 * Xuất file Excel bảng giá gửi khách: chỉ giá bán (không giá vốn). Trong file, % chiết khấu và số lượng là ô vàng
 * khách tự sửa được; giá sau chiết khấu và thành tiền là công thức nên tự tính lại.
 */
export function ExportPriceSheetDialog({ search, categoryId, onClose }: { search?: string; categoryId?: string; onClose: () => void }) {
  const tiers = useDiscountTiers();
  const [kind, setKind] = useState<CustomerKind>("distributor");
  const [percent, setPercent] = useState<number | undefined>(0);
  const [customerName, setCustomerName] = useState("");
  const filtered = Boolean(search || categoryId);
  const categories = useCategories();
  const categoryName = categories.data?.find((category) => String(category.id) === categoryId)?.name;
  const [onlyFiltered, setOnlyFiltered] = useState(filtered);
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const query = toQueryString({
        customerKind: kind,
        discountRate: percentToRate(Math.min(percent ?? 0, 99)),
        customerName: customerName.trim() || undefined,
        search: onlyFiltered ? search : undefined,
        categoryId: onlyFiltered ? categoryId : undefined,
      });
      await downloadExcel(`/pricing/export${query}`, FILE_NAMES[kind]);
      toast.success("Đã xuất file Excel bảng giá");
      onClose();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const steps = tiers.data?.filter((tier) => tier.rate > 0) ?? [];

  return (
    <AppDialog
      open
      onClose={onClose}
      size="md"
      title="Xuất Excel bảng giá cho khách"
      description="File chỉ có giá bán, không có giá vốn. Khách mở file sửa được % chiết khấu và số lượng (ô màu vàng), giá sau chiết khấu và thành tiền tự tính lại."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button onClick={download} disabled={busy}>
            <FileSpreadsheet aria-hidden />
            {busy ? "Đang xuất…" : "Tải file Excel"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label>Bảng giá cho</Label>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Bảng giá cho">
            {CUSTOMER_KINDS.map((option) => (
              <Button
                key={option}
                type="button"
                role="radio"
                aria-checked={kind === option}
                variant={kind === option ? "default" : "outline"}
                className="h-auto min-h-9 whitespace-normal px-2 py-1.5 text-xs sm:text-sm"
                onClick={() => setKind(option)}
              >
                {CUSTOMER_KIND_LABELS[option]}
              </Button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="export-discount">Chiết khấu ban đầu trong file (%)</Label>
          <PercentInput id="export-discount" className="sm:max-w-40" placeholder="0" value={percent} onChange={setPercent} />
          <p className="text-sm text-muted-foreground">
            Khách sửa lại được trong file (ô chiết khấu chung và từng dòng).
            {kind === "distributor" && steps.length > 0 && (
              <> File ghi kèm các mức NPP: {steps.map((tier) => `từ ${formatNumber(tier.minOrderValue)} ₫ được ${formatRate(tier.rate, 0)}`).join(", ")}.</>
            )}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="export-customer">Tên khách hàng (không bắt buộc)</Label>
          <Input id="export-customer" maxLength={100} placeholder="Ví dụ: Công ty Điện Minh Phát" value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
        </div>
        {filtered && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={onlyFiltered} onChange={(event) => setOnlyFiltered(event.target.checked)} />
            Chỉ xuất các mẫu đang lọc: {[categoryName && `danh mục ${categoryName}`, search && `tìm "${search}"`].filter(Boolean).join(", ")}
          </label>
        )}
        <p className="text-xs text-muted-foreground">Chỉ xuất các mẫu đang kinh doanh.</p>
      </div>
    </AppDialog>
  );
}
