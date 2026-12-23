import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button.tsx';
import { api } from '@/lib/api.ts';
import { dropObservation } from '@/lib/records.ts';

import type { ArchiveRow } from '../archive.ts';

export function DeleteObservation({ row, onDeleted }: { row: ArchiveRow; onDeleted: () => void }) {
  const [isAsking, setIsAsking] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filename = row.observation.original_filename;
  const count = row.candidates.length;

  const handleDelete = async () => {
    setIsDeleting(true);
    setError(null);
    try {
      await api.deleteObservation(row.id);
      toast.success(`${filename} was deleted.`);
      onDeleted();
      dropObservation(row.id);
    } catch (failure: unknown) {
      setError(api.normalizeApiError(failure).message);
      setIsDeleting(false);
    }
  };

  if (!isAsking) {
    return (
      <Button variant="danger" icon={<Trash2 />} onClick={() => setIsAsking(true)}>
        Delete observation
      </Button>
    );
  }
  return (
    <div className="space-y-3 rounded-sm border border-error-border bg-error-subtle p-3">
      <p className="text-[13px] break-words">
        This deletes {filename}
        {count > 0
          ? `, its analysis runs and ${count} ${count === 1 ? 'candidate with its' : 'candidates with their'} reviews`
          : ' and its analysis runs'}
        . It cannot be undone.
      </p>
      <div className="flex gap-2">
        <Button variant="danger" isBusy={isDeleting} onClick={() => void handleDelete()}>
          Delete permanently
        </Button>
        <Button disabled={isDeleting} onClick={() => setIsAsking(false)}>
          Keep it
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-error-ink">
          {error}
        </p>
      )}
    </div>
  );
}
