from datetime import datetime, timedelta, timezone
from tools.crypto_utils import decrypt_value, encrypt_value
from werkzeug.security import generate_password_hash
import pytz
import uuid

from . import dict_from_row, get_db, hash_value, now_str

PROFILE_COLUMNS = "id, username, is_admin, is_over_18, created_at, dark_mode"


def get_user_by_username(username, *, profile_only=False):
    db = get_db()
    row = db.execute(
        f"SELECT {PROFILE_COLUMNS if profile_only else PROFILE_COLUMNS + ', password_hash'} "
        "FROM users WHERE LOWER(username) = LOWER(?)",
        (username or "",)
    ).fetchone()
    return dict_from_row(row)


def get_user_by_email(email):
    db = get_db()
    row = db.execute(
        f"SELECT {PROFILE_COLUMNS}, password_hash FROM users WHERE email_hash = ?",
        (hash_value(email),)
    ).fetchone()
    return dict_from_row(row)


def get_user_profile(user_id):
    row = get_db().execute(f"SELECT {PROFILE_COLUMNS} FROM users WHERE id = ?", (user_id,)).fetchone()
    return dict_from_row(row)


def get_password_hash(user_id):
    row = get_db().execute("SELECT password_hash FROM users WHERE id = ?", (user_id,)).fetchone()
    return row["password_hash"] if row else None


def get_password_reset_recipient(email):
    row = get_db().execute(
        "SELECT id, email_encrypted FROM users WHERE email_hash = ?", (hash_value(email),)
    ).fetchone()
    if row:
        address = decrypt_value(row["email_encrypted"])
        if address:
            return row["id"], address
    return None


def set_dark_mode(user_id, enabled):
    db = get_db()
    db.execute("UPDATE users SET dark_mode = ? WHERE id = ?", (enabled, user_id))
    db.commit()


def create_user(username, email, password, is_admin=False):
    db = get_db()
    now = now_str()
    user_id = str(uuid.uuid4())
    db.execute(
        "INSERT INTO users (id, username, email_encrypted, email_hash, password_hash, is_admin, is_over_18, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (
            user_id,
            username.strip(),
            encrypt_value(email.strip()),
            hash_value(email),
            generate_password_hash(password),
            1 if is_admin else 0,
            0,
            now,
        )
    )
    db.commit()
    return user_id


def update_user_password(email, new_password):
    db = get_db()
    result = db.execute(
        "UPDATE users SET password_hash = ? WHERE email_hash = ?",
        (generate_password_hash(new_password), hash_value(email))
    )
    db.commit()
    return result.rowcount > 0


def create_password_reset_token(user_id, token_hash, expires_at):
    db = get_db()
    created_at = datetime.now(timezone.utc).isoformat()
    db.execute(
        "UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
        (created_at, user_id),
    )
    db.execute(
        "INSERT INTO password_reset_tokens (id, user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
        (str(uuid.uuid4()), user_id, token_hash, created_at, expires_at),
    )
    db.commit()


def get_valid_password_reset_token(token_hash):
    db = get_db()
    now = datetime.now(timezone.utc).isoformat()
    row = db.execute(
        "SELECT user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?",
        (token_hash, now),
    ).fetchone()
    return dict_from_row(row)


def reset_password_with_token(token_hash, new_password):
    db = get_db()
    now = datetime.now(timezone.utc).isoformat()
    password_hash = generate_password_hash(new_password)
    db.execute("BEGIN IMMEDIATE")
    row = db.execute(
        "SELECT user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?",
        (token_hash, now),
    ).fetchone()
    if not row:
        db.rollback()
        return False

    updated_user = db.execute(
        "UPDATE users SET password_hash = ? WHERE id = ?",
        (password_hash, row["user_id"]),
    )
    marked_used = db.execute(
        "UPDATE password_reset_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL",
        (now, token_hash),
    )
    if updated_user.rowcount != 1 or marked_used.rowcount != 1:
        db.rollback()
        return False

    db.commit()
    return True


def user_exists(email):
    return get_user_by_email(email) is not None


