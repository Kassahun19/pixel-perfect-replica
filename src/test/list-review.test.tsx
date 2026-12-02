import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { filterReviewRows, reviewPage } from "@/lib/list-review";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReviewList } from "@/components/ui/review-list";
import { Button } from "@/components/ui/button";

const records = Array.from({ length: 26 }, (_, index) => ({ id: index + 1, name: `Learner ${index + 1}` }));

describe("list review", () => {
  it("returns the selected rows and accurate total", () => {
    const page = reviewPage(records, 2, 10);
    expect(page.items.map((row) => row.id)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    expect([page.total, page.from, page.to, page.pageCount]).toEqual([26, 11, 20, 3]);
  });
  it("clamps a page after filtering or removing records", () => {
    const filtered = filterReviewRows(records, "LEARNER 26", (row) => row.name);
    expect(reviewPage(filtered, 3, 10).items.map((row) => row.id)).toEqual([26]);
    expect(reviewPage([], 5, 10)).toMatchObject({ page: 1, total: 0, from: 0, to: 0 });
  });
  it("changes pages and row limits without losing record actions", () => {
    render(<Table><TableHeader><TableRow><TableHead>Learner</TableHead></TableRow></TableHeader><TableBody>{records.map((row) => <TableRow key={row.id}><TableCell>{row.name}</TableCell></TableRow>)}</TableBody></Table>);
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(11);
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(within(table).getByText("Learner 11")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Rows per page" }), { target: { value: "25" } });
    expect(within(table).getAllByRole("row")).toHaveLength(26);
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter table rows" }), { target: { value: "Learner 26" } });
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(within(table).getByText("Learner 26")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });
  it("preserves item actions across card-list pagination and filtering", () => {
    const edit = vi.fn();
    render(<ReviewList>{records.map((row) => <article key={row.id}><h3>{row.name}</h3><Button onClick={() => edit(row.id)}>Edit {row.id}</Button></article>)}</ReviewList>);
    fireEvent.click(screen.getByRole("button", { name: "Last page" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit 26" }));
    expect(edit).toHaveBeenCalledWith(26);
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter list items" }), { target: { value: "Learner 1" } });
    expect(screen.getByRole("button", { name: "Edit 1" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit 26" })).not.toBeInTheDocument();
  });
});