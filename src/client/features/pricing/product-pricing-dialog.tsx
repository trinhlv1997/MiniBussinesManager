import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm, useWatch, type FieldValues, type Resolver } from "react-hook-form";
import { formatVnd } from "@shared/format";
import { formatRate } from "@shared/pricing-calc";
import type { PricingProduct } from "@shared/types";
import { pricingProductCreateSchema, pricingProductSchema, type PricingProductCreateInput } from "@shared/validation/pricing";
import { FormDialog } from "@/components/common/dialogs";
import { NumberField, SelectField } from "@/components/common/form-controls";
import { useSaveForm } from "@/hooks/use-save-form";
import { useSaveResource } from "@/lib/resource";
import { PRICING_KEY, usePricingCandidates, usePricingSettings } from "./use-pricing";

type Values = Omit<PricingProductCreateInput, "productId"> & { productId?: number | string };

/**
 * Thêm một sản phẩm có sẵn vào Bảng giá (không tạo sản phẩm mới: thêm ở màn Sản phẩm trước), hoặc sửa giá bán / chi phí.
 * Giá đại lý không nhập: server tính = giá niêm yết × tỷ lệ trong Thông số chung và ghi vào sản phẩm.
 */
export function ProductPricingDialog({ product, onClose }: { product?: PricingProduct; onClose: () => void }) {
  const creating = !product;
  const candidates = usePricingCandidates(creating);
  const settings = usePricingSettings();
  const form = useForm<Values>({
    resolver: zodResolver(creating ? pricingProductCreateSchema : pricingProductSchema) as unknown as Resolver<Values & FieldValues>,
    defaultValues: {
      productId: undefined,
      salePrice: product?.salePrice ?? 0,
      distributorPrice: product?.distributorPrice ?? product?.salePrice ?? 0,
      bulbCost: product?.costs?.bulbCost ?? 0,
      boxCost: product?.costs?.boxCost ?? 0,
      cartonCost: product?.costs?.cartonCost ?? 0,
    },
  });
  const { save, formError, pending } = useSaveForm({
    mutation: useSaveResource(PRICING_KEY, "/pricing/products", ["products"]),
    id: product?.productId,
    setError: form.setError,
    successMessage: creating ? "Đã thêm mẫu vào bảng giá" : "Đã cập nhật giá",
    onDone: onClose,
  });

  // Chọn sản phẩm thì điền sẵn giá bán hiện tại của sản phẩm đó.
  const picked = useWatch({ control: form.control, name: "productId" });
  const { setValue } = form;
  useEffect(() => {
    const candidate = candidates.data?.find((row) => String(row.id) === String(picked));
    if (!candidate) return;
    setValue("salePrice", candidate.salePrice);
    setValue("distributorPrice", candidate.distributorPrice ?? candidate.salePrice);
  }, [picked, candidates.data, setValue]);
  const ratio = settings.data ? formatRate(settings.data.boxRatio, 0) : "theo Thông số chung";

  return (
    <FormDialog
      open
      onClose={onClose}
      title={creating ? "Thêm mẫu vào bảng giá" : `Sửa giá ${product.name}`}
      description={
        settings.data
          ? `Giá đại lý tự tính = giá niêm yết × ${formatRate(settings.data.dealerRatio, 0)}. Mọi lần sửa đều được lưu lịch sử.`
          : "Giá đại lý tự tính theo tỷ lệ trong Thông số chung. Mọi lần sửa đều được lưu lịch sử."
      }
      error={formError}
      pending={pending}
      onSubmit={form.handleSubmit(save)}
    >
      {creating && (
        <SelectField
            control={form.control}
            name="productId"
            label="Sản phẩm"
            placeholder={candidates.isPending ? "Đang tải…" : "Chọn sản phẩm đang kinh doanh"}
            hint="Chưa có sản phẩm? Thêm ở màn Sản phẩm trước."
            options={(candidates.data ?? []).map((row) => ({ value: String(row.id), label: `${row.sku} · ${row.name} (${formatVnd(row.salePrice)})` }))}
        />
      )}
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Giá bán (₫/bóng)</legend>
        <NumberField control={form.control} name="salePrice" label="Giá niêm yết (khách lẻ)" />
        <NumberField control={form.control} name="distributorPrice" label="Giá NPP (trước chiết khấu)" />
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-medium">Chi phí (₫/bóng)</legend>
        <NumberField control={form.control} name="bulbCost" label="Giá bóng" />
        <NumberField control={form.control} name="boxCost" label="Vỏ hộp 100%" hint={`Tính vào giá ${ratio}`} />
        <NumberField control={form.control} name="cartonCost" label="Vỏ thùng / bóng" />
      </fieldset>
    </FormDialog>
  );
}
