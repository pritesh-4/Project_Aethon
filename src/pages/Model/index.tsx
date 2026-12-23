import { useEffect, useState } from 'react';

import { FactList } from '@/components/FactList.tsx';
import { PageHeader } from '@/components/PageHeader.tsx';
import { Flow, Reader, State, type ReaderSection } from '@/components/Reader.tsx';
import { LinkButton } from '@/components/ui/Button.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { api, isDemoMode } from '@/lib/api.ts';
import type { HealthStatus } from '@/types/schemas.ts';

import { CONFUSION_MATRIX, FALSE_POSITIVE_SOURCES, MORPHOLOGY_CLASSES } from './data/modelData.ts';

const SUM = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Precision, recall and F1 of one class, from the counts themselves. */
function classScores(index: number) {
  const correct = CONFUSION_MATRIX[index][index];
  const support = SUM(CONFUSION_MATRIX[index]);
  const precision = correct / SUM(CONFUSION_MATRIX.map((row) => row[index]));
  const recall = correct / support;
  return {
    correct,
    support,
    precision,
    recall,
    f1: (2 * precision * recall) / (precision + recall),
  };
}

function ServerState() {
  const [health, setHealth] = useState<HealthStatus | 'offline' | null>(null);
  useEffect(() => {
    let isMounted = true;
    api
      .getHealth()
      .then((result) => isMounted && setHealth(result))
      .catch(() => isMounted && setHealth('offline'));
    return () => {
      isMounted = false;
    };
  }, []);
  if (isDemoMode()) return <>local demonstration mode</>;
  if (!health) return <>checking the connection</>;
  return health === 'offline' ? <>not reachable</> : <>online, version {health.version}</>;
}

