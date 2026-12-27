import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import seedSql from "../scripts/seed-retro.sql?raw";
import type { RetroCard, RetroPeriod } from "../src/shared/types";
import { api, createAdmin, loginAsAdmin, sessionCookie } from "./helpers";

const PASSWORD = "mat-khau-nhan-vien-01";
let admin = "";
let staff = "";
let other = "";
let manager = "";
const userIds: Record<string, number> = {};

const data = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
const send = (cookie: string, path: string, body?: unknown, method?: string) => api(path, { cookie, body, method });

async function runSeed() {
  const statements = seedSql
    .split("\n")
    .filter((line) => line.trim() && !line.startsWith("--"))
    .map((line) => env.DB.prepare(line));
  await env.DB.batch(statements);
}

async function addUser(username: string, displayName: string, role: string) {
  const created = await data<{ id: number }>(await send(admin, "/api/users", { username, displayName, password: PASSWORD, role }));
  userIds[username] = created.id;
  return sessionCookie(await api("/api/auth/login", { body: { username, password: PASSWORD } }));
}

const card = (periodId: number, overrides: Record<string, unknown> = {}) => ({
  periodId,
  column: "issue",
  content: "Ý kiến thử",
  picUserId: null,
  picAll: false,
  picName: null,
  progress: null,
  status: "todo",
  ...overrides,
});

beforeEach(async () => {
  await createAdmin();
  admin = await loginAsAdmin();
  staff = await addUser("leman3", "Dung Pkd", "employee");
  other = await addUser("leman6", "Liên pkd", "employee");
  manager = await addUser("adminbinh", "Anh Bình", "manager");
});

