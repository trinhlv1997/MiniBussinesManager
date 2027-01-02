import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch, type FieldError, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import {
  MAX_HOLIDAYS,
  MAX_MONTH_START_DAY,
  WINDOW_MINUTE_OPTIONS,
  periodOf,
  scheduleProblem,
  scheduleSummary,
  workPeriod,
} from "@shared/attendance";
import { formatDate, vnToday } from "@shared/format";
import type { CompanySettings } from "@shared/types";
import { TIME_OF_DAY } from "@shared/validation/common";
import {
  scheduleOf,
  settingsSchema,
  type SettingsFormValues,
  type SettingsInput,
} from "@shared/validation/reports";
import { DateField, Field, ImageField, NumberInput, SelectField, TextareaField } from "@/components/common/form-controls";
import { FormField } from "@/components/common/form-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { applyServerErrors } from "@/lib/form-errors";
import { SETTINGS_KEY } from "./use-settings";

export function CompanySettingsForm({ settings }: { settings: CompanySettings }) {
  const client = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<SettingsFormValues, unknown, SettingsInput>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      companyName: settings.companyName,
      logo: settings.logo ?? "",
      address: settings.address ?? "",
      phone: settings.phone ?? "",
      email: settings.email ?? "",
      taxCode: settings.taxCode ?? "",
      appName: settings.appName,
      vatRate: settings.vatRate,
      vatDefault: settings.vatDefault,
      leadFollowUpDays: settings.leadFollowUpDays,
      attendanceEnabled: settings.attendanceEnabled,
      officeIps: settings.officeIps.join("\n"),
      workMorningStart: settings.workMorningStart,
      workMorningEnd: settings.workMorningEnd,
      workAfternoonStart: settings.workAfternoonStart,
      workAfternoonEnd: settings.workAfternoonEnd,
      attendanceWindowMinutes: settings.attendanceWindowMinutes,
      holidays: settings.holidays,
      workMonthStartDay: settings.workMonthStartDay,
    },
  });
  const { errors } = form.formState;
  const save = useMutation({
    mutationFn: (body: SettingsInput) => apiRequest<CompanySettings>("/settings", { method: "PUT", body }),
    onSuccess: (saved) => client.setQueryData([SETTINGS_KEY], saved),
  });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    save.mutate(values, {
      onSuccess: () => toast.success("Đã lưu cài đặt"),
      onError: (error) => setFormError(applyServerErrors(error, form.setError)),
    });
  });

  const fixed: [string, string][] = [
    ["Định dạng ngày", settings.dateFormat],
    ["Đơn vị tiền tệ", settings.currency],
    ["Múi giờ", settings.timezone],
  ];

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Thông tin công ty</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField label="Tên công ty" error={errors.companyName} {...form.register("companyName")} />
          <FormField label="Mã số thuế" error={errors.taxCode} {...form.register("taxCode")} />
          <FormField label="Số điện thoại" inputMode="tel" error={errors.phone} {...form.register("phone")} />
          <FormField label="Email" type="email" error={errors.email} {...form.register("email")} />
          <div className="sm:col-span-2">
            <FormField label="Địa chỉ" error={errors.address} {...form.register("address")} />
          </div>
          <div className="sm:col-span-2">
            <ImageField control={form.control} name="logo" label="Logo" />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Cài đặt hệ thống</CardTitle>
          <CardDescription>Định dạng được cố định theo chuẩn Việt Nam để số liệu luôn nhất quán.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField label="Tên ứng dụng" error={errors.appName} {...form.register("appName")} />
          {fixed.map(([label, value]) => (
            <div key={label} className="space-y-1.5">
              <Label>{label}</Label>
              <Input value={value} disabled aria-label={label} />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Thuế VAT</CardTitle>
          <CardDescription>
            Áp dụng cho phiếu nhập kho và xuất kho có tick "Tính VAT". Đơn giá trên phiếu là giá chưa thuế, VAT cộng
            thêm. Doanh thu và lợi nhuận tính gồm VAT (quyết toán thuế làm riêng). Đổi thuế suất chỉ áp dụng cho phiếu
            lập sau đó.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Controller
            control={form.control}
            name="vatRate"
            render={({ field }) => (
              <Field label="Thuế suất VAT (%)" error={errors.vatRate} hint="Ví dụ 8 hoặc 10">
                {({ id, invalid }) => (
                  <NumberInput
                    id={id}
                    aria-invalid={invalid}
                    value={field.value}
                    onChange={(next) => field.onChange(next ?? null)}
                  />
                )}
              </Field>
            )}
          />
          <Controller
            control={form.control}
            name="vatDefault"
            render={({ field }) => (
              <div className="flex items-start gap-2.5 rounded-lg border p-3 sm:self-end">
                <input
                  id="vat-default"
                  type="checkbox"
                  className="mt-0.5 size-4 accent-primary"
                  checked={Boolean(field.value)}
                  onChange={(event) => field.onChange(event.target.checked)}
                />
                <Label htmlFor="vat-default" className="block font-normal leading-snug">
                  <span className="font-medium">Tick sẵn "Tính VAT" cho phiếu mới</span>
                  <span className="block text-muted-foreground">Người lập phiếu vẫn bỏ tick được.</span>
                </Label>
              </div>
            )}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Khách tiềm năng</CardTitle>
          <CardDescription>
            Khách đang chăm sóc mà đã qua số ngày này kể từ ngày bắt đầu chăm sóc (gọi lần đầu) vẫn chưa thành khách
            sẽ được tô màu cảnh báo "Cần xử lý" để gọi lại hoặc xoá nếu không còn tiềm năng.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Controller
            control={form.control}
            name="leadFollowUpDays"
            render={({ field }) => (
              <Field label="Cảnh báo sau (ngày)" error={errors.leadFollowUpDays} hint="Ví dụ 2: gọi ngày 1 thì ngày 3 báo cần xử lý">
                {({ id, invalid }) => <NumberInput id={id} aria-invalid={invalid} value={field.value} onChange={(next) => field.onChange(next ?? null)} />}
              </Field>
            )}
          />
        </CardContent>
      </Card>
      <AttendanceSettings form={form} />
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Đang lưu…" : "Lưu"}
      </Button>
    </form>
  );
}

type SettingsForm = UseFormReturn<SettingsFormValues, unknown, SettingsInput>;

/** Bật chức năng Chấm công và khai báo IP wifi văn phòng (chỉ chấm được khi đang ở mạng này). */
function AttendanceSettings({ form }: { form: SettingsForm }) {
  const myIp = useQuery({
    queryKey: [SETTINGS_KEY, "my-ip"],
    queryFn: () => apiRequest<{ ip: string | null }>("/settings/my-ip"),
    staleTime: 60 * 1000,
  });
  const text = String(useWatch({ control: form.control, name: "officeIps" }) ?? "");
  const ip = myIp.data?.ip;
  const listed = Boolean(ip && text.split(/[\s,;]+/).includes(ip));
  const { errors } = form.formState;
  const [morningStart, morningEnd, afternoonStart, afternoonEnd, windowMinutes] = useWatch({
    control: form.control,
    name: ["workMorningStart", "workMorningEnd", "workAfternoonStart", "workAfternoonEnd", "attendanceWindowMinutes"],
  });
  const schedule = scheduleOf({
    workMorningStart: String(morningStart ?? ""),
    workMorningEnd: String(morningEnd ?? ""),
    workAfternoonStart: String(afternoonStart ?? ""),
    workAfternoonEnd: String(afternoonEnd ?? ""),
    attendanceWindowMinutes: Number(windowMinutes),
  });
  const complete = [morningStart, morningEnd, afternoonStart, afternoonEnd].every((time) => TIME_OF_DAY.test(String(time ?? "")));
  const problem = complete ? scheduleProblem(schedule) : null;
  const summary = complete && !problem ? scheduleSummary(schedule) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Chấm công</CardTitle>
        <CardDescription>
          Bật để mọi người thấy menu Chấm công: mỗi ngày bấm Vào một lần và Ra một lần trong khung giờ quanh giờ đầu /
          cuối ca. Tắt thì menu ẩn, dữ liệu đã chấm vẫn giữ nguyên.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={form.control}
          name="attendanceEnabled"
          render={({ field }) => (
            <div className="flex items-start gap-2.5 rounded-lg border p-3 sm:col-span-2">
              <input
                id="attendance-enabled"
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={Boolean(field.value)}
                onChange={(event) => field.onChange(event.target.checked)}
              />
              <Label htmlFor="attendance-enabled" className="block font-normal leading-snug">
                <span className="font-medium">Sử dụng chức năng Chấm công</span>
                <span className="block text-muted-foreground">Áp dụng cho mọi tài khoản đã gắn hồ sơ nhân viên.</span>
              </Label>
            </div>
          )}
        />
        <div className="space-y-2 sm:col-span-2">
          <TextareaField
            label="IP wifi văn phòng (mỗi dòng một IP)"
            placeholder="Để trống: chấm công từ mạng nào cũng được"
            error={errors.officeIps as FieldError | undefined}
            {...form.register("officeIps")}
          />
          {ip && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              IP hiện tại của bạn: <span className="font-mono text-foreground">{ip}</span>
              {listed ? (
                <span>(đã có trong danh sách)</span>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => form.setValue("officeIps", text.trim() ? `${text.trim()}\n${ip}` : ip, { shouldDirty: true })}
                >
                  Thêm IP này
                </Button>
              )}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Mở trang này bằng máy đang kết nối wifi văn phòng rồi bấm "Thêm IP này". Nhà mạng đổi IP thì cần cập nhật lại.
          </p>
        </div>
        <div className="grid gap-4 sm:col-span-2 sm:grid-cols-4">
          <FormField label="Ca sáng bắt đầu" type="time" error={errors.workMorningStart} {...form.register("workMorningStart")} />
          <FormField label="Ca sáng kết thúc" type="time" error={errors.workMorningEnd} {...form.register("workMorningEnd")} />
          <FormField label="Ca chiều bắt đầu" type="time" error={errors.workAfternoonStart} {...form.register("workAfternoonStart")} />
          <FormField label="Ca chiều kết thúc" type="time" error={errors.workAfternoonEnd} {...form.register("workAfternoonEnd")} />
        </div>
        <SelectField
          control={form.control}
          name="attendanceWindowMinutes"
          label="Cho phép chấm sớm / muộn"
          options={WINDOW_MINUTE_OPTIONS.map((minutes) => ({ value: String(minutes), label: `± ${minutes} phút` }))}
        />
        <div className="rounded-lg bg-muted/60 p-3 text-sm sm:self-end">
          {summary ? (
            <>
              <p>
                <span className="font-medium">Vào:</span> {summary.checkIn}
              </p>
              <p>
                <span className="font-medium">Ra:</span> {summary.checkOut}
              </p>
            </>
          ) : (
            <p className="text-destructive">{problem?.[1] ?? "Nhập đủ giờ làm việc để xem khung chấm công."}</p>
          )}
        </div>
        <p className="text-sm text-muted-foreground sm:col-span-2">
          Công của các ngày đã chấm được tính lại theo giờ làm mới, nên hạn chế đổi giờ giữa tháng.
        </p>
        <WorkMonthField form={form} />
        <HolidaysField form={form} />
      </CardContent>
    </Card>
  );
}

