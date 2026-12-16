import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { ATTENDANCE_RETENTION_DAYS, attendanceFirstDay, periodOf, shiftMonth, workPeriod } from "@shared/attendance";
import { canEditAttendance } from "@shared/permissions";
import { formatDate, vnToday } from "@shared/format";
import { ExportButton } from "@/components/common/list-controls";
import { PageHeader } from "@/components/common/page-header";
import { ErrorState, PageSkeleton } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useSession } from "@/features/auth/use-auth";
import { useSettings } from "@/features/settings/use-settings";
import { RecordDetailDialog, RecordEditDialog } from "@/features/attendance/record-dialog";
import { TimesheetTable, type CellTarget } from "@/features/attendance/timesheet-table";
import { TodayCard } from "@/features/attendance/today-card";
import { useTimesheet } from "@/features/attendance/use-attendance";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const dayMonth = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;

export default function AttendancePage() {
  const { data: me } = useSession();
  const [params, setParams] = useSearchParams();
  const { data: settings } = useSettings();
  const startDay = settings?.workMonthStartDay ?? 1;
  const today = vnToday();
  // Kỳ công đặt tên theo tháng kết thúc kỳ (vd bắt đầu ngày 15: kỳ tháng 11 = 15/10–14/11).
  const current = periodOf(today, startDay);
  const firstDay = attendanceFirstDay(today);
  const oldest = periodOf(firstDay, startDay);
  const requested = params.get("thang") ?? "";
  // Chỉ xem được trong khoảng lưu (90 ngày): tháng ngoài khoảng thì về tháng hiện tại.
  const month = MONTH.test(requested) && requested >= oldest && requested <= current ? requested : current;
  const range = workPeriod(month, startDay);
  const sheet = useTimesheet(month);
  const [target, setTarget] = useState<CellTarget | null>(null);

  const role = me?.role ?? "employee";
  const canEdit = canEditAttendance(role);
  const goTo = (next: string) => setParams(next === current ? {} : { thang: next }, { replace: true });

  return (
    <>
      <PageHeader title="Chấm công" description="Mỗi ngày bấm Vào và Ra trong khung giờ; công tính theo ca sáng, ca chiều." />
      <div className="grid gap-4">
        <TodayCard />
        <Card className="gap-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" aria-label="Tháng trước" disabled={month <= oldest} onClick={() => goTo(shiftMonth(month, -1))}>
                <ChevronLeft aria-hidden />
              </Button>
              <h2 className="min-w-36 text-center font-semibold">
                Bảng công tháng {month.slice(5)}/{month.slice(0, 4)}
                {startDay > 1 && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    Kỳ công {dayMonth(range.from)} – {dayMonth(range.to)}
                  </span>
                )}
              </h2>
              <Button variant="outline" size="icon" aria-label="Tháng sau" disabled={month >= current} onClick={() => goTo(shiftMonth(month, 1))}>
                <ChevronRight aria-hidden />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground sm:order-last sm:w-full">
              Chỉ lưu {ATTENDANCE_RETENTION_DAYS} ngày gần nhất (từ {formatDate(firstDay)}); dữ liệu cũ hơn tự xoá mỗi đêm. Cần giữ lâu hơn
              thì Xuất Excel trước khi hết hạn.
            </p>
            {role !== "employee" && <ExportButton path={`/attendance/timesheet/export?month=${month}`} fileName={`bang-cong-${month}`} />}
          </div>
          {sheet.error && <ErrorState description={sheet.error.message} onRetry={() => sheet.refetch()} />}
          {sheet.isPending && <PageSkeleton />}
          {sheet.data && <TimesheetTable sheet={sheet.data} canEdit={canEdit} onOpen={setTarget} />}
        </Card>
      </div>
      {target && (canEdit ? <RecordEditDialog target={target} onClose={() => setTarget(null)} /> : <RecordDetailDialog target={target} onClose={() => setTarget(null)} />)}
    </>
  );
}