describe("Retro công việc (API)", () => {
  it("seed kỳ Retro 26/12/2026 đủ 37 thẻ, khớp PIC theo tài khoản, chạy lại không trùng", async () => {
    await runSeed();
    await runSeed();
    const periods = await data<RetroPeriod[]>(await send(staff, "/api/retro/periods"));
    expect(periods).toHaveLength(1);
    expect(periods[0]).toMatchObject({ name: "Retro 26/12/2026", retroDate: "2026-12-26", slogan: "Win Win – Ai ai cũng phải cố gắng", cardCount: 37 });

    const cards = await data<RetroCard[]>(await send(staff, `/api/retro/cards?periodId=${periods[0]!.id}`));
    const byColumn = (column: string) => cards.filter((item) => item.column === column);
    expect(byColumn("issue")).toHaveLength(18);
    expect(byColumn("achieved")).toHaveLength(9);
    expect(byColumn("goal")).toHaveLength(10);

    // Khớp tài khoản: hiện tên tài khoản; Vinh chưa có tài khoản: giữ tên dạng chữ; Hướng tới: All.
    expect(cards.find((item) => item.content === "Giá cả đang cao")).toMatchObject({ picUserId: userIds.adminbinh, picLabel: "Anh Bình", status: "todo" });
    expect(cards.find((item) => item.content === "Thương hiệu mới")).toMatchObject({ picUserId: userIds.leman3, picLabel: "Dung Pkd" });
    expect(cards.find((item) => item.content === "Cơ chế sản phẩm")).toMatchObject({ picUserId: null, picLabel: "Vinh" });
    expect(byColumn("goal").every((item) => item.picAll && item.picLabel === "All")).toBe(true);
    expect(byColumn("achieved").find((item) => item.content === "Nhân sự")).toMatchObject({ progress: 100, status: "done" });
    expect(byColumn("achieved").find((item) => item.content === "Quy trình")).toMatchObject({ progress: 60, status: "doing" });
    expect(byColumn("achieved").filter((item) => item.status === "doing")).toHaveLength(8);
    // Thứ tự trong cột giữ như danh sách gốc.
    expect(byColumn("issue").slice(0, 3).map((item) => item.content)).toEqual(["Giá cả đang cao", "Chất lượng bóng (10%)", "Sale: giá cả cao"]);
  });

  it("chưa đăng nhập thì không gọi được API", async () => {
    for (const path of ["/api/retro/periods", "/api/retro/people", "/api/retro/cards?periodId=1"]) {
      expect((await api(path)).status, path).toBe(401);
    }
    expect((await api("/api/retro/cards", { body: card(1) })).status).toBe(401);
  });

  it("Nhân viên thêm ý kiến, sửa thẻ mình tạo / mình là PIC; không sửa, chuyển, xoá thẻ người khác kể cả gọi thẳng API", async () => {
    const period = await data<RetroPeriod>(await send(admin, "/api/retro/periods", { name: "Retro thử", retroDate: "2026-12-26" }));
    expect(period.slogan).toBe("Win Win – Ai ai cũng phải cố gắng");

    const mine = await data<RetroCard>(await send(staff, "/api/retro/cards", card(period.id, { content: "Của Dung" })));
    expect(mine).toMatchObject({ createdBy: userIds.leman3, canEdit: true, canDelete: false });
    const picMe = await data<RetroCard>(await send(admin, "/api/retro/cards", card(period.id, { content: "Dung phụ trách", picUserId: userIds.leman3 })));
    const others = await data<RetroCard>(await send(other, "/api/retro/cards", card(period.id, { content: "Của Liên" })));

    // Sửa thẻ mình tạo và thẻ mình là PIC.
    const edited = await send(staff, `/api/retro/cards/${mine.id}`, { ...card(period.id, { content: "Của Dung (sửa)", status: "doing", progress: 30 }) }, "PUT");
    expect(edited.status).toBe(200);
    expect(await data<RetroCard>(edited)).toMatchObject({ content: "Của Dung (sửa)", status: "doing", progress: 30 });
    expect((await send(staff, `/api/retro/cards/${picMe.id}`, card(period.id, { content: "Dung phụ trách", picUserId: userIds.leman3, status: "done" }), "PUT")).status).toBe(200);
    expect((await send(staff, `/api/retro/cards/${picMe.id}/move`, { column: "goal", beforeId: null })).status).toBe(200);

    // Thẻ người khác: 403 ở mọi đường.
    const list = await data<RetroCard[]>(await send(staff, `/api/retro/cards?periodId=${period.id}`));
    expect(list.find((item) => item.id === others.id)).toMatchObject({ canEdit: false, canDelete: false });
    expect((await send(staff, `/api/retro/cards/${others.id}`, card(period.id, { content: "hack" }), "PUT")).status).toBe(403);
    expect((await send(staff, `/api/retro/cards/${others.id}/move`, { column: "goal", beforeId: null })).status).toBe(403);
    expect((await send(staff, `/api/retro/cards/${others.id}`, undefined, "DELETE")).status).toBe(403);
    expect((await send(staff, `/api/retro/cards/${mine.id}`, undefined, "DELETE")).status).toBe(403);
    expect((await send(staff, "/api/retro/periods", { name: "Kỳ của NV", retroDate: "2026-12-30" })).status).toBe(403);
    expect((await send(staff, `/api/retro/cards/${mine.id}/task`, { title: "x", assigneeId: userIds.leman3, dueDate: "2027-01-05" })).status).toBe(403);
    const after = await data<RetroCard[]>(await send(admin, `/api/retro/cards?periodId=${period.id}`));
    expect(after.find((item) => item.id === others.id)).toMatchObject({ content: "Của Liên", column: "issue" });

    // Quản lý sửa / xoá mọi thẻ.
    expect((await send(manager, `/api/retro/cards/${others.id}`, card(period.id, { content: "Quản lý sửa" }), "PUT")).status).toBe(200);
    expect((await send(manager, `/api/retro/cards/${others.id}`, undefined, "DELETE")).status).toBe(200);

    // Dữ liệu không hợp lệ.
    expect((await send(staff, "/api/retro/cards", card(period.id, { content: " " }))).status).toBe(422);
    expect((await send(staff, "/api/retro/cards", card(period.id, { progress: 120 }))).status).toBe(422);
    expect((await send(staff, "/api/retro/cards", card(period.id, { picAll: true, picUserId: userIds.leman3 }))).status).toBe(422);
  });

  it("kéo thả: chuyển cột và chen giữa hai thẻ, chỉ cập nhật thẻ được kéo", async () => {
    const period = await data<RetroPeriod>(await send(admin, "/api/retro/periods", { name: "Retro kéo thả", retroDate: "2026-12-26" }));
    const make = async (content: string, column = "issue") => data<RetroCard>(await send(admin, "/api/retro/cards", card(period.id, { content, column })));
    const a = await make("A");
    const b = await make("B");
    const c = await make("C");
    const x = await make("X", "goal");
    const order = async (column: string) =>
      (await data<RetroCard[]>(await send(admin, `/api/retro/cards?periodId=${period.id}`))).filter((item) => item.column === column).map((item) => item.content);

    expect((await send(admin, `/api/retro/cards/${x.id}/move`, { column: "issue", beforeId: b.id })).status).toBe(200);
    expect(await order("issue")).toEqual(["A", "X", "B", "C"]);
    expect(await order("goal")).toEqual([]);
    await send(admin, `/api/retro/cards/${c.id}/move`, { column: "issue", beforeId: a.id });
    expect(await order("issue")).toEqual(["C", "A", "X", "B"]);
    await send(admin, `/api/retro/cards/${c.id}/move`, { column: "achieved", beforeId: null });
    expect(await order("achieved")).toEqual(["C"]);
    // Thả trước một thẻ ở cột khác: không hợp lệ.
    expect((await send(admin, `/api/retro/cards/${a.id}/move`, { column: "goal", beforeId: b.id })).status).toBe(422);
  });

  it("tạo công việc từ thẻ: giao cho PIC, giữ liên kết, không tạo trùng", async () => {
    const period = await data<RetroPeriod>(await send(admin, "/api/retro/periods", { name: "Retro task", retroDate: "2026-12-26" }));
    const item = await data<RetroCard>(await send(admin, "/api/retro/cards", card(period.id, { content: "Chưa có bảng giá chuẩn", picUserId: userIds.leman3 })));
    const response = await send(admin, `/api/retro/cards/${item.id}/task`, { title: "Làm bảng giá chuẩn", assigneeId: userIds.leman3, dueDate: "2027-01-05" });
    expect(response.status).toBe(201);
    const linked = await data<RetroCard>(response);
    expect(linked.taskId).toEqual(expect.any(Number));
    expect(linked.taskStatus).toBe("open");

    const task = await env.DB.prepare("SELECT title, assignee_id, due_date, description FROM tasks WHERE id = ?").bind(linked.taskId).first<Record<string, unknown>>();
    expect(task).toMatchObject({ title: "Làm bảng giá chuẩn", assignee_id: userIds.leman3, due_date: "2027-01-05" });
    expect(String(task!.description)).toContain("Chưa có bảng giá chuẩn");
    // Nhân viên PIC thấy task trong mục Công việc của mình.
    expect((await send(staff, `/api/tasks/${linked.taskId}`)).status).toBe(200);

    const again = await send(admin, `/api/retro/cards/${item.id}/task`, { title: "Trùng", assigneeId: userIds.leman3, dueDate: "2027-01-05" });
    expect(again.status).toBe(409);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM tasks").first<{ n: number }>();
    expect(count!.n).toBe(1);
  });

  it("tạo kỳ mới chép các thẻ chưa xong được chọn, kỳ cũ giữ nguyên", async () => {
    await runSeed();
    const [old] = await data<RetroPeriod[]>(await send(admin, "/api/retro/periods"));
    const cards = await data<RetroCard[]>(await send(admin, `/api/retro/cards?periodId=${old!.id}`));
    const unfinished = cards.filter((item) => item.status !== "done").slice(0, 3);
    const done = cards.find((item) => item.status === "done")!;

    expect((await send(admin, "/api/retro/periods", { name: "Retro lỗi", retroDate: "2027-01-09", copyCardIds: [done.id] })).status).toBe(422);
    const created = await send(manager, "/api/retro/periods", { name: "Retro 09/01/2027", retroDate: "2027-01-09", copyCardIds: unfinished.map((item) => item.id) });
    expect(created.status).toBe(201);
    const period = await data<RetroPeriod>(created);
    expect(period.cardCount).toBe(3);

    const copied = await data<RetroCard[]>(await send(admin, `/api/retro/cards?periodId=${period.id}`));
    expect(copied.map((item) => item.content).sort()).toEqual(unfinished.map((item) => item.content).sort());
    expect((await data<RetroPeriod[]>(await send(admin, "/api/retro/periods"))).map((item) => [item.name, item.cardCount])).toEqual([
      ["Retro 09/01/2027", 3],
      ["Retro 26/12/2026", 37],
    ]);
    expect((await send(admin, "/api/retro/periods", { name: "Retro 09/01/2027", retroDate: "2027-01-09" })).status).toBe(409);
  });
});
