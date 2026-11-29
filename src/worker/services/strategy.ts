import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { canEditStrategy } from "@shared/permissions";
import { MAX_STRATEGIES, MAX_STRATEGY_ITEMS } from "@shared/strategy";
import type { Strategy } from "@shared/types";
import type { StrategyActionInput, StrategyGoalInput, StrategyInput, StrategyStepInput } from "@shared/validation/strategy";
import type { Db } from "../../db/client";
import { employees, strategies, strategyActions, strategyGoals, strategySteps } from "../../db/schema";
import type { Actor } from "../env";
import { auditQuery, notFound, omit, runBatch } from "../lib/db";
import { ApiError } from "../lib/errors";

/**
 * PHÂN QUYỀN: mọi vai trò có module "strategy" được xem; mọi thao tác ghi chỉ Quản trị (canEditStrategy).
 * Tab ẩn: Quản trị thấy (để soạn), các vai trò khác không thấy và đọc như không tồn tại.
 */
const assertEditor = (actor: Actor) => {
  if (!canEditStrategy(actor.role)) throw new ApiError(403, "FORBIDDEN", "Chỉ Quản trị viên được sửa chiến lược");
};
const invalid = (field: string, message: string) => new ApiError(422, "VALIDATION_ERROR", message, { [field]: message });

/** Mọi tab kèm mục tiêu và kế hoạch, đọc trong một lần (ít dữ liệu: tối đa 20 tab × 50 mục). */
export async function listStrategies(db: Db, actor: Actor): Promise<Strategy[]> {
  const visible = canEditStrategy(actor.role) ? undefined : eq(strategies.hidden, false);
  const [tabs, goals, actions, steps] = await db.batch([
    db
      .select({
        id: strategies.id,
        name: strategies.name,
        color: strategies.color,
        icon: strategies.icon,
        description: strategies.description,
        hidden: strategies.hidden,
        sortOrder: strategies.sortOrder,
        updatedBy: strategies.updatedBy,
        updatedAt: strategies.updatedAt,
      })
      .from(strategies)
      .where(visible)
      .orderBy(asc(strategies.sortOrder), asc(strategies.id)),
    db
      .select({
        id: strategyGoals.id,
        strategyId: strategyGoals.strategyId,
        title: strategyGoals.title,
        unit: strategyGoals.unit,
        target: strategyGoals.target,
        current: strategyGoals.current,
      })
      .from(strategyGoals)
      .orderBy(asc(strategyGoals.sortOrder), asc(strategyGoals.id)),
    db
      .select({
        id: strategyActions.id,
        strategyId: strategyActions.strategyId,
        title: strategyActions.title,
        ownerEmployeeId: strategyActions.ownerEmployeeId,
        ownerName: sql<string | null>`${employees.fullName}`.as("owner_name"),
        dueDate: strategyActions.dueDate,
        done: strategyActions.done,
      })
      .from(strategyActions)
      .leftJoin(employees, and(eq(employees.id, strategyActions.ownerEmployeeId), isNull(employees.deletedAt)))
      .orderBy(asc(strategyActions.done), asc(strategyActions.sortOrder), asc(strategyActions.id)),
    db
      .select({
        id: strategySteps.id,
        strategyId: strategySteps.strategyId,
        title: strategySteps.title,
        description: strategySteps.description,
        timing: strategySteps.timing,
        output: strategySteps.output,
        nppNote: strategySteps.nppNote,
        dealerNote: strategySteps.dealerNote,
        retailNote: strategySteps.retailNote,
        optional: strategySteps.optional,
      })
      .from(strategySteps)
      .orderBy(asc(strategySteps.sortOrder), asc(strategySteps.id)),
  ]);
  return tabs.map((tab) => ({
    ...tab,
    steps: steps.filter((step) => step.strategyId === tab.id).map((step) => omit(step, ["strategyId"])),
    goals: goals.filter((goal) => goal.strategyId === tab.id).map((goal) => omit(goal, ["strategyId"])),
    actions: actions.filter((action) => action.strategyId === tab.id).map((action) => omit(action, ["strategyId"])),
  }));
}

async function findStrategy(db: Db, id: number) {
  const [row] = await db.select({ id: strategies.id, name: strategies.name }).from(strategies).where(eq(strategies.id, id)).limit(1);
  if (!row) throw notFound("Không tìm thấy chiến lược");
  return row;
}

const one = async (db: Db, actor: Actor, id: number) => (await listStrategies(db, actor)).find((tab) => tab.id === id)!;

export async function createStrategy(db: Db, actor: Actor, input: StrategyInput): Promise<Strategy> {
  assertEditor(actor);
  const [{ total }] = (await db.select({ total: count() }).from(strategies)) as [{ total: number }];
  if (total >= MAX_STRATEGIES) throw invalid("name", `Tối đa ${MAX_STRATEGIES} tab chiến lược`);
  const [rows] = (await runBatch(db, [
    db
      .insert(strategies)
      .values({
        ...input,
        // Tab mới nằm cuối.
        sortOrder: sql`(SELECT COALESCE(MAX(sort_order), 0) + 10 FROM strategies)`,
        createdBy: actor.id,
        updatedBy: actor.id,
      })
      .returning({ id: strategies.id }),
    auditQuery(db, actor.id, "strategy.create", "strategy", sql<string>`CAST(last_insert_rowid() AS TEXT)`, { code: input.name }),
  ])) as [{ id: number }[]];
  return one(db, actor, rows[0]!.id);
}

