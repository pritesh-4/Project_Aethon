import { useState } from 'react';

import { SyntheticTag } from '@/components/tags.tsx';
import { SearchField, Toolbar } from '@/components/ui/controls.tsx';
import { DataTable, type Column } from '@/components/ui/DataTable.tsx';
import { EmptyState, LoadError, SkeletonRows } from '@/components/ui/states.tsx';
import { bandOf, durationSeconds, formatDuration, nameOf } from '@/lib/observations.ts';
import { refreshRecords, useRecords } from '@/lib/records.ts';
import { sortRows, type Sort } from '@/lib/sort.ts';
import type { ObservationRecordResponse } from '@/types/schemas.ts';

const COLUMNS: Column<ObservationRecordResponse>[] = [
  {
    key: 'name',
    label: 'Target',
    sortValue: nameOf,
    render: (o) => (
      <span className="flex items-center gap-2">
        <span className="font-medium">{nameOf(o)}</span>
        {o.is_synthetic && <SyntheticTag />}
      </span>
    ),
  },
  {
    key: 'band',
    label: 'Band (MHz)',
    isNumeric: true,
    sortValue: (o) => bandOf(o)?.[0] ?? null,
    render: (o) =>
      bandOf(o)
        ?.map((mhz) => mhz.toFixed(1))
        .join(' to ') ?? '–',
  },
  {
    key: 'length',
    label: 'Length',
    isNumeric: true,
    sortValue: durationSeconds,
    render: (o) => formatDuration(durationSeconds(o), '–'),
    className: 'hidden sm:table-cell',
  },
  {
    key: 'analysed',
    label: 'Searched before',
    sortValue: (o) => o.last_analyzed_at ?? null,
    render: (o) => o.last_analyzed_at?.slice(0, 10) ?? 'No',
    className: 'hidden sm:table-cell',
  },
];

export function StoredList({
  chosenId,
  onChoose,
}: {
  chosenId: string | undefined;
  onChoose: (observation: ObservationRecordResponse) => void;
}) {
  const { observations, observationsError } = useRecords();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>({ key: 'name', isDescending: false });

  if (!observations) {
    return observationsError ? (
      <LoadError
        title="The stored observations could not be loaded"
        message={observationsError}
        onRetry={() => void refreshRecords()}
      />
    ) : (
      <SkeletonRows />
    );
  }
  if (observations.length === 0) {
    return (
      <EmptyState title="Nothing is stored yet">
        Import a file from the public archive, upload your own or start with a sample.
      </EmptyState>
    );
  }
  const q = query.trim().toLowerCase();
  const rows = observations.filter((o) =>
    `${nameOf(o)} ${o.original_filename} ${o.id}`.toLowerCase().includes(q)
  );
  return (
    <>
      <Toolbar>
        <SearchField
          label="Search stored observations"
          placeholder="Target, file or ID"
          value={query}
          onChange={setQuery}
        />
        <span role="status" className="ml-auto text-[13px] text-ink-secondary">
          {rows.length} of {observations.length} stored
        </span>
      </Toolbar>
      <DataTable
        label="Stored observations"
        columns={COLUMNS}
        rows={sortRows(rows, COLUMNS, sort)}
        rowId={(o) => o.id}
        sort={sort}
        onSort={setSort}
        selectedId={chosenId}
        onSelect={(id) => {
          const chosen = observations.find((o) => o.id === id);
          if (chosen) onChoose(chosen);
        }}
      />
    </>
  );
}
