import { EVALUATION_BASELINES } from '../data/dossierData.ts';
import { TestTube } from 'lucide-react';

export function EvaluationStrategySection() {
  return (
    <section id="evaluation-strategy" className="space-y-6 scroll-mt-24">
      {/* Chapter Number & Title */}
      <div className="space-y-1 border-b border-[#E4E1D9] pb-3">
        <div className="font-mono text-xs text-[#376A9B] font-semibold tracking-wider uppercase">
          10 / Evaluation
        </div>
        <h2 className="text-2xl sm:text-3xl font-serif font-normal text-[#17202A] tracking-tight">
          Benchmark on Synthetic Signals
        </h2>
        <p className="text-xs text-[#7E8B96] font-mono">
          What was injected, what each detector found, and what the numbers do not show.
        </p>
      </div>

      {/* Methodology Exposition */}
      <div className="space-y-4 text-base text-[#56616A] leading-relaxed font-sans">
        <p>
          No confirmed technosignature exists to test against. AETHON is therefore measured on
          synthetic files: known signals are added to simulated noise, and the detectors never see
          where. A script in the repository repeats the test.
        </p>
      </div>

      {/* Synthetic Injection Protocol Card */}
      <div className="p-5 bg-[#FAF8F5] border border-[#D6D2C9] rounded-[2px] space-y-3">
        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[#17202A] uppercase tracking-wider border-b border-[#E4E1D9] pb-2">
          <TestTube className="h-4 w-4 text-[#376A9B]" />
          <span>What the benchmark contains</span>
        </div>
        <p className="text-xs text-[#56616A] leading-relaxed">
          25 small files made from simulated noise, not from telescope recordings:
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono">
          <div className="p-2.5 bg-[#F4F1EA] rounded-[2px] border border-[#E4E1D9]">
            <span className="text-[#7E8B96] block text-[10px]">FILES WITH SIGNALS</span>
            <span className="text-[#17202A]">15</span>
          </div>
          <div className="p-2.5 bg-[#F4F1EA] rounded-[2px] border border-[#E4E1D9]">
            <span className="text-[#7E8B96] block text-[10px]">NOISE-ONLY FILES</span>
            <span className="text-[#17202A]">10</span>
          </div>
          <div className="p-2.5 bg-[#F4F1EA] rounded-[2px] border border-[#E4E1D9]">
            <span className="text-[#7E8B96] block text-[10px]">SIGNALS</span>
            <span className="text-[#17202A]">17</span>
          </div>
          <div className="p-2.5 bg-[#F4F1EA] rounded-[2px] border border-[#E4E1D9]">
            <span className="text-[#7E8B96] block text-[10px]">SIGNAL TYPES</span>
            <span className="text-[#17202A]">Steady, drifting, burst, broadband</span>
          </div>
          <div className="p-2.5 bg-[#F4F1EA] rounded-[2px] border border-[#E4E1D9]">
            <span className="text-[#7E8B96] block text-[10px]">RANDOM SEED</span>
            <span className="text-[#17202A]">42</span>
          </div>
          <div className="p-2.5 bg-[#F4F1EA] rounded-[2px] border border-[#E4E1D9]">
            <span className="text-[#7E8B96] block text-[10px]">MEDIAN DRIFT ERROR</span>
            <span className="text-[#17202A]">0.07 Hz/s, 13 of 17 measured</span>
          </div>
        </div>

        <p className="text-[11.5px] text-[#7E8B96] pt-1">
          <strong>Limits:</strong> 17 signals are few, and real interference is harder than
          simulated noise. A good result here does not show how AETHON performs on a telescope.
        </p>
      </div>

      {/* Comparative Baselines Table */}
      <div className="space-y-3 pt-2">
        <h3 className="text-sm font-mono font-semibold text-[#17202A] uppercase tracking-wider">
          Results by detector
        </h3>

        <div className="overflow-x-auto border border-[#D6D2C9] rounded-[2px] bg-[#FAF8F5]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#EAE7E0] border-b border-[#D6D2C9] text-[#17202A] font-mono text-[11px]">
                <th className="py-2 px-3">Detector</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">How it works</th>
                <th className="py-2 px-3">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E1D9] text-[#56616A]">
              {EVALUATION_BASELINES.map((b) => (
                <tr key={b.name} className="hover:bg-[#F4F1EA] transition-colors">
                  <td className="py-2.5 px-3 font-medium text-[#17202A] font-sans whitespace-nowrap">
                    {b.name}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[#376A9B] whitespace-nowrap">
                    {b.type}
                  </td>
                  <td className="py-2.5 px-3 text-xs leading-relaxed">{b.mechanism}</td>
                  <td className="py-2.5 px-3 text-xs leading-relaxed">{b.roleInEvaluation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
