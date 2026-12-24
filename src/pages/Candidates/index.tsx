import { useMemo } from 'react';
import { Columns3, Download } from 'lucide-react';

import { PageHeader } from '@/components/PageHeader.tsx';
import { PriorityTag, ReviewStatus, SyntheticTag } from '@/components/tags.tsx';
import { Button, LinkButton } from '@/components/ui/Button.tsx';
import { SearchField, Select, Toolbar } from '@/components/ui/controls.tsx';
import { DataTable, type Column } from '@/components/ui/DataTable.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { EmptyState, LoadError, SkeletonRows } from '@/components/ui/states.tsx';
import {
  candidateFacts,
  formatDrift,
  formatMHz,
  formatPercent,
  formatSnr,
  REVIEW_LABELS,
  type CandidateFacts,
} from '@/lib/candidates.ts';
import { saveBlob } from '@/lib/dossier.ts';
import { useListKeys } from '@/lib/keys.ts';
import { nameOf } from '@/lib/observations.ts';
import { refreshRecords, useFreshRecords } from '@/lib/records.ts';
import { parseSort, useUrlState, writeSort } from '@/lib/useUrlState.ts';
import { sortRows } from '@/lib/sort.ts';
import type { Candidate } from '@/types/schemas.ts';

import { CandidatePanel } from './components/CandidatePanel.tsx';
import { CompareView } from './components/CompareView.tsx';
import { candidatesCsv } from './csv.ts';

const DEFAULTS = {
  q: '',
  priority: 'all',
  status: 'all',
  sort: '-score',
  id: '',
  compare: '',
  view: 'table',
};
const MAX_COMPARED = 4;

interface Row {
  id: string;
  candidate: Candidate;
  facts: CandidateFacts;
  target: string;
}

