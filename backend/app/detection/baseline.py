"""Statistical baseline anomaly detector using robust multi-feature MAD deviations."""

import numpy as np

from app.detection.config import StatisticalBaselineConfig
from app.detection.exceptions import ModelNotFittedError
from app.detection.features import (
    FEATURE_NAMES,
    NORMAL_CONSISTENCY_FACTOR,
    feature_dict_to_array,
)
from app.detection.schemas import DetectionEvidence
from app.processing.statistics import compute_mad

MEAN_AD_CONSISTENCY_FACTOR: float = 1.253314


class StatisticalBaselineDetector:
    """Distribution-free robust statistical baseline detector.

    Scores each analysis window by computing modified z-scores (median/MAD standardized deviations)
    across a documented reference distribution of extracted feature vectors.
    Higher scores indicate greater deviation from the reference background.
    """

    def __init__(self, config: StatisticalBaselineConfig | None = None) -> None:
        self.config = config or StatisticalBaselineConfig()
        self.is_fitted: bool = False
        self.feature_names: tuple[str, ...] = FEATURE_NAMES
        self.reference_medians: dict[str, float] = {}
        self.reference_mads: dict[str, float] = {}
        self.reference_sigmas: dict[str, float] = {}
        self.reference_sample_count: int = 0

    def fit(
        self,
        reference_features: list[dict[str, float]] | np.ndarray,
    ) -> "StatisticalBaselineDetector":
        """Compute reference median and MAD dispersion statistics for each feature.

        Args:
            reference_features: List of feature dicts or a 2D numpy array (n_samples, n_features).

        Returns:
            Self instance (fitted).
        """
        if isinstance(reference_features, list):
            if not reference_features:
                raise ValueError("Cannot fit baseline detector on empty reference feature list.")
            mat = np.array([feature_dict_to_array(f) for f in reference_features], dtype=np.float64)
        else:
            if reference_features.ndim != 2 or reference_features.shape[0] == 0:
                raise ValueError(
                    f"Reference feature array must be 2D non-empty, got {reference_features.shape}"
                )
            mat = np.asarray(reference_features, dtype=np.float64)

        n_samples, _ = mat.shape
        self.reference_sample_count = n_samples

        for idx, feat_name in enumerate(self.feature_names):
            col = mat[:, idx]
            finite_col = col[np.isfinite(col)]
            if finite_col.size == 0:
                med = 0.0
                mad = 0.0
            else:
                med = float(np.median(finite_col))
                mad = compute_mad(finite_col, median=med)

            sigma = mad * NORMAL_CONSISTENCY_FACTOR
            if sigma == 0.0 and finite_col.size:
                # Discrete features (e.g. temporal_persistence) often have MAD = 0 although they
                # do vary. Mean absolute deviation is the standard fallback (Iglewicz & Hoaglin).
                sigma = float(np.mean(np.abs(finite_col - med))) * MEAN_AD_CONSISTENCY_FACTOR
            self.reference_medians[feat_name] = med
            self.reference_mads[feat_name] = mad
            self.reference_sigmas[feat_name] = sigma

        self.is_fitted = True
        return self

    def score_features(
        self,
        features_list: list[dict[str, float]],
    ) -> list[DetectionEvidence]:
        """Score candidate windows against the fitted reference distribution.

        Args:
            features_list: List of feature dictionaries to evaluate.

        Returns:
            list[DetectionEvidence]: One evidence object per input feature dictionary.

        Raises:
            ModelNotFittedError: If detector has not been fitted and cannot evaluate.
        """
        if not self.is_fitted:
            raise ModelNotFittedError(
                "StatisticalBaselineDetector must be fitted before scoring features."
            )

        if not features_list:
            return []

        mat = np.array(
            [[f.get(name, 0.0) for name in self.feature_names] for f in features_list],
            dtype=np.float64,
        )
        scores, z = self.score_matrix(mat)
        return [self.build_evidence(scores[i], z[i]) for i in range(len(features_list))]

    def score_matrix(self, mat: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Return composite scores (n,) and per-feature z-scores (n, n_features)."""
        medians = np.array([self.reference_medians[n] for n in self.feature_names])
        sigmas = np.array([self.reference_sigmas[n] for n in self.feature_names])
        deviation = np.abs(mat - medians)
        z = np.where(deviation < 1e-12, 0.0, deviation / np.maximum(1e-3, sigmas))
        return (z.max(axis=1) if self.config.aggregation == "max" else z.mean(axis=1)), z

    def build_evidence(self, score: float, z_scores: np.ndarray) -> DetectionEvidence:
        """Explain one composite score."""
        threshold = self.config.mad_threshold
        composite_score = float(score)
        is_anomalous = composite_score >= threshold
        top_z, top_feature = max(zip(z_scores.tolist(), self.feature_names, strict=True))
        return DetectionEvidence(
            detector_name="statistical_baseline",
            anomaly_score=round(composite_score, 6),
            threshold_used=round(threshold, 6),
            is_anomalous=is_anomalous,
            score_semantics="higher_indicates_more_anomalous",
            decision_rationale=(
                f"Composite MAD score {composite_score:.2f} "
                f"{'>=' if is_anomalous else '<'} threshold {threshold:.2f} "
                f"(top deviation: {top_feature} at z={top_z:.2f})"
            ),
            parameters={
                "aggregation": self.config.aggregation,
                "reference_mode": self.config.reference_mode,
                "reference_sample_count": self.reference_sample_count,
                "top_contributing_feature": top_feature,
                "top_feature_deviation": round(top_z, 4),
            },
        )

    def fit_and_score(
        self,
        features_list: list[dict[str, float]],
    ) -> list[DetectionEvidence]:
        """Fit in-situ reference statistics on the ensemble and score the same features."""
        self.fit(features_list)
        return self.score_features(features_list)
