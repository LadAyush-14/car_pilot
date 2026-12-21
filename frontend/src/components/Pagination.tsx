interface PaginationProps {
  page: number;
  totalPages: number;
  total?: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
}

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  const safeTotal = Math.max(1, total);
  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  if (current > 3) pages.push('ellipsis');
  const start = Math.max(2, current - 1);
  const end = Math.min(safeTotal - 1, current + 1);
  for (let i = start; i <= end; i++) pages.push(i);
  if (current < safeTotal - 2) pages.push('ellipsis');
  pages.push(safeTotal);
  return pages;
}

export function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: PaginationProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const pageNumbers = getPageNumbers(page, safeTotalPages);
  const startIdx = total !== undefined && pageSize ? (total === 0 ? 0 : Math.min(total, (page - 1) * pageSize + 1)) : null;
  const endIdx = total !== undefined && pageSize ? Math.min(total, page * pageSize) : null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 w-full text-xs text-slate-600">
      <div className="tabular-nums">
        {total !== undefined && startIdx !== null && endIdx !== null ? (
          <span>
            Showing <span className="font-semibold text-slate-900">{startIdx}–{endIdx}</span> of{' '}
            <span className="font-semibold text-slate-900">{total}</span> records
          </span>
        ) : (
          <span>
            Page <span className="font-semibold text-slate-900">{page}</span> of{' '}
            <span className="font-semibold text-slate-900">{safeTotalPages}</span>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onPageSizeChange && pageSize && (
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Rows per page"
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700"
          >
            {[10, 20, 50, 100].map((sz) => (
              <option key={sz} value={sz}>
                {sz} / page
              </option>
            ))}
          </select>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-700 font-medium cursor-pointer"
          >
            Prev
          </button>

          {pageNumbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`el-${idx}`} className="px-1 text-slate-400">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                className={`px-2.5 py-1 rounded-md border text-xs font-medium tabular-nums cursor-pointer ${
                  item === page
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= safeTotalPages}
            className="px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-700 font-medium cursor-pointer"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
