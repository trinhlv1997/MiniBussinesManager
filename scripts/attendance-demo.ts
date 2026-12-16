import { DEFAULT_SCHEDULE, formatMinute, isWorkday, toMinute, vnTimeToUtc } from "../src/shared/attendance";
import { addDays } from "../src/shared/format";

/** Số ngày gần nhất có dữ liệu mẫu (trong khoảng lưu 90 ngày). */
export const ATTENDANCE_DEMO_DAYS = 60;
/** D1 giới hạn 100 KB mỗi câu lệnh: chia nhỏ INSERT. */
const ROWS_PER_INSERT = 150;

const literal = (value: string | null) => (value === null ? "NULL" : `'${value.replaceAll("'", "''")}'`);

/** Số giả ngẫu nhiên 0..1 cố định theo (mã NV, ngày): chạy lại ra đúng dữ liệu cũ. */
function random(seed: string) {
  let hash = 2166136261;
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return ((hash >>> 0) % 10_000) / 10_000;
}

/** Giờ ngẫu nhiên trong khoảng [giờ - before, giờ + after] phút. */
const around = (seed: string, time: string, before: number, after: number) =>
  formatMinute(toMinute(time) - before + Math.floor(random(seed) * (before + after + 1)));

type Row = [code: string, day: string, checkIn: string, checkOut: string | null, source: "self" | "admin", note: string | null];

/**
 * Chấm công mẫu cho NV0001..NV0010 trong ATTENDANCE_DEMO_DAYS ngày trước hôm nay (không gồm hôm nay, để thử
 * nút chấm công): đa số đủ công, có nửa ngày sáng / chiều, vắng, thiếu giờ ra (gần đây, chờ Admin sửa) và
 * ngày Admin đã nhập tay. Nhân viên đã nghỉ việc hoặc chưa vào làm thì bỏ qua (lọc trong SQL).
 */
export function buildAttendanceDemoSql(today: string): string {
  const s = DEFAULT_SCHEDULE;
  const rows: Row[] = [];
  for (let offset = ATTENDANCE_DEMO_DAYS; offset >= 1; offset -= 1) {
    const day = addDays(today, -offset);
    if (!isWorkday(day)) continue;
    for (let index = 1; index <= 10; index += 1) {
      const code = `NV${String(index).padStart(4, "0")}`;
      const seed = `${code}${day}`;
      const roll = random(seed);
      const inMorning = around(`${seed}i`, s.morningStart, 25, 20);
      const outEvening = around(`${seed}o`, s.afternoonEnd, 25, 25);
      if (roll < 0.04) continue; // vắng
      if (roll < 0.08) {
        // Quên bấm ra: gần đây thì để Admin xử lý, cũ hơn thì Admin đã nhập bù.
        rows.push(offset <= 10 ? [code, day, inMorning, null, "self", null] : [code, day, inMorning, outEvening, "admin", "Quên bấm ra"]);
      } else if (roll < 0.13) {
        rows.push([code, day, inMorning, around(`${seed}m`, s.morningEnd, 25, 20), "self", null]);
      } else if (roll < 0.17) {
        rows.push([code, day, around(`${seed}a`, s.afternoonStart, 25, 20), outEvening, "self", null]);
      } else {
        rows.push([code, day, inMorning, outEvening, "self", null]);
      }
    }
  }

  const statements: string[] = [];
  for (let start = 0; start < rows.length; start += ROWS_PER_INSERT) {
    const values = rows.slice(start, start + ROWS_PER_INSERT).map(([code, day, checkIn, checkOut, source, note]) =>
      `(${literal(code)}, ${literal(day)}, ${literal(vnTimeToUtc(day, checkIn))}, ${literal(checkOut ? vnTimeToUtc(day, checkOut) : null)}, ${literal(source)}, ${literal(note)})`,
    );
    statements.push(`INSERT OR IGNORE INTO attendance_records (employee_id, work_date, check_in_at, check_out_at, source, note, created_by, updated_by)
SELECT e.id, v.column2, v.column3, v.column4, v.column5, v.column6, 1, 1
FROM (VALUES ${values.join(",\n  ")}) v
JOIN employees e ON e.code = v.column1
WHERE e.status <> 'resigned' AND (e.hire_date IS NULL OR e.hire_date <= v.column2);`);
  }
  return statements.join("\n");
}
