import { useMemo, useState } from "react";
export function usePagination(items = [], pageSize = 10) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages);
  const data = useMemo(
    () => items.slice((current - 1) * pageSize, current * pageSize),
    [items, current, pageSize]
  );
  return { data, page: current, pages, setPage, hasNext: current < pages, hasPrevious: current > 1 };
}
