"""Request schema of the ON/OFF comparison endpoint."""

from pydantic import BaseModel, Field


class CreateCadenceRequest(BaseModel):
    """Observations of one cadence, split by where the telescope pointed."""

    on_observation_ids: list[str] = Field(
        ..., min_length=1, max_length=12, description="Pointings at the target"
    )
    off_observation_ids: list[str] = Field(
        ..., min_length=1, max_length=12, description="Pointings away from the target"
    )
