"""Scientific PDF dossier generator producing publication-ready case files."""

from pathlib import Path

import numpy as np
from matplotlib.backends.backend_pdf import PdfPages
from matplotlib.figure import Figure
from matplotlib.lines import Line2D
from matplotlib.patches import Rectangle

from app.candidates.exceptions import DossierGenerationError
from app.candidates.schemas import Candidate, CandidateDossier, EvidenceType
from app.processing.dedoppler import normalise
from app.representation.models import CanonicalSlice


def generate_candidate_pdf(
    dossier: CandidateDossier,
    output_path: Path,
    spectrogram: CanonicalSlice | None = None,
) -> Path:
    """Render a structured CandidateDossier into a publication-grade scientific PDF document.

    Contains the spectrogram (if given), executive findings, score breakdowns,
    coordinates, Doppler drift measurements, RFI quality diagnostics,
    review history, and reproducibility provenance.

    Args:
        dossier: Structured CandidateDossier snapshot.
        output_path: Destination path for the generated PDF.
        spectrogram: Data around the candidate, drawn on its own page.

    Returns:
        Path: Absolute path to the generated PDF.

    Raises:
        DossierGenerationError: If rendering fails.
    """
    dest = Path(output_path).resolve()
    dest.parent.mkdir(parents=True, exist_ok=True)

    cand = dossier.candidate
    assess = dossier.assessment

    pages = 3 if spectrogram is not None else 2

    try:
        with PdfPages(str(dest)) as pdf:
            # ---------------- PAGE 1: Executive Overview & Score Breakdown ----------------
            fig1 = Figure(figsize=(8.5, 11), dpi=150)
            fig1.patch.set_facecolor("#FAF8F5")

            # Top Header Bar
            fig1.text(
                0.05,
                0.95,
                "AETHON RADIO-FREQUENCY ANOMALY DISCOVERY",
                fontsize=11,
                fontweight="bold",
                color="#1B2A32",
            )
            fig1.text(
                0.05,
                0.93,
                "SCIENTIFIC CANDIDATE CASE FILE & EVIDENCE DOSSIER",
                fontsize=8,
                color="#5A6D7C",
            )
            if cand.is_synthetic:
                fig1.text(
                    0.95,
                    0.96,
                    "[SYNTHETIC BENCHMARK - CONTROLLED INJECTION]",
                    fontsize=8.5,
                    fontweight="bold",
                    color="#9C4221",
                    horizontalalignment="right",
                )

            # Metadata Box
            fig1.text(
                0.05,
                0.88,
                f"Candidate ID: {cand.candidate_id}",
                fontsize=10,
                fontweight="bold",
                color="#0D141A",
            )
            fig1.text(
                0.05,
                0.86,
                f"Status: {cand.status.value.upper()}  |  Assessment v{assess.version}  |  "
                f"Generated: {dossier.generated_at_utc[:19]} UTC",
                fontsize=8.5,
                color="#2C4251",
            )

            # Horizontal rule
            line1 = Line2D(
                [0.05, 0.95], [0.84, 0.84], transform=fig1.transFigure, color="#D6D2C9", lw=1.5
            )
            fig1.add_artist(line1)

            # Executive Summary Section
            fig1.text(
                0.05,
                0.81,
                "1. EXECUTIVE ASSESSMENT SUMMARY",
                fontsize=9.5,
                fontweight="bold",
                color="#1F3A52",
            )
            # Wrap summary text
            summary_wrapped = _wrap_text(dossier.executive_summary, max_chars=95)
            fig1.text(
                0.05,
                0.78,
                summary_wrapped,
                fontsize=8,
                color="#1A202C",
                verticalalignment="top",
            )

            # Score Card & Priority Band
            score_box_y = 0.63
            score_val = assess.overall_score
            band_str = assess.priority_band.value.upper()
            fig1.text(
                0.05,
                score_box_y,
                "2. INVESTIGATION PRIORITY SCORE BREAKDOWN",
                fontsize=9.5,
                fontweight="bold",
                color="#1F3A52",
            )
            fig1.text(
                0.05,
                score_box_y - 0.03,
                f"Priority Score: {score_val:.1f} / 100.0   [{band_str} PRIORITY]",
                fontsize=11,
                fontweight="bold",
                color="#8C5E1E" if score_val >= 60 else "#376A9B",
            )

            # Component table
            def has(kind: EvidenceType) -> bool:
                return any(e.evidence_type is kind for e in cand.evidence_items)

            comp_table_data = [
                ["Evidence Category", "Contribution", "Weight Ceiling", "Status"],
                [
                    "Anomaly Deviation",
                    f"{assess.component_contributions.get('anomaly_evidence', 0.0):.1f} pts",
                    "35.0 pts",
                    "Computed",
                ],
                [
                    "Doppler Linearity",
                    f"{assess.component_contributions.get('doppler_drift', 0.0):.1f} pts",
                    "25.0 pts",
                    "Computed"
                    if "doppler_drift_analysis" not in assess.missing_evidence
                    else "Missing",
                ],
                [
                    "Temporal Persistence",
                    f"{assess.component_contributions.get('temporal_persistence', 0.0):.1f} pts",
                    "20.0 pts",
                    "Computed"
                    if "temporal_characterization" not in assess.missing_evidence
                    else "Missing",
                ],
                [
                    "Data quality",
                    f"{assess.component_contributions.get('data_quality', 0.0):.1f} pts",
                    "20.0 pts",
                    "Computed"
                    if "rfi_quality_assessment" not in assess.missing_evidence
                    else "Missing",
                ],
                [
                    "Recurrence Bonus",
                    f"{assess.component_contributions.get('recurrence_bonus', 0.0):.1f} pts",
                    "10.0 pts",
                    "Computed" if has(EvidenceType.RECURRENCE) else "Not compared",
                ],
                [
                    "ON/OFF comparison",
                    f"x {assess.component_contributions.get('cadence_multiplier', 1.0):.2f}",
                    "multiplier",
                    "Computed" if has(EvidenceType.CADENCE) else "Not compared",
                ],
                [
                    "Interference rules",
                    f"x {assess.component_contributions.get('rfi_multiplier', 1.0):.2f}",
                    "multiplier",
                    "Computed" if has(EvidenceType.RFI_RULE) else "Not applied",
                ],
            ]

            ax_table = fig1.add_axes((0.05, 0.40, 0.90, 0.17))
            ax_table.axis("off")
            tbl = ax_table.table(
                cellText=comp_table_data[1:],
                colLabels=comp_table_data[0],
                loc="center",
                cellLoc="left",
                colColours=["#EAE7E0"] * 4,
            )
            tbl.auto_set_font_size(False)
            tbl.set_fontsize(7.5)
            tbl.scale(1.0, 1.4)

            # Section 3: Observation & Coordinates
            fig1.text(
                0.05,
                0.36,
                "3. OBSERVATION PROVENANCE & LOCALIZATION",
                fontsize=9.5,
                fontweight="bold",
                color="#1F3A52",
            )

            reg = cand.target_region
            coords = cand.physical_coordinates
            synthetic_label = (
                "YES (Benchmark Ground Truth)" if cand.is_synthetic else "NO (Telescope Ingest)"
            )
            obs_info = (
                f"Source Observation(s): {', '.join(cand.source_observation_ids)}\n"
                f"Matrix Bounding Indices: Time [{reg.get('time_start')}:{reg.get('time_stop')}], "
                f"Frequency [{reg.get('freq_start')}:{reg.get('freq_stop')}]\n"
                f"Center Frequency: {coords.get('freq_center_hz', 'N/A')} Hz   |   "
                f"Bandwidth: {coords.get('bandwidth_hz', 'N/A')} Hz\n"
                f"Observation Duration Span: {coords.get('duration_s', 'N/A')} s\n"
                f"Synthetic Laboratory Injection: {synthetic_label}"
            )
            fig1.text(
                0.05,
                0.33,
                obs_info,
                fontsize=8,
                color="#1A202C",
                verticalalignment="top",
            )

            # Page 1 Footer Disclaimer
            fig1.text(
                0.05,
                0.05,
                _wrap_text(dossier.scientific_disclaimer, max_chars=110),
                fontsize=6.5,
                color="#718096",
                style="italic",
            )
            fig1.text(0.90, 0.03, f"Page 1 of {pages}", fontsize=7, color="#718096")

            pdf.savefig(fig1)

            if spectrogram is not None:
                fig_s = _spectrogram_page(cand, spectrogram)
                fig_s.text(0.90, 0.03, f"Page 2 of {pages}", fontsize=7, color="#718096")
                pdf.savefig(fig_s)

            # ---------------- LAST PAGE: Evidence Audit, Quality & Reproducibility ----------------
            fig2 = Figure(figsize=(8.5, 11), dpi=150)
            fig2.patch.set_facecolor("#FAF8F5")

            fig2.text(
                0.05,
                0.95,
                f"CANDIDATE CASE FILE: {cand.candidate_id}",
                fontsize=10,
                fontweight="bold",
                color="#1B2A32",
            )
            if cand.is_synthetic:
                fig2.text(
                    0.95,
                    0.95,
                    "[SYNTHETIC BENCHMARK DATA]",
                    fontsize=8.5,
                    fontweight="bold",
                    color="#9C4221",
                    horizontalalignment="right",
                )

            line2 = Line2D(
                [0.05, 0.95], [0.93, 0.93], transform=fig2.transFigure, color="#D6D2C9", lw=1.5
            )
            fig2.add_artist(line2)

            # Section 4: Detailed Evidence Ledger
            fig2.text(
                0.05,
                0.90,
                "4. MULTI-PHASE SCIENTIFIC EVIDENCE LEDGER",
                fontsize=9.5,
                fontweight="bold",
                color="#1F3A52",
            )

            ev_rows = []
            for ev in cand.evidence_items[-7:]:
                ev_rows.append(
                    [
                        ev.evidence_type.value.upper(),
                        ev.method_and_version,
                        "Supportive" if ev.is_supportive else "Flagged",
                        _shorten(ev.quality_or_limitations or "-", 72),
                    ]
                )

            if not ev_rows:
                ev_rows = [["None", "No evidence ingested", "-", "-"]]

            ax_ev_tbl = fig2.add_axes((0.05, 0.70, 0.90, 0.18))
            ax_ev_tbl.axis("off")
            tbl2 = ax_ev_tbl.table(
                cellText=ev_rows,
                colLabels=["Category", "Method / Algorithm", "Support Status", "Diagnostic Notes"],
                colWidths=[0.12, 0.24, 0.12, 0.52],
                loc="upper center",
                cellLoc="left",
                colColours=["#EAE7E0"] * 4,
            )
            tbl2.auto_set_font_size(False)
            tbl2.set_fontsize(7.5)
            tbl2.scale(1.0, 1.3)

            # Section 5: Review & Audit History
            fig2.text(
                0.05,
                0.66,
                "5. HUMAN / SYSTEM TRIAGE REVIEW HISTORY",
                fontsize=9.5,
                fontweight="bold",
                color="#1F3A52",
            )

            rev_rows = []
            for rev in cand.review_history[:5]:
                rev_rows.append(
                    [
                        rev.created_at_utc[:16],
                        rev.action,
                        f"{rev.previous_status.value} -> {rev.new_status.value}",
                        rev.reviewer_id,
                        _shorten(rev.notes or "-", 40),
                    ]
                )

            if not rev_rows:
                rev_rows = [["-", "Pending Initial Triage", "-", "system", "Unreviewed candidate"]]

            ax_rev_tbl = fig2.add_axes((0.05, 0.48, 0.90, 0.15))
            ax_rev_tbl.axis("off")
            tbl3 = ax_rev_tbl.table(
                cellText=rev_rows,
                colLabels=["Timestamp", "Action", "Transition", "Reviewer", "Notes"],
                colWidths=[0.15, 0.18, 0.23, 0.14, 0.30],
                loc="upper center",
                cellLoc="left",
                colColours=["#EAE7E0"] * 5,
            )
            tbl3.auto_set_font_size(False)
            tbl3.set_fontsize(7.5)
            tbl3.scale(1.0, 1.3)

            # Section 6: Limitations, Warnings & Reproducibility
            fig2.text(
                0.05,
                0.43,
                "6. SCIENTIFIC LIMITATIONS & REPRODUCIBILITY APPENDIX",
                fontsize=9.5,
                fontweight="bold",
                color="#1F3A52",
            )

            all_warns = cand.warnings + assess.warnings
            warn_lines = [_wrap_text(f"- {w}", 120) for w in dict.fromkeys(all_warns)]
            warn_str = "\n".join(warn_lines) or "- None reported."
            disagree_lbl = (
                "YES (Baseline vs Isolation Forest diverged)"
                if assess.detector_disagreement
                else "NO"
            )
            np_ver = dossier.reproducibility_appendix.get("numpy_version")
            schema_ver = dossier.reproducibility_appendix.get("dossier_schema_version")
            repro_info = (
                f"Missing Evidence: {', '.join(assess.missing_evidence) or 'None'}\n"
                f"Detector Disagreement: {disagree_lbl}\n"
                f"Warnings & Limitations:\n{warn_str}\n\n"
                f"Reproducibility Parameters:\n"
                f"- Scoring Policy: {assess.policy_name} v{assess.policy_version}\n"
                f"- Assessment Version: {assess.version}\n"
                f"- Assessment ID: {assess.assessment_id}\n"
                f"- NumPy v{np_ver}\n"
                f"- Dossier Schema: v{schema_ver}"
            )
            fig2.text(
                0.05,
                0.40,
                repro_info,
                fontsize=7.5,
                color="#2D3748",
                verticalalignment="top",
            )

            # Page 2 Footer
            fig2.text(0.90, 0.03, f"Page {pages} of {pages}", fontsize=7, color="#718096")

            pdf.savefig(fig2)

            # Set PDF document properties
            pdf.infodict()["Title"] = f"AETHON Candidate Dossier - {cand.candidate_id}"
            pdf.infodict()["Author"] = "AETHON"
            pdf.infodict()["Subject"] = "Scientific Candidate Case File"

        return dest
    except Exception as exc:
        raise DossierGenerationError(f"Failed to generate PDF dossier at '{dest}': {exc}") from exc