export async function updateStrategy(db: Db, actor: Actor, id: number, input: StrategyInput): Promise<Strategy> {
  assertEditor(actor);
  await findStrategy(db, id);
  await runBatch(db, [
    db.update(strategies).set({ ...input, updatedBy: actor.id }).where(eq(strategies.id, id)),
    auditQuery(db, actor.id, "strategy.update", "strategy", String(id), { code: input.name, hidden: input.hidden }),
  ]);
  return one(db, actor, id);
}

/** Xoá tab cùng toàn bộ mục tiêu và kế hoạch của tab (ON DELETE CASCADE). */
export async function deleteStrategy(db: Db, actor: Actor, id: number) {
  assertEditor(actor);
  const tab = await findStrategy(db, id);
  await runBatch(db, [
    db.delete(strategies).where(eq(strategies.id, id)),
    auditQuery(db, actor.id, "strategy.delete", "strategy", String(id), { code: tab.name }),
  ]);
}

/** Lưu thứ tự sau khi kéo thả: danh sách id phải đúng bằng tập tab hiện có. */
export async function reorderStrategies(db: Db, actor: Actor, ids: number[]): Promise<Strategy[]> {
  assertEditor(actor);
  const existing = await db.select({ id: strategies.id }).from(strategies);
  const unique = new Set(ids);
  if (unique.size !== ids.length || unique.size !== existing.length || existing.some((row) => !unique.has(row.id))) {
    throw invalid("ids", "Danh sách tab đã thay đổi, vui lòng tải lại trang");
  }
  await runBatch(db, [
    ...ids.map((id, index) => db.update(strategies).set({ sortOrder: (index + 1) * 10 }).where(eq(strategies.id, id))),
    auditQuery(db, actor.id, "strategy.reorder", "strategy", "all"),
  ]);
  return listStrategies(db, actor);
}

type ItemTable = typeof strategyGoals | typeof strategyActions | typeof strategySteps;

async function assertRoom(db: Db, strategyId: number, table: ItemTable, field: string) {
  const [{ total }] = (await db.select({ total: count() }).from(table).where(eq(table.strategyId, strategyId))) as [{ total: number }];
  if (total >= MAX_STRATEGY_ITEMS) throw invalid(field, `Tối đa ${MAX_STRATEGY_ITEMS} mục mỗi chiến lược`);
}

async function assertOwner(db: Db, employeeId: number | null) {
  if (employeeId === null) return;
  const [row] = await db.select({ id: employees.id }).from(employees).where(and(eq(employees.id, employeeId), isNull(employees.deletedAt))).limit(1);
  if (!row) throw invalid("ownerEmployeeId", "Nhân viên không tồn tại hoặc đã bị xóa");
}

const nextOrder = (table: ItemTable, strategyId: number) =>
  sql`(SELECT COALESCE(MAX(sort_order), 0) + 10 FROM ${table} WHERE strategy_id = ${strategyId})`;

/** Ghi kèm "người sửa cuối" lên tab để hiện "Cập nhật bởi … lúc …". */
const touch = (db: Db, actor: Actor, strategyId: number): BatchItem<"sqlite"> =>
  db.update(strategies).set({ updatedBy: actor.id }).where(eq(strategies.id, strategyId));

export async function addGoal(db: Db, actor: Actor, strategyId: number, input: StrategyGoalInput): Promise<Strategy> {
  assertEditor(actor);
  const tab = await findStrategy(db, strategyId);
  await assertRoom(db, strategyId, strategyGoals, "title");
  await runBatch(db, [
    db.insert(strategyGoals).values({ ...input, strategyId, sortOrder: nextOrder(strategyGoals, strategyId) }),
    touch(db, actor, strategyId),
    auditQuery(db, actor.id, "strategy.update", "strategy", String(strategyId), { code: tab.name, goal: input.title }),
  ]);
  return one(db, actor, strategyId);
}

async function itemOwner(db: Db, table: ItemTable, itemId: number) {
  const [row] = await db.select({ strategyId: table.strategyId }).from(table).where(eq(table.id, itemId)).limit(1);
  if (!row) throw notFound("Không tìm thấy mục");
  return findStrategy(db, row.strategyId);
}

export async function updateGoal(db: Db, actor: Actor, goalId: number, input: StrategyGoalInput): Promise<Strategy> {
  assertEditor(actor);
  const tab = await itemOwner(db, strategyGoals, goalId);
  await runBatch(db, [
    db.update(strategyGoals).set(input).where(eq(strategyGoals.id, goalId)),
    touch(db, actor, tab.id),
    auditQuery(db, actor.id, "strategy.update", "strategy", String(tab.id), { code: tab.name, goal: input.title }),
  ]);
  return one(db, actor, tab.id);
}

