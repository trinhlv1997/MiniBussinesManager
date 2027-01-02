import { and, asc, count, desc, eq, getTableColumns, gte, inArray, lt, lte, ne, or, sql } from "drizzle-orm";
import { formatDate, formatDateTime, vnDayEndUtc, vnDayStartUtc, vnToday } from "@shared/format";
import { CUSTOMER_TIER_LABELS, type CustomerType } from "@shared/labels";
import { LEAD_POTENTIAL_LABELS, LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, isLeadOpen, leadOpenStatus, leadOverdueCutoff } from "@shared/leads";
import { canAssignTier, managesAllLeads } from "@shared/permissions";
import { toSearchText } from "@shared/text";
import type { Lead, LeadSummary } from "@shared/types";
import type { LeadInput, LeadListQuery } from "@shared/validation/leads";
import type { Db } from "../../db/client";
import { customers, employees, leads } from "../../db/schema";
import type { Actor } from "../env";
import { ApiError } from "../lib/errors";
import { getSettings } from "./settings";
import type { ExportColumn } from "../lib/export";
import { auditQuery, dbErrorText, matchSearch, nextCode, notFound, omit, pageOffset, runBatch, toPage } from "../lib/db";

const invalid = (field: string, message: string) => new ApiError(422, "VALIDATION_ERROR", message, { [field]: message });
const forbidden = (message: string) => new ApiError(403, "FORBIDDEN", message);

/** Cột của bảng nối cần alias riêng (D1 gộp cột trùng tên). */
const columns = {
  ...omit(getTableColumns(leads), ["searchText"]),
  picEmployeeCode: sql<string | null>`${employees.code}`.as("pic_employee_code"),
  picEmployeeName: sql<string | null>`${employees.fullName}`.as("pic_employee_name"),
  customerCode: sql<string | null>`${customers.code}`.as("customer_code"),
};
const picJoin = eq(employees.id, leads.picEmployeeId);
const customerJoin = eq(customers.id, leads.customerId);
const live = (id: number) => eq(leads.id, id);

const SORT_COLUMNS = {
  name: leads.name,
  // "Cao" đứng đầu khi sắp xếp giảm dần.
  potential: sql`CASE ${leads.potential} WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END`,
  startDate: leads.startDate,
  createdAt: leads.createdAt,
};

/**
 * PHẠM VI THEO VAI TRÒ (kiểm tra ở server): Quản trị, Quản lý thấy mọi khách tiềm năng;
 * Nhân viên chỉ thấy khách mình phụ trách (PIC = hồ sơ nhân viên của tài khoản) hoặc tự nhập.
 * Khách ngoài phạm vi trả về "không tìm thấy".
 */
function visibleTo(actor: Actor) {
  if (managesAllLeads(actor.role)) return undefined;
  return or(eq(leads.createdBy, actor.id), actor.employeeId ? eq(leads.picEmployeeId, actor.employeeId) : undefined);
}

/** Khách Cần xử lý: đang chăm sóc, ngày bắt đầu CS đã quá số ngày trong Cài đặt (cùng mốc với isLeadOverdue). */
async function overdueWhere(db: Db) {
  const { leadFollowUpDays } = await getSettings(db);
  return and(eq(leads.status, "caring"), lte(leads.startDate, leadOverdueCutoff(vnToday(), leadFollowUpDays)));
}

const baseQuery = (db: Db) =>
  db.select(columns).from(leads).leftJoin(employees, picJoin).leftJoin(customers, customerJoin);

export async function listLeads(db: Db, query: LeadListQuery, actor: Actor) {
  const where = and(
    visibleTo(actor),
    query.status ? eq(leads.status, query.status) : undefined,
    query.overdue ? await overdueWhere(db) : undefined,
    query.potential ? eq(leads.potential, query.potential) : undefined,
    query.tier ? eq(leads.tier, query.tier) : undefined,
    query.source ? eq(leads.source, query.source) : undefined,
    query.picEmployeeId ? eq(leads.picEmployeeId, query.picEmployeeId) : undefined,
    query.from ? gte(leads.startDate, query.from) : undefined,
    query.to ? lte(leads.startDate, query.to) : undefined,
    query.createdFrom ? gte(leads.createdAt, vnDayStartUtc(query.createdFrom)) : undefined,
    query.createdTo ? lt(leads.createdAt, vnDayEndUtc(query.createdTo)) : undefined,
    query.search ? matchSearch(leads.searchText, query.search) : undefined,
  );
  const direction = query.dir === "asc" ? asc : desc;
  const [totals, items] = await db.batch([
    db.select({ total: count() }).from(leads).where(where),
    baseQuery(db).where(where).orderBy(direction(SORT_COLUMNS[query.sort]), desc(leads.id)).limit(query.pageSize).offset(pageOffset(query)),
  ]);
  return toPage<Lead>(items, totals[0]?.total ?? 0, query);
}

