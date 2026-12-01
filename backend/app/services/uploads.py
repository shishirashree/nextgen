"""Uploaded files live on disk under UPLOAD_DIR (gitignored); the DB stores only the path (code.md §8)."""
import uuid
from pathlib import Path

from ..config import get_settings
from .errors import ServiceError

BACKEND_DIR = Path(__file__).resolve().parents[2]


def _folder() -> Path:
    folder = Path(get_settings().upload_dir)
    return folder if folder.is_absolute() else BACKEND_DIR / folder


def check_size(data: bytes) -> None:
    limit_mb = get_settings().max_upload_mb
    if len(data) > limit_mb * 1024 * 1024:
        raise ServiceError(413, f"File is larger than {limit_mb} MB.")
    if not data:
        raise ServiceError(422, "The uploaded file is empty.")


def save_upload(filename: str, data: bytes) -> str:
    """Write the bytes under a random name and return the path to store in the DB."""
    folder = _folder()
    try:
        folder.mkdir(parents=True, exist_ok=True)
        name = f"{uuid.uuid4().hex}{Path(filename).suffix.lower()}"
        (folder / name).write_bytes(data)
    except OSError as e:
        raise ServiceError(500, "Could not save the uploaded file on the server.") from e
    return f"{get_settings().upload_dir.rstrip('/')}/{name}"


def resolve(stored_path: str) -> Path:
    """Absolute path of a stored upload. Refuses anything outside the upload folder."""
    folder = _folder().resolve()
    path = (folder / Path(stored_path).name).resolve()
    if path.parent != folder or not path.is_file():
        raise ServiceError(404, "The document file is missing on the server.")
    return path


def remove(stored_path: str) -> None:
    """Delete a stored upload; a file that is already gone is not an error."""
    try:
        resolve(stored_path).unlink()
    except (ServiceError, OSError):
        pass
