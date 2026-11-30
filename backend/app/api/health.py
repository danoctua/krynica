import logging

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.services import lookup

router = APIRouter()
log = logging.getLogger("krynica.health")

# Health must always reflect the present state, whatever the caching settings are.
NO_STORE = {"Cache-Control": "no-store"}


@router.get("/health")
async def health(request: Request):
    try:
        async with request.app.state.sessions() as session:
            await session.execute(text("SELECT 1"))
            version = await lookup.dataset_version(session)
    except Exception as error:
        log.warning("health check failed: %s", type(error).__name__)
        return JSONResponse({"status": "unavailable"}, status_code=503, headers=NO_STORE)
    return JSONResponse({"status": "ok", "dataset": version}, headers=NO_STORE)
