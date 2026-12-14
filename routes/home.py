import os
import re
import unicodedata
from datetime import datetime
from flask import (
    Blueprint, render_template, redirect, url_for,
    request, jsonify, send_file, abort, current_app
)
from tools.account_session import current_account
from tools.csrf import get_csrf_token
from tools.db import (
    set_user_over18 as db_set_user_over18,
    get_visible_cards as db_get_visible_cards,
    get_partners as db_get_partners,
    get_site_status,
    set_site_status,
    increment_site_visits,
    get_comments_for_card,
    add_or_update_comment,
    delete_comment as db_delete_comment,
    get_likes_for_card,
    toggle_like_card,
    get_card_links,
    get_story_by_slug,
    get_story_slugs,
    get_card_by_file,
    get_story_pdf as db_get_story_pdf,
)
from tools.db.stories import get_reading_position, save_reading_position
from tools.db.users import set_dark_mode
from tools.decorators import admin_required
from tools.partner_images import PARTNER_IMAGE_FIELDS, is_partner_image, partner_image_urls
from tools.text_formatter import format_text_to_html

home_bp = Blueprint("home", __name__)

# ==================== CONSTANTES ====================
STATIC_DIR = os.path.join("static", "images")
CARDS_FOLDER = os.path.join(STATIC_DIR, "cards")
BACKGROUND_FOLDER = os.path.join(STATIC_DIR, "background")
STORY_PDF_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "story_pdfs"))


def story_pdf_path(stored_filename):
    if not re.fullmatch(r"[a-f0-9]{32}\.pdf", stored_filename or ""):
        return None
    return os.path.join(STORY_PDF_DIR, stored_filename)

# ==================== UTILITÁRIOS ====================
MONTHS_PT_BR = (
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
)


def account_details(user):
    if not user:
        return {"logged_in": False}

    created_at = datetime.fromisoformat(user["created_at"])
    return {
        "logged_in": True,
        "username": user["username"],
        "is_admin": bool(user["is_admin"]),
        "is_over_18": bool(user["is_over_18"]),
        "dark_mode": bool(user["dark_mode"]),
        "joined": f"Entrou em {MONTHS_PT_BR[created_at.month - 1]} de {created_at.year}",
    }


def set_user_over18(username, is_over18):
    return db_set_user_over18(username, bool(is_over18))


def get_visible_cards():
    all_cards = db_get_visible_cards() or []
    visible_cards = []
    for card in all_cards:
        card_file = card.get("file")
        image_path = os.path.join(CARDS_FOLDER, card_file) if card_file else None
        if image_path and os.path.exists(image_path):
            visible_cards.append({
                "file": card_file,
                "image_version": os.stat(image_path).st_mtime_ns,
                "title_image": resolve_card_title_image(card_file, versioned=True),
                "title": card.get("title", "Sem título"),
                "description": card.get("description", ""),
                "visible": True,
                "is_new": bool(card.get("is_new", False)),
            })
    return visible_cards


def slugify(text: str) -> str:
    if not text:
        return ""
    normalized = unicodedata.normalize("NFKD", text)
    normalized = normalized.encode("ascii", "ignore").decode("ascii")
    normalized = normalized.lower()
    normalized = re.sub(r"[^a-z0-9]+", "-", normalized)
    normalized = normalized.strip("-")
    return normalized


def parse_story_content(raw_text: str):
    if not raw_text:
        return []

    lines = raw_text.splitlines()
    chapters = []
    current = None
    paragraph_buffer = []

    def flush_paragraph():
        nonlocal paragraph_buffer
        if paragraph_buffer and current is not None:
            paragraph = "\n".join(p.strip() for p in paragraph_buffer).strip()
            if paragraph:
                current["paragraphs"].append(format_text_to_html(paragraph))
            paragraph_buffer = []

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("#"):
            if current is not None:
                flush_paragraph()
                chapters.append(current)
            title = stripped.lstrip("#").strip() or "Capítulo"
            current = {"title": title, "paragraphs": []}
        else:
            if current is not None:
                if stripped == "":
                    flush_paragraph()
                else:
                    paragraph_buffer.append(stripped)

    if current is not None:
        flush_paragraph()
        chapters.append(current)

    return chapters