const START_DAY_OPTIONS = Array.from({ length: MAX_MONTH_START_DAY }, (_, index) => ({
  value: String(index + 1),
  label: index === 0 ? "Ngày 1 (theo tháng dương lịch)" : `Ngày ${index + 1}`,
}));

/** Ngày bắt đầu kỳ công: vd 15 → kỳ tháng 11 là 15/10–14/11 (đặt tên theo tháng kết thúc kỳ). */
function WorkMonthField({ form }: { form: SettingsForm }) {
  const startDay = Number(useWatch({ control: form.control, name: "workMonthStartDay" })) || 1;
  const current = periodOf(vnToday(), startDay);
  const { from, to } = workPeriod(current, startDay);
  return (
    <>
      <SelectField control={form.control} name="workMonthStartDay" label="Tháng làm việc (kỳ công) bắt đầu từ" options={START_DAY_OPTIONS} />
      <div className="rounded-lg bg-muted/60 p-3 text-sm sm:self-end">
        Kỳ công hiện tại (tháng {current.slice(5)}/{current.slice(0, 4)}): <span className="font-medium">{formatDate(from)} – {formatDate(to)}</span>
      </div>
    </>
  );
}

/** Ngày nghỉ (lễ, Tết…): không chấm công, không tính vào công chuẩn, không tính vắng. */
/** Số đợt nghỉ hiện khi thu gọn (các đợt sắp tới). */
const COLLAPSED_HOLIDAYS = 3;

