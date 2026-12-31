"""
Khora Stem Separator — Modal Serverless GPU Worker (HTDemucs)

Despliegue:
  pip install modal
  modal token new
  modal deploy scripts/stem_separator_modal/app.py

Variables opcionales (Secret "khora-stem-secret" en Modal):
  STEM_API_KEY=<clave_secreta_larga>
"""

import base64
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import modal

APP_NAME = "khora-stem-separator"
MAX_FILE_BYTES = 15 * 1024 * 1024  # 15 MB
MAX_DURATION_SEC = 6 * 60 + 15     # ~6 min

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install(
        "demucs==4.0.1",
        "torch==2.3.1",
        "torchaudio==2.3.1",
        "fastapi[standard]",
        "python-multipart",
    )
)

app = modal.App(APP_NAME, image=image)


def _get_audio_duration(audio_path: Path) -> float:
    proc = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(audio_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(proc.stdout.strip())


def _wav_to_mp3_b64(wav_path: Path, mp3_path: Path) -> str:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(wav_path),
            "-codec:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(mp3_path),
        ],
        capture_output=True,
        check=True,
    )
    return base64.b64encode(mp3_path.read_bytes()).decode("ascii")


@app.function(
    gpu="T4",
    timeout=300,
    scaledown_window=60,
    max_containers=3,
)
def separate_audio_bytes(audio_bytes: bytes, filename: str, mode: str = "2stems") -> dict:
    if len(audio_bytes) > MAX_FILE_BYTES:
        raise ValueError("El archivo supera el límite de 15 MB.")

    workdir = Path(tempfile.mkdtemp(prefix="khora_stems_"))
    try:
        ext = Path(filename or "audio.mp3").suffix or ".mp3"
        input_path = workdir / f"input{ext}"
        input_path.write_bytes(audio_bytes)

        duration = _get_audio_duration(input_path)
        if duration > MAX_DURATION_SEC:
            raise ValueError("La canción supera el límite de 6 minutos.")

        out_dir = workdir / "out"
        out_dir.mkdir(parents=True, exist_ok=True)

        cmd = [
            "python3",
            "-m",
            "demucs",
            "-n",
            "htdemucs",
            "-o",
            str(out_dir),
        ]
        if mode == "2stems":
            cmd.extend(["--two-stems", "drums"])
        cmd.append(str(input_path))

        subprocess.run(cmd, check=True, capture_output=True, text=True)

        stem_folder = out_dir / "htdemucs" / input_path.stem
        if not stem_folder.exists():
            raise RuntimeError("No se encontró la carpeta de stems generada por Demucs.")

        stems_map: dict[str, str] = {}
        labels = {
            "drums": "Batería",
            "no_drums": "Sin batería",
            "bass": "Bajo",
            "vocals": "Voz",
            "other": "Otros",
        }

        stems_payload = []
        for stem_key in ["drums", "no_drums", "bass", "vocals", "other"]:
            wav_file = stem_folder / f"{stem_key}.wav"
            if not wav_file.exists():
                continue
            mp3_file = workdir / f"{stem_key}.mp3"
            b64 = _wav_to_mp3_b64(wav_file, mp3_file)
            stems_payload.append(
                {
                    "id": stem_key,
                    "label": labels.get(stem_key, stem_key),
                    "mime": "audio/mpeg",
                    "base64": b64,
                }
            )
            stems_map[stem_key] = str(mp3_file)

        return {
            "ok": True,
            "mode": mode,
            "duration_sec": round(duration, 2),
            "stems": stems_payload,
        }
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


@app.function(timeout=300)
@modal.fastapi_endpoint(method="POST")
async def separate_http(request):
    from fastapi import HTTPException, UploadFile
    from fastapi.responses import JSONResponse

    expected_key = os.environ.get("STEM_API_KEY", "").strip()
    if expected_key:
        provided_key = request.headers.get("x-khora-key", "").strip()
        if provided_key != expected_key:
            raise HTTPException(status_code=401, detail="Unauthorized")

    form = await request.form()
    upload = form.get("file")
    if upload is None or not isinstance(upload, UploadFile):
        return JSONResponse({"error": "Falta el archivo de audio (campo 'file')."}, status_code=400)

    mode = str(form.get("mode", "2stems")).strip().lower()
    if mode not in ("2stems", "4stems"):
        mode = "2stems"

    audio_bytes = await upload.read()
    if not audio_bytes:
        return JSONResponse({"error": "El archivo está vacío."}, status_code=400)
    if len(audio_bytes) > MAX_FILE_BYTES:
        return JSONResponse({"error": "Máximo 15 MB por archivo."}, status_code=413)

    try:
        result = separate_audio_bytes.remote(audio_bytes, upload.filename or "audio.mp3", mode)
        return JSONResponse(result)
    except ValueError as err:
        return JSONResponse({"error": str(err)}, status_code=400)
    except Exception as err:
        return JSONResponse({"error": f"Error al separar audio: {err}"}, status_code=500)