def resolve_story_hero_image(card_file: str, stored_hero_image: str | None):
    if stored_hero_image:
        stored_path = os.path.join(STATIC_DIR, 'covers', stored_hero_image)
        if os.path.exists(stored_path):
            return url_for('static', filename=f'images/covers/{stored_hero_image}')
        # backward compatibility only when the cover was previously stored in titles
        stored_path = os.path.join(STATIC_DIR, 'titles', stored_hero_image)
        if os.path.exists(stored_path):
            return url_for('static', filename=f'images/titles/{stored_hero_image}')

    return None


def resolve_card_title_image(card_file: str, *, versioned=False):
    """Resolve the title image (used as the card/story title graphic) from the titles folder.

    This must not be mixed with the story cover/background which lives in `covers/`.
    """
    base_name = os.path.splitext(card_file)[0]
    for ext in ('png', 'jpg', 'jpeg', 'webp'):
        candidate = os.path.join(STATIC_DIR, 'titles', f'{base_name}.{ext}')
        try:
            image_version = os.stat(candidate).st_mtime_ns
        except FileNotFoundError:
            continue
        filename = f'images/titles/{base_name}.{ext}'
        if versioned:
            return url_for('static', filename=filename, v=image_version)
        return url_for('static', filename=filename)
    return None


def parse_story_body(raw_text: str):
    if not raw_text:
        return []

    paragraphs = []
    buffer = []

    for line in raw_text.splitlines():
        stripped = line.strip()
        if stripped == "":
            if buffer:
                paragraph = "\n".join(p.strip() for p in buffer).strip()
                if paragraph:
                    paragraphs.append(format_text_to_html(paragraph))
                buffer = []
        else:
            buffer.append(stripped)

    if buffer:
        paragraph = "\n".join(p.strip() for p in buffer).strip()
        if paragraph:
            paragraphs.append(format_text_to_html(paragraph))

    return paragraphs


def load_parceiros():
    return [
        {
            "file": partner["file"],
            "nome": partner["nome"] or "Sem nome",
            **{field: partner[field] or "" for field in ("descricao", "site", "instagram", "twitter", "discord")},
            **partner_image_urls(partner),
        }
        for partner in db_get_partners()
    ]


@home_bp.get("/parceiros/imagens/<filename>")
def partner_image(filename):
    if not is_partner_image(filename):
        abort(404)
    for folder in PARTNER_IMAGE_FIELDS.values():
        static_path = f"images/parceiros/{folder}/{filename}"
        if os.path.isfile(os.path.join(current_app.static_folder, static_path)):
            return redirect(url_for("static", filename=static_path), code=301)
    abort(404)


# ==================== CACHE CONTROL ====================
@home_bp.after_request
def add_no_cache_headers(response):
    if request.path == "/" or request.endpoint == "home.historia" or request.path.startswith(("/api/", "/get_", "/rate")):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response


# ==================== RENDERIZAÇÃO ====================
@home_bp.route("/sitemap.xml")
def sitemap():
    return render_template("sitemap.xml"), 200, {"Content-Type": "application/xml"}


@home_bp.get("/robots.txt")
def robots():
    return current_app.send_static_file("robots.txt")


@home_bp.route("/")
def home():
    seo = {
        "title": "Amapá Zombies",
        "description": "Descubra o universo de Amapá Zombies: histórias e mapas que se passam no estado do Amapá, baseados no CoD Zombies.",
        "keywords": "Amapá Zombies, Amapá, zombies, zumbis, codzombies",
        "url": "https://amapazombies.com.br/",
        "image": "/static/images/icon.jpg"
    }

    increment_site_visits()

    if not get_site_status():
        return render_template("off.html", seo=seo), 503

    visible_cards = get_visible_cards()
    user = current_account()

    slide_images = [
        f"/static/images/background/{f}"
        for f in os.listdir(BACKGROUND_FOLDER)
        if f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp'))
    ]

    return render_template(
        "home.html",
        seo=seo,
        cards=visible_cards,
        logged_in=bool(user),
        username=user["username"] if user else None,
        account=account_details(user),
        is_admin=user.get("is_admin", False) if user else False,
        slide_images=slide_images,
        parceiros=load_parceiros()
    )


@home_bp.route("/session_denied")
def session_denied():
    return render_template("session_denied.html")


