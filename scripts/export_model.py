"""Build one HTML file that can be opened without a server or network."""

import base64
import mimetypes
from pathlib import Path
import re
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
THEME = ROOT / "www/themes/morph"
SPRITE = THEME / "assets/images/sprite.svg"
OUTPUT = ROOT / "dost-model-standalone.html"
FLATBED_SOURCE = ROOT / "dost-flatbed.html"
FLATBED_OUTPUT = ROOT / "dost-flatbed-standalone.html"
BUS_SOURCE = ROOT / "dost-bus.html"
BUS_OUTPUT = ROOT / "dost-bus-standalone.html"
SPECIAL_SOURCE = ROOT / "dost-special.html"
SPECIAL_OUTPUT = ROOT / "dost-special-standalone.html"


def local_file(url, folder=ROOT):
    parts = urlsplit(url)
    path = (folder / parts.path).resolve()
    if parts.scheme or parts.netloc or ROOT not in path.parents or not path.is_file():
        raise ValueError(f"Expected a local project asset: {url}")
    return path


def data_uri(path):
    mime = mimetypes.guess_type(path.name)[0]
    if not mime:
        raise ValueError(f"Unknown media type: {path.name}")
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def stylesheet(match, theme_css=None):
    path = local_file(match[1])
    source = theme_css if theme_css and path == THEME / "assets/styles/main.css" else path
    css = re.sub(r"""url\(["']?([^)"']+)["']?\)""",
                 lambda m: "url(" + data_uri(local_file(m[1], path.parent)) + ")",
                 source.read_text(encoding="utf-8"))
    return "<style>\n" + css + "\n</style>"


def sprite_link(match):
    url = match[2]
    fragment = urlsplit(url).fragment
    if not fragment or local_file(url) != SPRITE:
        raise ValueError(f"Unknown sprite reference: {url}")
    return match[1] + "#" + fragment + '"'


def build_html(source=ROOT / "dost-model.html", theme_css=None, keep_page_links=False, image_data_uri=data_uri):
    html = source.read_text(encoding="utf-8")
    if not keep_page_links:
        for section in ("", "#models", "#news"):
            html = html.replace(f'href="dost-home.html{section}"', f'href="https://dostauto.uz/?lang=ru{section}"')
        for page, model in (("dost-model.html", "a2"), ("dost-flatbed.html", "a1"), ("dost-bus.html", "a3")):
            html = html.replace(f'href="{page}"', f'href="https://dostauto.uz/products/{model}/?lang=ru"')
        html = html.replace('href="dost-contacts.html"', 'href="https://dostauto.uz/contacts/?lang=ru"')
        html = html.replace('href="dost-dealers.html"', 'href="https://dostauto.uz/dealer/?lang=ru"')
        html = html.replace('href="dost-service.html"', 'href="https://dostauto.uz/service/?lang=ru"')
        html = html.replace('href="dost-news.html"', 'href="https://dostauto.uz/news/?lang=ru"')
        html = html.replace('href="dost-about.html"', 'href="https://dostauto.uz/about/?lang=ru"')
        # The new section has no public URL yet, so offline copies cannot link to it.
        html = html.replace('<a href="dost-special.html">Шасси и спецтехника</a>', '<span>Шасси и спецтехника</span>')
    if 'dost-feedback.js' in html or 'class="feedback__form"' in html:
        form = '<form class="feedback__form" action="/api/callback" method="post">'
        offline_form = '<form class="feedback__form" method="dialog">'
        if html.count(form) + html.count(offline_form) != 1:
            raise ValueError("Callback form markup changed; check the offline submission behavior")
        html = html.replace(form, offline_form)
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: stylesheet(m, theme_css), html)
    script_tag = re.compile(r'^[ \t]*<script src="([^"]+)" defer></script>\r?\n?', re.MULTILINE)
    scripts = [local_file(url).read_text(encoding="utf-8") for url in script_tag.findall(html)]
    html = script_tag.sub("", html)
    html = re.sub(r'(<img\b[^>]*?\bsrc="|<link rel="icon" href=")([^"]+)"',
                  lambda m: m[1] + image_data_uri(local_file(m[2])) + '"', html)
    html = re.sub(r'(<use\b[^>]*?\bhref=")([^"#]+#[^"]+)"', sprite_link, html)

    sprite = SPRITE.read_text(encoding="utf-8").split(">", 1)[1]
    sprite = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">' + sprite
    html = html.replace('<body id="top">', '<body id="top">\n' + sprite, 1)
    notices = [p.read_text(encoding="utf-8") for p in
               (THEME / "src/fonts/OFL.txt", THEME / "src/images/icons/LICENSE")]
    end = '<script type="text/plain" id="asset-licenses">\n' + "\n\n".join(notices) + "\n</script>"
    for source in scripts:
        safe = re.sub(r"</script", lambda _: r"<\/script", source, flags=re.I)
        end += "\n<script>\n" + safe + "\n</script>"
    return html.replace("</body>", end + "\n</body>", 1)


def export(output=OUTPUT, theme_css=None, source=ROOT / "dost-model.html"):
    output.write_text(build_html(source, theme_css), encoding="utf-8")
    print(f"{output.name}: {output.stat().st_size:,} bytes")


if __name__ == "__main__":
    export()
    export(output=FLATBED_OUTPUT, source=FLATBED_SOURCE)
    export(output=BUS_OUTPUT, source=BUS_SOURCE)
    export(output=SPECIAL_OUTPUT, source=SPECIAL_SOURCE)
