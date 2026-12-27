import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { addDays, vnToday } from "@shared/format";
import { DEFAULT_RETRO_SLOGAN, RETRO_COLUMNS, RETRO_COLUMN_LABELS, RETRO_STATUSES, RETRO_STATUS_LABELS, type RetroColumn, type RetroStatus } from "@shared/retro";
import type { RetroCard, RetroPeriod } from "@shared/types";
import { AppDialog } from "@/components/common/dialogs";
import { Button } from "@/components/ui/button";
import { useTaskPeople } from "@/features/tasks/use-tasks";
import { ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { RETRO_DIALOG, RT } from "./retro-ui";
import { useCreateRetroPeriod, useCreateRetroTask, useDeleteRetroCard, useRetroPeople, useSaveRetroCard } from "./use-retro";

/** Lỗi theo từng ô từ server (422), hoặc thông báo chung. */
function useErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const handle = (error: unknown) => {
    if (error instanceof ApiClientError && error.fields) setErrors(error.fields);
    else setErrors({});
    toast.error((error as Error).message);
  };
  return { errors, setErrors, handle };
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={cn(RT.label, "block")}>
        {label}
      </label>
      {children(id)}
      {hint && !error && <p className={cn(RT.meta, "text-muted-foreground")}>{hint}</p>}
      {error && (
        <p role="alert" className={cn(RT.meta, "font-medium text-destructive")}>
          {error}
        </p>
      )}
    </div>
  );
}

function Footer({ onClose, busy, label, onSubmit }: { onClose: () => void; busy: boolean; label: string; onSubmit: () => void }) {
  return (
    <>
      <Button variant="outline" className={RT.button} onClick={onClose}>
        Hủy
      </Button>
      <Button className={RT.button} disabled={busy} onClick={onSubmit}>
        {busy ? "Đang lưu…" : label}
      </Button>
    </>
  );
}

const TEAM = "all";
const TEXT_NAME = "text";

/* ---------- Thêm / sửa thẻ ---------- */

