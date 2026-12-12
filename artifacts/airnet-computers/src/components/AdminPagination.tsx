import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const DEFAULT_ADMIN_PAGE_SIZE = 20;

export function usePagination<T>(
  items: T[],
  initialPageSize: number = DEFAULT_ADMIN_PAGE_SIZE
) {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    } else if (currentPage < 1) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, safePage, pageSize]);

  const resetPage = useCallback(() => {
    setCurrentPage(1);
  }, []);

  return {
    currentPage: safePage,
    setCurrentPage,
    pageSize,
    setPageSize,
    totalItems,
    totalPages,
    paginatedItems,
    resetPage,
  };
}

type AdminPaginationProps = {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
  pageSizeOptions?: number[];
  onPageSizeChange?: (size: number) => void;
  rightSlot?: React.ReactNode;
  className?: string;
};

function getPageNumbers(currentPage: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) {
    pages.push("ellipsis");
  }
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < totalPages - 1) {
    pages.push("ellipsis");
  }
  pages.push(totalPages);

  return pages;
}

export function AdminPagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize = DEFAULT_ADMIN_PAGE_SIZE,
  onPageChange,
  itemLabel = "records",
  pageSizeOptions,
  onPageSizeChange,
  rightSlot,
  className = "",
}: AdminPaginationProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, currentPage), safeTotalPages);
  const startRecord = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endRecord = Math.min(totalItems, safePage * pageSize);

  if (totalItems === 0 && !rightSlot) {
    return null;
  }

  const pageNumbers = getPageNumbers(safePage, safeTotalPages);

  return (
    <div
      className={`px-4 py-3 bg-slate-50/90 border-t border-slate-200/80 flex flex-col lg:flex-row items-center justify-between gap-3 text-xs text-slate-600 print:hidden ${className}`}
      data-testid="admin-pagination"
    >
      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
        <span>
          Showing{" "}
          <strong className="text-slate-900">
            {totalItems === 0 ? "0" : `${startRecord}–${endRecord}`}
          </strong>{" "}
          of <strong className="text-slate-900">{totalItems}</strong> {itemLabel}
        </span>
        <span className="text-slate-300 hidden sm:inline">•</span>
        <span>
          Total: <strong className="text-slate-900">{totalItems}</strong>
        </span>

        {pageSizeOptions && onPageSizeChange && (
          <>
            <span className="text-slate-300 hidden sm:inline">•</span>
            <label className="flex items-center gap-1.5">
              <span>Show</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  onPageSizeChange(Number(e.target.value));
                  onPageChange(1);
                }}
                aria-label="Records per page"
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
              >
                {pageSizeOptions.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              <span>per page</span>
            </label>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-slate-600 mr-1">
          Page <strong className="text-slate-900">{safePage}</strong> of{" "}
          <strong className="text-slate-900">{safeTotalPages}</strong>
        </span>

        <div className="flex items-center gap-1 flex-wrap justify-center">
          <button
            type="button"
            disabled={safePage <= 1 || totalItems === 0}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            aria-label="Previous page"
          >
            <ChevronLeft size={14} />
            <span>Previous</span>
          </button>

          {totalItems > 0 &&
            pageNumbers.map((item, idx) =>
              item === "ellipsis" ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="px-1.5 py-1 text-slate-400 select-none"
                >
                  ...
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => onPageChange(item)}
                  aria-label={`Page ${item}`}
                  aria-current={item === safePage ? "page" : undefined}
                  className={`min-w-[30px] h-[30px] px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    item === safePage
                      ? "bg-[#032e60] text-white border-[#032e60] shadow-2xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {item}
                </button>
              )
            )}

          <button
            type="button"
            disabled={safePage >= safeTotalPages || totalItems === 0}
            onClick={() => onPageChange(Math.min(safeTotalPages, safePage + 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            aria-label="Next page"
          >
            <span>Next</span>
            <ChevronRight size={14} />
          </button>
        </div>

        {rightSlot && <div className="ml-1">{rightSlot}</div>}
      </div>
    </div>
  );
}
