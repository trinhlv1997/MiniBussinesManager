import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { ArrowLeftRight, ChevronDown, ClipboardPlus, ExternalLink, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { RETRO_COLUMNS, RETRO_COLUMN_LABELS, RETRO_STATUS_LABELS, type RetroColumn } from "@shared/retro";
import { TASK_STATUS_LABELS } from "@shared/tasks";
import type { RetroCard } from "@shared/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { COLUMN_STYLES, RT, STATUS_STYLES } from "./retro-ui";

export type CardAction = { kind: "edit" | "delete" | "move" | "task"; card: RetroCard } | { kind: "add"; column: RetroColumn };

/** Ưu tiên ô thả đang nằm dưới con trỏ / ngón tay (thẻ trước cột); ngoài mọi ô thì lấy ô bị đè nhiều nhất. */
const collisionDetection: CollisionDetection = (args) => {
  const underPointer = pointerWithin(args);
  const cards = underPointer.filter((hit) => String(hit.id).startsWith("card-"));
  if (cards.length) return cards;
  return underPointer.length > 0 ? underPointer : rectIntersection(args);
};

/** `showPic = false` trong nhóm theo người (tên đã ở tiêu đề nhóm). */
function CardBody({ card, showPic = true }: { card: RetroCard; showPic?: boolean }) {
  return (
    <>
      <p className={cn(RT.text, "font-medium whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]")}>{card.content}</p>
      {showPic && (
        <p className={cn(RT.text, "mt-2 text-foreground")}>
          <span className="font-semibold">PIC:</span> {card.picLabel ?? <span className="text-muted-foreground">Chưa có</span>}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className={cn(RT.meta, "rounded-md border px-2 py-0.5 font-semibold", STATUS_STYLES[card.status])}>{RETRO_STATUS_LABELS[card.status]}</span>
        {card.progress !== null && (
          <span className="flex min-w-40 flex-1 items-center gap-2">
            <span
              className="h-3 flex-1 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={card.progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Tiến độ"
            >
              <span className="block h-full rounded-full bg-primary" style={{ width: `${card.progress}%` }} />
            </span>
            <span className={cn(RT.meta, "font-semibold tabular-nums")}>{card.progress}%</span>
          </span>
        )}
      </div>
    </>
  );
}

function Card({ card, canCreateTask, onAction }: { card: RetroCard; canCreateTask: boolean; onAction: (action: CardAction) => void }) {
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({ id: card.id, data: { card }, disabled: !card.canEdit });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `card-${card.id}`, data: { column: card.column, beforeId: card.id } });
  return (
    <li
      ref={setDropRef}
      className={cn("relative", isOver && !isDragging && "before:absolute before:-top-1.5 before:right-0 before:left-0 before:h-1 before:rounded before:bg-primary")}
    >
      <article
        ref={setDragRef}
        aria-label={card.content}
        className={cn("rounded-xl border border-l-8 bg-card p-4 shadow-xs", COLUMN_STYLES[card.column].card, isDragging && "opacity-40")}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <CardBody card={card} showPic={false} />
          </div>
          {card.canEdit && (
            <button
              type="button"
              {...attributes}
              {...listeners}
              aria-label={`Kéo thẻ "${card.content}" để sắp xếp hoặc chuyển cột`}
              title="Nhấn giữ để kéo"
              className="-mt-1 -mr-1 flex size-12 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing"
            >
              <GripVertical className="size-7" aria-hidden />
            </button>
          )}
        </div>
        {(card.taskId !== null || card.canEdit || card.canDelete || canCreateTask) && (
          <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
            {card.taskId !== null ? (
              <Button variant="outline" className={RT.button} asChild>
                <Link to={`/cong-viec?task=${card.taskId}`}>
                  <ExternalLink aria-hidden />
                  Công việc{card.taskStatus ? `: ${TASK_STATUS_LABELS[card.taskStatus]}` : ""}
                </Link>
              </Button>
            ) : (
              canCreateTask && (
                <Button variant="outline" className={RT.button} onClick={() => onAction({ kind: "task", card })}>
                  <ClipboardPlus aria-hidden />
                  Tạo công việc
                </Button>
              )
            )}
            {card.canEdit && (
              <>
                <Button variant="outline" className={RT.button} onClick={() => onAction({ kind: "edit", card })}>
                  <Pencil aria-hidden />
                  Sửa
                </Button>
                <Button variant="outline" className={RT.button} onClick={() => onAction({ kind: "move", card })}>
                  <ArrowLeftRight aria-hidden />
                  Chuyển cột
                </Button>
              </>
            )}
            {card.canDelete && (
              <Button variant="destructive" className={RT.button} onClick={() => onAction({ kind: "delete", card })}>
                <Trash2 aria-hidden />
                Xoá
              </Button>
            )}
          </div>
        )}
      </article>
    </li>
  );
}

const NO_PIC = "Chưa có PIC";

/** Gom thẻ theo PIC, giữ thứ tự xuất hiện đầu tiên (theo thứ tự thẻ trong cột). */
function groupByPic(cards: RetroCard[]) {
  const groups = new Map<string, RetroCard[]>();
  for (const card of cards) {
    const label = card.picLabel ?? NO_PIC;
    groups.set(label, [...(groups.get(label) ?? []), card]);
  }
  return [...groups.entries()].map(([label, items]) => ({ label, items }));
}

/** Một người trong cột: tiêu đề "Tên · n ý" bấm để thu gọn / mở, bên dưới là các thẻ của người đó. */
function PersonGroup({
  column,
  label,
  cards,
  collapsed,
  onToggle,
  canCreateTask,
  onAction,
}: {
  column: RetroColumn;
  label: string;
  cards: RetroCard[];
  collapsed: boolean;
  onToggle: () => void;
  canCreateTask: boolean;
  onAction: (action: CardAction) => void;
}) {
  const done = cards.filter((card) => card.status === "done").length;
  const listId = `retro-group-${column}-${label}`.replace(/\s+/g, "-");
  return (
    <li className="rounded-xl border bg-background/60 p-2">
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-controls={listId}
        onClick={onToggle}
        className={cn(
          RT.text,
          "flex min-h-12 w-full items-center gap-2 rounded-lg px-2 py-1 text-left font-bold hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          COLUMN_STYLES[column].heading,
        )}
      >
        <ChevronDown className={cn("size-[1.1em] shrink-0 transition-transform", collapsed && "-rotate-90")} aria-hidden />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
        <span className={cn(RT.meta, "shrink-0 font-semibold whitespace-nowrap tabular-nums")}>
          {cards.length} ý{done > 0 ? ` · ${done} xong` : ""}
        </span>
      </button>
      {!collapsed && (
        <ul id={listId} className="mt-2 flex flex-col gap-3">
          {cards.map((card) => (
            <Card key={card.id} card={card} canCreateTask={canCreateTask} onAction={onAction} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Column({
  column,
  cards,
  total,
  filtered,
  collapsed,
  onToggle,
  canCreateTask,
  onAction,
}: {
  column: RetroColumn;
  cards: RetroCard[];
  total: number;
  filtered: boolean;
  collapsed: Set<string>;
  onToggle: (key: string) => void;
  canCreateTask: boolean;
  onAction: (action: CardAction) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `column-${column}`, data: { column, beforeId: null } });
  const style = COLUMN_STYLES[column];
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={`retro-column-${column}`}
      className={cn("flex min-w-0 flex-col gap-3 rounded-2xl border-2 p-3 sm:p-4", style.column, isOver && "ring-4 ring-primary/40")}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id={`retro-column-${column}`} className={cn(RT.column, "font-bold", style.heading)}>
          {RETRO_COLUMN_LABELS[column]}
        </h2>
        <span className={cn(RT.meta, "rounded-full bg-background px-3 font-semibold tabular-nums", style.heading)}>
          {filtered ? `${cards.length}/${total}` : total}
        </span>
      </header>
      <ul className="flex flex-col gap-3">
        {groupByPic(cards).map((group) => (
          <PersonGroup
            key={group.label}
            column={column}
            label={group.label}
            cards={group.items}
            collapsed={collapsed.has(`${column}:${group.label}`)}
            onToggle={() => onToggle(`${column}:${group.label}`)}
            canCreateTask={canCreateTask}
            onAction={onAction}
          />
        ))}
      </ul>
      {cards.length === 0 && <p className={cn(RT.text, "py-4 text-center text-muted-foreground")}>{filtered ? "Không có thẻ phù hợp bộ lọc." : "Chưa có ý kiến."}</p>}
      <Button variant="outline" className={cn(RT.button, "mt-auto w-full border-dashed bg-background/70")} onClick={() => onAction({ kind: "add", column })}>
        <Plus aria-hidden />
        Thêm ý kiến
      </Button>
    </section>
  );
}

const COLLAPSED_KEY = "retro.collapsedGroups";

/** Nhóm người đang thu gọn ("cột:tên"), nhớ trên máy này. */
function readCollapsed(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

/**
 * Bảng retro 3 cột, trong mỗi cột thẻ gộp theo người phụ trách (PIC). Màn hình rộng: 3 cột cạnh nhau; nhỏ hơn: xếp dọc (không cuộn ngang). Kéo bằng tay nắm ở góc thẻ
 * (chuột, cảm ứng nhấn giữ, hoặc bàn phím Space + phím mũi tên); nút "Chuyển cột" làm cùng việc trên điện thoại.
 */
export function RetroBoard({
  cards,
  allCards,
  filtered,
  canCreateTask,
  onAction,
  onMove,
}: {
  cards: RetroCard[];
  allCards: RetroCard[];
  filtered: boolean;
  canCreateTask: boolean;
  onAction: (action: CardAction) => void;
  onMove: (id: number, column: RetroColumn, beforeId: number | null) => void;
}) {
  const [active, setActive] = useState<RetroCard | null>(null);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = (key: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      } catch {
        // Không lưu được thì chỉ nhớ trong lần xem này.
      }
      return next;
    });
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const onDragEnd = (event: DragEndEvent) => {
    setActive(null);
    const card = event.active.data.current?.card as RetroCard | undefined;
    const target = event.over?.data.current as { column: RetroColumn; beforeId: number | null } | undefined;
    if (!card || !target || target.beforeId === card.id) return;
    // Thả vào chính chỗ cũ (cuối cùng cột, đang là thẻ cuối) thì bỏ qua.
    const sameColumn = allCards.filter((item) => item.column === target.column).sort((a, b) => a.sortOrder - b.sortOrder);
    const index = sameColumn.findIndex((item) => item.id === card.id);
    if (target.column === card.column && ((target.beforeId === null && index === sameColumn.length - 1) || sameColumn[index + 1]?.id === target.beforeId)) return;
    onMove(card.id, target.column, target.beforeId);
    if (target.column !== card.column) toast.success(`Đã chuyển sang "${RETRO_COLUMN_LABELS[target.column]}"`);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={(event) => setActive((event.active.data.current?.card as RetroCard) ?? null)}
      onDragCancel={() => setActive(null)}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: { draggable: "Nhấn Space để nhấc thẻ, phím mũi tên để di chuyển, Space để thả, Esc để huỷ." },
      }}
    >
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        {RETRO_COLUMNS.map((column) => (
          <Column
            key={column}
            column={column}
            cards={cards.filter((card) => card.column === column)}
            total={allCards.filter((card) => card.column === column).length}
            filtered={filtered}
            collapsed={collapsed}
            onToggle={toggle}
            canCreateTask={canCreateTask}
            onAction={onAction}
          />
        ))}
      </div>
      <DragOverlay>
        {active && (
          <div className={cn("rounded-xl border border-l-8 bg-card p-4 shadow-xl", COLUMN_STYLES[active.column].card)}>
            <CardBody card={active} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
