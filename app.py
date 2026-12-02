import asyncio
import os
import secrets
from collections import OrderedDict
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from youtube_transcript_api import (
    NoTranscriptFound,
    TranscriptsDisabled,
    VideoUnavailable,
)

from pipeline import build_qa_chain, extract_video_id
from reviews_store import (
    add_review,
    init_reviews_db,
    list_pipeline_unlocks,
    list_reviews,
    record_pipeline_unlock,
)

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
MAX_CACHED_VIDEOS = 20

app = FastAPI(title="CHAT-YT", description="YouTube Transcript RAG Chat API")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
init_reviews_db()

# In-memory LRU cache of built RAG chains keyed by video_id
_video_cache: OrderedDict[str, dict] = OrderedDict()
_build_locks: dict[str, asyncio.Lock] = {}
_reviews_lock = asyncio.Lock()


class LoadVideoRequest(BaseModel):
    url: str = Field(..., min_length=1, description="YouTube video link or ID")


class AskQuestionRequest(BaseModel):
    video_id: str | None = Field(default=None, description="Extracted YouTube video ID")
    url: str | None = Field(default=None, description="Optional YouTube URL if video_id not provided")
    question: str = Field(..., min_length=1, description="Question about the video")


class CreateReviewRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=60, description="Reviewer display name")
    gmail: str = Field(..., min_length=6, max_length=120, description="Reviewer Gmail address")
    rating: int = Field(..., ge=1, le=5, description="Star rating from 1 to 5")
    comment: str = Field(..., min_length=5, max_length=1500, description="Review feedback")


class PipelineUnlockRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120, description="Visitor email address")


def _cache_get(video_id: str) -> dict | None:
    if video_id not in _video_cache:
        return None
    _video_cache.move_to_end(video_id)
    return _video_cache[video_id]


def _cache_set(video_id: str, data: dict) -> None:
    _video_cache[video_id] = data
    _video_cache.move_to_end(video_id)
    while len(_video_cache) > MAX_CACHED_VIDEOS:
        _video_cache.popitem(last=False)


async def _get_or_build_pipeline(video_id: str) -> tuple[dict, bool]:
    cached = _cache_get(video_id)
    if cached is not None:
        return cached, True

    lock = _build_locks.setdefault(video_id, asyncio.Lock())
    async with lock:
        cached = _cache_get(video_id)
        if cached is not None:
            return cached, True

        try:
            built = await asyncio.to_thread(build_qa_chain, video_id)
        except TranscriptsDisabled as exc:
            raise HTTPException(
                status_code=422,
                detail=f"Transcripts are disabled for video '{video_id}'.",
            ) from exc
        except NoTranscriptFound as exc:
            raise HTTPException(
                status_code=404,
                detail=f"No transcript was found for video '{video_id}'.",
            ) from exc
        except VideoUnavailable as exc:
            raise HTTPException(
                status_code=404,
                detail=f"Video '{video_id}' is unavailable or private.",
            ) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to load transcript or build embeddings: {exc}",
            ) from exc

        _cache_set(video_id, built)
        return built, False


@app.get("/")
async def serve_landing():
    return FileResponse(STATIC_DIR / "landing.html")


@app.get("/app")
async def serve_app():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/reviews")
async def serve_reviews():
    return FileResponse(STATIC_DIR / "reviews.html")


@app.get("/api/health")
async def health():
    return {"status": "ok", "cached_videos": len(_video_cache)}


@app.post("/api/load-video")
async def load_video(payload: LoadVideoRequest):
    try:
        video_id = extract_video_id(payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    pipeline_data, was_cached = await _get_or_build_pipeline(video_id)
    return {
        "video_id": pipeline_data["video_id"],
        "language": pipeline_data["language"],
        "chunk_count": pipeline_data["chunk_count"],
        "transcript_chars": pipeline_data["transcript_chars"],
        "transcript_words": pipeline_data["transcript_words"],
        "chunks_preview": pipeline_data.get("chunks_preview", []),
        "cached": was_cached,
    }


@app.post("/api/ask")
async def ask_question(payload: AskQuestionRequest):
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    raw_ref = payload.video_id or payload.url
    if not raw_ref:
        raise HTTPException(status_code=400, detail="Please load a YouTube video first.")

    try:
        video_id = extract_video_id(raw_ref)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    pipeline_data, _ = await _get_or_build_pipeline(video_id)
    chain = pipeline_data["chain"]

    try:
        answer = await asyncio.to_thread(chain.invoke, question)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to generate answer: {exc}",
        ) from exc

    return {
        "video_id": video_id,
        "question": question,
        "answer": answer,
    }


@app.get("/api/reviews")
async def get_public_reviews():
    return await asyncio.to_thread(list_reviews, False)


@app.post("/api/reviews")
async def submit_review(payload: CreateReviewRequest):
    async with _reviews_lock:
        try:
            created = await asyncio.to_thread(
                add_review,
                payload.name,
                payload.gmail,
                payload.rating,
                payload.comment,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"review": created}


@app.get("/api/reviews/admin")
async def get_admin_reviews(x_admin_key: str | None = Header(default=None, alias="X-Admin-Key")):
    expected_key = os.getenv("REVIEW_ADMIN_KEY", "").strip()
    if not expected_key or not x_admin_key or not secrets.compare_digest(x_admin_key, expected_key):
        raise HTTPException(status_code=401, detail="Invalid owner key.")
    return await asyncio.to_thread(list_reviews, True)


@app.post("/api/pipeline-unlock")
async def unlock_pipeline_section(payload: PipelineUnlockRequest):
    async with _reviews_lock:
        try:
            record = await asyncio.to_thread(record_pipeline_unlock, payload.email)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return record


@app.get("/api/pipeline-unlocks/admin")
async def get_pipeline_unlocks(x_admin_key: str | None = Header(default=None, alias="X-Admin-Key")):
    expected_key = os.getenv("REVIEW_ADMIN_KEY", "").strip()
    if not expected_key or not x_admin_key or not secrets.compare_digest(x_admin_key, expected_key):
        raise HTTPException(status_code=401, detail="Invalid owner key.")
    unlocks = await asyncio.to_thread(list_pipeline_unlocks)
    return {"total": len(unlocks), "unlocks": unlocks}
