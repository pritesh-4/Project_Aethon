import type { ArchivedObservation } from '../types.ts';
import { PriorityTag } from '@/components/PriorityTag.tsx';
import { cn } from '@/lib/utils.ts';
import { ArchiveStatusTag } from './ArchiveStatusTag.tsx';

export interface ObservationRecordProps {
  observation: ArchivedObservation;
  isSelected: boolean;
  onSelect: (observation: ArchivedObservation) => void;
}

export function ObservationRecord({ observation, isSelected, onSelect }: ObservationRecordProps) {
  // Candidates are sorted by score, so the first one has the highest priority
  const topPriority = observation.candidates[0]?.facts.priority;
  const countLabel = `${observation.candidates.length} ${
    observation.candidates.length === 1 ? 'candidate' : 'candidates'
  }`;
  const dateDisplay = observation.timestamp.replace(' UTC', '').slice(0, 16);

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onSelect(observation)}
      className={cn(
        'group relative w-full text-left transition-colors duration-150 cursor-pointer select-none px-3.5 py-3 outline-none font-sans',
        'focus-visible:ring-1 focus-visible:ring-[#376A9B] focus-visible:ring-inset',
        isSelected ? 'bg-[#EAE7E0] text-[#17202A]' : 'hover:bg-[#F4F1EA] text-[#56616A]'
      )}
    >
      {/* Active Left Indicator */}
      {isSelected && <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#376A9B]" />}

      {/* Desktop 5-Column Ledger Row */}
      <div className="hidden sm:grid sm:grid-cols-12 sm:items-center sm:gap-2 text-xs">
        {/* 1. Date */}
        <div className="col-span-3 text-[#56616A] font-mono tabular-nums truncate">
          {dateDisplay}
        </div>

        {/* 2. Observation ID */}
        <div
          className={cn(
            'col-span-3 font-mono font-semibold transition-colors truncate',
            isSelected ? 'text-[#376A9B]' : 'text-[#17202A] group-hover:text-[#376A9B]'
          )}
        >
          {observation.targetName}
          <span className="block text-[10px] font-normal text-[#76828D] truncate">
            {observation.id}
          </span>
        </div>

        {/* 3. Candidate Count */}
        <div className="col-span-2 text-[#56616A] font-mono text-[11px]">{countLabel}</div>

        {/* 4. Highest Priority */}
        <div className="col-span-2">
          {topPriority ? (
            <PriorityTag priority={topPriority} />
          ) : (
            <span className="text-[#76828D] text-xs font-mono">—</span>
          )}
        </div>

        {/* 5. Status */}
        <div className="col-span-2 flex justify-start sm:justify-end">
          <ArchiveStatusTag status={observation.status} />
        </div>
      </div>

      {/* Mobile Stacked 5-Field View */}
      <div className="sm:hidden space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span
            className={cn(
              'font-mono font-semibold',
              isSelected ? 'text-[#376A9B]' : 'text-[#17202A]'
            )}
          >
            {observation.targetName}
          </span>
          <ArchiveStatusTag status={observation.status} />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#56616A]">
          <span className="font-mono tabular-nums">{dateDisplay}</span>
          <div className="flex items-center gap-2">
            <span className="font-mono">{countLabel}</span>
            {topPriority && <PriorityTag priority={topPriority} />}
          </div>
        </div>
      </div>
    </button>
  );
}
