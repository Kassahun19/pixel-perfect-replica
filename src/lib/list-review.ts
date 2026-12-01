export const REVIEW_PAGE_SIZES = [5, 10, 25, 50, 100] as const;

export function reviewPage<T>(rows: readonly T[], page: number, pageSize: number) {
  const size = Math.max(1, Math.floor(pageSize) || 10);
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const safePage = Math.max(1, Math.min(Math.floor(page) || 1, pageCount));
  const start = (safePage - 1) * size;
  return {
    items: rows.slice(start, start + size),
    page: safePage,
    pageCount,
    total: rows.length,
    from: rows.length ? start + 1 : 0,
    to: Math.min(start + size, rows.length),
  };
}

export function filterReviewRows<T>(rows: readonly T[], search: string, text: (row: T) => string) {
  const query = search.trim().toLocaleLowerCase();
  return query ? rows.filter((row) => text(row).toLocaleLowerCase().includes(query)) : [...rows];
}