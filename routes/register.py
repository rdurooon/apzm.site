from datetime import datetime
import pytz
from sqlite3 import IntegrityError

from flask import Blueprint, flash, jsonify, redirect, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash
from tools.account_session import current_account
from tools.csrf import get_csrf_token
from tools.db import (
    create_user,
    get_user_by_email,
    get_user_by_username,
    promote_user as db_promote_user,
    demote_user as db_demote_user,
    delete_user as db_delete_user,
    can_change_username,
    update_username,
)
from tools.db.users import get_password_hash

register_bp = Blueprint("register_bp", __name__)


DUMMY_PASSWORD_HASH = generate_password_hash("invalid-account")


@register_bp.after_request
def prevent_caching(response):
    response.headers["Cache-Control"] = "no-store"
    return response


def start_account_session(user_id):
    session.clear()
    session["user_id"] = user_id


def login_response(status, message, code, **fields):
    if not request.is_json:
        flash(message, "login-success" if status == "success" else "login-error")
        return redirect(url_for("home.home"), code=303)
    if status == "success":
        fields["csrf_token"] = get_csrf_token()
    return jsonify(status=status, message=message, **fields), code


def json_fields():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


# ==========================
# Rotas de autenticação
# ==========================
@register_bp.route("/login", methods=["POST"])
def login_user():
    data = json_fields() if request.is_json else request.form
    email = data.get("email")
    password = data.get("password")

    if not isinstance(email, str) or not email.strip() or len(email.strip()) > 254:
        return login_response("error", "Informe um email válido.", 400)
    if not isinstance(password, str) or not password or len(password) > 1024:
        return login_response("error", "Informe sua senha.", 400)

    user = get_user_by_email(email)
    password_matches = check_password_hash(user["password_hash"] if user else DUMMY_PASSWORD_HASH, password)
    if not user or not password_matches:
        return login_response("fail", "Email ou senha incorretos.", 401)

    start_account_session(user["id"])
    return login_response(
        "success", f"Bem-vindo de volta, {user['username']}!", 200,
        username=user["username"], is_over_18=bool(user["is_over_18"]),
        is_admin=bool(user["is_admin"]),
    )


@register_bp.route("/register", methods=["POST"])
def register_user():
    data = json_fields()
    username = data.get("username")
    email = data.get("email")
    password = data.get("password")

    if not all(isinstance(value, str) and value.strip() for value in (username, email, password)):
        return jsonify({"status": "error", "message": "Todos os campos são obrigatórios."}), 400
    if len(email.strip()) > 254 or "\r" in email or "\n" in email or len(password) > 1024:
        return jsonify(status="error", message="Confira o email e a senha informados."), 400

    username = username.strip()
    if get_user_by_username(username, profile_only=True):
        return jsonify({"status": "error", "message": "Usuário já existe."}), 400
    try:
        user_id = create_user(username, email, password, is_admin=False)
    except IntegrityError:
        return jsonify(status="error", message="Não foi possível cadastrar. Confira os dados informados."), 400

    start_account_session(user_id)

    return jsonify({
        "status": "success",
        "message": "Cadastro realizado com sucesso!",
        "username": username,
        "is_over_18": False,
        "is_admin": False,
        "csrf_token": get_csrf_token(),
    })


# ==========================
# Funções administrativas
# ==========================

def promote_user(user_id):
    return db_promote_user(user_id)


def demote_user(user_id):
    return db_demote_user(user_id)


def delete_user(user_id):
    return db_delete_user(user_id)


@register_bp.route("/delete_account", methods=["POST"])
def api_delete_user():
    user = current_account()
    if not user:
        return jsonify({"status": "error", "message": "Usuário não logado."}), 401

    password = json_fields().get("password")
    if not isinstance(password, str) or not password or len(password) > 1024:
        return jsonify(status="error", message="Digite sua senha para confirmar."), 400
    password_hash = get_password_hash(user["id"])
    if not password_hash or not check_password_hash(password_hash, password):
        return jsonify(status="error", message="Senha incorreta."), 403

    if db_delete_user(user["id"], verified_password_hash=password_hash):
        session.clear()
        return jsonify({"status": "success", "message": "Conta deletada com sucesso!"})

    return jsonify(status="error", message="Não foi possível deletar a conta. Tente novamente."), 409


# ==========================
# Rotas para alterar dados da conta
# ==========================

@register_bp.route("/api/change_username", methods=["POST"])
def change_username():
    """Altera o username do usuário após validar a senha."""
    user = current_account()
    if not user:
        return jsonify({"status": "error", "message": "Usuário não logado."}), 401

    data = json_fields()
    new_username = data.get("new_username")
    password = data.get("password")
    
    if not isinstance(new_username, str) or not new_username.strip() or not isinstance(password, str) or not password or len(password) > 1024:
        return jsonify({"status": "error", "message": "Novo username e senha são obrigatórios."}), 400
    
    new_username = new_username.strip()
    current_username = user["username"]
    if new_username == current_username:
        return jsonify({"status": "error", "message": "O novo nome é igual ao atual."}), 400
    
    # Verifica se o usuário pode alterar o username
    can_change, lock_until = can_change_username(current_username)
    if not can_change:
        days_remaining = (lock_until - datetime.now(pytz.timezone("America/Sao_Paulo"))).days
        return jsonify({
            "status": "error", 
            "message": f"Você só poderá alterar seus dados novamente em {days_remaining} dias."
        }), 400
    
    # Valida a senha
    password_hash = get_password_hash(user["id"])
    if not password_hash or not check_password_hash(password_hash, password):
        return jsonify({"status": "error", "message": "Senha incorreta."}), 400
    
    # Tenta atualizar o username
    success, message = update_username(current_username, new_username)
    
    if success:
        session.pop("username", None)
        return jsonify({
            "status": "success",
            "message": message,
            "new_username": new_username
        })
    else:
        return jsonify({
            "status": "error",
            "message": message
        }), 400