/** Số khách theo trạng thái trong phạm vi người xem (thẻ tóm tắt và tỷ lệ chuyển đổi). */
export async function leadSummary(db: Db, actor: Actor): Promise<LeadSummary> {
  const [rows, overdue] = await db.batch([
    db.select({ status: leads.status, total: count() }).from(leads).where(and(visibleTo(actor))).groupBy(leads.status),
    db.select({ total: count() }).from(leads).where(and(visibleTo(actor), await overdueWhere(db))),
  ]);
  const summary: LeadSummary = { new: 0, caring: 0, converted: 0, lost: 0, overdue: overdue[0]?.total ?? 0 };
  for (const row of rows) summary[row.status] = row.total;
  return summary;
}

async function findLead(db: Db, id: number, actor: Actor): Promise<Lead> {
  const [row] = await baseQuery(db).where(and(live(id), visibleTo(actor))).limit(1);
  if (!row) throw notFound("Không tìm thấy khách tiềm năng");
  return row;
}

export const getLead = (db: Db, id: number, actor: Actor) => findLead(db, id, actor);

/** Nhân viên phụ trách được chọn (Quản trị, Quản lý), hoặc tự giao cho nhân viên đang nhập. */
function picFor(actor: Actor, input: LeadInput, existing?: Lead): number | null {
  if (managesAllLeads(actor.role)) return input.picEmployeeId;
  return existing ? existing.picEmployeeId : actor.employeeId;
}

async function assertPic(db: Db, employeeId: number | null) {
  if (employeeId === null) return;
  const [row] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  if (!row) throw invalid("picEmployeeId", "Nhân viên không tồn tại hoặc đã bị xóa");
}

/**
 * Chặn trùng số điện thoại: đã là khách hàng chính thức, hoặc đã có hồ sơ tiềm năng khác
 * (kể cả hồ sơ người khác phụ trách, để hai nhân viên không cùng gọi một khách).
 */
async function assertPhoneFree(db: Db, phone: string, exceptLeadId?: number) {
  const [lead] = await db
    .select({ name: leads.name, status: leads.status, pic: sql<string | null>`${employees.fullName}`.as("pic_name") })
    .from(leads)
    .leftJoin(employees, picJoin)
    .where(and(eq(leads.phone, phone), exceptLeadId ? ne(leads.id, exceptLeadId) : undefined))
    .limit(1);
  if (lead) {
    const who = lead.pic ? `, ${lead.pic} phụ trách` : "";
    throw invalid("phone", `Số này đã có trong khách tiềm năng: ${lead.name} (${LEAD_STATUS_LABELS[lead.status]}${who})`);
  }
  const [customer] = await db
    .select({ code: customers.code, name: customers.name })
    .from(customers)
    .where(eq(customers.phone, phone))
    .limit(1);
  if (customer) throw invalid("phone", `Số này đã là khách hàng ${customer.code} · ${customer.name}`);
}

const searchTextOf = (input: Pick<LeadInput, "name" | "phone" | "address" | "note">) =>
  toSearchText(input.name, input.phone, input.address, input.note);

export async function createLead(db: Db, actor: Actor, input: LeadInput): Promise<Lead> {
  const picEmployeeId = picFor(actor, input);
  await assertPic(db, picEmployeeId);
  await assertPhoneFree(db, input.phone!);
  const [rows] = (await runBatch(db, [
    db
      .insert(leads)
      .values({
        ...input,
        phone: input.phone!,
        picEmployeeId,
        // Chưa có ngày bắt đầu chăm sóc = "Chưa liên hệ".
        status: leadOpenStatus(input.startDate),
        searchText: searchTextOf(input),
        createdBy: actor.id,
        updatedBy: actor.id,
      })
      .returning({ id: leads.id }),
    auditQuery(db, actor.id, "lead.create", "lead", sql<string>`CAST(last_insert_rowid() AS TEXT)`, { code: input.name }),
  ])) as [{ id: number }[]];
  return findLead(db, rows[0]!.id, { ...actor, role: "admin" });
}

