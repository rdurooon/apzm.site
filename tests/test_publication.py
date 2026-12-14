from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from flask import Flask

from routes import registrar_blueprints
from tools import db
from tools.csrf import get_csrf_token


class PublicStoryTests(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        scratch = directory.name
        for override in (
            patch.object(db, "DATABASE_PATH", str(Path(scratch) / "stories.db")),
            patch("routes.home.STORY_PDF_DIR", scratch),
            patch("routes.home.CARDS_FOLDER", scratch),
        ):
            override.start()
            self.addCleanup(override.stop)
        root = Path(__file__).resolve().parents[1]
        self.app = Flask(__name__, template_folder=str(root / "templates"))
        self.app.config.update(TESTING=True, SECRET_KEY="test-secret")
        db.init_app(self.app)
        registrar_blueprints(self.app)
        self.app.context_processor(lambda: {"csrf_token": get_csrf_token})
        self.client = self.app.test_client()
        self.card = "test.png"
        self.card_image = Path(scratch) / self.card
        with self.app.app_context():
            db.insert_card(self.card, "Story", "Description")
            filename = "a" * 32 + ".pdf"
            (Path(scratch) / filename).write_bytes(b"%PDF-1.7")
            db.save_story_pdf(self.card, filename, "story.pdf")

    def save(self, content, **options):
        with self.app.app_context():
            db.save_story(self.card, "example", content, **options)

    def assert_not_public(self):
        self.assertNotIn(self.card, self.client.get("/api/links.json").json)
        self.assertEqual(self.client.get("/historia/example").status_code, 404)
        self.assertEqual(self.client.get("/historia/example/baixar").status_code, 404)

    def test_first_draft_and_future_publication_hide_text_slug_and_pdf(self):
        self.save("First draft", action="draft")
        self.assert_not_public()
        future = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
        self.save("Scheduled text", action="scheduled", scheduled_at=future)
        self.assert_not_public()

    def test_due_story_is_discoverable_before_any_visit_to_its_reader(self):
        past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        self.save("Scheduled text", action="scheduled", scheduled_at=past)
        self.assertEqual(self.client.get("/api/links.json").json[self.card]["story_slug"], "example")
        self.assertIn(b"Scheduled text", self.client.get("/historia/example").data)
        download = self.client.get("/historia/example/baixar")
        self.addCleanup(download.close)
        self.assertEqual(download.status_code, 200)

    def test_revised_draft_keeps_previous_public_text(self):
        self.save("Public version")
        self.save("Private revision", action="draft")
        response = self.client.get("/historia/example")
        self.assertIn(b"Public version", response.data)
        self.assertNotIn(b"Private revision", response.data)
        self.assertEqual(self.client.get("/api/links.json").json[self.card]["story_slug"], "example")

    def test_hidden_card_removes_story_pdf_and_map_link_from_public_routes(self):
        self.save("Public version")
        with self.app.app_context():
            db.save_card_links(self.card, "https://example.invalid/map")
            db.update_card(self.card, visible=False)
            self.assertIsNotNone(db.get_story_by_card_file(self.card))
        self.assert_not_public()

    def test_maintenance_blocks_public_content_and_keeps_site_status_available(self):
        self.save("Public version")
        with self.app.app_context():
            db.set_site_status(False)
        for url in ("/", "/historia/example", "/historia/example/baixar", "/api/links.json", "/api/news.json"):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 503)
        self.assertEqual(self.client.get("/api/site_status.json").json, {"online": False})

    def test_old_draft_with_null_published_text_stays_private_after_init(self):
        self.save("Private legacy draft", action="draft")
        with self.app.app_context():
            connection = db.get_db()
            connection.execute("UPDATE stories SET published_content = NULL")
            connection.commit()
            db.init_db()
        self.assert_not_public()

    def test_home_shows_empty_messages_only_for_empty_sections(self):
        self.card_image.touch()
        home = self.client.get("/").get_data(as_text=True)
        self.assertNotIn("Nenhum card disponível.", home)
        self.assertIn("Nenhum parceiro disponível.", home)

        with self.app.app_context():
            db.update_card(self.card, visible=False)
            db.save_partner(
                "example", dict(nome="Parceiro de teste", descricao="", site="", instagram="", twitter="", discord=""),
                dict(logo_image=None, background_image=None), create=True,
            )
        home = self.client.get("/").get_data(as_text=True)
        self.assertIn("Nenhum card disponível.", home)
        self.assertNotIn("Nenhum parceiro disponível.", home)
