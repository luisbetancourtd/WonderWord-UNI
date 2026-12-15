"""FastAPI entry point for the WonderWord phonetics laboratory."""

from __future__ import annotations

import logging
import os
import shutil
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from .analysis import (
    MAX_TARGET_TEXT_CHARS,
    SUPPORTED_LANGUAGES,
    AudioDecodeError,
    __version__,
    analyze_shadowing,
)

logger = logging.getLogger("wonderword.phonetics")
logging.basicConfig(level=logging.INFO)

MAX_AUDIO_BYTES = int(os.environ.get("PHONETICS_MAX_UPLOAD_MB", "15")) * 1024 * 1024

app = FastAPI(
    title="WonderWord Phonetics Lab",
    description="Analyse acoustique Praat / Parselmouth pour l'atelier de shadowing.",
    version=__version__,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, object]:
    has_vosk = bool(os.environ.get("VOSK_MODEL_PATH"))
    has_gemini = bool(os.environ.get("GEMINI_API_KEY", "").strip())
    return {
        "status": "ok",
        "service": "wonderword-phonetics",
        "version": __version__,
        "praat": True,
        "espeak": bool(shutil.which(os.environ.get("ESPEAK_BIN", "espeak-ng"))),
        "vosk": has_vosk,
        "asr": has_vosk or has_gemini,
        "asrProvider": "vosk" if has_vosk else ("gemini" if has_gemini else None),
    }


@app.post("/analyze")
async def analyze(
    audio: UploadFile = File(...),
    reference_audio: Optional[UploadFile] = File(default=None),
    target_text: str = Form(default=""),
    target_word: str = Form(default=""),
    target_ipa: str = Form(default=""),
    language: str = Form(default="fr"),
    reference_rate: float = Form(default=1.0),
    native_language: str = Form(default=""),
) -> JSONResponse:
    if language not in SUPPORTED_LANGUAGES:
        raise HTTPException(status_code=422, detail=f"Langue non prise en charge : {language}")
    if len(target_text) > MAX_TARGET_TEXT_CHARS:
        raise HTTPException(
            status_code=422,
            detail=f"Phrase cible trop longue ({MAX_TARGET_TEXT_CHARS} caractères maximum).",
        )

    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Enregistrement audio vide.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Fichier audio trop volumineux ({MAX_AUDIO_BYTES // (1024 * 1024)} Mo max).",
        )

    reference_bytes = None
    reference_name = "reference.wav"
    if reference_audio is not None:
        reference_bytes = await reference_audio.read()
        if reference_bytes and len(reference_bytes) > MAX_AUDIO_BYTES:
            raise HTTPException(status_code=413, detail="Référence audio trop volumineuse.")
        reference_name = reference_audio.filename or reference_name
        if not reference_bytes:
            reference_bytes = None

    try:
        payload = await run_in_threadpool(
            analyze_shadowing,
            audio_bytes,
            audio.filename or "recording.wav",
            target_text=target_text.strip(),
            target_word=target_word.strip(),
            target_ipa=target_ipa.strip(),
            language=language,
            reference_audio=reference_bytes,
            reference_filename=reference_name,
            reference_rate=reference_rate,
            native_language=native_language.strip()[:5],
        )
    except AudioDecodeError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except Exception as error:  # pragma: no cover - defensive boundary
        logger.exception("Phonetic analysis failed")
        raise HTTPException(
            status_code=500,
            detail=f"Échec de l'analyse acoustique : {error}",
        ) from error

    return JSONResponse(content=payload)