/** Hồ sơ đã thành khách hàng là lịch sử: không sửa, không đổi trạng thái nữa. */
const assertOpen = (lead: Lead) => {
  if (lead.status === "converted") throw invalid("status", "Khách đã được thêm vào danh sách khách hàng, không sửa được hồ sơ tiềm năng");
};

/**
 * Cập nhật ghi chú = vừa chăm sóc khách: hồ sơ đang mở có ghi chú mới (khác cũ, không rỗng) thì ngày bắt đầu
 * chăm sóc thành hôm nay (khách Chưa liên hệ chuyển Đang chăm sóc, nhắc quá hạn tính lại từ hôm nay).
 * Người dùng tự đổi ngày trong cùng lần lưu thì giữ ngày họ chọn.
 */
function careStartDate(existing: Lead, input: LeadInput): string | null {
  const startDate = input.startDate ?? null;
  const noteChanged = Boolean(input.note?.trim()) && (input.note ?? null) !== (existing.note ?? null);
  const dateUntouched = startDate === (existing.startDate ?? null);
  return isLeadOpen(existing.status) && noteChanged && dateUntouched ? vnToday() : startDate;
}

export async function updateLead(db: Db, actor: Actor, id: number, input: LeadInput): Promise<Lead> {
  const existing = await findLead(db, id, actor);
  assertOpen(existing);
  const picEmployeeId = picFor(actor, input, existing);
  await assertPic(db, picEmployeeId);
  if (input.phone !== existing.phone) await assertPhoneFree(db, input.phone!, id);
  const startDate = careStartDate(existing, input);
  await runBatch(db, [
    db
      .update(leads)
      .set({
        ...input,
        phone: input.phone!,
        picEmployeeId,
        startDate,
        // Hồ sơ đang mở: điền / xoá ngày bắt đầu chăm sóc thì chuyển Đang chăm sóc / Chưa liên hệ.
        status: isLeadOpen(existing.status) ? leadOpenStatus(startDate) : existing.status,
        searchText: searchTextOf(input),
        updatedBy: actor.id,
      })
      .where(live(id)),
    auditQuery(db, actor.id, "lead.update", "lead", String(id), { code: input.name }),
  ]);
  // Quản lý có thể vừa giao cho người khác: đọc lại không theo phạm vi.
  return findLead(db, id, { ...actor, role: "admin" });
}

export async function deleteLead(db: Db, actor: Actor, id: number) {
  if (!managesAllLeads(actor.role)) throw forbidden("Chỉ Quản lý hoặc Quản trị viên được xoá khách tiềm năng");
  const existing = await findLead(db, id, actor);
  await runBatch(db, [
    db.delete(leads).where(live(id)),
    auditQuery(db, actor.id, "lead.delete", "lead", String(id), { code: existing.name }),
  ]);
}

/**
 * "Thêm vào danh sách": tạo khách hàng chính thức từ hồ sơ tiềm năng trong MỘT transaction
 * (tạo khách hàng + đánh dấu hồ sơ đã thành khách + nhật ký). Khách hàng mới giữ nguyên hạng (NPP /
 * Đại lý / Khách lẻ → giá bán tương ứng), nhân viên chăm sóc = PIC, ghi chú chuyển sang.
 */
