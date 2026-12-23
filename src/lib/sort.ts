export interface Sort {
  key: string;
  isDescending: boolean;
}

export interface Sortable<T> {
  key: string;
  /** Makes the column sortable. Rows without a value always sort last. */
  sortValue?: (row: T) => number | string | null;
}

export function sortRows<T>(rows: T[], columns: Sortable<T>[], sort: Sort): T[] {
  const valueOf = columns.find((column) => column.key === sort.key)?.sortValue;
  if (!valueOf) return rows;
  const direction = sort.isDescending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const [x, y] = [valueOf(a), valueOf(b)];
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return direction * (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y));
  });
}
