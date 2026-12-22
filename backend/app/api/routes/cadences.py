"""ON/OFF comparison and the blc1 walkthrough."""

from fastapi import APIRouter, Request

from app.api.deps import get_candidate_service, get_slice_service
from app.pipeline.blc1 import Blc1Walkthrough, blc1_walkthrough
from app.pipeline.cadence import CadenceReport, run_cadence
from app.schemas.cadences import CreateCadenceRequest
from app.schemas.error import ApiErrorResponse

router = APIRouter(tags=["Cadences"])


@router.post(
    "/cadences",
    response_model=CadenceReport,
    summary="Compare ON and OFF pointings",
    description=(
        "Looks for every candidate of the ON observations in all other pointings, adds the "
        "result to the candidate's evidence and re-scores it. The ON observations must have "
        "been analysed. Repeating the comparison replaces the earlier result."
    ),
    responses={404: {"model": ApiErrorResponse}, 422: {"model": ApiErrorResponse}},
)
def create_cadence(request: Request, payload: CreateCadenceRequest) -> CadenceReport:
    """Run the ON/OFF comparison and return what was measured in each pointing."""
    return run_cadence(
        payload.on_observation_ids,
        payload.off_observation_ids,
        get_slice_service(request),
        get_candidate_service(request),
    )


@router.get(
    "/case-studies/blc1",
    response_model=Blc1Walkthrough,
    summary="Walk through the blc1 signal of interest with simulated data",
)
def get_blc1_walkthrough() -> Blc1Walkthrough:
    """Published facts about blc1 next to what AETHON measures in a simulation of it."""
    return blc1_walkthrough()