function HolidaysField({ form }: { form: SettingsForm }) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "holidays" });
  const values = useWatch({ control: form.control, name: "holidays" }) ?? [];
  const errors = form.formState.errors.holidays;
  const listError = errors?.root ?? errors;
  const [expanded, setExpanded] = useState(false);

  // Thu gọn: chỉ các đợt chưa qua, gần nhất trước; dòng đang có lỗi thì luôn hiện để sửa được.
  const today = vnToday();
  const upcoming = fields
    .map((_, index) => index)
    .filter((index) => (values[index]?.to ?? "") >= today)
    .slice(0, COLLAPSED_HOLIDAYS);
  const withErrors = fields.map((_, index) => index).filter((index) => errors?.[index]);
  const visible = expanded ? null : new Set([...upcoming, ...withErrors]);
  const hidden = visible ? fields.length - visible.size : 0;
  return (
    <div className="space-y-3 sm:col-span-2">
      <div>
        <Label>Ngày nghỉ (lễ, Tết, nghỉ công ty)</Label>
        <p className="text-sm text-muted-foreground">
          Không chấm công, không tính vào công chuẩn và không tính vắng. Nghỉ một ngày thì chọn Từ ngày và Đến ngày giống nhau.
        </p>
      </div>
      {fields.length > 0 && (
        <ul className="space-y-3">
          {fields.map((field, index) => visible && !visible.has(index) ? null : (
            <li key={field.id} className="grid items-start gap-3 rounded-lg border p-3 sm:grid-cols-[10rem_10rem_minmax(0,1fr)_auto]">
              <DateField control={form.control} name={`holidays.${index}.from`} label="Từ ngày" />
              <DateField control={form.control} name={`holidays.${index}.to`} label="Đến ngày" />
              <FormField label="Tên" placeholder="Vd: Tết Nguyên đán" error={form.formState.errors.holidays?.[index]?.name} {...form.register(`holidays.${index}.name`)} />
              <Button type="button" variant="ghost" className="sm:mt-6" onClick={() => remove(index)}>
                Xoá
              </Button>
            </li>
          ))}
        </ul>
      )}
      {listError?.message && <p className="text-sm text-destructive">{listError.message}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={fields.length >= MAX_HOLIDAYS}
          onClick={() => {
            append({ from: today, to: today, name: "" });
            setExpanded(true);
          }}
        >
          Thêm ngày nghỉ
        </Button>
        {(expanded || hidden > 0) && fields.length > COLLAPSED_HOLIDAYS && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setExpanded((value) => !value)}>
            {expanded ? "Thu gọn" : `Xem tất cả (${fields.length})`}
          </Button>
        )}
        {hidden > 0 && <span className="text-sm text-muted-foreground">Đang ẩn {hidden} đợt nghỉ đã qua hoặc ở xa hơn</span>}
      </div>
    </div>
  );
}