@home_bp.route("/historia/<slug>")
def historia(slug):
    if not get_site_status():
        return render_template("off.html", seo={"title": "Amapá Zombies | Manutenção"}), 503

    user = current_account()
    dark_mode = bool(user and user["dark_mode"])
    story = get_story_by_slug(slug, public_view=True)
    if not story:
        seo = {
            "title": "História não encontrada - Amapá Zombies",
            "description": "A história requisitada não foi encontrada.",
            "keywords": "história não encontrada, Amapá Zombies",
            "url": f"https://amapazombies.com.br/historia/{slug}",
            "image": "/static/images/icon.jpg"
        }
        return render_template("historia.html", seo=seo, story=None, dark_mode=dark_mode), 404

    card = get_card_by_file(story["card_file"])
    # hero_cover is the background image for the story page (uploaded in Escrever/Revisar -> /covers)
    hero_cover = resolve_story_hero_image(story["card_file"], story.get("hero_image"))
    # title_image is the card title graphic stored in /titles and must be shown in front of the hero background
    title_image = resolve_card_title_image(story["card_file"]) if card and card.get("file") else None
    # legacy behavior: if no cover was uploaded and the card has an image, fall back to the card image (small)
    card_cover_fallback = None
    if card and card.get("file"):
        cover_path = os.path.join(CARDS_FOLDER, card["file"])
        if os.path.exists(cover_path):
            card_cover_fallback = url_for('static', filename=f'images/cards/{card["file"]}')

    raw_content = story.get("content", "")
    chapters = parse_story_content(raw_content)
    body_paragraphs = [] if chapters else parse_story_body(raw_content)
    title = card["title"] if card else story.get("slug", slug)
    pdf = db_get_story_pdf(story["card_file"])
    pdf_available = bool(pdf and story_pdf_path(pdf["stored_filename"]) and os.path.isfile(story_pdf_path(pdf["stored_filename"])))

    seo = {
        "title": f"{title} - História | Amapá Zombies",
        "description": f"Leia a história de {title} diretamente no site Amapá Zombies.",
        "keywords": f"Amapá Zombies, {title}, história, leitura",
        "url": f"https://amapazombies.com.br/historia/{slug}",
        "image": "/static/images/icon.jpg"
    }

    return render_template(
        "historia.html",
        seo=seo,
        dark_mode=dark_mode,
        progress_token=get_csrf_token() if user else None,
        reading_position=get_reading_position(user["id"], story["card_file"]) if user else None,
        story={
            "slug": slug,
            "title": title,
            "chapters": chapters,
            "body_paragraphs": body_paragraphs,
            # `hero_image` in the template is the title graphic (from /titles)
            "hero_image": title_image,
            # `cover_image` in the template is the large background (from /covers or fallback to card image)
            "cover_image": hero_cover or card_cover_fallback,
            "card_file": story["card_file"],
            "pdf_available": pdf_available,
        }
    )


@home_bp.route("/historia/<slug>/baixar")
def download_story_pdf(slug):
    if not get_site_status():
        abort(503)

    story = get_story_by_slug(slug, public_view=True)
    if not story:
        abort(404)
    pdf = db_get_story_pdf(story["card_file"])
    pdf_path = story_pdf_path(pdf["stored_filename"]) if pdf else None
    if not pdf_path or not os.path.isfile(pdf_path):
        abort(404)
    return send_file(
        pdf_path,
        mimetype="application/pdf",
        as_attachment=True,
        download_name=f"APZM-{pdf['original_filename']}"
    )


# ==================== API USUÁRIO ====================
@home_bp.route("/api/current_user")
def current_user():
    return jsonify(account_details(current_account()))


@home_bp.put("/api/account/theme")
def update_theme():
    user = current_account()
    if not user:
        return jsonify(status="error", message="Usuário não autenticado."), 401
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or type(data.get("dark_mode")) is not bool:
        return jsonify(status="error", message="Tema inválido."), 400
    set_dark_mode(user["id"], data["dark_mode"])
    return "", 204


@home_bp.put("/api/stories/<slug>/progress")
def update_reading_progress(slug):
    user = current_account()
    if not user:
        return jsonify(status="error", message="Usuário não autenticado."), 401
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(status="error", message="Posição de leitura inválida."), 400
    line = data.get("line")
    text_offset = data.get("text_offset", 0)
    if any(type(value) is not int or not 0 <= value <= 2**31 - 1 for value in (line, text_offset)):
        return jsonify(status="error", message="Posição de leitura inválida."), 400
    if not get_site_status() or not save_reading_position(user["id"], slug, line, text_offset):
        return jsonify(status="error", message="História indisponível."), 404
    return "", 204


