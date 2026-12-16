/**
 * Chấm công: quy tắc dùng chung cho server (chặn thật) và giao diện (bật / tắt nút, tính công).
 *
 * Một ngày có 2 ca (giờ đặt trong Cài đặt, mặc định sáng 8:00–12:00, chiều 13:00–17:00), làm thứ 2 đến thứ 7
 * trừ các ngày nghỉ (lễ, Tết… khai báo trong Cài đặt). Bảng công theo kỳ công (tháng làm việc) bắt đầu từ ngày
 * đặt trong Cài đặt, vd 15 → kỳ tháng 11 là 15/10–14/11.
 * Mỗi ngày bấm 1 lần Vào và 1 lần Ra, chỉ trong khung ± N phút (Cài đặt, mặc định 30) quanh giờ đầu / cuối ca:
 *   Vào quanh đầu ca sáng, hoặc quanh đầu ca chiều (chỉ làm ca chiều)
 *   Ra quanh cuối ca sáng (chỉ làm ca sáng), hoặc quanh cuối ca chiều
 * Công: Vào sáng + Ra chiều = 1; Vào sáng + Ra trưa = 0,5 (sáng); Vào trưa + Ra chiều = 0,5 (chiều);
 * có Vào mà chưa Ra = 0 (thiếu giờ ra, Admin sửa). Công tính lúc xem theo giờ làm hiện tại.
 * Giờ là giờ Việt Nam (UTC+7, không đổi giờ theo mùa), tính bằng phút trong ngày.
 */

import { addDays } from "./format";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Chấm công chỉ giữ và cho xem trong số ngày gần nhất này (tính cả hôm nay). Tác vụ hằng đêm
 * (services/maintenance.ts) xoá phần cũ hơn để bảng luôn nhỏ trên D1 gói Free.
 */
export const ATTENDANCE_RETENTION_DAYS = 90;

/** Ngày cũ nhất còn giữ / xem / sửa được. */
export const attendanceFirstDay = (today: string) => addDays(today, -(ATTENDANCE_RETENTION_DAYS - 1));

export const ATTENDANCE_SOURCES = ["self", "admin"] as const;
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];

/** Ngày nghỉ (lễ, Tết…) từ ngày đến ngày, tính cả hai đầu. */
export type Holiday = { from: string; to: string; name: string };

/**
 * Lịch làm việc: giờ ca ("HH:MM", giờ Việt Nam), số phút được bấm sớm / muộn quanh giờ đầu, cuối ca,
 * ngày nghỉ và ngày bắt đầu kỳ công (1 = tháng dương lịch).
 */
export type WorkSchedule = {
  morningStart: string;
  morningEnd: string;
  afternoonStart: string;
  afternoonEnd: string;
  windowMinutes: number;
  holidays: Holiday[];
  monthStartDay: number;
};

export const DEFAULT_SCHEDULE: WorkSchedule = {
  morningStart: "08:00",
  morningEnd: "12:00",
  afternoonStart: "13:00",
  afternoonEnd: "17:00",
  windowMinutes: 30,
  holidays: [],
  monthStartDay: 1,
};

/** Ngày bắt đầu kỳ công tối đa 28 để tháng nào cũng có ngày đó. */
export const MAX_MONTH_START_DAY = 28;
export const MAX_HOLIDAYS = 60;
export const MAX_HOLIDAY_DAYS = 31;

/** Các lựa chọn khung chấm công (± phút) trong Cài đặt. */
export const WINDOW_MINUTE_OPTIONS = [15, 30, 45, 60] as const;

/** Ngày làm việc theo getUTCDay của ngày (0 = Chủ nhật): thứ 2 đến thứ 7. */
export const WORK_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6];

export type AttendanceAction = "check_in" | "check_out";
export type Window = { from: number; to: number };
type Windows = { checkInMorning: Window; checkInAfternoon: Window; checkOutMorning: Window; checkOutAfternoon: Window };

export const toMinute = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  return hours * 60 + minutes;
};

/** 4 khung bấm của một lịch làm việc, tính bằng phút trong ngày. */
export function scheduleWindows(schedule: WorkSchedule): Windows {
  const around = (time: string): Window => ({ from: toMinute(time) - schedule.windowMinutes, to: toMinute(time) + schedule.windowMinutes });
  return {
    checkInMorning: around(schedule.morningStart),
    checkInAfternoon: around(schedule.afternoonStart),
    checkOutMorning: around(schedule.morningEnd),
    checkOutAfternoon: around(schedule.afternoonEnd),
  };
}

