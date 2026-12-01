import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { REVIEW_PAGE_SIZES } from "@/lib/list-review";

export type ListPaginationProps = {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  pageSize?: number;
  onPageSize?: (size: number) => void;
  total?: number;
};

export function ListPagination({ page, pageCount, onPage, pageSize, onPageSize, total }: ListPaginationProps) {
  const safePage = Math.max(1, Math.min(page, pageCount));
  const from = total && pageSize ? (safePage - 1) * pageSize + 1 : 0;
  const to = total !== undefined && pageSize ? Math.min(safePage * pageSize, total) : 0;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        {onPageSize && pageSize && (
          <label className="flex items-center gap-2 text-muted-foreground">
            Rows per page
            <select aria-label="Rows per page" value={pageSize} onChange={(event) => { onPageSize(Number(event.target.value)); onPage(1); }} className="h-9 rounded-md border border-input bg-background px-2 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {[...new Set([...REVIEW_PAGE_SIZES, pageSize])].sort((a, b) => a - b).map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
        )}
        {total !== undefined && <span className="text-muted-foreground tabular-nums">{from}–{to} of {total}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="outline" size="icon" aria-label="First page" title="First page" disabled={safePage <= 1} onClick={() => onPage(1)}><ChevronsLeft /></Button>
        <Button type="button" variant="outline" size="icon" aria-label="Previous page" title="Previous page" disabled={safePage <= 1} onClick={() => onPage(safePage - 1)}><ChevronLeft /></Button>
        <span className="px-2 text-muted-foreground tabular-nums">Page {safePage} of {Math.max(1, pageCount)}</span>
        <Button type="button" variant="outline" size="icon" aria-label="Next page" title="Next page" disabled={safePage >= pageCount} onClick={() => onPage(safePage + 1)}><ChevronRight /></Button>
        <Button type="button" variant="outline" size="icon" aria-label="Last page" title="Last page" disabled={safePage >= pageCount} onClick={() => onPage(pageCount)}><ChevronsRight /></Button>
      </div>
    </div>
  );
}