import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { PageHeader } from '@/components/PageHeader.tsx';
import { Reader } from '@/components/Reader.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';

import { EVIDENCE_SECTIONS } from './sections/evidence.tsx';
import { PROJECT_SECTIONS } from './sections/project.tsx';
import { PURPOSE_SECTIONS } from './sections/purpose.tsx';
import { STATUS_SECTION, SYSTEM_SECTIONS } from './sections/system.tsx';

const REPOSITORY = 'https://github.com/pritesh-4/Project_Aethon';
const TITLE = 'AETHON: AI-Assisted Discovery of Anomalous Astronomical Radio Signatures';
const CITATIONS = {
  BibTeX: `@misc{aethon2026,
  title={${TITLE}},
  author={Project AETHON},
  year={2026},
  howpublished={\\url{${REPOSITORY}}},
  note={Research Prototype Dossier ATR-2026-W01}
}`,
  APA: `Project AETHON. (2026). ${TITLE} (Research Dossier ATR-2026-W01). Retrieved from ${REPOSITORY}`,
};
type Format = keyof typeof CITATIONS;

const [SUMMARY, ...PURPOSE] = PURPOSE_SECTIONS;
const SECTIONS = [
  SUMMARY,
  STATUS_SECTION,
  ...PURPOSE,
  ...SYSTEM_SECTIONS,
  ...EVIDENCE_SECTIONS,
  ...PROJECT_SECTIONS,
];

function Cite() {
  const [copied, setCopied] = useState<Format | null>(null);
  const [error, setError] = useState(false);

  const handleCopy = async (format: Format) => {
    try {
      await navigator.clipboard.writeText(CITATIONS[format]);
      setError(false);
      setCopied(format);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setError(true);
    }
  };

  return (
    <div className="border-t border-border-default pt-4">
      <h2 className="mb-2 text-[13px] font-medium">Cite this document</h2>
      <div className="flex gap-2">
        {(Object.keys(CITATIONS) as Format[]).map((format) => (
          <Button
            key={format}
            size="sm"
            icon={copied === format ? <Check /> : <Copy />}
            onClick={() => void handleCopy(format)}
          >
            {format}
          </Button>
        ))}
      </div>
      <p role="status" className="mt-1.5 min-h-5 text-[13px] text-ink-secondary">
        {error ? 'The browser did not allow copying.' : copied && `${copied} citation copied`}
      </p>
      <a href={REPOSITORY} target="_blank" rel="noreferrer" className="link text-[13px]">
        Source code on GitHub
      </a>
    </div>
  );
}

export default function AboutPage() {
  return (
    <PageTransition>
      <PageHeader
        title="AI-assisted discovery of anomalous astronomical radio signatures"
        tabTitle="About"
        description="An open-set anomaly discovery framework for screening, prioritizing, and investigating uncatalogued spectrotemporal deviations in high-cadence astronomical radio surveys."
      />
      <Reader sections={SECTIONS} aside={<Cite />} />
    </PageTransition>
  );
}
