import { FactList } from '@/components/FactList.tsx';
import { ExportButtons } from '@/components/ExportButtons.tsx';
import { RecordTrail } from '@/components/RecordTrail.tsx';
import { ReviewActions, ReviewHistory } from '@/components/ReviewActions.tsx';
import { ScoreParts } from '@/components/ScoreParts.tsx';
import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { PriorityTag, ReviewStatus, SyntheticTag } from '@/components/tags.tsx';
import { LinkButton } from '@/components/ui/Button.tsx';
import { Section } from '@/components/ui/Section.tsx';
import { SidePanel } from '@/components/ui/SidePanel.tsx';
import { candidateFacts, factRows, formatMHz } from '@/lib/candidates.ts';
import type { Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

export function CandidatePanel({
  candidate,
  observation,
  onClose,
}: {
  candidate: Candidate;
  observation: ObservationRecordResponse | undefined;
  onClose: () => void;
}) {
  const facts = candidateFacts(candidate);
  const id = candidate.candidate_id;
  return (
    <SidePanel
      label="Candidate details"
      onClose={onClose}
      title={
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-base font-medium">{formatMHz(facts.frequencyMHz, id)}</h2>
            <PriorityTag priority={facts.priority} />
            {candidate.is_synthetic && <SyntheticTag />}
          </div>
          <p className="mt-0.5 font-mono text-xs break-all text-ink-secondary">{id}</p>
        </>
      }
    >
      <div className="space-y-4 pb-6">
        {observation && <RecordTrail observation={observation} candidate={candidate} />}
        <SpectrogramView
          observationId={candidate.source_observation_ids[0]}
          region={candidate.target_region}
          driftRateHzPerSec={facts.driftRateHzPerSec}
          heightClass="h-[230px]"
        />
        {facts.matchesInterference && facts.interferenceNote && (
          <p className="text-[13px] text-attention-ink">{facts.interferenceNote}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <LinkButton variant="primary" to={`/analysis/${id}`}>
            Open the analysis
          </LinkButton>
          <ExportButtons candidate={candidate} />
        </div>
      </div>
      <Section title="Decision" actions={<ReviewStatus status={candidate.status} />}>
        <ReviewActions key={id} candidate={candidate} />
      </Section>
      <Section title="Measurements">
        <FactList rows={factRows(facts).slice(1)} />
      </Section>
      {candidate.current_assessment && (
        <Section title="Priority score" note="A triage aid, not a probability.">
          <ScoreParts assessment={candidate.current_assessment} />
        </Section>
      )}
      <Section title="Past decisions" className="pb-2">
        <ReviewHistory candidate={candidate} />
      </Section>
    </SidePanel>
  );
}
