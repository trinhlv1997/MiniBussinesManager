import { ImagePlus, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  Controller,
  type Control,
  type FieldError,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";
import { toast } from "sonner";
import { formatNumber } from "@shared/format";
import { DatePicker } from "@/components/common/date-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { imageToSmallDataUrl } from "@/lib/image";

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: { message?: string };
  hint?: string;
  children: (props: { id: string; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const description = error?.message ?? hint;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, invalid: Boolean(error) })}
      {description && (
        <p className={error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {description}
        </p>
      )}
    </div>
  );
}

export function TextareaField({
  label,
  error,
  ...props
}: ComponentProps<typeof Textarea> & { label: string; error?: FieldError }) {
  return (
    <Field label={label} error={error}>
      {({ id, invalid }) => <Textarea id={id} aria-invalid={invalid} rows={3} {...props} />}
    </Field>
  );
}

type ControlledProps<T extends FieldValues> = {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  hint?: string;
};

export function SelectField<T extends FieldValues>({
  control,
  name,
  label,
  hint,
  options,
  placeholder = "Chọn",
}: ControlledProps<T> & { options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} hint={hint} error={fieldState.error}>
          {({ id, invalid }) => (
            <Select value={field.value ? String(field.value) : ""} onValueChange={field.onChange}>
              <SelectTrigger id={id} aria-invalid={invalid} className="w-full">
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent>
                {options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
    />
  );
}

export function DateField<T extends FieldValues>({ control, name, label, hint }: ControlledProps<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} hint={hint} error={fieldState.error}>
          {({ id, invalid }) => (
            <DatePicker id={id} invalid={invalid} value={field.value ?? ""} onChange={field.onChange} />
          )}
        </Field>
      )}
    />
  );
}

/** Số chữ số (bỏ dấu chấm nghìn, dấu trừ) đứng trước vị trí con trỏ. */
const digitsBefore = (text: string, position: number) => text.slice(0, position).replace(/\D/g, "").length;

/**
 * Ô nhập số nguyên có dấu chấm nghìn ("1.250.000"), dùng bàn phím số trên điện thoại.
 * - Xoá hết thì trả về undefined (ô trống); các Field nối với react-hook-form đổi thành null,
 *   vì react-hook-form coi undefined là "chưa có giá trị" và hiện lại giá trị ban đầu.
 * - Giữ con trỏ đúng chỗ sau khi định dạng lại, để sửa giữa số không bị nhảy về cuối.
 * - Xoá vào dấu chấm nghìn thì xoá luôn chữ số cạnh nó (thay vì không có gì xảy ra).
 * - Ô cho phép số âm nhận được dấu "-" gõ trước.
 */
export function NumberInput({
  value,
  onChange,
  onFocus,
  allowNegative = false,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: number | null | undefined;
  onChange: (value: number | undefined) => void;
  allowNegative?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const [minusOnly, setMinusOnly] = useState(false);
  const text =
    value === null || value === undefined
      ? minusOnly ? "-" : ""
      : `${value < 0 ? "-" : ""}${formatNumber(Math.abs(value))}`;

  useLayoutEffect(() => {
    const input = ref.current;
    const wanted = caret.current;
    caret.current = null;
    if (!input || wanted === null || document.activeElement !== input) return;
    let position = input.value.startsWith("-") ? 1 : 0;
    for (let seen = 0; position < input.value.length && seen < wanted; position += 1) {
      if (/\d/.test(input.value[position]!)) seen += 1;
    }
    input.setSelectionRange(position, position);
  });

  return (
    <Input
      ref={ref}
      inputMode={allowNegative ? "text" : "numeric"}
      autoComplete="off"
      className="tabular-nums"
      value={text}
      onFocus={(event) => {
        // Ô đang là 0 thì chọn sẵn, gõ số mới thay luôn.
        if (value === 0) event.target.select();
        onFocus?.(event);
      }}
      onChange={(event) => {
        const raw = event.target.value;
        const negative = allowNegative && raw.trim().startsWith("-");
        let before = digitsBefore(raw, event.target.selectionStart ?? raw.length);
        let digits = raw.replace(/\D/g, "");
        // Chỉ xoá mất dấu chấm nghìn: xoá chữ số cạnh nó.
        if (digits === text.replace(/\D/g, "") && raw.length < text.length) {
          const kind = (event.nativeEvent as InputEvent).inputType;
          if (kind === "deleteContentBackward" && before > 0) {
            digits = digits.slice(0, before - 1) + digits.slice(before);
            before -= 1;
          } else if (kind === "deleteContentForward") {
            digits = digits.slice(0, before) + digits.slice(before + 1);
          }
        }
        caret.current = before;
        setMinusOnly(negative && !digits);
        if (!digits) return onChange(undefined);
        const number = Number(digits);
        onChange(negative ? -number : number);
      }}
      {...props}
    />
  );
}

/**
 * Ô nhập phần trăm có tối đa 2 chữ số thập phân, nhận cả dấu phẩy kiểu Việt Nam ("2,5").
 * Giữ chữ đang gõ trong state để gõ dở "2," không bị xoá mất dấu phẩy.
 */
export function PercentInput({
  value,
  onChange,
  onBlur,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: number | null | undefined;
  onChange: (value: number | undefined) => void;
}) {
  const shown = value === null || value === undefined ? "" : value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      inputMode="decimal"
      autoComplete="off"
      className="tabular-nums"
      value={draft ?? shown}
      onChange={(event) => {
        const text = event.target.value.replace(/\s/g, "");
        if (!/^\d{0,3}([.,]\d{0,2})?$/.test(text)) return;
        setDraft(text);
        const number = Number(text.replace(",", "."));
        onChange(text === "" || Number.isNaN(number) ? undefined : number);
      }}
      onBlur={(event) => {
        setDraft(null);
        onBlur?.(event);
      }}
      {...props}
    />
  );
}

export function NumberField<T extends FieldValues>({
  control,
  name,
  label,
  hint,
  placeholder,
}: ControlledProps<T> & { placeholder?: string }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} hint={hint} error={fieldState.error}>
          {({ id, invalid }) => (
            <NumberInput
              id={id}
              aria-invalid={invalid}
              placeholder={placeholder}
              value={field.value}
              onChange={(next) => field.onChange(next ?? null)}
              onBlur={field.onBlur}
            />
          )}
        </Field>
      )}
    />
  );
}

export function ImageField<T extends FieldValues>({ control, name, label }: ControlledProps<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} error={fieldState.error} hint="PNG, JPG hoặc WebP. Ảnh được tự thu nhỏ.">
          {({ id }) => (
            <div className="flex items-center gap-3">
              <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                {field.value ? (
                  <img src={field.value} alt="" className="size-full object-cover" />
                ) : (
                  <ImagePlus className="size-5 text-muted-foreground" aria-hidden />
                )}
              </span>
              <Input
                id={id}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="min-w-0"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  imageToSmallDataUrl(file).then(field.onChange, (error: Error) =>
                    toast.error(error.message),
                  );
                }}
              />
              {field.value && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Bỏ ảnh"
                  onClick={() => field.onChange("")}
                >
                  <X aria-hidden />
                </Button>
              )}
            </div>
          )}
        </Field>
      )}
    />
  );
}
