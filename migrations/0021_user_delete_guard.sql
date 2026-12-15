-- Tài khoản giờ xoá được (trừ Admin, chặn ở service). Hai trường hợp không xoá được thì báo lỗi có tên
-- thay vì lỗi FK chung; khi đó hãy khoá tài khoản.
-- 1. Tài khoản đã lập / sửa / xác nhận phiếu kho không còn ở nháp: FK SET NULL sẽ phải sửa phiếu đã khoá
--    (trg_tx_locked_update chặn), và sổ kho cần giữ người thao tác.
-- 2. Tài khoản đang là người nhận công việc (tasks.assignee_id là RESTRICT).
-- Admin cũng bị chặn ở đây để dù gọi thẳng DB vẫn không mất quản trị viên.
CREATE TRIGGER trg_admin_users_delete_guard
BEFORE DELETE ON admin_users
BEGIN
  SELECT RAISE(ABORT, 'USER_IS_ADMIN') WHERE OLD.user_role = 'admin';
  SELECT RAISE(ABORT, 'USER_HAS_INVENTORY_HISTORY')
  WHERE EXISTS (
    SELECT 1 FROM inventory_transactions
    WHERE status <> 'draft' AND (created_by = OLD.id OR updated_by = OLD.id OR confirmed_by = OLD.id)
  );
  SELECT RAISE(ABORT, 'USER_HAS_TASKS') WHERE EXISTS (SELECT 1 FROM tasks WHERE assignee_id = OLD.id);
END;
