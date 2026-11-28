from datetime import datetime, timedelta, timezone
import pytz

from . import get_db


def get_comments_for_card(card_id):
    db = get_db()
    rows = db.execute("SELECT username, comment FROM comments WHERE card_id = ?", (card_id,)).fetchall()
    return {row["username"]: row["comment"] for row in rows}


def add_or_update_comment(card_id, username, comment_text):
    db = get_db()
    normalized_comment = (comment_text or "").strip()
    normalized_comment = normalized_comment.replace("\x00", "")
    normalized_comment = "".join(ch for ch in normalized_comment if ch.isprintable() or ch in "\n\t")
    normalized_comment = normalized_comment[:120]
    now = datetime.now(pytz.timezone("America/Sao_Paulo")).isoformat()
    db.execute(
        "INSERT INTO comments (card_id, username, comment, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(card_id, username) DO UPDATE SET comment = excluded.comment, created_at = excluded.created_at",
        (card_id, username, normalized_comment, now)
    )
    db.commit()
    return True


def delete_comment(card_id, username):
    db = get_db()
    result = db.execute("DELETE FROM comments WHERE card_id = ? AND username = ?", (card_id, username))
    db.commit()
    return result.rowcount > 0


def get_likes_for_card(filename, username=None):
    db = get_db()
    likes_count = db.execute("SELECT COUNT(*) AS count FROM likes WHERE card_file = ?", (filename,)).fetchone()["count"]
    liked = False
    if username:
        liked = db.execute(
            "SELECT 1 FROM likes WHERE card_file = ? AND LOWER(username) = LOWER(?)",
            (filename, username)
        ).fetchone() is not None
    return likes_count, liked


def toggle_like_card(filename, username):
    db = get_db()
    existing = db.execute(
        "SELECT 1 FROM likes WHERE card_file = ? AND LOWER(username) = LOWER(?)",
        (filename, username)
    ).fetchone()
    if existing:
        db.execute("DELETE FROM likes WHERE card_file = ? AND LOWER(username) = LOWER(?)", (filename, username))
        action = "unliked"
    else:
        db.execute("INSERT INTO likes (card_file, username, created_at) VALUES (?, ?, ?)",
                   (filename, username, datetime.now(pytz.timezone("America/Sao_Paulo")).isoformat()))
        action = "liked"
    db.commit()
    count = db.execute("SELECT COUNT(*) AS count FROM likes WHERE card_file = ?", (filename,)).fetchone()["count"]
    return action, count
