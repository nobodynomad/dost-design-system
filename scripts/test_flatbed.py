from html import unescape
from pathlib import Path
import re
import unittest


class FlatbedPageTest(unittest.TestCase):
    def test_sheet_content_and_sections(self):
        html = (Path(__file__).resolve().parents[1] / 'dost-flatbed.html').read_text(encoding='utf-8')
        text = re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', ' ', html)))
        for value in (
            'CV-110 / CV-115', '281 000 000 сум', 'до 1 400 кг', '3 500 кг',
            'Evotech A275', '2,7 л', 'Евро-5', '200 000 км',
            '6 709 × 2 068 × 2 140 мм', '6 373 × 2 160 × 2 175 мм', 'до 1 255 кг',
            '6 669–6 709 × 2 068–2 160 × 2 140', '6 333–6 373 × 2 068–2 160 × 2 175',
            '2 100–2 125', '2 245–2 260', '1 375–1 400', '1 240–1 255',
            '1 285', '1 500', '2 215', '2 000', '78,5 кВт', '220,5 Н·м',
            'Транспортная фанера', 'Откидные с трёх сторон', 'Опционально, по заказу',
        ):
            with self.subTest(value=value):
                self.assertIn(value, text)
        self.assertNotIn('CV-130', text)
        self.assertNotIn('грузового отсека', text)
        self.assertIn('<div class="hero__actions" hidden>', html)
        self.assertEqual(html.count('class="tabs__trigger"'), 5)
        self.assertEqual(html.count('class="tabs__panel" hidden'), 4)
        for section in ('specifications', 'configurations', 'cargo', 'comfort', 'technical'):
            self.assertIn(f'id="{section}"', html)

    def test_gallery_precedes_diagram_and_uses_local_images(self):
        root = Path(__file__).resolve().parents[1]
        html = (root / 'dost-flatbed.html').read_text(encoding='utf-8')
        self.assertLess(html.index('class="model-gallery"'), html.index('class="technical-diagram"'))
        self.assertEqual(html.count('class="model-gallery__slide"'), 7)
        self.assertEqual(html.count('data-gallery-pick aria-pressed='), 7)
        self.assertEqual(html.count('data-lightbox-pick aria-pressed='), 7)
        self.assertNotIn('flatbed-gallery__zoom', html)
        self.assertIn('<dialog class="model-lightbox"', html)
        for name in ('catalog-side.webp', 'catalog-front.webp'):
            path = 'model-assets/flatbed/' + name
            self.assertIn(f'src="{path}"', html)
            self.assertTrue((root / path).is_file())


if __name__ == '__main__':
    unittest.main()
