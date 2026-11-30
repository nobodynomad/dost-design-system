from html import unescape
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]


class BusPageTest(unittest.TestCase):
    def test_sheet_content_navigation_and_resolved_values(self):
        html = (ROOT / 'dost-bus.html').read_text(encoding='utf-8')
        text = re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', ' ', html)).replace('\u00ad', ''))
        for value in (
            'Автобус DOST BV-110', 'Категория M2, класс A', '390 000 000 сум',
            '16 + 1 + 1', '4 200 кг', 'Evotech A275', '2,7 л', 'Евро-5',
            '2 года', 'без ограничения пробега', '6 415 × 2 068 × 2 725 мм', '3 745 мм',
            'Маршрутное такси, развоз персонала предприятий, трансфер и туризм',
            '16 пассажирских мест', 'Кондиционер — опция',
            '6 207–6 440 × 2 068–2 268 × 2 317–2 848',
            '17 человек, без водителя', '18 (17 пассажиров + водитель)',
            '2 910', '1 650', '2 950', '78,5 кВт', '220,5 Н·м', '185/75R16C',
        ):
            with self.subTest(value=value):
                self.assertIn(value, text)
        self.assertNotIn('4 600', text)
        self.assertIn('<div class="hero__actions" hidden>', html)
        self.assertEqual(html.count('class="tabs__trigger"'), 5)
        self.assertEqual(html.count('class="tabs__panel" hidden'), 4)
        for section in ('specifications', 'overview', 'comfort', 'technical'):
            self.assertIn(f'id="{section}"', html)
        for page in ('dost-model.html', 'dost-flatbed.html'):
            self.assertIn('href="dost-bus.html"', (ROOT / page).read_text(encoding='utf-8'))
            self.assertIn(f'href="{page}"', html)

    def test_diagram_matches_technical_table(self):
        html = (ROOT / 'dost-bus.html').read_text(encoding='utf-8')
        table = re.search(r'<th scope="row">Габариты \(Д × Ш × В\), мм</th><td>(.*?)</td>', html)[1]
        diagram = re.search(r'<figure class="technical-visual bus-technical-visual">(.*?)</figure>', html, re.S)[1]

        def text(fragment):
            return re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', ' ', fragment))).replace('– ', '–').strip()

        for dimension in text(table).split(' × '):
            self.assertIn(dimension, text(diagram))
        self.assertIn('Колёсная база: 3 745 мм', text(diagram))


if __name__ == '__main__':
    unittest.main()