export async function deleteGoal(db: Db, actor: Actor, goalId: number): Promise<Strategy> {
  assertEditor(actor);
  const tab = await itemOwner(db, strategyGoals, goalId);
  await runBatch(db, [db.delete(strategyGoals).where(eq(strategyGoals.id, goalId)), touch(db, actor, tab.id)]);
  return one(db, actor, tab.id);
}

export async function addAction(db: Db, actor: Actor, strategyId: number, input: StrategyActionInput): Promise<Strategy> {
  assertEditor(actor);
  const tab = await findStrategy(db, strategyId);
  await assertRoom(db, strategyId, strategyActions, "title");
  await assertOwner(db, input.ownerEmployeeId);
  await runBatch(db, [
    db.insert(strategyActions).values({ ...input, strategyId, sortOrder: nextOrder(strategyActions, strategyId) }),
    touch(db, actor, strategyId),
    auditQuery(db, actor.id, "strategy.update", "strategy", String(strategyId), { code: tab.name, action: input.title }),
  ]);
  return one(db, actor, strategyId);
}

export async function updateAction(db: Db, actor: Actor, actionId: number, input: StrategyActionInput): Promise<Strategy> {
  assertEditor(actor);
  const tab = await itemOwner(db, strategyActions, actionId);
  await assertOwner(db, input.ownerEmployeeId);
  await runBatch(db, [
    db.update(strategyActions).set(input).where(eq(strategyActions.id, actionId)),
    touch(db, actor, tab.id),
    auditQuery(db, actor.id, "strategy.update", "strategy", String(tab.id), { code: tab.name, action: input.title, done: input.done }),
  ]);
  return one(db, actor, tab.id);
}

export async function deleteAction(db: Db, actor: Actor, actionId: number): Promise<Strategy> {
  assertEditor(actor);
  const tab = await itemOwner(db, strategyActions, actionId);
  await runBatch(db, [db.delete(strategyActions).where(eq(strategyActions.id, actionId)), touch(db, actor, tab.id)]);
  return one(db, actor, tab.id);
}

export async function addStep(db: Db, actor: Actor, strategyId: number, input: StrategyStepInput): Promise<Strategy> {
  assertEditor(actor);
  const tab = await findStrategy(db, strategyId);
  await assertRoom(db, strategyId, strategySteps, "title");
  await runBatch(db, [
    db.insert(strategySteps).values({ ...input, strategyId, sortOrder: nextOrder(strategySteps, strategyId) }),
    touch(db, actor, strategyId),
    auditQuery(db, actor.id, "strategy.update", "strategy", String(strategyId), { code: tab.name, step: input.title }),
  ]);
  return one(db, actor, strategyId);
}

export async function updateStep(db: Db, actor: Actor, stepId: number, input: StrategyStepInput): Promise<Strategy> {
  assertEditor(actor);
  const tab = await itemOwner(db, strategySteps, stepId);
  await runBatch(db, [
    db.update(strategySteps).set(input).where(eq(strategySteps.id, stepId)),
    touch(db, actor, tab.id),
    auditQuery(db, actor.id, "strategy.update", "strategy", String(tab.id), { code: tab.name, step: input.title }),
  ]);
  return one(db, actor, tab.id);
}

export async function deleteStep(db: Db, actor: Actor, stepId: number): Promise<Strategy> {
  assertEditor(actor);
  const tab = await itemOwner(db, strategySteps, stepId);
  await runBatch(db, [db.delete(strategySteps).where(eq(strategySteps.id, stepId)), touch(db, actor, tab.id)]);
  return one(db, actor, tab.id);
}

/** Đổi chỗ một bước với bước liền trên / liền dưới (đánh lại số thứ tự 10, 20, 30… cho cả bảng). */
export async function moveStep(db: Db, actor: Actor, stepId: number, direction: "up" | "down"): Promise<Strategy> {
  assertEditor(actor);
  const tab = await itemOwner(db, strategySteps, stepId);
  const rows = await db
    .select({ id: strategySteps.id })
    .from(strategySteps)
    .where(eq(strategySteps.strategyId, tab.id))
    .orderBy(asc(strategySteps.sortOrder), asc(strategySteps.id));
  const index = rows.findIndex((row) => row.id === stepId);
  const swap = direction === "up" ? index - 1 : index + 1;
  if (swap < 0 || swap >= rows.length) return one(db, actor, tab.id);
  [rows[index], rows[swap]] = [rows[swap]!, rows[index]!];
  await runBatch(db, [
    ...rows.map((row, position) => db.update(strategySteps).set({ sortOrder: (position + 1) * 10 }).where(eq(strategySteps.id, row.id))),
    touch(db, actor, tab.id),
  ]);
  return one(db, actor, tab.id);
}

/** Nhân viên để chọn người phụ trách việc (chỉ Quản trị sửa nên chỉ Quản trị gọi). */
export async function listOwnerOptions(db: Db, actor: Actor) {
  assertEditor(actor);
  return db
    .select({ id: employees.id, code: employees.code, fullName: employees.fullName })
    .from(employees)
    .where(and(isNull(employees.deletedAt), inArray(employees.status, ["active", "on_leave"])))
    .orderBy(asc(employees.fullName));
}
