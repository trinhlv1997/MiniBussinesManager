import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { IconChip, type StatTone } from "@/components/common/status";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Thẻ danh sách ngắn trên các trang Tổng quan, kèm liên kết "Xem tất cả". */
export function ListCard({
  title,
  icon,
  tone,
  to,
  empty,
  loading,
  children,
}: {
  title: string;
  icon: LucideIcon;
  tone: StatTone;
  to: string;
  empty: string;
  loading: boolean;
  children: ReactNode[] | undefined;
}) {
  return (
    <Card className="min-w-0 gap-3">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-base">
          <IconChip icon={icon} tone={tone} />
          {title}
        </CardTitle>
        <Link to={to} className="text-sm text-primary hover:underline">Xem tất cả</Link>
      </CardHeader>
      <CardContent>
        {loading && <Skeleton className="h-32 w-full" />}
        {children?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>}
        {children && children.length > 0 && <ul className="divide-y">{children}</ul>}
      </CardContent>
    </Card>
  );
}

export const ListRow = ({ title, subtitle, end }: { title: string; subtitle: string; end: ReactNode }) => (
  <li className="flex items-center justify-between gap-3 py-2 text-sm">
    <div className="min-w-0">
      <p className="truncate">{title}</p>
      <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
    </div>
    <span className="shrink-0 text-right tabular-nums">{end}</span>
  </li>
);
