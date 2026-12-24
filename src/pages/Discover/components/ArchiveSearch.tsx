import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, Search } from 'lucide-react';
import { toast } from 'sonner';

import { FactList } from '@/components/FactList.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { Select } from '@/components/ui/controls.tsx';
import { DataTable, type Column } from '@/components/ui/DataTable.tsx';
import { EmptyState, LoadError, Notice, SkeletonRows } from '@/components/ui/states.tsx';
import { api } from '@/lib/api.ts';
import { formatBytes, formatUtc } from '@/lib/observations.ts';
import { putObservation } from '@/lib/records.ts';
import type {
  ObservationRecordResponse,
  PublicDatasetItem,
  PublicDatasetStatusResponse,
} from '@/types/schemas.ts';

import { canImport } from '../utils.ts';

const PAGE_SIZE = 25;
const ANY_SIZE = 0;
const FIRST_SEARCH = { target: '3C123', telescope: '', format: '', maxMb: 80 };
/** The first two have files small enough to import; the files of the others are for browsing. */
const PRESETS: { label: string; target: string; maxMb: number }[] = [
  { label: '3C 123, a calibrator', target: '3C123', maxMb: 80 },
  { label: '3C 286, a calibrator', target: '3C286', maxMb: 80 },
  { label: 'Voyager 1', target: 'VOYAGER1', maxMb: ANY_SIZE },
  { label: 'HIP 35136', target: 'HIP35136', maxMb: ANY_SIZE },
  { label: 'Alpha Centauri', target: 'ALPHACEN', maxMb: ANY_SIZE },
];
type Query = typeof FIRST_SEARCH;

/** The archive writes dates as "Fri, 03 Nov 2017 06:38:44 GMT". */
function recordedAt({ utc }: PublicDatasetItem): string {
  const time = Date.parse(utc ?? '');
  return Number.isNaN(time) ? 'Not known' : formatUtc(new Date(time).toISOString());
}

const messageOf = (failure: unknown) => api.normalizeApiError(failure).message;

const COLUMNS: Column<PublicDatasetItem>[] = [
  {
    key: 'target',
    label: 'Target',
    render: (item) => <span className="font-medium">{item.target}</span>,
  },
  {
    key: 'utc',
    label: 'Recorded',
    render: (item) => <span className="whitespace-nowrap">{recordedAt(item)}</span>,
    className: 'hidden sm:table-cell',
  },
  {
    key: 'telescope',
    label: 'Telescope',
    render: (item) => item.telescope,
    className: 'hidden md:table-cell',
  },
  {
    key: 'freq',
    label: 'Centre (MHz)',
    isNumeric: true,
    render: (item) => item.center_freq_mhz?.toFixed(2) ?? '–',
  },
  {
    key: 'size',
    label: 'Size',
    isNumeric: true,
    render: (item) => formatBytes(item.size_bytes),
  },
  {
    key: 'state',
    label: 'Import',
    render: (item) =>
      canImport(item) ? (
        'Possible'
      ) : (
        <span className="text-attention-ink">
          {item.is_compatible ? 'Too large' : 'Format not supported'}
        </span>
      ),
    className: 'hidden sm:table-cell',
  },
];