def get_all_users():
    db = get_db()
    rows = db.execute(f"SELECT {PROFILE_COLUMNS} FROM users ORDER BY created_at DESC").fetchall()
    return [dict_from_row(row) for row in rows]


def get_admin_count():
    db = get_db()
    row = db.execute("SELECT COUNT(*) AS count FROM users WHERE is_admin = 1").fetchone()
    return row["count"] if row else 0


def promote_user(user_id):
    db = get_db()
    result = db.execute("UPDATE users SET is_admin = 1 WHERE id = ?", (user_id,))
    db.commit()
    return result.rowcount > 0


def demote_user(user_id):
    db = get_db()
    result = db.execute("UPDATE users SET is_admin = 0 WHERE id = ?", (user_id,))
    db.commit()
    return result.rowcount > 0


def _delete_user_associated_data(username):
    db = get_db()
    if not username:
        return
    normalized_username = username.strip()
    db.execute("DELETE FROM comments WHERE LOWER(username) = LOWER(?)", (normalized_username,))
    db.execute("DELETE FROM likes WHERE LOWER(username) = LOWER(?)", (normalized_username,))


def delete_user(user_id, *, verified_password_hash=None):
    db = get_db()
    with db:
        db.execute("BEGIN IMMEDIATE")
        if verified_password_hash is None:
            user = db.execute("SELECT username FROM users WHERE id = ?", (user_id,)).fetchone()
        else:
            user = db.execute(
                "SELECT username FROM users WHERE id = ? AND password_hash = ?",
                (user_id, verified_password_hash),
            ).fetchone()
        if not user:
            return False
        _delete_user_associated_data(user["username"])
        db.execute("DELETE FROM users WHERE id = ?", (user_id,))
    return True


def delete_user_by_username(username):
    db = get_db()
    user = db.execute(
        "SELECT username FROM users WHERE LOWER(username) = LOWER(?)",
        (username or "",)
    ).fetchone()
    if not user:
        return False

    _delete_user_associated_data(user["username"])
    result = db.execute("DELETE FROM users WHERE LOWER(username) = LOWER(?)", (username or "",))
    db.commit()
    return result.rowcount > 0


def set_user_over18(username, is_over18):
    db = get_db()
    result = db.execute(
        "UPDATE users SET is_over_18 = ? WHERE LOWER(username) = LOWER(?)",
        (1 if is_over18 else 0, username or "")
    )
    db.commit()
    return result.rowcount > 0


def can_change_username(username):
    """Verifica se o usuário pode alterar seu username."""
    db = get_db()
    user = db.execute(
        "SELECT username_change_locked_until FROM users WHERE LOWER(username) = LOWER(?)",
        (username or "",)
    ).fetchone()

    if not user or not user["username_change_locked_until"]:
        return True, None

    lock_until = datetime.fromisoformat(user["username_change_locked_until"])
    now = datetime.now(pytz.timezone("America/Sao_Paulo"))

    if now >= lock_until:
        return True, None

    return False, lock_until


def update_username(old_username, new_username):
    """Atualiza o username e aplica o lock de 14 dias."""
    db = get_db()

    new_username = new_username.strip()
    tz = pytz.timezone("America/Sao_Paulo")
    unlock_date = datetime.now(tz) + timedelta(days=14)

    with db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute(
            "SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND LOWER(username) != LOWER(?)",
            (new_username, old_username),
        ).fetchone()
        if existing:
            return False, "Usuário já existe."

        for table in ("comments", "likes"):
            if db.execute(
                f"SELECT 1 FROM {table} WHERE LOWER(username) = LOWER(?) AND username <> ?",
                (new_username, old_username),
            ).fetchone():
                return False, "Este nome está associado a interações existentes."

        result = db.execute(
            "UPDATE users SET username = ?, username_change_locked_until = ? WHERE username = ?",
            (new_username, unlock_date.isoformat(), old_username),
        )
        if result.rowcount:
            db.execute("UPDATE comments SET username = ? WHERE username = ?", (new_username, old_username))
            db.execute("UPDATE likes SET username = ? WHERE username = ?", (new_username, old_username))

    if result.rowcount:
        return True, "Username alterado com sucesso!"
    return False, "Falha ao alterar username."
