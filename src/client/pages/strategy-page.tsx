import { CalendarClock, EyeOff, ListChecks, MoreHorizontal, Pencil, Plus, Settings2, Target, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { formatDate, formatDateTime, vnToday } from "@shared/format";
import { canEditStrategy } from "@shared/permissions";
import type { Strategy, StrategyAction, StrategyGoal } from "@shared/types";
import { ConfirmDialog } from "@/components/common/dialogs";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSession } from "@/features/auth/use-auth";
import { ProcessTable } from "@/features/strategy/process-table";
import { ActionFormDialog, GoalFormDialog, ManageTabsDialog, StrategyFormDialog } from "@/features/strategy/strategy-dialogs";
import { STRATEGY_COLOR_CLASSES, STRATEGY_ICON_COMPONENTS, StrategyIconChip, formatKpi } from "@/features/strategy/strategy-ui";
import { useStrategies, useStrategyMutation } from "@/features/strategy/use-strategies";
import { useUserNames } from "@/features/users/use-user-names";
import { useListParams } from "@/hooks/use-list-params";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

type Dialog =
  | { kind: "tabs" }
  | { kind: "edit-tab"; strategy: Strategy }
  | { kind: "goal"; goal?: StrategyGoal }
  | { kind: "action"; action?: StrategyAction }
  | { kind: "delete-goal"; goal: StrategyGoal }
  | { kind: "delete-action"; action: StrategyAction }
  | null;