function ItemDetails({
  item,
  onImported,
}: {
  item: PublicDatasetItem;
  onImported: (observation: ObservationRecordResponse) => void;
}) {
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleImport = async () => {
    setIsImporting(true);
    setError(null);
    try {
      const result = await api.importPublicDataset({
        url: item.url,
        target: item.target,
        telescope: item.telescope,
        expected_md5sum: item.md5sum ?? undefined,
        expected_size_bytes: item.size_bytes,
      });
      putObservation(result.observation);
      toast.success(
        result.is_duplicate
          ? 'This file was already stored'
          : `Stored ${formatBytes(result.bytes_downloaded)} in ${result.duration_seconds.toFixed(1)} s`
      );
      onImported(result.observation);
    } catch (failure: unknown) {
      setError(messageOf(failure));
    } finally {
      setIsImporting(false);
    }
  };

  const reason = !item.is_compatible
    ? (item.compatibility_reason ?? 'AETHON cannot read this format.')
    : !item.is_within_size_limit
      ? (item.size_reason ?? 'The file is larger than the import limit.')
      : null;
  return (
    <div className="mt-5 border-t border-border-default pt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{item.target}</h2>
        <div className="flex items-center gap-4">
          <a href={item.url} target="_blank" rel="noreferrer" className="link text-[13px]">
            File in the archive
          </a>
          <Button
            icon={<Download />}
            disabled={reason != null}
            isBusy={isImporting}
            onClick={() => void handleImport()}
          >
            {isImporting ? 'Downloading and checking' : 'Import this file'}
          </Button>
        </div>
      </div>
      {reason && <Notice className="mb-3">{reason}</Notice>}
      {error && (
        <Notice tone="error" className="mb-3">
          The import failed. {error}
        </Notice>
      )}
      <div className="grid gap-x-8 md:grid-cols-2">
        <FactList
          rows={[
            ['Telescope', item.telescope],
            ['Recorded', recordedAt(item)],
            ['MJD', item.mjd?.toFixed(2) ?? 'Not known'],
            ['Format', item.file_type],
            ['Size', `${item.size_bytes.toLocaleString('en-US')} bytes`],
          ]}
        />
        <FactList
          rows={[
            [
              'Centre frequency',
              item.center_freq_mhz != null ? `${item.center_freq_mhz.toFixed(4)} MHz` : 'Not known',
            ],
            ['Right ascension', item.ra_deg != null ? `${item.ra_deg.toFixed(4)}°` : 'Not known'],
            ['Declination', item.dec_deg != null ? `${item.dec_deg.toFixed(4)}°` : 'Not known'],
            ['Quality grade', item.quality ?? 'Not given'],
            ['MD5', item.md5sum ?? 'Not published'],
          ]}
        />
      </div>
    </div>
  );
}

