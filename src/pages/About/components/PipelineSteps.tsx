import { useState } from 'react';

import { FactList } from '@/components/FactList.tsx';
import { State } from '@/components/Reader.tsx';
import { cn } from '@/lib/utils.ts';

import { ARCHITECTURE_STAGES } from '../data/dossierData.ts';

export function PipelineSteps() {
  const [selectedId, setSelectedId] = useState(ARCHITECTURE_STAGES[0].id);
  const selected =
    ARCHITECTURE_STAGES.find(({ id }) => id === selectedId) ?? ARCHITECTURE_STAGES[0];
  return (
    <div className="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
      <ol aria-label="Steps of the pipeline" className="text-[13px]">
        {ARCHITECTURE_STAGES.map(({ id, name, layer }) => (
          <li key={id} className="mt-0!">
            <button
              type="button"
              aria-pressed={id === selected.id}
              onClick={() => setSelectedId(id)}
              className={cn(
                'w-full rounded-sm px-2 py-1.5 text-left transition-colors duration-150',
                id === selected.id
                  ? 'bg-scientific-subtle text-scientific-ink'
                  : 'text-ink-secondary hover:bg-surface hover:text-ink'
              )}
            >
              <span className="block font-medium">{name}</span>
              <span className="block text-xs">{layer}</span>
            </button>
          </li>
        ))}
      </ol>
      <div aria-live="polite">
        <h3 className="mt-0!">
          {selected.name}: <State kind="done">{selected.status.toLowerCase()}</State>
        </h3>
        <p>{selected.purpose}</p>
        <FactList
          isProse
          rows={[
            ['Input', selected.input],
            ['Operation', selected.operation],
            ['Output', selected.output],
          ]}
        />
      </div>
    </div>
  );
}
