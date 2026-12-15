import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";

export type ParamChanges = Record<string, string | number | undefined>;

/** Keeps list state in the URL, so filters survive reloads and can be shared. */
export function useListParams() {
  const [searchParams, setSearchParams] = useSearchParams();

  const update = useCallback(
    (changes: ParamChanges, options: { keepPage?: boolean } = {}) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (!options.keepPage) next.delete("page");
          for (const [key, value] of Object.entries(changes)) {
            if (value === undefined || value === "") next.delete(key);
            else next.set(key, String(value));
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const values = useMemo(() => Object.fromEntries(searchParams), [searchParams]);
  return { values, get: (key: string) => searchParams.get(key) ?? "", update };
}

/**
 * Tham số riêng cho một bảng khi trang có nhiều bảng (vd Thu và Chi): trang, sắp xếp… lưu trên URL
 * với tiền tố (`in.page`, `ex.sort`) để hai bảng không giẫm lên nhau. Cùng dạng với useListParams.
 */
export function useScopedListParams(prefix: string): ReturnType<typeof useListParams> {
  const base = useListParams();
  const values = Object.fromEntries(
    Object.entries(base.values)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key.slice(prefix.length), value]),
  );
  return {
    values,
    get: (key: string) => base.get(prefix + key),
    update: (changes: ParamChanges, options: { keepPage?: boolean } = {}) =>
      base.update(
        {
          ...(options.keepPage ? {} : { [`${prefix}page`]: undefined }),
          ...Object.fromEntries(Object.entries(changes).map(([key, value]) => [prefix + key, value])),
        },
        { keepPage: true },
      ),
  };
}
