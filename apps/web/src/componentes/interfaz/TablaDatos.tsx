import React, { useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import clsx from 'clsx';

interface DataTableProps<TData> {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  pageSize?: number;
  emptyMessage?: string;
  loading?: boolean;
  onRowClick?: (row: TData) => void;
}

export function DataTable<TData>({
  data,
  columns,
  pageSize = 14,
  emptyMessage = 'Sin registros para mostrar.',
  loading = false,
  onRowClick,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: { pageSize },
    },
  });

  return (
    <div className="sm-card !rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="bg-[#F9FAFB] text-[#6B7280] border-b border-[#E5E7EB]"
              >
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      aria-sort={
                        canSort
                          ? sorted === 'asc'
                            ? 'ascending'
                            : sorted === 'desc'
                              ? 'descending'
                              : 'none'
                          : undefined
                      }
                      className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.04em] whitespace-nowrap select-none"
                    >
                      {canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1.5 cursor-pointer hover:text-[#111827] transition-colors rounded"
                        >
                          {header.isPlaceholder
                            ? null
                            : flexRender(
                                header.column.columnDef.header,
                                header.getContext()
                              )}
                          <ArrowUpDown
                            className={clsx(
                              'w-3 h-3 transition-opacity',
                              sorted ? 'opacity-100 text-[#DC141A]' : 'opacity-40'
                            )}
                            aria-hidden="true"
                          />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          {header.isPlaceholder
                            ? null
                            : flexRender(
                                header.column.columnDef.header,
                                header.getContext()
                              )}
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-[#EFECE5] text-sm">
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`}>
                  {columns.map((__, cIdx) => (
                    <td key={cIdx} className="px-4 py-3.5">
                      <div className="h-4 w-28 max-w-full rounded bg-[#EAE6DD] animate-pulse" />
                      {cIdx === 0 || cIdx === 3 ? (
                        <div className="h-3 w-20 rounded bg-[#F2EFE9] animate-pulse mt-1.5" />
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-14 text-center text-sm text-[#6B7280]"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onRowClick(row.original);
                          }
                        }
                      : undefined
                  }
                  className={clsx(
                    'group transition-colors hover:bg-[#F9FAFB]',
                    onRowClick &&
                      'cursor-pointer focus-visible:outline-none focus-visible:bg-[#F9FAFB] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#DC141A]'
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3.5 align-middle">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && data.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#F9FAFB] border-t border-[#E5E7EB] text-xs text-[#6B7280] tabular-nums">
          <span>
            Página{' '}
            <strong className="font-semibold text-[#111827]">
              {table.getState().pagination.pageIndex + 1}
            </strong>{' '}
            de <strong className="font-semibold text-[#111827]">{table.getPageCount()}</strong> ·{' '}
            {data.length} {data.length === 1 ? 'registro' : 'registros'}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              aria-label="Página anterior"
              className="px-3 py-1.5 rounded-lg border border-[#D1D5DB] bg-white text-[#374151] font-medium hover:border-[#111827] hover:text-[#111827] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" /> Anterior
            </button>
            <button
              type="button"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              aria-label="Página siguiente"
              className="px-3 py-1.5 rounded-lg border border-[#D1D5DB] bg-white text-[#374151] font-medium hover:border-[#111827] hover:text-[#111827] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1 transition-colors"
            >
              Siguiente <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
