import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm, useWatch, type FieldValues, type Resolver } from "react-hook-form";
import { formatVnd } from "@shared/format";
import type { PricingProduct } from "@shared/types";
import { pricingProductCreateSchema, pricingProductSchema, type PricingProductCreateInput } from "@shared/validation/pricing";
import { FormDialog } from "@/components/common/dialogs";
import { NumberField, SelectField } from "@/components/common/form-controls";
import { useSaveForm } from "@/hooks/use-save-form";
import { useSaveResource } from "@/lib/resource";
import { PRICING_KEY, usePricingCandidates } from "./use-pricing";

type Values = Omit<PricingProductCreateInput, "productId"> & { productId?: number | string };

/**
 * Thêm một sản phẩm có sẵn vào Bảng giá (không tạo sản phẩm mới: thêm ở màn Sản phẩm trước), hoặc sửa giá bán / chi phí.
 * Ba giá bán (niêm yết, đại lý, NPP) đều nhập tay và ghi vào sản phẩm, để phiếu xuất kho dùng đúng giá.
 */
export function ProductPricingDialog({ product, onClose }: { product?: PricingProduct; onClose: () => void }) {
  const creating = !product;
  const candidates = usePricingCandidates(creating);
  const form = useForm<Values>({
    resolver: zodResolver(creating ? pricingProductCreateSchema : pricingProductSchema) as unknown as Resolver<Values & FieldValues>,
    defaultValues: {
      productId: undefined,
      salePrice: product?.salePrice ?? 0,
      distributorPrice: product?.distributorPrice ?? product?.salePrice ?? 0,
      dealerPrice: product?.dealerPrice ?? product?.salePrice ?? 0,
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
    setValue("dealerPrice", candidate.dealerPrice ?? candidate.salePrice);
  }, [picked, candidates.data, setValue]);

  return (
    <FormDialog
      open
      onClose={onClose}
      title={creating ? "Thêm mẫu vào bảng giá" : `Sửa giá ${product.name}`}
      description="Mọi lần sửa đều được lưu lịch sử."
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
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-medium">Giá bán (₫/bóng)</legend>
        <NumberField control={form.control} name="salePrice" label="Giá niêm yết (khách lẻ)" />
        <NumberField control={form.control} name="dealerPrice" label="Giá đại lý" />
        <NumberField control={form.control} name="distributorPrice" label="Giá NPP (trước chiết khấu)" />
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-medium">Chi phí (₫/bóng)</legend>
        <NumberField control={form.control} name="bulbCost" label="Giá bóng" />
        <NumberField control={form.control} name="boxCost" label="Vỏ hộp" hint="Tính đủ vào giá gốc" />
        <NumberField control={form.control} name="cartonCost" label="Vỏ thùng / bóng" />
      </fieldset>
    </FormDialog>
  );
}