export async function convertLead(db: Db, actor: Actor, id: number, type: CustomerType): Promise<Lead> {
  const lead = await findLead(db, id, actor);
  if (!isLeadOpen(lead.status)) {
    throw invalid("status", lead.status === "converted" ? "Khách này đã có trong danh sách khách hàng" : "Mở lại hồ sơ trước khi thêm vào danh sách");
  }
  if (!canAssignTier(actor.role, lead.tier)) {
    throw forbidden("Chỉ Quản lý hoặc Quản trị viên được thêm khách NPP (VIP) vào danh sách khách hàng");
  }
  const [customer] = await db
    .select({ code: customers.code })
    .from(customers)
    .where(eq(customers.phone, lead.phone))
    .limit(1);
  if (customer) throw invalid("phone", `Số này đã là khách hàng ${customer.code}`);

  const code = await nextCode(db, "customers", "KH");
  const origin = lead.startDate ? `Từ khách tiềm năng, bắt đầu chăm sóc ${formatDate(lead.startDate)}.` : "Từ khách tiềm năng.";
  const note = [lead.note, origin].filter(Boolean).join("\n");
  const now = new Date().toISOString();
  try {
    await runBatch(db, [
      db.insert(customers).values({
        code,
        name: lead.name,
        type,
        tier: lead.tier,
        careEmployeeId: lead.picEmployeeId,
        phone: lead.phone,
        address: lead.address,
        note,
        searchText: toSearchText(code, lead.name, lead.phone, lead.address),
        createdBy: actor.id,
        updatedBy: actor.id,
      }),
      auditQuery(db, actor.id, "customer.create", "customer", sql<string>`CAST(last_insert_rowid() AS TEXT)`, { code, via: "lead" }),
      db
        .update(leads)
        .set({ status: "converted", customerId: sql`(SELECT id FROM customers WHERE code = ${code})`, convertedAt: now, convertedBy: actor.id, updatedBy: actor.id })
        .where(and(live(id), inArray(leads.status, ["new", "caring"]))),
      auditQuery(db, actor.id, "lead.convert", "lead", String(id), { code: lead.name, customer: code }),
    ]);
  } catch (error) {
    if (dbErrorText(error).includes("UNIQUE constraint failed")) throw invalid("status", "Vừa có người tạo khách hàng cùng lúc, vui lòng thử lại");
    throw error;
  }
  return findLead(db, id, { ...actor, role: "admin" });
}

/** Đóng hồ sơ "Không thành công" (kèm lý do) hoặc mở lại để chăm sóc tiếp. */
/** "Bắt đầu chăm sóc": khách Chưa liên hệ → Đang chăm sóc, ngày bắt đầu = hôm nay (giờ Việt Nam). */
export async function startLeadCare(db: Db, actor: Actor, id: number): Promise<Lead> {
  const lead = await findLead(db, id, actor);
  if (lead.status !== "new") throw invalid("status", "Khách này đã được liên hệ");
  await runBatch(db, [
    db.update(leads).set({ status: "caring", startDate: vnToday(), updatedBy: actor.id }).where(and(live(id), eq(leads.status, "new"))),
    auditQuery(db, actor.id, "lead.start", "lead", String(id), { code: lead.name }),
  ]);
  return findLead(db, id, { ...actor, role: "admin" });
}

export async function setLeadLost(db: Db, actor: Actor, id: number, lost: boolean, reason: string | null): Promise<Lead> {
  const lead = await findLead(db, id, actor);
  assertOpen(lead);
  await runBatch(db, [
    db
      .update(leads)
      // Mở lại: về Đang chăm sóc nếu đã có ngày bắt đầu, nếu không về Chưa liên hệ.
      .set({ status: lost ? "lost" : leadOpenStatus(lead.startDate), lostReason: lost ? reason : null, updatedBy: actor.id })
      .where(live(id)),
    auditQuery(db, actor.id, lost ? "lead.lost" : "lead.reopen", "lead", String(id), { code: lead.name }),
  ]);
  return findLead(db, id, { ...actor, role: "admin" });
}

/** Nhân viên để chọn làm PIC (Quản trị, Quản lý): danh sách gọn, không cần quyền module Nhân viên. */
export async function listPicOptions(db: Db) {
  return db
    .select({ id: employees.id, code: employees.code, fullName: employees.fullName, status: employees.status })
    .from(employees)
    .orderBy(asc(employees.fullName));
}

export const LEAD_EXPORT: ExportColumn<Lead>[] = [
  { header: "Tên khách", value: (row) => row.name },
  { header: "Số điện thoại", value: (row) => row.phone },
  { header: "Địa chỉ", value: (row) => row.address },
  { header: "Loại", value: (row) => CUSTOMER_TIER_LABELS[row.tier] },
  { header: "Tiềm năng", value: (row) => LEAD_POTENTIAL_LABELS[row.potential] },
  { header: "PIC", value: (row) => (row.picEmployeeCode ? `${row.picEmployeeCode} · ${row.picEmployeeName}` : null) },
  { header: "Ngày bắt đầu chăm sóc", value: (row) => (row.startDate ? formatDate(row.startDate) : null) },
  { header: "Nguồn", value: (row) => (row.source ? LEAD_SOURCE_LABELS[row.source] : null) },
  { header: "Trạng thái", value: (row) => LEAD_STATUS_LABELS[row.status] },
  { header: "Mã khách hàng", value: (row) => row.customerCode },
  { header: "Lý do không thành công", value: (row) => row.lostReason },
  { header: "Ghi chú", value: (row) => row.note },
  { header: "Ngày nhập", value: (row) => formatDateTime(row.createdAt) },
];
