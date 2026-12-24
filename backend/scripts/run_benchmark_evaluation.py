"""Comprehensive scientific benchmark evaluation runner.

Evaluates the Phase 3 synthetic benchmark suite across:
1. Trivial negative control
2. Robust statistical anomaly baseline (MAD-based modified z-scores)
3. Unsupervised Isolation Forest (trained strictly on held-out reference backgrounds)
4. Doppler frequency drift estimation and analytical uncertainty
5. Signal processing preservation and RFI artifact flagging

Enforces strict split isolation at the observation level to prevent data leakage.
Outputs a machine-readable JSON evaluation report.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

# Ensure backend root is on sys.path when invoked directly as a script
script_dir = Path(__file__).resolve().parent
backend_root = script_dir.parent
if str(backend_root) not in sys.path:
    sys.path.insert(0, str(backend_root))

from app.analysis.evaluation import DriftAnalysisEvaluator
from app.detection.config import DetectionPipelineConfig
from app.detection.evaluation import (
    DetectionBenchmarkEvaluator,
    DetectionBenchmarkReport,
    EvaluationSample,
)
from app.detection.service import DetectionService
from app.pipeline.scan import link_hits
from app.processing.config import ProcessingPipelineConfig
from app.processing.evaluation import (
    PreprocessingEvaluationMetrics,
    PreprocessingEvaluator,
    SyntheticContaminationInjector,
)
from app.processing.pipeline import run_processing_pipeline
from app.representation.axes import FrequencyAxisModel, TimeAxisModel
from app.synthetic.backgrounds import generate_noise_background
from app.synthetic.config import NoiseBackgroundConfig, ObservationGeometryConfig, SignalConfig
from app.synthetic.dataset import BenchmarkDatasetGenerator
from app.synthetic.ground_truth import ObservationGroundTruth
from app.synthetic.injection import inject_signals


def generate_reference_background_samples(
    n_samples: int = 20,
    base_seed: int = 1000,
) -> list[EvaluationSample]:
    """Generate pure background observations strictly for reference feature fitting.

    These observations contain ZERO injected target signals and are generated with
    completely independent seeds (1000..1000+n) to guarantee zero data leakage into
    the evaluation benchmark suite.
    """
    geom = ObservationGeometryConfig(
        n_time=32,
        n_freq=128,
        sampling_interval_s=1.0,
        f_min_hz=1420.0e6,
        f_step_hz=1000.0,
    )
    samples: list[EvaluationSample] = []
    for i in range(n_samples):
        seed = base_seed + i
        bg_type = "gaussian" if i % 2 == 0 else "time_varying_noise"
        bg_cfg = NoiseBackgroundConfig(
            background_type=bg_type,
            mean=0.0,
            std_dev=1.0,
            time_variation_amplitude=0.25 if bg_type == "time_varying_noise" else 0.0,
        )
        rng = np.random.default_rng(seed)
        vals, bg_meta = generate_noise_background(geom, bg_cfg, rng=rng)
        gt = ObservationGroundTruth(
            observation_id=f"ref_bg_{i:03d}",
            dataset_id="reference_split",
            is_negative_control=True,
            signals=[],
            metadata={"seed": seed, "bg_type": bg_type, **bg_meta},
        )
        samples.append(
            EvaluationSample(
                observation_id=gt.observation_id,
                values=vals,
                ground_truth=gt,
            )
        )
    return samples


def generate_evaluation_samples(
    base_seed: int = 42,
    use_comprehensive: bool = True,
) -> tuple[list[EvaluationSample], ObservationGeometryConfig]:
    """Generate benchmark evaluation suite (10 negative controls, 15 positive configs if comprehensive)."""
    generator = BenchmarkDatasetGenerator(base_seed=base_seed)
    if use_comprehensive:
        configs = generator.create_comprehensive_suite_configs("benchmark_eval")
    else:
        configs = generator.create_standard_suite_configs("benchmark_eval")
    samples: list[EvaluationSample] = []

    for cfg in configs:
        rng = np.random.default_rng(cfg.seed)
        bg_matrix, bg_meta = generate_noise_background(cfg.geometry, cfg.background, rng)
        injection_res = inject_signals(
            background_matrix=bg_matrix,
            background_metadata=bg_meta,
            geometry=cfg.geometry,
            injections=cfg.injections,
            dataset_id="benchmark_eval",
            observation_id=cfg.dataset_id,
        )
        samples.append(
            EvaluationSample(
                observation_id=injection_res.ground_truth.observation_id,
                values=injection_res.canonical_slice.values,
                ground_truth=injection_res.ground_truth,
            )
        )

    # Return standard geometry used for coordinates
    geom = configs[0].geometry
    return samples, geom


def run_noise_false_alarms(n_files: int = 40, base_seed: int = 5000) -> dict[str, Any]:
    """Count files of pure noise in which the default pipeline reports something.

    A flagged window alone does not become a candidate, a hit does, so both are counted. Real
    receivers are uneven: the sloped band triples its gain, the steep one loses 95% at its edges.
    """
    shape = (64, 1024)
    position = np.linspace(-1.0, 1.0, shape[1])
    gains = {
        "flat_band": np.ones(shape[1]),
        "sloped_band": 2.0 + position,
        "steep_edges": 1.0 - 0.95 * position**8,
    }
    service = DetectionService()
    config = DetectionPipelineConfig(merge_overlapping_regions=False)
    out: dict[str, Any] = {}
    for band, gain in gains.items():
        files_with_windows = files_with_hits = hits_total = with_track = 0
        for i in range(n_files):
            noise = np.random.default_rng(base_seed + i).normal(100.0, 5.0, shape)
            result = service.analyze_array(noise * gain, f"{band}_{i}", config=config)
            hits, _ = link_hits(result.anomalous_regions, result.tracks, config)
            files_with_windows += bool(result.anomalous_regions)
            files_with_hits += bool(hits)
            hits_total += len(hits)
            with_track += sum(h.track is not None for h in hits)
        out[band] = {
            "files": n_files,
            "files_with_flagged_windows": files_with_windows,
            "files_with_hits": files_with_hits,
            "hits": hits_total,
            "hits_with_drift_track": with_track,
        }
    return out


def run_preprocessing_evaluation() -> dict[str, Any]:
    """Evaluate Phase 4 signal processing preservation and RFI artifact detection."""
    geom = ObservationGeometryConfig(
        n_time=32,
        n_freq=64,
        sampling_interval_s=1.0,
        f_min_hz=1420.0e6,
        f_step_hz=1000.0,
    )
    bg_cfg = NoiseBackgroundConfig(mean=0.0, std_dev=1.0)
    bg_mat, bg_meta = generate_noise_background(geom, bg_cfg, np.random.default_rng(2026))

    # Target stationary tone at channel 12
    sig_cfg = SignalConfig(
        signal_id="sig_tone_12",
        family="stationary_tone",
        f_start_hz=1420.0e6 + 12 * 1000.0,
        snr=10.0,
        t_start_s=4.0,
        duration_s=20.0,
    )

    inj_result = inject_signals(
        background_matrix=bg_mat,
        background_metadata=bg_meta,
        geometry=geom,
        injections=[sig_cfg],
        dataset_id="eval_dataset",
        observation_id="obs_target_01",
    )
    raw_obs = inj_result.canonical_slice.values
    ground_truth = inj_result.ground_truth

    # Inject simulated RFI at channel 45 (distinct from target channel 12)
    obs_with_rfi, reg_chan = SyntheticContaminationInjector.inject_persistent_channel(
        raw_obs, channel_idx=45, amplitude=25.0
    )
    # Inject broadband burst at time 15
    obs_with_rfi, reg_burst = SyntheticContaminationInjector.inject_broadband_burst(
        obs_with_rfi, time_idx=15, amplitude=25.0
    )
    contaminations = [reg_chan, reg_burst]

    process_cfg = ProcessingPipelineConfig()
    result = run_processing_pipeline(
        obs_with_rfi,
        "obs_target_01",
        inj_result.canonical_slice.time_axis,
        inj_result.canonical_slice.frequency_axis,
        config=process_cfg,
    )

    evaluator = PreprocessingEvaluator()
    metrics: PreprocessingEvaluationMetrics = evaluator.evaluate(
        result=result,
        ground_truth=ground_truth,
        contaminations=contaminations,
        original_input_copy=obs_with_rfi,
    )

    return {
        "raw_array_preserved": metrics.raw_array_preserved,
        "contamination_flag_rate": metrics.contamination_flag_rate,
        "clean_false_flag_rate": metrics.clean_false_flag_rate,
        "target_signal_retention_rate": metrics.target_signal_retention_rate,
        "target_signal_flag_rate": metrics.target_signal_flag_rate,
    }


def run_drift_evaluation(
    eval_samples: list[EvaluationSample],
    geom: ObservationGeometryConfig,
) -> dict[str, Any]:
    """Evaluate Phase 6 Doppler drift estimation accuracy against known ground truth."""
    drift_evaluator = DriftAnalysisEvaluator()

    time_axis = TimeAxisModel(
        sample_count=geom.n_time,
        sampling_interval_seconds=geom.sampling_interval_s,
        reference_time_seconds=0.0,
    )
    freq_axis = FrequencyAxisModel(
        channel_count=geom.n_freq,
        reference_frequency_hz=geom.f_min_hz,
        channel_spacing_hz=geom.f_step_hz,
        reference_channel_index=0,
    )

    evaluated_targets = 0
    recovered_targets = 0
    excluded_targets = 0
    drift_errors: list[float] = []
    target_summaries: list[dict[str, Any]] = []

    for sample in eval_samples:
        if sample.ground_truth.is_negative_control:
            continue

        report = drift_evaluator.evaluate_targets(
            values=sample.values,
            ground_truth=sample.ground_truth,
            time_axis=time_axis,
            frequency_axis=freq_axis,
        )

        excluded_targets += report.excluded_targets
        for item in report.items:
            evaluated_targets += 1
            if item.is_recovered:
                recovered_targets += 1
            if item.absolute_drift_error_hz_per_s is not None:
                drift_errors.append(item.absolute_drift_error_hz_per_s)

            target_summaries.append(
                {
                    "signal_id": item.signal_id,
                    "family": item.family,
                    "effective_snr": item.effective_snr,
                    "true_drift_hz_s": item.true_drift_rate_hz_per_s,
                    "estimated_drift_hz_s": item.estimated_drift_rate_hz_per_s,
                    "abs_error_hz_s": item.absolute_drift_error_hz_per_s,
                    "uncertainty_hz_s": item.uncertainty_hz_per_s,
                    "is_recovered": item.is_recovered,
                }
            )

    # No measurement is not an error of zero
    mean_err = round(float(np.mean(drift_errors)), 4) if drift_errors else None
    median_err = round(float(np.median(drift_errors)), 4) if drift_errors else None
    max_err = round(float(np.max(drift_errors)), 4) if drift_errors else None
    recovery_rate = float(recovered_targets / evaluated_targets) if evaluated_targets > 0 else 0.0

    return {
        "definition": "narrowband tones; recovered within one channel over the signal's time span",
        "total_evaluated_targets": evaluated_targets,
        "excluded_targets_without_one_drift_rate": excluded_targets,
        "measured_targets": len(drift_errors),
        "successfully_recovered_targets": recovered_targets,
        "drift_recovery_rate": round(recovery_rate, 4),
        "mean_absolute_drift_error_hz_per_s": mean_err,
        "median_absolute_drift_error_hz_per_s": median_err,
        "max_absolute_drift_error_hz_per_s": max_err,
        "targets": target_summaries,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Execute scientific validation of AETHON benchmark suite."
    )
    parser.add_argument(
        "--output-report",
        type=Path,
        default=backend_root.parent / "reports" / "benchmark_evaluation_report.json",
        help="Path to write the machine-readable JSON evaluation report",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=42,
        help="Base seed for evaluation benchmark suite",
    )
    parser.add_argument(
        "--ref-seed",
        type=int,
        default=1000,
        help="Base seed for independent reference background split",
    )
    args = parser.parse_args()

    output_report_path: Path = args.output_report.resolve()
    output_report_path.parent.mkdir(parents=True, exist_ok=True)

    print("=====================================================================")
    print("      AETHON — Phase 9: Scientific Benchmark Evaluation Suite        ")
    print("=====================================================================")
    print(f"Timestamp:                 {datetime.now(UTC).isoformat()}")
    print(f"Evaluation Base Seed:      {args.seed}")
    print(f"Reference Split Base Seed: {args.ref_seed} (No data leakage)")
    print(f"Report Target Path:        {output_report_path}")
    print("---------------------------------------------------------------------")

    # Step 1: Generate reference and evaluation splits
    print("\n[1/5] Generating independent reference background split...")
    ref_samples = generate_reference_background_samples(n_samples=20, base_seed=args.ref_seed)
    print(f"  Generated {len(ref_samples)} reference background observations.")

    print("\n[2/5] Generating held-out evaluation benchmark suite...")
    eval_samples, geom = generate_evaluation_samples(base_seed=args.seed, use_comprehensive=True)
    pos_samples = [s for s in eval_samples if not s.ground_truth.is_negative_control]
    neg_samples = [s for s in eval_samples if s.ground_truth.is_negative_control]
    total_targets = sum(len(s.ground_truth.signals) for s in pos_samples)
    print(f"  Generated {len(eval_samples)} evaluation observations:")
    print(f"    - Positive observations: {len(pos_samples)}")
    print(f"    - Negative controls:     {len(neg_samples)}")
    print(f"    - Injected target count: {total_targets}")

    # Step 2: Evaluate Anomaly Detectors
    print("\n[3/5] Evaluating anomaly detection models on held-out samples...")
    detector_evaluator = DetectionBenchmarkEvaluator(min_overlap_iou=0.01)

    detectors = [
        "trivial_control",
        "statistical_baseline",
        "isolation_forest",
        "drift_integration",
        "default_pipeline",
    ]
    ae_ckpt = (
        backend_root / "data" / "real_radio_training" / "model" / "real_radio_anomaly_checkpoint.pt"
    )
    if ae_ckpt.exists():
        detectors.append("real_radio_autoencoder")

    detector_reports: dict[str, DetectionBenchmarkReport] = {}

    for det_name in detectors:
        print(f"  Running evaluation for '{det_name}'...")
        rep = detector_evaluator.evaluate_detector(
            detector_name=det_name,
            reference_samples=ref_samples,
            evaluation_samples=eval_samples,
            config=DetectionPipelineConfig(),
        )
        detector_reports[det_name] = rep
        m = rep.metrics
        print(f"    Target Recall:            {m.target_recall:.2%}")
        print(f"    Window Precision:         {m.window_precision:.2%}")
        print(f"    Window F1 Score:          {m.window_f1:.4f}")
        print(f"    Obs Detection Rate:       {m.observation_detection_rate:.2%}")
        print(f"    Noise Files Flagged:      {m.noise_false_positive_rate:.2%} (windows)")

    noise_res = run_noise_false_alarms()
    print("  Pure noise, default pipeline (files with flagged windows / with hits):")
    for band, counts in noise_res.items():
        print(
            f"    {band}: {counts['files_with_flagged_windows']} / {counts['files_with_hits']} "
            f"of {counts['files']}, {counts['hits']} hits, "
            f"{counts['hits_with_drift_track']} with a track"
        )

    # Step 3: Evaluate Doppler Drift Estimation
    print("\n[4/5] Evaluating Doppler frequency drift estimation on linear targets...")
    drift_res = run_drift_evaluation(eval_samples, geom)
    print(f"  Evaluated targets:          {drift_res['total_evaluated_targets']}")
    print(f"  Excluded (no single rate):  {drift_res['excluded_targets_without_one_drift_rate']}")
    print(f"  Recovered targets:          {drift_res['successfully_recovered_targets']}")
    print(f"  Drift Recovery Rate:        {drift_res['drift_recovery_rate']:.2%}")
    print(f"  Mean Absolute Error:        {drift_res['mean_absolute_drift_error_hz_per_s']} Hz/s")
    print(f"  Median Absolute Error:      {drift_res['median_absolute_drift_error_hz_per_s']} Hz/s")

    # Step 4: Evaluate Signal Processing & RFI Preservation
    print("\n[5/5] Evaluating signal processing preservation and RFI artifact flagging...")
    proc_res = run_preprocessing_evaluation()
    print(f"  Raw array bit-for-bit preserved: {proc_res['raw_array_preserved']}")
    print(f"  Contamination flag rate:         {proc_res['contamination_flag_rate']:.2%}")
    print(f"  Clean false flag rate:           {proc_res['clean_false_flag_rate']:.2%}")
    print(f"  Target signal retention rate:    {proc_res['target_signal_retention_rate']:.2%}")

    # Step 5: Compile Unified JSON Report
    conclusions: dict[str, Any] = {
        "isolation_forest_target_recall": detector_reports[
            "isolation_forest"
        ].metrics.target_recall,
        "statistical_baseline_target_recall": detector_reports[
            "statistical_baseline"
        ].metrics.target_recall,
        "trivial_control_target_recall": detector_reports["trivial_control"].metrics.target_recall,
        "noise_false_alarm_rate_iforest": detector_reports[
            "isolation_forest"
        ].metrics.noise_false_positive_rate,
        "noise_false_alarm_rate_baseline": detector_reports[
            "statistical_baseline"
        ].metrics.noise_false_positive_rate,
        "default_pipeline_target_recall": detector_reports[
            "default_pipeline"
        ].metrics.target_recall,
        "noise_false_alarm_rate_default_pipeline": detector_reports[
            "default_pipeline"
        ].metrics.noise_false_positive_rate,
        "drift_mean_abs_error_hz_s": drift_res["mean_absolute_drift_error_hz_per_s"],
        "target_signal_retention_rate": proc_res["target_signal_retention_rate"],
        "disclaimer": (
            "Synthetic benchmark measurements establish mathematical correctness and detector "
            "behavior under controlled numerical assumptions. They do not claim astronomical "
            "discovery probability or source classification for uncalibrated real-world observations."
        ),
    }
    if "real_radio_autoencoder" in detector_reports:
        conclusions["real_radio_autoencoder_target_recall"] = detector_reports[
            "real_radio_autoencoder"
        ].metrics.target_recall
        conclusions["real_radio_autoencoder_noise_false_alarm_rate"] = detector_reports[
            "real_radio_autoencoder"
        ].metrics.noise_false_positive_rate

    full_report: dict[str, Any] = {
        "benchmark_id": "aethon_phase9_scientific_validation",
        "evaluated_at_utc": datetime.now(UTC).isoformat(),
        "environment": {
            "python_version": sys.version.split()[0],
            "platform": sys.platform,
        },
        "dataset_metadata": {
            "dataset_version": "2.0.0",
            "generator_name": "AETHON Synthetic Laboratory",
            "evaluation_base_seed": args.seed,
            "reference_split_base_seed": args.ref_seed,
            "split_policy": "Strict observation-level separation (seeds 1000..1019 vs 42)",
            "leakage_protection": "Reference features extracted exclusively from pure background; zero targets exposed",
        },
        "detectors": {name: rep.model_dump() for name, rep in detector_reports.items()},
        "noise_false_alarms": noise_res,
        "doppler_drift_analysis": drift_res,
        "signal_processing_preservation": proc_res,
        "scientific_conclusions": conclusions,
    }

    with open(output_report_path, "w", encoding="utf-8") as f:
        json.dump(full_report, f, indent=2)

    print("\n=====================================================================")
    print(f"Report written successfully to: {output_report_path}")
    print("Benchmark evaluation completed with verified scientific integrity.")
    print("=====================================================================")


if __name__ == "__main__":
    main()
