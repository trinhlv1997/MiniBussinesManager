import { useEffect, useRef } from "react";

type InfiniteState = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
};

/**
 * Last `<li>` of a scrollable list: loads the next page once it scrolls into view.
 * Renders nothing when every page is loaded.
 */
export function LoadMoreRow({ hasNextPage, isFetchingNextPage, fetchNextPage }: InfiniteState) {
  const ref = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !hasNextPage || isFetchingNextPage) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void fetchNextPage();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (!hasNextPage) return null;
  return (
    <li ref={ref} aria-live="polite" className="px-2 py-2 text-center text-xs text-muted-foreground">
      {isFetchingNextPage ? "Đang tải thêm…" : " "}
    </li>
  );
}