def _spectrogram_page(cand: Candidate, data: CanonicalSlice) -> Figure:
    """Draw the signal in its surroundings, with its region and measured drift marked."""
    fig = Figure(figsize=(8.5, 11), dpi=150)
    fig.patch.set_facecolor("#FAF8F5")
    fig.text(0.05, 0.95, "SPECTROGRAM", fontsize=9.5, fontweight="bold", color="#1F3A52")
    if cand.is_synthetic:
        fig.text(
            0.95, 0.95, "[SYNTHETIC DATA]", fontsize=8.5, fontweight="bold", color="#9C4221",
            horizontalalignment="right",
        )  # fmt: skip
    ax = fig.add_axes((0.12, 0.38, 0.76, 0.52))

    df, f0 = data.frequency_axis.channel_spacing_hz, data.frequency_axis.reference_frequency_hz
    dt = data.time_axis.sampling_interval_seconds
    physical = df is not None and f0 is not None and dt is not None
    df, f0, dt = (df, f0, dt) if physical else (1.0, 0.0, 1.0)
    assert df is not None and f0 is not None and dt is not None
    centre = cand.physical_coordinates.get("freq_center_hz") if physical else None
    origin = centre if centre is not None else f0

    def x(channel: float) -> float:
        return (f0 + (channel - 0.5) * df - origin) / (1e3 if physical else 1.0)

    z = normalise(data.values)
    image = ax.imshow(
        z,
        aspect="auto",
        origin="lower",
        interpolation="nearest",
        cmap="Blues",
        vmin=0.0,
        vmax=max(4.0, float(np.percentile(z, 99.8))),
        extent=(
            x(data.frequency_start),
            x(data.frequency_stop),
            data.time_start * dt,
            data.time_stop * dt,
        ),
    )
    region = cand.target_region
    t0 = max(region["time_start"], data.time_start)
    t1 = min(region["time_stop"], data.time_stop)
    ax.add_patch(
        Rectangle(
            (x(region["freq_start"] - 3), t0 * dt),  # three channels of air around the signal
            x(region["freq_stop"] + 3) - x(region["freq_start"] - 3),
            (t1 - t0) * dt,
            fill=False,
            edgecolor="#9C4221",
            linewidth=1.0,
        )
    )
    if physical and centre is not None:
        ax.set_xlabel(f"Offset from {centre / 1e6:.6f} MHz (kHz)", fontsize=8)
        ax.set_ylabel("Time since start (s)", fontsize=8)
    elif physical:
        ax.set_xlabel(f"Offset from {f0 / 1e6:.6f} MHz (kHz)", fontsize=8)
        ax.set_ylabel("Time since start (s)", fontsize=8)
    else:
        ax.set_xlabel("Channel (the file has no complete axes)", fontsize=8)
        ax.set_ylabel("Sample", fontsize=8)
    ax.tick_params(labelsize=7)
    bar = fig.colorbar(image, cax=fig.add_axes((0.90, 0.38, 0.015, 0.52)))
    bar.ax.tick_params(labelsize=6)

    drift = next(
        (
            e.scores_or_parameters.get("drift_rate_hz_per_s")
            for e in reversed(cand.evidence_items)
            if e.evidence_type is EvidenceType.DRIFT
        ),
        None,
    )
    drift_text = f"{drift + 0.0:.4g} Hz/s" if drift is not None else "not measured"
    fig.text(
        0.05,
        0.32,
        "Power per cell in noise standard deviations, after removing the band shape and gain.\n"
        f"The outline marks the candidate's region. Measured drift: {drift_text}.",
        fontsize=8,
        color="#1A202C",
        verticalalignment="top",
    )
    return fig


def _shorten(text: str, max_chars: int) -> str:
    return text if len(text) <= max_chars else text[: max_chars - 3].rstrip() + "..."


def _wrap_text(text: str, max_chars: int = 90) -> str:
    """Helper to wrap words into multi-line string for matplotlib."""
    words = text.split()
    lines: list[str] = []
    current_line: list[str] = []
    current_len = 0

    for word in words:
        if current_len + len(word) + 1 <= max_chars:
            current_line.append(word)
            current_len += len(word) + 1
        else:
            lines.append(" ".join(current_line))
            current_line = [word]
            current_len = len(word)
    if current_line:
        lines.append(" ".join(current_line))

    return "\n".join(lines)
