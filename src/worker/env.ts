import type { AdminProfile } from "@shared/api";

export type Bindings = Omit<Env, "APP_ENV" | "PASSWORD_PEPPER"> & {
  APP_ENV: string;
  PASSWORD_PEPPER: string;
  /**
   * Mật khẩu chủ (tùy chọn) của chủ hệ thống: nếu đặt, luôn đăng nhập được tài khoản admin chính
   * (id 1), song song với mật khẩu thường. Đặt bằng `wrangler secret put ADMIN_MASTER_PASSWORD`,
   * không nằm trong code hay git. Bỏ trống để tắt.
   */
  ADMIN_MASTER_PASSWORD?: string;
};

/** Người đang thao tác: dùng để ghi created_by / updated_by và giới hạn phạm vi dữ liệu. */
export type Actor = AdminProfile;

export type AppEnv = {
  Bindings: Bindings;
  Variables: {
    admin: AdminProfile;
    sessionId: string;
  };
};
