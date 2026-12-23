import { useMemo } from 'react';
import { CalendarDays, Globe2, Rows3 } from 'lucide-react';

import { SkyMap } from '@/components/charts/SkyMap.tsx';
import { PageHeader } from '@/components/PageHeader.tsx';
import { PriorityTag, SyntheticTag } from '@/components/tags.tsx';
import { Button, LinkButton } from '@/components/ui/Button.tsx';
import { SearchField, Segmented, Select, Toolbar, type Choice } from '@/components/ui/controls.tsx';
import { DataTable, type Column } from '@/components/ui/DataTable.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { EmptyState, LoadError, Notice, SkeletonRows } from '@/components/ui/states.tsx';
import { candidateFacts } from '@/lib/candidates.ts';
import { useListKeys } from '@/lib/keys.ts';
import {
  bandOf,
  candidatesByObservation,
  durationSeconds,
  formatDuration,
  formatUtc,
  hasPosition,
} from '@/lib/observations.ts';
import { refreshRecords, useFreshRecords } from '@/lib/records.ts';
import { parseSort, useUrlState, writeSort } from '@/lib/useUrlState.ts';
import { sortRows } from '@/lib/sort.ts';

import { archiveRow, matchesFilters, STATUS_LABELS, type ArchiveRow } from './archive.ts';
import { ArchiveStatusLabel } from './components/ArchiveStatusLabel.tsx';
import { ArchiveTimeline } from './components/ArchiveTimeline.tsx';
import { ObservationPanel } from './components/ObservationPanel.tsx';

type View = 'table' | 'map' | 'timeline';

const DEFAULTS = {
  id: '',
  view: 'table',
  q: '',
  date: 'all',
  status: 'all',
  priority: 'all',
  sort: '-stored',
};
const NO_FILTERS = { q: '', date: 'all', status: 'all', priority: 'all' };

const VIEWS: Choice<View>[] = [
  { value: 'table', label: 'Table', icon: <Rows3 /> },
  { value: 'map', label: 'Map', icon: <Globe2 /> },
  { value: 'timeline', label: 'Timeline', icon: <CalendarDays /> },
];

const COLUMNS: Column<ArchiveRow>[] = [
  {
    key: 'name',
    label: 'Target',
    sortValue: (row) => row.name,
    render: (row) => (
      <span className="flex items-center gap-2 whitespace-nowrap">
        <span className="font-medium">{row.name}</span>
        {row.observation.is_synthetic && <SyntheticTag />}
      </span>
    ),
  },
  {
    key: 'telescope',
    label: 'Telescope',
    sortValue: (row) => row.observation.metadata.telescope_name ?? null,
    render: (row) => row.observation.metadata.telescope_name ?? 'Not recorded',
    className: 'hidden md:table-cell',
  },
  {
    key: 'band',
    label: 'Band (MHz)',
    isNumeric: true,
    sortValue: (row) => bandOf(row.observation)?.[0] ?? null,
    render: (row) =>
      bandOf(row.observation)
        ?.map((mhz) => mhz.toFixed(1))
        .join(' to ') ?? '–',
    className: 'hidden md:table-cell',
  },
  {
    key: 'length',
    label: 'Length',
    isNumeric: true,
    sortValue: (row) => durationSeconds(row.observation),
    render: (row) => formatDuration(durationSeconds(row.observation), '–'),
    className: 'hidden xl:table-cell',
  },
  {
    key: 'candidates',
    label: 'Candidates',
    isNumeric: true,
    sortValue: (row) => row.candidates.length,
    render: (row) => row.candidates.length,
    className: 'hidden sm:table-cell',
  },
  {
    key: 'priority',
    label: 'Best priority',
    sortValue: (row) => row.priorityRank || null,
    render: (row) =>
      row.candidates.length > 0 ? (
        <PriorityTag priority={candidateFacts(row.candidates[0]).priority} />
      ) : (
        '–'
      ),
    className: 'hidden lg:table-cell',
  },
  {
    key: 'status',
    label: 'Status',
    sortValue: (row) => STATUS_LABELS[row.status],
    render: (row) => <ArchiveStatusLabel status={row.status} />,
  },
  {
    key: 'stored',
    label: 'Stored',
    sortValue: (row) => row.observation.ingested_at,
    render: (row) => (
      <span className="whitespace-nowrap">{formatUtc(row.observation.ingested_at)}</span>
    ),
    className: 'hidden lg:table-cell',
  },
];

