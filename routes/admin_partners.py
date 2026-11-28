from urllib.parse import urlsplit
from uuid import uuid4

from flask import current_app, jsonify, request

from tools.db import delete_partner as db_delete_partner, get_partners, save_partner
from tools.decorators import admin_required
from tools.partner_images import PARTNER_IMAGE_DIR, PARTNER_IMAGE_FIELDS, is_partner_image, partner_image_urls
from tools.uploads import is_safe_stored_filename, read_validated_image, save_internal_upload

from .admin_blueprint import admin_bp


SOCIAL_FIELDS = {"instagram": "Instagram", "twitter": "Twitter/X", "discord": "Discord", "site": "Site"}


@admin_bp.get("/admin/list_partners")
@admin_required
def list_partners():
    return jsonify([
        {
            "file": partner["file"],
            **{field: partner[field] or "" for field in ("nome", "descricao", *SOCIAL_FIELDS)},
            **partner_image_urls(partner),
        }
        for partner in get_partners()
    ])


def _is_web_url(url):
    if any(char.isspace() or ord(char) < 32 or char == "\\" for char in url):
        return False
    try:
        parsed = urlsplit(url)
        return parsed.scheme in {"http", "https"} and bool(parsed.hostname) and parsed.username is None
    except ValueError:
        return False


def _remove_images(images, *, include_legacy=False):
    for field, filename in images.items():
        if is_partner_image(filename) or (include_legacy and is_safe_stored_filename(filename)):
            try:
                (PARTNER_IMAGE_DIR / PARTNER_IMAGE_FIELDS[field] / filename).unlink(missing_ok=True)
            except OSError:
                current_app.logger.exception("Falha ao remover imagem de parceiro.")


def _save_partner(partner_id, *, create):
    fields = {field: request.form.get(field, "").strip() for field in ("nome", "descricao", *SOCIAL_FIELDS)}
    if not fields["nome"] or len(fields["nome"]) > 120:
        return jsonify(error="Informe um nome com até 120 caracteres."), 400
    if not fields["descricao"] or len(fields["descricao"]) > 5000:
        return jsonify(error="Informe uma descrição com até 5.000 caracteres."), 400
    for field, label in SOCIAL_FIELDS.items():
        url = fields[field]
        if url and (len(url) > 2048 or not _is_web_url(url)):
            return jsonify(error=f"Informe um link HTTP ou HTTPS válido para {label}."), 400

    uploads = {}
    for field, label in (("logo", "logo"), ("background", "fundo")):
        upload = request.files.get(field)
        if not upload or not upload.filename:
            if create:
                return jsonify(error=f"Selecione a imagem de {label}."), 400
            continue
        validated = read_validated_image(upload)
        if validated is None:
            return jsonify(error=f"Imagem de {label} inválida ou acima de 10 MB."), 400
        uploads[f"{field}_image"] = validated

    images = {}
    try:
        for field, (extension, content) in uploads.items():
            filename = f"{uuid4().hex}{extension}"
            images[field] = filename
            save_internal_upload(PARTNER_IMAGE_DIR / PARTNER_IMAGE_FIELDS[field], filename, content)
        retired_images = save_partner(partner_id, fields, images, create=create)
    except Exception:
        _remove_images(images)
        current_app.logger.exception("Falha ao salvar parceiro.")
        return jsonify(error="Não foi possível salvar o parceiro."), 500

    if retired_images is None:
        _remove_images(images)
        return jsonify(error="Parceiro não encontrado."), 404

    _remove_images(retired_images)
    return jsonify(success=True, file=partner_id), 201 if create else 200


@admin_bp.post("/admin/add_partner")
@admin_required
def add_partner():
    return _save_partner(uuid4().hex, create=True)


@admin_bp.post("/admin/update_partner/<partner_id>")
@admin_required
def update_partner(partner_id):
    return _save_partner(partner_id, create=False)


@admin_bp.delete("/admin/delete_partner/<partner_id>")
@admin_required
def delete_partner(partner_id):
    images = db_delete_partner(partner_id)
    if images is None:
        return jsonify(error="Parceiro não encontrado."), 404

    _remove_images(images, include_legacy=True)
    return jsonify(success=True)
