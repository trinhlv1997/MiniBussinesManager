import { AArrowDown, AArrowUp, CalendarPlus } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { RETRO_FONT_SCALES, RETRO_STATUSES, RETRO_STATUS_LABELS, canManageRetro, type RetroColumn, type RetroStatus } from "@shared/retro";
import { ErrorState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/features/auth/use-auth";
import { RetroBoard, type CardAction } from "@/features/retro/retro-board";
import { CreateTaskDialog, DeleteCardDialog, MoveCardDialog, NewPeriodDialog, RetroCardDialog } from "@/features/retro/retro-dialogs";
import { RT } from "@/features/retro/retro-ui";
import { useMoveRetroCard, useRetroCards, useRetroPeriods } from "@/features/retro/use-retro";
import { useListParams } from "@/hooks/use-list-params";
import { cn } from "@/lib/utils";

const SCALE_KEY = "retro.fontScale";

/** Cỡ chữ A− / A+, nhớ trên máy này. Đặt trên <html> để hộp thoại (render ngoài trang) cũng to theo. */
function useFontScale() {
  const [level, setLevel] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(SCALE_KEY));
      return Number.isInteger(saved) && saved >= 0 && saved < RETRO_FONT_SCALES.length ? saved : 0;
    } catch {
      return 0;
    }
  });
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--retro-scale", String(RETRO_FONT_SCALES[level]));
    try {
      localStorage.setItem(SCALE_KEY, String(level));
    } catch {
      // Trình duyệt chặn lưu trữ: vẫn đổi cỡ chữ cho lần xem này.
    }
    return () => {
      root.style.removeProperty("--retro-scale");
    };
  }, [level]);
  return { level, max: RETRO_FONT_SCALES.length - 1, setLevel };
}

type Dialog = CardAction | { kind: "period" } | null;

/**
 * Retro công việc: 3 cột Khúc mắc / Đang đạt được / Hướng tới cho từng kỳ retro. Chữ to (người dùng mắt kém),
 * có A− / A+. Nhân viên thêm ý kiến và sửa thẻ mình tạo / mình là PIC; Quản trị / Quản lý sửa, xoá mọi thẻ,
 * tạo kỳ mới và tạo công việc từ thẻ (server kiểm tra lại mọi quyền).
 */
