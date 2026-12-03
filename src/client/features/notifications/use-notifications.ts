import { useQuery } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import type { AppNotification } from "@shared/types";
import { useSession } from "@/features/auth/use-auth";
import { apiRequest } from "@/lib/api";

export const NOTIFICATIONS_KEY = ["notifications"] as const;

/** Thông báo do server tính theo vai trò. Làm mới mỗi 5 phút và khi quay lại tab. */
export function useNotifications() {
  const { data: me } = useSession();
  return useQuery({
    queryKey: [...NOTIFICATIONS_KEY, me?.id],
    queryFn: () => apiRequest<AppNotification[]>("/notifications"),
    enabled: Boolean(me),
    staleTime: 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });
}

/*
 * "Đã đọc" lưu ở trình duyệt (localStorage) theo từng tài khoản, không ghi DB.
 * Chỉ đánh dấu khi bấm vào thông báo hoặc "Đánh dấu tất cả đã đọc"; mở chuông / đóng popup KHÔNG đánh dấu,
 * để không bỏ sót. Thông báo đọc rồi mà số lượng thay đổi thì thành chưa đọc lại.
 */
const signatureOf = (item: AppNotification) => `${item.id}:${item.count}`;
const readKey = (userId: number) => `notifications-read:${userId}`;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function readStored(userId: number | undefined): string {
  if (!userId) return "";
  try {
    return localStorage.getItem(readKey(userId)) ?? "";
  } catch {
    return "";
  }
}

export function useReadNotifications(items: AppNotification[] | undefined) {
  const { data: me } = useSession();
  const stored = useSyncExternalStore(subscribe, () => readStored(me?.id));
  const readSet = new Set(stored ? stored.split("|") : []);
  const isRead = (item: AppNotification) => readSet.has(signatureOf(item));
  const unread = (items ?? []).filter((item) => !isRead(item));

  const save = useCallback(
    (read: (item: AppNotification) => boolean) => {
      if (!me || !items) return;
      // Chỉ giữ chữ ký của thông báo hiện có, để dữ liệu lưu không phình ra theo thời gian.
      const keep = items.filter(read).map(signatureOf);
      try {
        localStorage.setItem(readKey(me.id), keep.join("|"));
      } catch {
        // Trình duyệt chặn lưu trữ: chuông vẫn hiện số, không ảnh hưởng chức năng.
      }
      emit();
    },
    [me, items],
  );

  const markRead = (target: AppNotification) =>
    save((item) => item.id === target.id || readSet.has(signatureOf(item)));
  const markAllRead = () => save(() => true);

  return { isRead, unread, markRead, markAllRead };
}

/*
 * Popup sau đăng nhập: trang đăng nhập đặt cờ trong sessionStorage, layout đọc cờ một lần rồi xoá.
 * Tải lại trang không hiện lại popup; đăng nhập lần sau thì hiện.
 */
const LOGIN_FLAG = "notifications-after-login";

export function flagLoginNotifications() {
  try {
    sessionStorage.setItem(LOGIN_FLAG, "1");
  } catch {
    // Không lưu được thì bỏ qua popup, vẫn còn chuông trên header.
  }
}

export function takeLoginNotificationsFlag(): boolean {
  try {
    const flagged = sessionStorage.getItem(LOGIN_FLAG) === "1";
    sessionStorage.removeItem(LOGIN_FLAG);
    return flagged;
  } catch {
    return false;
  }
}
