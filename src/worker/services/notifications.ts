import { type SQL, sql } from "drizzle-orm";
import { vnToday } from "@shared/format";
import { canAccess, managesAllLeads } from "@shared/permissions";
import type { AppNotification, NotificationTone } from "@shared/types";
import type { Db } from "../../db/client";
import type { Actor } from "../env";
import { rawQuery, readBatch } from "../lib/db";

type Counts = Record<string, number | null>;

const OPEN_TASK = sql`status NOT IN ('done', 'cancelled')`;

/**
 * Công việc trong phạm vi quản lý, KHÔNG tính việc giao cho chính mình (đã có ở nhóm "của tôi"):
 * Admin: mọi việc; Quản lý: việc mình giao hoặc giao cho thành viên nhóm mình (giống services/tasks.ts).
 */
const managedTasks = (actor: Actor): SQL =>
  actor.role === "admin"
    ? sql`assignee_id <> ${actor.id}`
    : sql`assignee_id <> ${actor.id} AND (assigner_id = ${actor.id} OR assignee_id IN (
        SELECT m.user_id FROM team_members m JOIN teams t ON t.id = m.team_id WHERE t.manager_id = ${actor.id}))`;

/**
 * Thông báo theo vai trò khi đăng nhập. Chỉ đọc, gom mọi truy vấn vào MỘT lượt gọi D1
 * và chỉ trả về số đếm, nên nhẹ với gói Free.
 */
export async function getNotifications(db: Db, actor: Actor): Promise<AppNotification[]> {
  const today = vnToday();
  const manages = actor.role === "admin" || actor.role === "manager";
  const queries: { key: string; query: SQL }[] = [];

  if (canAccess(actor.role, "tasks")) {
    queries.push({
      key: "myTasks",
      query: sql`SELECT
          COALESCE(SUM(${OPEN_TASK} AND due_date < ${today}), 0) AS overdue,
          COALESCE(SUM(${OPEN_TASK} AND due_date = ${today}), 0) AS dueToday,
          COALESCE(SUM(status = 'open'), 0) AS notStarted
        FROM tasks WHERE assignee_id = ${actor.id}`,
    });
    if (manages) {
      queries.push({
        key: "teamTasks",
        query: sql`SELECT
            COALESCE(SUM(status = 'review'), 0) AS review,
            COALESCE(SUM(${OPEN_TASK} AND cancel_requested_at IS NOT NULL), 0) AS cancelRequests,
            COALESCE(SUM(${OPEN_TASK} AND due_date < ${today}), 0) AS overdue
          FROM tasks WHERE ${managedTasks(actor)}`,
      });
    }
  }
  if (manages && canAccess(actor.role, "inventory")) {
    queries.push({
      key: "stock",
      query: sql`SELECT
          COALESCE(SUM(b.quantity = 0), 0) AS outOfStock,
          COALESCE(SUM(b.quantity > 0 AND b.quantity <= p.min_stock), 0) AS lowStock
        FROM products p JOIN inventory_balances b ON b.product_id = p.id
        WHERE p.status = 'active'`,
    });
  }
  if (canAccess(actor.role, "inventory")) {
    queries.push({
      key: "drafts",
      query: sql`SELECT COUNT(*) AS drafts FROM inventory_transactions
        WHERE status = 'draft' AND created_by = ${actor.id}`,
    });
  }
  if (canAccess(actor.role, "leads")) {
    const allLeads = managesAllLeads(actor.role);
    // Nhân viên: khách mình phụ trách hoặc tự nhập (giống phạm vi ở services/leads.ts).
    const mine = actor.employeeId
      ? sql`(created_by = ${actor.id} OR pic_employee_id = ${actor.employeeId})`
      : sql`created_by = ${actor.id}`;
    queries.push({
      key: "leads",
      query: sql`SELECT COUNT(*) AS newLeads FROM leads WHERE status = 'new' AND ${allLeads ? sql`1 = 1` : mine}`,
    });
  }
  if (queries.length === 0) return [];

  const results = await readBatch(db, queries.map(({ query }) => rawQuery(db, query)));
  const counts: Record<string, Counts> = {};
  queries.forEach(({ key }, index) => {
    counts[key] = (results[index]?.[0] as Counts | undefined) ?? {};
  });
  const n = (key: string, field: string) => Number(counts[key]?.[field] ?? 0);

  const items: AppNotification[] = [];
  const add = (id: string, tone: NotificationTone, count: number, title: string, description: string, to: string) => {
    if (count > 0) items.push({ id, tone, count, title, description, to });
  };
  const myTasks = `/cong-viec?assignee=${actor.id}`;

  add("my-tasks-overdue", "danger", n("myTasks", "overdue"), "Công việc của bạn đã quá hạn",
    "Cập nhật tiến độ hoặc báo lại người giao việc.", `${myTasks}&overdue=1`);
  add("my-tasks-due-today", "warning", n("myTasks", "dueToday"), "Công việc đến hạn hôm nay",
    "Cần hoàn thành trong hôm nay.", myTasks);
  add("my-tasks-not-started", "info", n("myTasks", "notStarted"), "Công việc mới chưa bắt đầu",
    "Việc được giao cho bạn đang ở trạng thái Mới.", `${myTasks}&status=open`);
  add("team-tasks-cancel", "warning", n("teamTasks", "cancelRequests"), "Yêu cầu hủy công việc chờ xử lý",
    "Nhân viên xin hủy việc, cần bạn đồng ý hoặc từ chối.", "/cong-viec");
  add("team-tasks-review", "info", n("teamTasks", "review"), "Công việc chờ bạn duyệt",
    "Nhân viên đã làm xong, đang chờ duyệt.", "/cong-viec?status=review");
  add("team-tasks-overdue", "warning", n("teamTasks", "overdue"), "Công việc của nhóm đã quá hạn",
    "Việc bạn giao hoặc của thành viên nhóm đã qua hạn chót.", "/cong-viec?overdue=1");
  add("stock-out", "danger", n("stock", "outOfStock"), "Sản phẩm đã hết hàng",
    "Sản phẩm đang kinh doanh có tồn kho bằng 0.", "/kho?tab=stock&stockStatus=out_of_stock&status=active");
  add("stock-low", "warning", n("stock", "lowStock"), "Sản phẩm sắp hết hàng",
    "Tồn kho đã xuống mức tối thiểu, nên nhập thêm.", "/kho?tab=stock&stockStatus=low_stock&status=active");
  add("inventory-drafts", "info", n("drafts", "drafts"), "Phiếu kho nháp chưa xác nhận",
    "Phiếu bạn lập vẫn là nháp nên chưa làm thay đổi tồn kho.", "/kho?tab=history&status=draft");
  add("leads-new", "info", n("leads", "newLeads"), "Khách tiềm năng chưa liên hệ",
    managesAllLeads(actor.role) ? "Khách mới chưa có ai liên hệ." : "Khách bạn phụ trách chưa được liên hệ.", "/khach-tiem-nang?status=new");

  const rank: Record<NotificationTone, number> = { danger: 0, warning: 1, info: 2 };
  return items.sort((a, b) => rank[a.tone] - rank[b.tone]);
}
