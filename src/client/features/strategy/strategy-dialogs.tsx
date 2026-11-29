import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch, type Control } from "react-hook-form";
import { toast } from "sonner";
import { STRATEGY_COLORS, STRATEGY_COLOR_LABELS, STRATEGY_ICONS, MAX_STRATEGIES, type StrategyColor } from "@shared/strategy";
import type { Strategy, StrategyAction, StrategyGoal } from "@shared/types";
import {
  strategyActionSchema,
  strategyGoalSchema,
  strategySchema,
  type StrategyActionFormValues,
  type StrategyActionInput,
  type StrategyFormValues,
  type StrategyGoalFormValues,
  type StrategyGoalInput,
  type StrategyInput,
} from "@shared/validation/strategy";
import { AppDialog, ConfirmDialog, FormDialog } from "@/components/common/dialogs";
import { DateField, Field, SelectField, TextareaField } from "@/components/common/form-controls";
import { FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaveForm } from "@/hooks/use-save-form";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { STRATEGY_COLOR_CLASSES, STRATEGY_ICON_COMPONENTS, StrategyIconChip, formatKpi } from "./strategy-ui";
import { STRATEGIES_KEY, useOwnerOptions, useSaveStrategyItem, useStrategyMutation } from "./use-strategies";

/** Thêm / sửa tab: tên, màu, icon, mô tả, ẩn. */
export function StrategyFormDialog({ strategy, onClose }: { strategy?: Strategy; onClose: () => void }) {
  const form = useForm<StrategyFormValues, unknown, StrategyInput>({
    resolver: zodResolver(strategySchema),
    defaultValues: {
      name: strategy?.name ?? "",
      color: strategy?.color ?? "blue",
      icon: strategy?.icon ?? "target",
      description: strategy?.description ?? "",
      hidden: strategy?.hidden ?? false,
    },
  });
  const { errors } = form.formState;
  const { save, formError, pending } = useSaveForm({
    mutation: useSaveStrategyItem((id) => (id ? `/strategies/${id}` : "/strategies")),
    id: strategy?.id,
    setError: form.setError,
    successMessage: strategy ? "Đã lưu chiến lược" : "Đã thêm tab chiến lược",
    onDone: onClose,
  });
  const color = useWatch({ control: form.control, name: "color" }) as StrategyColor;

  return (
    <FormDialog open onClose={onClose} title={strategy ? "Sửa tab chiến lược" : "Thêm tab chiến lược"} error={formError} pending={pending} onSubmit={form.handleSubmit(save)}>
      <FormField label="Tên tab" autoFocus error={errors.name} {...form.register("name")} />
      <Controller
        control={form.control}
        name="color"
        render={({ field, fieldState }) => (
          <Field label="Màu" error={fieldState.error}>
            {() => (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Màu">
                {STRATEGY_COLORS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={field.value === value}
                    aria-label={STRATEGY_COLOR_LABELS[value]}
                    title={STRATEGY_COLOR_LABELS[value]}
                    onClick={() => field.onChange(value)}
                    className={cn(
                      "size-8 rounded-full ring-offset-2 ring-offset-background transition",
                      STRATEGY_COLOR_CLASSES[value].swatch,
                      field.value === value ? "ring-2 ring-foreground" : "hover:scale-110",
                    )}
                  />
                ))}
              </div>
            )}
          </Field>
        )}
      />
      <Controller
        control={form.control}
        name="icon"
        render={({ field, fieldState }) => (
          <Field label="Icon" error={fieldState.error}>
            {() => (
              <div className="grid grid-cols-6 gap-2 sm:grid-cols-12" role="radiogroup" aria-label="Icon">
                {STRATEGY_ICONS.map((value) => {
                  const Icon = STRATEGY_ICON_COMPONENTS[value];
                  const active = field.value === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={value}
                      onClick={() => field.onChange(value)}
                      className={cn(
                        "flex aspect-square items-center justify-center rounded-lg border transition",
                        active ? STRATEGY_COLOR_CLASSES[color].solid : "hover:bg-muted",
                      )}
                    >
                      <Icon className="size-4" aria-hidden />
                    </button>
                  );
                })}
              </div>
            )}
          </Field>
        )}
      />
      <TextareaField label="Mô tả chiến lược" rows={4} error={errors.description} {...form.register("description")} />
      <Controller
        control={form.control}
        name="hidden"
        render={({ field }) => (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={Boolean(field.value)} onChange={(event) => field.onChange(event.target.checked)} />
            Ẩn tab (chỉ Quản trị viên thấy)
          </label>
        )}
      />
    </FormDialog>
  );
}

