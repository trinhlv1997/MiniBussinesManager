import { lazy, Suspense } from "react";
import { Navigate, createBrowserRouter, useRouteError } from "react-router";
import { BASE_PATH } from "@shared/base-path";
import { isFeatureModule, type Module } from "@shared/permissions";
import { ErrorState, PageSkeleton } from "@/components/common/states";
import { AppLayout } from "@/components/layout/app-layout";
import { useCan } from "@/features/auth/use-auth";
import { useSettings } from "@/features/settings/use-settings";
import { homePathFor } from "./navigation";

const LoginPage = lazy(() => import("@/pages/login-page"));
const DashboardPage = lazy(() => import("@/pages/dashboard-page"));
const MyDashboardPage = lazy(() => import("@/pages/my-dashboard-page"));
const EmployeesPage = lazy(() => import("@/pages/employees-page"));
const CustomersPage = lazy(() => import("@/pages/customers-page"));
const ProductsPage = lazy(() => import("@/pages/products-page"));
const PackagingPage = lazy(() => import("@/pages/packaging-page"));
const PricingPage = lazy(() => import("@/pages/pricing-page"));
const CashbookPage = lazy(() => import("@/pages/cashbook-page"));
const InventoryPage = lazy(() => import("@/pages/inventory-page"));
const ReportsPage = lazy(() => import("@/pages/reports-page"));
const SettingsPage = lazy(() => import("@/pages/settings-page"));
const NotFoundPage = lazy(() => import("@/pages/not-found-page"));
const AccountPage = lazy(() => import("@/pages/account-page"));
const UsersPage = lazy(() => import("@/pages/users-page"));
const AuditPage = lazy(() => import("@/pages/audit-page"));
const GuidePage = lazy(() => import("@/pages/guide-page"));
const TasksPage = lazy(() => import("@/pages/tasks-page"));
const RetroPage = lazy(() => import("@/pages/retro-page"));
const LeadsPage = lazy(() => import("@/pages/leads-page"));
const StrategyPage = lazy(() => import("@/pages/strategy-page"));
const TeamsPage = lazy(() => import("@/pages/teams-page"));
const AttendancePage = lazy(() => import("@/pages/attendance-page"));

/** Trang không thuộc quyền của vai trò thì chuyển về trang đầu tiên được phép (server vẫn tự chặn API). */
function Guard({ module, children }: { module: Module; children: React.ReactNode }) {
  const can = useCan();
  const settings = useSettings();
  // Chức năng bật / tắt trong Cài đặt: chờ đọc Cài đặt xong mới quyết định, tránh bị đẩy về trang chủ khi tải lại.
  if (isFeatureModule(module) && settings.isPending) return <PageSkeleton />;
  return can(module) ? children : <Navigate to={homePathFor(can)} replace />;
}

function RouteError() {
  const error = useRouteError();
  console.error(error);
  return (
    <ErrorState
      title="Trang gặp lỗi"
      description="Vui lòng tải lại trang và thử lại."
      onRetry={() => window.location.reload()}
    />
  );
}

export const router = createBrowserRouter([
  {
    path: "/dang-nhap",
    errorElement: <RouteError />,
    element: (
      <Suspense fallback={<PageSkeleton />}>
        <LoginPage />
      </Suspense>
    ),
  },
  {
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { path: "/", element: <Guard module="dashboard"><DashboardPage /></Guard> },
      { path: "/cua-toi", element: <MyDashboardPage /> },
      { path: "/cong-viec", element: <Guard module="tasks"><TasksPage /></Guard> },
      { path: "/retro", element: <Guard module="retro"><RetroPage /></Guard> },
      { path: "/cham-cong", element: <Guard module="attendance"><AttendancePage /></Guard> },
      { path: "/nhom", element: <Guard module="teams"><TeamsPage /></Guard> },
      { path: "/nhan-vien", element: <Guard module="employees"><EmployeesPage /></Guard> },
      { path: "/khach-hang", element: <Guard module="customers"><CustomersPage /></Guard> },
      { path: "/chien-luoc", element: <Guard module="strategy"><StrategyPage /></Guard> },
      { path: "/khach-tiem-nang", element: <Guard module="leads"><LeadsPage /></Guard> },
      { path: "/san-pham", element: <Guard module="products"><ProductsPage /></Guard> },
      { path: "/bao-bi", element: <Guard module="packaging"><PackagingPage /></Guard> },
      { path: "/bang-gia", element: <Guard module="pricing"><PricingPage /></Guard> },
      { path: "/kho", element: <Guard module="inventory"><InventoryPage /></Guard> },
      { path: "/bao-cao", element: <Guard module="reports"><ReportsPage /></Guard> },
      { path: "/thu-chi", element: <Guard module="cashbook"><CashbookPage /></Guard> },
      { path: "/nguoi-dung", element: <Guard module="users"><UsersPage /></Guard> },
      { path: "/nhat-ky", element: <Guard module="audit"><AuditPage /></Guard> },
      { path: "/cai-dat", element: <Guard module="settings"><SettingsPage /></Guard> },
      { path: "/huong-dan", element: <GuidePage /> },
      { path: "/tai-khoan", element: <AccountPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
], { basename: BASE_PATH });