export default function RetroPage() {
  const { data: me } = useSession();
  const manages = me ? canManageRetro(me.role) : false;
  const { get, update } = useListParams();
  const font = useFontScale();
  const ids = { period: useId(), pic: useId(), status: useId() };

  const periods = useRetroPeriods();
  const requested = Number(get("ky")) || null;
  const period = periods.data?.find((item) => item.id === requested) ?? periods.data?.[0] ?? null;
  const cards = useRetroCards(period?.id ?? null);
  const move = useMoveRetroCard(period?.id ?? null);
  const [dialog, setDialog] = useState<Dialog>(null);

  const picFilter = get("pic");
  const statusFilter = get("trang-thai") as RetroStatus | "";
  const all = cards.data ?? [];
  const picOptions = [...new Set(all.map((card) => card.picLabel ?? "Chưa có"))].sort((a, b) =>
    a === "All" ? -1 : b === "All" ? 1 : a.localeCompare(b, "vi"),
  );
  const visible = all.filter(
    (card) => (!picFilter || (card.picLabel ?? "Chưa có") === picFilter) && (!statusFilter || card.status === statusFilter),
  );
  const filtered = Boolean(picFilter || statusFilter);

  // Lỗi khi kéo thả (vd thẻ vừa bị xoá): vị trí được trả lại như cũ và báo người dùng.
  const onMove = (id: number, column: RetroColumn, beforeId: number | null) =>
    move.mutate({ id, column, beforeId }, { onError: (error) => toast.error(error.message) });

  return (
    <div className="space-y-5 pb-10">
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className={cn(RT.title, "font-bold text-foreground")}>Retro công việc LeMan</h1>
          <div className="flex items-center gap-2" role="group" aria-label="Cỡ chữ">
            <Button variant="outline" className={cn(RT.button, "min-w-12")} disabled={font.level === 0} onClick={() => font.setLevel(font.level - 1)} aria-label="Giảm cỡ chữ">
              <AArrowDown aria-hidden />
              A−
            </Button>
            <Button variant="outline" className={cn(RT.button, "min-w-12")} disabled={font.level === font.max} onClick={() => font.setLevel(font.level + 1)} aria-label="Tăng cỡ chữ">
              <AArrowUp aria-hidden />
              A+
            </Button>
          </div>
        </div>
        <p className={cn(RT.column, "rounded-2xl border-2 border-yellow-400 bg-yellow-200 px-5 py-4 text-center font-bold text-yellow-950 [overflow-wrap:anywhere] dark:border-yellow-600 dark:bg-yellow-300")}>
          {period?.slogan ?? "Win Win – Ai ai cũng phải cố gắng"}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
          <div className="space-y-1.5 lg:w-80">
            <label htmlFor={ids.period} className={cn(RT.label, "block")}>
              Kỳ retro
            </label>
            <select id={ids.period} className={RT.control} value={period?.id ?? ""} onChange={(event) => update({ ky: event.target.value, pic: undefined, "trang-thai": undefined })}>
              {periods.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 lg:w-64">
            <label htmlFor={ids.pic} className={cn(RT.label, "block")}>
              Lọc theo PIC
            </label>
            <select id={ids.pic} className={RT.control} value={picFilter} onChange={(event) => update({ pic: event.target.value })}>
              <option value="">Tất cả PIC</option>
              {picOptions.map((label) => (
                <option key={label} value={label}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 lg:w-56">
            <label htmlFor={ids.status} className={cn(RT.label, "block")}>
              Lọc theo trạng thái
            </label>
            <select id={ids.status} className={RT.control} value={statusFilter} onChange={(event) => update({ "trang-thai": event.target.value })}>
              <option value="">Tất cả trạng thái</option>
              {RETRO_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {RETRO_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
          {filtered && (
            <Button variant="ghost" className={RT.button} onClick={() => update({ pic: undefined, "trang-thai": undefined })}>
              Bỏ lọc
            </Button>
          )}
          {manages && (
            <Button className={cn(RT.button, "lg:ml-auto")} onClick={() => setDialog({ kind: "period" })} disabled={!periods.data}>
              <CalendarPlus aria-hidden />
              Tạo kỳ mới
            </Button>
          )}
        </div>
      </header>

      {(periods.error || cards.error) && (
        <ErrorState description={(periods.error ?? cards.error)!.message} onRetry={() => (periods.error ? periods.refetch() : cards.refetch())} />
      )}
      {!periods.error && !cards.error && (periods.isPending || (period && cards.isPending)) && (
        <div className="grid gap-4 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-96 rounded-2xl" />
          ))}
        </div>
      )}
      {periods.data && !period && (
        <p className={cn(RT.text, "rounded-2xl border p-6 text-center text-muted-foreground")}>
          Chưa có kỳ retro nào.{manages ? " Bấm Tạo kỳ mới để bắt đầu." : " Quản trị hoặc Quản lý sẽ tạo kỳ retro."}
        </p>
      )}
      {period && cards.data && (
        <RetroBoard cards={visible} allCards={all} filtered={filtered} canCreateTask={manages} onAction={setDialog} onMove={onMove} />
      )}

      {period && dialog?.kind === "add" && <RetroCardDialog periodId={period.id} column={dialog.column} onClose={() => setDialog(null)} />}
      {period && dialog?.kind === "edit" && <RetroCardDialog periodId={period.id} card={dialog.card} onClose={() => setDialog(null)} />}
      {dialog?.kind === "move" && (
        <MoveCardDialog card={dialog.card} onMove={(column) => onMove(dialog.card.id, column, null)} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "task" && <CreateTaskDialog card={dialog.card} onClose={() => setDialog(null)} />}
      {dialog?.kind === "period" && (
        <NewPeriodDialog current={period} cards={all} onCreated={(created) => update({ ky: created.id, pic: undefined, "trang-thai": undefined })} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "delete" && <DeleteCardDialog card={dialog.card} periodName={period?.name ?? "kỳ retro"} onClose={() => setDialog(null)} />}
    </div>
  );
}
