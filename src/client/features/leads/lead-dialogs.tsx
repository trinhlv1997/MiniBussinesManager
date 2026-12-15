import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ExternalLink, Pencil, PhoneCall, RotateCcw, XCircle } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Link } from "react-router";
import { toast } from "sonner";
import { daysBetween, formatDate, formatDateTime, vnToday } from "@shared/format";
import { CUSTOMER_TYPE_LABELS, type CustomerType } from "@shared/labels";
import {
  LEAD_POTENTIAL_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_STATUS_LABELS,
  LEAD_TIER_LABELS,
  DEFAULT_LEAD_FOLLOW_UP_DAYS,
  isLeadOpen,
  isLeadOverdue,
  type LeadPotential,
  type LeadStatus,
} from "@shared/leads";
import { canAssignTier, managesAllLeads } from "@shared/permissions";
import type { Lead } from "@shared/types";
import { leadSchema, type LeadFormValues, type LeadInput } from "@shared/validation/leads";
import { AppDialog, DetailGrid, FormDialog } from "@/components/common/dialogs";
import { DateField, SelectField, TextareaField } from "@/components/common/form-controls";
import { FormField } from "@/components/common/form-field";
import { optionsFrom } from "@/components/common/list-controls";
import { ErrorState, PageSkeleton } from "@/components/common/states";
import { StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/use-auth";
import { useSettings } from "@/features/settings/use-settings";
import { useAuthorshipItems } from "@/features/users/use-user-names";
import { useSaveForm } from "@/hooks/use-save-form";
import { apiRequest } from "@/lib/api";
import { refreshAfterChange, useResourceDetail, useSaveResource } from "@/lib/resource";

export const LEADS = { key: "leads", path: "/leads" };
/** Đổi khách tiềm năng có thể tạo khách hàng mới, nên tải lại cả danh sách khách hàng. */
const RELATED = ["customers"];

const POTENTIAL_TONES: Record<LeadPotential, "danger" | "warning" | "neutral"> = { high: "danger", medium: "warning", low: "neutral" };
const STATUS_TONES: Record<LeadStatus, "warning" | "info" | "success" | "neutral"> = { new: "warning", caring: "info", converted: "success", lost: "neutral" };

export const PotentialBadge = ({ potential }: { potential: LeadPotential }) => (
  <StatusBadge tone={POTENTIAL_TONES[potential]}>{LEAD_POTENTIAL_LABELS[potential]}</StatusBadge>
);
export const LeadStatusBadge = ({ status }: { status: LeadStatus }) => (
  <StatusBadge tone={STATUS_TONES[status]}>{LEAD_STATUS_LABELS[status]}</StatusBadge>
);

/**
 * Hạn chăm sóc theo Cài đặt (số ngày kể từ ngày bắt đầu CS). Trả về hàm cho biết khách đã chăm sóc
 * bao nhiêu ngày nếu đã quá hạn ("Cần xử lý"), ngược lại null.
 */
export function useLeadOverdue() {
  const settings = useSettings();
  const days = settings.data?.leadFollowUpDays ?? DEFAULT_LEAD_FOLLOW_UP_DAYS;
  const today = vnToday();
  return (lead: Pick<Lead, "status" | "startDate">) =>
    isLeadOverdue(lead, today, days) ? daysBetween(lead.startDate!, today) : null;
}

/** Trạng thái kèm cảnh báo "Cần xử lý · N ngày" khi khách đang chăm sóc đã quá hạn. */
export const LeadStateBadge = ({ status, overdueDays }: { status: LeadStatus; overdueDays: number | null }) =>
  overdueDays === null ? (
    <LeadStatusBadge status={status} />
  ) : (
    <span title={`Đã chăm sóc ${overdueDays} ngày mà chưa thành khách: gọi lại, thêm vào danh sách hoặc xoá nếu không còn tiềm năng`}>
      <StatusBadge tone="danger">
        <AlertTriangle aria-hidden className="mr-1 size-3" />
        Cần xử lý · {overdueDays} ngày
      </StatusBadge>
    </span>
  );

/** Màu nền dòng theo trạng thái trên bảng khách tiềm năng; Cần xử lý có thêm vạch đỏ bên trái. */
export function leadRowClass(status: LeadStatus, overdue: boolean) {
  if (overdue) return "bg-red-50 hover:bg-red-100/70 shadow-[inset_4px_0_0_var(--color-red-500)] dark:bg-red-950/40 dark:hover:bg-red-950/60";
  return {
    new: undefined,
    caring: "bg-blue-50/60 hover:bg-blue-100/60 dark:bg-blue-950/30 dark:hover:bg-blue-950/50",
    converted: "bg-emerald-50/60 hover:bg-emerald-100/60 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50",
    lost: "bg-muted/40 text-muted-foreground",
  }[status];
}

/** "Bắt đầu chăm sóc": Chưa liên hệ → Đang chăm sóc, ngày bắt đầu = hôm nay (dùng ở chi tiết và nút trên dòng). */
export function useStartCare() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (lead: Lead) => apiRequest<Lead>(`${LEADS.path}/${lead.id}/start`, { method: "POST" }),
    onSuccess: () => refreshAfterChange(client, LEADS.key),
  });
  return {
    isPending: mutation.isPending,
    mutate: (lead: Lead) =>
      mutation.mutate(lead, {
        onSuccess: () => toast.success(`Đã bắt đầu chăm sóc ${lead.name}`),
        onError: (error) => toast.error(error.message),
      }),
  };
}

