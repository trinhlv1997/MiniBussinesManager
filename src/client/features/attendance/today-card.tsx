import { LogIn, LogOut, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DAY_STATUS_INFO, attendanceStep, formatMinute, holidayOn, formatWindow, vnClock, vnTime, windowAt } from "@shared/attendance";
import { formatDate } from "@shared/format";
import type { AttendanceToday } from "@shared/types";
import { ErrorState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useAttendanceToday, usePunch } from "./use-attendance";

/** Giờ server (đồng hồ máy có thể sai): độ lệch đo lúc tải dữ liệu, đồng hồ chạy lại mỗi 10 giây. */
function useServerClock(today: AttendanceToday | undefined, loadedAt: number) {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);
  const offset = today ? Date.parse(today.serverTime) - loadedAt : 0;
  return vnClock(new Date(tick + offset));
}

function Stamp({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-lg font-semibold tabular-nums", !value && "text-muted-foreground")}>{value ?? "--:--"}</p>
    </div>
  );
}

/** Thẻ "Hôm nay": một nút Vào / Ra, chỉ bấm được trong khung giờ (server kiểm tra lại). */
export function TodayCard() {
  const today = useAttendanceToday();
  const punch = usePunch();
  const { day, minute } = useServerClock(today.data, today.dataUpdatedAt);

  // Qua nửa đêm: tải lại ngày mới.
  const stale = today.data && today.data.workDate !== day;
  const { refetch } = today;
  useEffect(() => {
    if (stale) void refetch();
  }, [stale, refetch]);

  if (today.error) return <ErrorState description={today.error.message} onRetry={() => today.refetch()} />;
  if (!today.data) return <Skeleton className="h-40 w-full" />;

  const { employee, blockedReason, record, onOfficeNetwork, schedule } = today.data;
  const step = attendanceStep(record, day, schedule);
  const slot = step ? windowAt(step.windows, minute) : null;
  const verb = step?.action === "check_out" ? "ra" : "vào";

  let hint: string;
  if (blockedReason) hint = blockedReason;
  else if (!step) {
    const holiday = holidayOn(day, schedule);
    hint = record
      ? `Hôm nay đã chấm xong: ${DAY_STATUS_INFO[record.status].label.toLowerCase()}.`
      : holiday
        ? `Hôm nay nghỉ: ${holiday}.`
        : "Chủ nhật không chấm công.";
  }
  else if (slot?.open) hint = `Đang mở chấm ${verb} (${formatWindow(slot.window!)}).`;
  else if (slot?.window) hint = `Chấm ${verb} mở lúc ${formatMinute(slot.window.from)} (khung ${formatWindow(slot.window)}).`;
  else hint = `Đã qua giờ chấm ${verb} hôm nay. Nếu quên, hãy báo Admin nhập tay.`;

  const disabled = Boolean(blockedReason) || !slot?.open || onOfficeNetwork === false || punch.isPending;
  const Icon = step?.action === "check_out" ? LogOut : LogIn;

  return (
    <Card className="gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-3">
        <div>
          <p className="text-sm text-muted-foreground">
            Hôm nay {formatDate(day)}
            {employee && ` · ${employee.fullName} (${employee.code})`}
          </p>
          <p className="text-3xl font-semibold tabular-nums">{formatMinute(minute)}</p>
        </div>
        <div className="grid max-w-xs grid-cols-2 gap-2">
          <Stamp label="Giờ vào" value={record ? vnTime(record.checkInAt) : null} />
          <Stamp label="Giờ ra" value={record?.checkOutAt ? vnTime(record.checkOutAt) : null} />
        </div>
      </div>
      <div className="space-y-2 sm:max-w-xs sm:text-right">
        <Button
          size="lg"
          className="h-12 w-full text-base sm:w-56"
          disabled={disabled}
          onClick={() =>
            step &&
            punch.mutate(step.action, {
              onSuccess: () => toast.success(step.action === "check_in" ? "Đã chấm vào" : "Đã chấm ra"),
              onError: (error) => toast.error(error.message),
            })
          }
        >
          <Icon aria-hidden />
          {punch.isPending ? "Đang chấm…" : step?.action === "check_out" ? "Chấm ra" : "Chấm vào"}
        </Button>
        <p className="text-sm text-muted-foreground">{hint}</p>
        {onOfficeNetwork !== null && (
          <p className={cn("flex items-center gap-1.5 text-sm sm:justify-end", onOfficeNetwork ? "text-emerald-600" : "text-destructive")}>
            {onOfficeNetwork ? <Wifi aria-hidden className="size-4" /> : <WifiOff aria-hidden className="size-4" />}
            {onOfficeNetwork ? "Đang ở wifi văn phòng" : "Không ở wifi văn phòng: hãy kết nối wifi công ty"}
          </p>
        )}
      </div>
    </Card>
  );
}
