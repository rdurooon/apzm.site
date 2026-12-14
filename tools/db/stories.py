from datetime import datetime
import pytz

from . import dict_from_row, get_db, now_str


def _normalize_story_row(row):
    if row is None:
        return None

    story = dict_from_row(row)
    story["content"] = story["content"] or ""
    story["status"] = story["status"] or "published"
    if story["published_content"] is None:
        story["published_content"] = story["content"] if story["status"] == "published" else ""
    return story


def _maybe_publish_scheduled_story(db, story):
    if not story or story["status"] != "scheduled" or not story["scheduled_at"]:
        return story

    try:
        scheduled_at = datetime.fromisoformat(story["scheduled_at"])
    except (TypeError, ValueError):
        return story

    local_tz = pytz.timezone("America/Sao_Paulo")
    if scheduled_at.tzinfo is None:
        scheduled_at = local_tz.localize(scheduled_at)
    if scheduled_at > datetime.now(local_tz):
        return story

    next_content = story["draft_content"] if story["draft_content"] is not None else story["content"]
    db.execute(
        "UPDATE stories SET content = ?, published_content = ?, draft_content = NULL, "
        "hero_image = COALESCE(draft_hero_image, hero_image), draft_hero_image = NULL, "
        "status = 'published', scheduled_at = NULL, updated_at = ? "
        "WHERE card_file = ? AND status = 'scheduled' AND scheduled_at = ? AND updated_at IS ?",
        (next_content, next_content, now_str(), story["card_file"], story["scheduled_at"], story["updated_at"]),
    )
    db.commit()
    row = db.execute("SELECT * FROM stories WHERE card_file = ?", (story["card_file"],)).fetchone()
    return _normalize_story_row(row)


def _get_story_view(db, row, *, public_view):
    story = _maybe_publish_scheduled_story(db, _normalize_story_row(row))
    if story is None:
        return None
    if public_view:
        if not story["published_content"].strip():
            return None
        story["content"] = story["published_content"]
    elif story["draft_content"] is not None:
        story["content"] = story["draft_content"]
        story["hero_image"] = story["draft_hero_image"] or story["hero_image"]
    return story


def get_story_by_card_file(card_file):
    db = get_db()
    row = db.execute("SELECT * FROM stories WHERE card_file = ?", (card_file,)).fetchone()
    return _get_story_view(db, row, public_view=False)


def get_story_by_slug(slug, public_view=False):
    db = get_db()
    if public_view:
        row = db.execute(
            "SELECT stories.* FROM stories JOIN cards ON cards.file = stories.card_file "
            "WHERE stories.slug = ? AND cards.visible = 1",
            (slug,),
        ).fetchone()
    else:
        row = db.execute("SELECT * FROM stories WHERE slug = ?", (slug,)).fetchone()
    return _get_story_view(db, row, public_view=public_view)


def get_story_pdf(card_file):
    db = get_db()
    row = db.execute(
        "SELECT * FROM story_pdfs WHERE card_file = ?",
        (card_file,)
    ).fetchone()
    return dict_from_row(row)


def get_reading_position(user_id, card_file):
    row = get_db().execute(
        "SELECT line, text_offset FROM reading_progress WHERE user_id = ? AND card_file = ?",
        (user_id, card_file),
    ).fetchone()
    return dict_from_row(row)


def save_reading_position(user_id, slug, line, text_offset):
    db = get_db()
    result = db.execute(
        "INSERT INTO reading_progress (user_id, card_file, line, text_offset) "
        "SELECT users.id, stories.card_file, ?, ? "
        "FROM stories JOIN cards ON cards.file = stories.card_file JOIN users ON users.id = ? "
        "WHERE stories.slug = ? AND cards.visible = 1 AND TRIM(stories.published_content) <> '' "
        "ON CONFLICT(user_id, card_file) DO UPDATE SET line = excluded.line, text_offset = excluded.text_offset",
        (line, text_offset, user_id, slug),
    )
    db.commit()
    return result.rowcount == 1