const SECTIONS: ReaderSection[] = [
  {
    id: 'approach',
    label: 'Approach',
    title: 'How do we detect something we do not know the shape of?',
    body: (
      <>
        <p>
          A standard classifier asks <strong>“What is this?”</strong> and attempts to force
          uncataloged phenomena into predefined taxonomy. AETHON operates under a different
          assumption: <strong>“What here differs from the rest of the data?”</strong> It measures
          what is usual within an observation and picks out the parts that are not.
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Method</th>
                <th>Its question</th>
                <th>What that means</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Standard classification</th>
                <td>“What is this?”</td>
                <td>
                  Constrained to pre-defined classes, existing catalogs, and historical training
                  labels. Blind to novel morphology.
                </td>
              </tr>
              <tr>
                <th scope="row">Anomaly isolation</th>
                <td>“Does this belong?”</td>
                <td>Compares each part of an observation with the rest of the same observation.</td>
              </tr>
              <tr>
                <th scope="row">Human review</th>
                <td>“What could explain it?”</td>
                <td>
                  Rules and ON/OFF pointings sort out likely interference. A person decides about
                  the rest.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <h3>Detectors in use</h3>
        <Flow
          label="Detectors in use"
          steps={[
            ['Baseline statistics', 'Robust z-score over 11 features per window'],
            ['Isolation Forest', '100 trees over the same 11 features'],
            ['Drift integration', 'Sums power along straight drift paths'],
          ]}
        />
      </>
    ),
  },
  {
    id: 'scope',
    label: 'What runs and what does not',
    lead: 'The detectors analyse observations. The neural network is an experiment.',
    body: (
      <>
        <div className="pair">
          <div>
            <h3>
              Detection pipeline: <State kind="done">in use</State>
            </h3>
            <p>
              Runs on the server for every analysis. Three detectors search the whole file for power
              that differs from the rest, without a list of known signals.
            </p>
            <FactList
              rows={[
                [
                  'Statistical baseline',
                  'Robust z-score over 11 features per window, flagged at 2.3',
                ],
                ['Isolation Forest', '100 trees over the same 11 features'],
                [
                  'Drift integration',
                  'Power summed along straight drift paths, then a drift rate with its uncertainty',
                ],
                ['Called', 'During observation analysis and candidate triage'],
                ['Server', <ServerState key="server" />],
              ]}
            />
          </div>
          <div>
            <h3>
              Spectrogram CNN: <State kind="partial">offline prototype</State>
            </h3>
            <p>
              A lightweight 2D convolutional neural network developed and verified offline for
              morphological categorization of pre-sliced time-frequency spectrogram tiles. Designed
              for controlled morphology research.
            </p>
            <FactList
              rows={[
                [
                  'Architecture',
                  '3-stage Conv2D, BatchNorm, AdaptiveAvgPool and MLP head (47,285 parameters)',
                ],
                ['Input', '32 × 32 normalized time-frequency spectrogram patches'],
                ['Inference', 'Not connected to live FastAPI inference (strictly offline)'],
                ['Boundary', 'Research model; uploading an observation does not invoke the CNN'],
              ]}
            />
          </div>
        </div>
        <div className="aside">
          <p>
            <strong>The CNN does not find candidates.</strong> Its two sections describe an
            experiment on synthetic images. To find candidates, AETHON uses only the statistical
            baseline, the Isolation Forest and drift integration.
          </p>
        </div>
      </>
    ),
  },
  {
    id: 'cnn',
    label: 'The experimental CNN',
    title: 'Implemented model architecture: SpectrogramCNN',
    lead: 'Lightweight 2D convolutional neural network for synthetic spectrogram tile morphology classification. PyTorch 2.14 on the CPU.',
    body: (
      <>
        <FactList
          rows={[
            ['Input tile', '32 × 32, time × frequency'],
            ['Parameters', '47,285, all trainable'],
            ['Convolution stages', '3, with BatchNorm and pooling'],
            ['Target classes', '5 morphology types'],
            ['Pooling', 'MaxPool(2×2) and AdaptiveAvgPool(4×4)'],
            ['Regularization', 'Dropout (p = 0.2) and weight decay (1e-4)'],
          ]}
        />
        <h3>Layer by layer</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Stage</th>
                <th>Layer</th>
                <th>Then</th>
                <th>Output</th>
              </tr>
            </thead>
            <tbody>
              {[
                [
                  'Convolution',
                  'Conv(1→16, 3×3, pad 1)',
                  'BatchNorm2d, ReLU, MaxPool(2×2)',
                  '(16, 16, 16)',
                ],
                [
                  'Convolution',
                  'Conv(16→32, 3×3, pad 1)',
                  'BatchNorm2d, ReLU, MaxPool(2×2)',
                  '(32, 8, 8)',
                ],
                [
                  'Refinement',
                  'Conv(32→32, 3×3, pad 1)',
                  'BatchNorm2d, ReLU, AdaptiveAvgPool(4, 4)',
                  '(32, 4, 4)',
                ],
                [
                  'Classification head',
                  'Flatten (512), Dropout(0.2), Linear(512→64)',
                  'ReLU, Linear(64→5)',
                  'Class logits',
                ],
              ].map(([stage, layer, then, output]) => (
                <tr key={layer}>
                  <th scope="row">{stage}</th>
                  <td>
                    <code>{layer}</code>
                  </td>
                  <td>
                    <code>{then}</code>
                  </td>
                  <td>
                    <code>{output}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>Synthetic signal morphology classes</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Class</th>
                <th>Description</th>
                <th>Morphological signature</th>
              </tr>
            </thead>
            <tbody>
              {MORPHOLOGY_CLASSES.map((cls) => (
                <tr key={cls.name}>
                  <th scope="row">
                    {cls.label}
                    <br />
                    <code>{cls.name}</code>
                  </th>
                  <td>{cls.description}</td>
                  <td>{cls.morphology}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="aside">
          <p>
            <strong>Scientific morphology scope.</strong> These output classes represent simplified
            synthetic signal morphology categories generated for controlled machine learning
            experimentation. They are not physical source-identification labels (such as pulsars,
            masers, or planetary transmitters) and do not constitute proof of extraterrestrial
            technological origin.
          </p>
        </div>
      </>
    ),
  },
  {
    id: 'evaluation',
    label: 'Test of the CNN',
    title: 'Experimental evaluation on a synthetic benchmark',
    lead: 'Empirical evaluation results measured on an independently split controlled synthetic spectrogram dataset.',
    body: (
      <>
        <div className="aside">
          <h3>Scope and limitation</h3>
          <p>
            “These results were measured on a small, independently split synthetic dataset with five
            generated signal families. They do not establish generalization to real telescope
            recordings, detection performance on astronomical observations, or reliable rejection of
            real radio-frequency interference.”
          </p>
          <p>
            These figures represent benchmark metrics on synthetic tiles and do not reflect
            production discovery rates, real-world observational accuracy, or astronomical candidate
            validation. In accordance with AETHON's scientific integrity principles, no unmeasured
            inference latency, noise robustness thresholds, deployment availability, or
            astrophysical confidence scores are claimed.
          </p>
        </div>
        <div className="pair">
          <div>
            <h3>Result on the held-out tiles</h3>
            <FactList
              rows={[
                ['Test accuracy', '100%, 75 of 75 synthetic tiles'],
                ['Macro F1', '1.000, balanced across 5 classes'],
                ['Test loss', '0.0046, cross-entropy'],
              ]}
            />
          </div>
          <div>
            <h3>Data and training</h3>
            <FactList
              rows={[
                ['Training', '350 examples, 70 per class'],
                ['Validation', '75 examples, 15 per class (early stopping)'],
                ['Test', '75 examples, 15 per class (unseen during tuning)'],
                ['Training run', 'Seed 42, Adam (lr = 1e-3), batch size 32, 29 epochs'],
              ]}
            />
          </div>
        </div>
        <h3>Results by class</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Class</th>
                <th>Precision</th>
                <th>Recall</th>
                <th>F1</th>
                <th>Correct</th>
              </tr>
            </thead>
            <tbody>
              {MORPHOLOGY_CLASSES.map((cls, index) => {
                const { precision, recall, f1, correct, support } = classScores(index);
                return (
                  <tr key={cls.name}>
                    <th scope="row">{cls.label}</th>
                    <td>{precision.toFixed(2)}</td>
                    <td>{recall.toFixed(2)}</td>
                    <td>{f1.toFixed(3)}</td>
                    <td>
                      {correct} of {support}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <h3>Confusion matrix</h3>
        <p>
          Rows represent true ground-truth classes; columns represent predicted classes. Diagonal
          entries confirm perfect isolation across the 75 held-out synthetic test instances.
        </p>
        <div className="scroll">
          <table className="max-w-xl">
            <thead>
              <tr>
                <th>True class</th>
                {MORPHOLOGY_CLASSES.map((cls) => (
                  <th key={cls.name} scope="col">
                    {cls.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CONFUSION_MATRIX.map((row, index) => (
                <tr key={MORPHOLOGY_CLASSES[index].name}>
                  <th scope="row">{MORPHOLOGY_CLASSES[index].label}</th>
                  {row.map((value, column) => (
                    <td
                      key={MORPHOLOGY_CLASSES[column].name}
                      className={
                        value > 0
                          ? 'bg-scientific px-0! text-center font-mono text-white'
                          : 'px-0! text-center font-mono text-ink-secondary'
                      }
                    >
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>Repeat it</h3>
        <FactList
          rows={[
            ['Dataset', 'backend/scripts/prepare_cnn_dataset.py'],
            ['Training', 'backend/scripts/train_cnn_classifier.py'],
            ['Report', 'backend/data/cnn_models/training_report.json'],
          ]}
        />
      </>
    ),
  },
  {
    id: 'false-positives',
    label: 'False positives',
    title: 'False positives and empirical reality',
    lead: 'In high-cadence radio astronomy, statistical deviations are frequent. Scientific rigor demands isolating true physical emission from systematic instrumentation artifacts.',
    body: (
      <>
        {FALSE_POSITIVE_SOURCES.map((source) => (
          <section key={source.id} className="space-y-1.5">
            <h3>{source.title}</h3>
            <p>{source.description}</p>
            <p>
              <strong>Origin:</strong> {source.origin}
            </p>
            <p>
              <strong>What AETHON does:</strong> {source.mitigation}
            </p>
          </section>
        ))}
        <h3>Algorithms isolate mathematical deviations. Observers confirm physical reality.</h3>
        <p>
          Machine learning models excel at identifying subtle statistical outliers across terabyte
          data streams, but an algorithm cannot declare a discovery. AETHON screens raw inputs into
          prioritized queues so human researchers can conduct verification campaigns.
        </p>
        <p>
          AETHON does not declare definitive discoveries. It isolates anomalous candidate signals
          from astronomical noise baselines for researcher review and multi-telescope validation.
        </p>
      </>
    ),
  },
];

export default function ModelPage() {
  return (
    <PageTransition>
      <PageHeader
        title="Method"
        description="How AETHON searches an observation, and what its results can and cannot tell you."
        actions={
          <>
            <LinkButton to="/candidates">Candidates</LinkButton>
            <LinkButton variant="primary" to="/discover">
              Start a search
            </LinkButton>
          </>
        }
      />
      <Reader sections={SECTIONS} />
    </PageTransition>
  );
}