/** Nhân viên để chọn làm PIC: chỉ Quản trị / Quản lý mới cần (và mới được gọi API này). */
export function usePicOptions(enabled: boolean) {
  const query = useQuery({
    queryKey: [LEADS.key, "pics"],
    queryFn: () => apiRequest<{ id: number; code: string; fullName: string; status: string }[]>(`${LEADS.path}/pics`),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
  return (query.data ?? []).map((employee) => ({
    value: String(employee.id),
    label: `${employee.code} · ${employee.fullName}${employee.status === "resigned" ? " (đã nghỉ)" : ""}`,
  }));
}

export function LeadFormDialog({ lead, onClose }: { lead?: Lead; onClose: () => void }) {
  const { data: me } = useSession();
  const manages = me ? managesAllLeads(me.role) : false;
  const pics = usePicOptions(manages);
  const form = useForm<LeadFormValues, unknown, LeadInput>({
    resolver: zodResolver(leadSchema),
    defaultValues: {
      name: lead?.name ?? "",
      phone: lead?.phone ?? "",
      address: lead?.address ?? "",
      note: lead?.note ?? "",
      picEmployeeId: lead?.picEmployeeId ?? (manages ? null : me?.employeeId ?? null),
      potential: lead?.potential ?? "medium",
      // Khách mới nhập thường chưa liên hệ: để trống ngày bắt đầu chăm sóc → "Chưa liên hệ".
      startDate: lead?.startDate ?? "",
      tier: lead?.tier ?? "normal",
      source: lead?.source ?? null,
    },
  });
  const { errors } = form.formState;
  const startDate = useWatch({ control: form.control, name: "startDate" });
  const { save, formError, pending } = useSaveForm({
    mutation: useSaveResource(LEADS.key, LEADS.path, RELATED),
    id: lead?.id,
    setError: form.setError,
    successMessage: lead ? "Đã lưu khách tiềm năng" : "Đã thêm khách tiềm năng",
    onDone: onClose,
  });

  return (
    <FormDialog open onClose={onClose} title={lead ? "Sửa khách tiềm năng" : "Thêm khách tiềm năng"} error={formError} pending={pending} onSubmit={form.handleSubmit(save)}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Tên khách" autoFocus error={errors.name} {...form.register("name")} />
        <FormField label="Số điện thoại" inputMode="tel" error={errors.phone} {...form.register("phone")} />
      </div>
      <FormField label="Địa chỉ" error={errors.address} {...form.register("address")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField control={form.control} name="tier" label="Loại khách" options={optionsFrom(LEAD_TIER_LABELS)} />
        <SelectField control={form.control} name="potential" label="Mức độ tiềm năng" options={optionsFrom(LEAD_POTENTIAL_LABELS)} />
        {manages ? (
          <SelectField control={form.control} name="picEmployeeId" label="PIC (nhân viên chăm sóc)" placeholder="Chưa giao" options={pics} />
        ) : (
          <div className="space-y-1.5 text-sm">
            <p className="font-medium">PIC (nhân viên chăm sóc)</p>
            <p className="text-muted-foreground">{lead ? (lead.picEmployeeName ?? "Chưa giao") : "Bạn (tự giao khi thêm)"}</p>
          </div>
        )}
        <div className="space-y-1">
          <DateField
            control={form.control}
            name="startDate"
            label="Ngày bắt đầu chăm sóc"
            hint={startDate ? undefined : "Để trống nếu chưa liên hệ: khách ở trạng thái “Chưa liên hệ”"}
          />
          {startDate && (
            <button type="button" className="text-xs text-primary hover:underline" onClick={() => form.setValue("startDate", "", { shouldDirty: true })}>
              Xoá ngày (chưa liên hệ)
            </button>
          )}
        </div>
        <SelectField
          control={form.control}
          name="source"
          label="Nguồn (không bắt buộc)"
          placeholder="Chưa rõ"
          options={optionsFrom(LEAD_SOURCE_LABELS)}
        />
      </div>
      <TextareaField label="Ghi chú" rows={3} error={errors.note} {...form.register("note")} />
    </FormDialog>
  );
}

/** "Thêm vào danh sách": chọn cá nhân / doanh nghiệp rồi tạo khách hàng chính thức. */
function ConvertDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const client = useQueryClient();
  const [type, setType] = useState<CustomerType>(lead.tier === "basic" ? "individual" : "business");
  const convert = useMutation({
    mutationFn: () => apiRequest<Lead>(`${LEADS.path}/${lead.id}/convert`, { body: { type } }),
    onSuccess: () => refreshAfterChange(client, LEADS.key, ...RELATED),
  });
  return (
    <AppDialog
      open
      size="md"
      onClose={onClose}
      title="Thêm vào danh sách khách hàng"
      description={`Tạo khách hàng chính thức từ "${lead.name}". Hồ sơ tiềm năng được giữ lại làm lịch sử.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button
            disabled={convert.isPending}
            onClick={() =>
              convert.mutate(undefined, {
                onSuccess: (result) => {
                  toast.success(`Đã thêm vào danh sách khách hàng (${result.customerCode})`);
                  onClose();
                },
                onError: (error) => toast.error(error.message),
              })
            }
          >
            <CheckCircle2 aria-hidden />
            {convert.isPending ? "Đang thêm…" : "Thêm vào danh sách"}
          </Button>
        </>
      }
    >
      <DetailGrid
        items={[
          ["Tên", lead.name],
          ["Số điện thoại", lead.phone],
          ["Hạng khách hàng", `${LEAD_TIER_LABELS[lead.tier]} (giá bán theo hạng này)`],
          ["Nhân viên chăm sóc", lead.picEmployeeName ?? "Chưa giao"],
        ]}
      />
      <div className="space-y-1.5">
        <Label>Loại khách hàng</Label>
        <div className="flex gap-2">
          {(Object.keys(CUSTOMER_TYPE_LABELS) as CustomerType[]).map((value) => (
            <Button key={value} type="button" size="sm" variant={type === value ? "default" : "outline"} onClick={() => setType(value)}>
              {CUSTOMER_TYPE_LABELS[value]}
            </Button>
          ))}
        </div>
      </div>
    </AppDialog>
  );
}

function LostDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const client = useQueryClient();
  const [reason, setReason] = useState("");
  const lost = useMutation({
    mutationFn: () => apiRequest<Lead>(`${LEADS.path}/${lead.id}/lost`, { body: { reason: reason.trim() || null } }),
    onSuccess: () => refreshAfterChange(client, LEADS.key),
  });
  return (
    <AppDialog
      open
      size="md"
      onClose={onClose}
      title="Đánh dấu không thành công?"
      description={lead.name}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button
            variant="destructive"
            disabled={lost.isPending}
            onClick={() =>
              lost.mutate(undefined, {
                onSuccess: () => {
                  toast.success("Đã đóng hồ sơ: không thành công");
                  onClose();
                },
                onError: (error) => toast.error(error.message),
              })
            }
          >
            Không thành công
          </Button>
        </>
      }
    >
      <div className="space-y-1.5">
        <Label htmlFor="lost-reason">
          Lý do <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
        </Label>
        <Textarea id="lost-reason" rows={3} autoFocus value={reason} placeholder="Ví dụ: chê giá cao, đã mua bên khác, không liên lạc được…" onChange={(event) => setReason(event.target.value)} />
        <p className="text-xs text-muted-foreground">Có thể mở lại hồ sơ để chăm sóc tiếp bất cứ lúc nào.</p>
      </div>
    </AppDialog>
  );
}

export function LeadDetailDialog({ id, onEdit, onClose }: { id: number; onEdit: (lead: Lead) => void; onClose: () => void }) {
  const client = useQueryClient();
  const { data: me } = useSession();
  const detail = useResourceDetail<Lead>(LEADS.key, LEADS.path, id);
  const authorship = useAuthorshipItems();
  const [panel, setPanel] = useState<"convert" | "lost" | null>(null);
  const reopen = useMutation({
    mutationFn: () => apiRequest<Lead>(`${LEADS.path}/${id}/reopen`, { method: "POST" }),
    onSuccess: () => refreshAfterChange(client, LEADS.key),
  });
  const start = useStartCare();
  const overdueDays = useLeadOverdue();
  const lead = detail.data;
  const open = lead ? isLeadOpen(lead.status) : false;
  const canConvertTier = lead && me ? canAssignTier(me.role, lead.tier) : false;

  if (lead && panel === "convert") return <ConvertDialog lead={lead} onClose={() => setPanel(null)} />;
  if (lead && panel === "lost") return <LostDialog lead={lead} onClose={() => setPanel(null)} />;

  return (
    <AppDialog
      open
      onClose={onClose}
      title={lead?.name ?? "Khách tiềm năng"}
      footer={
        lead && (
          <div className="flex w-full flex-wrap justify-end gap-2">
            {open && (
              <>
                <Button variant="outline" onClick={() => setPanel("lost")}>
                  <XCircle aria-hidden />
                  Không thành công
                </Button>
                <Button variant="secondary" onClick={() => onEdit(lead)}>
                  <Pencil aria-hidden />
                  Sửa
                </Button>
                {lead.status === "new" && (
                  <Button disabled={start.isPending} onClick={() => start.mutate(lead)}>
                    <PhoneCall aria-hidden />
                    Bắt đầu chăm sóc
                  </Button>
                )}
                <Button
                  variant={lead.status === "new" ? "secondary" : "default"}
                  disabled={!canConvertTier}
                  title={canConvertTier ? undefined : "Khách NPP chỉ Quản lý hoặc Quản trị viên được thêm"}
                  onClick={() => setPanel("convert")}
                >
                  <CheckCircle2 aria-hidden />
                  Thêm vào danh sách
                </Button>
              </>
            )}
            {lead.status === "lost" && (
              <>
                <Button variant="secondary" onClick={() => onEdit(lead)}>
                  <Pencil aria-hidden />
                  Sửa
                </Button>
                <Button
                  disabled={reopen.isPending}
                  onClick={() =>
                    reopen.mutate(undefined, {
                      onSuccess: () => toast.success("Đã mở lại, tiếp tục chăm sóc"),
                      onError: (error) => toast.error(error.message),
                    })
                  }
                >
                  <RotateCcw aria-hidden />
                  Mở lại
                </Button>
              </>
            )}
            {lead.status === "converted" && lead.customerId && (
              <Button asChild>
                <Link to={`/khach-hang?search=${encodeURIComponent(lead.customerCode ?? lead.phone)}`} onClick={onClose}>
                  <ExternalLink aria-hidden />
                  Xem khách hàng {lead.customerCode}
                </Link>
              </Button>
            )}
          </div>
        )
      }
    >
      {detail.isPending && <PageSkeleton />}
      {detail.error && <ErrorState description={detail.error.message} onRetry={() => detail.refetch()} />}
      {lead && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <LeadStateBadge status={lead.status} overdueDays={overdueDays(lead)} />
            <PotentialBadge potential={lead.potential} />
            <StatusBadge tone="info">{LEAD_TIER_LABELS[lead.tier]}</StatusBadge>
          </div>
          {lead.tier === "vip" && open && !canConvertTier && (
            <p className="text-sm text-muted-foreground">Khách NPP: nhờ Quản lý hoặc Quản trị viên bấm "Thêm vào danh sách".</p>
          )}
          <DetailGrid
            items={[
              ["Số điện thoại", <a key="p" href={`tel:${lead.phone}`} className="text-primary hover:underline">{lead.phone}</a>],
              ["Địa chỉ", lead.address],
              ["PIC (nhân viên chăm sóc)", lead.picEmployeeName ? `${lead.picEmployeeCode} · ${lead.picEmployeeName}` : "Chưa giao"],
              ["Ngày bắt đầu chăm sóc", lead.startDate ? formatDate(lead.startDate) : "Chưa liên hệ"],
              ["Nguồn", lead.source ? LEAD_SOURCE_LABELS[lead.source] : null],
              ...(lead.status === "converted" ? ([["Thành khách hàng", `${lead.customerCode ?? ""} · ${formatDateTime(lead.convertedAt)}`]] as [string, string][]) : []),
              ...(lead.status === "lost" ? ([["Lý do không thành công", lead.lostReason ?? "—"]] as [string, string][]) : []),
              ...authorship(lead),
            ]}
          />
          {lead.note && (
            <div>
              <h3 className="mb-1 text-xs text-muted-foreground">Ghi chú</h3>
              <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{lead.note}</p>
            </div>
          )}
        </div>
      )}
    </AppDialog>
  );
}
