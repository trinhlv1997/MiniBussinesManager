import { addDays, formatDate, vnToday } from "@shared/format";
import { DatePicker } from "@/components/common/date-picker";
import { FilterlessSelect } from "@/components/common/filterless-select";
import { useListParams } from "@/hooks/use-list-params";

/**
 * Một bộ lọc ngày duy nhất cho Khách tiềm năng: chọn khoảng thời gian (mặc định "Mọi thời gian"),
 * rồi chọn lọc theo ngày nhập (mặc định) hay ngày bắt đầu chăm sóc. Chỉ "Tùy chọn" mới hiện ô chọn ngày.
 *
 * URL giữ trạng thái giao diện (`period`, `dateBy`, `dateFrom`, `dateTo`); API nhận `createdFrom`/`createdTo`
 * hoặc `from`/`to` (ngày bắt đầu CS) qua `apiFilters`.
 */
const PERIODS = [
  { value: "all", label: "Mọi thời gian" },
  { value: "today", label: "Hôm nay" },
  { value: "this_month", label: "Tháng này" },
  { value: "last_month", label: "Tháng trước" },
  { value: "last_30", label: "30 ngày gần nhất" },
  { value: "custom", label: "Tùy chọn khoảng ngày" },
];
const PERIOD_LABELS: Record<string, string> = Object.fromEntries(PERIODS.map((p) => [p.value, p.label]));

const DATE_FIELDS = [
  { value: "created", label: "Theo ngày nhập" },
  { value: "start", label: "Theo ngày bắt đầu CS" },
];

function periodOf(preset: string, today: string): { from: string; to: string } {
  const month = today.slice(0, 7);
  if (preset === "today") return { from: today, to: today };
  if (preset === "last_month") {
    const lastDay = addDays(`${month}-01`, -1);
    return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
  }
  if (preset === "last_30") return { from: addDays(today, -29), to: today };
  return { from: `${month}-01`, to: today };
}

export function useLeadDateFilter() {
  const { get, update } = useListParams();
  const period = PERIOD_LABELS[get("period")] ? get("period") : "all";
  const dateBy = get("dateBy") === "start" ? "start" : "created";
  const isCustom = period === "custom";
  const active = period !== "all";
  const fallback = periodOf(period, vnToday());
  const from = !active ? "" : isCustom ? get("dateFrom") : fallback.from;
  const to = !active ? "" : isCustom ? get("dateTo") : fallback.to;

  return {
    period,
    dateBy,
    from,
    to,
    isCustom,
    active,
    /** Mô tả ngắn cho dòng đếm, vd "tháng này (01/01/2027 – 02/01/2027)". */
    description: isCustom
      ? [from && `từ ${formatDate(from)}`, to && `đến ${formatDate(to)}`].filter(Boolean).join(" ")
      : `${PERIOD_LABELS[period]!.toLowerCase()} (${from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`})`,
    /** Luôn gửi đủ bốn khoá để khoá không dùng bị ghi đè thành rỗng. */
    apiFilters:
      dateBy === "created"
        ? { createdFrom: from, createdTo: to, from: "", to: "" }
        : { from, to, createdFrom: "", createdTo: "" },
    setPeriod: (value: string) =>
      update(
        value === "custom"
          ? { period: value, dateFrom: from || undefined, dateTo: to || undefined }
          : { period: value === "all" ? undefined : value, dateFrom: undefined, dateTo: undefined },
      ),
    setDateBy: (value: string) => update({ dateBy: value === "start" ? value : undefined }),
    setFrom: (value: string) => update({ dateFrom: value }),
    setTo: (value: string) => update({ dateTo: value }),
  };
}

export function LeadDateFilter({ filter }: { filter: ReturnType<typeof useLeadDateFilter> }) {
  return (
    <>
      <FilterlessSelect label="Khoảng thời gian" value={filter.period} options={PERIODS} onChange={filter.setPeriod} />
      {filter.active && (
        <FilterlessSelect label="Lọc theo ngày" value={filter.dateBy} options={DATE_FIELDS} onChange={filter.setDateBy} />
      )}
      {filter.isCustom && (
        <>
          <div className="w-full sm:w-40">
            <DatePicker label="Từ ngày" placeholder="Từ ngày" value={filter.from} onChange={filter.setFrom} />
          </div>
          <div className="w-full sm:w-40">
            <DatePicker label="Đến ngày" placeholder="Đến ngày" value={filter.to} onChange={filter.setTo} />
          </div>
        </>
      )}
    </>
  );
}
