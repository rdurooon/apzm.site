from pathlib import Path

from cryptography.fernet import Fernet
from tools.secret_key import read_or_create_key_file

KEY_FILE = Path(__file__).resolve().parents[1] / "data" / "fernet.key"

def load_or_create_key():
    return read_or_create_key_file(KEY_FILE, Fernet.generate_key)

# 🔑 Inicializa cipher global
key = load_or_create_key()
cipher = Fernet(key)

def encrypt_value(value: str) -> str:
    return cipher.encrypt(value.encode()).decode()

def decrypt_value(value: str) -> str:
    try:
        return cipher.decrypt(value.encode()).decode()
    except Exception:
        return None
