import { useState } from 'react';

import { State } from '@/components/Reader.tsx';
import { Segmented } from '@/components/ui/controls.tsx';

import { IMPLEMENTATION_MATRIX } from '../data/dossierData.ts';
import type { ImplementationCategory } from '../types.ts';

const KIND = {
  implemented: 'done',
  prototype: 'partial',
  target: 'planned',
  future: 'future',
} as const;

export function StatusTable() {
  const [filter, setFilter] = useState<ImplementationCategory | 'all'>('all');
  return (
    <>
      <Segmented<ImplementationCategory | 'all'>
        label="Show"
        options={[
          { value: 'all', label: 'All' },
          { value: 'implemented', label: 'Implemented' },
          { value: 'prototype', label: 'Experimental' },
          { value: 'target', label: 'Planned' },
          { value: 'future', label: 'Future' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Component</th>
              <th>Status</th>
              <th>What it does and where it is</th>
            </tr>
          </thead>
          <tbody>
            {IMPLEMENTATION_MATRIX.filter(
              ({ category }) => filter === 'all' || category === filter
            ).map((item) => (
              <tr key={item.component}>
                <th scope="row">
                  {item.component}
                  <br />
                  <small>{item.scope}</small>
                </th>
                <td>
                  <State kind={KIND[item.category]}>{item.categoryLabel}</State>
                </td>
                <td>
                  {item.notes}
                  <br />
                  <code>{item.evidence}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
