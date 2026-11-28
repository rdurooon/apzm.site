import os
import tempfile
import unittest
import hashlib
from datetime import datetime, timedelta, timezone
from io import BytesIO

from flask import Flask
from PIL import Image
from pypdf import PdfWriter
from werkzeug.datastructures import FileStorage
from werkzeug.security import check_password_hash

from routes.admin import _read_validated_pdf
from routes.auth import auth_bp
from routes.home import home_bp
from routes.register import register_bp
from tools import db
from tools.csrf import register_csrf_protection
from tools.uploads import read_validated_image, save_internal_upload


class SecurityWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.original_db_path = db.DATABASE_PATH
        db.DATABASE_PATH = os.path.join(self.tmpdir.name, "security.db")

        self.app = Flask(__name__)
        self.app.config.update(TESTING=True, SECRET_KEY="test-secret")
        db.init_app(self.app)
        self.app.register_blueprint(home_bp)
        self.app.register_blueprint(register_bp)
        self.app.register_blueprint(auth_bp)
        register_csrf_protection(self.app)
        self.client = self.app.test_client()

        with self.app.app_context():
            db.create_user("AdminUser", "admin@example.com", "Initial1!", is_admin=True)
            db.create_user("RegularUser", "regular@example.com", "Initial1!")

    def tearDown(self):
        db.DATABASE_PATH = self.original_db_path
        self.tmpdir.cleanup()

    def _login_as_admin(self, csrf_token="valid-token"):
        with self.client.session_transaction() as session:
            session["username"] = "AdminUser"
            session["_csrf_token"] = csrf_token

    def test_site_toggle_requires_admin_and_csrf_and_rejects_other_methods(self):
        unauthorized = self.client.post("/admin/toggle_site", json={"online": False})
        self.assertEqual(unauthorized.status_code, 302)

        with self.client.session_transaction() as session:
            session["username"] = "RegularUser"
        non_admin = self.client.post("/admin/toggle_site", json={"online": False})
        self.assertEqual(non_admin.status_code, 302)

        self._login_as_admin()
        missing_token = self.client.post("/admin/toggle_site", json={"online": False})
        self.assertEqual(missing_token.status_code, 400)

        changed = self.client.post(
            "/admin/toggle_site",
            json={"online": False},
            headers={"X-CSRF-Token": "valid-token"},
        )
        self.assertEqual(changed.status_code, 200)
        self.assertFalse(changed.get_json()["online"])

        alternate_method = self.client.put(
            "/admin/toggle_site", headers={"X-CSRF-Token": "valid-token"}
        )
        self.assertEqual(alternate_method.status_code, 405)
        self.assertEqual(self.client.get("/admin/toggle_site").status_code, 405)

    def test_csrf_rejects_cross_site_and_logout_get(self):
        self._login_as_admin()
        cross_site = self.client.post(
            "/api/set_over18",
            json={"isOver18": True},
            headers={"X-CSRF-Token": "valid-token", "Sec-Fetch-Site": "cross-site"},
        )
        self.assertEqual(cross_site.status_code, 400)
        self.assertEqual(self.client.get("/logout").status_code, 405)

    def test_image_upload_checks_extension_mime_and_real_content(self):
        image_buffer = BytesIO()
        Image.new("RGB", (2, 2), "red").save(image_buffer, format="PNG")
        image_bytes = image_buffer.getvalue()

        valid = FileStorage(BytesIO(image_bytes), filename="image.png", content_type="image/png")
        self.assertEqual(read_validated_image(valid)[0], ".png")

        wrong_mime = FileStorage(BytesIO(image_bytes), filename="image.png", content_type="text/plain")
        self.assertIsNone(read_validated_image(wrong_mime))

        wrong_content = FileStorage(BytesIO(b"not an image"), filename="image.png", content_type="image/png")
        self.assertIsNone(read_validated_image(wrong_content))

        traversal = FileStorage(BytesIO(image_bytes), filename="../image.png", content_type="image/png")
        self.assertIsNone(read_validated_image(traversal))

    def test_internal_upload_refuses_overwrite_and_pdf_requires_valid_structure(self):
        image_buffer = BytesIO()
        Image.new("RGB", (1, 1), "blue").save(image_buffer, format="PNG")
        target_dir = os.path.join(self.tmpdir.name, "uploads")
        save_internal_upload(target_dir, "a" * 32 + ".png", image_buffer.getvalue())
        with self.assertRaises(FileExistsError):
            save_internal_upload(target_dir, "a" * 32 + ".png", image_buffer.getvalue())

        pdf_buffer = BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=72, height=72)
        writer.write(pdf_buffer)
        valid_pdf = FileStorage(BytesIO(pdf_buffer.getvalue()), filename="story.pdf", content_type="application/pdf")
        self.assertIsNotNone(_read_validated_pdf(valid_pdf))

        fake_pdf = FileStorage(BytesIO(b"%PDF-not-valid"), filename="story.pdf", content_type="application/pdf")
        self.assertIsNone(_read_validated_pdf(fake_pdf))

    def test_password_reset_token_is_hashed_persistent_and_used_once(self):
        raw_token = "token-de-teste"
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        expires_at = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()

        with self.app.app_context():
            user = db.get_user_by_username("RegularUser")
            db.create_password_reset_token(user["id"], token_hash, expires_at)
            stored = db.get_valid_password_reset_token(token_hash)

            self.assertEqual(stored["user_id"], user["id"])
            self.assertIsNone(db.get_valid_password_reset_token(raw_token))
            self.assertTrue(db.reset_password_with_token(token_hash, "SenhaNova1!"))
            self.assertFalse(db.reset_password_with_token(token_hash, "OutraSenha1!"))

            updated_user = db.get_user_by_username("RegularUser")
            self.assertTrue(check_password_hash(updated_user["password_hash"], "SenhaNova1!"))

    def test_expired_password_reset_token_is_rejected(self):
        token_hash = hashlib.sha256(b"token-expirado").hexdigest()
        expires_at = (datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat()

        with self.app.app_context():
            user = db.get_user_by_username("RegularUser")
            db.create_password_reset_token(user["id"], token_hash, expires_at)

            self.assertIsNone(db.get_valid_password_reset_token(token_hash))
            self.assertFalse(db.reset_password_with_token(token_hash, "SenhaNova1!"))


if __name__ == "__main__":
    unittest.main()
