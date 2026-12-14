from datetime import datetime
import pytz

from . import dict_from_row, get_db


def _build_news_item(row):
    if row is None:
        return None
    item = dict_from_row(row)
    if item is None:
        return None

    button = None
    if item.get("button_text") or item.get("button_type") or item.get("button_target") or item.get("button_url"):
        button = {
            "text": item.get("button_text") or "",
            "type": item.get("button_type") or "",
            "target": item.get("button_target") or "",
            "url": item.get("button_url") or "",
        }
    item.pop("button_text", None)
    item.pop("button_type", None)
    item.pop("button_target", None)
    item.pop("button_url", None)
    item["button"] = button
    return item


def list_news():
    db = get_db()
    rows = db.execute("SELECT * FROM news ORDER BY id DESC").fetchall()
    return [_build_news_item(row) for row in rows]


def get_news_item(news_id):
    db = get_db()
    row = db.execute("SELECT * FROM news WHERE id = ?", (news_id,)).fetchone()
    return _build_news_item(row)


def _button_values(db, button):
    button = button or {}
    if button.get("type") == "card" and not db.execute(
        "SELECT 1 FROM cards WHERE file = ?", (button.get("target") or button.get("url"),)
    ).fetchone():
        button = {}
    return tuple(button.get(key) for key in ("text", "type", "target", "url"))


def insert_news(title, subtitle, text, image, button):
    db = get_db()
    created_at = datetime.now(pytz.timezone("America/Sao_Paulo")).isoformat()
    with db:
        db.execute("BEGIN IMMEDIATE")
        cursor = db.execute(
            "INSERT INTO news (title, subtitle, text, image, created_at, button_text, button_type, button_target, button_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (title, subtitle or "", text or "", image or "", created_at, *_button_values(db, button))
        )
    return cursor.lastrowid


def update_news(news_id, title, subtitle, text, image, button):
    db = get_db()
    with db:
        db.execute("BEGIN IMMEDIATE")
        result = db.execute(
            "UPDATE news SET title = ?, subtitle = ?, text = ?, image = ?, button_text = ?, button_type = ?, button_target = ?, button_url = ? WHERE id = ?",
            (title, subtitle or "", text or "", image or "", *_button_values(db, button), news_id)
        )
    return result.rowcount > 0


def delete_news(news_id):
    db = get_db()
    result = db.execute("DELETE FROM news WHERE id = ?", (news_id,))
    db.commit()
    return result.rowcount > 0
