import { Pagination } from "@the-office/ui";
import type { ReactNode } from "react";
import { pageCountOf } from "./archive-words.ts";

/**
 * The pager under a table of `total` records, `pageSize` to a page: shown from a second page on,
 * with a page past the last standing for the last.
 */
export function PageBar({
  page,
  total,
  pageSize,
  onPageChange,
}: {
  readonly page: number;
  readonly total: number;
  readonly pageSize: number;
  readonly onPageChange: (page: number) => void;
}): ReactNode {
  const pageCount = pageCountOf(total, pageSize);
  if (pageCount <= 1) return null;
  return (
    <Pagination
      page={Math.min(page, pageCount)}
      pageCount={pageCount}
      total={total}
      pageSize={pageSize}
      onPageChange={onPageChange}
    />
  );
}
