import { and, asc, count, desc, eq, getTableColumns, inArray, or, type SQL } from "drizzle-orm";
import { formatDate } from "@shared/format";
import { EMPLOYEE_STATUS_LABELS } from "@shared/labels";
import { canEditEmployees, seesTeamScope } from "@shared/permissions";
import { toSearchText } from "@shared/text";
import type { Employee, EmployeeDetail } from "@shared/types";
import type { EmployeeInput, EmployeeListQuery } from "@shared/validation/entities";
import type { Db } from "../../db/client";
import type { Actor } from "../env";
import { employees } from "../../db/schema";
import type { ExportColumn } from "../lib/export";
import { ApiError } from "../lib/errors";
import {
  LAST_INSERT_ID,
  auditQuery,
  dbErrorText,
  duplicate,
  matchSearch,
  nextCode,
  notFound,
  omit,
  pageOffset,
  runBatch,
  toPage,
} from "../lib/db";
import { teamMemberEmployeeIds } from "./team-scope";

const detailColumns = omit(getTableColumns(employees), ["searchText"]);
const listColumns = omit(detailColumns, ["avatar"]);
const live = (id: number) => eq(employees.id, id);

const SORT_COLUMNS = {
  code: employees.code,
  fullName: employees.fullName,
  hireDate: employees.hireDate,
  status: employees.status,
  baseSalary: employees.baseSalary,
  createdAt: employees.createdAt,
};

const searchTextOf = (input: EmployeeInput, code: string) =>
  toSearchText(code, input.fullName, input.phone, input.email, input.position, input.address);

function rethrow(error: unknown): never {
  if (dbErrorText(error).includes("UNIQUE constraint failed")) {
    throw duplicate("code", "Mã nhân viên đã tồn tại");
  }
  throw error;
}

/**
 * PHẠM VI HỒ SƠ NHÂN VIÊN: Quản trị thấy và sửa tất cả. Quản lý (trưởng nhóm) chỉ xem hồ sơ của mình và
 * thành viên nhóm mình làm trưởng, không thấy lương cơ bản, không thêm / sửa / xoá. Hồ sơ ngoài phạm vi
 * trả về "không tìm thấy". Nhân viên không có module "employees" nên không tới được đây.
 */
function visibleTo(db: Db, actor: Actor): SQL | undefined {
  if (!seesTeamScope(actor.role)) return undefined;
  return or(
    actor.employeeId ? eq(employees.id, actor.employeeId) : undefined,
    inArray(employees.id, teamMemberEmployeeIds(db, actor.id)),
  );
}

/** Bỏ lương cơ bản khỏi phản hồi với người không phải Quản trị. */
const withoutSalary = <T extends { baseSalary: number | null }>(actor: Actor, row: T): T =>
  canEditEmployees(actor.role) ? row : { ...row, baseSalary: null };

const editorsOnly = (actor: Actor) => {
  if (!canEditEmployees(actor.role)) throw new ApiError(403, "FORBIDDEN", "Chỉ Quản trị viên được thêm, sửa, xoá hồ sơ nhân viên");
};

export async function listEmployees(db: Db, query: EmployeeListQuery, actor: Actor) {
  // Không cho sắp xếp theo lương khi không được xem lương (thứ tự cũng làm lộ mức lương).
  const sort = query.sort === "baseSalary" && !canEditEmployees(actor.role) ? "fullName" : query.sort;
  const where = and(
    visibleTo(db, actor),
    query.status ? eq(employees.status, query.status) : undefined,
    query.search ? matchSearch(employees.searchText, query.search) : undefined,
  );
  const direction = query.dir === "asc" ? asc : desc;
  const [totals, items] = await db.batch([
    db.select({ total: count() }).from(employees).where(where),
    db
      .select(listColumns)
      .from(employees)
      .where(where)
      .orderBy(direction(SORT_COLUMNS[sort]), desc(employees.id))
      .limit(query.pageSize)
      .offset(pageOffset(query)),
  ]);
  return toPage<Employee>(
    items.map((row) => withoutSalary(actor, row)),
    totals[0]?.total ?? 0,
    query,
  );
}

