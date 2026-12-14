import os
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from flask import Flask
from PIL import Image

from routes.admin import admin_bp
from routes.home import home_bp
from tools import db
from tools.csrf import register_csrf_protection


class CardIntegrityTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = db.DATABASE_PATH
        db.DATABASE_PATH = os.path.join(self.temp_dir.name, "cards_test.db")

        self.app = Flask(__name__)
        self.app.config.update(TESTING=True, SECRET_KEY="test-secret")
        db.init_app(self.app)
        self.app.register_blueprint(home_bp)
        self.app.register_blueprint(admin_bp)
        register_csrf_protection(self.app)
        self.client = self.app.test_client()

        with self.app.app_context():
            db.create_user("Admin", "admin@example.com", "Initial1!", is_admin=True)
            db.create_user("Member", "member@example.com", "Initial1!")

        with self.client.session_transaction() as session:
            session["username"] = "Admin"
            session["_csrf_token"] = "valid-test-token"

    def tearDown(self):
        db.DATABASE_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def add_card(self, file_name, title, description):
        with self.app.app_context():
            db.insert_card(file_name, title, description)

    @staticmethod
    def image_bytes(color, image_format="PNG"):
        image_buffer = BytesIO()
        Image.new("RGB", (4, 4), color).save(image_buffer, format=image_format)
        return image_buffer.getvalue()

    def create_card_images(self, file_name, card_dir, title_dir):
        os.makedirs(card_dir, exist_ok=True)
        os.makedirs(title_dir, exist_ok=True)
        card_path = os.path.join(card_dir, file_name)
        title_path = os.path.join(title_dir, f"{os.path.splitext(file_name)[0]}.png")
        with open(card_path, "wb") as image_file:
            image_file.write(self.image_bytes("red"))
        with open(title_path, "wb") as image_file:
            image_file.write(self.image_bytes("blue"))
        return card_path, title_path

    @staticmethod
    def image_pixel(path):
        with Image.open(path) as image:
            return image.getpixel((0, 0))

    def post_order(self, payload):
        return self.client.post(
            "/admin/save_cards_order",
            json=payload,
            headers={"X-CSRF-Token": "valid-test-token"},
        )

    def test_order_payload_preserves_title_description_and_badge(self):
        filename = "7ef6d2f3-card.png"
        description = "Ação & reação <mapa>\nSegunda linha — com formatação."
        self.add_card(filename, "Título legível", description)
        with self.app.app_context():
            db.update_card(filename, is_new=True, new_since="2026-10-11T12:00:00")

        response = self.post_order([{"file": filename, "visible": False}])

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["success"])
        with self.app.app_context():
            card = db.get_card_by_file(filename)
        self.assertEqual(card["file"], filename)
        self.assertEqual(card["title"], "Título legível")
        self.assertEqual(card["description"], description)
        self.assertEqual(card["visible"], 0)
        self.assertEqual(card["is_new"], 1)

    def test_uuid_like_title_is_not_replaced_by_filename(self):
        filename = "e9d4f199-83f8-4c5b-a1c4-uuid.png"
        original_title = "A cidade depois da chuva"
        self.add_card(filename, original_title, "Sinopse original")

        response = self.post_order([{"file": filename, "visible": True}])

        self.assertEqual(response.status_code, 200)
        with self.app.app_context():
            self.assertEqual(db.get_card_by_file(filename)["title"], original_title)

    def test_invalid_or_incomplete_order_does_not_update_any_card(self):
        self.add_card("first.png", "Primeiro", "Descrição 1")
        self.add_card("second.png", "Segundo", "Descrição 2")

        response = self.post_order([
            {"file": "first.png", "visible": False},
            {"file": "missing.png", "visible": True},
        ])

        self.assertEqual(response.status_code, 400)
        with self.app.app_context():
            cards = {card["file"]: card for card in db.get_cards()}
        self.assertEqual(cards["first.png"]["visible"], 1)
        self.assertEqual(cards["first.png"]["sort_order"], 0)
        self.assertEqual(cards["second.png"]["sort_order"], 1)

        bad_type = self.post_order([
            {"file": "first.png", "visible": 0},
            {"file": "second.png", "visible": True},
        ])
        self.assertEqual(bad_type.status_code, 400)

    def test_failed_card_insert_removes_only_its_new_uploads(self):
        card_dir = os.path.join(self.temp_dir.name, "uploaded_cards")
        title_dir = os.path.join(self.temp_dir.name, "uploaded_titles")
        image_buffer = BytesIO()
        Image.new("RGB", (2, 2), "green").save(image_buffer, format="PNG")

        with patch("routes.admin.CARD_DIR", card_dir), patch("routes.admin.TITLE_DIR", title_dir), patch(
            "routes.admin.db_insert_card", side_effect=RuntimeError("forced insert failure")
        ):
            response = self.client.post(
                "/admin/add_map_story",
                data={
                    "title_text": "Título de teste",
                    "description": "Sinopse de teste",
                    "card_image": (BytesIO(image_buffer.getvalue()), "card.png", "image/png"),
                },
                headers={"X-CSRF-Token": "valid-test-token"},
            )

        self.assertEqual(response.status_code, 500)
        self.assertEqual(os.listdir(card_dir), [])
        self.assertEqual(os.listdir(title_dir), [])

    def test_failed_story_save_removes_new_hero_upload(self):
        self.add_card("hero-story.png", "História", "Descrição")
        cover_dir = os.path.join(self.temp_dir.name, "uploaded_covers")
        image_buffer = BytesIO()
        Image.new("RGB", (2, 2), "blue").save(image_buffer, format="PNG")

        with patch("routes.admin.COVER_DIR", cover_dir), patch(
            "routes.admin.db_save_story", side_effect=RuntimeError("forced save failure")
        ):
            response = self.client.post(
                "/admin/save_story/hero-story.png",
                data={
                    "content": "Conteúdo da história",
                    "action": "publish",
                    "hero_image": (BytesIO(image_buffer.getvalue()), "hero.png", "image/png"),
                },
                headers={"X-CSRF-Token": "valid-test-token"},
            )

        self.assertEqual(response.status_code, 500)
        self.assertEqual(os.listdir(cover_dir), [])
        with self.app.app_context():
            self.assertIsNone(db.get_story_by_card_file("hero-story.png"))

    def test_edit_card_loads_the_selected_card_and_current_image_paths(self):
        filename = "d2a4b73c-4d89-4a70-a765-card.png"
        self.add_card(filename, "Nome legível", "Sinopse correta")
        card_dir = os.path.join(self.temp_dir.name, "cards")
        title_dir = os.path.join(self.temp_dir.name, "titles")
        card_path, title_path = self.create_card_images(filename, card_dir, title_dir)

        with patch("routes.admin.CARD_DIR", card_dir), patch("routes.admin.TITLE_DIR", title_dir):
            response = self.client.get(f"/admin/edit_card/{filename}")

        data = response.get_json()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["file"], filename)
        self.assertEqual(data["title"], "Nome legível")
        self.assertEqual(data["description"], "Sinopse correta")
        self.assertIn("images/cards/", data["card_image_url"])
        self.assertIn("images/titles/", data["title_image_url"])
        self.assertTrue(os.path.isfile(card_path))
        self.assertTrue(os.path.isfile(title_path))

    def test_editing_one_text_field_preserves_other_card_data_and_relations(self):
        filename = "text-fields.png"
        description = "Sinopse com ação, formatação e\nmúltiplas linhas."
        self.add_card(filename, "Nome inicial", description)
        card_dir = os.path.join(self.temp_dir.name, "cards")
        title_dir = os.path.join(self.temp_dir.name, "titles")
        card_path, title_path = self.create_card_images(filename, card_dir, title_dir)
        original_card_image = Path(card_path).read_bytes()
        original_title_image = Path(title_path).read_bytes()

        with self.app.app_context():
            connection = db.get_db()
            connection.execute(
                "INSERT INTO card_links (card_file, historia, mapa) VALUES (?, ?, ?)",
                (filename, "historia-existente", "mapa-existente"),
            )
            connection.execute(
                "INSERT INTO stories (card_file, slug, content) VALUES (?, ?, ?)",
                (filename, "historia-existente", "Capítulo existente"),
            )
            connection.execute(
                "INSERT INTO story_pdfs (card_file, stored_filename, original_filename, uploaded_at) VALUES (?, ?, ?, ?)",
                (filename, "stored.pdf", "capitulo.pdf", "2026-10-11T12:00:00"),
            )
            connection.execute(
                "INSERT INTO comments (card_id, username, comment, created_at) VALUES (?, ?, ?, ?)",
                (filename, "Member", "Comentário existente", "2026-10-11T12:00:00"),
            )
            connection.execute(
                "INSERT INTO likes (card_file, username, created_at) VALUES (?, ?, ?)",
                (filename, "Member", "2026-10-11T12:00:00"),
            )
            connection.commit()

        with patch("routes.admin.CARD_DIR", card_dir), patch("routes.admin.TITLE_DIR", title_dir):
            renamed = self.client.post(
                f"/admin/edit_card/{filename}",
                data={"title_text": "Novo nome"},
                headers={"X-CSRF-Token": "valid-test-token"},
            )
            self.assertEqual(renamed.status_code, 200)
            changed_description = self.client.post(
                f"/admin/edit_card/{filename}",
                data={"description": "Sinopse reescrita: coração & ação\nLinha 2."},
                headers={"X-CSRF-Token": "valid-test-token"},
            )
            self.assertEqual(changed_description.status_code, 200)

        with self.app.app_context():
            card = db.get_card_by_file(filename)
            connection = db.get_db()
            related_counts = {
                table: connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
                for table in ("card_links", "stories", "story_pdfs", "comments", "likes")
            }

        self.assertEqual(card["file"], filename)
        self.assertEqual(card["title"], "Novo nome")
        self.assertEqual(card["description"], "Sinopse reescrita: coração & ação\nLinha 2.")
        self.assertEqual(Path(card_path).read_bytes(), original_card_image)
        self.assertEqual(Path(title_path).read_bytes(), original_title_image)
        self.assertEqual(related_counts, {"card_links": 1, "stories": 1, "story_pdfs": 1, "comments": 1, "likes": 1})

    def test_editing_title_preserves_legacy_null_description(self):
        filename = "legacy-description.png"
        self.add_card(filename, "Nome antigo", None)

        response = self.client.post(
            f"/admin/edit_card/{filename}",
            data={"title_text": "Nome novo"},
            headers={"X-CSRF-Token": "valid-test-token"},
        )

        self.assertEqual(response.status_code, 200)
        with self.app.app_context():
            card = db.get_card_by_file(filename)
        self.assertEqual(card["title"], "Nome novo")
        self.assertIsNone(card["description"])

    def test_edit_refuses_to_overwrite_title_image_shared_with_story(self):
        filename = "shared-title.png"
        self.add_card(filename, "Card compartilhado", "Descrição")
        card_dir = os.path.join(self.temp_dir.name, "cards")
        title_dir = os.path.join(self.temp_dir.name, "titles")
        _, title_path = self.create_card_images(filename, card_dir, title_dir)
        original_title_image = Path(title_path).read_bytes()
        with self.app.app_context():
            connection = db.get_db()
            connection.execute(
                "INSERT INTO stories (card_file, slug, content, hero_image) VALUES (?, ?, ?, ?)",
                (filename, "shared-title", "História", os.path.basename(title_path)),
            )
            connection.commit()

        with patch("routes.admin.CARD_DIR", card_dir), patch("routes.admin.TITLE_DIR", title_dir):
            response = self.client.post(
                f"/admin/edit_card/{filename}",
                data={"title_image": (BytesIO(self.image_bytes("yellow")), "new-title.png", "image/png")},
                headers={"X-CSRF-Token": "valid-test-token"},
            )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(Path(title_path).read_bytes(), original_title_image)

    def test_edit_card_replaces_each_image_independently_or_together(self):
        filename = "image-edits.png"
        original_description = "Descrição preservada"
        self.add_card(filename, "Título preservado", original_description)
        card_dir = os.path.join(self.temp_dir.name, "cards")
        title_dir = os.path.join(self.temp_dir.name, "titles")
        card_path, title_path = self.create_card_images(filename, card_dir, title_dir)
        headers = {"X-CSRF-Token": "valid-test-token"}

        with patch("routes.admin.CARD_DIR", card_dir), patch("routes.admin.TITLE_DIR", title_dir):
            main_only = self.client.post(
                f"/admin/edit_card/{filename}",
                data={"card_image": (BytesIO(self.image_bytes("green")), "new-main.png", "image/png")},
                headers=headers,
            )
            self.assertEqual(main_only.status_code, 200)
            self.assertEqual(self.image_pixel(card_path), (0, 128, 0))
            self.assertEqual(self.image_pixel(title_path), (0, 0, 255))

            title_only = self.client.post(
                f"/admin/edit_card/{filename}",
                data={"title_image": (BytesIO(self.image_bytes("yellow", "JPEG")), "new-title.jpg", "image/jpeg")},
                headers=headers,
            )
            self.assertEqual(title_only.status_code, 200)
            with Image.open(title_path) as image:
                self.assertEqual(image.format, "PNG")
            self.assertGreater(self.image_pixel(title_path)[0], 220)
            self.assertEqual(self.image_pixel(card_path), (0, 128, 0))

            both = self.client.post(
                f"/admin/edit_card/{filename}",
                data={
                    "title_text": "Título atualizado",
                    "description": original_description,
                    "card_image": (BytesIO(self.image_bytes("purple")), "both-main.png", "image/png"),
                    "title_image": (BytesIO(self.image_bytes("white", "WEBP")), "both-title.webp", "image/webp"),
                },
                headers=headers,
            )
            self.assertEqual(both.status_code, 200)

        self.assertEqual(self.image_pixel(card_path), (128, 0, 128))
        self.assertEqual(self.image_pixel(title_path), (255, 255, 255))
        with self.app.app_context():
            card = db.get_card_by_file(filename)
        self.assertEqual(card["file"], filename)
        self.assertEqual(card["title"], "Título atualizado")
        self.assertEqual(card["description"], original_description)

    def test_edit_preserves_transparency_when_replacing_a_jpeg_title(self):
        filename = "transparent-title.jpg"
        self.add_card(filename, "Título", "Descrição")
        title_dir = Path(self.temp_dir.name) / "titles"
        title_dir.mkdir()
        jpeg_path = title_dir / filename
        jpeg_path.write_bytes(self.image_bytes("white", "JPEG"))

        artwork = Image.new("RGBA", (4, 4), (30, 40, 50, 0))
        artwork.putpixel((1, 1), (60, 70, 80, 128))
        upload = BytesIO()
        artwork.save(upload, format="PNG")
        upload.seek(0)
        with patch("routes.admin.TITLE_DIR", str(title_dir)):
            response = self.client.post(
                f"/admin/edit_card/{filename}",
                data={"title_image": (upload, "new-title.png", "image/png")},
                headers={"X-CSRF-Token": "valid-test-token"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn("images/titles/transparent-title.png?", response.json["title_image_url"])
        with Image.open(title_dir / "transparent-title.png") as stored:
            self.assertEqual(stored.getchannel("A").getextrema(), (0, 128))

    def test_invalid_image_and_database_failure_leave_card_and_files_intact(self):
        filename = "failed-edit.png"
        self.add_card(filename, "Nome anterior", "Descrição anterior")
        card_dir = os.path.join(self.temp_dir.name, "cards")
        title_dir = os.path.join(self.temp_dir.name, "titles")
        card_path, title_path = self.create_card_images(filename, card_dir, title_dir)
        old_card_image = Path(card_path).read_bytes()
        old_title_image = Path(title_path).read_bytes()
        headers = {"X-CSRF-Token": "valid-test-token"}

        with patch("routes.admin.CARD_DIR", card_dir), patch("routes.admin.TITLE_DIR", title_dir):
            invalid_upload = self.client.post(
                f"/admin/edit_card/{filename}",
                data={"title_text": "Não salvar", "card_image": (BytesIO(b"not an image"), "bad.png", "image/png")},
                headers=headers,
            )
            self.assertEqual(invalid_upload.status_code, 400)
            with patch("routes.admin.db_update_card", side_effect=RuntimeError("forced database failure")):
                failed_save = self.client.post(
                    f"/admin/edit_card/{filename}",
                    data={
                        "title_text": "Não salvar",
                        "description": "Não salvar",
                        "card_image": (BytesIO(self.image_bytes("black")), "new-main.png", "image/png"),
                        "title_image": (BytesIO(self.image_bytes("white")), "new-title.png", "image/png"),
                    },
                    headers=headers,
                )

        self.assertEqual(failed_save.status_code, 500)
        self.assertEqual(Path(card_path).read_bytes(), old_card_image)
        self.assertEqual(Path(title_path).read_bytes(), old_title_image)
        with self.app.app_context():
            card = db.get_card_by_file(filename)
        self.assertEqual(card["title"], "Nome anterior")
        self.assertEqual(card["description"], "Descrição anterior")

    def test_sql_error_rolls_back_the_entire_order_batch(self):
        self.add_card("first.png", "Primeiro", "Descrição 1")
        self.add_card("second.png", "Segundo", "Descrição 2")
        with self.app.app_context():
            connection = db.get_db()
            connection.execute(
                "CREATE TRIGGER fail_second_card BEFORE UPDATE ON cards "
                "WHEN OLD.file = 'second.png' BEGIN SELECT RAISE(ABORT, 'forced failure'); END"
            )
            connection.commit()

            with self.assertRaises(sqlite3.IntegrityError):
                db.update_cards_order([
                    {"file": "first.png", "visible": False},
                    {"file": "second.png", "visible": False},
                ])

            cards = {card["file"]: card for card in db.get_cards()}
            self.assertEqual(cards["first.png"]["visible"], 1)
            self.assertEqual(cards["first.png"]["sort_order"], 0)
            self.assertEqual(cards["second.png"]["visible"], 1)
            self.assertEqual(cards["second.png"]["sort_order"], 1)

    def test_map_link_update_preserves_story_link(self):
        self.add_card("linked.png", "Card", "Descrição")
        with self.app.app_context():
            connection = db.get_db()
            connection.execute(
                "INSERT INTO card_links (card_file, historia, mapa) VALUES (?, ?, ?)",
                ("linked.png", "historia-antiga", "mapa-antigo"),
            )
            connection.commit()
            db.save_card_links("linked.png", "mapa-novo")
            row = connection.execute(
                "SELECT historia, mapa FROM card_links WHERE card_file = ?", ("linked.png",)
            ).fetchone()

        self.assertEqual(row["historia"], "historia-antiga")
        self.assertEqual(row["mapa"], "mapa-novo")

    def test_card_delete_cascades_related_records(self):
        self.add_card("linked.png", "Card", "Descrição")
        with self.app.app_context():
            connection = db.get_db()
            connection.execute("INSERT INTO card_links (card_file) VALUES (?)", ("linked.png",))
            connection.execute(
                "INSERT INTO stories (card_file, slug, content) VALUES (?, ?, ?)",
                ("linked.png", "historia", "Conteúdo publicado"),
            )
            connection.execute(
                "INSERT INTO story_pdfs (card_file, stored_filename, original_filename, uploaded_at) VALUES (?, ?, ?, ?)",
                ("linked.png", "stored.pdf", "original.pdf", "2026-10-11T12:00:00"),
            )
            connection.execute(
                "INSERT INTO comments (card_id, username, comment, created_at) VALUES (?, ?, ?, ?)",
                ("linked.png", "Member", "Comentário", "2026-10-11T12:00:00"),
            )
            connection.execute(
                "INSERT INTO likes (card_file, username, created_at) VALUES (?, ?, ?)",
                ("linked.png", "Member", "2026-10-11T12:00:00"),
            )
            connection.commit()

            self.assertTrue(db.delete_card("linked.png"))
            for table in ("card_links", "stories", "story_pdfs", "comments", "likes"):
                self.assertEqual(connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0], 0)

    def test_delete_route_requires_admin_and_csrf(self):
        self.add_card("protected.png", "Protegido", "Descrição")

        missing_csrf = self.client.delete("/admin/delete_map_story/protected.png")
        self.assertEqual(missing_csrf.status_code, 400)

        missing_confirmation = self.client.delete(
            "/admin/delete_map_story/protected.png",
            headers={"X-CSRF-Token": "valid-test-token"},
        )
        self.assertEqual(missing_confirmation.status_code, 400)

        with self.client.session_transaction() as session:
            session["username"] = "Member"
        non_admin = self.client.delete(
            "/admin/delete_map_story/protected.png",
            headers={
                "X-CSRF-Token": "valid-test-token",
                "X-Card-Delete-Confirmed": "true",
            },
        )
        self.assertEqual(non_admin.status_code, 302)

        with self.app.app_context():
            self.assertIsNotNone(db.get_card_by_file("protected.png"))

        with self.client.session_transaction() as session:
            session["username"] = "Admin"
        confirmed = self.client.delete(
            "/admin/delete_map_story/protected.png",
            headers={
                "X-CSRF-Token": "valid-test-token",
                "X-Card-Delete-Confirmed": "true",
            },
        )
        self.assertEqual(confirmed.status_code, 200)
        self.assertTrue(confirmed.get_json()["success"])
        with self.app.app_context():
            self.assertIsNone(db.get_card_by_file("protected.png"))

    def test_initialization_does_not_reset_existing_cards_or_stories(self):
        self.add_card("stable.png", "Título preservado", "Sinopse preservada\nCom acentos: história")
        with self.app.app_context():
            db.save_story("stable.png", "stable-story", "  Texto publicado\ncom formato  ", action="publish")
            db.init_db()
            card = db.get_card_by_file("stable.png")
            story = db.get_story_by_card_file("stable.png")

        self.assertEqual(card["title"], "Título preservado")
        self.assertEqual(card["description"], "Sinopse preservada\nCom acentos: história")
        self.assertEqual(story["content"], "  Texto publicado\ncom formato  ")
        self.assertEqual(story["published_content"], "  Texto publicado\ncom formato  ")

    def test_story_routes_preserve_draft_published_scheduled_and_undo_content(self):
        description = "Sinopse original: ação & consequência\nLinha <especial>."
        self.add_card("story-route.png", "Título legível", description)
        headers = {"X-CSRF-Token": "valid-test-token"}
        published = "  Versão pública\n**com formatação e acentos**  "
        draft = "  Rascunho\ncom espaços preservados  "

        publish_response = self.client.post(
            "/admin/save_story/story-route.png",
            data={"content": published, "action": "publish"},
            headers=headers,
        )
        self.assertEqual(publish_response.status_code, 200)

        draft_response = self.client.post(
            "/admin/save_story/story-route.png",
            data={"content": draft, "action": "draft"},
            headers=headers,
        )
        self.assertEqual(draft_response.status_code, 200)
        story_response = self.client.get("/admin/get_story/story-route.png")
        draft_story = story_response.get_json()
        self.assertEqual(draft_story["content"], draft)
        self.assertEqual(draft_story["published_content"], published)
        self.assertEqual(draft_story["status"], "draft")

        undo_response = self.client.post("/admin/undo_story/story-route.png", headers=headers)
        self.assertEqual(undo_response.status_code, 200)
        restored_story = self.client.get("/admin/get_story/story-route.png").get_json()
        self.assertEqual(restored_story["content"], published)
        self.assertEqual(restored_story["published_content"], published)
        self.assertEqual(restored_story["status"], "published")

        scheduled_at = (datetime.now() + timedelta(hours=1)).replace(microsecond=0).isoformat()
        scheduled_response = self.client.post(
            "/admin/save_story/story-route.png",
            data={"content": draft, "action": "scheduled", "scheduled_at": scheduled_at},
            headers=headers,
        )
        self.assertEqual(scheduled_response.status_code, 200)
        scheduled_story = self.client.get("/admin/get_story/story-route.png").get_json()
        self.assertEqual(scheduled_story["content"], draft)
        self.assertEqual(scheduled_story["published_content"], published)
        self.assertEqual(scheduled_story["status"], "scheduled")

        invalid_schedule = self.client.post(
            "/admin/save_story/story-route.png",
            data={"content": "Não deve salvar", "action": "scheduled"},
            headers=headers,
        )
        self.assertEqual(invalid_schedule.status_code, 400)
        undo_response = self.client.post("/admin/undo_story/story-route.png", headers=headers)
        self.assertEqual(undo_response.status_code, 200)

        final_story = self.client.get("/admin/get_story/story-route.png").get_json()
        with self.app.app_context():
            card = db.get_card_by_file("story-route.png")
        self.assertEqual(final_story["content"], published)
        self.assertEqual(final_story["published_content"], published)
        self.assertEqual(final_story["status"], "published")
        self.assertEqual(card["title"], "Título legível")
        self.assertEqual(card["description"], description)


    def test_cards_batch_rolls_back_deletion_visibility_and_news_if_badge_write_fails(self):
        self.add_card("kept.png", "Mantido", "Descrição")
        self.add_card("removed.png", "Nome do card removido", "Descrição")
        with self.app.app_context():
            news = db.insert_news("Notícia", "", "Texto", "image.png", {
                "text": "Abrir", "type": "card", "target": "removed.png",
            })
            conn = db.get_db()
            conn.execute("""
                CREATE TRIGGER fail_badge BEFORE UPDATE OF is_new ON cards
                BEGIN SELECT RAISE(ABORT, 'forced badge failure'); END
            """)

        endpoint = "/admin/save_cards_order"
        payload = {
            "cards": [{"file": "kept.png", "visible": False, "is_new": True}],
            "deleted": ["removed.png"],
        }
        headers = {"X-CSRF-Token": "valid-test-token", "X-Card-Delete-Confirmed": "true"}
        self.assertEqual(self.client.post(endpoint, json=payload, headers=headers).status_code, 500)
        with self.app.app_context():
            self.assertEqual(db.get_card_by_file("kept.png")["visible"], 1)
            self.assertEqual(db.get_card_by_file("kept.png")["is_new"], 0)
            self.assertIsNotNone(db.get_card_by_file("removed.png"))
            self.assertEqual(db.get_news_item(news)["button"]["target"], "removed.png")
            db.get_db().execute("DROP TRIGGER fail_badge")

        result = self.client.post(endpoint, json=payload, headers=headers)
        self.assertEqual(result.json["deleted_titles"], ["Nome do card removido"])
        with self.app.app_context():
            card = db.get_card_by_file("kept.png")
            self.assertEqual((card["visible"], card["is_new"]), (0, 1))
            self.assertIsNotNone(card["new_since"])
            self.assertIsNone(db.get_card_by_file("removed.png"))
            self.assertIsNone(db.get_news_item(news)["button"])
            db.update_news(news, "Notícia", "", "Texto", "image.png", {
                "text": "Abrir", "type": "card", "target": "removed.png",
            })
            self.assertIsNone(db.get_news_item(news)["button"])

    def test_map_link_rejects_relative_urls_and_preserves_saved_link(self):
        self.add_card("map.png", "Mapa", "")
        url = "/admin/save_card_links/map.png"
        headers = {"X-CSRF-Token": "valid-test-token"}
        valid = "https://example.com/download"
        self.assertEqual(self.client.post(url, json={"mapa": valid}, headers=headers).status_code, 200)
        for invalid in ("files/map.zip", "https://", "https://example.com:wrong", "mailto:example.com"):
            with self.subTest(invalid=invalid):
                self.assertEqual(self.client.post(url, json={"mapa": invalid}, headers=headers).status_code, 400)
        self.assertEqual(self.client.get("/api/links.json").json["map.png"]["mapa"], valid)
        self.assertEqual(self.client.post(url, json={"mapa": ""}, headers=headers).status_code, 200)

    def test_schedule_rejects_past_dates_and_dates_beyond_one_year(self):
        self.add_card("agenda.png", "Agenda", "")
        now = datetime.now(timezone.utc)
        for offset, expected in ((-1, 400), (1, 200), (367, 400)):
            with self.subTest(offset=offset):
                result = self.client.post(
                    "/admin/save_story/agenda.png",
                    json={"content": "História", "action": "scheduled",
                          "scheduled_at": (now + timedelta(days=offset)).isoformat()},
                    headers={"X-CSRF-Token": "valid-test-token"},
                )
                self.assertEqual(result.status_code, expected)

    def test_renaming_user_moves_comments_and_likes_for_account_deletion(self):
        self.add_card("activity.png", "Mapa", "")
        with self.app.app_context():
            db.add_or_update_comment("activity.png", "Member", "Comentário")
            db.toggle_like_card("activity.png", "Member")
            self.assertTrue(db.update_username("Member", "Renamed")[0])
            self.assertEqual(db.get_comments_for_card("activity.png"), {"Renamed": "Comentário"})
            self.assertEqual(db.get_likes_for_card("activity.png", "Renamed"), (1, True))
            self.assertTrue(db.delete_user_by_username("Renamed"))
            self.assertFalse(db.get_comments_for_card("activity.png"))
            self.assertEqual(db.get_likes_for_card("activity.png", "Renamed"), (0, False))


if __name__ == "__main__":
    unittest.main()
