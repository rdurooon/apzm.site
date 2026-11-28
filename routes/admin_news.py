import os
from uuid import uuid4

from flask import jsonify, request

from tools.db import (
    delete_news as db_delete_news,
    get_news_item as db_get_news_item,
    insert_news as db_insert_news,
    list_news as db_list_news,
    update_news as db_update_news,
)
from tools.decorators import admin_required
from tools.uploads import is_safe_stored_filename, read_validated_image, save_internal_upload

from .admin_blueprint import admin_bp


NEWS_DIR = "static/images/news/"


@admin_bp.route("/admin/add_news", methods=["POST"])
@admin_required
def add_news():
    title = (request.form.get("title") or "").strip()
    subtitle = (request.form.get("subtitle") or "").strip()
    text = (request.form.get("text") or "").strip()

    btn_enabled = (request.form.get("btn_enabled") or "false").lower() == "true"
    btn_text = (request.form.get("btn_text") or "").strip()
    btn_type = (request.form.get("btn_type") or "url").strip()
    btn_target = (request.form.get("btn_target") or "").strip()

    btn_url = (request.form.get("btn_url") or "").strip()
    if not btn_target and btn_url:
        btn_target = btn_url
    if not btn_type:
        btn_type = "url"

    image = request.files.get("image")

    # -------- validações --------
    if not title:
        return jsonify({"success": False, "error": "Título é obrigatório."}), 400
    if not text:
        return jsonify({"success": False, "error": "Texto é obrigatório."}), 400
    if not image:
        return jsonify({"success": False, "error": "Imagem é obrigatória."}), 400

    if btn_enabled:
        if not btn_text or not btn_target:
            return jsonify({"success": False, "error": "Texto e destino do botão são obrigatórios quando o botão está ativado."}), 400

        if btn_type == "url":
            if not (btn_target.startswith("http://") or btn_target.startswith("https://") or btn_target.startswith("mailto:")):
                return jsonify({"success": False, "error": "Link do botão deve começar com http://, https:// ou mailto:"}), 400

        elif btn_type in ("partner", "card"):
            # aqui só exige que tenha destino
            # (se quiser, dá pra validar melhor depois)
            pass

        else:
            return jsonify({"success": False, "error": "Tipo de botão inválido."}), 400

    validated_image = read_validated_image(image)
    if not validated_image:
        return jsonify({"success": False, "error": "Imagem inválida ou acima de 10 MB."}), 400
    safe_name = f"{uuid4().hex}{validated_image[0]}"
    save_internal_upload(NEWS_DIR, safe_name, validated_image[1])

    item_id = db_insert_news(
        title=title,
        subtitle=subtitle,
        text=text,
        image=safe_name,
        button={"text": btn_text, "type": btn_type, "target": btn_target, "url": btn_target} if btn_enabled else None,
    )

    item = db_get_news_item(item_id)
    return jsonify({"success": True, "item": item})

# =========================== NOTÍCIAS: EDITAR ===========================

@admin_bp.route("/admin/list_news", methods=["GET"])
@admin_required
def list_news():
    news_list = db_list_news()

    def safe_item(n):
        return {
            "id": n.get("id"),
            "title": n.get("title", ""),
            "subtitle": n.get("subtitle", ""),
            "created_at": n.get("created_at", ""),
        }

    return jsonify([safe_item(n) for n in news_list])


@admin_bp.route("/admin/get_news/<int:news_id>", methods=["GET"])
@admin_required
def get_news(news_id: int):
    item = db_get_news_item(news_id)
    if not item:
        return jsonify({"success": False, "error": "Notícia não encontrada."}), 404

    return jsonify({"success": True, "item": item})


@admin_bp.route("/admin/update_news/<int:news_id>", methods=["POST"])
@admin_required
def update_news(news_id: int):
    title = (request.form.get("title") or "").strip()
    subtitle = (request.form.get("subtitle") or "").strip()
    text = (request.form.get("text") or "").strip()

    btn_enabled = (request.form.get("btn_enabled") or "false").lower() == "true"
    btn_text = (request.form.get("btn_text") or "").strip()

    btn_type = (request.form.get("btn_type") or "url").strip()
    btn_target = (request.form.get("btn_target") or "").strip()

    btn_url = (request.form.get("btn_url") or "").strip()
    if not btn_target and btn_url:
        btn_target = btn_url
    if not btn_type:
        btn_type = "url"

    new_image = request.files.get("image")  # opcional no editar

    if not title:
        return jsonify({"success": False, "error": "Título é obrigatório."}), 400
    if not text:
        return jsonify({"success": False, "error": "Texto é obrigatório."}), 400

    if btn_enabled:
        if not btn_text or not btn_target:
            return jsonify({"success": False, "error": "Texto e destino do botão são obrigatórios quando o botão está ativado."}), 400

        if btn_type == "url":
            if not (btn_target.startswith("http://") or btn_target.startswith("https://") or btn_target.startswith("mailto:")):
                return jsonify({"success": False, "error": "Link do botão deve começar com http://, https:// ou mailto:"}), 400

        elif btn_type in ("partner", "card"):
            pass
        else:
            return jsonify({"success": False, "error": "Tipo de botão inválido."}), 400

    item = db_get_news_item(news_id)
    if not item:
        return jsonify({"success": False, "error": "Notícia não encontrada."}), 404

    old_image_name = item.get("image", "")
    safe_name = old_image_name

    if new_image and (new_image.filename or ""):
        validated_image = read_validated_image(new_image)
        if not validated_image:
            return jsonify({"success": False, "error": "Imagem inválida ou acima de 10 MB."}), 400

        safe_name = f"{uuid4().hex}{validated_image[0]}"
        save_internal_upload(NEWS_DIR, safe_name, validated_image[1])

        if old_image_name and old_image_name != safe_name:
            old_path = os.path.join(NEWS_DIR, old_image_name) if is_safe_stored_filename(old_image_name) else None
            if old_path and os.path.exists(old_path):
                os.remove(old_path)

    updated = db_update_news(
        news_id,
        title=title,
        subtitle=subtitle,
        text=text,
        image=safe_name,
        button={"text": btn_text, "type": btn_type, "target": btn_target, "url": btn_target} if btn_enabled else None,
    )

    if not updated:
        return jsonify({"success": False, "error": "Falha ao atualizar notícia."}), 500

    updated_item = db_get_news_item(news_id)
    return jsonify({"success": True, "item": updated_item})


@admin_bp.route("/admin/delete_news/<int:news_id>", methods=["DELETE"])
@admin_required
def delete_news(news_id: int):
    item = db_get_news_item(news_id)
    if not item:
        return jsonify({"success": False, "error": "Notícia não encontrada."}), 404

    deleted = db_delete_news(news_id)
    if not deleted:
        return jsonify({"success": False, "error": "Falha ao excluir notícia."}), 500

    img_name = item.get("image", "")
    if img_name:
        img_path = os.path.join(NEWS_DIR, img_name) if is_safe_stored_filename(img_name) else None
        if img_path and os.path.exists(img_path):
            os.remove(img_path)

    return jsonify({"success": True})
