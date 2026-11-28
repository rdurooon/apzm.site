from filecmp import cmp
import re
import shutil
import tempfile
from collections import defaultdict
from pathlib import Path

from flask import url_for


PROJECT_DIR = Path(__file__).resolve().parents[1]
PARTNER_IMAGE_DIR = PROJECT_DIR / "static" / "images" / "parceiros"
LEGACY_PARTNER_IMAGE_DIR = PROJECT_DIR / "data" / "partner_images"
PARTNER_IMAGE_FIELDS = {"logo_image": "logo", "background_image": "background"}


def is_partner_image(filename):
    return bool(filename and re.fullmatch(r"[a-f0-9]{32}\.(?:jpg|jpeg|png|webp)", filename))


def partner_image_filenames(partner):
    filenames = {}
    for field, folder in PARTNER_IMAGE_FIELDS.items():
        filename = partner[field]
        if not is_partner_image(filename):
            extension = "png" if folder == "logo" else "jpg"
            filename = f"{partner['file']}.{extension}"
        filenames[field] = filename
    return filenames


def partner_image_urls(partner):
    return {
        f"{PARTNER_IMAGE_FIELDS[field]}_url": url_for(
            "static", filename=f"images/parceiros/{PARTNER_IMAGE_FIELDS[field]}/{filename}"
        )
        for field, filename in partner_image_filenames(partner).items()
    }


def migrate_partner_images(connection):
    if not LEGACY_PARTNER_IMAGE_DIR.is_dir():
        return
    folders_by_filename = defaultdict(set)
    for partner in connection.execute("SELECT logo_image, background_image FROM partners"):
        for field, folder in PARTNER_IMAGE_FIELDS.items():
            if is_partner_image(partner[field]):
                folders_by_filename[partner[field]].add(folder)

    for filename, folders in folders_by_filename.items():
        source = LEGACY_PARTNER_IMAGE_DIR / filename
        if not source.is_file():
            continue
        for folder in folders:
            target = PARTNER_IMAGE_DIR / folder / filename
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as staged:
                    temporary = Path(staged.name)
                try:
                    shutil.copy2(source, temporary)
                    temporary.replace(target)
                finally:
                    temporary.unlink(missing_ok=True)
        if all(cmp(source, PARTNER_IMAGE_DIR / folder / filename, shallow=False) for folder in folders):
            source.unlink(missing_ok=True)
