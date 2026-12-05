import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, AlertCircle } from 'lucide-react';
import { Button } from './Button';

export function DataTable({
  columns,
  rows = [],
  rowKey = (row) => row.id,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'No records found',
  emptyDescription = 'No database records match your current criteria.',
  searchable = true,
  searchPlaceholder = 'Search...',
  searchFields = [],
  pageSize = 10,
  filters = null,
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => {
      if (searchFields.length === 0) {
        return JSON.stringify(row).toLowerCase().includes(q);
      }
      return searchFields.some((field) => {
        const val = typeof field === 'function' ? field(row) : row[field];
        return String(val ?? '')
          .toLowerCase()
          .includes(q);
      });
    });
  }, [rows, query, searchFields]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage, pageSize]);

  return (
    <div className="space-y-4">
      {(searchable || filters) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {searchable && (
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-taupe"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                className="h-10 w-full rounded-sm border border-sand bg-white pl-9 pr-3 text-sm text-ink placeholder:text-taupe focus:border-espresso focus:outline-none"
              />
            </div>
          )}
          {filters && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
        </div>
      )}

      {error ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-md border border-semantic-error/30 bg-white p-8 text-center space-y-3"
        >
          <AlertCircle className="h-6 w-6 text-semantic-error" />
          <p className="text-sm font-medium text-ink">{error}</p>
          {onRetry && (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      ) : loading ? (
        <div className="rounded-md border border-champagne bg-white p-6 space-y-3" aria-busy="true">
          <div className="h-5 w-1/3 animate-pulse rounded bg-ivory-secondary" />
          <div className="h-10 w-full animate-pulse rounded bg-ivory-secondary" />
          <div className="h-10 w-full animate-pulse rounded bg-ivory-secondary" />
          <div className="h-10 w-full animate-pulse rounded bg-ivory-secondary" />
        </div>
      ) : pagedRows.length === 0 ? (
        <div className="rounded-md border border-dashed border-sand bg-white p-10 text-center space-y-1">
          <p className="font-serif text-xl font-medium text-ink">{emptyTitle}</p>
          <p className="text-sm text-ink-muted">{emptyDescription}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-champagne bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-champagne bg-ivory-secondary/80 text-xs font-semibold uppercase tracking-wider text-taupe">
                {columns.map((col) => (
                  <th key={col.key} className={`px-4 py-3 whitespace-nowrap ${col.className ?? ''}`}>
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-champagne/70">
              {pagedRows.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-ivory/70 transition-colors">
                  {columns.map((col) => (
                    <td key={col.key} className={`px-4 py-3 align-middle ${col.className ?? ''}`}>
                      {col.render ? col.render(row) : row[col.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && filteredRows.length > pageSize && (
        <div className="flex items-center justify-between text-xs text-ink-muted pt-1">
          <span>
            Showing {(safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredRows.length)} of {filteredRows.length}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="tabular-nums font-medium text-ink">
              {safePage} / {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
