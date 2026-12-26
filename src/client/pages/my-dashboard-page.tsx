import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpFromLine,
  CircleAlert,
  ClipboardCheck,
  ClipboardList,
  FilePen,
  Handshake,
  ListTodo,
  Megaphone,
  PhoneCall,
  ReceiptText,
  TimerReset,
  UserPlus,
  UserRound,
} from "lucide-react";
import { formatDate, formatNumber, formatVnd, vnToday } from "@shared/format";
import type { PersonalDashboard } from "@shared/types";
import { ChartCard, RevenueChart } from "@/components/charts/lazy-charts";
import { DateRangeFilter } from "@/components/common/date-picker";
import { ListCard, ListRow } from "@/components/common/list-card";
import { PageHeader } from "@/components/common/page-header";
import { ErrorState } from "@/components/common/states";
import { DocumentStatusBadge, StatCard, type StatTone } from "@/components/common/status";
import { useSession } from "@/features/auth/use-auth";
import { PriorityBadge } from "@/features/tasks/task-ui";
import { useDateRange } from "@/hooks/use-date-range";
import { apiRequest } from "@/lib/api";
import { toQueryString } from "@/lib/resource";

/** Việc cần làm: có thì nổi màu cảnh báo, hết thì chuyển xanh. */
const attention = (count: number | undefined, tone: StatTone): StatTone => {
  if (count === undefined) return "neutral";
  return count > 0 ? tone : "success";
};

/**
 * Tổng quan của tôi: mỗi tài khoản xem số liệu của riêng mình (công việc được giao, khách mình chăm sóc,
 * khách tiềm năng mình phụ trách, phiếu xuất mình lập, doanh số từ khách mình chăm sóc).
 */
