"""Internal anomaly detection service orchestrating windowing, feature extraction, and scoring."""

import uuid
import warnings
from datetime import UTC, datetime
from typing import Any

import numpy as np
import sklearn

from app.detection.baseline import StatisticalBaselineDetector
from app.detection.config import DetectionPipelineConfig
from app.detection.exceptions import (
    EmptyAnalysisRegionError,
    InvalidDetectionConfigError,
)
from app.detection.features import (
    FEATURE_NAMES,
    FEATURE_SCHEMA_VERSION,
    extract_features_batch,
    extract_window_features,
    feature_dict_to_array,
)
from app.detection.isolation_forest import IsolationForestDetector
from app.detection.regions import merge_anomalous_windows
from app.detection.schemas import (
    AnalysisWindow,
    AnomalousRegion,
    DetectionEvidence,
    DetectionResult,
)
from app.detection.windows import generate_analysis_windows
from app.processing.dedoppler import DriftTrack, find_drift_tracks
from app.processing.models import QualityMask
from app.processing.statistics import dither_quantised
from app.representation.axes import FrequencyAxisModel, TimeAxisModel
from app.representation.models import CanonicalSlice

FEATURE_BATCH_SIZE = 1024
# Fewer rows cannot show what is usual for a channel, and faint signals at the edges would be lost
MIN_ROWS_FOR_CONSTANCY = 64


def _extract_features(
    window_tuples: list[tuple[AnalysisWindow, np.ndarray, np.ndarray]],
) -> tuple[list[AnalysisWindow], np.ndarray]:
    """Features for every usable window, batching the fully valid ones by shape."""
    rows: dict[int, np.ndarray] = {}
    batches: dict[tuple[int, ...], list[int]] = {}
    for idx, (meta, w_vals, w_mask) in enumerate(window_tuples):
        if meta.valid_sample_count == w_vals.size:
            batches.setdefault(w_vals.shape, []).append(idx)
        elif meta.valid_sample_count > 0:
            try:
                rows[idx] = feature_dict_to_array(extract_window_features(w_vals, w_mask))
            except EmptyAnalysisRegionError:
                continue

    for indices in batches.values():
        for start in range(0, len(indices), FEATURE_BATCH_SIZE):
            chunk = indices[start : start + FEATURE_BATCH_SIZE]
            matrix = extract_features_batch(np.stack([window_tuples[i][1] for i in chunk]))
            rows.update(zip(chunk, matrix, strict=True))

    order = sorted(rows)
    matrix = np.array([rows[i] for i in order]).reshape(len(order), len(FEATURE_NAMES))
    return [window_tuples[i][0] for i in order], matrix


def _constant_windows(
    values: np.ndarray, quality_mask: QualityMask, config: DetectionPipelineConfig
) -> set[str]:
    """Windows in which no channel does anything it does not do all the time.

    Every channel is compared only with its own level and noise, so the shape of the band cannot
    make a window stand out, however steep it is.
    """
    data = np.where(quality_mask.primary_mask | ~np.isfinite(values), np.nan, values)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # channels without any valid sample
        power = data - np.nanmedian(data, axis=0)
        noise = np.nanmedian(np.abs(power), axis=0)
        floor = max(1e-12, 1e-3 * float(np.nanmedian(noise)))
    windows, features = _extract_features(
        generate_analysis_windows(
            values=power / np.fmax(noise, floor),
            quality_mask=quality_mask,
            config=config.window,
            max_windows_limit=config.max_windows,
        )
    )
    if not windows:
        return set()
    detector = StatisticalBaselineDetector(config=config.baseline).fit(features)
    quiet = detector.score_matrix(features)[0] < config.baseline.mad_threshold
    return {w.window_id for w, is_quiet in zip(windows, quiet, strict=True) if is_quiet}


def _windows_on_track(windows: list[AnalysisWindow], track: DriftTrack) -> list[int]:
    """Indices of the windows whose cells the track passes through."""
    channels = track.channels()
    hits = []
    for idx, w in enumerate(windows):
        part = channels[w.time_start - track.time_start : w.time_stop - track.time_start]
        if part.size and part.min() < w.freq_stop and part.max() >= w.freq_start:
            hits.append(idx)
    return hits


