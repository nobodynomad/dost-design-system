"""Serve the local DOST pages and collect callback requests."""

import argparse
from contextlib import closing
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import ip_address
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
from urllib.parse import parse_qsl, urlsplit

import palette_editor


ROOT = Path(__file__).resolve().parents[1]
DATABASE = Path.home() / ".local" / "share" / "dost-model" / "callbacks.sqlite3"
PUBLIC_FILES = {
    ROOT / name for name in (
        "dost-model.html", "dost-model.css", "dost-pages.html", "dost-flatbed.html", "dost-flatbed.css",
        "dost-flatbed-standalone.html", "dost-bus.html", "dost-bus.css", "dost-bus-standalone.html",
        "dost-special.html", "dost-special.css", "dost-special.js", "dost-special-standalone.html",
        "dost-contacts.html", "dost-contacts.css", "dost-dealers.html", "dost-dealers.css",
        "dost-service.html", "dost-service.css", "dost-news.html", "dost-news.css",
        "dost-news-brand.html", "dost-news-dealers.html", "dost-news-production.html", "dost-news-exhibition.html", "dost-article.css",
        "dost-home.html", "dost-home.css", "dost-about.html", "dost-about.css", "dost-navigation.js", "dost-feedback.js",
        "dost-privacy.html", "dost-privacy-uz.html", "dost-offer.html", "dost-offer-uz.html", "dost-consent.html", "dost-legal.css",
        "design-system.html", "design-system.css", "colors-morph-ant.html",
        "typography.html", "typography.css", "typography.mjs", "palette-sync.js",
    )
}
ASSET_DIRS = (ROOT / "model-assets", ROOT / "www/themes/morph/assets", ROOT / "www/themes/morph/src/images/brand")


class PreviewHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        if self.command in ("GET", "HEAD") and urlsplit(self.path).path.endswith((".css", ".html", ".js")):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def local_editor(self):
        # Check both ends so a public virtual host cannot write through a loopback proxy.
        host = self.headers.get("Host", "").lower()
        return (ip_address(self.client_address[0]).is_loopback and
                host in {f"{name}:{self.server.server_port}" for name in ("127.0.0.1", "localhost", "[::1]")})

    def do_GET(self):
        if urlsplit(self.path).path == "/api/palette":
            if not self.local_editor():
                return self.send_error(403)
            return self.reply(200, json.dumps({"revision": palette_editor.revision()}), "application/json")
        super().do_GET()

    def send_head(self):
        route = urlsplit(self.path).path
        if route == "/colors.html":
            self.send_response(301)
            self.send_header("Location", "/colors-morph-ant.html")
            self.end_headers()
            return None
        if route == "/":
            self.path = "/dost-home.html"
        file = Path(self.translate_path(self.path)).resolve()
        if file not in PUBLIC_FILES and not (file.is_file() and any(d in file.parents for d in ASSET_DIRS)):
            self.send_error(404)
            return None
        return super().send_head()

    def reply(self, status, message, content_type="text/plain"):
        body = message.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path == "/api/palette":
            return self.save_palette()
        if self.path != "/api/callback":
            return self.send_error(404)
        host = self.headers.get("Host")
        if self.headers.get("Origin") not in (None, f"http://{host}", f"https://{host}") or self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.send_error(403)
        if self.headers.get_content_type() != "application/x-www-form-urlencoded":
            return self.send_error(415)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 4096:
                return self.send_error(413)
            body = self.rfile.read(length).decode("utf-8")
            fields = dict(parse_qsl(body, strict_parsing=True, errors="strict", max_num_fields=3))
            name = fields["name"].strip()
            phone = re.sub(r"[\s().-]", "", fields["phone"])
            if (fields.get("consent") != "yes" or not name or len(name) > 100 or re.search(r"[\x00-\x1f\x7f]", name)
                    or len(fields["phone"]) > 32 or not re.fullmatch(r"\+?[0-9]{7,15}", phone)):
                raise ValueError
        except (KeyError, ValueError):
            return self.reply(422, "Проверьте имя, номер телефона и согласие")

        try:
            with closing(sqlite3.connect(self.server.database)) as db, db:
                # A retry after a lost response should not create a second callback.
                db.execute("""
                    INSERT INTO callbacks (name, phone)
                    SELECT :name, :phone WHERE NOT EXISTS (
                        SELECT 1 FROM callbacks WHERE name = :name AND phone = :phone
                        AND received_at >= datetime('now', '-5 minutes')
                    )
                """, {"name": name, "phone": phone})
        except sqlite3.Error:
            return self.reply(503, "Не удалось сохранить заявку. Попробуйте ещё раз.")
        self.reply(201, "Заявка принята. Специалист перезвонит вам.")

    def save_palette(self):
        origin = self.headers.get("Origin")
        if (not self.local_editor() or origin != "http://" + self.headers.get("Host", "")
                or self.headers.get("Sec-Fetch-Site") == "cross-site"):
            return self.send_error(403)
        if self.headers.get_content_type() != "application/json":
            return self.send_error(415)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2048:
                raise ValueError("Invalid request length")
            change = json.loads(self.rfile.read(length).decode("utf-8"))
            revision = palette_editor.save(change)
        except ValueError:
            return self.reply(422, "Проверьте выбранную ступень и значение цвета.")
        except palette_editor.StalePalette:
            return self.reply(409, "Палитра уже изменилась. Проверьте текущий цвет и повторите выбор.")
        except (OSError, RuntimeError, sqlite3.Error, subprocess.SubprocessError) as error:
            self.log_error("Palette build failed: %s", getattr(error, "stderr", None) or error)
            return self.reply(503, "Не удалось собрать проект. Предыдущие цвета сохранены.")
        self.reply(200, json.dumps({"revision": revision}), "application/json")


def create_server(address, database):
    database.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(sqlite3.connect(database)) as db:
        db.execute("""CREATE TABLE IF NOT EXISTS callbacks (
            id INTEGER PRIMARY KEY, received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            name TEXT NOT NULL, phone TEXT NOT NULL
        )""")
    server = ThreadingHTTPServer(address, partial(PreviewHandler, directory=ROOT))
    server.database = database
    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=4173)
    parser.add_argument("--database", type=Path, default=DATABASE)
    args = parser.parse_args()
    os.umask(0o077)
    with create_server((args.bind, args.port), args.database) as server:
        print(f"http://{args.bind}:{server.server_port}/", flush=True)
        server.serve_forever()
