import { useState } from 'react';
import { Download, FileJson } from 'lucide-react';

import { Button } from '@/components/ui/Button.tsx';
import { downloadDossier, saveBlob } from '@/lib/dossier.ts';
import type { Candidate } from '@/types/schemas.ts';

export function ExportButtons({ candidate }: { candidate: Candidate }) {
  const [isExporting, setIsExporting] = useState(false);
  const id = candidate.candidate_id;

  const handlePdf = async () => {
    setIsExporting(true);
    await downloadDossier(id);
    setIsExporting(false);
  };

  return (
    <>
      <Button icon={<Download />} isBusy={isExporting} onClick={() => void handlePdf()}>
        PDF dossier
      </Button>
      <Button
        icon={<FileJson />}
        onClick={() =>
          saveBlob(
            new Blob([JSON.stringify(candidate, null, 2)], { type: 'application/json' }),
            `candidate-${id}.json`
          )
        }
      >
        JSON
      </Button>
    </>
  );
}