/**
 * Ô số KPI cho phép số thập phân kiểu Việt Nam ("12,5", "1.250,75"); NumberField chung chỉ nhận số nguyên.
 * Giữ nguyên chữ người dùng gõ khi đang nhập, chỉ chuyển sang số khi rời ô.
 */
function KpiNumberField({ control, name, label }: { control: Control<StrategyGoalFormValues, unknown, StrategyGoalInput>; name: "target" | "current"; label: string }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} error={fieldState.error}>
          {({ id, invalid }) => <KpiInput id={id} invalid={invalid} value={field.value as number | undefined} onChange={field.onChange} />}
        </Field>
      )}
    />
  );
}

function KpiInput({ id, invalid, value, onChange }: { id: string; invalid: boolean; value: number | undefined; onChange: (value: number | undefined) => void }) {
  const [text, setText] = useState(value === undefined || value === null ? "" : formatKpi(value));
  const parse = (raw: string) => {
    const normalized = raw.replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
    if (!normalized) return undefined;
    const number = Number(normalized);
    return Number.isFinite(number) ? number : undefined;
  };
  return (
    <Input
      id={id}
      aria-invalid={invalid}
      inputMode="decimal"
      autoComplete="off"
      className="tabular-nums"
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        onChange(parse(event.target.value));
      }}
      onBlur={() => {
        const number = parse(text);
        setText(number === undefined ? "" : formatKpi(number));
      }}
    />
  );
}

export function GoalFormDialog({ strategyId, goal, onClose }: { strategyId: number; goal?: StrategyGoal; onClose: () => void }) {
  const form = useForm<StrategyGoalFormValues, unknown, StrategyGoalInput>({
    resolver: zodResolver(strategyGoalSchema),
    defaultValues: { title: goal?.title ?? "", unit: goal?.unit ?? "", target: goal?.target, current: goal?.current ?? 0 },
  });
  const { errors } = form.formState;
  const { save, formError, pending } = useSaveForm({
    mutation: useSaveStrategyItem((id) => (id ? `/strategies/goals/${id}` : `/strategies/${strategyId}/goals`)),
    id: goal?.id,
    setError: form.setError,
    successMessage: goal ? "Đã cập nhật mục tiêu" : "Đã thêm mục tiêu",
    onDone: onClose,
  });
  return (
    <FormDialog open size="md" onClose={onClose} title={goal ? "Sửa mục tiêu / KPI" : "Thêm mục tiêu / KPI"} error={formError} pending={pending} onSubmit={form.handleSubmit(save)}>
      <FormField label="Mục tiêu" placeholder="Ví dụ: Doanh số quý 1" autoFocus error={errors.title} {...form.register("title")} />
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiNumberField control={form.control} name="target" label="Chỉ tiêu" />
        <KpiNumberField control={form.control} name="current" label="Đã đạt" />
        <FormField label="Đơn vị" placeholder="triệu, đại lý, %" error={errors.unit} {...form.register("unit")} />
      </div>
    </FormDialog>
  );
}

