import { toast } from 'sonner';

import { api } from './api.ts';

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Downloads the PDF dossier and reports the outcome; it never falls back to another format. */
export async function downloadDossier(candidateId: string) {
  try {
    const blob = await api.downloadCandidatePdf(candidateId);
    if (blob.type && !/pdf|octet-stream/.test(blob.type)) {
      throw new Error(`The server sent ${blob.type} instead of a PDF.`);
    }
    saveBlob(blob, `candidate_${candidateId}_dossier.pdf`);
    toast.success(`Dossier for ${candidateId} downloaded`);
  } catch (error: unknown) {
    toast.error('The PDF was not created', { description: api.normalizeApiError(error).message });
  }
}