export default function ArchivePage() {
  const { observations, candidates, observationsError, candidatesError } = useFreshRecords();
  const [state, setState] = useUrlState(DEFAULTS);
  const view = VIEWS.find(({ value }) => value === state.view)?.value ?? 'table';
  const sort = parseSort(state.sort);

  const rows = useMemo(() => {
    const linked = candidatesByObservation(candidates ?? []);
    return (observations ?? []).map((o) => archiveRow(o, linked.get(o.id) ?? []));
  }, [observations, candidates]);
  const visible = sortRows(
    rows.filter((row) => matchesFilters(row, state)),
    COLUMNS,
    sort
  );
  const dates = [...new Set(rows.map((row) => row.date))].sort().reverse();
  const isFiltered = visible.length < rows.length;

  const selected = rows.find((row) => row.id === state.id);
  const index = visible.findIndex((row) => row.id === state.id);
  const select = (id: string) => setState({ id });
  const neighbour = (step: number) => {
    const row = index < 0 ? undefined : visible[index + step];
    return row ? () => select(row.id) : null;
  };
  useListKeys(
    visible.map((row) => row.id),
    selected?.id ?? null,
    select
  );

  const found = rows.reduce((sum, row) => sum + row.candidates.length, 0);
  const analysed = rows.filter((row) => row.observation.last_analyzed_at).length;
  const inReview = rows.filter((row) => row.status === 'review').length;
  const unplaced = visible.filter((row) => !hasPosition(row.observation));

  return (
    <PageTransition>
      <PageHeader
        title="Archive"
        description={
          observations
            ? `${rows.length} stored ${rows.length === 1 ? 'observation' : 'observations'}, ${analysed} analysed, ${found} ${found === 1 ? 'candidate' : 'candidates'}, ${inReview} in review.`
            : 'Every stored observation, its analysis state and the candidates found in it.'
        }
        actions={<LinkButton to="/discover">Add an observation</LinkButton>}
      />
      {candidatesError && (
        <Notice className="mb-4">
          Candidates could not be loaded, so none are shown here. {candidatesError}
        </Notice>
      )}

      {!observations ? (
        observationsError ? (
          <LoadError
            title="The archive could not be loaded"
            message={observationsError}
            onRetry={() => void refreshRecords()}
          />
        ) : (
          <SkeletonRows />
        )
      ) : rows.length === 0 ? (
        <EmptyState title="No observations yet">
          Files that you upload or import stay here until you delete them.
        </EmptyState>
      ) : (
        <>
          <Toolbar>
            <SearchField
              label="Search observations"
              placeholder="Target, telescope, file or ID"
              value={state.q}
              onChange={(q) => setState({ q })}
            />
            <Select
              label="Date of storage"
              value={state.date}
              onChange={(event) => setState({ date: event.target.value })}
            >
              <option value="all">Any date</option>
              {dates.map((date) => (
                <option key={date} value={date}>
                  {date}
                </option>
              ))}
            </Select>
            <Select
              label="Status"
              value={state.status}
              onChange={(event) => setState({ status: event.target.value })}
            >
              <option value="all">Any status</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Select
              label="Priority"
              value={state.priority}
              onChange={(event) => setState({ priority: event.target.value })}
            >
              <option value="all">Any priority</option>
              <option value="HIGH">High priority</option>
              <option value="MEDIUM">Medium priority</option>
              <option value="LOW">Low priority</option>
            </Select>
            <div className="ml-auto flex items-center gap-3">
              {isFiltered && (
                <span role="status" className="text-[13px] text-ink-secondary">
                  {visible.length} of {rows.length}
                </span>
              )}
              <Segmented<View>
                label="View"
                options={VIEWS}
                value={view}
                onChange={(next) => setState({ view: next })}
              />
            </div>
          </Toolbar>

          <div className="flex items-start gap-6">
            <div className="min-w-0 flex-1">
              {visible.length === 0 ? (
                <EmptyState
                  title="No observation matches these filters"
                  actions={<Button onClick={() => setState(NO_FILTERS)}>Clear the filters</Button>}
                />
              ) : view === 'map' ? (
                <>
                  <SkyMap
                    observations={visible.map((row) => row.observation)}
                    candidates={candidates ?? []}
                    selectedId={selected?.id}
                  />
                  {unplaced.length > 0 && (
                    <p className="mt-3 text-[13px] text-ink-secondary">
                      Not on the map, because the file gives no coordinates:{' '}
                      {unplaced.map((row, position) => (
                        <span key={row.id}>
                          {position > 0 && ', '}
                          <button type="button" className="link" onClick={() => select(row.id)}>
                            {row.name}
                          </button>
                        </span>
                      ))}
                    </p>
                  )}
                </>
              ) : view === 'timeline' ? (
                <ArchiveTimeline rows={visible} selectedId={state.id} onSelect={select} />
              ) : (
                <DataTable
                  label="Observations"
                  columns={
                    selected
                      ? COLUMNS.filter(
                          ({ key }) => !['telescope', 'band', 'length', 'priority'].includes(key)
                        )
                      : COLUMNS
                  }
                  rows={visible}
                  rowId={(row) => row.id}
                  sort={sort}
                  onSort={(next) => setState({ sort: writeSort(next) })}
                  selectedId={selected?.id}
                  onSelect={select}
                />
              )}
            </div>
            {selected && (
              <ObservationPanel
                row={selected}
                onStep={{ previous: neighbour(-1), next: neighbour(1) }}
                onClose={() => setState({ id: '' })}
                onDeleted={() => setState({ id: '' })}
              />
            )}
          </div>
        </>
      )}
    </PageTransition>
  );
}
