import { Bell, CheckCheck, CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { formatNumber } from "@shared/format";
import type { AppNotification, NotificationTone } from "@shared/types";
import { IconChip } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/features/auth/use-auth";
import { cn } from "@/lib/utils";
import { takeLoginNotificationsFlag, useNotifications, useReadNotifications } from "./use-notifications";

const TONE_ICONS: Record<NotificationTone, LucideIcon> = {
  danger: CircleAlert,
  warning: TriangleAlert,
  info: Info,
};

type ReadState = ReturnType<typeof useReadNotifications>;

function NotificationList({
  items,
  read,
  onNavigate,
}: {
  items: AppNotification[];
  read: ReadState;
  onNavigate: () => void;
}) {
  return (
    <ul className="divide-y">
      {items.map((item) => {
        const unread = !read.isRead(item);
        return (
          <li key={item.id}>
            <Link
              to={item.to}
              onClick={() => {
                read.markRead(item);
                onNavigate();
              }}
              className={cn(
                "flex items-start gap-3 rounded-md px-2 py-2.5 outline-none hover:bg-muted focus-visible:bg-muted",
                unread && "bg-accent/60",
              )}
            >
              <IconChip icon={TONE_ICONS[item.tone]} tone={item.tone} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn(unread ? "font-semibold" : "font-normal text-muted-foreground")}>{item.title}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatNumber(item.count)}</span>
                </span>
                <span className="block text-xs text-muted-foreground">
                  {unread && <span className="sr-only">Chưa đọc. </span>}
                  {item.description}
                </span>
              </span>
              <span
                aria-hidden
                className={cn("mt-1.5 size-2 shrink-0 rounded-full", unread ? "bg-primary" : "bg-transparent")}
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function MarkAllReadButton({ read }: { read: ReadState }) {
  if (read.unread.length === 0) return null;
  return (
    <Button variant="ghost" size="sm" onClick={read.markAllRead}>
      <CheckCheck aria-hidden />
      Đánh dấu tất cả đã đọc
    </Button>
  );
}

/** Chuông trên header: số thông báo chưa đọc, bấm để xem danh sách. */
export function NotificationBell() {
  const { data: items, isPending, isError, refetch } = useNotifications();
  const read = useReadNotifications(items);
  const [open, setOpen] = useState(false);
  const count = read.unread.length;
  const label = count > 0 ? `Thông báo, ${count} chưa đọc` : "Thông báo";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={label} title={label}>
          <Bell aria-hidden />
          {count > 0 && (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white">
              {count > 9 ? "9+" : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-2">
        <div className="flex min-h-8 items-center justify-between gap-2 pl-2">
          <p className="text-sm font-semibold">Thông báo</p>
          <MarkAllReadButton read={read} />
        </div>
        {isPending && <Skeleton className="h-24 w-full" />}
        {isError && (
          <p className="px-2 py-4 text-center text-sm text-muted-foreground">
            Không tải được thông báo.{" "}
            <button type="button" className="text-primary hover:underline" onClick={() => refetch()}>
              Thử lại
            </button>
          </p>
        )}
        {items?.length === 0 && (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">Không có việc gì cần bạn chú ý.</p>
        )}
        {items && items.length > 0 && <NotificationList items={items} read={read} onNavigate={() => setOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
}

/** Popup ngay sau khi đăng nhập, chỉ hiện khi có thông báo. */
export function LoginNotificationsDialog() {
  const { data: me } = useSession();
  const { data: items } = useNotifications();
  const read = useReadNotifications(items);
  // Đọc cờ đúng một lần khi layout mở ra; đóng popup thì không hiện lại đến lần đăng nhập sau.
  const [pending, setPending] = useState(takeLoginNotificationsFlag);
  // Lần tải đầu không có gì thì bỏ cờ luôn, để lần làm mới sau không bật popup giữa phiên.
  if (pending && items?.length === 0) setPending(false);
  const open = pending && Boolean(items && items.length > 0);
  // Đóng popup không đánh dấu đã đọc: mục chưa bấm vẫn còn trên chuông.
  const close = () => setPending(false);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Xin chào{me ? `, ${me.displayName}` : ""}</DialogTitle>
          <DialogDescription>Những việc cần bạn chú ý hôm nay. Bấm vào từng mục để xem chi tiết.</DialogDescription>
        </DialogHeader>
        {items && <NotificationList items={items} read={read} onNavigate={close} />}
        <DialogFooter className="gap-2 sm:justify-between">
          <MarkAllReadButton read={read} />
          <Button onClick={close}>Để sau</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
