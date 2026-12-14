from datetime import datetime, timedelta

import pytz

from . import dict_from_row, get_db


def get_visible_cards():
    db = get_db()
    rows = db.execute(
        "SELECT * FROM cards WHERE visible = 1 ORDER BY sort_order ASC"
    ).fetchall()
    return [dict_from_row(row) for row in rows]


def get_cards():
    db = get_db()
    rows = db.execute("SELECT * FROM cards ORDER BY sort_order ASC").fetchall()
    return [dict_from_row(row) for row in rows]


def get_card_by_file(file_name):
    db = get_db()
    row = db.execute("SELECT * FROM cards WHERE file = ?", (file_name,)).fetchone()
    return dict_from_row(row)


def insert_card(file_name, title, description):
    db = get_db()
    current_max = db.execute("SELECT COALESCE(MAX(sort_order), -1) FROM cards").fetchone()[0]
    db.execute(
        "INSERT INTO cards (file, title, description, visible, is_new, new_since, sort_order) VALUES (?, ?, ?, 1, 0, NULL, ?)",
        (file_name, title, description, current_max + 1)
    )
    db.commit()
    return True


def delete_card(file_name, *, return_assets=False):
    db = get_db()
    with db:
        db.execute("BEGIN IMMEDIATE")
        removed = _delete_card(db, file_name)
    return removed if return_assets else removed is not None


def _delete_card(db, file_name):
    assets = db.execute(
        "SELECT c.file, c.title, s.hero_image, s.draft_hero_image, p.stored_filename AS pdf_filename "
        "FROM cards c LEFT JOIN stories s ON s.card_file = c.file "
        "LEFT JOIN story_pdfs p ON p.card_file = c.file WHERE c.file = ?",
        (file_name,),
    ).fetchone()
    if assets is None:
        return None
    db.execute("DELETE FROM cards WHERE file = ?", (file_name,))
    db.execute(
        "UPDATE news SET button_text = NULL, button_type = NULL, button_target = NULL, button_url = NULL "
        "WHERE button_type = 'card' AND COALESCE(NULLIF(button_target, ''), button_url) = ?",
        (file_name,),
    )
    return dict(assets)


def update_card(file_name, title=None, description=None, visible=None, is_new=None, new_since=None, sort_order=None):
    db = get_db()
    updates = []
    params = []
    if title is not None:
        updates.append("title = ?")
        params.append(title)
    if description is not None:
        updates.append("description = ?")
        params.append(description)
    if visible is not None:
        updates.append("visible = ?")
        params.append(1 if visible else 0)
    if is_new is not None:
        updates.append("is_new = ?")
        params.append(1 if is_new else 0)
    if new_since is not None or (is_new is not None and not is_new):
        updates.append("new_since = ?")
        params.append(new_since)
    if sort_order is not None:
        updates.append("sort_order = ?")
        params.append(sort_order)
    if not updates:
        return False
    params.append(file_name)
    result = db.execute(f"UPDATE cards SET {', '.join(updates)} WHERE file = ?", tuple(params))
    if result.rowcount != 1:
        return False
    db.commit()
    return True


def update_cards_order(cards_data, *, deleted_files=()):
    db = get_db()
    if not isinstance(cards_data, list):
        raise ValueError("A lista de Cards é inválida.")

    entries = []
    files = set()
    for card in cards_data:
        if not isinstance(card, dict):
            raise ValueError("Cada Card deve ser um objeto.")
        file_name = card.get("file")
        visible = card.get("visible")
        if not isinstance(file_name, str) or not file_name.strip() or type(visible) is not bool:
            raise ValueError("Cada Card deve informar arquivo e visibilidade válidos.")
        if file_name in files:
            raise ValueError("A lista contém Cards duplicados.")
        files.add(file_name)
        is_new = card.get("is_new")
        if "is_new" in card and type(is_new) is not bool:
            raise ValueError("O selo Novo deve ser verdadeiro ou falso.")
        entries.append((file_name, visible, is_new))

    deleting = set(deleted_files)
    if len(deleting) != len(deleted_files) or deleting & files:
        raise ValueError("A lista de exclusões contém Cards duplicados ou mantidos.")
    now = datetime.now(pytz.timezone("America/Sao_Paulo")).isoformat()
    with db:
        db.execute("BEGIN IMMEDIATE")
        existing_files = {row[0] for row in db.execute("SELECT file FROM cards")}
        if files | deleting != existing_files:
            raise ValueError("A lista deve conter exatamente os Cards existentes.")

        removed = []
        for file_name in deleted_files:
            removed.append(_delete_card(db, file_name))

        for index, (file_name, visible, is_new) in enumerate(entries):
            db.execute(
                "UPDATE cards SET visible = ?, sort_order = ? WHERE file = ?",
                (int(visible), index, file_name),
            )
            if is_new is not None:
                db.execute(
                    "UPDATE cards SET is_new = ?, new_since = ? WHERE file = ? AND is_new <> ?",
                    (int(is_new), now if is_new else None, file_name, int(is_new)),
                )
    return removed if deleted_files else True


def get_card_links(*, public_only=False):
    db = get_db()
    query = "SELECT card_links.card_file, card_links.mapa FROM card_links"
    if public_only:
        query += " JOIN cards ON cards.file = card_links.card_file WHERE cards.visible = 1"
    rows = db.execute(query).fetchall()
    return {row["card_file"]: {"mapa": row["mapa"]} for row in rows}


def save_card_links(file_name, mapa):
    db = get_db()
    if not db.execute("SELECT 1 FROM cards WHERE file = ?", (file_name,)).fetchone():
        return False
    result = db.execute(
        "INSERT INTO card_links (card_file, historia, mapa) VALUES (?, '', ?) "
        "ON CONFLICT(card_file) DO UPDATE SET mapa = excluded.mapa",
        (file_name, mapa or "")
    )
    if result.rowcount != 1:
        return False
    db.commit()
    return True


def check_new_badges(cards):
    now = datetime.now(pytz.timezone("America/Sao_Paulo"))
    for card in cards:
        if card.get("is_new") and card.get("new_since"):
            try:
                new_since = datetime.fromisoformat(card["new_since"])
                if now - new_since > timedelta(days=7):
                    update_card(card["file"], is_new=False, new_since=None)
                    card["is_new"] = False
                    card["new_since"] = None
            except Exception:
                update_card(card["file"], is_new=False, new_since=None)
                card["new_since"] = None
    return cards