def save_story_pdf(card_file, stored_filename, original_filename):
    db = get_db()
    previous = get_story_pdf(card_file)
    db.execute(
        "INSERT INTO story_pdfs (card_file, stored_filename, original_filename, uploaded_at) VALUES (?, ?, ?, ?) "
        "ON CONFLICT(card_file) DO UPDATE SET stored_filename = excluded.stored_filename, "
        "original_filename = excluded.original_filename, uploaded_at = excluded.uploaded_at",
        (card_file, stored_filename, original_filename, now_str())
    )
    db.commit()
    return previous


def delete_story_pdf(card_file):
    db = get_db()
    row = get_story_pdf(card_file)
    if not row:
        return None
    db.execute("DELETE FROM story_pdfs WHERE card_file = ?", (card_file,))
    db.commit()
    return row


def get_story_slugs():
    db = get_db()
    rows = db.execute(
        "SELECT stories.* FROM stories JOIN cards ON cards.file = stories.card_file "
        "WHERE cards.visible = 1 AND stories.slug IS NOT NULL AND stories.slug != ''"
    ).fetchall()
    slugs = {}
    for row in rows:
        story = _get_story_view(db, row, public_view=True)
        if story is not None:
            slugs[story["card_file"]] = story["slug"]
    return slugs


def save_story(card_file, slug, content, hero_image=None, action="publish", scheduled_at=None):
    db = get_db()

    if not isinstance(content, str) or not content.strip():
        raise ValueError("O conteúdo da história não pode ficar vazio.")
    if not isinstance(action, str) or action not in {"draft", "scheduled", "publish"}:
        raise ValueError("A ação da história é inválida.")
    if not isinstance(slug, str) or not slug:
        raise ValueError("O slug da história é inválido.")
    if not db.execute("SELECT 1 FROM cards WHERE file = ?", (card_file,)).fetchone():
        raise ValueError("Card não encontrado.")
    if action == "scheduled":
        if not isinstance(scheduled_at, str) or not scheduled_at:
            raise ValueError("Informe uma data válida para a publicação.")
        try:
            datetime.fromisoformat(scheduled_at)
        except ValueError as error:
            raise ValueError("A data da publicação é inválida.") from error

    existing_row = db.execute("SELECT * FROM stories WHERE card_file = ?", (card_file,)).fetchone()
    existing_story = _normalize_story_row(existing_row) or {}
    now = now_str()
    public_content = content
    published_content = existing_story.get("published_content")
    if published_content is None:
        published_content = existing_story.get("content") or ""
    published_hero = existing_story.get("hero_image")
    editing_hero = hero_image or existing_story.get("draft_hero_image")
    status = "published"
    schedule_value = None

    if action == "draft":
        status = "draft"
    elif action == "scheduled":
        status = "scheduled"
        schedule_value = scheduled_at
    else:
        published_content = public_content
        published_hero = editing_hero or published_hero

    draft_content = public_content if action in {"draft", "scheduled"} else None
    result = db.execute(
        "INSERT INTO stories (card_file, slug, content, draft_content, published_content, hero_image, draft_hero_image, status, scheduled_at, updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
        "ON CONFLICT(card_file) DO UPDATE SET slug = excluded.slug, content = excluded.content, "
        "draft_content = excluded.draft_content, published_content = excluded.published_content, "
        "hero_image = excluded.hero_image, draft_hero_image = excluded.draft_hero_image, "
        "status = excluded.status, scheduled_at = excluded.scheduled_at, updated_at = excluded.updated_at",
        (card_file, slug, public_content, draft_content, published_content, published_hero,
         editing_hero if draft_content is not None else None, status, schedule_value, now),
    )
    if result.rowcount != 1:
        return False
    db.commit()
    return True


def undo_story_changes(card_file):
    db = get_db()
    story = get_story_by_card_file(card_file)
    if not story:
        return False

    restored_content = story.get("published_content")
    if restored_content is None:
        restored_content = story.get("content") or ""
    if restored_content.strip():
        result = db.execute(
            "UPDATE stories SET content = ?, draft_content = NULL, draft_hero_image = NULL, "
            "status = 'published', scheduled_at = NULL, updated_at = ? WHERE card_file = ?",
            (restored_content, now_str(), card_file),
        )
    else:
        result = db.execute("DELETE FROM stories WHERE card_file = ?", (card_file,))
    if result.rowcount != 1:
        return False
    db.commit()
    return True
