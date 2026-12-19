import { and, eq, isNotNull } from "drizzle-orm";
import type { Db } from "../../db/client";
import { adminUsers, teamMembers, teams } from "../../db/schema";
import type { Actor } from "../env";

/**
 * PHẠM VI TRƯỞNG NHÓM (shared/permissions.ts → seesTeamScope): thành viên của những nhóm mà
 * `managerId` làm trưởng. Hai hàm đầu là subquery để dùng trong inArray(...).
 */
export const teamMemberUserIds = (db: Db, managerId: number) =>
  db
    .select({ userId: teamMembers.userId })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teams.managerId, managerId));

/** Hồ sơ nhân viên gắn với tài khoản thành viên (bỏ tài khoản chưa gắn hồ sơ). */
export const teamMemberEmployeeIds = (db: Db, managerId: number) =>
  db
    .select({ employeeId: adminUsers.employeeId })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .innerJoin(adminUsers, eq(adminUsers.id, teamMembers.userId))
    .where(and(eq(teams.managerId, managerId), isNotNull(adminUsers.employeeId)));

/** Id hồ sơ nhân viên trong phạm vi: của chính mình + thành viên nhóm mình làm trưởng. */
export async function teamEmployeeIds(db: Db, actor: Actor): Promise<number[]> {
  const members = await teamMemberEmployeeIds(db, actor.id);
  const ids = members.flatMap((member) => (member.employeeId ? [member.employeeId] : []));
  return [...new Set(actor.employeeId ? [actor.employeeId, ...ids] : ids)];
}
