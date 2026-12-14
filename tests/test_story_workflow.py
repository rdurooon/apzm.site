import os
import tempfile
import unittest
from datetime import datetime, timedelta

import pytz
from flask import Flask

from tools import db


class StoryWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, "test_apzm.db")
        self.original_db_path = db.DATABASE_PATH
        db.DATABASE_PATH = self.db_path
        self.app = Flask(__name__)
        self.app.config["TESTING"] = True
        self.app_context = self.app.app_context()
        self.app_context.push()
        db.init_db()
        db.insert_card("card-test", "Card Teste", "Descrição")

    def tearDown(self):
        db.close_db()
        db.DATABASE_PATH = self.original_db_path
        self.app_context.pop()
        self.tmpdir.cleanup()

    def test_draft_is_stored_without_publishing(self):
        db.save_story("card-test", "card-test", "Texto rascunho", action="draft")
        story = db.get_story_by_card_file("card-test")

        self.assertEqual(story["draft_content"], "Texto rascunho")
        self.assertEqual(story["content"], "Texto rascunho")
        self.assertEqual(story["status"], "draft")

    def test_story_edits_preserve_card_fields_and_exact_text(self):
        original_description = "Sinopse: ação & consequência\nLinha <especial>."
        db.update_card("card-test", title="Título legível", description=original_description)
        db.save_story("card-test", "card-test", "  Linha inicial\n**formatação** e acentos: coração  ", action="publish")
        db.save_story("card-test", "card-test", "  Rascunho\ncom espaços finais  ", action="draft")

        story = db.get_story_by_card_file("card-test")
        card = db.get_card_by_file("card-test")

        self.assertEqual(story["content"], "  Rascunho\ncom espaços finais  ")
        self.assertEqual(story["published_content"], "  Linha inicial\n**formatação** e acentos: coração  ")
        self.assertEqual(card["title"], "Título legível")
        self.assertEqual(card["description"], original_description)

    def test_invalid_story_action_or_schedule_does_not_change_existing_story(self):
        db.save_story("card-test", "card-test", "Texto publicado", action="publish")

        with self.assertRaises(ValueError):
            db.save_story("card-test", "card-test", "Texto inválido", action="publish-now")
        with self.assertRaises(ValueError):
            db.save_story("card-test", "card-test", "Texto agendado", action="scheduled")

        story = db.get_story_by_card_file("card-test")
        self.assertEqual(story["content"], "Texto publicado")
        self.assertEqual(story["published_content"], "Texto publicado")
        self.assertEqual(story["status"], "published")

    def test_draft_then_undo_restores_published_version(self):
        db.save_story("card-test", "card-test", "Versão pública", action="publish")
        db.save_story("card-test", "card-test", "Versão nova", action="draft")

        story = db.get_story_by_card_file("card-test")
        self.assertEqual(story["content"], "Versão nova")
        self.assertEqual(story["published_content"], "Versão pública")

        db.undo_story_changes("card-test")
        story = db.get_story_by_card_file("card-test")
        self.assertEqual(story["content"], "Versão pública")
        self.assertEqual(story["draft_content"], None)
        self.assertEqual(story["status"], "published")

    def test_scheduled_story_with_naive_datetime_is_published_when_due(self):
        local_now = datetime.now(pytz.timezone("America/Sao_Paulo"))
        past_time = (local_now - timedelta(minutes=5)).replace(tzinfo=None, microsecond=0).isoformat()
        db.save_story("card-test", "card-test", "Versão agendada", action="scheduled", scheduled_at=past_time)

        story = db.get_story_by_card_file("card-test")
        self.assertEqual(story["status"], "published")
        self.assertEqual(story["content"], "Versão agendada")
        self.assertEqual(story["published_content"], "Versão agendada")
        self.assertEqual(story["scheduled_at"], None)

    def test_scheduled_story_keeps_previous_public_content_until_due(self):
        db.save_story("card-test", "card-test", "Versão pública", action="publish")
        local_now = datetime.now(pytz.timezone("America/Sao_Paulo"))
        future_time = (local_now + timedelta(hours=1)).replace(tzinfo=None, microsecond=0).isoformat()
        db.save_story("card-test", "card-test", "Versão futura", action="scheduled", scheduled_at=future_time)

        admin_story = db.get_story_by_card_file("card-test")
        public_story = db.get_story_by_slug("card-test", public_view=True)

        self.assertEqual(admin_story["status"], "scheduled")
        self.assertEqual(admin_story["content"], "Versão futura")
        self.assertEqual(admin_story["draft_content"], "Versão futura")
        self.assertEqual(admin_story["published_content"], "Versão pública")

        self.assertEqual(public_story["status"], "scheduled")
        self.assertEqual(public_story["content"], "Versão pública")
        self.assertEqual(public_story["draft_content"], "Versão futura")
        self.assertEqual(public_story["published_content"], "Versão pública")

    def test_story_pdf_is_replaced_by_card_association(self):
        first = db.save_story_pdf("card-test", "first.pdf", "A Catedral.pdf")
        self.assertIsNone(first)
        self.assertEqual(db.get_story_pdf("card-test")["original_filename"], "A Catedral.pdf")

        previous = db.save_story_pdf("card-test", "second.pdf", "A Catedral - final.pdf")
        self.assertEqual(previous["stored_filename"], "first.pdf")
        pdf = db.get_story_pdf("card-test")
        self.assertEqual(pdf["stored_filename"], "second.pdf")
        self.assertEqual(pdf["original_filename"], "A Catedral - final.pdf")

    def test_cover_stays_private_until_publication_and_undo_restores_public_cover(self):
        db.save_story("card-test", "card-test", "Pública", hero_image="public.png")
        db.save_story("card-test", "card-test", "Rascunho", hero_image="draft.png", action="draft")
        self.assertEqual(db.get_story_by_card_file("card-test")["hero_image"], "draft.png")
        self.assertEqual(db.get_story_by_slug("card-test", public_view=True)["hero_image"], "public.png")
        self.assertTrue(db.undo_story_changes("card-test"))
        self.assertEqual(db.get_story_by_card_file("card-test")["hero_image"], "public.png")

        db.save_story("card-test", "card-test", "Novo rascunho", hero_image="next.png", action="draft")
        db.save_story("card-test", "card-test", "Nova publicação")
        self.assertEqual(db.get_story_by_slug("card-test", public_view=True)["hero_image"], "next.png")

        past = datetime.now(pytz.timezone("America/Sao_Paulo")) - timedelta(minutes=1)
        db.save_story("card-test", "card-test", "Versão agendada", hero_image="scheduled.png",
                      action="scheduled", scheduled_at=past.isoformat())
        scheduled = db.get_story_by_slug("card-test", public_view=True)
        self.assertEqual((scheduled["content"], scheduled["hero_image"]), ("Versão agendada", "scheduled.png"))

    def test_undo_first_draft_removes_story_but_keeps_card_and_pdf(self):
        db.save_story("card-test", "card-test", "Primeira versão", action="draft")
        db.save_story_pdf("card-test", "draft.pdf", "Mapa.pdf")
        self.assertTrue(db.undo_story_changes("card-test"))
        self.assertIsNone(db.get_story_by_card_file("card-test"))
        self.assertIsNotNone(db.get_card_by_file("card-test"))
        self.assertIsNotNone(db.get_story_pdf("card-test"))
