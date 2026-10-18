import importlib.util
import json
import hashlib
import copy
from pathlib import Path
import tempfile
import unittest
import pymupdf
from PIL import Image

spec = importlib.util.spec_from_file_location('prepare', Path(__file__).resolve().parents[1] / 'tools/prepare_library.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class PreparationTest(unittest.TestCase):
    def test_sections_preserve_text_geometry_colours_and_catalog(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'source'
            (root / 'library').mkdir(parents=True)
            source = root / 'library/book.pdf'
            with pymupdf.open() as doc:
                for n in range(19):
                    page = doc.new_page(width=500, height=700)
                    page.insert_text((50, 70), f'Page {n + 1} - Testo selezionabile')
                    page.draw_rect(pymupdf.Rect(40, 100, 200, 250), fill=(0, 0.8, 0.9, 0.1))
                    doc.xref_set_key(page.xref, 'Group', '<</S/Transparency/CS/DeviceCMYK/I true>>')
                doc.set_page_labels([{'startpage': 0, 'prefix': '', 'style': 'r', 'firstpagenum': 1},
                                     {'startpage': 3, 'prefix': '', 'style': 'D', 'firstpagenum': 1}])
                doc.set_toc([[1, 'Capitolo uno', 4]])
                doc.save(source)
            original = source.read_bytes()
            (root / 'library/catalog.json').write_text(json.dumps([{'id': 'test', 'title': 'Test', 'url': 'library/book.pdf'}]))
            out = Path(tmp) / 'site'
            builder.prepare(root, out, section_pages=8)
            self.assertEqual(source.read_bytes(), original)
            book = json.loads((out / 'library/catalog.json').read_text())[0]
            self.assertNotIn('url', book)
            cover = pymupdf.Pixmap(out / book['coverUrl'])
            self.assertEqual(cover.width, 420)
            self.assertGreater(cover.height, 0)
            manifest_path = out / book['prepared']
            manifest = json.loads(manifest_path.read_text())
            self.assertEqual([s['count'] for s in manifest['sections']], [8, 8, 3])
            self.assertEqual(manifest['navigation']['labels'][3], '1')
            self.assertEqual(manifest['navigation']['chapters'][0]['page'], 4)
            self.assertEqual(len(manifest['previews']),19)
            self.assertEqual(len(manifest['turnTiles']),19)
            self.assertEqual(len(manifest['turnSheets']),1)
            for index,x,y,w,h in manifest['turnTiles']:
                sheet=manifest['turnSheets'][index]
                self.assertLessEqual(x+w,sheet['width'])
                self.assertLessEqual(y+h,sheet['height'])
                self.assertAlmostEqual(w/h,500/700,delta=.01)
            for preview in manifest['previews']:
                self.assertEqual((preview['width'],preview['height']),(500,700))
                self.assertNotIn('url',preview)
            self.assertFalse(list(manifest_path.parent.glob('preview-*.webp')))
            with pymupdf.open(source) as src:
                for section in manifest['sections']:
                    with pymupdf.open(manifest_path.parent / section['url']) as pdf:
                        for i, page in enumerate(pdf):
                            ref = src[section['first'] - 1 + i]
                            self.assertEqual(page.rect, ref.rect)
                            self.assertEqual(page.get_text(), ref.get_text())
                            self.assertEqual(page.get_pixmap().samples, ref.get_pixmap().samples)
            self.assertFalse((out / 'library/book.pdf').exists())
            with self.assertRaises(ValueError):
                builder.prepare(root, out)

    def test_per_book_section_size_keeps_page_order(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'source'
            (root / 'library').mkdir(parents=True)
            source = root / 'library/book.pdf'
            with pymupdf.open() as doc:
                for n in range(19):
                    doc.new_page().insert_text((40, 40), f'Page {n + 1}')
                doc.save(source)
            book = {'id': 'test', 'title': 'Test', 'url': 'library/book.pdf', 'sectionPages': 16}
            (root / 'library/catalog.json').write_text(json.dumps([book]))
            out = Path(tmp) / 'site'
            builder.prepare(root, out)
            entry = json.loads((out / 'library/catalog.json').read_text())[0]
            path = out / entry['prepared']
            manifest = json.loads(path.read_text())
            self.assertEqual([s['count'] for s in manifest['sections']], [16, 3])
            with pymupdf.open(source) as original:
                for section in manifest['sections']:
                    with pymupdf.open(path.parent / section['url']) as prepared:
                        for i, page in enumerate(prepared):
                            ref = original[section['first'] - 1 + i]
                            self.assertEqual(page.get_text(), ref.get_text())
                            self.assertEqual(page.get_pixmap().samples, ref.get_pixmap().samples)
            book['sectionPages'] = 0
            (root / 'library/catalog.json').write_text(json.dumps([book]))
            with self.assertRaisesRegex(ValueError, 'Dimensione sezioni'):
                builder.prepare(root, Path(tmp) / 'invalid')

    def test_reviewed_index_is_bound_to_source_and_survives_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'source'
            (root / 'library').mkdir(parents=True)
            source = root / 'library/book.pdf'
            with pymupdf.open() as doc:
                for i in range(3):
                    doc.new_page().insert_text((40, 40), f'Book page {i}')
                doc.save(source)
            digest = hashlib.sha256(source.read_bytes()).hexdigest()
            nav = {'version': 1, 'verified': True, 'sourceSha256': digest, 'pages': 3,
                   'labels': ['Copertina', '1337', 'σ1'], 'candidates': [],
                   'chapters': [{'title': 'Capitolo', 'page': 2, 'label': '1337', 'endPage': 3,
                                'children': [{'title': 'Esercizi', 'page': 3, 'label': 'σ1'}]}]}
            metadata = root / 'library/navigation.json'
            metadata.write_text(json.dumps(nav))
            book = {'id': 'test', 'title': 'Test', 'url': 'library/book.pdf',
                    'navigationUrl': 'library/navigation.json'}
            (root / 'library/catalog.json').write_text(json.dumps([book]))
            builder.prepare(root, Path(tmp) / 'site')
            built = json.loads((Path(tmp) / 'site/library/catalog.json').read_text())[0]
            manifest = json.loads((Path(tmp) / 'site' / built['prepared']).read_text())
            self.assertEqual(manifest['navigation'], nav)
            self.assertNotIn('navigationUrl', built)
            for bad in [dict(nav, sourceSha256='different-edition'), dict(nav, pages=4),
                        dict(nav, labels=['1', '1', '2'])]:
                with self.assertRaises(ValueError):
                    builder.reviewed_navigation(bad, 3, digest)
            bad = copy.deepcopy(nav)
            bad['chapters'][0]['children'][0]['page'] = 1
            with self.assertRaises(ValueError):
                builder.reviewed_navigation(bad, 3, digest)
            nav['chapters'][0]['title'] = 'Titolo corretto'
            metadata.write_text(json.dumps(nav))
            builder.prepare(root, Path(tmp) / 'updated')
            changed = json.loads((Path(tmp) / 'updated/library/catalog.json').read_text())[0]
            self.assertNotEqual(built['prepared'], changed['prepared'], 'Metadata edits invalidate cached manifests')

    def test_turn_sheet_boundary_preserves_page_identity(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            Image.new('RGB',(400,600),'red').save(folder/'red.webp',lossless=True)
            Image.new('RGB',(600,400),'blue').save(folder/'blue.webp',lossless=True)
            previews=[{'url':'red.webp'}]*64+[{'url':'blue.webp'}]
            sheets,tiles=builder.make_turn_sheets(folder,previews)
            self.assertEqual(len(sheets),2)
            self.assertEqual(tiles[63][0],0)
            self.assertEqual(tiles[64][0],1)
            for n,channel in [(63,0),(64,2)]:
                index,x,y,w,h=tiles[n]
                with Image.open(folder/sheets[index]['url']) as image:
                    pixel=image.getpixel((x+w//2,y+h//2))
                    self.assertGreater(pixel[channel],240)
                    self.assertLess(pixel[2-channel],15)


if __name__ == '__main__':
    unittest.main()
