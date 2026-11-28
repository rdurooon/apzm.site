from . import dict_from_row, get_db


def get_site_status():
    db = get_db()
    row = db.execute("SELECT value FROM settings WHERE key = ?", ("site_online",)).fetchone()
    if not row:
        return True
    return row["value"] == "1"


def set_site_status(is_online):
    db = get_db()
    db.execute(
        "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
        ("site_online", "1" if is_online else "0")
    )
    db.commit()
    return True


def get_site_visits():
    db = get_db()
    row = db.execute("SELECT value FROM settings WHERE key = ?", ("site_visits",)).fetchone()
    if not row:
        return 0
    try:
        return int(row["value"])
    except (TypeError, ValueError):
        return 0


def increment_site_visits():
    current = get_site_visits()
    db = get_db()
    db.execute(
        "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
        ("site_visits", str(current + 1))
    )
    db.commit()
    return current + 1


def get_total_comments():
    db = get_db()
    row = db.execute("SELECT COUNT(*) AS count FROM comments").fetchone()
    return row["count"] if row else 0


def get_latest_comment():
    db = get_db()
    row = db.execute(
        "SELECT card_id, username, comment, created_at FROM comments ORDER BY created_at DESC LIMIT 1"
    ).fetchone()
    return dict_from_row(row) if row else None
