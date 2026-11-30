"""Package the linked DOST pages into one offline HTML file."""

import json
from functools import lru_cache
from itertools import count
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory

from export_model import ROOT, build_html, data_uri


OUTPUT = ROOT / "dost-pages.html"
PAGES = ("dost-home.html", "dost-model.html", "dost-flatbed.html", "dost-bus.html", "dost-special.html", "dost-contacts.html",
         "dost-dealers.html", "dost-service.html", "dost-news.html", "dost-about.html", "dost-news-brand.html",
         "dost-news-dealers.html", "dost-news-production.html", "dost-news-exhibition.html",
         "dost-privacy.html", "dost-privacy-uz.html", "dost-offer.html", "dost-offer-uz.html", "dost-consent.html")
ASSET = re.compile(r"data:[\w.+-]+/[\w.+-]+;base64,[A-Za-z0-9+/=]+")
SPRITE = re.compile(r'<svg xmlns="http://www\.w3\.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">.*?</svg>', re.S)
SCRIPT = re.compile(r"<script>\n.*?</script>", re.S)


def export_site(output=OUTPUT, theme_css=None):
    assets = []
    asset_numbers = {}

    def reuse_asset(match):
        asset = match.group()
        if asset not in asset_numbers:
            asset_numbers[asset] = len(assets)
            assets.append(asset)
        return f"@@DOST_ASSET_{asset_numbers[asset]}@@"

    pages = {}
    # shortcut: PNGs stay full-size off macOS, add a cross-platform encoder if needed.
    encoder = shutil.which("sips")
    with TemporaryDirectory(prefix="dost-images-") as folder:
        image_numbers = count()

        @lru_cache(maxsize=None)
        def image_data_uri(path):
            original = data_uri(path)
            if not encoder or path.suffix.lower() != ".png" or "dimension" in path.stem.lower():
                return original
            info = subprocess.run([encoder, "-g", "hasAlpha", str(path)], capture_output=True, text=True)
            if info.returncode or "hasAlpha: no" not in info.stdout:
                return original
            target = Path(folder) / f"{next(image_numbers)}.jpg"
            result = subprocess.run([encoder, "-s", "format", "jpeg", "-s", "formatOptions", "94",
                                     str(path), "--out", str(target)], capture_output=True)
            if result.returncode or not target.is_file() or target.stat().st_size >= path.stat().st_size:
                return original
            return data_uri(target)

        for name in PAGES:
            page = build_html(ROOT / name, theme_css, keep_page_links=True, image_data_uri=image_data_uri)
            for target in PAGES:
                page = page.replace(f'href="{target}"', f'href="#page={target}"')
                page = page.replace(f'href="{target}#', f'href="#page={target}&amp;section=')
            page = SCRIPT.sub(reuse_asset, page)
            pages[name] = SPRITE.sub(reuse_asset, ASSET.sub(reuse_asset, page))

    data = json.dumps({"pages": pages, "assets": assets}, ensure_ascii=False, separators=(",", ":"))
    data = data.replace("</", "<\\/")
    template = (ROOT / "scripts/site.template.html").read_text(encoding="utf-8")
    output.write_text(template.replace("__DOST_SITE_DATA__", data), encoding="utf-8")
    print(f"{output.name}: {output.stat().st_size:,} bytes")


if __name__ == "__main__":
    export_site()