export function ActionFormDialog({ strategyId, action, onClose }: { strategyId: number; action?: StrategyAction; onClose: () => void }) {
  const owners = useOwnerOptions(true);
  const form = useForm<StrategyActionFormValues, unknown, StrategyActionInput>({
    resolver: zodResolver(strategyActionSchema),
    defaultValues: { title: action?.title ?? "", ownerEmployeeId: action?.ownerEmployeeId ?? null, dueDate: action?.dueDate ?? "", done: action?.done ?? false },
  });
  const { errors } = form.formState;
  const { save, formError, pending } = useSaveForm({
    mutation: useSaveStrategyItem((id) => (id ? `/strategies/actions/${id}` : `/strategies/${strategyId}/actions`)),
    id: action?.id,
    setError: form.setError,
    successMessage: action ? "Đã cập nhật việc" : "Đã thêm việc",
    onDone: onClose,
  });
  return (
    <FormDialog open size="md" onClose={onClose} title={action ? "Sửa việc cần làm" : "Thêm việc cần làm"} error={formError} pending={pending} onSubmit={form.handleSubmit(save)}>
      <TextareaField label="Việc cần làm" rows={2} autoFocus error={errors.title} {...form.register("title")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField control={form.control} name="ownerEmployeeId" label="Người phụ trách" placeholder="Chưa giao" options={owners} />
        <DateField control={form.control} name="dueDate" label="Hạn" />
      </div>
    </FormDialog>
  );
}

/** Một dòng trong danh sách quản lý tab: kéo để sắp xếp, ẩn / hiện, sửa, xoá. */
function SortableTabRow({ strategy, onEdit, onDelete }: { strategy: Strategy; onEdit: () => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: strategy.id });
  const toggle = useStrategyMutation(() =>
    apiRequest(`/strategies/${strategy.id}`, {
      method: "PUT",
      body: { name: strategy.name, color: strategy.color, icon: strategy.icon, description: strategy.description, hidden: !strategy.hidden },
    }),
  );
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex items-center gap-2 rounded-lg border bg-card p-2", isDragging && "z-10 shadow-lg", strategy.hidden && "opacity-60")}
    >
      <button type="button" className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing" aria-label={`Kéo để sắp xếp ${strategy.name}`} {...attributes} {...listeners}>
        <GripVertical className="size-4" aria-hidden />
      </button>
      <StrategyIconChip icon={strategy.icon} color={strategy.color} size="sm" />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {strategy.name}
        {strategy.hidden && <span className="ml-2 text-xs font-normal text-muted-foreground">(đang ẩn)</span>}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={strategy.hidden ? `Hiện ${strategy.name}` : `Ẩn ${strategy.name}`}
        title={strategy.hidden ? "Hiện tab" : "Ẩn tab"}
        disabled={toggle.isPending}
        onClick={() => toggle.mutate(undefined, { onSuccess: () => toast.success(strategy.hidden ? "Đã hiện tab" : "Đã ẩn tab"), onError: (error) => toast.error(error.message) })}
      >
        {strategy.hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Sửa ${strategy.name}`} title="Đổi tên, màu, icon" onClick={onEdit}>
        <Pencil aria-hidden />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-8 text-destructive" aria-label={`Xoá ${strategy.name}`} title="Xoá tab" onClick={onDelete}>
        <Trash2 aria-hidden />
      </Button>
    </li>
  );
}

/**
 * QUẢN TRỊ: quản lý tab. Kéo biểu tượng ⋮⋮ để sắp xếp (chuột, cảm ứng, hoặc phím Space + mũi tên);
 * thứ tự lưu ngay khi thả. Xoá tab xoá luôn mục tiêu và kế hoạch của tab.
 */
export function ManageTabsDialog({ strategies, onClose }: { strategies: Strategy[]; onClose: () => void }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<Strategy | "new" | null>(null);
  const [deleting, setDeleting] = useState<Strategy | null>(null);
  const reorder = useStrategyMutation((ids: number[]) => apiRequest<Strategy[]>("/strategies/order", { method: "PUT", body: { ids } }));
  const remove = useStrategyMutation((id: number) => apiRequest(`/strategies/${id}`, { method: "DELETE" }));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = strategies.findIndex((tab) => tab.id === active.id);
    const to = strategies.findIndex((tab) => tab.id === over.id);
    const next = arrayMove(strategies, from, to);
    // Đổi thứ tự ngay trên màn hình, rồi lưu; lỗi thì tải lại từ server.
    client.setQueryData<Strategy[]>(STRATEGIES_KEY, next);
    reorder.mutate(next.map((tab) => tab.id), { onError: (error) => toast.error(error.message) });
  };

  if (editing) return <StrategyFormDialog strategy={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />;

  return (
    <AppDialog
      open
      size="md"
      onClose={onClose}
      title="Quản lý tab chiến lược"
      description="Kéo ⋮⋮ để sắp xếp. Bấm con mắt để ẩn / hiện tab với nhân viên."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
          <Button disabled={strategies.length >= MAX_STRATEGIES} onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Thêm tab
          </Button>
        </>
      }
    >
      <Label className="sr-only">Danh sách tab</Label>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleEnd}>
        <SortableContext items={strategies.map((tab) => tab.id)} strategy={verticalListSortingStrategy}>
          <ul className="grid grid-cols-1 gap-2">
            {strategies.map((tab) => (
              <SortableTabRow key={tab.id} strategy={tab} onEdit={() => setEditing(tab)} onDelete={() => setDeleting(tab)} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {strategies.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Chưa có tab nào.</p>}
      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Xoá tab "${deleting?.name ?? ""}"?`}
        description="Toàn bộ mục tiêu / KPI và kế hoạch hành động của tab cũng bị xoá. Nếu chỉ tạm ngưng, hãy ẩn tab."
        successMessage="Đã xoá tab"
        onConfirm={() => (deleting ? remove.mutateAsync(deleting.id) : Promise.resolve())}
        onClose={() => setDeleting(null)}
      />
    </AppDialog>
  );
}