@home_bp.route("/api/set_over18", methods=["POST"])
def set_over18():
    user = current_account()
    if not user:
        return jsonify({"status": "error", "message": "Usuário não autenticado."}), 401

    data = request.get_json(silent=True) or {}
    is_over18 = data.get("isOver18")
    if is_over18 is None:
        return jsonify({"status": "error", "message": "Parâmetro isOver18 obrigatório."}), 400

    if not set_user_over18(user.get("username"), bool(is_over18)):
        return jsonify({"status": "error", "message": "Não foi possível atualizar o usuário."}), 500

    return jsonify({"status": "success", "message": "Verificação de idade atualizada."})


# ==================== API COMENTÁRIOS ====================
@home_bp.route("/api/comments/<card_id>", methods=["GET"])
def get_comments(card_id):
    return jsonify(get_comments_for_card(card_id) or {})


@home_bp.route("/api/comments/<card_id>", methods=["POST"])
def add_comment(card_id):
    user = current_account()
    if not user:
        return jsonify({"status": "error", "message": "Usuário não autenticado"}), 401

    data = request.get_json(silent=True) or {}
    raw_comment = data.get("comment", "") or ""
    comment_text = raw_comment.strip()
    if not comment_text:
        return jsonify({"status": "error", "message": "Comentário vazio"}), 400

    comment_text = comment_text.replace("\x00", "")
    comment_text = "".join(ch for ch in comment_text if ch.isprintable() or ch in "\n\t")
    comment_text = comment_text[:120]

    add_or_update_comment(card_id, user["username"], comment_text)
    return jsonify({"status": "success", "message": "Comentário adicionado!"})


@home_bp.route("/api/delete_comment", methods=["POST"])
def delete_comment():
    user = current_account()
    if not user:
        return jsonify({"status": "error", "message": "Usuário não autenticado"}), 401

    data = request.get_json(silent=True) or {}
    card_id = data.get("card")
    target_user = data.get("user")

    if not card_id or not target_user:
        return jsonify({"status": "error", "message": "Dados insuficientes"}), 400

    comments = get_comments_for_card(card_id) or {}
    if target_user not in comments:
        return jsonify({"status": "error", "message": "Comentário não encontrado"}), 404

    if user["username"] != target_user and not user.get("is_admin", False):
        return jsonify({"status": "error", "message": "Permissão negada"}), 403

    db_delete_comment(card_id, target_user)
    return jsonify({"status": "success", "message": "Comentário deletado."})


# ==================== API LIKES ====================
@home_bp.route("/get_likes/<filename>")
def get_likes(filename):
    user = current_account()
    username = user["username"] if user else None

    likes, liked = get_likes_for_card(filename, username)
    return jsonify({
        "likes": likes,
        "user_liked": liked
    })


@home_bp.route("/like/<filename>", methods=["POST"])
def like_card(filename):
    user = current_account()
    if not user:
        return jsonify({"status": "error", "message": "Necessário login"}), 403

    username = user["username"]
    action, likes = toggle_like_card(filename, username)
    return jsonify({
        "status": "success",
        "likes": likes,
        "action": action
    })


# ==================== API DADOS ====================
@home_bp.route("/api/<filename>")
def serve_data(filename):
    if filename == "site_status.json":
        return jsonify({"online": get_site_status()})
    if filename == "links.json":
        if not get_site_status():
            return jsonify({"error": "Site em manutenção."}), 503
        links = get_card_links(public_only=True)
        story_slugs = get_story_slugs()
        for card_file, slug in story_slugs.items():
            if card_file not in links:
                links[card_file] = {}
            links[card_file]["story_slug"] = slug
        return jsonify(links)
    return jsonify({"error": "Endpoint não encontrado."}), 404


# ==================== API ADMIN ====================
@home_bp.route("/admin/toggle_site", methods=["POST"])
@admin_required
def toggle_site():
    data = request.get_json(silent=True) or {}
    online = data.get("online", True)
    set_site_status(bool(online))
    return jsonify({"success": True, "online": bool(online)})
