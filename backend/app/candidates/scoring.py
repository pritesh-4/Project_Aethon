"""Candidate evidence scoring policy and priority assessment algorithms."""

import uuid

from pydantic import BaseModel, Field

from app.candidates.schemas import (
    CandidateAssessment,
    EvidenceItem,
    EvidenceType,
    PriorityBand,
)

# Extreme exoplanet orbits reach about 2e-7 per second (Sheikh et al. 2019); allow 50 times that
MAX_FRACTIONAL_DRIFT_PER_S: float = 1e-5


class CandidateScoringConfig(BaseModel):
    """Configurable weights and thresholds for candidate priority assessment."""

    policy_name: str = Field(
        default="aethon_triage_heuristic", description="Name of scoring policy"
    )
    policy_version: str = Field(default="1.1.0", description="Semantic policy version string")

    weight_anomaly: float = Field(default=35.0, ge=0.0, le=100.0)
    weight_drift: float = Field(default=25.0, ge=0.0, le=100.0)
    weight_temporal: float = Field(default=20.0, ge=0.0, le=100.0)
    weight_quality: float = Field(default=20.0, ge=0.0, le=100.0)
    max_recurrence_bonus: float = Field(default=10.0, ge=0.0, le=25.0)

    # Priority band thresholds
    threshold_exceptional: float = Field(default=80.0, ge=0.0, le=100.0)
    threshold_high: float = Field(default=60.0, ge=0.0, le=100.0)
    threshold_moderate: float = Field(default=35.0, ge=0.0, le=100.0)


def _latest_evidence(items: list[EvidenceItem]) -> list[EvidenceItem]:
    """Drop evidence that a newer analysis run of the same observation has replaced."""
    latest_run: dict[tuple[str, str, str], str] = {}
    for ev in items:
        if ev.run_id:
            latest_run[(ev.evidence_type, ev.method_and_version, ev.source_observation_id)] = (
                ev.run_id
            )
    return [
        ev
        for ev in items
        if latest_run.get(
            (ev.evidence_type, ev.method_and_version, ev.source_observation_id), ev.run_id
        )
        == ev.run_id
    ]


