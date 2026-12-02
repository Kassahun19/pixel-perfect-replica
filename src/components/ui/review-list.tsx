import { Children, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { ListPagination } from "@/components/ui/list-pagination";
import { reviewRowText } from "@/components/ui/review-text";
import { filterReviewRows, reviewPage } from "@/lib/list-review";

export function ReviewList({ children, className }: { children: ReactNode; className?: string }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const records = Children.toArray(children);
  const filtered = filterReviewRows(records, search, reviewRowText);
  const paged = reviewPage(filtered, page, pageSize);
  return (
    <div className="w-full min-w-0">
      <div className="mb-3 flex justify-end"><Input type="search" aria-label="Filter list items" placeholder="Filter items…" className="max-w-xs" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></div>
      <div className={className}>{paged.items}</div>
      {!paged.total && <p className="py-6 text-center text-sm text-muted-foreground">No matching records.</p>}
      <ListPagination page={paged.page} pageCount={paged.pageCount} onPage={setPage} pageSize={pageSize} onPageSize={setPageSize} total={paged.total} />
    </div>
  );
}