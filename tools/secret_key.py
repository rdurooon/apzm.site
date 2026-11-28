import os
import secrets
import tempfile
from pathlib import Path

SECRET_KEY_FILE = Path(__file__).resolve().parents[1] / "data" / "secret_key.key"


def read_or_create_key_file(path, generate_key):
    path = Path(path)
    try:
        return path.read_bytes()
    except FileNotFoundError:
        pass

    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_path = tempfile.mkstemp(prefix=".key-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as handle:
            key = generate_key()
            handle.write(key)
        try:
            # Publish a complete key without replacing one created by another worker.
            os.link(temporary_path, path)
        except FileExistsError:
            return path.read_bytes()
        return key
    finally:
        os.unlink(temporary_path)


def get_or_create_secret_key() -> str:
    key = read_or_create_key_file(SECRET_KEY_FILE, lambda: secrets.token_hex(64).encode("ascii"))
    return key.decode("utf-8").strip()
