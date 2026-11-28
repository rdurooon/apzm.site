from tools.partner_images import partner_image_filenames

from . import dict_from_row, get_db


def get_partners():
    rows = get_db().execute("SELECT * FROM partners ORDER BY nome ASC, file ASC").fetchall()
    return [dict_from_row(row) for row in rows]


def save_partner(partner_id, fields, images, *, create=False):
    """Save the partner and return uploaded image names to retire after commit."""
    db = get_db()
    values = (fields["nome"], fields["descricao"], fields["site"], fields["instagram"],
              fields["twitter"], fields["discord"])
    if create:
        with db:
            db.execute(
                "INSERT INTO partners (file, nome, descricao, site, instagram, twitter, discord, "
                "logo_image, background_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (partner_id, *values, images["logo_image"], images["background_image"]),
            )
        return {}

    with db:
        db.execute("BEGIN IMMEDIATE")
        previous = db.execute(
            "SELECT logo_image, background_image FROM partners WHERE file = ?", (partner_id,)
        ).fetchone()
        if previous is None:
            return None

        db.execute(
            "UPDATE partners SET nome = ?, descricao = ?, site = ?, instagram = ?, twitter = ?, "
            "discord = ?, logo_image = COALESCE(?, logo_image), "
            "background_image = COALESCE(?, background_image) WHERE file = ?",
            (*values, images.get("logo_image"), images.get("background_image"), partner_id),
        )
        return {column: previous[column] for column in images if previous[column]}


def delete_partner(partner_id):
    db = get_db()
    with db:
        db.execute("BEGIN IMMEDIATE")
        partner = db.execute("SELECT * FROM partners WHERE file = ?", (partner_id,)).fetchone()
        if partner is None:
            return None

        db.execute(
            "UPDATE news SET button_text = NULL, button_type = NULL, button_target = NULL, button_url = NULL "
            "WHERE button_type = 'partner' AND COALESCE(NULLIF(button_target, ''), button_url) = ?",
            (partner_id,),
        )
        db.execute("DELETE FROM partners WHERE file = ?", (partner_id,))
        shared_images = {
            entry
            for other_partner in db.execute("SELECT * FROM partners")
            for entry in partner_image_filenames(other_partner).items()
        }
        return {
            field: filename
            for field, filename in partner_image_filenames(partner).items()
            if (field, filename) not in shared_images
        }