def assess_candidate_evidence(
    candidate_id: str,
    evidence_items: list[EvidenceItem],
    assessment_version: int = 1,
    config: CandidateScoringConfig | None = None,
) -> CandidateAssessment:
    """Evaluate candidate evidence and compute a versioned, reproducible priority score.

    The investigation priority score [0.0, 100.0] is an operational triage heuristic
    designed to focus scientific attention on reproducible, coherent anomalies while
    accounting for interference and measurement uncertainty. It is NOT a probability of
    extraterrestrial or physical source origin.

    Args:
        candidate_id: Target candidate UUID.
        evidence_items: Aggregated evidence items associated with the candidate.
        assessment_version: Version integer for this assessment run.
        config: CandidateScoringConfig parameters.

    Returns:
        CandidateAssessment: Traceable score breakdown, priority band, and explanation.
    """
    cfg = config or CandidateScoringConfig()
    component_contributions: dict[str, float] = {}
    contributing_ids: list[str] = []
    missing_evidence: list[str] = []
    disposition_rationale: list[str] = []
    warnings: list[str] = []

    # Partition evidence by type
    ev_by_type: dict[EvidenceType, list[EvidenceItem]] = {t: [] for t in EvidenceType}
    for ev in _latest_evidence(evidence_items):
        ev_by_type[ev.evidence_type].append(ev)

    # 1. Anomaly Evidence (weight_anomaly, default 35 pts)
    det_evs = ev_by_type[EvidenceType.DETECTION]
    base_scores: list[float] = []
    if_scores: list[float] = []
    track_scores: list[float] = []

    for dev in det_evs:
        contributing_ids.append(dev.evidence_id)
        sc = float(dev.scores_or_parameters.get("anomaly_score", 0.0))
        if dev.method_and_version.startswith("statistical_baseline"):
            # Modified z-score typically in range [0, 10+], map into [0, 1] using soft saturation
            norm_sc = min(1.0, max(0.0, sc / 6.0))
            base_scores.append(norm_sc)
        elif dev.method_and_version.startswith("isolation_forest"):
            # Inverted decision function; scikit-learn bounds it at 0.5
            norm_sc = min(1.0, max(0.0, sc / 0.5))
            if_scores.append(norm_sc)
        elif dev.method_and_version.startswith("drift_integration"):
            # Full marks at twice the calibrated false-alarm threshold
            limit = float(dev.scores_or_parameters.get("threshold_used") or 0.0)
            if limit > 0.0:
                track_scores.append(min(1.0, max(0.0, sc / (2.0 * limit))))

    detector_disagreement = False
    if base_scores and if_scores:
        avg_base = sum(base_scores) / len(base_scores)
        avg_if = sum(if_scores) / len(if_scores)
        if abs(avg_base - avg_if) > 0.40:
            detector_disagreement = True
            warnings.append(
                f"Detector disagreement: baseline score {avg_base:.2f} diverges from "
                f"Isolation Forest score {avg_if:.2f}."
            )
        anomaly_factor = 0.5 * avg_base + 0.5 * avg_if
    elif base_scores:
        anomaly_factor = sum(base_scores) / len(base_scores)
        missing_evidence.append("isolation_forest_detection")
    elif if_scores:
        anomaly_factor = sum(if_scores) / len(if_scores)
        missing_evidence.append("statistical_baseline_detection")
    else:
        anomaly_factor = 0.0
        if not track_scores:
            missing_evidence.append("detection_scores")
    # A faint drifting tone barely moves the window detectors, so its track speaks for itself
    anomaly_factor = max([anomaly_factor, *track_scores])

    anomaly_pts = round(anomaly_factor * cfg.weight_anomaly, 2)
    component_contributions["anomaly_evidence"] = anomaly_pts

    # 2. Doppler Drift & Coherence (weight_drift, default 25 pts)
    drift_evs = [
        ev
        for ev in ev_by_type[EvidenceType.DRIFT]
        # Neither rate is there when the signal has no drift track: nothing was measured
        if ev.scores_or_parameters.get("drift_rate_hz_per_s") is not None
        or ev.scores_or_parameters.get("drift_rate_index_slope") is not None
    ]
    if drift_evs:
        best_drift = drift_evs[-1]
        contributing_ids.append(best_drift.evidence_id)
        params = best_drift.scores_or_parameters

        r_sq = params.get("r_squared")
        unc = params.get("uncertainty_hz_per_s")
        rate = params.get("drift_rate_hz_per_s")
        is_phys = params.get("is_physical", False)

        if is_phys and r_sq is not None and rate is not None:
            # Goodness of fit * uncertainty penalty. A rate of zero within its error is not
            # Doppler motion, however straight the line, so it earns nothing here.
            rel_unc = abs(float(unc or 0.0)) / max(1e-6, abs(float(rate)))
            unc_penalty = max(0.0, 1.0 - rel_unc) if abs(float(rate)) > 1e-6 else 0.0
            freq = params.get("reference_frequency_hz")
            if freq and abs(float(rate)) / float(freq) > MAX_FRACTIONAL_DRIFT_PER_S:
                unc_penalty = 0.0
                warnings.append(
                    f"Drift of {float(rate):.3g} Hz/s is too fast for orbital or rotational "
                    "motion; a dispersed pulse or a swept transmitter is more likely."
                )
            elif unc_penalty == 0.0:
                warnings.append(
                    "No measurable Doppler drift; common for transmitters fixed to the ground."
                )

            # R^2 is poor for faint signals even on a perfect line; the track is not
            coherence = max(0.0, float(r_sq), float(params.get("track_persistence") or 0.0))
            drift_pts = round(coherence * unc_penalty * cfg.weight_drift, 2)
        else:
            # Index slope only or poor fit
            drift_pts = round(0.20 * cfg.weight_drift, 2)
            warnings.append("Doppler analysis lacks physical frequency units or R^2 fit.")
    else:
        drift_pts = 0.0
        missing_evidence.append("doppler_drift_analysis")

    component_contributions["doppler_drift"] = drift_pts

    # 3. Temporal Persistence & Duration (weight_temporal, default 20 pts)
    temp_evs = ev_by_type[EvidenceType.TEMPORAL]
    if temp_evs:
        best_temp = temp_evs[-1]
        contributing_ids.append(best_temp.evidence_id)
        t_params = best_temp.scores_or_parameters

        cov_frac = float(t_params.get("valid_time_fraction", 0.0))
        persist = float(t_params.get("temporal_persistence", 0.0))
        temp_factor = 0.5 * min(1.0, max(0.0, cov_frac)) + 0.5 * min(1.0, max(0.0, persist))
        temporal_pts = round(temp_factor * cfg.weight_temporal, 2)
    else:
        temporal_pts = 0.0
        missing_evidence.append("temporal_characterization")

    component_contributions["temporal_persistence"] = temporal_pts

    # 4. Data Quality & RFI Cleanliness (weight_quality, default 20 pts)
    qual_evs = ev_by_type[EvidenceType.QUALITY]
    if qual_evs:
        best_qual = qual_evs[-1]
        contributing_ids.append(best_qual.evidence_id)
        q_params = best_qual.scores_or_parameters

        flagged_frac = float(q_params.get("flagged_fraction", 0.0))
        clean_frac = max(0.0, 1.0 - flagged_frac)
        quality_pts = round(clean_frac * cfg.weight_quality, 2)
        if flagged_frac > 0.30:
            warnings.append(f"Candidate region exhibits elevated RFI flags ({flagged_frac:.1%}).")
    else:
        # Zero points if data quality evidence is missing (no silent favorable score)
        quality_pts = 0.0
        missing_evidence.append("rfi_quality_assessment")
        warnings.append(
            "Data quality / RFI evidence unavailable; quality score contribution is 0.0."
        )

    component_contributions["data_quality"] = quality_pts

    # 5. Multi-Observation Recurrence Bonus (bonus, up to 10 pts)
    rec_evs = ev_by_type.get(EvidenceType.RECURRENCE, [])
    bonus_pts = 0.0
    if rec_evs:
        for rev in rec_evs:
            contributing_ids.append(rev.evidence_id)
            r_params = rev.scores_or_parameters
            if r_params.get("is_compatible", False):
                comp_score = float(r_params.get("compatibility_score", 0.0))
                bonus = round(comp_score * cfg.max_recurrence_bonus, 2)
                bonus_pts = max(bonus_pts, bonus)

    component_contributions["recurrence_bonus"] = bonus_pts

    # 6. Multi-Cadence Verification Evidence (REQ-RFI-01)
    cad_evs = ev_by_type.get(EvidenceType.CADENCE, [])
    cadence_multiplier = 1.0
    if cad_evs:
        for cev in cad_evs:
            contributing_ids.append(cev.evidence_id)
            c_params = cev.scores_or_parameters
            c_mult = float(c_params.get("score_multiplier", 1.0))
            cadence_multiplier = min(cadence_multiplier, c_mult)
            c_expls = c_params.get("explanations", [])
            disposition_rationale.extend(c_expls)
            if c_params.get("persists_in_off_target", False):
                warnings.append(
                    "Cadence verification failure: signal persists in OFF-target pointing."
                )

    # 7. Terrestrial RFI Rule Evidence (REQ-RFI-02)
    rfi_rule_evs = ev_by_type.get(EvidenceType.RFI_RULE, [])
    rfi_multiplier = 1.0
    if rfi_rule_evs:
        for rev in rfi_rule_evs:
            contributing_ids.append(rev.evidence_id)
            rf_params = rev.scores_or_parameters
            if rf_params.get("is_flagged_as_rfi", False):
                conf = float(rf_params.get("overall_rfi_confidence", 0.9))
                rfi_multiplier = min(rfi_multiplier, max(0.1, 1.0 - conf))
                matched_rules = rf_params.get("matched_rule_ids", [])
                warnings.append(f"Terrestrial RFI rule triggered ({', '.join(matched_rules)}).")
                disposition_rationale.extend(rf_params.get("explanations", []))

    component_contributions["cadence_multiplier"] = round(cadence_multiplier, 4)
    component_contributions["rfi_multiplier"] = round(rfi_multiplier, 4)

    # Calculate final composite score [0.0, 100.0]
    base_subtotal = anomaly_pts + drift_pts + temporal_pts + quality_pts
    scaled_subtotal = base_subtotal * cadence_multiplier * rfi_multiplier
    raw_total = scaled_subtotal + bonus_pts
    final_score = round(min(100.0, max(0.0, raw_total)), 2)

    # SCI-001: Physical Corroboration Guard
    # An anomaly screen without Doppler drift coherence or temporal persistence
    # cannot be promoted to Moderate or Higher priority bands based on anomaly score alone.
    is_uncorroborated = (drift_pts == 0.0) and (temporal_pts == 0.0)
    if is_uncorroborated and final_score >= cfg.threshold_moderate:
        final_score = min(final_score, round(cfg.threshold_moderate - 1.0, 2))
        warnings.append(
            "Uncorroborated anomaly screen: Candidate lacks physical Doppler drift coherence "
            "and temporal persistence evidence; priority capped in Low band."
        )
        disposition_rationale.append(
            "Anomaly flagged by initial statistical screen without corroborating physical Doppler "
            "drift or temporal persistence; retained in Low priority triage."
        )

    # Map to priority band
    if final_score >= cfg.threshold_exceptional:
        band = PriorityBand.EXCEPTIONAL
    elif final_score >= cfg.threshold_high:
        band = PriorityBand.HIGH
    elif final_score >= cfg.threshold_moderate:
        band = PriorityBand.MODERATE
    else:
        band = PriorityBand.LOW

    explanation = (
        f"Assigned priority score {final_score:.1f}/100 ({band.value.upper()}) under "
        f"{cfg.policy_name} v{cfg.policy_version}. "
        f"Anomaly contribution: {anomaly_pts}/{cfg.weight_anomaly}, "
        f"Doppler coherence: {drift_pts}/{cfg.weight_drift}, "
        f"Temporal continuity: {temporal_pts}/{cfg.weight_temporal}, "
        f"Data quality: {quality_pts}/{cfg.weight_quality}"
    )
    if cadence_multiplier < 1.0:
        explanation += f", Cadence scaling: x{cadence_multiplier:.2f}"
    if rfi_multiplier < 1.0:
        explanation += f", RFI rule scaling: x{rfi_multiplier:.2f}"
    if bonus_pts > 0:
        explanation += f", Recurrence bonus: +{bonus_pts} pts."
    else:
        explanation += "."

    if not disposition_rationale:
        disposition_rationale.append(
            "Candidate retained for scientific review; "
            "no conclusive terrestrial RFI downgrade triggered."
        )

    return CandidateAssessment(
        assessment_id=f"assess_{uuid.uuid4().hex[:12]}",
        candidate_id=candidate_id,
        version=assessment_version,
        policy_name=cfg.policy_name,
        policy_version=cfg.policy_version,
        overall_score=final_score,
        priority_band=band,
        component_contributions=component_contributions,
        contributing_evidence_ids=list(set(contributing_ids)),
        missing_evidence=missing_evidence,
        detector_disagreement=detector_disagreement,
        explanation=explanation,
        disposition_rationale=disposition_rationale,
        warnings=warnings,
    )
