import os
from flask import Flask, jsonify, redirect, request, session, url_for
from secrets import token_urlsafe
from routes import registrar_blueprints
from tools.account_session import current_account
from tools.csrf import get_csrf_token, register_csrf_protection
from tools.db import init_app, get_admin_count
from tools.secret_key import get_or_create_secret_key


# ========== VERIFICAÇÃO DE SESSÃO ==========
def _verificar_sessao_usuario():
    if "user_id" not in session and "username" not in session:
        return None

    account = current_account()
    if not account:
        session.clear()
        if request.path.startswith("/api/"):
            return jsonify(status="error", message="Usuário não autenticado."), 401
        return redirect(url_for("home.session_denied"))

    if "user_id" not in session:
        session["user_id"] = account["id"]
        session.pop("username", None)

    return None


# ========== CONFIGURAÇÃO DA APLICAÇÃO ==========
def _init_bootstrap_admin(app):
    with app.app_context():
        if get_admin_count() == 0:
            token = token_urlsafe(24)
            app.config["BOOTSTRAP_ADMIN_TOKEN"] = token
            app.config["BOOTSTRAP_ADMIN_TOKEN_USED"] = False
            print(f"Bootstrap admin access available at http://127.0.0.1:5000/admin_access/{token}")
        else:
            app.config["BOOTSTRAP_ADMIN_TOKEN"] = None
            app.config["BOOTSTRAP_ADMIN_TOKEN_USED"] = True


def criar_app():
    app = Flask(__name__)
    app.config['SECRET_KEY'] = get_or_create_secret_key()
    app.config.update(
        MAX_CONTENT_LENGTH=50 * 1024 * 1024,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.environ.get("SESSION_COOKIE_SECURE", "").lower() in {"1", "true"},
        PUBLIC_ORIGIN=os.environ.get("APZM_PUBLIC_ORIGIN", "https://amapazombies.com.br"),
    )

    init_app(app)
    _init_bootstrap_admin(app)

    @app.context_processor
    def inject_csrf_token():
        return {"csrf_token": get_csrf_token}

    # Carrega as rotas
    registrar_blueprints(app)
    
    # Middleware de autenticação
    app.before_request(_verificar_sessao_usuario)
    register_csrf_protection(app)

    return app


# ========== INSTÂNCIA GLOBAL ==========
app = criar_app()


# ========== EXECUÇÃO LOCAL ==========
if __name__ == "__main__":
    app.run(debug=True, host='0.0.0.0', port=5000)