export default function MyDashboardPage() {
  const { from, to } = useDateRange();
  const { data: me } = useSession();
  const dashboard = useQuery({
    queryKey: ["dashboard", "me", from, to],
    queryFn: () => apiRequest<PersonalDashboard>(`/me/dashboard${toQueryString({ from, to })}`),
  });
  const data = dashboard.data;
  const loading = dashboard.isPending;
  const number = (value?: number) => (value === undefined ? "" : formatNumber(value));
  const today = vnToday();
  const openTasks = data ? data.tasks.open + data.tasks.inProgress + data.tasks.review : undefined;

  return (
    <>
      <PageHeader
        title={me ? `Tổng quan của ${me.displayName}` : "Tổng quan của tôi"}
        description="Công việc, khách hàng, khách tiềm năng, phiếu xuất và doanh số của riêng bạn."
        actions={<DateRangeFilter />}
      />
      {dashboard.error ? (
        <ErrorState description={dashboard.error.message} onRetry={() => dashboard.refetch()} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard
              loading={loading}
              tone="primary"
              label="Doanh số của tôi"
              icon={ReceiptText}
              value={data ? (data.sales ? formatVnd(data.sales.revenue) : "—") : ""}
              note={
                data?.sales
                  ? `${formatNumber(data.sales.documents)} phiếu bán cho khách mình chăm sóc · gồm VAT`
                  : data
                    ? "Tài khoản chưa gắn hồ sơ nhân viên nên chưa tính doanh số"
                    : undefined
              }
            />
            <StatCard
              loading={loading}
              tone="export"
              label="Phiếu xuất đã xác nhận"
              icon={ArrowUpFromLine}
              value={number(data?.exports.confirmedInRange)}
              note="Do bạn lập, trong khoảng đã chọn"
              to={`/kho${toQueryString({ tab: "exports", status: "confirmed", from, to })}`}
            />
            <StatCard
              loading={loading}
              tone={attention(data?.exports.drafts, "warning")}
              label="Phiếu xuất nháp chờ xác nhận"
              icon={FilePen}
              value={number(data?.exports.drafts)}
              note="Xác nhận khi khách nhận hàng, xoá nếu khách từ chối"
              to="/kho?tab=exports&status=draft"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard loading={loading} tone="info" label="Việc đang làm" icon={ListTodo} value={number(openTasks)} note={data ? `${formatNumber(data.tasks.review)} việc chờ duyệt` : undefined} to="/cong-viec" />
            <StatCard loading={loading} tone={attention(data?.tasks.overdue, "danger")} label="Việc quá hạn" icon={CircleAlert} value={number(data?.tasks.overdue)} to="/cong-viec" />
            <StatCard loading={loading} tone="positive" label="Việc đã hoàn thành" icon={ClipboardCheck} value={number(data?.tasks.doneInRange)} note="Trong khoảng đã chọn" to="/cong-viec" />
            <StatCard loading={loading} label="Khách hàng của tôi" icon={UserRound} value={number(data?.customers.total)} note={data ? `${formatNumber(data.customers.newInRange)} khách mới trong khoảng` : undefined} to="/khach-hang" />
            <StatCard loading={loading} tone="info" label="Khách tiềm năng đang chăm sóc" icon={Megaphone} value={number(data ? data.leads.new + data.leads.caring : undefined)} note={data ? `${formatNumber(data.leads.new)} mới · ${formatNumber(data.leads.caring)} đang chăm sóc` : undefined} to="/khach-tiem-nang" />
            <StatCard loading={loading} tone={attention(data?.leads.overdue, "warning")} label="Khách cần xử lý" icon={TimerReset} value={number(data?.leads.overdue)} note="Chăm sóc quá số ngày trong Cài đặt" to="/khach-tiem-nang?overdue=1" />
            <StatCard loading={loading} tone="positive" label="Chốt thành khách" icon={Handshake} value={number(data?.leads.convertedInRange)} note="Trong khoảng đã chọn" to="/khach-tiem-nang?status=converted" />
            <StatCard loading={loading} label="Khách mới của tôi" icon={UserPlus} value={number(data?.customers.newInRange)} note="Trong khoảng đã chọn" to="/khach-hang" />
          </div>

          {data?.sales && (
            <ChartCard title="Doanh số theo thời gian" loading={false}>
              <RevenueChart data={data.sales.series} />
            </ChartCard>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <ListCard title="Việc cần làm" icon={ClipboardList} tone={attention(data?.tasks.overdue, "danger")} to="/cong-viec" empty="Không có việc đang mở." loading={loading}>
              {data?.upcomingTasks.map((task) => (
                <ListRow
                  key={task.id}
                  title={task.title}
                  subtitle={`Hạn ${formatDate(task.dueDate)}${task.dueDate < today ? " · Quá hạn" : ""}`}
                  end={<PriorityBadge priority={task.priority} />}
                />
              ))}
            </ListCard>
            <ListCard title="Khách cần gọi lại" icon={PhoneCall} tone={attention(data?.leads.overdue, "warning")} to="/khach-tiem-nang?overdue=1" empty="Không có khách quá hạn chăm sóc." loading={loading}>
              {data?.overdueLeads.map((lead) => (
                <ListRow
                  key={lead.id}
                  title={lead.name}
                  subtitle={lead.phone}
                  end={<span className="text-xs text-muted-foreground">{lead.startDate ? `Từ ${formatDate(lead.startDate)}` : ""}</span>}
                />
              ))}
            </ListCard>
            <ListCard title="Phiếu xuất gần đây của tôi" icon={ArrowUpFromLine} tone="neutral" to="/kho?tab=exports" empty="Bạn chưa lập phiếu xuất nào." loading={loading}>
              {data?.recentExports.map((document) => (
                <ListRow
                  key={document.id}
                  title={`${document.code} · ${document.recipientName ?? "Chưa chọn người nhận"}`}
                  subtitle={`${formatDate(document.transactionDate)} · SL ${formatNumber(document.totalQuantity)}`}
                  end={<DocumentStatusBadge status={document.status} />}
                />
              ))}
            </ListCard>
          </div>
        </div>
      )}
    </>
  );
}
