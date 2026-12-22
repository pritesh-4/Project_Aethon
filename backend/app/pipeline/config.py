"""Settings of one analysis run; saved with the run so that it can be repeated."""

from pydantic import BaseModel, ConfigDict, Field

from app.analysis.config import AnalysisPipelineConfig
from app.detection.config import DetectionPipelineConfig


class RunConfig(BaseModel):
    """What a run searches for and how much of it becomes candidates."""

    model_config = ConfigDict(extra="forbid")

    detection: DetectionPipelineConfig = Field(default_factory=DetectionPipelineConfig)
    analysis: AnalysisPipelineConfig = Field(default_factory=AnalysisPipelineConfig)
    max_candidates: int = Field(
        default=25, ge=1, le=200, description="Strongest hits that become candidates"
    )
    apply_rfi_rules: bool = Field(
        default=True, description="Lower the priority of known terrestrial interference"
    )
