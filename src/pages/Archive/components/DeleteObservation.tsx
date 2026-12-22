import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button.tsx';
import { api } from '@/lib/api.ts';
import type { ArchivedObservation } from '../types.ts';

export interface DeleteObservationProps {
  observation: ArchivedObservation;
  onDeleted: (id: string) => void;
}

export function DeleteObservation({ observation, onDeleted }: DeleteObservationProps) {
  const [isAsking, setIsAsking] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = observation.candidates.length;

  const handleDelete = async () => {
    setIsDeleting(true);
    setError(null);
    try {
      await api.deleteObservation(observation.id);
      toast.success(`${observation.filename} was deleted.`);
      onDeleted(observation.id);
    } catch (e: unknown) {
      setError(api.normalizeApiError(e).message);
      setIsDeleting(false);
    }
  };

  if (!isAsking) {
    return (
      <Button
        variant="danger"
        size="sm"
        onClick={() => setIsAsking(true)}
        icon={<Trash2 className="h-3.5 w-3.5" />}
      >
        Delete observation
      </Button>
    );
  }
  return (
    <div className="space-y-2 rounded-[2px] border border-[#E8B4B4] bg-[#FDF0F0] p-3">
      <p className="text-xs text-[#17202A] leading-relaxed">
        This deletes {observation.filename}
        {count > 0
          ? `, its analysis runs and ${count} ${count === 1 ? 'candidate with its' : 'candidates with their'} reviews`
          : ' and its analysis runs'}
        . It cannot be undone.
      </p>
      <div className="flex gap-2">
        <Button
          variant="danger"
          size="sm"
          state={isDeleting ? 'loading' : 'idle'}
          loadingText="Deleting"
          onClick={() => void handleDelete()}
        >
          Delete permanently
        </Button>
        <Button size="sm" disabled={isDeleting} onClick={() => setIsAsking(false)}>
          Keep it
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-[#8C2418]">
          {error}
        </p>
      )}
    </div>
  );
}