/**
 * Lịch hợp lệ khi giờ tăng dần và các khung không giẫm lên nhau (trừ Ra trưa / Vào chiều được chồng nhau,
 * vì nút tự biết đang là Vào hay Ra). Trả về [ô lỗi, thông báo] hoặc null.
 */
export function scheduleProblem(
  schedule: WorkSchedule,
): [Exclude<keyof WorkSchedule, "holidays" | "monthStartDay">, string] | null {
  const [ms, me, as, ae] = [schedule.morningStart, schedule.morningEnd, schedule.afternoonStart, schedule.afternoonEnd].map(toMinute) as [number, number, number, number];
  const w = scheduleWindows(schedule);
  if (ms >= me) return ["morningEnd", "Giờ kết thúc ca sáng phải sau giờ bắt đầu"];
  if (me >= as) return ["afternoonStart", "Ca chiều phải bắt đầu sau khi ca sáng kết thúc"];
  if (as >= ae) return ["afternoonEnd", "Giờ kết thúc ca chiều phải sau giờ bắt đầu"];
  if (w.checkInMorning.from < 0 || w.checkOutAfternoon.to >= 24 * 60) return ["windowMinutes", "Khung chấm công vượt ra ngoài ngày"];
  if (w.checkInMorning.to >= w.checkOutMorning.from || w.checkInMorning.to >= w.checkInAfternoon.from) {
    return ["windowMinutes", "Khung quá rộng: khung Vào sáng chồng lên khung Ra trưa / Vào chiều. Chọn khung nhỏ hơn hoặc ca sáng dài hơn."];
  }
  if (w.checkInAfternoon.to >= w.checkOutAfternoon.from || w.checkOutMorning.to >= w.checkOutAfternoon.from) {
    return ["windowMinutes", "Khung quá rộng: khung Vào chiều / Ra trưa chồng lên khung Ra chiều. Chọn khung nhỏ hơn hoặc ca chiều dài hơn."];
  }
  return null;
}

const inside = (minute: number, window: Window) => minute >= window.from && minute <= window.to;

/** Ngày (YYYY-MM-DD) và phút trong ngày theo giờ Việt Nam. Phút lấy phần nguyên: 8:30:59 vẫn là 8:30. */
export function vnClock(at: Date | string): { day: string; minute: number } {
  const shifted = new Date(new Date(at).getTime() + VN_OFFSET_MS);
  return { day: shifted.toISOString().slice(0, 10), minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes() };
}

/** Thứ trong tuần là ngày làm việc (chưa xét ngày nghỉ). */
export const isWorkday = (day: string) => WORK_WEEKDAYS.includes(new Date(`${day}T00:00:00Z`).getUTCDay());

/** Tên ngày nghỉ chứa `day`, hoặc null. */
export const holidayOn = (day: string, schedule: Pick<WorkSchedule, "holidays">) =>
  schedule.holidays.find((holiday) => day >= holiday.from && day <= holiday.to)?.name ?? null;

/** Ngày phải đi làm: thứ 2 - thứ 7 và không phải ngày nghỉ. */
export const isWorkingDay = (day: string, schedule: Pick<WorkSchedule, "holidays">) => isWorkday(day) && !holidayOn(day, schedule);

/** Vào trước khung Vào ca chiều = bắt đầu từ ca sáng (áp cả cho giờ Admin nhập tay). */
const startsMorning = (checkInMinute: number, windows: Windows) => checkInMinute < windows.checkInAfternoon.from;

/**
 * Hôm nay nút nào và các khung giờ của nó. Chưa Vào: nút Vào (sáng, trưa). Đã Vào sáng: Ra trưa hoặc chiều;
 * đã Vào trưa: chỉ Ra chiều. Đã Ra hoặc Chủ nhật: không còn nút.
 */
export function attendanceStep(
  record: { checkInAt: string; checkOutAt: string | null } | null,
  day: string,
  schedule: WorkSchedule,
): { action: AttendanceAction; windows: Window[] } | null {
  if (!isWorkingDay(day, schedule) || record?.checkOutAt) return null;
  const w = scheduleWindows(schedule);
  if (!record) return { action: "check_in", windows: [w.checkInMorning, w.checkInAfternoon] };
  return {
    action: "check_out",
    windows: startsMorning(vnClock(record.checkInAt).minute, w) ? [w.checkOutMorning, w.checkOutAfternoon] : [w.checkOutAfternoon],
  };
}

