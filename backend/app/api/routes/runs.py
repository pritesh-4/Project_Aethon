"""Analysis runs of all observations, for the overview and the activity indicator."""

from fastapi import APIRouter, Query, Request

from app.api.deps import get_repository
from app.schemas.observations import AnalysisRunListResponse

router = APIRouter(prefix="/runs", tags=["Runs"])


@router.get(
    "",
    response_model=AnalysisRunListResponse,
    summary="List the analysis runs of all observations, newest first",
)
def list_runs(
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> AnalysisRunListResponse:
    """List runs regardless of their observation."""
    items, total = get_repository(request).list_analysis_runs(limit=limit, offset=offset)
    return AnalysisRunListResponse(items=items, total=total, limit=limit, offset=offset)
