import {
  BookOpen,
  Boxes,
  CalendarCheck,
  Gauge,
  ClipboardList,
  Compass,
  Megaphone,
  ChartColumn,
  History,
  LayoutDashboard,
  Package,
  PackageOpen,
  Settings,
  Tags,
  UserCog,
  UserRound,
  Users,
  MessagesSquare,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Module } from "@shared/permissions";

export type NavigationItem = {
  path: string;
  label: string;
  icon: LucideIcon;
  description: string;
  /** Chức năng cần quyền (shared/permissions.ts); không có = ai đăng nhập cũng vào được. */
  module?: Module;
  /** Không hiện trên menu bên trái (vẫn vào được bằng đường dẫn). */
  hidden?: boolean;
};

export const NAVIGATION: NavigationItem[] = [
  {
    path: "/",
    label: "Tổng quan",
    module: "dashboard",
    icon: LayoutDashboard,
    description: "Tình hình thiết bị điện, đồ điện tử, tồn kho và khách hàng của công ty.",
  },
  {
    path: "/cua-toi",
    label: "Tổng quan của tôi",
    icon: Gauge,
    description: "Công việc, khách hàng, khách tiềm năng, phiếu xuất và doanh số của riêng bạn.",
  },
  {
    path: "/cong-viec",
    label: "Công việc",
    module: "tasks",
    icon: ClipboardList,
    description: "Giao việc, theo dõi tiến độ trên bảng Kanban.",
  },
  {
    path: "/retro",
    label: "Retro công việc",
    module: "retro",
    icon: MessagesSquare,
    description: "Retro theo kỳ: khúc mắc, đang đạt được, hướng tới; chữ to, dễ đọc.",
  },
  {
    path: "/cham-cong",
    label: "Chấm công",
    module: "attendance",
    icon: CalendarCheck,
    description: "Chấm công Vào / Ra hằng ngày và bảng công theo tháng.",
  },
  {
    path: "/chien-luoc",
    label: "Chiến lược",
    module: "strategy",
    icon: Compass,
    description: "Chiến lược kinh doanh: mục tiêu, KPI và kế hoạch hành động theo từng mảng.",
  },
  {
    path: "/nhan-vien",
    label: "Nhân viên",
    module: "employees",
    icon: Users,
    description: "Quản lý hồ sơ và trạng thái làm việc của nhân viên.",
  },
  {
    path: "/khach-hang",
    label: "Khách hàng",
    module: "customers",
    icon: UserRound,
    description: "Quản lý thông tin và ghi chú khách hàng.",
  },
  {
    path: "/khach-tiem-nang",
    label: "Khách tiềm năng",
    module: "leads",
    icon: Megaphone,
    description: "Khách từ quảng cáo đang chăm sóc, thêm vào danh sách khách hàng khi chốt được.",
  },
  {
    path: "/san-pham",
    label: "Sản phẩm",
    module: "products",
    icon: Package,
    description: "Quản lý thiết bị điện, đồ điện tử, thương hiệu, bảo hành và giá bán.",
  },
  {
    path: "/bao-bi",
    label: "Bao bì",
    module: "packaging",
    icon: PackageOpen,
    description: "Thùng, hộp, tem… đóng gói sản phẩm: tồn kho bao bì, nhập / xuất dùng và định mức theo sản phẩm.",
  },
  {
    path: "/bang-gia",
    label: "Bảng giá & Chiết khấu",
    module: "pricing",
    icon: Tags,
    description: "Giá niêm yết, đại lý, NPP; giá vốn, lợi nhuận, chiết khấu NPP theo giá trị đơn và tính báo giá.",
  },
  {
    path: "/kho",
    label: "Quản lý kho",
    module: "inventory",
    icon: Boxes,
    description: "Nhập kho, xuất kho, điều chỉnh và theo dõi tồn kho.",
  },
  {
    path: "/bao-cao",
    label: "Báo cáo",
    module: "reports",
    icon: ChartColumn,
    description: "Thống kê nhân sự, khách hàng, sản phẩm và kho hàng.",
  },
  {
    path: "/thu-chi",
    label: "Thu - Chi",
    module: "cashbook",
    icon: Wallet,
    description: "Sổ thu chi nội bộ: tiền điện, nước, mạng, thuê mặt bằng… (chỉ Admin).",
  },
  {
    path: "/nguoi-dung",
    label: "Người dùng",
    module: "users",
    icon: UserCog,
    description: "Tài khoản đăng nhập, vai trò và nhân viên gắn với từng tài khoản.",
  },
  {
    path: "/nhom",
    label: "Nhóm",
    module: "teams",
    icon: UsersRound,
    description: "Nhóm làm việc, trưởng nhóm và thành viên.",
  },
  {
    path: "/nhat-ky",
    label: "Nhật ký hoạt động",
    module: "audit",
    icon: History,
    description: "Ai đã làm gì, lúc nào trên hệ thống.",
  },
  {
    path: "/cai-dat",
    label: "Cài đặt",
    module: "settings",
    icon: Settings,
    description: "Thông tin công ty và hệ thống.",
  },
  {
    path: "/huong-dan",
    label: "Hướng dẫn sử dụng",
    icon: BookOpen,
    description: "Cách dùng từng chức năng của hệ thống.",
  },
  {
    path: "/tai-khoan",
    label: "Tài khoản của tôi",
    icon: UserRound,
    description: "Thông tin đăng nhập và đổi mật khẩu.",
    hidden: true,
  },
];

/** `can` là useCan(): quyền theo vai trò và chức năng đang bật trong Cài đặt. */
type Can = (module: Module) => boolean;

export const visibleNavigation = (can: Can) =>
  NAVIGATION.filter((item) => !item.hidden && (!item.module || can(item.module)));

/** Trang đầu tiên vai trò được vào (Quản lý / Nhân viên không có Tổng quan công ty nên vào Tổng quan của tôi). */
export const homePathFor = (can: Can) => visibleNavigation(can)[0]?.path ?? "/tai-khoan";

export function findNavigationItem(pathname: string): NavigationItem | undefined {
  return NAVIGATION.find((item) =>
    item.path === "/" ? pathname === "/" : pathname === item.path || pathname.startsWith(`${item.path}/`),
  );
}