/** Khung đang mở lúc `minute`, hoặc khung kế tiếp trong ngày (null = đã qua hết). */
export function windowAt(windows: Window[], minute: number): { open: boolean; window: Window | null } {
  const current = windows.find((window) => inside(minute, window));
  if (current) return { open: true, window: current };
  return { open: false, window: windows.find((window) => window.from > minute) ?? null };
}

export type DayStatus = "full" | "morning" | "afternoon" | "missing_out" | "none";

export const DAY_STATUS_INFO: Record<DayStatus, { label: string; symbol: string; units: number }> = {
  full: { label: "Đủ công", symbol: "1", units: 1 },
  morning: { label: "Nửa ngày sáng", symbol: "S", units: 0.5 },
  afternoon: { label: "Nửa ngày chiều", symbol: "C", units: 0.5 },
  missing_out: { label: "Thiếu giờ ra", symbol: "!", units: 0 },
  none: { label: "Không đủ giờ tính công", symbol: "0", units: 0 },
};

/** Công của một ngày từ giờ Vào / Ra (giờ Admin nhập tay có thể ngoài khung nên so theo mốc). */
export function dayStatus(checkInAt: string, checkOutAt: string | null, schedule: WorkSchedule): DayStatus {
  if (!checkOutAt) return "missing_out";
  const w = scheduleWindows(schedule);
  const start = vnClock(checkInAt).minute;
  const end = vnClock(checkOutAt).minute;
  const morning = startsMorning(start, w);
  if (end >= w.checkOutAfternoon.from) return morning ? "full" : "afternoon";
  if (morning && end >= w.checkOutMorning.from) return "morning";
  return "none";
}

/** Cộng / trừ tháng cho `YYYY-MM`. */
export function shiftMonth(month: string, delta: number) {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, mon - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** Các ngày từ `from` đến `to` (tính cả hai đầu). */
export function dateRange(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/**
 * Kỳ công "tháng M" (`YYYY-MM`): bắt đầu ngày 1 → cả tháng M; bắt đầu ngày N > 1 → từ ngày N tháng trước
 * đến ngày N-1 tháng M (đặt tên theo tháng kết thúc kỳ, như kỳ tính lương).
 */
export function workPeriod(month: string, startDay: number): { from: string; to: string } {
  const pad = (value: number) => String(value).padStart(2, "0");
  if (startDay <= 1) return { from: `${month}-01`, to: addDays(`${shiftMonth(month, 1)}-01`, -1) };
  return { from: `${shiftMonth(month, -1)}-${pad(startDay)}`, to: `${month}-${pad(startDay - 1)}` };
}

/** Kỳ công chứa ngày `day`. */
export const periodOf = (day: string, startDay: number) =>
  startDay <= 1 || Number(day.slice(8)) < startDay ? day.slice(0, 7) : shiftMonth(day.slice(0, 7), 1);

export const formatMinute = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export const formatWindow = (window: Window) => `${formatMinute(window.from)}–${formatMinute(window.to)}`;

/** Các khung bấm dạng chữ, vd { checkIn: "07:30–08:30 hoặc 12:30–13:30", checkOut: "11:30–12:30 hoặc 16:30–17:30" }. */
export function scheduleSummary(schedule: WorkSchedule) {
  const w = scheduleWindows(schedule);
  return {
    checkIn: `${formatWindow(w.checkInMorning)} hoặc ${formatWindow(w.checkInAfternoon)}`,
    checkOut: `${formatWindow(w.checkOutMorning)} hoặc ${formatWindow(w.checkOutAfternoon)}`,
  };
}

/** Giờ:phút (giờ Việt Nam) của một thời điểm UTC, vd "08:05". */
export const vnTime = (at: string) => formatMinute(vnClock(at).minute);

/** "HH:MM" của ngày `day` (giờ Việt Nam) thành thời điểm UTC ISO. */
export const vnTimeToUtc = (day: string, time: string) => new Date(`${day}T${time}:00+07:00`).toISOString();

export const WEEKDAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;
