from fastapi import APIRouter, Query, Request, Response
from fastapi.responses import JSONResponse

from app.api.check import cache_control
from app.core.normalize import normalize
from app.schemas import CorpusResponse
from app.services.corpus import CorpusUnavailable

router = APIRouter()


@router.get("/api/corpus", response_model=CorpusResponse)
async def corpus_examples(
    request: Request,
    response: Response,
    q: str = Query(""),
):
    key = normalize(q)
    try:
        result, _ = await request.app.state.corpus.lookup_word(key, query=q.strip())
    except CorpusUnavailable:
        return JSONResponse(
            {"detail": "corpus_unavailable"},
            status_code=503,
            headers={"Cache-Control": "no-store"},
        )
    response.headers["Cache-Control"] = cache_control(request)
    return result
