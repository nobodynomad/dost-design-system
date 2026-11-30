from contextlib import closing
from http.client import HTTPConnection
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from urllib.parse import urlencode

from preview import create_server


class CallbackTest(unittest.TestCase):
    def test_callback_validation_storage_and_retry(self):
        with TemporaryDirectory() as folder:
            database = Path(folder) / "callbacks.sqlite3"
            with create_server(("127.0.0.1", 0), database) as server:
                thread = Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    for asset in ("/", "/dost-home.html", "/dost-home.css", "/dost-special.html", "/dost-special.css", "/dost-special.js?v=2",
                                  "/dost-contacts.html", "/dost-contacts.css", "/dost-dealers.html", "/dost-dealers.css",
                                  "/dost-service.html", "/dost-service.css", "/dost-news.html", "/dost-news.css",
                                  "/dost-news-brand.html", "/dost-news-dealers.html", "/dost-news-production.html",
                                  "/dost-news-exhibition.html", "/dost-article.css",
                                  "/dost-about.html", "/dost-about.css", "/dost-privacy.html", "/dost-privacy-uz.html",
                                  "/dost-offer.html", "/dost-offer-uz.html", "/dost-consent.html", "/dost-legal.css"):
                        with closing(HTTPConnection(*server.server_address, timeout=3)) as client:
                            client.request("GET", asset)
                            response = client.getresponse()
                            self.assertEqual(response.status, 200)
                            self.assertEqual(response.getheader("Cache-Control"), "no-store")
                            body = response.read()
                            if asset == "/":
                                self.assertIn(b'class="home-page"', body)
                    for name, phone, consent, expected in (
                        ("  Тестовая заявка  ", "+998 (00) 000-00-00", "yes", 201),
                        ("Тестовая заявка", "+998000000000", "yes", 201),
                        ("Тестовая заявка", "+998000000000", None, 422),
                        ("Тестовая заявка", "+998000000000", "no", 422),
                        ("Тестовая заявка", "телефон", "yes", 422),
                        (" ", "+998000000000", "yes", 422),
                    ):
                        fields = {"name": name, "phone": phone}
                        if consent is not None:
                            fields["consent"] = consent
                        with closing(HTTPConnection(*server.server_address, timeout=3)) as client:
                            client.request("POST", "/api/callback", urlencode(fields),
                                           {"Content-Type": "application/x-www-form-urlencoded"})
                            self.assertEqual(client.getresponse().status, expected)
                finally:
                    server.shutdown()
                    thread.join()
            with closing(sqlite3.connect(database)) as db:
                self.assertEqual(db.execute("SELECT name, phone FROM callbacks").fetchall(),
                                 [("Тестовая заявка", "+998000000000")])
