from html.parser import HTMLParser
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


class Elements(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.elements = []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        self.elements.append((tag, dict(attrs)))


class SpecialPageTest(unittest.TestCase):
    def test_catalog_form_and_navigation(self):
        html = (ROOT / 'dost-special.html').read_text(encoding='utf-8')
        page = Elements(html).elements
        cards = [attrs for tag, attrs in page if tag == 'article' and attrs.get('class') == 'special-card']
        self.assertEqual(len(cards), 5)
        statuses = [attrs for tag, attrs in page if tag == 'p' and {'tag', 'special-card__status'} <= set(attrs.get('class', '').split())]
        self.assertEqual(len(statuses), 5)
        self.assertEqual(html.count('>Под заказ</p>'), 5)
        for code in ('CV-120', 'CV-140', 'CV-150', 'SV-110-S', 'CV-100'):
            self.assertIn(code, html)
        interest = [attrs for tag, attrs in page if tag == 'select' and attrs.get('name') == 'interest']
        self.assertEqual(len(interest), 1)
        self.assertIn('required', interest[0])
        linked_vehicles = {attrs['data-interest'] for tag, attrs in page if tag == 'a' and 'data-interest' in attrs}
        option_values = {attrs.get('value') for tag, attrs in page if tag == 'option'}
        self.assertEqual(len(linked_vehicles), 5)
        self.assertTrue(linked_vehicles <= option_values)
        self.assertIn('other', option_values)
        custom_field = [attrs for tag, attrs in page if tag == 'div' and 'data-custom-interest' in attrs]
        self.assertEqual(len(custom_field), 1)
        self.assertIn('hidden', custom_field[0])
        custom = [attrs for tag, attrs in page if tag == 'input' and attrs.get('name') == 'interest_custom']
        self.assertEqual(len(custom), 1)
        self.assertEqual(custom[0].get('type'), 'text')
        self.assertIn('required', custom[0])
        self.assertIn('disabled', custom[0])
        self.assertIn('<form class="feedback__form" method="dialog">', html)
        self.assertIn('autocomplete="name"', html)
        self.assertNotIn('name="surname"', html)
        self.assertNotIn('Отправка заявки пока не подключена', html)
        self.assertIn('href="dost-privacy.html"', html)
        self.assertIn('href="dost-consent.html"', html)
        self.assertIn('href="dost-offer.html"', html)
        form = html.split('<form class="feedback__form"', 1)[1].split('</form>', 1)[0]
        self.assertNotIn('href="dost-offer.html"', form)
        for tag, attrs in page:
            if tag == 'img' and attrs.get('src', '').startswith('model-assets/'):
                self.assertTrue((ROOT / attrs['src']).is_file(), attrs['src'])
        for filename in ('dost-model.html', 'dost-flatbed.html', 'dost-bus.html'):
            self.assertIn('href="dost-special.html"', (ROOT / filename).read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
