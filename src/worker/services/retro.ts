import { and, asc, count, desc, eq, inArray, isNull, lt, max, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { RETRO_COLUMN_LABELS, canDeleteRetroCard, canEditRetroCard, canManageRetro } from "@shared/retro";
import type { RetroCard, RetroPeriod, RetroPerson } from "@shared/types";
import type { RetroCardCreateInput, RetroCardInput, RetroMoveInput, RetroPeriodInput, RetroTaskInput } from "@shared/validation/retro";
import type { Db } from "../../db/client";
import { adminUsers, retroCards, retroPeriods, tasks } from "../../db/schema";
import type { Actor } from "../env";
import { ApiError } from "../lib/errors";
import { auditQuery, duplicate, notFound, runBatch } from "../lib/db";
import { createTask } from "./tasks";

const forbidden = (message: string) => new ApiError(403, "FORBIDDEN", message);
const invalid = (field: string, message: string) => new ApiError(422, "VALIDATION_ERROR", message, { [field]: message });
const NOW = sql`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

/* ---------- Đọc ---------- */

export async function listRetroPeriods(db: Db): Promise<RetroPeriod[]> {
  return db
    .select({
      id: retroPeriods.id,
      name: retroPeriods.name,
      retroDate: retroPeriods.retroDate,
      slogan: retroPeriods.slogan,
      cardCount: count(retroCards.id),
    })
    .from(retroPeriods)
    .leftJoin(retroCards, eq(retroCards.periodId, retroPeriods.id))
    .groupBy(retroPeriods.id)
    .orderBy(desc(retroPeriods.retroDate), desc(retroPeriods.id));
}

/** Tài khoản đang hoạt động, để chọn PIC. */
export function listRetroPeople(db: Db): Promise<RetroPerson[]> {
  return db
    .select({ id: adminUsers.id, displayName: adminUsers.displayName })
    .from(adminUsers)
    .where(eq(adminUsers.active, true))
    .orderBy(asc(adminUsers.displayName));
}

const pic = alias(adminUsers, "pic_user");
const creator = alias(adminUsers, "creator_user");

function cardQuery(db: Db) {
  return db
    .select({
      id: retroCards.id,
      periodId: retroCards.periodId,
      column: retroCards.column,
      content: retroCards.content,
      picUserId: retroCards.picUserId,
      picAll: retroCards.picAll,
      picName: retroCards.picName,
      picUserName: pic.displayName,
      progress: retroCards.progress,
      status: retroCards.status,
      sortOrder: retroCards.sortOrder,
      taskId: retroCards.taskId,
      taskStatus: tasks.status,
      createdBy: retroCards.createdBy,
      createdByName: creator.displayName,
      createdAt: retroCards.createdAt,
      updatedAt: retroCards.updatedAt,
    })
    .from(retroCards)
    .leftJoin(pic, eq(pic.id, retroCards.picUserId))
    .leftJoin(creator, eq(creator.id, retroCards.createdBy))
    .leftJoin(tasks, eq(tasks.id, retroCards.taskId));
}
type CardRow = Awaited<ReturnType<ReturnType<typeof cardQuery>["all"]>>[number];

function toCard(row: CardRow, actor: Actor): RetroCard {
  const { picUserName, ...rest } = row;
  return {
    ...rest,
    picLabel: row.picAll ? "All" : (picUserName ?? row.picName),
    canEdit: canEditRetroCard(actor, row),
    canDelete: canDeleteRetroCard(actor.role),
  };
}

export async function listRetroCards(db: Db, actor: Actor, periodId: number): Promise<RetroCard[]> {
  const rows = await cardQuery(db)
    .where(eq(retroCards.periodId, periodId))
    .orderBy(asc(retroCards.sortOrder), asc(retroCards.id));
  return rows.map((row) => toCard(row, actor));
}

async function getCard(db: Db, actor: Actor, id: number): Promise<RetroCard> {
  const [row] = await cardQuery(db).where(eq(retroCards.id, id)).limit(1);
  if (!row) throw notFound("Không tìm thấy thẻ retro");
  return toCard(row, actor);
}

/** Thẻ để kiểm tra quyền; ném 403 khi người này không được sửa. */
async function editableCard(db: Db, actor: Actor, id: number) {
  const [card] = await db.select().from(retroCards).where(eq(retroCards.id, id)).limit(1);
  if (!card) throw notFound("Không tìm thấy thẻ retro");
  if (!canEditRetroCard(actor, card)) throw forbidden("Bạn chỉ sửa được thẻ mình tạo hoặc mình là người phụ trách");
  return card;
}

/* ---------- Ghi ---------- */

async function assertPicUser(db: Db, picUserId: number | null) {
  if (picUserId === null) return;
  const [user] = await db.select({ active: adminUsers.active }).from(adminUsers).where(eq(adminUsers.id, picUserId)).limit(1);
  if (!user?.active) throw invalid("picUserId", "Người phụ trách không tồn tại hoặc đã bị khoá");
}

async function nextSortOrder(db: Db, periodId: number, column: RetroCardInput["column"]) {
  const [row] = await db
    .select({ last: max(retroCards.sortOrder) })
    .from(retroCards)
    .where(and(eq(retroCards.periodId, periodId), eq(retroCards.column, column)));
  return (row?.last ?? 0) + 1;
}

const cardValues = (input: RetroCardInput) => ({
  column: input.column,
  content: input.content,
  picUserId: input.picUserId,
  picAll: input.picAll,
  picName: input.picName,
  progress: input.progress,
  status: input.status,
});

/** Mọi vai trò được thêm ý kiến. */
export async function createRetroCard(db: Db, actor: Actor, input: RetroCardCreateInput): Promise<RetroCard> {
  const [period] = await db.select({ id: retroPeriods.id }).from(retroPeriods).where(eq(retroPeriods.id, input.periodId)).limit(1);
  if (!period) throw notFound("Không tìm thấy kỳ retro");
  await assertPicUser(db, input.picUserId);
  const [created] = await db
    .insert(retroCards)
    .values({
      ...cardValues(input),
      periodId: input.periodId,
      sortOrder: await nextSortOrder(db, input.periodId, input.column),
      createdBy: actor.id,
      updatedBy: actor.id,
    })
    .returning({ id: retroCards.id });
  await runBatch(db, [auditQuery(db, actor.id, "retro.card_create", "retro_card", String(created!.id), { content: input.content.slice(0, 80) })]);
  return getCard(db, actor, created!.id);
}

export async function updateRetroCard(db: Db, actor: Actor, id: number, input: RetroCardInput): Promise<RetroCard> {
  const card = await editableCard(db, actor, id);
  if (input.picUserId !== card.picUserId) await assertPicUser(db, input.picUserId);
  const moved = input.column !== card.column;
  await runBatch(db, [
    db
      .update(retroCards)
      .set({
        ...cardValues(input),
        // Đổi cột trong form: đưa xuống cuối cột mới.
        ...(moved ? { sortOrder: await nextSortOrder(db, card.periodId, input.column) } : {}),
        updatedBy: actor.id,
        updatedAt: NOW,
      })
      .where(eq(retroCards.id, id)),
    auditQuery(db, actor.id, "retro.card_update", "retro_card", String(id), { content: input.content.slice(0, 80) }),
  ]);
  return getCard(db, actor, id);
}

/**
 * Kéo thả / nút "Chuyển cột": đặt thẻ vào `column`, ngay trước thẻ `beforeId` (null = cuối cột).
 * Thứ tự là số thực nên chỉ cập nhật đúng thẻ được kéo, không đụng thẻ của người khác.
 */
export async function moveRetroCard(db: Db, actor: Actor, id: number, input: RetroMoveInput): Promise<RetroCard> {
  const card = await editableCard(db, actor, id);
  let sortOrder: number;
  if (input.beforeId === null || input.beforeId === id) {
    const [row] = await db
      .select({ last: max(retroCards.sortOrder) })
      .from(retroCards)
      .where(and(eq(retroCards.periodId, card.periodId), eq(retroCards.column, input.column), ne(retroCards.id, id)));
    sortOrder = (row?.last ?? 0) + 1;
  } else {
    const [before] = await db
      .select({ sortOrder: retroCards.sortOrder })
      .from(retroCards)
      .where(and(eq(retroCards.id, input.beforeId), eq(retroCards.periodId, card.periodId), eq(retroCards.column, input.column)))
      .limit(1);
    if (!before) throw invalid("beforeId", "Vị trí thả không hợp lệ, vui lòng tải lại trang");
    const [prev] = await db
      .select({ sortOrder: max(retroCards.sortOrder) })
      .from(retroCards)
      .where(
        and(
          eq(retroCards.periodId, card.periodId),
          eq(retroCards.column, input.column),
          lt(retroCards.sortOrder, before.sortOrder),
          ne(retroCards.id, id),
        ),
      );
    sortOrder = prev?.sortOrder === null || prev?.sortOrder === undefined ? before.sortOrder - 1 : (prev.sortOrder + before.sortOrder) / 2;
  }
  await db.update(retroCards).set({ column: input.column, sortOrder, updatedBy: actor.id, updatedAt: NOW }).where(eq(retroCards.id, id));
  return getCard(db, actor, id);
}

export async function deleteRetroCard(db: Db, actor: Actor, id: number) {
  if (!canDeleteRetroCard(actor.role)) throw forbidden("Chỉ Quản trị và Quản lý được xoá thẻ");
  const [card] = await db.select({ content: retroCards.content }).from(retroCards).where(eq(retroCards.id, id)).limit(1);
  if (!card) throw notFound("Không tìm thấy thẻ retro");
  await runBatch(db, [
    db.delete(retroCards).where(eq(retroCards.id, id)),
    auditQuery(db, actor.id, "retro.card_delete", "retro_card", String(id), { content: card.content.slice(0, 80) }),
  ]);
}

/**
 * Tạo kỳ mới (Quản trị / Quản lý), chép các thẻ chưa xong được chọn sang (giữ cột, PIC, tiến độ, trạng thái,
 * thứ tự và task liên kết). Kỳ cũ giữ nguyên.
 */
export async function createRetroPeriod(db: Db, actor: Actor, input: RetroPeriodInput): Promise<RetroPeriod> {
  if (!canManageRetro(actor.role)) throw forbidden("Chỉ Quản trị và Quản lý được tạo kỳ retro");
  const [existing] = await db.select({ id: retroPeriods.id }).from(retroPeriods).where(eq(retroPeriods.name, input.name)).limit(1);
  if (existing) throw duplicate("name", "Đã có kỳ retro trùng tên");
  const ids = [...new Set(input.copyCardIds)];
  if (ids.length) {
    const [row] = await db
      .select({ total: count() })
      .from(retroCards)
      .where(and(inArray(retroCards.id, ids), ne(retroCards.status, "done")));
    if ((row?.total ?? 0) !== ids.length) throw invalid("copyCardIds", "Chỉ chép được các thẻ chưa xong, vui lòng tải lại trang");
  }
  const newPeriodId = sql`(SELECT id FROM retro_periods WHERE name = ${input.name})`;
  await runBatch(db, [
    db.insert(retroPeriods).values({ name: input.name, retroDate: input.retroDate, slogan: input.slogan, createdBy: actor.id, updatedBy: actor.id }),
    ...(ids.length
      ? [
          db.insert(retroCards).select(
            db
              .select({
                id: sql<number>`NULL`.as("id"),
                periodId: sql<number>`${newPeriodId}`.as("period_id"),
                column: retroCards.column,
                content: retroCards.content,
                picUserId: retroCards.picUserId,
                picAll: retroCards.picAll,
                picName: retroCards.picName,
                progress: retroCards.progress,
                status: retroCards.status,
                sortOrder: retroCards.sortOrder,
                taskId: retroCards.taskId,
                createdBy: retroCards.createdBy,
                updatedBy: sql<number>`${actor.id}`.as("updated_by"),
                createdAt: NOW.mapWith(String).as("created_at"),
                updatedAt: NOW.mapWith(String).as("updated_at"),
              })
              .from(retroCards)
              .where(and(inArray(retroCards.id, ids), ne(retroCards.status, "done"))),
          ),
        ]
      : []),
    auditQuery(db, actor.id, "retro.period_create", "retro_period", sql<string>`CAST(${newPeriodId} AS TEXT)`, { name: input.name, copied: ids.length }),
  ]);
  const periods = await listRetroPeriods(db);
  return periods.find((period) => period.name === input.name)!;
}

/**
 * "Tạo công việc" trên thẻ: tạo task ở mục Công việc (quy tắc giao việc của services/tasks.ts: chỉ Quản trị / Quản lý,
 * Quản lý chỉ giao trong nhóm mình) và gắn vào thẻ. Thẻ đã có task thì không tạo thêm.
 */
export async function createTaskFromRetroCard(db: Db, actor: Actor, id: number, input: RetroTaskInput): Promise<RetroCard> {
  if (!canManageRetro(actor.role)) throw forbidden("Chỉ Quản trị và Quản lý được tạo công việc từ thẻ");
  const [card] = await db
    .select({ taskId: retroCards.taskId, column: retroCards.column, content: retroCards.content, periodName: retroPeriods.name })
    .from(retroCards)
    .innerJoin(retroPeriods, eq(retroPeriods.id, retroCards.periodId))
    .where(eq(retroCards.id, id))
    .limit(1);
  if (!card) throw notFound("Không tìm thấy thẻ retro");
  if (card.taskId !== null) throw new ApiError(409, "CONFLICT", "Thẻ này đã có công việc liên kết");
  const task = await createTask(db, actor, {
    title: input.title,
    description: `Từ ${card.periodName}, cột "${RETRO_COLUMN_LABELS[card.column]}": ${card.content}`,
    assigneeId: input.assigneeId,
    priority: "medium",
    startDate: null,
    dueDate: input.dueDate,
    requiresReview: false,
  });
  // Chỉ gắn khi thẻ vẫn chưa có task (hai người bấm cùng lúc thì người sau không ghi đè liên kết).
  await runBatch(db, [
    db.update(retroCards).set({ taskId: task.id, updatedBy: actor.id, updatedAt: NOW }).where(and(eq(retroCards.id, id), isNull(retroCards.taskId))),
    auditQuery(db, actor.id, "retro.task_create", "retro_card", String(id), { taskId: task.id }),
  ]);
  return getCard(db, actor, id);
}

