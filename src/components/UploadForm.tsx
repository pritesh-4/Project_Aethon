import { useCallback, useState, type ReactNode } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button.tsx';
import { Notice } from '@/components/ui/states.tsx';
import { api } from '@/lib/api.ts';
import { formatBytes, nameOf } from '@/lib/observations.ts';
import { putObservation } from '@/lib/records.ts';
import { cn } from '@/lib/utils.ts';
import type { ObservationRecordResponse } from '@/types/schemas.ts';

/** The server's own limit. */
const MAX_SIZE_BYTES = 100 * 1024 * 1024;

export function UploadForm({
  onUploaded,
  onBusyChange,
  cancelButton,
}: {
  onUploaded: (observation: ObservationRecordResponse) => void;
  onBusyChange?: (isBusy: boolean) => void;
  cancelButton?: ReactNode;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isUploading = percent != null;

  const onDrop = useCallback((accepted: File[], rejected: unknown[]) => {
    setError(null);
    if (rejected.length > 0) {
      setError('This format is not supported. Choose one .fil, .h5 or .fits file.');
    } else if (accepted[0]?.size > MAX_SIZE_BYTES) {
      setError(`The file has ${formatBytes(accepted[0].size)}. The limit is 100 MB.`);
    } else if (accepted[0]) {
      setFile(accepted[0]);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    maxFiles: 1,
    disabled: isUploading,
    accept: {
      'application/fits': ['.fits', '.fit'],
      'application/octet-stream': ['.fil', '.h5', '.hdf5'],
    },
  });

  const handleUpload = async () => {
    if (!file) return;
    setPercent(0);
    onBusyChange?.(true);
    setError(null);
    try {
      const record = await api.uploadObservation(file, setPercent);
      putObservation(record);
      toast.success(
        record.is_duplicate ? 'This file was already stored' : `${nameOf(record)} is stored`
      );
      onUploaded(record);
    } catch (failure: unknown) {
      setError(api.normalizeApiError(failure).message);
    } finally {
      setPercent(null);
      onBusyChange?.(false);
    }
  };

  return (
    <>
      <div className="space-y-3">
        <div
          {...getRootProps()}
          className={cn(
            'flex min-h-36 flex-col items-center justify-center gap-1 rounded-sm border border-dashed px-4 text-center transition-colors duration-150',
            isDragActive
              ? 'border-scientific bg-scientific-subtle'
              : 'border-border-strong hover:border-scientific',
            isUploading ? 'opacity-60' : 'cursor-pointer'
          )}
        >
          <input {...getInputProps()} aria-label="Observation file" />
          <Upload aria-hidden className="size-5 text-scientific" />
          {file ? (
            <>
              <span className="font-mono text-[13px] break-all">{file.name}</span>
              <span className="text-[13px] text-ink-secondary">
                {formatBytes(file.size)}. Choose another file to replace it.
              </span>
            </>
          ) : (
            <>
              <span className="font-medium">Choose a file or drop it here</span>
              <span className="text-[13px] text-ink-secondary">Up to 100 MB</span>
            </>
          )}
        </div>
        {isUploading && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-[13px]">
              <span>{percent < 100 ? 'Sending the file' : 'Reading its header and samples'}</span>
              <span className="font-mono">{percent}%</span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-surface-hover">
              <div
                className="h-full origin-left bg-scientific transition-transform duration-200"
                style={{ transform: `scaleX(${percent / 100})` }}
              />
            </div>
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        {cancelButton}
        <Button
          variant="primary"
          disabled={!file}
          isBusy={isUploading}
          onClick={() => void handleUpload()}
        >
          Upload file
        </Button>
      </div>
    </>
  );
}