export function RetroCardDialog({
  periodId,
  card,
  column: initialColumn = "issue",
  onClose,
}: {
  periodId: number;
  card?: RetroCard;
  column?: RetroColumn;
  onClose: () => void;
}) {
  const people = useRetroPeople().data ?? [];
  const save = useSaveRetroCard();
  const { errors, handle } = useErrors();
  const [column, setColumn] = useState<RetroColumn>(card?.column ?? initialColumn);
  const [content, setContent] = useState(card?.content ?? "");
  // PIC: id tài khoản, "all" (cả team) hoặc "text" (tên dạng chữ, người chưa có tài khoản).
  const [pic, setPic] = useState(card ? (card.picAll ? TEAM : card.picUserId ? String(card.picUserId) : card.picName ? TEXT_NAME : "") : "");
  const [picName, setPicName] = useState(card?.picUserId ? "" : (card?.picName ?? ""));
  const [progress, setProgress] = useState(card?.progress === null || card?.progress === undefined ? "" : String(card.progress));
  const [status, setStatus] = useState<RetroStatus>(card?.status ?? (initialColumn === "achieved" ? "doing" : "todo"));

  const submit = () => {
    const body = {
      column,
      content,
      picUserId: pic && pic !== TEAM && pic !== TEXT_NAME ? Number(pic) : null,
      picAll: pic === TEAM,
      picName: pic === TEXT_NAME ? picName : null,
      progress: progress === "" ? null : Number(progress),
      status,
      ...(card ? {} : { periodId }),
    };
    save.mutate(
      { id: card?.id, body },
      {
        onSuccess: () => {
          toast.success(card ? "Đã lưu thẻ" : "Đã thêm ý kiến");
          onClose();
        },
        onError: handle,
      },
    );
  };

  return (
    <AppDialog
      open
      classNames={RETRO_DIALOG}
      onClose={onClose}
      size="lg"
      title={card ? "Sửa thẻ" : "Thêm ý kiến"}
      footer={<Footer onClose={onClose} busy={save.isPending} label={card ? "Lưu thẻ" : "Thêm ý kiến"} onSubmit={submit} />}
    >
      <div className="space-y-4">
        <Field label="Nội dung" error={errors.content}>
          {(id) => (
            <textarea
              id={id}
              rows={4}
              maxLength={1000}
              className={cn(RT.control, "resize-y")}
              aria-invalid={Boolean(errors.content)}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              autoFocus
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cột" error={errors.column}>
            {(id) => (
              <select id={id} className={RT.control} value={column} onChange={(event) => setColumn(event.target.value as RetroColumn)}>
                {RETRO_COLUMNS.map((option) => (
                  <option key={option} value={option}>
                    {RETRO_COLUMN_LABELS[option]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Trạng thái" error={errors.status}>
            {(id) => (
              <select id={id} className={RT.control} value={status} onChange={(event) => setStatus(event.target.value as RetroStatus)}>
                {RETRO_STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {RETRO_STATUS_LABELS[option]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="PIC (người phụ trách)" error={errors.picUserId}>
            {(id) => (
              <select id={id} className={RT.control} value={pic} onChange={(event) => setPic(event.target.value)}>
                <option value="">Chưa có</option>
                <option value={TEAM}>All (cả team)</option>
                {people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.displayName}
                  </option>
                ))}
                <option value={TEXT_NAME}>Người chưa có tài khoản (nhập tên)…</option>
              </select>
            )}
          </Field>
          <Field label="Tiến độ (%)" error={errors.progress} hint="Không bắt buộc, từ 0 đến 100">
            {(id) => (
              <input
                id={id}
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                className={RT.control}
                aria-invalid={Boolean(errors.progress)}
                value={progress}
                onChange={(event) => setProgress(event.target.value)}
              />
            )}
          </Field>
        </div>
        {pic === TEXT_NAME && (
          <Field label="Tên người phụ trách" error={errors.picName}>
            {(id) => <input id={id} maxLength={100} className={RT.control} value={picName} onChange={(event) => setPicName(event.target.value)} />}
          </Field>
        )}
      </div>
    </AppDialog>
  );
}

/* ---------- Chuyển cột (điện thoại, bàn phím) ---------- */

export function MoveCardDialog({ card, onMove, onClose }: { card: RetroCard; onMove: (column: RetroColumn) => void; onClose: () => void }) {
  return (
    <AppDialog open classNames={RETRO_DIALOG} onClose={onClose} size="md" title="Chuyển sang cột" description={card.content}>
      <div className="grid gap-3">
        {RETRO_COLUMNS.map((column) => (
          <Button
            key={column}
            variant={column === card.column ? "secondary" : "outline"}
            className={cn(RT.button, "justify-start")}
            disabled={column === card.column}
            onClick={() => {
              onMove(column);
              onClose();
            }}
          >
            {RETRO_COLUMN_LABELS[column]}
            {column === card.column && " (đang ở đây)"}
          </Button>
        ))}
      </div>
    </AppDialog>
  );
}

/* ---------- Tạo kỳ mới ---------- */

export function NewPeriodDialog({ current, cards, onCreated, onClose }: { current: RetroPeriod | null; cards: RetroCard[]; onCreated: (period: RetroPeriod) => void; onClose: () => void }) {
  const create = useCreateRetroPeriod();
  const { errors, handle } = useErrors();
  const today = vnToday();
  const [retroDate, setRetroDate] = useState(today);
  const [name, setName] = useState(`Retro ${today.split("-").reverse().join("/")}`);
  const [slogan, setSlogan] = useState(current?.slogan ?? DEFAULT_RETRO_SLOGAN);
  const unfinished = cards.filter((card) => card.status !== "done");
  const [selected, setSelected] = useState<Set<number>>(() => new Set(unfinished.map((card) => card.id)));

  const toggle = (id: number) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = () =>
    create.mutate(
      { name, retroDate, slogan, copyCardIds: [...selected] },
      {
        onSuccess: (period) => {
          toast.success(`Đã tạo ${period.name}`);
          onCreated(period);
          onClose();
        },
        onError: handle,
      },
    );

  return (
    <AppDialog
      open
      classNames={RETRO_DIALOG}
      onClose={onClose}
      size="xl"
      title="Tạo kỳ retro mới"
      description={current ? `Chọn các ý chưa xong của ${current.name} để chép sang kỳ mới. ${current.name} vẫn giữ nguyên để xem lại.` : undefined}
      footer={<Footer onClose={onClose} busy={create.isPending} label="Tạo kỳ mới" onSubmit={submit} />}
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên kỳ" error={errors.name}>
            {(id) => <input id={id} maxLength={100} className={RT.control} aria-invalid={Boolean(errors.name)} value={name} onChange={(event) => setName(event.target.value)} />}
          </Field>
          <Field label="Ngày retro" error={errors.retroDate}>
            {(id) => <input id={id} type="date" className={RT.control} value={retroDate} onChange={(event) => setRetroDate(event.target.value)} />}
          </Field>
        </div>
        <Field label="Slogan" error={errors.slogan}>
          {(id) => <input id={id} maxLength={200} className={RT.control} value={slogan} onChange={(event) => setSlogan(event.target.value)} />}
        </Field>
        {unfinished.length > 0 && (
          <fieldset className="space-y-2">
            <legend className={cn(RT.label, "mb-2 flex flex-wrap items-center gap-3")}>
              Chép ý chưa xong ({selected.size}/{unfinished.length})
              <Button type="button" variant="outline" className={RT.button} onClick={() => setSelected(new Set(unfinished.map((card) => card.id)))}>
                Chọn tất cả
              </Button>
              <Button type="button" variant="outline" className={RT.button} onClick={() => setSelected(new Set())}>
                Bỏ chọn
              </Button>
            </legend>
            {errors.copyCardIds && <p className={cn(RT.meta, "text-destructive")}>{errors.copyCardIds}</p>}
            <ul className="max-h-[45dvh] space-y-2 overflow-y-auto pr-1">
              {unfinished.map((card) => (
                <li key={card.id}>
                  <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-muted/50">
                    <input type="checkbox" className="mt-1 size-6 shrink-0 accent-primary" checked={selected.has(card.id)} onChange={() => toggle(card.id)} />
                    <span className={cn(RT.text, "[overflow-wrap:anywhere]")}>
                      {card.content}
                      <span className={cn(RT.meta, "block text-muted-foreground")}>
                        {RETRO_COLUMN_LABELS[card.column]} · {card.picLabel ? `PIC: ${card.picLabel}` : "Chưa có PIC"} · {RETRO_STATUS_LABELS[card.status]}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
      </div>
    </AppDialog>
  );
}

/* ---------- Tạo công việc từ thẻ ---------- */

export function CreateTaskDialog({ card, onClose }: { card: RetroCard; onClose: () => void }) {
  const { people } = useTaskPeople();
  const assignable = people.filter((person) => person.assignable);
  const create = useCreateRetroTask();
  const { errors, handle } = useErrors();
  const [title, setTitle] = useState(card.content.slice(0, 200));
  const picAssignable = card.picUserId !== null && assignable.some((person) => person.id === card.picUserId);
  const [assigneeId, setAssigneeId] = useState(picAssignable ? String(card.picUserId) : "");
  const [dueDate, setDueDate] = useState(addDays(vnToday(), 7));

  const submit = () =>
    create.mutate(
      { id: card.id, body: { title, assigneeId: assigneeId ? Number(assigneeId) : undefined, dueDate } },
      {
        onSuccess: () => {
          toast.success("Đã tạo công việc và gắn vào thẻ");
          onClose();
        },
        onError: handle,
      },
    );

  return (
    <AppDialog
      open
      classNames={RETRO_DIALOG}
      onClose={onClose}
      size="lg"
      title="Tạo công việc từ thẻ"
      description="Công việc được tạo trong mục Công việc, giao cho người nhận và gắn với thẻ này."
      footer={<Footer onClose={onClose} busy={create.isPending} label="Tạo công việc" onSubmit={submit} />}
    >
      <div className="space-y-4">
        <Field label="Tiêu đề công việc" error={errors.title}>
          {(id) => <input id={id} maxLength={200} className={RT.control} aria-invalid={Boolean(errors.title)} value={title} onChange={(event) => setTitle(event.target.value)} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Giao cho"
            error={errors.assigneeId}
            hint={!picAssignable && card.picLabel ? `PIC "${card.picLabel}" không có tài khoản giao được, hãy chọn người nhận.` : undefined}
          >
            {(id) => (
              <select id={id} className={RT.control} aria-invalid={Boolean(errors.assigneeId)} value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}>
                <option value="">Chọn người nhận</option>
                {assignable.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.displayName}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Hạn chót" error={errors.dueDate}>
            {(id) => <input id={id} type="date" className={RT.control} value={dueDate} onChange={(event) => setDueDate(event.target.value)} />}
          </Field>
        </div>
      </div>
    </AppDialog>
  );
}

/* ---------- Hỏi lại trước khi xoá thẻ ---------- */

export function DeleteCardDialog({ card, periodName, onClose }: { card: RetroCard; periodName: string; onClose: () => void }) {
  const remove = useDeleteRetroCard();
  const confirm = () =>
    remove.mutate(card.id, {
      onSuccess: () => {
        toast.success("Đã xoá thẻ");
        onClose();
      },
      onError: (error) => toast.error(error.message),
    });
  return (
    <AppDialog
      open
      classNames={RETRO_DIALOG}
      onClose={onClose}
      size="md"
      title="Xoá thẻ này?"
      description={`Thẻ sẽ bị xoá khỏi ${periodName}. Công việc đã tạo từ thẻ (nếu có) vẫn giữ trong mục Công việc.`}
      footer={
        <>
          <Button variant="outline" className={RT.button} onClick={onClose}>
            Không xoá
          </Button>
          <Button variant="destructive" className={RT.button} disabled={remove.isPending} onClick={confirm}>
            {remove.isPending ? "Đang xoá…" : "Xoá thẻ"}
          </Button>
        </>
      }
    >
      <p className={cn(RT.text, "rounded-lg border bg-muted/50 p-3 whitespace-pre-wrap [overflow-wrap:anywhere]")}>{card.content}</p>
    </AppDialog>
  );
}
