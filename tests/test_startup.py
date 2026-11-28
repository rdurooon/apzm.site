import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase


class CleanCheckoutTests(TestCase):
    def test_startup_without_data_or_smtp_and_robots_at_root(self):
        root = Path(__file__).resolve().parents[1]
        with TemporaryDirectory() as scratch:
            checkout = Path(scratch)
            shutil.copy2(root / "main.py", checkout / "main.py")
            ignore = shutil.ignore_patterns("__pycache__", "*.key", "*.db")
            for folder in ("routes", "tools", "templates", "static"):
                shutil.copytree(root / folder, checkout / folder, ignore=ignore)

            script = """
import contextlib
import io
from pathlib import Path
from unittest.mock import patch

with contextlib.redirect_stdout(io.StringIO()):
    from main import app, criar_app

assert Path("data/fernet.key").is_file()
assert Path("data/secret_key.key").is_file()
assert Path("data/apzm_database.db").is_file()
with contextlib.redirect_stdout(io.StringIO()):
    assert criar_app().secret_key == app.secret_key

client = app.test_client()
assert client.get("/").status_code == 200
robots = client.get("/robots.txt")
assert robots.status_code == 200
assert robots.mimetype == "text/plain"
assert robots.data == Path("static/robots.txt").read_bytes()
assert client.head("/robots.txt").status_code == 200
robots.close()

with client.session_transaction() as session:
    session["_csrf_token"] = "test-token"
response = client.post("/forgot_password", json={"email": "any@example.invalid"},
                       headers={"X-CSRF-Token": "test-token"})
assert response.status_code == 503, response.status_code

Path("data/email_creds.key").write_text("EMAIL=test@example.invalid\\nPW_APP=placeholder\\n", encoding="utf-8")
from tools.db import create_user
with app.app_context():
    create_user("Member", "member@example.invalid", "Sample1!", is_admin=False)
with patch("routes.email.smtplib.SMTP") as smtp:
    response = client.post("/forgot_password", json={"email": "member@example.invalid"},
                           headers={"X-CSRF-Token": "test-token"})
    assert response.status_code == 200, response.status_code
    smtp.return_value.__enter__.return_value.sendmail.assert_called_once()
"""
            result = subprocess.run(
                [sys.executable, "-c", script],
                cwd=checkout,
                capture_output=True,
                text=True,
                timeout=20,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
