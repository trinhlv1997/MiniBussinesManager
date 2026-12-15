import { useQuery } from "@tanstack/react-query";
import { KeyRound, Pencil, Plus, Trash2, UserCog } from "lucide-react";
import { useState } from "react";
import { formatDateTime } from "@shared/format";
import { ROLE_LABELS } from "@shared/permissions";
import type { UserAccount } from "@shared/types";
import { DataTable, type Column } from "@/components/common/data-table";
import { ConfirmDialog } from "@/components/common/dialogs";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/use-auth";
import { ResetPasswordDialog, USERS, UserFormDialog } from "@/features/users/user-dialogs";
import { apiRequest } from "@/lib/api";
import { useDeleteResource } from "@/lib/resource";

type Dialog = { kind: "create" } | { kind: "edit" | "password" | "delete"; user: UserAccount } | null;

export default function UsersPage() {
  const { data: me } = useSession();
  const [dialog, setDialog] = useState<Dialog>(null);
  const remove = useDeleteResource(USERS.key, USERS.path, ["user-names", "teams"]);
  const list = useQuery({ queryKey: [USERS.key, "list"], queryFn: () => apiRequest<UserAccount[]>(USERS.path) });

  const columns: Column<UserAccount>[] = [
    {
      key: "name",
      header: "Tài khoản",
      cell: (row) => (
        <div>
          <p className="font-medium">
            {row.displayName}
            {row.id === me?.id && <span className="ml-2 text-xs text-muted-foreground">(bạn)</span>}
          </p>
          <p className="text-xs text-muted-foreground">{row.username}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Vai trò",
      cell: (row) => <StatusBadge tone={row.role === "admin" ? "info" : "neutral"}>{ROLE_LABELS[row.role]}</StatusBadge>,
    },
    {
      key: "employee",
      header: "Nhân viên gắn",
      className: "hidden md:table-cell whitespace-normal",
      cell: (row) => (row.employeeCode ? `${row.employeeCode} · ${row.employeeName}` : "—"),
    },
    {
      key: "active",
      header: "Trạng thái",
      cell: (row) => <StatusBadge tone={row.active ? "success" : "danger"}>{row.active ? "Đang hoạt động" : "Đã khoá"}</StatusBadge>,
    },
    {
      key: "lastLogin",
      header: "Đăng nhập lần cuối",
      className: "hidden lg:table-cell",
      cell: (row) => formatDateTime(row.lastLoginAt) || "Chưa đăng nhập",
    },
    {
      key: "actions",
      header: "",
      className: "w-px whitespace-nowrap",
      cell: (row) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => setDialog({ kind: "edit", user: row })} aria-label={`Sửa ${row.username}`}>
            <Pencil aria-hidden />
            <span className="max-xl:sr-only">Sửa</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDialog({ kind: "password", user: row })} aria-label={`Đặt lại mật khẩu ${row.username}`}>
            <KeyRound aria-hidden />
            <span className="max-xl:sr-only">Mật khẩu</span>
          </Button>
          {row.role !== "admin" && (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              onClick={() => setDialog({ kind: "delete", user: row })}
              aria-label={`Xoá ${row.username}`}
            >
              <Trash2 aria-hidden />
              <span className="max-xl:sr-only">Xoá</span>
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Người dùng"
        description="Admin có toàn quyền. Nhân viên chỉ dùng Khách hàng, Sản phẩm, Quản lý kho và chỉ thấy khách hàng được phân công hoặc do mình tạo."
        actions={
          <Button onClick={() => setDialog({ kind: "create" })}>
            <Plus aria-hidden />
            Thêm tài khoản
          </Button>
        }
      />
      <DataTable
        columns={columns}
        rows={list.data}
        rowKey={(row) => row.id}
        isLoading={list.isPending}
        error={list.error}
        onRetry={() => list.refetch()}
        emptyIcon={UserCog}
        emptyTitle="Chưa có tài khoản"
      />
      {dialog?.kind === "create" && <UserFormDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "edit" && <UserFormDialog user={dialog.user} onClose={() => setDialog(null)} />}
      {dialog?.kind === "password" && <ResetPasswordDialog user={dialog.user} onClose={() => setDialog(null)} />}
      {dialog?.kind === "delete" && (
        <ConfirmDialog
          open
          title="Xoá tài khoản?"
          description={`Tài khoản ${dialog.user.username} (${dialog.user.displayName}) sẽ bị xoá vĩnh viễn và đăng xuất khỏi mọi thiết bị. Các bản ghi do tài khoản này tạo vẫn giữ nguyên nhưng không còn hiện tên người tạo. Nếu chỉ muốn chặn đăng nhập, hãy khoá tài khoản.`}
          successMessage="Đã xoá tài khoản"
          onConfirm={() => remove.mutateAsync(dialog.user.id)}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
