import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

import { UploadForm } from '@/components/UploadForm.tsx';
import { Button, IconButton } from '@/components/ui/Button.tsx';
import type { ObservationRecordResponse } from '@/types/schemas.ts';

export interface UploadDialogProps {
  onClose: () => void;
  onUploaded: (observation: ObservationRecordResponse) => void;
}

/** Mounted only while open. */
export function UploadDialog({ onClose, onUploaded }: UploadDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="upload-title"
      onCancel={(event) => isUploading && event.preventDefault()}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && !isUploading && onClose()}
      className="m-auto w-[calc(100vw-2rem)] max-w-lg rounded-md bg-surface-card text-ink shadow-xl backdrop:bg-ink/40"
    >
      <div className="flex items-start justify-between gap-4 px-5 pt-4">
        <div>
          <h2 id="upload-title" className="text-lg font-semibold">
            Upload an observation
          </h2>
          <p className="text-[13px] text-ink-secondary">
            Filterbank data as .fil or .h5, or radio .fits. The file is stored unchanged.
          </p>
        </div>
        <IconButton label="Close dialog" disabled={isUploading} onClick={onClose} className="-mr-2">
          <X />
        </IconButton>
      </div>

      <div className="px-5 py-4">
        <UploadForm
          onBusyChange={setIsUploading}
          onUploaded={(record) => {
            onUploaded(record);
            onClose();
          }}
          cancelButton={
            <Button variant="ghost" disabled={isUploading} onClick={onClose}>
              Cancel
            </Button>
          }
        />
      </div>
    </dialog>
  );
}
