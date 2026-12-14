# email.py
import os
import smtplib
import secrets
import hashlib
import logging
from tools.db import (
    create_password_reset_token,
    get_valid_password_reset_token,
    reset_password_with_token,
)
from tools.db.users import get_password_reset_recipient
from tools.csrf import get_csrf_token
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from flask import Blueprint, current_app, request, jsonify, render_template, url_for
from datetime import datetime, timedelta, timezone

email_bp = Blueprint("email", __name__)
RESET_RESPONSE = "Se houver uma conta associada a este email, enviaremos as instruções para redefinição da senha."

# ==========================
# CONFIGURAÇÃO SMTP DINÂMICA
# ==========================
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # sobe de routes/ para raiz
CREDS_PATH = os.path.join(BASE_DIR, "data", "email_creds.key")

SMTP_SERVER = "smtp.gmail.com"
SMTP_PORT = 587
FROM_EMAIL = "suporte@amapazombies.com.br"


@email_bp.after_request
def protect_recovery_response(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


def load_smtp_credentials():
    credentials = {}
    try:
        with open(CREDS_PATH, encoding="utf-8") as handle:
            for line in handle:
                name, separator, value = line.strip().partition("=")
                if separator:
                    credentials[name] = value.strip()
    except FileNotFoundError:
        return None
    except (OSError, UnicodeError):
        logging.exception("Falha ao ler a configuração de e-mail.")
        return None

    user = credentials.get("EMAIL")
    password = credentials.get("PW_APP")
    return (user, password) if user and password else None

# ==========================
# Rota: requisitar reset
# ==========================
@email_bp.route("/forgot_password", methods=["POST"])
def forgot_password():
    data = request.get_json(silent=True)
    email = data.get("email") if isinstance(data, dict) else None

    if not isinstance(email, str) or not email.strip() or len(email) > 254:
        return jsonify({"status": "error", "message": "Informe o email."}), 400
    email = email.strip()

    smtp_credentials = load_smtp_credentials()
    if smtp_credentials is None:
        return jsonify({
            "status": "error",
            "message": "A recuperação de senha por e-mail está indisponível.",
        }), 503

    recipient = get_password_reset_recipient(email)
    if not recipient:
        return jsonify({"status": "success", "message": RESET_RESPONSE})
    user_id, email = recipient

    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    expires_at = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    create_password_reset_token(user_id, token_hash, expires_at)
    origin = current_app.config.get("PUBLIC_ORIGIN", "https://amapazombies.com.br")
    reset_link = origin.rstrip("/") + url_for("email.reset_password", token=token)

    # Monta mensagem HTML estilizada
    html = f"""
    <html>
    <head>
        <style>
            body {{
                font-family: Arial, sans-serif;
                background-color: #f2f2f2;
                margin: 0;
                padding: 0;
            }}
            .container {{
                max-width: 600px;
                margin: 20px auto;
                background-color: #ffffff;
                border-radius: 8px;
                overflow: hidden;
                box-shadow: 0 0 10px rgba(0,0,0,0.1);
            }}
            .header {{
                background-color: darkgreen;
                text-align: center;
                padding: 25px;
            }}
            .header img {{
                max-width: 100%;
                height: auto;
            }}
            .content {{
                padding: 35px;
                color: #333333;
                line-height: 1.6;
                font-size: 16px;
                font-family: Arial, sans-serif;
            }}
            .btn {{
                display: inline-block;
                padding: 14px 28px;
                background-color: darkgreen;
                color: white !important;
                text-decoration: none;
                font-weight: bold;
                font-size: 16px;
                border-radius: 5px;
                margin: 20px 0;
            }}
            .btn:hover {{
                background-color: #006400;
            }}
            .fallback {{
                font-size: 13px;
                color: #555555;
                word-break: break-all;
            }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <img src="https://amapazombies.com.br/static/images/amapazombies_logo.png" alt="Amapá Zombies">
            </div>
            <div class="content">
                <p>Olá,</p>
                <p>Você solicitou a redefinição de senha no <b>Amapá Zombies</b>.</p>
                <p>Este link é válido por <b>1 hora</b> e deve ser usado apenas por você. Não compartilhe com ninguém.</p>
                <p>Clique no botão abaixo para redefinir sua senha:</p>
                <p style="text-align:center;">
                    <a class="btn" href="{reset_link}">Redefinir senha</a>
                </p>
                <p class="fallback">Caso o botão não funcione, copie e cole este link no navegador:</p>
                <p class="fallback">{reset_link}</p>
                <p>Se você não solicitou esta ação, ignore este email.</p>
            </div>
        </div>
    </body>
    </html>
    """

    # Monta mensagem MIME
    msg = MIMEMultipart("alternative")
    msg["Subject"] = "Recuperação de Senha - Amapá Zombies"
    msg["From"] = f"Amapá Zombies <{FROM_EMAIL}>"
    msg["To"] = email
    msg.attach(MIMEText(html, "html"))

    smtp_user, smtp_password = smtp_credentials
    try:
        with smtplib.SMTP(SMTP_SERVER, SMTP_PORT) as server:
            server.starttls()
            server.login(smtp_user, smtp_password)
            server.sendmail(smtp_user, email, msg.as_string())
    except Exception:
        logging.exception("Falha ao enviar email de recuperação de senha.")

    return jsonify({"status": "success", "message": RESET_RESPONSE})

# ==========================
# Rota: resetar senha
# ==========================
@email_bp.route("/reset_password/<token>", methods=["GET", "POST"])
def reset_password(token):
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    info = get_valid_password_reset_token(token_hash)

    # ================== TOKEN INVÁLIDO OU EXPIRADO ==================
    if not info:
        return f"""
        <html>
        <head>
            <link rel="stylesheet" href="{url_for('static', filename='css/motion.css')}">
            <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
            <link rel="icon" type="image/png" href="https://amapazombies.com.br/static/images/icon.png" />
            <title>Token inválido - Amapá Zombies</title>
            <style>
                body {{
                    font-family: Arial, sans-serif;
                    background-color: #f2f2f2;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    height: 100vh;
                    margin: 0;
                    color: darkgreen;
                    text-align: center;
                }}
                .logo {{
                    position: absolute;
                    top: 20px;
                    left: 20px;  /* Alterado para esquerda */
                }}
                .logo img {{
                    height: 60px;
                }}
                .container {{
                    background-color: #ffffff;
                    padding: 40px;
                    border-radius: 10px;
                    box-shadow: 0 0 15px rgba(0,0,0,0.2);
                    max-width: 400px;
                    width: 100%;
                }}
                h2 {{
                    margin-bottom: 20px;
                }}
                p {{
                    margin-bottom: 30px;
                }}
                .btn {{
                    padding: 12px 24px;
                    background-color: white;
                    border: 2px solid darkgreen;
                    border-radius: 8px;
                    color: darkgreen;
                    font-weight: bold;
                    text-decoration: none;
                    display: inline-block;
                    cursor: pointer;
                }}
                .btn:hover {{
                    background-color: darkgreen;
                    color: white;
                }}
            </style>
        </head>
        <body>
            <a class="logo" href="https://amapazombies.com.br">
                <img src="https://amapazombies.com.br/static/images/common/amapazombies.png" alt="Amapá Zombies">
            </a>
            <div class="container">
                <h2>Token inválido ou expirado</h2>
                <p>O link que você tentou acessar não é mais válido. Por favor, solicite uma nova redefinição de senha.</p>
                <a class="btn" href="https://amapazombies.com.br">Voltar para página inicial</a>
            </div>
        </body>
        </html>
        """, 400

    # ================== GET: PÁGINA DE REDEFINIÇÃO ==================
    if request.method == "GET":
        return render_template("reset_password.html", csrf_token=get_csrf_token())

    # ================== POST: PROCESSA NOVA SENHA ==================
    if request.method == "POST":
        new_password = request.form.get("password", "")

        import re
        errors = []
        if len(new_password) < 8:
            errors.append("Senha deve ter pelo menos 8 caracteres.")
        if not re.search(r"[A-Z]", new_password):
            errors.append("Senha deve ter pelo menos uma letra maiúscula.")
        if not re.search(r"[a-z]", new_password):
            errors.append("Senha deve ter pelo menos uma letra minúscula.")
        if not re.search(r"[0-9]", new_password):
            errors.append("Senha deve ter pelo menos um número.")
        if not re.search(r"[!@#$%^&*]", new_password):
            errors.append("Senha deve ter pelo menos um caractere especial (!@#$%^&*).")

        if errors:
            return "<br>".join(errors), 400

        if reset_password_with_token(token_hash, new_password):

            # ================== PÁGINA DE SUCESSO COM REDIRECIONAMENTO ==================
            return f"""
            <html>
            <head>
            <link rel="stylesheet" href="{url_for('static', filename='css/motion.css')}">
                <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
                <link rel="icon" type="image/png" href="https://amapazombies.com.br/static/images/icon.png" />
                <title>Senha redefinida - Amapá Zombies</title>
                <meta http-equiv="refresh" content="5; url=https://amapazombies.com.br">
                <style>
                    body {{
                        font-family: Arial, sans-serif;
                        background-color: #f2f2f2;
                        display: flex;
                        justify-content: center;
                        align-items: center;
                        height: 100vh;
                        margin: 0;
                        color: darkgreen;
                        text-align: center;
                    }}
                    .logo {{
                        position: absolute;
                        top: 20px;
                        left: 20px;
                    }}
                    .logo img {{
                        height: 60px;
                    }}
                    .container {{
                        background-color: #ffffff;
                        padding: 40px;
                        border-radius: 10px;
                        box-shadow: 0 0 15px rgba(0,0,0,0.2);
                        max-width: 400px;
                        width: 100%;
                    }}
                    h2 {{
                        margin-bottom: 20px;
                    }}
                    p {{
                        margin-bottom: 30px;
                    }}
                    .btn {{
                        padding: 12px 24px;
                        background-color: white;
                        border: 2px solid darkgreen;
                        border-radius: 8px;
                        color: darkgreen;
                        font-weight: bold;
                        text-decoration: none;
                        display: inline-block;
                        cursor: pointer;
                    }}
                    .btn:hover {{
                        background-color: darkgreen;
                        color: white;
                    }}
                </style>
            </head>
            <body>
                <a class="logo" href="https://amapazombies.com.br">
                    <img src="https://amapazombies.com.br/static/images/common/amapazombies.png" alt="Amapá Zombies">
                </a>
                <div class="container">
                    <h2>Senha redefinida com sucesso!</h2>
                    <p>Você será redirecionado automaticamente para a página inicial em 5 segundos.</p>
                    <a class="btn" href="https://amapazombies.com.br">Ir agora para página inicial</a>
                </div>
            </body>
            </html>
            """
        else:
            return "Usuário não encontrado.", 404
