import { useState } from 'react';
import { Link } from 'react-router';
import { LoaderCircle, Search } from 'lucide-react';

import { FrequencyStrip } from '@/components/charts/FrequencyStrip.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { DataTable, type Column } from '@/components/ui/DataTable.tsx';
import { api } from '@/lib/api.ts';
import { formatDrift } from '@/lib/candidates.ts';
import { formatOffset, matchCount } from '@/lib/lookAlikes.ts';
import type { LookAlike, LookAlikes as Reply } from '@/types/schemas.ts';

const mhz = (match: LookAlike) => (match.frequency_hz / 1e6).toFixed(6);

const COLUMNS: Column<LookAlike>[] = [
  {
    className: 'px-2',
    key: 'frequency',
    label: 'MHz',
    render: (match) =>
      match.candidate_id ? (
        <Link to={`/analysis/${match.candidate_id}?stage=interference`} className="link font-mono">
          {mhz(match)}
        </Link>
      ) : (
        <span className="font-mono">{mhz(match)}</span>
      ),
  },
  {
    className: 'px-2',
    key: 'offset',
    label: 'Offset',
    isNumeric: true,
    render: (m) => formatOffset(m.offset_hz),
  },
  {
    className: 'px-2',
    key: 'drift',
    label: 'Drift',
    isNumeric: true,
    render: (match) => (
      <>
        {formatDrift(match.drift_rate_hz_per_s)}
        <span className="block font-sans text-xs text-ink-secondary">
          {match.kind === 'same' ? 'same' : 'mirrored'}
        </span>
      </>
    ),
  },
  {
    className: 'px-2',
    key: 'snr',
    label: 'SNR σ',
    isNumeric: true,
    render: (m) => m.integrated_snr.toFixed(1),
  },
];

function Result({ reply, candidateHz }: { reply: Reply; candidateHz: number | null }) {
  const { searched_from_hz: from, searched_to_hz: to, total_matches: total, matches } = reply;
  if (reply.status !== 'searched') return <p>{reply.explanation}</p>;
  return (
    <>
      <p>{reply.explanation}</p>
      {from != null && to != null && to > from && (
        <FrequencyStrip from={from} to={to} candidateHz={candidateHz} matches={matches} />
      )}
      <p>{matchCount(total, matches.length)}</p>
      {matches.length > 0 && (
        <DataTable
          label="Look-alikes"
          columns={COLUMNS}
          rows={matches}
          rowId={(match) => `${match.frequency_hz}:${match.kind}`}
        />
      )}
      {total != null && (
        <p className="text-[13px] text-attention-ink">
          {total === 0
            ? 'Finding none does not clear this signal, and only this one file was searched.'
            : 'Look-alikes are a reason for caution, not proof. Only this one file was searched.'}
        </p>
      )}
    </>
  );
}

/** Remount it for another candidate: a late reply is then dropped with the old block. */
export function LookAlikes({
  candidateId,
  candidateHz,
}: {
  candidateId: string;
  candidateHz: number | null;
}) {
  const [isSearching, setSearching] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search() {
    if (isSearching) return;
    setSearching(true);
    setError(null);
    try {
      setReply(await api.getLookAlikes(candidateId));
    } catch (failure) {
      setError(api.normalizeApiError(failure).message);
    }
    setSearching(false);
  }

  const Icon = isSearching ? LoaderCircle : Search;
  return (
    <section className="space-y-3 border-t border-border-default pt-4">
      <h3 className="text-base font-semibold">Are there look-alikes at other frequencies?</h3>
      <p className="text-ink-secondary">
        Signals with the same drift elsewhere in the file point to electronics near the telescope.
      </p>
      <div aria-live="polite" className="space-y-3">
        {isSearching && (
          <p className="text-[13px] text-ink-secondary">This can take several seconds.</p>
        )}
        {error && <p className="text-[13px] text-error-ink">The search did not finish. {error}</p>}
        {reply && !isSearching && !error && <Result reply={reply} candidateHz={candidateHz} />}
      </div>
      {/* Never disabled or removed, so that the keyboard focus stays on it. */}
      <Button
        size="sm"
        icon={<Icon aria-hidden className={isSearching ? 'animate-spin' : undefined} />}
        aria-disabled={isSearching || undefined}
        onClick={() => void search()}
      >
        {isSearching
          ? 'Searching the whole file…'
          : error
            ? 'Try again'
            : reply
              ? 'Search again'
              : 'Search this file'}
      </Button>
    </section>
  );
}
