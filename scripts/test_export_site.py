import base64
from html import unescape
import json
from pathlib import Path
import re
import shutil
import unittest


ROOT = Path(__file__).resolve().parents[1]
MODEL_MENU = {
    "dost-model.html": "Цельнометаллический фургон",
    "dost-flatbed.html": "Бортовой автомобиль",
    "dost-bus.html": "Пассажирский автобус",
    "dost-special.html": "Шасси и спецтехника",
}
CONTACTS = "dost-contacts.html"
DEALERS = "dost-dealers.html"
SERVICE = "dost-service.html"
NEWS = "dost-news.html"
ABOUT = "dost-about.html"
HOME = "dost-home.html"
PRIVACY = "dost-privacy.html"
PRIVACY_UZ = "dost-privacy-uz.html"
OFFER = "dost-offer.html"
OFFER_UZ = "dost-offer-uz.html"
CONSENT = "dost-consent.html"
LEGAL = (PRIVACY, PRIVACY_UZ, OFFER, OFFER_UZ, CONSENT)
NEWS_ARTICLES = (
    "dost-news-brand.html", "dost-news-dealers.html",
    "dost-news-production.html", "dost-news-exhibition.html",
)
PAGES = (HOME, *MODEL_MENU, CONTACTS, DEALERS, SERVICE, NEWS, ABOUT, *NEWS_ARTICLES, *LEGAL)


def menu_links(html):
    menu = re.search(r'<details class="models-menu"[^>]*>(.*?)</details>', html, re.S)[1]
    return {
        unescape(label.strip()): href
        for href, label in re.findall(r'<a href="([^"]+)"[^>]*>(?:<img\b[^>]*>)?\s*([^<]+)</a>', menu)
    }


