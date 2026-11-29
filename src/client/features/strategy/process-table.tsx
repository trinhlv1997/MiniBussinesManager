import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDown, ArrowUp, CheckCircle2, Clock, ListOrdered, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { LEAD_TIER_LABELS } from "@shared/leads";
import type { CustomerTier } from "@shared/labels";
import type { Strategy, StrategyStep } from "@shared/types";
import { strategyStepSchema, type StrategyStepFormValues, type StrategyStepInput } from "@shared/validation/strategy";
import { ConfirmDialog, FormDialog } from "@/components/common/dialogs";
import { TextareaField } from "@/components/common/form-controls";
import { FormField } from "@/components/common/form-field";
import { StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSaveForm } from "@/hooks/use-save-form";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { STRATEGY_COLOR_CLASSES } from "./strategy-ui";
import { useSaveStrategyItem, useStrategyMutation } from "./use-strategies";

/** Ba loại khách theo kênh bán, cùng thứ tự và màu nhãn với Khách hàng / Khách tiềm năng. */
const TYPES: { tier: CustomerTier; key: "nppNote" | "dealerNote" | "retailNote"; tone: "warning" | "info" | "neutral" }[] = [
  { tier: "vip", key: "nppNote", tone: "warning" },
  { tier: "normal", key: "dealerNote", tone: "info" },
  { tier: "basic", key: "retailNote", tone: "neutral" },
];
const isShared = (step: StrategyStep) => TYPES.every(({ key }) => !step[key]);
const SHARED_TEXT = "Áp dụng chung cho cả 3 loại khách";

export function StepFormDialog({ strategyId, step, onClose }: { strategyId: number; step?: StrategyStep; onClose: () => void }) {
  const form = useForm<StrategyStepFormValues, unknown, StrategyStepInput>({
    resolver: zodResolver(strategyStepSchema),
    defaultValues: {
      title: step?.title ?? "",
      description: step?.description ?? "",
      timing: step?.timing ?? "",
      output: step?.output ?? "",
      nppNote: step?.nppNote ?? "",
      dealerNote: step?.dealerNote ?? "",
      retailNote: step?.retailNote ?? "",
      optional: step?.optional ?? false,
    },
  });
  const { errors } = form.formState;
  const { save, formError, pending } = useSaveForm({
    mutation: useSaveStrategyItem((id) => (id ? `/strategies/steps/${id}` : `/strategies/${strategyId}/steps`)),
    id: step?.id,
    setError: form.setError,
    successMessage: step ? "Đã lưu bước" : "Đã thêm bước",
    onDone: onClose,
  });
  return (
    <FormDialog open size="lg" onClose={onClose} title={step ? "Sửa bước quy trình" : "Thêm bước quy trình"} error={formError} pending={pending} onSubmit={form.handleSubmit(save)}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Tên bước" autoFocus placeholder="Ví dụ: Gửi mẫu khi khách xin" error={errors.title} {...form.register("title")} />
        <FormField label="Thời hạn" placeholder="Ví dụ: 2 ngày sau khi giao mẫu" error={errors.timing} {...form.register("timing")} />
      </div>
      <TextareaField label="Việc cần làm" rows={2} error={errors.description} {...form.register("description")} />
      <TextareaField label="Kết quả cần có" rows={2} error={errors.output} {...form.register("output")} />
      <div className="rounded-lg border p-3">
        <p className="mb-2 text-sm font-medium">Riêng theo loại khách</p>
        <p className="mb-3 text-xs text-muted-foreground">Để trống cả ba nếu bước này giống nhau cho mọi loại khách.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {TYPES.map(({ tier, key }) => (
            <TextareaField key={key} label={LEAD_TIER_LABELS[tier]} rows={2} error={errors[key]} {...form.register(key)} />
          ))}
        </div>
      </div>
      <Controller
        control={form.control}
        name="optional"
        render={({ field }) => (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={Boolean(field.value)} onChange={(event) => field.onChange(event.target.checked)} />
            Bước tùy chọn (không bắt buộc với mọi khách)
          </label>
        )}
      />
    </FormDialog>
  );
}

function StepMenu({ step, index, count, onEdit, onDelete }: { step: StrategyStep; index: number; count: number; onEdit: () => void; onDelete: () => void }) {
  const move = useStrategyMutation((direction: "up" | "down") => apiRequest(`/strategies/steps/${step.id}/move`, { body: { direction } }));
  const run = (direction: "up" | "down") => move.mutate(direction, { onError: (error) => toast.error(error.message) });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7" aria-label={`Thao tác với bước ${step.title}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden />
          Sửa
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index === 0} onSelect={() => run("up")}>
          <ArrowUp aria-hidden />
          Lên trên
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index === count - 1} onSelect={() => run("down")}>
          <ArrowDown aria-hidden />
          Xuống dưới
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 aria-hidden />
          Xoá
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StepNumber({ index, strategy, optional }: { index: number; strategy: Strategy; optional: boolean }) {
  return (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
        optional ? "border-2 border-dashed border-muted-foreground/40 text-muted-foreground" : STRATEGY_COLOR_CLASSES[strategy.color].solid,
      )}
    >
      {index + 1}
    </span>
  );
}

const OptionalBadge = () => <StatusBadge tone="neutral">Tùy chọn</StatusBadge>;
const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-muted-foreground">{children}</span>;

