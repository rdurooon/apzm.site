import sqlite3
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from flask import Flask
from PIL import Image

from routes import registrar_blueprints
from tools import db
from tools.csrf import get_csrf_token, register_csrf_protection


class PartnerWorkflowTests(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(__file__).resolve().parents[1]
        database = Path(directory.name) / "test.db"
        static = Path(directory.name) / "static"
        self.images = static / "images" / "parceiros"
        self.legacy_images = Path(directory.name) / "partner_images"
        for override in (
            patch.object(db, "DATABASE_PATH", database),
            patch("routes.admin_partners.PARTNER_IMAGE_DIR", self.images),
            patch("tools.partner_images.PARTNER_IMAGE_DIR", self.images),
            patch("tools.partner_images.LEGACY_PARTNER_IMAGE_DIR", self.legacy_images),
        ):
            override.start()
            self.addCleanup(override.stop)

        connection = sqlite3.connect(database)
        with connection:
            connection.executescript(
                "CREATE TABLE partners (file TEXT PRIMARY KEY, nome TEXT NOT NULL, descricao TEXT, "
                "site TEXT, instagram TEXT, twitter TEXT, discord TEXT, email TEXT);"
                "INSERT INTO partners (file, nome, email) VALUES ('czbr', 'Parceiro existente', 'legacy@example.invalid');"
            )
        connection.close()
        self.app = Flask(__name__, template_folder=str(root / "templates"), static_folder=str(static))
        self.app.config.update(TESTING=True, SECRET_KEY="partner-tests")
        db.init_app(self.app)
        registrar_blueprints(self.app)
        register_csrf_protection(self.app)
        self.app.context_processor(lambda: {"csrf_token": get_csrf_token})
        with self.app.app_context():
            db.create_user("Admin", "admin@example.invalid", "Sample1!", is_admin=True)
        self.client = self.app.test_client()
        with self.client.session_transaction() as session:
            session.update(username="Admin", _csrf_token="test-token")
        self.headers = {"X-CSRF-Token": "test-token"}

    @staticmethod
    def image():
        data = BytesIO()
        Image.new("RGBA", (8, 8)).save(data, format="PNG")
        data.seek(0)
        return data, "image.png"

    def create(self):
        return self.client.post(
            "/admin/add_partner",
            data={
                "nome": "Novo parceiro",
                "descricao": "Descrição do parceiro",
                "discord": "https://discord.gg/example",
                "logo": self.image(),
                "background": self.image(),
            },
            headers=self.headers,
        )

    def test_create_and_edit_keep_identity_and_only_replace_selected_upload(self):
        created = self.create()
        self.assertEqual(created.status_code, 201)
        partner_id = created.json["file"]
        old = next(p for p in self.client.get("/admin/list_partners").json if p["file"] == partner_id)
        self.assertIn("/static/images/parceiros/logo/", old["logo_url"])
        self.assertIn("/static/images/parceiros/background/", old["background_url"])
        self.assertEqual(old["instagram"], "")
        home = self.client.get("/").get_data(as_text=True)
        self.assertIn(f'data-logo-url="{old["logo_url"]}"', home)
        self.assertIn('data-discord="https://discord.gg/example"', home)
        with self.client.get(old["logo_url"]) as image:
            self.assertEqual(image.mimetype, "image/png")
        updated = self.client.post(
            f"/admin/update_partner/{partner_id}",
            data={"nome": "Nome editado", "descricao": "Descrição editada", "logo": self.image()},
            headers=self.headers,
        )
        self.assertEqual(updated.status_code, 200)
        partner = next(p for p in self.client.get("/admin/list_partners").json if p["file"] == partner_id)
        self.assertEqual(partner["nome"], "Nome editado")
        self.assertEqual(partner["background_url"], old["background_url"])
        self.assertNotEqual(partner["logo_url"], old["logo_url"])
        self.assertEqual(partner["discord"], "")
        self.assertEqual(self.client.get(old["logo_url"]).status_code, 404)
        self.assertEqual(len(list(self.images.glob("*/*"))), 2)

    def test_migrates_previous_uploads_by_image_kind_and_keeps_old_urls_working(self):
        logo = "a" * 32 + ".png"
        background = "b" * 32 + ".png"
        self.legacy_images.mkdir()
        for filename in (logo, background):
            (self.legacy_images / filename).write_bytes(self.image()[0].getvalue())
        with self.app.app_context():
            connection = db.get_db()
            connection.execute("UPDATE partners SET logo_image = ?, background_image = ?", (logo, background))
            connection.commit()
            db.init_db()
            db.init_db()

        for folder, filename in (("logo", logo), ("background", background)):
            self.assertFalse((self.legacy_images / filename).exists())
            self.assertTrue((self.images / folder / filename).is_file())
            with self.client.get(f"/parceiros/imagens/{filename}", follow_redirects=True) as response:
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.request.path, f"/static/images/parceiros/{folder}/{filename}")

    def test_delete_removes_partner_images_and_news_links(self):
        created = self.create()
        partner_id = created.json["file"]
        partner = next(p for p in self.client.get("/admin/list_partners").json if p["file"] == partner_id)
        with self.app.app_context():
            linked = db.insert_news("Linked", "", "News text", "photo.png", {
                "text": "Partner", "type": "partner", "target": partner_id,
            })
            old_link = db.insert_news("Legacy link", "", "News text", "photo.png", {
                "text": "Partner", "type": "partner", "url": partner_id,
            })
            db.insert_card(partner_id, "Unrelated card", "")
            unrelated = db.insert_news("Unrelated", "", "News text", "photo.png", {
                "text": "Other", "type": "card", "target": partner_id,
            })

        url = f"/admin/delete_partner/{partner_id}"
        self.assertEqual(self.client.delete(url).status_code, 400)
        self.assertEqual(self.client.delete(url, headers=self.headers).status_code, 200)
        self.assertEqual(self.client.delete(url, headers=self.headers).status_code, 404)
        self.assertNotIn(partner_id, [p["file"] for p in self.client.get("/admin/list_partners").json])
        self.assertEqual(self.client.get(partner["logo_url"]).status_code, 404)
        self.assertEqual(self.client.get(partner["background_url"]).status_code, 404)
        with self.app.app_context():
            self.assertIsNone(db.get_news_item(linked)["button"])
            self.assertIsNone(db.get_news_item(old_link)["button"])
            self.assertEqual(db.get_news_item(unrelated)["button"]["target"], partner_id)

    def test_delete_legacy_partner_removes_assets_named_after_its_id(self):
        for folder, filename in (("logo", "czbr.png"), ("background", "czbr.jpg")):
            path = self.images / folder / filename
            path.parent.mkdir(parents=True)
            path.write_bytes(b"test image")

        self.assertEqual(self.client.delete("/admin/delete_partner/czbr", headers=self.headers).status_code, 200)
        self.assertEqual(list(self.images.glob("*/*")), [])

    def test_legacy_partner_keeps_static_images_and_unedited_metadata(self):
        response = self.client.get("/admin")
        self.assertIn(b"admin-partner-form", response.data)
        legacy = self.client.get("/admin/list_partners").json[0]
        self.assertTrue(legacy["logo_url"].endswith("/logo/czbr.png"))
        self.assertTrue(legacy["background_url"].endswith("/background/czbr.jpg"))
        self.assertEqual(legacy["discord"], "")
        result = self.client.post(
            "/admin/update_partner/czbr",
            data={"nome": "Parceiro existente", "descricao": "Nova descrição"},
            headers=self.headers,
        )
        self.assertEqual(result.status_code, 200)
        with self.app.app_context():
            self.assertEqual(db.get_partners()[0]["email"], "legacy@example.invalid")

    def test_invalid_images_or_links_do_not_write_files(self):
        for fields in ({"logo": (BytesIO(b"invalid"), "broken.png")}, {"site": "mailto:test@example.invalid"}):
            result = self.client.post(
                "/admin/add_partner",
                data={"nome": "Parceiro", "descricao": "Descrição", "background": self.image(), **fields},
                headers=self.headers,
            )
            self.assertEqual(result.status_code, 400)
        self.assertFalse(self.images.exists())

    def test_admin_and_csrf_required_for_mutations(self):
        response = self.client.post("/admin/add_partner")
        self.assertEqual(response.status_code, 400)
        with self.client.session_transaction() as session:
            session.clear()
        self.assertEqual(self.client.post("/admin/add_partner").status_code, 302)
