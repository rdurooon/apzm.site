import hashlib
import os
import sqlite3
from datetime import datetime
from pathlib import Path

import pytz
from flask import g
from tools.partner_images import migrate_partner_images

BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = os.path.join(BASE_DIR, "data")
DATABASE_PATH = os.path.join(DATA_DIR, "apzm_database.db")


def get_db():
    if "db" not in g:
        connection = sqlite3.connect(DATABASE_PATH, detect_types=sqlite3.PARSE_DECLTYPES)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        g.db = connection
    return g.db


def close_db(e=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_app(app):
    app.teardown_appcontext(close_db)
    init_db()


def hash_value(value: str) -> str:
    normalized = (value or "").strip().lower()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def dict_from_row(row):
    return dict(row) if row is not None else None


def now_str() -> str:
    return datetime.now(pytz.timezone("America/Sao_Paulo")).isoformat()


def init_db():
    os.makedirs(DATA_DIR, exist_ok=True)
    db = sqlite3.connect(DATABASE_PATH, detect_types=sqlite3.PARSE_DECLTYPES)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    schema_path = Path(__file__).with_name("schema.sql")
    db.executescript(schema_path.read_text(encoding="utf-8"))
    _ensure_users_table_columns(db)
    _ensure_story_hero_image_column(db)
    _ensure_story_workflow_columns(db)
    db.execute(
        "UPDATE news SET button_text = NULL, button_type = NULL, button_target = NULL, button_url = NULL "
        "WHERE button_type = 'card' AND NOT EXISTS ("
        "SELECT 1 FROM cards WHERE file = COALESCE(NULLIF(news.button_target, ''), news.button_url))"
    )
    _ensure_partner_image_columns(db)
    migrate_partner_images(db)
    db.commit()
    _seed_data(db)
    db.close()


def _table_is_empty(db, table_name):
    cursor = db.execute(f"SELECT 1 FROM {table_name} LIMIT 1")
    return cursor.fetchone() is None


def _column_exists(db, table_name, column_name):
    cursor = db.execute(f"PRAGMA table_info({table_name})")
    columns = [row[1] for row in cursor.fetchall()]
    return column_name in columns


def _ensure_users_table_columns(db):
    if not _column_exists(db, "users", "username_change_locked_until"):
        db.execute(
            "ALTER TABLE users ADD COLUMN username_change_locked_until DATETIME DEFAULT NULL"
        )
    if not _column_exists(db, "users", "dark_mode"):
        db.execute("ALTER TABLE users ADD COLUMN dark_mode INTEGER NOT NULL DEFAULT 0 CHECK (dark_mode IN (0, 1))")


def _ensure_story_hero_image_column(db):
    if not _column_exists(db, "stories", "hero_image"):
        db.execute(
            "ALTER TABLE stories ADD COLUMN hero_image TEXT"
        )


def _ensure_story_workflow_columns(db):
    for column_name, column_def in [
        ("draft_content", "TEXT"),
        ("published_content", "TEXT"),
        ("draft_hero_image", "TEXT"),
        ("status", "TEXT NOT NULL DEFAULT 'published'"),
        ("scheduled_at", "DATETIME"),
    ]:
        if not _column_exists(db, "stories", column_name):
            db.execute(f"ALTER TABLE stories ADD COLUMN {column_name} {column_def}")

    db.execute("UPDATE stories SET status = COALESCE(status, 'published') WHERE status IS NULL OR status = ''")
    db.execute("UPDATE stories SET content = COALESCE(content, '') WHERE content IS NULL")
    db.execute(
        "UPDATE stories SET published_content = CASE WHEN status = 'published' THEN content ELSE '' END "
        "WHERE published_content IS NULL"
    )


def _ensure_partner_image_columns(db):
    for column in ("logo_image", "background_image"):
        if not _column_exists(db, "partners", column):
            db.execute(f"ALTER TABLE partners ADD COLUMN {column} TEXT")


def _seed_data(db):
    if _table_is_empty(db, "settings"):
        db.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                   ("site_online", "1"))
    db.commit()


# Preserve the public database API used by routes and tests.
from .users import (
    get_user_by_username as get_user_by_username,
    get_user_by_email as get_user_by_email,
    create_user as create_user,
    update_user_password as update_user_password,
    create_password_reset_token as create_password_reset_token,
    get_valid_password_reset_token as get_valid_password_reset_token,
    reset_password_with_token as reset_password_with_token,
    user_exists as user_exists,
    get_all_users as get_all_users,
    get_admin_count as get_admin_count,
    promote_user as promote_user,
    demote_user as demote_user,
    delete_user as delete_user,
    delete_user_by_username as delete_user_by_username,
    set_user_over18 as set_user_over18,
    can_change_username as can_change_username,
    update_username as update_username,
)
from .dashboard import (
    get_site_status as get_site_status,
    set_site_status as set_site_status,
    get_site_visits as get_site_visits,
    increment_site_visits as increment_site_visits,
    get_total_comments as get_total_comments,
    get_latest_comment as get_latest_comment,
)
from .cards import (
    check_new_badges as check_new_badges,
    get_visible_cards as get_visible_cards,
    get_cards as get_cards,
    get_card_by_file as get_card_by_file,
    insert_card as insert_card,
    delete_card as delete_card,
    update_card as update_card,
    update_cards_order as update_cards_order,
    get_card_links as get_card_links,
    save_card_links as save_card_links,
)
from .stories import (
    get_story_by_card_file as get_story_by_card_file,
    get_story_by_slug as get_story_by_slug,
    get_story_pdf as get_story_pdf,
    save_story_pdf as save_story_pdf,
    delete_story_pdf as delete_story_pdf,
    get_story_slugs as get_story_slugs,
    save_story as save_story,
    undo_story_changes as undo_story_changes,
)
from .partners import (
    delete_partner as delete_partner,
    get_partners as get_partners,
    save_partner as save_partner,
)
from .news import (
    list_news as list_news,
    get_news_item as get_news_item,
    insert_news as insert_news,
    update_news as update_news,
    delete_news as delete_news,
)
from .engagement import (
    get_comments_for_card as get_comments_for_card,
    add_or_update_comment as add_or_update_comment,
    delete_comment as delete_comment,
    get_likes_for_card as get_likes_for_card,
    toggle_like_card as toggle_like_card,
)