export default function CandidatesPage() {
  const { candidates, candidatesError, observations } = useFreshRecords();
  const [state, setState] = useUrlState(DEFAULTS);
  const sort = parseSort(state.sort);
  const compared = state.compare.split(',').filter(Boolean);

  const byId = useMemo(() => new Map(observations?.map((o) => [o.id, o])), [observations]);
  const rows = useMemo<Row[]>(
    () =>
      (candidates ?? []).map((candidate) => {
        const source = byId.get(candidate.source_observation_ids[0]);
        return {
          id: candidate.candidate_id,
          candidate,
          facts: candidateFacts(candidate),
          target: source ? nameOf(source) : 'Not known',
        };
      }),
    [candidates, byId]
  );

  const toggleCompared = (id: string) =>
    setState({
      compare: (compared.includes(id) ? compared.filter((c) => c !== id) : [...compared, id]).join(
        ','
      ),
    });

  const columns: Column<Row>[] = [
    {
      key: 'frequency',
      label: 'Signal',
      sortValue: (row) => row.facts.frequencyMHz,
      render: ({ facts, id, candidate }) => (
        <span className="flex items-center gap-2">
          <span className="font-mono font-medium whitespace-nowrap">
            {formatMHz(facts.frequencyMHz, id)}
          </span>
          {candidate.is_synthetic && <SyntheticTag />}
        </span>
      ),
    },
    {
      key: 'target',
      label: 'Target',
      sortValue: (row) => row.target,
      render: (row) => <span className="whitespace-nowrap">{row.target}</span>,
      className: 'hidden sm:table-cell',
    },
    {
      key: 'score',
      label: 'Score',
      isNumeric: true,
      sortValue: (row) => row.facts.score,
      render: ({ facts }) => (facts.score != null ? facts.score.toFixed(1) : 'none'),
    },
    {
      key: 'priority',
      label: 'Priority',
      render: ({ facts }) => <PriorityTag priority={facts.priority} />,
      className: state.id ? 'hidden 2xl:table-cell' : 'hidden sm:table-cell',
    },
    {
      key: 'snr',
      label: 'SNR',
      isNumeric: true,
      sortValue: (row) => row.facts.snr,
      render: ({ facts }) => formatSnr(facts.snr, '–'),
      className: state.id ? 'hidden 2xl:table-cell' : 'hidden md:table-cell',
    },
    {
      key: 'drift',
      label: 'Drift rate',
      isNumeric: true,
      sortValue: (row) => row.facts.driftRateHzPerSec,
      render: ({ facts }) => formatDrift(facts.driftRateHzPerSec, '–'),
      className: state.id ? 'hidden 2xl:table-cell' : 'hidden md:table-cell',
    },
    {
      key: 'persistence',
      label: 'Persistence',
      isNumeric: true,
      sortValue: (row) => row.facts.persistence,
      render: ({ facts }) => formatPercent(facts.persistence, '–'),
      className: state.id ? 'hidden' : 'hidden xl:table-cell',
    },
    {
      key: 'interference',
      label: 'Interference rules',
      render: ({ facts }) =>
        facts.matchesInterference == null
          ? 'Not applied'
          : facts.matchesInterference
            ? 'Match'
            : 'No match',
      className: state.id ? 'hidden' : 'hidden xl:table-cell',
    },
    {
      key: 'status',
      label: 'Review',
      sortValue: (row) => REVIEW_LABELS[row.candidate.status],
      render: ({ candidate }) => <ReviewStatus status={candidate.status} />,
    },
    {
      key: 'compare',
      label: 'Compare',
      render: ({ id, facts, target }) => (
        <input
          type="checkbox"
          aria-label={`Compare ${formatMHz(facts.frequencyMHz, id)} in ${target}`}
          checked={compared.includes(id)}
          disabled={!compared.includes(id) && compared.length >= MAX_COMPARED}
          onChange={() => toggleCompared(id)}
          onClick={(event) => event.stopPropagation()}
          className="block size-4"
        />
      ),
      className: 'hidden sm:table-cell',
    },
  ];

  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = sortRows(
    rows.filter(({ id, candidate, facts, target }) => {
      const text = `${id} ${target} ${formatMHz(facts.frequencyMHz, '')} ${candidate.source_observation_ids.join(' ')}`;
      return (
        words.every((word) => text.toLowerCase().includes(word)) &&
        (state.priority === 'all' || facts.priority === state.priority) &&
        (state.status === 'all' || candidate.status === state.status)
      );
    }),
    columns,
    sort
  );
  const selected = rows.find((row) => row.id === state.id);
  const comparedRows = rows.filter((row) => compared.includes(row.id));
  const isComparing = state.view === 'compare' && comparedRows.length > 0;
  const isFiltered = Boolean(state.q) || state.priority !== 'all' || state.status !== 'all';

  useListKeys(isComparing ? [] : visible.map((row) => row.id), selected?.id ?? null, (id) =>
    setState({ id })
  );

  const handleExport = () => {
    const targets = new Map(rows.map((row) => [row.id, row.target]));
    const text = candidatesCsv(
      visible.map((row) => row.candidate),
      (candidate) => targets.get(candidate.candidate_id) ?? null
    );
    saveBlob(new Blob([text], { type: 'text/csv' }), 'aethon-candidates.csv');
  };

  return (
    <PageTransition>
      <PageHeader
        title={isComparing ? 'Compare candidates' : 'Candidates'}
        description={
          isComparing
            ? 'The same measurements side by side.'
            : 'Signals that the runs saved, ranked for a closer look. A score is a triage aid, not a probability.'
        }
        actions={
          isComparing ? (
            <Button onClick={() => setState({ view: 'table' })}>Back to the table</Button>
          ) : (
            <>
              {comparedRows.length > 0 && (
                <Button
                  icon={<Columns3 />}
                  disabled={comparedRows.length < 2}
                  title={comparedRows.length < 2 ? 'Tick at least two candidates' : undefined}
                  onClick={() => setState({ view: 'compare' })}
                >
                  Compare {comparedRows.length}
                </Button>
              )}
              <Button icon={<Download />} disabled={visible.length === 0} onClick={handleExport}>
                Export CSV
              </Button>
            </>
          )
        }
      />

      {isComparing ? (
        <CompareView
          candidates={comparedRows.map((row) => row.candidate)}
          nameOfSource={(candidate) =>
            rows.find((row) => row.id === candidate.candidate_id)?.target ?? 'Not known'
          }
          onRemove={toggleCompared}
        />
      ) : !candidates ? (
        candidatesError ? (
          <LoadError
            title="The candidates could not be loaded"
            message={candidatesError}
            onRetry={() => void refreshRecords()}
          />
        ) : (
          <SkeletonRows />
        )
      ) : candidates.length === 0 ? (
        <EmptyState
          title="No candidates yet"
          actions={
            <LinkButton variant="primary" to="/discover">
              Search a file for signals
            </LinkButton>
          }
        >
          A run saves the signals that stand out from the noise. They appear here, best first.
        </EmptyState>
      ) : (
        <>
          <Toolbar>
            <SearchField
              label="Search candidates"
              placeholder="Target, frequency or ID"
              value={state.q}
              onChange={(q) => setState({ q })}
            />
            <Select
              label="Priority"
              value={state.priority}
              onChange={(event) => setState({ priority: event.target.value })}
            >
              <option value="all">Every priority</option>
              <option value="HIGH">High priority</option>
              <option value="MEDIUM">Medium priority</option>
              <option value="LOW">Low priority</option>
            </Select>
            <Select
              label="Review status"
              value={state.status}
              onChange={(event) => setState({ status: event.target.value })}
            >
              <option value="all">Every review status</option>
              {Object.entries(REVIEW_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <span role="status" className="ml-auto text-[13px] text-ink-secondary">
              {isFiltered ? `${visible.length} of ${rows.length}` : rows.length}{' '}
              {rows.length === 1 ? 'candidate' : 'candidates'}
            </span>
          </Toolbar>
          <div className="flex items-start gap-6">
            <div className="min-w-0 flex-1">
              {visible.length > 0 ? (
                <DataTable
                  label="Candidates"
                  columns={columns}
                  rows={visible}
                  rowId={(row) => row.id}
                  sort={sort}
                  onSort={(next) => setState({ sort: writeSort(next) })}
                  selectedId={selected?.id}
                  onSelect={(id) => setState({ id })}
                />
              ) : (
                <EmptyState
                  title="No candidate matches these filters"
                  actions={
                    <Button onClick={() => setState({ q: '', priority: 'all', status: 'all' })}>
                      Clear the filters
                    </Button>
                  }
                />
              )}
              {selected && visible.length > 1 && (
                <p className="mt-2 hidden text-[13px] text-ink-secondary lg:block">
                  Arrow keys move through the list; the number keys save a decision.
                </p>
              )}
            </div>
            {selected && (
              <CandidatePanel
                candidate={selected.candidate}
                observation={byId.get(selected.candidate.source_observation_ids[0])}
                onClose={() => setState({ id: '' })}
              />
            )}
          </div>
        </>
      )}
    </PageTransition>
  );
}
