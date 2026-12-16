import { CalendarX } from "lucide-react";
import { DAY_STATUS_INFO, WEEKDAY_SHORT, dateRange, isWorkday, type DayStatus } from "@shared/attendance";
import { vnToday } from "@shared/format";
import type { AttendanceRecord, Timesheet, TimesheetRow } from "@shared/types";
import { EmptyState } from "@/components/common/states";
import { cn } from "@/lib/utils";

const CELL_TONE: Record<DayStatus, string> = {
  full: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  morning: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  afternoon: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  missing_out: "bg-amber-500/20 text-amber-700 dark:text-amber-300",
  none: "bg-muted text-muted-foreground",
};

export type CellTarget = { row: TimesheetRow; day: string; record: AttendanceRecord | null };

/** Bảng công tháng: mỗi hàng một nhân viên, mỗi cột một ngày, cuối là các cột tổng. */
export function TimesheetTable({
  sheet,
  canEdit,
  onOpen,
}: {
  sheet: Timesheet;
  canEdit: boolean;
  onOpen: (target: CellTarget) => void;
}) {
  if (sheet.rows.length === 0) {
    return <EmptyState icon={CalendarX} title="Chưa có nhân viên nào" description="Tài khoản của bạn cần gắn với hồ sơ nhân viên để có bảng công." />;
  }
  const days = dateRange(sheet.from, sheet.to);
  const today = vnToday();
  const isOff = (day: string) => !isWorkday(day) || Boolean(sheet.holidays[day]);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-muted/60 text-xs">
            <tr>
              <th className="sticky left-0 z-10 min-w-40 bg-muted px-3 py-2 text-left font-medium">Nhân viên</th>
              {days.map((day) => (
                <th
                  key={day}
                  title={sheet.holidays[day] ? `Nghỉ: ${sheet.holidays[day]}` : undefined}
                  className={cn("min-w-8 px-0.5 py-1 text-center font-medium", isOff(day) && "bg-muted text-muted-foreground", day === today && "text-primary")}
                >
                  <div>{sheet.holidays[day] ? "Nghỉ" : WEEKDAY_SHORT[new Date(`${day}T00:00:00Z`).getUTCDay()]}</div>
                  <div className="tabular-nums">{day.slice(8)}</div>
                  {/* Kỳ công qua 2 tháng: đánh dấu tháng ở ngày đầu kỳ và ngày 01. */}
                  {(day === sheet.from || day.endsWith("-01")) && <div className="text-[10px] font-normal text-muted-foreground">T{Number(day.slice(5, 7))}</div>}
                </th>
              ))}
              <th className="px-2 py-2 text-right font-medium" title={`Công chuẩn ${sheet.standardDays}`}>Công</th>
              <th className="px-2 py-2 text-right font-medium">Thiếu ra</th>
              <th className="px-2 py-2 text-right font-medium">Vắng</th>
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row) => {
              const byDay = new Map(row.records.map((record) => [record.workDate, record]));
              return (
                <tr key={row.employeeId} className="border-t">
                  <td className="sticky left-0 z-10 bg-background px-3 py-1.5">
                    <p className="font-medium">{row.fullName}</p>
                    <p className="text-xs text-muted-foreground">{row.code}</p>
                  </td>
                  {days.map((day) => {
                    const record = byDay.get(day) ?? null;
                    const expired = day < sheet.firstDay;
                    const clickable = !expired && (Boolean(record) || (canEdit && day <= today));
                    return (
                      <td
                        key={day}
                        className={cn("p-0.5 text-center", (isOff(day) || expired) && "bg-muted/60")}
                        title={expired ? "Đã quá thời hạn lưu" : sheet.holidays[day] ? `Nghỉ: ${sheet.holidays[day]}` : undefined}
                      >
                        {clickable ? (
                          <button
                            type="button"
                            onClick={() => onOpen({ row, day, record })}
                            title={record ? DAY_STATUS_INFO[record.status].label : "Nhập tay"}
                            className={cn(
                              "size-7 rounded-md text-xs font-semibold transition-colors",
                              record ? CELL_TONE[record.status] : "text-transparent hover:bg-muted hover:text-muted-foreground",
                            )}
                          >
                            {record ? DAY_STATUS_INFO[record.status].symbol : "+"}
                          </button>
                        ) : null}
                      </td>
                    );
                  })}
                  <td className="px-2 text-right font-semibold tabular-nums">
                    {row.units.toLocaleString("vi-VN")}
                    <span className="font-normal text-muted-foreground">/{sheet.standardDays}</span>
                  </td>
                  <td className={cn("px-2 text-right tabular-nums", row.missingOut > 0 && "font-medium text-amber-600")}>{row.missingOut}</td>
                  <td className={cn("px-2 text-right tabular-nums", row.absent > 0 && "text-destructive")}>{row.absent}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {(["full", "morning", "afternoon", "missing_out"] as const).map((status) => (
          <li key={status} className="flex items-center gap-1.5">
            <span className={cn("inline-flex size-5 items-center justify-center rounded font-semibold", CELL_TONE[status])}>{DAY_STATUS_INFO[status].symbol}</span>
            {DAY_STATUS_INFO[status].label}
          </li>
        ))}
        <li>Ô trống: không chấm công · Cột xám: Chủ nhật, ngày nghỉ{canEdit && " · Bấm vào ô để nhập tay / sửa"}</li>
      </ul>
    </div>
  );
}
