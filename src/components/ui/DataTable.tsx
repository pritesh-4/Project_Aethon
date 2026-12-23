import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';

import type { Sort, Sortable } from '@/lib/sort.ts';
import { cn } from '@/lib/utils.ts';

export interface Column<T> extends Sortable<T> {
  label: string;
  render: (row: T) => ReactNode;
  isNumeric?: boolean;
  /** For example 'hidden md:table-cell'. */
  className?: string;
}

export interface DataTableProps<T> {
  label: string;
  columns: Column<T>[];
  rows: T[];
  rowId: (row: T) => string;
  sort?: Sort;
  onSort?: (sort: Sort) => void;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}

/** The first column names the row and is what the keyboard and screen readers open. */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowId,
  sort,
  onSort,
  selectedId,
  onSelect,
}: DataTableProps<T>) {
  return (
    <div className="overflow-x-auto border-y border-border-default">
      <table aria-label={label} className="w-full border-collapse text-left text-[13px]">
        <thead className="text-xs text-ink-secondary">
          <tr className="border-b border-border-default">
            {columns.map((column) => {
              const isSorted = sort?.key === column.key;
              const SortIcon = isSorted && !sort.isDescending ? ArrowUp : ArrowDown;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={
                    isSorted ? (sort.isDescending ? 'descending' : 'ascending') : undefined
                  }
                  className={cn(
                    'h-9 px-3 font-medium whitespace-nowrap first:pl-2 last:pr-2',
                    column.isNumeric && 'text-right',
                    column.className
                  )}
                >
                  {column.sortValue && onSort ? (
                    <button
                      type="button"
                      onClick={() =>
                        onSort({
                          key: column.key,
                          isDescending: isSorted ? !sort.isDescending : Boolean(column.isNumeric),
                        })
                      }
                      className={cn(
                        'group inline-flex h-9 items-center gap-1 hover:text-ink',
                        column.isNumeric && 'flex-row-reverse',
                        isSorted && 'text-ink'
                      )}
                    >
                      {column.label}
                      <SortIcon
                        aria-hidden
                        className={cn(
                          'size-3',
                          !isSorted &&
                            'opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60'
                        )}
                      />
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const id = rowId(row);
            const isSelected = id === selectedId;
            return (
              <tr
                key={id}
                aria-selected={onSelect ? isSelected : undefined}
                onClick={onSelect && (() => onSelect(id))}
                className={cn(
                  'border-b border-border-subtle transition-colors duration-150 last:border-0',
                  onSelect && 'cursor-pointer',
                  isSelected ? 'bg-scientific-subtle' : onSelect && 'hover:bg-surface-card'
                )}
              >
                {columns.map((column, index) => (
                  <td
                    key={column.key}
                    className={cn(
                      'h-11 px-3 py-1.5 align-middle first:pl-2 last:pr-2',
                      column.isNumeric && 'text-right font-mono whitespace-nowrap',
                      column.className
                    )}
                  >
                    {index === 0 && onSelect ? (
                      <button type="button" data-row={id} className="max-w-full text-left">
                        {column.render(row)}
                      </button>
                    ) : (
                      column.render(row)
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