export async function getEmployee(db: Db, id: number, actor: Actor): Promise<EmployeeDetail> {
  const [row] = await db.select(detailColumns).from(employees).where(and(live(id), visibleTo(db, actor))).limit(1);
  if (!row) throw notFound("Không tìm thấy nhân viên");
  return withoutSalary(actor, row);
}

export async function createEmployee(db: Db, actor: Actor, input: EmployeeInput) {
  editorsOnly(actor);
  const code = input.code ?? (await nextCode(db, "employees", "NV"));
  try {
    const [rows] = (await runBatch(db, [
      db
        .insert(employees)
        .values({ ...input, code, searchText: searchTextOf(input, code), createdBy: actor.id, updatedBy: actor.id })
        .returning(detailColumns),
      auditQuery(db, actor.id, "employee.create", "employee", LAST_INSERT_ID, { code }),
    ])) as [EmployeeDetail[]];
    return rows[0];
  } catch (error) {
    rethrow(error);
  }
}

export async function updateEmployee(db: Db, actor: Actor, id: number, input: EmployeeInput) {
  editorsOnly(actor);
  const existing = await getEmployee(db, id, actor);
  const code = input.code ?? existing.code;
  try {
    const [rows] = (await runBatch(db, [
      db
        .update(employees)
        .set({ ...input, code, searchText: searchTextOf(input, code), updatedBy: actor.id })
        .where(live(id))
        .returning(detailColumns),
      auditQuery(db, actor.id, "employee.update", "employee", String(id), { code }),
    ])) as [EmployeeDetail[]];
    return rows[0];
  } catch (error) {
    rethrow(error);
  }
}

export async function deleteEmployee(db: Db, actor: Actor, id: number) {
  editorsOnly(actor);
  const existing = await getEmployee(db, id, actor);
  try {
    await runBatch(db, [
      // Khách hàng họ chăm sóc, khách tiềm năng, tài khoản đăng nhập... tự về "chưa phân công" (FK ON DELETE SET NULL).
      db.delete(employees).where(live(id)),
      auditQuery(db, actor.id, "employee.delete", "employee", String(id), { code: existing.code }),
    ]);
  } catch (error) {
    if (dbErrorText(error).includes("EMPLOYEE_HAS_INVENTORY_HISTORY")) {
      throw new ApiError(409, "EMPLOYEE_HAS_HISTORY", "Nhân viên đã nhận hàng trên phiếu xuất kho nên không thể xóa. Hãy chuyển sang trạng thái nghỉ việc.");
    }
    throw error;
  }
}

const EMPLOYEE_COLUMNS: ExportColumn<Employee>[] = [
  { header: "Mã nhân viên", value: (row) => row.code },
  { header: "Họ và tên", value: (row) => row.fullName },
  { header: "Số điện thoại", value: (row) => row.phone },
  { header: "Email", value: (row) => row.email },
  { header: "Chức vụ", value: (row) => row.position },
  { header: "Ngày vào làm", value: (row) => formatDate(row.hireDate) },
  { header: "Trạng thái", value: (row) => EMPLOYEE_STATUS_LABELS[row.status] },
  { header: "Địa chỉ", value: (row) => row.address },
  // Số nguyên VND (không định dạng) để bảng tính cộng trừ được.
  { header: "Lương cơ bản (VND)", value: (row) => row.baseSalary },
  { header: "Ghi chú", value: (row) => row.note },
];

/** Cột Excel hồ sơ nhân viên; bỏ cột lương với người không được xem lương. */
export const employeeExport = (actor: Actor): ExportColumn<Employee>[] =>
  canEditEmployees(actor.role) ? EMPLOYEE_COLUMNS : EMPLOYEE_COLUMNS.filter((column) => !column.header.startsWith("Lương"));