def _track_evidence(track: DriftTrack) -> DetectionEvidence:
    """Explain one significant drift track."""
    return DetectionEvidence(
        detector_name="drift_integration",
        anomaly_score=track.integrated_snr,
        threshold_used=track.snr_threshold,
        is_anomalous=True,
        score_semantics="integrated_snr_in_noise_sigmas",
        decision_rationale=(
            f"Power summed along a path drifting {track.drift_channels:+d} channels over "
            f"{track.time_stop - track.time_start} time steps reaches {track.integrated_snr:.1f} "
            f"sigma (threshold {track.snr_threshold:.1f})"
        ),
        parameters=track.model_dump(),
    )


class DetectionService:
    """Scientific anomaly detection service running the window detectors and the drift search.

    Callable directly from Python without requiring FastAPI or HTTP middleware.
    Operates strictly on bounded numpy arrays and canonical slice models.
    """

    def analyze_array(
        self,
        values: np.ndarray,
        observation_id: str,
        quality_mask: QualityMask | None = None,
        time_axis: TimeAxisModel | None = None,
        frequency_axis: FrequencyAxisModel | None = None,
        config: DetectionPipelineConfig | None = None,
        trained_iforest: IsolationForestDetector | None = None,
        reference_features: list[dict[str, float]] | None = None,
        time_offset: int = 0,
        frequency_offset: int = 0,
    ) -> DetectionResult:
        """Run complete anomaly detection pipeline on a 2D time-frequency matrix.

        Args:
            values: 2D numpy array with canonical axis ordering [time_index, freq_index].
            observation_id: Identifier of the source observation.
            quality_mask: Optional QualityMask; if None, unfinite cells are flagged automatically.
            time_axis: Optional TimeAxisModel for physical time calculations.
            frequency_axis: Optional FrequencyAxisModel for physical frequency calculations.
            config: DetectionPipelineConfig specifying window geometry, detectors, and limits.
            trained_iforest: Optional pre-fitted IsolationForestDetector.
            reference_features: Optional external reference features for baseline/IF fitting.
            time_offset: Index of values[0] within the full observation.
            frequency_offset: Index of values[:, 0] within the full observation.

        Returns:
            DetectionResult: Structured detection output with traceable evidence.
        """
        if values.ndim != 2:
            raise InvalidDetectionConfigError(
                f"Array must be 2D [time, freq], received shape {values.shape}"
            )

        cfg = config or DetectionPipelineConfig()
        analysis_run_id = str(uuid.uuid4())
        n_t, n_f = values.shape

        # Establish default quality mask if omitted
        if quality_mask is None:
            non_finite = ~np.isfinite(values)
            quality_mask = QualityMask(primary_mask=non_finite)

        # 1. Partition into bounded windows
        window_values = dither_quantised(values)
        window_tuples = generate_analysis_windows(
            values=window_values,
            quality_mask=quality_mask,
            time_axis=time_axis,
            frequency_axis=frequency_axis,
            config=cfg.window,
            max_windows_limit=cfg.max_windows,
            time_offset=time_offset,
            frequency_offset=frequency_offset,
        )

        total_windows = len(window_tuples)
        if total_windows == 0:
            return DetectionResult(
                observation_id=observation_id,
                analysis_run_id=analysis_run_id,
                matrix_shape=[n_t, n_f],
                total_windows_evaluated=0,
                anomalous_regions=[],
                merged_regions=[] if cfg.merge_overlapping_regions else None,
                anomalous_fraction=0.0,
                pipeline_config=cfg,
                provenance={
                    "timestamp_utc": datetime.now(UTC).isoformat(),
                    "feature_schema_version": FEATURE_SCHEMA_VERSION,
                    "numpy_version": np.__version__,
                    "sklearn_version": sklearn.__version__,
                },
            )

        # 2. Extract features across windows
        evaluated_windows, features = _extract_features(window_tuples)

        evaluated_count = len(evaluated_windows)
        if evaluated_count == 0:
            return DetectionResult(
                observation_id=observation_id,
                analysis_run_id=analysis_run_id,
                matrix_shape=[n_t, n_f],
                total_windows_evaluated=0,
                anomalous_regions=[],
                merged_regions=[] if cfg.merge_overlapping_regions else None,
                anomalous_fraction=0.0,
                pipeline_config=cfg,
                provenance={
                    "timestamp_utc": datetime.now(UTC).isoformat(),
                    "feature_schema_version": FEATURE_SCHEMA_VERSION,
                    "numpy_version": np.__version__,
                    "sklearn_version": sklearn.__version__,
                },
            )

        # 3. Statistical Baseline Scoring
        flagged = np.zeros(evaluated_count, dtype=bool)
        baseline_detector: StatisticalBaselineDetector | None = None
        if cfg.baseline.enabled:
            baseline_detector = StatisticalBaselineDetector(config=cfg.baseline)
            if cfg.baseline.reference_mode == "external" and reference_features:
                baseline_detector.fit(reference_features)
            else:
                baseline_detector.fit(features)
            baseline_scores, baseline_z = baseline_detector.score_matrix(features)
            flagged |= baseline_scores >= cfg.baseline.mad_threshold

        # 4. Isolation Forest Scoring
        iforest_detector: IsolationForestDetector | None = None
        iforest_scores: np.ndarray | None = None
        if cfg.isolation_forest.enabled:
            if trained_iforest is not None and trained_iforest.is_fitted:
                iforest_detector = trained_iforest
            elif reference_features and len(reference_features) >= 10:
                iforest_detector = IsolationForestDetector(config=cfg.isolation_forest)
                iforest_detector.fit(reference_features)
            elif evaluated_count >= 10:
                # In-situ fitting on current window ensemble; fewer windows cannot train a forest
                iforest_detector = IsolationForestDetector(config=cfg.isolation_forest)
                iforest_scores = iforest_detector.fit(features).reference_scores
            if iforest_detector is not None:
                if iforest_scores is None:
                    iforest_scores = iforest_detector.score_matrix(features)
                flagged |= iforest_scores >= iforest_detector.calibrated_threshold

        # 4a. Drift integration: flag every window that a significant track passes through
        tracks: list[DriftTrack] = []
        track_of_window: dict[int, DriftTrack] = {}
        if cfg.drift_integration.enabled:
            tracks = find_drift_tracks(
                values,
                mask=quality_mask.primary_mask,
                config=cfg.drift_integration,
                time_offset=time_offset,
                frequency_offset=frequency_offset,
            )
            for track in tracks:
                for idx in _windows_on_track(evaluated_windows, track):
                    track_of_window.setdefault(idx, track)
            flagged[list(track_of_window)] = True

        # 4b. Optional Real-Radio Autoencoder Scoring (Phase H)
        autoencoder_evidences: list[DetectionEvidence | None] = [None] * evaluated_count
        ae_model_info: dict[str, Any] = {}
        if cfg.real_radio_autoencoder.enabled:
            from pathlib import Path

            from app.detection.real_radio_anomaly import compute_anomaly_scores, load_checkpoint

            if cfg.real_radio_autoencoder.checkpoint_path:
                ckpt_p = Path(cfg.real_radio_autoencoder.checkpoint_path)
            else:
                ckpt_p = (
                    Path(__file__).resolve().parents[2]
                    / "data/real_radio_training/model/real_radio_anomaly_checkpoint.pt"
                )

            if ckpt_p.exists():
                try:
                    ae_model, _ae_cfg, ae_norm, ae_thresh = load_checkpoint(ckpt_p)
                    eff_thresh = (
                        cfg.real_radio_autoencoder.score_threshold
                        if cfg.real_radio_autoencoder.score_threshold is not None
                        else ae_thresh
                    )
                    ae_tiles: list[np.ndarray] = []
                    for win_meta, w_vals, _ in window_tuples:
                        if win_meta.valid_sample_count == 0:
                            continue
                        tile_32 = np.zeros((32, 32), dtype=np.float32)
                        h = min(32, w_vals.shape[0])
                        w = min(32, w_vals.shape[1])
                        tile_32[:h, :w] = w_vals[:h, :w]
                        ae_tiles.append(tile_32)

                    if ae_tiles:
                        tile_arr = np.array(ae_tiles, dtype=np.float32)
                        scores = compute_anomaly_scores(ae_model, tile_arr, ae_norm)
                        for idx, sc in enumerate(scores):
                            is_anom = bool(sc >= eff_thresh)
                            autoencoder_evidences[idx] = DetectionEvidence(
                                detector_name="real_radio_autoencoder",
                                anomaly_score=round(float(sc), 6),
                                threshold_used=round(float(eff_thresh), 6),
                                is_anomalous=is_anom,
                                score_semantics="higher_indicates_higher_reconstruction_error",
                                decision_rationale=(
                                    f"MSE {sc:.6f} "
                                    f"{'>=' if is_anom else '<'} threshold {eff_thresh:.6f}"
                                ),
                                parameters={"checkpoint": str(ckpt_p)},
                            )
                    ae_model_info = {"checkpoint": str(ckpt_p), "status": "active"}
                except Exception as exc:
                    ae_model_info = {"checkpoint": str(ckpt_p), "error": str(exc)}
            else:
                ae_model_info = {"checkpoint": str(ckpt_p), "error": "checkpoint_not_found"}

        # 5. Assemble Anomalous Regions (evidence is built only for flagged windows)
        for idx, ae_ev in enumerate(autoencoder_evidences):
            if ae_ev is not None and ae_ev.is_anomalous:
                flagged[idx] = True

        # The edges of a receiver's band look unusual next to its middle, but only by being dim
        # and steady. A signal there is either bright, or changes, or is a drift track.
        level = features[:, FEATURE_NAMES.index("median_level")]
        dim = flagged & (level < np.median(level))
        dim[list(track_of_window)] = False
        if values.shape[0] < MIN_ROWS_FOR_CONSTANCY:
            dim[:] = False
        if dim.any():
            constant = _constant_windows(window_values, quality_mask, cfg)
            for idx in np.flatnonzero(dim).tolist():
                w = evaluated_windows[idx]
                local_id = f"win_t{w.time_start - time_offset}_f{w.freq_start - frequency_offset}"
                dim[idx] = local_id in constant

        anomalous_regions = [
            AnomalousRegion(
                detection_id=f"det_{analysis_run_id[:8]}_{evaluated_windows[idx].window_id}",
                window=evaluated_windows[idx],
                features=dict(zip(FEATURE_NAMES, features[idx].tolist(), strict=True)),
                baseline_evidence=baseline_detector.build_evidence(
                    baseline_scores[idx], baseline_z[idx]
                )
                if baseline_detector is not None
                else None,
                isolation_forest_evidence=iforest_detector.build_evidence(iforest_scores[idx])
                if iforest_detector is not None and iforest_scores is not None
                else None,
                autoencoder_evidence=autoencoder_evidences[idx],
                drift_integration_evidence=_track_evidence(track_of_window[idx])
                if idx in track_of_window
                else None,
                is_anomalous=True,
                is_dim_and_constant=bool(dim[idx]),
            )
            for idx in np.flatnonzero(flagged).tolist()
        ]

        # 6. Optional Region Merging
        merged_regions = None
        if cfg.merge_overlapping_regions:
            merged_regions = merge_anomalous_windows(
                anomalous_regions=anomalous_regions,
                time_axis=time_axis,
                frequency_axis=frequency_axis,
            )

        anom_frac = float(len(anomalous_regions) / evaluated_count) if evaluated_count > 0 else 0.0

        provenance: dict[str, Any] = {
            "timestamp_utc": datetime.now(UTC).isoformat(),
            "feature_schema_version": FEATURE_SCHEMA_VERSION,
            "feature_names": list(FEATURE_NAMES),
            "numpy_version": np.__version__,
            "sklearn_version": sklearn.__version__,
            "baseline_enabled": cfg.baseline.enabled,
            "drift_integration_enabled": cfg.drift_integration.enabled,
            "isolation_forest_enabled": cfg.isolation_forest.enabled,
            "real_radio_autoencoder_enabled": cfg.real_radio_autoencoder.enabled,
            "real_radio_autoencoder_info": ae_model_info,
            "merged_regions_generated": merged_regions is not None,
        }

        return DetectionResult(
            observation_id=observation_id,
            analysis_run_id=analysis_run_id,
            matrix_shape=[n_t, n_f],
            total_windows_evaluated=evaluated_count,
            anomalous_regions=anomalous_regions,
            tracks=tracks,
            merged_regions=merged_regions,
            anomalous_fraction=round(anom_frac, 6),
            pipeline_config=cfg,
            provenance=provenance,
        )

    def analyze_canonical_slice(
        self,
        slice_obj: CanonicalSlice,
        quality_mask: QualityMask | None = None,
        config: DetectionPipelineConfig | None = None,
        trained_iforest: IsolationForestDetector | None = None,
        reference_features: list[dict[str, float]] | None = None,
    ) -> DetectionResult:
        """Analyze a Phase 2 CanonicalSlice object."""
        return self.analyze_array(
            values=slice_obj.values,
            observation_id=slice_obj.observation_id,
            quality_mask=quality_mask,
            time_axis=slice_obj.time_axis,
            frequency_axis=slice_obj.frequency_axis,
            config=config,
            trained_iforest=trained_iforest,
            reference_features=reference_features,
            time_offset=slice_obj.time_start,
            frequency_offset=slice_obj.frequency_start,
        )