class SiteExportTest(unittest.TestCase):
    def check_navigation(self, html, name, prefix=""):
        for region in ("header", "footer"):
            section = re.search(fr"<{region}\b.*?</{region}>", html, re.S)[0]
            homepage = "#top" if name == HOME else prefix + HOME
            self.assertIn(f'class="site-logo" href="{homepage}"', section)
            for label, page in (("Контакты", CONTACTS), ("Дилеры", DEALERS), ("Сервис и гарантия", SERVICE),
                                ("Новости", NEWS), ("О нас", ABOUT)):
                target = "#top" if name == page else prefix + page
                self.assertEqual(re.findall(fr'<a href="([^"]+)"[^>]*>{label}</a>', section), [target])
        for section in ("models", "news"):
            fragment = f"{HOME}#{section}" if not prefix else f"{prefix}{HOME}&amp;section={section}"
            self.assertIn(f'href="#{section}"' if name == HOME else f'href="{fragment}"', html)
        official = 'href="https://dostauto.uz/contacts/?lang=ru"'
        self.assertIn(official + '>Корпоративным клиентам</a>', html)
        self.assertIn(official, re.search(r'<address class="site-footer__contacts">.*?</address>', html, re.S)[0])
        socials = re.search(r'<div class="site-footer__socials">.*?</div>', html, re.S)[0]
        self.assertEqual(re.findall(r'<use\b[^>]*href="[^"]*#icon-(facebook|instagram|youtube)"', socials),
                         ["facebook", "instagram", "youtube"])
        footer = re.search(r'<div class="page-wrap site-footer__legal">.*?</div>', html, re.S)[0]
        for target in (PRIVACY_UZ, OFFER_UZ) if name in (PRIVACY_UZ, OFFER_UZ) else (PRIVACY, OFFER):
            self.assertIn(f'href="{prefix}{target}"', footer)

    def test_source_menu_reaches_each_project_page(self):
        for name in PAGES:
            with self.subTest(page=name):
                html = (ROOT / name).read_text(encoding="utf-8")
                links = menu_links(html)
                self.assertEqual(links["Коммерческий транспорт"], "#models-catalog")
                self.assertIn('id="models-catalog"', html)
                for target, label in MODEL_MENU.items():
                    self.assertEqual(links[label], "#top" if target == name else target)
                self.check_navigation(html, name)
                if name in (*MODEL_MENU, CONTACTS, DEALERS, SERVICE):
                    form = re.search(r'<form class="feedback__form".*?</form>', html, re.S)[0]
                    for target in (PRIVACY, CONSENT):
                        self.assertIn(f'href="{target}"', form)
                    self.assertNotIn(f'href="{OFFER}"', form)
                    self.assertRegex(form, r'<input\b[^>]*type="checkbox"[^>]*name="consent"[^>]*required')
                if name in (HOME, ABOUT):
                    tabs = re.search(r'<div class="tabs__list"[^>]*>.*?</div>', html, re.S)[0]
                    labels = [unescape(label).replace('\u00ad', '') for label in
                              re.findall(r'<button\b[^>]*>(.*?)</button>', tabs)]
                    self.assertEqual(labels, ['Цельнометаллический фургон', 'Бортовой автомобиль',
                                              'Пассажирский автобус', 'Шасси и спецтехника'])

    def test_news_links_reach_local_articles(self):
        news = (ROOT / NEWS).read_text(encoding="utf-8")
        self.assertCountEqual(re.findall(r'<a class="news-card" href="([^"]+)"', news), NEWS_ARTICLES)
        home = (ROOT / HOME).read_text(encoding="utf-8")
        self.assertCountEqual(re.findall(r'<a class="home-news__item" href="([^"]+)"', home), NEWS_ARTICLES[:3])
        for name in NEWS_ARTICLES:
            with self.subTest(page=name):
                html = (ROOT / name).read_text(encoding="utf-8")
                related = re.findall(r'<a class="article-related__link" href="([^"]+)"', html)
                self.assertCountEqual(related, (target for target in NEWS_ARTICLES if target != name))
                self.assertIn(f'href="{NEWS}"', html)
                self.assertRegex(html, r'<time class="article-date text-caption" datetime="\d{4}-\d{2}-\d{2}">')

    def test_one_file_contains_every_page_and_its_assets(self):
        document = (ROOT / "dost-pages.html").read_text(encoding="utf-8")
        encoded = re.search(r'<script type="application/json" id="site-data">(.*?)</script>', document, re.S)[1]
        data = json.loads(encoded)
        self.assertEqual(set(data["pages"]), set(PAGES))
        self.assertIn(f"const defaultPage = '{HOME}'", document)
        self.assertEqual(len(data["assets"]), len(set(data["assets"])))
        sprites = [i for i, asset in enumerate(data["assets"]) if asset.startswith('<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"')]
        self.assertEqual(len(sprites), 1)
        catalogs = [i for i, asset in enumerate(data["assets"]) if "const dostUzCopy =" in asset]
        self.assertEqual(len(catalogs), 1)
        for name, page in data["pages"].items():
            with self.subTest(page=name):
                self.assertIn(f'@@DOST_ASSET_{sprites[0]}@@', page)
                self.assertIn(f'@@DOST_ASSET_{catalogs[0]}@@', page)
                links = menu_links(page)
                for target, label in MODEL_MENU.items():
                    self.assertEqual(links[label], "#top" if target == name else "#page=" + target)
                self.check_navigation(page, name, "#page=")
                restored = re.sub(r'@@DOST_ASSET_(\d+)@@', lambda m: data["assets"][int(m[1])], page)
                if name in (*MODEL_MENU, CONTACTS, DEALERS, SERVICE):
                    form = re.search(r'<form class="feedback__form".*?</form>', restored, re.S)[0]
                    self.assertNotIn(f'href="#page={OFFER}"', form)
                    for target in (PRIVACY, CONSENT):
                        self.assertIn(f'href="#page={target}"', form)
                images = re.findall(r'<img\b[^>]*\bsrc="([^"]+)"', restored)
                self.assertTrue(images and all(src.startswith("data:image/") for src in images))
                self.assertEqual(len(images), (ROOT / name).read_text(encoding="utf-8").count("<img "))
                self.assertNotRegex(restored, r'<script\b[^>]*\bsrc=|<link\b[^>]*rel="stylesheet"')
                if name in ("dost-model.html", "dost-flatbed.html", "dost-bus.html"):
                    self.assertEqual(restored.count('class="model-gallery__slide"'), 7)
                    self.assertEqual(restored.count('data-gallery-pick aria-pressed='), 7)
                    self.assertEqual(restored.count('data-lightbox-pick aria-pressed='), 7)
                    self.assertIn('<dialog class="model-lightbox"', restored)
                if name == DEALERS:
                    main = re.search(r"<main>.*?</main>", restored, re.S)[0]
                    hero = re.search(r'<section class="dealers-hero\b.*?</section>', main, re.S)[0]
                    self.assertLess(hero.index('class="dealers-hero__intro"'), hero.index('class="dealers-hero__media"'))
                    self.assertEqual(re.findall(r'<a\b[^>]*href="([^"]+)"', hero), ["#partnership"])
                    self.assertNotIn('id="where-to-buy"', main)
                    self.assertIn('<form class="feedback__form" method="dialog">', main)
                    self.assertEqual(re.findall(r'<input\b[^>]*\bname="([^"]+)"', main), ["name", "phone", "consent"])
                    self.assertIn('type="submit">Связаться с нами</button>', main)
                    self.assertIn('<p class="form-control__validation" role="status" aria-atomic="true"></p>', main)
                    partner = re.search(r'<section\b[^>]*id="partnership".*?</section>', main, re.S)[0]
                    self.assertCountEqual(re.findall(r'<a\b[^>]*href="([^"]+)"', partner),
                                          ("#page=" + target for target in (PRIVACY, CONSENT)))
                elif name == SERVICE:
                    main = re.search(r"<main>.*?</main>", restored, re.S)[0]
                    hero_actions = re.search(r'<div class="service-hero__actions">(.*?)</div>', main, re.S)[1]
                    self.assertEqual(re.findall(r'<a\b[^>]*href="([^"]+)"[^>]*>(.*?)</a>', hero_actions),
                                     [("#warranty", "Связаться с нами")])
                    self.assertNotIn("<svg", hero_actions)
                    last_section = main[main.rindex("<section "):]
                    for target in ("service-contact", "warranty"):
                        self.assertIn(f'id="{target}"', last_section)
                    self.assertIn('<form class="feedback__form" method="dialog">', last_section)
                    self.assertEqual(re.findall(r'<input\b[^>]*\bname="([^"]+)"', last_section), ["name", "phone", "consent"])
                    self.assertEqual(re.findall(r"<button\b[^>]*>(.*?)</button>", last_section), ["Связаться с нами"])
                    self.assertNotIn("Где пройти обслуживание", main)
                elif name == NEWS:
                    self.assertNotIn('id="news-topic"', restored)
                    articles = re.findall(r'<a class="news-card" href="([^"]+)"', restored)
                    self.assertCountEqual(articles, ("#page=" + target for target in NEWS_ARTICLES))
                elif name in NEWS_ARTICLES:
                    self.assertIn('<article aria-labelledby="article-title">', restored)
                    self.assertIn('<figure class="article-hero', restored)
                    self.assertIn(f'href="#page={NEWS}"', restored)
                    related = re.findall(r'<a class="article-related__link" href="([^"]+)"', restored)
                    self.assertCountEqual(related, ("#page=" + target for target in NEWS_ARTICLES if target != name))
                    self.assertNotIn('class="article-source text-caption"', restored)
                elif name == HOME:
                    main = re.search(r"<main\b.*?</main>", page, re.S)[0]
                    for target in (*MODEL_MENU, SERVICE, DEALERS, NEWS, ABOUT):
                        self.assertIn(f'href="#page={target}"', main)
                    news = re.search(r'<section\b[^>]*id="news".*?</section>', main, re.S)[0]
                    self.assertEqual(len(re.findall(r'<img\b', news)), 3)
                    self.assertIn('href="#models"', main)
                    self.assertIn('id="models"', main)
                    self.assertIn('id="news"', main)
                    self.assertNotIn("<video", main)
                elif name == ABOUT:
                    main = re.search(r"<main\b.*?</main>", page, re.S)[0]
                    self.assertIn('<h1 class="sr-only">О нас</h1>', main)
                    production = re.search(r'<section\b[^>]*id="production".*?</section>', main, re.S)[0]
                    self.assertEqual(len(re.findall(r'<img\b', production)), 3)
                    self.assertEqual(production.count('Сгенерированное изображение'), 2)
                    self.assertNotIn('id="country-title"', production)
                    country = production[production.index('id="country"'):]
                    self.assertLess(country.index('Бизнесу нужен фургон'),
                                    country.index('Сгенерированное изображение: инженеры'))
                    self.assertLess(country.index('Каждый тип автомобиля'),
                                    country.index('Сгенерированное изображение пассажирского автобуса'))
                    self.assertNotIn('about-road', main)
                    self.assertNotIn('class="about-contents"', main)
                    for section in ("history", "production", "country"):
                        self.assertIn(f'id="{section}"', main)
                    self.assertRegex(production, r'<img\b[^>]*src="@@DOST_ASSET_\d+@@"')
                    models = re.search(r'<section\b[^>]*id="about-models".*?</section>', main, re.S)[0]
                    self.assertIn('role="tablist"', models)
                    self.assertEqual(models.count('class="tabs__trigger"'), 4)
                    for target in MODEL_MENU:
                        self.assertIn(f'href="#page={target}"', models)
                    self.assertEqual(re.findall(r'<time\b[^>]*\bdatetime="([^"]+)"', main),
                                     ['2025-04', '2026-09', '2026-11'])
                    self.assertIn('https://centralasia.biwexpo.com/', main)
                    self.assertNotIn("<video", main)
                elif name in LEGAL:
                    self.assertIn('<main class="legal-page">', restored)
                    self.assertIn('<article lang="uz">' if name in (PRIVACY_UZ, OFFER_UZ) else '<article lang="ru">', restored)
                    if name != CONSENT:
                        self.assertIn(f'href="#page={CONSENT}"', restored)
                    if name in (PRIVACY, PRIVACY_UZ, OFFER, OFFER_UZ):
                        pair = {PRIVACY: PRIVACY_UZ, PRIVACY_UZ: PRIVACY, OFFER: OFFER_UZ, OFFER_UZ: OFFER}[name]
                        self.assertIn(f'href="#page={pair}"', restored)
                else:
                    self.assertIn('<form class="feedback__form" method="dialog">', restored)
                if name == CONTACTS:
                    directory = re.search(r'<address class="contact-directory"[^>]*>.*?</address>', restored, re.S)[0]
                    self.assertNotRegex(directory, r"<a\b")
                    self.assertIn("+998 90 915 70 09", directory)
                    self.assertIn("info@jcv.uz", directory)
                    self.assertIn('href="https://yandex.uz/maps/org/kayan/17224211441/?lang=ru"', restored)
                    self.assertIn('href="tel:+998909157009"', restored)
                    self.assertIn('href="mailto:info@jcv.uz"', restored)

        for path in ("model-assets/special/ambulance-transparent.png", "model-assets/special/box-transparent.png",
                     "model-assets/special/chassis-transparent.png", "model-assets/special/fridge-transparent.png",
                     "model-assets/bus/dimensions-line.png"):
            original = "data:image/png;base64," + base64.b64encode((ROOT / path).read_bytes()).decode("ascii")
            self.assertIn(original, data["assets"], path)

    @unittest.skipUnless(shutil.which("sips"), "Image compression uses the macOS encoder")
    def test_shared_file_is_small_enough_to_send(self):
        self.assertLess((ROOT / "dost-pages.html").stat().st_size, 25 * 1024 * 1024)


if __name__ == "__main__":
    unittest.main()