/** Search in the open data archive of Breakthrough Listen; the server fetches the file. */
export function ArchiveSearch({
  onChoose,
}: {
  onChoose: (observation: ObservationRecordResponse) => void;
}) {
  const [status, setStatus] = useState<PublicDatasetStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [telescopes, setTelescopes] = useState<string[]>([]);
  const [formats, setFormats] = useState<string[]>([]);

  const [query, setQuery] = useState<Query>(FIRST_SEARCH);
  const [searched, setSearched] = useState<Query>(FIRST_SEARCH);
  const [items, setItems] = useState<PublicDatasetItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<{ message: string; isMore: boolean } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const search = useCallback(async (next: Query, previous: PublicDatasetItem[] = []) => {
    setIsSearching(true);
    setSearchError(null);
    setSearched(next);
    try {
      const page = await api.queryPublicDatasets({
        target: next.target.trim(),
        telescope: next.telescope || undefined,
        file_type: next.format || undefined,
        limit: PAGE_SIZE,
        offset: previous.length,
        max_size_mb: next.maxMb || undefined,
      });
      if (page.provider_status === 'unavailable') {
        throw new Error('The archive did not answer in time. It is often slow.');
      }
      setItems([...previous, ...page.items]);
      setTotal(page.total);
      setHasMore(page.has_more);
      if (previous.length === 0) {
        setSelectedId((page.items.find(canImport) ?? page.items[0])?.id ?? null);
      }
    } catch (failure: unknown) {
      setSearchError({ message: messageOf(failure), isMore: previous.length > 0 });
    } finally {
      setIsSearching(false);
    }
  }, []);

  const connect = useCallback(
    () =>
      api
        .getPublicDatasetStatus()
        .then((next) => {
          setStatus(next);
          setStatusError(next.available ? null : (next.message ?? 'The archive does not answer.'));
          if (!next.available) return;
          void search(FIRST_SEARCH);
          // The filters work without these lists, so a failure here is no error
          void api.getPublicDatasetTelescopes().then(setTelescopes, () => undefined);
          void api.getPublicDatasetFileTypes().then(setFormats, () => undefined);
        })
        .catch((failure: unknown) => setStatusError(messageOf(failure)))
        .finally(() => setIsChecking(false)),
    [search]
  );
  useEffect(() => {
    void connect();
  }, [connect]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void search(query);
  };

  const selected = items?.find((item) => item.id === selectedId);
  const limitMb = status ? Math.round(status.max_import_bytes / 1024 ** 2) : 80;

  return (
    <>
      <p className="max-w-prose text-ink-secondary">
        Recordings of the Breakthrough Listen project at the UC Berkeley SETI Research Center. The
        server downloads a file of up to {limitMb} MB and checks it.{' '}
        <a
          href="https://seti.berkeley.edu/opendata"
          target="_blank"
          rel="noreferrer"
          className="link"
        >
          Archive website
        </a>
      </p>

      {statusError ? (
        <LoadError
          title="The archive cannot be reached"
          message={`${statusError} Samples, uploads and stored observations still work.`}
          onRetry={() => {
            setIsChecking(true);
            setStatusError(null);
            void connect();
          }}
        />
      ) : (
        <>
          <form onSubmit={handleSubmit} className="mt-4 flex flex-wrap items-end gap-2">
            <label className="min-w-48 flex-1 text-[13px]">
              <span className="mb-1 block font-medium">Target</span>
              <input
                className="field w-full"
                required
                value={query.target}
                placeholder="3C123"
                onChange={(event) => setQuery({ ...query, target: event.target.value })}
              />
            </label>
            <Select
              label="Telescope"
              value={query.telescope}
              onChange={(event) => setQuery({ ...query, telescope: event.target.value })}
            >
              <option value="">Any telescope</option>
              {(telescopes.length > 0 ? telescopes : ['GBT', 'Parkes', 'APF']).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
            <Select
              label="File format"
              value={query.format}
              onChange={(event) => setQuery({ ...query, format: event.target.value })}
            >
              <option value="">Any format</option>
              {(formats.length > 0 ? formats : ['filterbank', 'fits', 'HDF5', 'baseband data']).map(
                (name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                )
              )}
            </Select>
            <Select
              label="Largest file"
              value={query.maxMb}
              onChange={(event) => setQuery({ ...query, maxMb: Number(event.target.value) })}
            >
              <option value={ANY_SIZE}>Any size</option>
              {[80, 60, 40, 20, 10, 5].map((mb) => (
                <option key={mb} value={mb}>
                  Up to {mb} MB
                </option>
              ))}
            </Select>
            <Button type="submit" icon={<Search />} isBusy={isSearching} disabled={isChecking}>
              Search
            </Button>
          </form>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            <span className="text-ink-secondary">Try</span>
            {PRESETS.map((preset) => (
              <button
                key={preset.target}
                type="button"
                className="link"
                disabled={isSearching}
                onClick={() => {
                  const next = { ...FIRST_SEARCH, target: preset.target, maxMb: preset.maxMb };
                  setQuery(next);
                  void search(next);
                }}
              >
                {preset.label}
              </button>
            ))}
          </p>

          <div className="mt-4">
            {searchError && !searchError.isMore ? (
              <LoadError
                title="The search failed"
                message={searchError.message}
                onRetry={() => void search(searched)}
              />
            ) : !items ? (
              <SkeletonRows />
            ) : items.length === 0 ? (
              <EmptyState title={`No files for ${searched.target}`}>
                Try another spelling, a larger size limit or any format. 3C123 and 3C286 have files
                that can be imported.
              </EmptyState>
            ) : (
              <>
                <p role="status" className="mb-1 text-[13px] text-ink-secondary">
                  {items.length} of {total.toLocaleString('en-US')} files for {searched.target}
                  {!items.some(canImport) &&
                    '. None of them can be imported; choose one to see the reason'}
                </p>
                {searchError && (
                  <Notice tone="error" className="mb-3">
                    More files could not be loaded. {searchError.message}
                  </Notice>
                )}
                <div className="max-h-96 overflow-y-auto">
                  <DataTable
                    label="Files in the archive"
                    columns={COLUMNS}
                    rows={items}
                    rowId={(item) => item.id}
                    selectedId={selectedId ?? undefined}
                    onSelect={setSelectedId}
                  />
                </div>
                {hasMore && (
                  <Button
                    variant="ghost"
                    className="mt-2"
                    isBusy={isSearching}
                    onClick={() => void search(searched, items)}
                  >
                    Show more files
                  </Button>
                )}
                {selected && (
                  <ItemDetails key={selected.id} item={selected} onImported={onChoose} />
                )}
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