/** Menu Sửa / Xoá nhỏ cho từng mục (chỉ Quản trị). */
function ItemMenu({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Thao tác với ${label}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden />
          Sửa
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 aria-hidden />
          Xoá
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GoalCard({ goal, strategy, editable, onEdit, onDelete }: { goal: StrategyGoal; strategy: Strategy; editable: boolean; onEdit: () => void; onDelete: () => void }) {
  const percent = goal.target > 0 ? Math.round((goal.current / goal.target) * 100) : 0;
  const unit = goal.unit ? ` ${goal.unit}` : "";
  return (
    <Card className="gap-2 p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium [overflow-wrap:anywhere]">{goal.title}</p>
        {editable && <ItemMenu label={goal.title} onEdit={onEdit} onDelete={onDelete} />}
      </div>
      <p className="text-sm text-muted-foreground">
        <span className="text-lg font-semibold text-foreground tabular-nums">{formatKpi(goal.current)}</span> / <span className="tabular-nums">{formatKpi(goal.target)}</span>
        {unit}
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={`${goal.title}: ${percent}%`}>
        <div className={cn("h-full rounded-full transition-all", STRATEGY_COLOR_CLASSES[strategy.color].bar)} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <p className={cn("text-xs tabular-nums", percent >= 100 ? "font-medium text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
        {percent >= 100 ? `Đạt ${percent}% — hoàn thành chỉ tiêu` : `Đạt ${percent}%`}
      </p>
    </Card>
  );
}

function ActionRow({ action, editable, onEdit, onDelete }: { action: StrategyAction; editable: boolean; onEdit: () => void; onDelete: () => void }) {
  const toggle = useStrategyMutation((done: boolean) =>
    apiRequest(`/strategies/actions/${action.id}`, { method: "PUT", body: { title: action.title, ownerEmployeeId: action.ownerEmployeeId, dueDate: action.dueDate, done } }),
  );
  const overdue = !action.done && action.dueDate !== null && action.dueDate < vnToday();
  return (
    <li className="flex items-start gap-3 py-2.5">
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 accent-primary disabled:opacity-100"
        checked={action.done}
        disabled={!editable || toggle.isPending}
        aria-label={`${action.done ? "Bỏ đánh dấu" : "Đánh dấu"} xong: ${action.title}`}
        onChange={(event) => toggle.mutate(event.target.checked, { onError: (error) => toast.error(error.message) })}
      />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm [overflow-wrap:anywhere]", action.done && "text-muted-foreground line-through")}>{action.title}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span>{action.ownerName ?? "Chưa giao"}</span>
          {action.dueDate && (
            <span className={cn("inline-flex items-center gap-1", overdue && "font-medium text-red-600 dark:text-red-400")}>
              <CalendarClock className="size-3" aria-hidden />
              {formatDate(action.dueDate)}
              {overdue && " · Quá hạn"}
            </span>
          )}
        </p>
      </div>
      {editable && <ItemMenu label={action.title} onEdit={onEdit} onDelete={onDelete} />}
    </li>
  );
}

function StrategyContent({ strategy, editable, openDialog }: { strategy: Strategy; editable: boolean; openDialog: (dialog: Dialog) => void }) {
  const nameOf = useUserNames();
  const colors = STRATEGY_COLOR_CLASSES[strategy.color];
  const done = strategy.actions.filter((action) => action.done).length;
  return (
    <div className="grid gap-4">
      <Card className={cn("gap-3 border-l-4 p-5", colors.edge)}>
        <div className="flex flex-wrap items-start gap-3">
          <StrategyIconChip icon={strategy.icon} color={strategy.color} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">
              {strategy.name}
              {strategy.hidden && (
                <span className="ml-2 inline-flex items-center gap-1 align-middle text-xs font-normal text-muted-foreground">
                  <EyeOff className="size-3" aria-hidden />
                  Đang ẩn với nhân viên
                </span>
              )}
            </h2>
            <p className="text-xs text-muted-foreground">
              Cập nhật {formatDateTime(strategy.updatedAt)}
              {nameOf(strategy.updatedBy) && ` · ${nameOf(strategy.updatedBy)}`}
            </p>
          </div>
          {editable && (
            <Button variant="outline" size="sm" onClick={() => openDialog({ kind: "edit-tab", strategy })}>
              <Pencil aria-hidden />
              Sửa
            </Button>
          )}
        </div>
        {strategy.description ? (
          <p className="text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{strategy.description}</p>
        ) : (
          <p className="text-sm text-muted-foreground">Chưa có mô tả chiến lược.</p>
        )}
      </Card>

      <ProcessTable strategy={strategy} editable={editable} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section aria-labelledby="goals-title" className="grid gap-3">
          <div className="flex items-center gap-2">
            <Target className="size-4 text-muted-foreground" aria-hidden />
            <h3 id="goals-title" className="font-semibold">Mục tiêu & KPI</h3>
            {editable && (
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => openDialog({ kind: "goal" })}>
                <Plus aria-hidden />
                Thêm
              </Button>
            )}
          </div>
          {strategy.goals.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Chưa có mục tiêu.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {strategy.goals.map((goal) => (
                <GoalCard
                  key={goal.id}
                  goal={goal}
                  strategy={strategy}
                  editable={editable}
                  onEdit={() => openDialog({ kind: "goal", goal })}
                  onDelete={() => openDialog({ kind: "delete-goal", goal })}
                />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="actions-title" className="grid gap-3">
          <div className="flex items-center gap-2">
            <ListChecks className="size-4 text-muted-foreground" aria-hidden />
            <h3 id="actions-title" className="font-semibold">Kế hoạch hành động</h3>
            {strategy.actions.length > 0 && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {done}/{strategy.actions.length} việc xong
              </span>
            )}
            {editable && (
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => openDialog({ kind: "action" })}>
                <Plus aria-hidden />
                Thêm
              </Button>
            )}
          </div>
          {strategy.actions.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Chưa có việc cần làm.</p>
          ) : (
            <Card className="gap-0 px-4 py-1">
              <ul className="divide-y">
                {strategy.actions.map((action) => (
                  <ActionRow
                    key={action.id}
                    action={action}
                    editable={editable}
                    onEdit={() => openDialog({ kind: "action", action })}
                    onDelete={() => openDialog({ kind: "delete-action", action })}
                  />
                ))}
              </ul>
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}

/**
 * Chiến lược kinh doanh: mỗi chiến lược một tab (màu, icon riêng). Mọi người xem; Quản trị quản lý tab
 * (thêm, đổi tên, ẩn, xoá, kéo thả sắp xếp) và nội dung. Tab đang xem lưu trên URL (?tab=id).
 */
export default function StrategyPage() {
  const { data: me } = useSession();
  const editable = me ? canEditStrategy(me.role) : false;
  const list = useStrategies();
  const { get, update } = useListParams();
  const [dialog, setDialog] = useState<Dialog>(null);
  const deleteGoal = useStrategyMutation((id: number) => apiRequest(`/strategies/goals/${id}`, { method: "DELETE" }));
  const deleteAction = useStrategyMutation((id: number) => apiRequest(`/strategies/actions/${id}`, { method: "DELETE" }));

  const tabs = list.data ?? [];
  const active = tabs.find((tab) => String(tab.id) === get("tab")) ?? tabs[0];

  return (
    <>
      <PageHeader
        title="Chiến lược"
        description="Chiến lược kinh doanh của công ty: định hướng, mục tiêu và kế hoạch hành động cho từng mảng."
        actions={
          editable && (
            <Button variant="outline" onClick={() => setDialog({ kind: "tabs" })}>
              <Settings2 aria-hidden />
              Quản lý tab
            </Button>
          )
        }
      />
      {list.isPending && <PageSkeleton />}
      {list.error && <ErrorState description={list.error.message} onRetry={() => list.refetch()} />}
      {list.data && tabs.length === 0 && (
        <EmptyState
          icon={Target}
          title="Chưa có chiến lược nào"
          description={editable ? "Thêm tab chiến lược đầu tiên." : "Quản trị viên chưa công bố chiến lược."}
          action={editable && <Button onClick={() => setDialog({ kind: "tabs" })}>Quản lý tab</Button>}
        />
      )}
      {active && (
        <>
          {/* Điện thoại: vuốt ngang qua các tab; màn rộng: tab xuống dòng, không bị che. */}
          <nav aria-label="Các chiến lược" className="-mx-4 mb-4 overflow-x-auto px-4 pb-1 md:mx-0 md:overflow-visible md:px-0">
            <div className="flex w-max gap-2 md:w-auto md:flex-wrap" role="tablist">
              {tabs.map((tab) => {
                const Icon = STRATEGY_ICON_COMPONENTS[tab.icon];
                const selected = tab.id === active.id;
                const colors = STRATEGY_COLOR_CLASSES[tab.color];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => update({ tab: String(tab.id) })}
                    className={cn(
                      "flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors",
                      selected ? cn(colors.solid, "border-transparent shadow-sm") : cn("bg-card hover:bg-muted", tab.hidden && "border-dashed text-muted-foreground"),
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                    {tab.name}
                    {tab.hidden && <EyeOff className="size-3.5 opacity-70" aria-label="đang ẩn" />}
                  </button>
                );
              })}
            </div>
          </nav>
          <StrategyContent strategy={active} editable={editable} openDialog={setDialog} />
        </>
      )}

      {dialog?.kind === "tabs" && <ManageTabsDialog strategies={tabs} onClose={() => setDialog(null)} />}
      {dialog?.kind === "edit-tab" && <StrategyFormDialog strategy={dialog.strategy} onClose={() => setDialog(null)} />}
      {dialog?.kind === "goal" && active && <GoalFormDialog strategyId={active.id} goal={dialog.goal} onClose={() => setDialog(null)} />}
      {dialog?.kind === "action" && active && <ActionFormDialog strategyId={active.id} action={dialog.action} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={dialog?.kind === "delete-goal" || dialog?.kind === "delete-action"}
        title={dialog?.kind === "delete-goal" ? "Xoá mục tiêu?" : "Xoá việc cần làm?"}
        description={dialog?.kind === "delete-goal" ? dialog.goal.title : dialog?.kind === "delete-action" ? dialog.action.title : ""}
        successMessage="Đã xoá"
        onConfirm={() =>
          dialog?.kind === "delete-goal" ? deleteGoal.mutateAsync(dialog.goal.id) : dialog?.kind === "delete-action" ? deleteAction.mutateAsync(dialog.action.id) : Promise.resolve()
        }
        onClose={() => setDialog(null)}
      />
    </>
  );
}
