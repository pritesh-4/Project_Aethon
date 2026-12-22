"""HTTP API request and response schemas for candidate management."""

from typing import Self

from pydantic import BaseModel, Field, model_validator

from app.candidates.schemas import (
    Candidate,
    CandidateStatus,
    ReviewRecord,
)
from app.candidates.scoring import CandidateScoringConfig


class TargetRegion(BaseModel):
    """Half-open index bounds of a region in the canonical matrix."""

    time_start: int = Field(..., ge=0)
    time_stop: int = Field(..., gt=0)
    freq_start: int = Field(..., ge=0)
    freq_stop: int = Field(..., gt=0)

    @model_validator(mode="after")
    def _is_not_empty(self) -> Self:
        if self.time_stop <= self.time_start or self.freq_stop <= self.freq_start:
            raise ValueError("Region stop indices must be greater than its start indices.")
        return self


class CreateCandidateRequest(BaseModel):
    """Region picked by hand; the server measures the evidence from the observation itself."""

    observation_id: str = Field(..., description="Source observation identifier UUID")
    target_region: TargetRegion = Field(
        ...,
        description="Region bounding indices {time_start, time_stop, freq_start, freq_stop}",
        examples=[{"time_start": 0, "time_stop": 16, "freq_start": 100, "freq_stop": 150}],
    )
    scoring_config: CandidateScoringConfig | None = Field(
        default=None, description="Optional custom scoring weights and parameters"
    )
    is_synthetic: bool = Field(
        default=False,
        description="Mark as synthetic; candidates of synthetic observations always are",
    )


class CandidateResponse(Candidate):
    """API response model representing a single candidate record."""

    pass


class CandidateListResponse(BaseModel):
    """Paginated list of candidate records."""

    items: list[Candidate]
    total: int
    limit: int
    offset: int


class AssessCandidateRequest(BaseModel):
    """Payload to request re-assessment of a candidate under a scoring policy."""

    scoring_config: CandidateScoringConfig | None = Field(
        default=None, description="Optional custom scoring configuration"
    )


class ReviewCandidateRequest(BaseModel):
    """Payload to perform a human or automated triage review action."""

    new_status: CandidateStatus = Field(..., description="Target status for candidate transition")
    reviewer_id: str = Field(default="analyst", description="Identifier of the reviewer")
    notes: str = Field(default="", description="Scientific justification or triage commentary")
    action: str = Field(default="status_transition", description="Review action description")
    evidence_references: list[str] | None = Field(
        default=None, description="Optional list of evidence IDs cited in review"
    )


class ReviewCandidateResponse(BaseModel):
    """Response returned upon successfully recording a candidate review."""

    candidate: Candidate
    review: ReviewRecord