/**
 * Bảng quy trình của chiến lược (vd quy trình tìm kiếm khách hàng): mỗi dòng một bước, cột riêng cho
 * NPP / Đại lý / Khách lẻ. Màn rộng hiện dạng bảng; điện thoại / máy tính bảng hiện dạng thẻ theo bước.
 */
export function ProcessTable({ strategy, editable }: { strategy: Strategy; editable: boolean }) {
  const [editing, setEditing] = useState<StrategyStep | "new" | null>(null);
  const [deleting, setDeleting] = useState<StrategyStep | null>(null);
  const remove = useStrategyMutation((id: number) => apiRequest(`/strategies/steps/${id}`, { method: "DELETE" }));
  const steps = strategy.steps;
  if (steps.length === 0 && !editable) return null;

  return (
    <section aria-labelledby="process-title" className="grid gap-3">
      <div className="flex items-center gap-2">
        <ListOrdered className="size-4 text-muted-foreground" aria-hidden />
        <h3 id="process-title" className="font-semibold">Quy trình</h3>
        {steps.length > 0 && <span className="text-xs text-muted-foreground">{steps.length} bước</span>}
        {editable && (
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Thêm bước
          </Button>
        )}
      </div>

      {steps.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Chưa có quy trình. Thêm bước đầu tiên.</p>}

      {steps.length > 0 && (
        <>
          {/* Màn rộng: bảng đầy đủ cột. */}
          <Card className="hidden gap-0 overflow-hidden p-0 xl:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-12" />
                <col className="w-[22%]" />
                <col className="w-[13%]" />
                <col />
                <col />
                <col />
                <col className="w-[18%]" />
                {editable && <col className="w-10" />}
              </colgroup>
              <thead className="bg-muted/60 text-left">
                <tr>
                  <th className="px-3 py-2.5 font-medium">#</th>
                  <th className="px-3 py-2.5 font-medium">Bước & việc cần làm</th>
                  <th className="px-3 py-2.5 font-medium">Thời hạn</th>
                  {TYPES.map(({ tier, tone }) => (
                    <th key={tier} className="px-3 py-2.5 font-medium">
                      <StatusBadge tone={tone}>{LEAD_TIER_LABELS[tier]}</StatusBadge>
                    </th>
                  ))}
                  <th className="px-3 py-2.5 font-medium">Kết quả cần có</th>
                  {editable && <th className="sr-only">Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {steps.map((step, index) => (
                  <tr key={step.id} className={cn("border-t align-top", step.optional && "bg-muted/30")}>
                    <td className="px-3 py-3">
                      <StepNumber index={index} strategy={strategy} optional={step.optional} />
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium">
                        {step.title} {step.optional && <OptionalBadge />}
                      </p>
                      {step.description && <p className="mt-1 text-muted-foreground">{step.description}</p>}
                    </td>
                    <td className="px-3 py-3">{step.timing ?? <Muted>—</Muted>}</td>
                    {isShared(step) ? (
                      <td colSpan={3} className="px-3 py-3 text-center">
                        <Muted>{SHARED_TEXT}</Muted>
                      </td>
                    ) : (
                      TYPES.map(({ key }) => (
                        <td key={key} className="px-3 py-3">
                          {step[key] ?? <Muted>Như loại khác</Muted>}
                        </td>
                      ))
                    )}
                    <td className="px-3 py-3">{step.output ?? <Muted>—</Muted>}</td>
                    {editable && (
                      <td className="px-1 py-2">
                        <StepMenu step={step} index={index} count={steps.length} onEdit={() => setEditing(step)} onDelete={() => setDeleting(step)} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Màn hẹp: mỗi bước một thẻ, đường nối các bước bên trái. */}
          <ol className="grid gap-3 xl:hidden">
            {steps.map((step, index) => (
              <li key={step.id}>
                <Card className={cn("gap-3 p-4", step.optional && "border-dashed")}>
                  <div className="flex items-start gap-3">
                    <StepNumber index={index} strategy={strategy} optional={step.optional} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {step.title} {step.optional && <OptionalBadge />}
                      </p>
                      {step.timing && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock className="size-3" aria-hidden />
                          {step.timing}
                        </p>
                      )}
                    </div>
                    {editable && <StepMenu step={step} index={index} count={steps.length} onEdit={() => setEditing(step)} onDelete={() => setDeleting(step)} />}
                  </div>
                  {step.description && <p className="text-sm">{step.description}</p>}
                  {isShared(step) ? (
                    <p className="text-xs text-muted-foreground">{SHARED_TEXT}</p>
                  ) : (
                    <dl className="grid gap-2 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-3">
                      {TYPES.map(({ tier, key, tone }) => (
                        <div key={key}>
                          <dt>
                            <StatusBadge tone={tone}>{LEAD_TIER_LABELS[tier]}</StatusBadge>
                          </dt>
                          <dd className="mt-1">{step[key] ?? <Muted>Như loại khác</Muted>}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {step.output && (
                    <p className="flex gap-1.5 text-sm">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                      <span>
                        <span className="text-muted-foreground">Kết quả: </span>
                        {step.output}
                      </span>
                    </p>
                  )}
                </Card>
              </li>
            ))}
          </ol>
        </>
      )}

      {editing && <StepFormDialog strategyId={strategy.id} step={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Xoá bước này?"
        description={deleting?.title ?? ""}
        successMessage="Đã xoá bước"
        onConfirm={() => (deleting ? remove.mutateAsync(deleting.id) : Promise.resolve())}
        onClose={() => setDeleting(null)}
      />
    </section>
  );
}
