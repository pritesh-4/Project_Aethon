"""Request schema for starting analysis runs."""

from pydantic import BaseModel, Field

from app.pipeline.config import RunConfig


class CreateAnalysisRunRequest(BaseModel):
    """Request payload to initiate or register a durable analysis execution run."""

    run_id: str | None = Field(
        default=None,
        description="Optional client-provided idempotency key or run ID",
    )
    config: RunConfig = Field(
        default_factory=RunConfig,
        description="Optional pipeline parameters; omitted ones keep their defaults",
    )
