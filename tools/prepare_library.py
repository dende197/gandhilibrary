#!/usr/bin/env python3
"""Build a static reading site with independent PDF sections, without altering originals.

python tools/prepare_library.py --output /tmp/scaffale-site
Dependencies: pip install -r tools/requirements.txt
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import shutil
import tempfile
import pymupdf
from PIL import Image


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


def contents(doc):
    labels = [p.get_label() or str(i + 1) for i, p in enumerate(doc)]
    labels = labels if any(label != str(i + 1) for i, label in enumerate(labels)) else None
    chapters = [{'title': title, 'page': page, 'depth': depth - 1}
                for depth, title, page in doc.get_toc() if 1 <= page <= len(doc)]
    candidates, seen = [], set()
    pattern = re.compile(r'^(.{4,180}?)(?:\s{3,}|\s*[.·…]{2,}\s*)([A-Z]?\d{1,4}|[ivxlcdm]{1,8})\s*$', re.I)
    for n in range(min(24, len(doc))):
        # PyMuPDF layout reconstruction preserves a gap before page numbers.
        lines = doc[n].get_text(sort=True).splitlines()
        if not any(re.search(r'\b(indice|sommario|contents)\b', line, re.I) for line in lines[:12]):
            continue
        for line in lines:
            # Split widely separated columns, but retain the number column.
            match = pattern.match(line.strip())
            if not match:
                continue
            title, label = match.groups()
            title = re.sub(r'[.·…\s]+$', '', title).strip()
            if not re.search(r'[a-zà-ü]', title, re.I) or re.match(r'^(indice|sommario|contents)\b', title, re.I):
                continue
            if len(re.findall(r'\s{3,}', title)) > 1:
                continue  # Ambiguous multi-column row: do not invent a chapter.
            key = (title, label)
            if key not in seen:
                seen.add(key)
                candidates.append({'title': title, 'label': label, 'sourcePage': n + 1})
    return {'labels': labels, 'chapters': chapters, 'candidates': candidates}


def local_path(root, value):
    path = (root / value).resolve()
    if not path.is_relative_to((root / 'library').resolve()) or not path.is_file():
        raise ValueError(f'File locale non valido: {value}')
    return path


def reviewed_navigation(value, pages, source_sha256):
    """Never apply a reviewed index to a different edition or truncated source."""
    def fail():
        raise ValueError('Indice verificato incompatibile con il PDF originale')

    if (value.get('version') != 1 or value.get('verified') is not True
            or value.get('sourceSha256') != source_sha256 or value.get('pages') != pages):
        fail()
    labels = value.get('labels')
    if (not isinstance(labels, list) or len(labels) != pages
            or any(not isinstance(s, str) or not s.strip() for s in labels)
            or len({s.casefold().strip() for s in labels}) != pages):
        fail()

    def check(items, first=1, last=pages, depth=0):
        if not isinstance(items, list) or depth > 3:
            fail()
        for item in items:
            if not isinstance(item, dict):
                fail()
            page, end = item.get('page'), item.get('endPage', last)
            if (not isinstance(item.get('title'), str) or not item['title'].strip()
                    or type(page) is not int or not first <= page <= last
                    or type(end) is not int or not page <= end <= last
                    or item.get('label', labels[page - 1]) != labels[page - 1]):
                fail()
            if 'children' in item:
                check(item['children'], page, end, depth + 1)
    check(value.get('chapters'))
    return value


def make_cover(page, destination):
    scale = 420 / page.rect.width
    page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB,
                   alpha=False).save(destination, jpg_quality=82)


def make_preview(page, destination):
    """Small turn-time image; the original PDF supplies settled reading quality."""
    scale = min(640 / page.rect.width, 960 / page.rect.height)
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB,
                         alpha=False)
    image = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
    while True:
        encoded = io.BytesIO()
        image.save(encoded, format='WEBP', quality=40, method=3)
        if encoded.tell() <= 24 * 1024:
            destination.write_bytes(encoded.getvalue())
            return {'url': destination.name, 'width': page.rect.width, 'height': page.rect.height}
        image = image.resize((max(1, int(image.width * .8)), max(1, int(image.height * .8))),
                             Image.Resampling.LANCZOS)


def make_turn_sheets(folder, previews, doc=None):
    """One small request supplies 64 turn-time images, avoiding per-swipe latency."""
    sheets, tiles = [], []
    for first in range(0, len(previews), 64):
        batch = previews[first:first + 64]
        sheet = Image.new('RGB', (1024, ((len(batch) + 7) // 8) * 176), 'white')
        for offset, preview in enumerate(batch):
            if doc is None:
                with Image.open(folder / preview['url']) as source:
                    thumb = source.convert('RGB')
            else:
                page = doc[first + offset]
                scale = min(128 / page.rect.width, 176 / page.rect.height)
                pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB, alpha=False)
                thumb = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
            thumb.thumbnail((128, 176), Image.Resampling.LANCZOS)
            x = (offset % 8) * 128 + (128 - thumb.width) // 2
            y = (offset // 8) * 176 + (176 - thumb.height) // 2
            sheet.paste(thumb, (x, y))
            tiles.append([len(sheets), x, y, thumb.width, thumb.height])
        name = f'turn-{first + 1:05d}.webp'
        sheet.save(folder / name, 'WEBP', quality=40, method=3)
        sheets.append({'url': name, 'width': sheet.width, 'height': sheet.height})
    return sheets, tiles


def preserve_page_properties(source, target, first, count):
    # insert_pdf omits page transparency groups, which can change CMYK colours.
    # Graft their referenced objects, not raw xref numbers from the source file.
    # This low-level API is covered by the pixel regression and pinned dependency.
    api = pymupdf.mupdf
    src = api.pdf_document_from_fz_document(source.this)
    dst = api.pdf_document_from_fz_document(target.this)
    graft = api.pdf_new_graft_map(dst)
    for i in range(count):
        for key in ('Group', 'UserUnit'):
            value = api.pdf_dict_gets(api.pdf_lookup_page_obj(src, first + i), key)
            if not api.pdf_is_null(value):
                api.pdf_dict_puts(api.pdf_lookup_page_obj(dst, i), key,
                                 api.pdf_graft_mapped_object(graft, value))


def prepare(root, output, section_pages=8, only=None, max_mib=1200):
    if output.exists():
        raise ValueError('La cartella di destinazione esiste già: scegli una cartella nuova.')
    if output.resolve().is_relative_to(root.resolve()):
        raise ValueError('Usa una destinazione esterna al repository per non pubblicare copie degli originali.')
    catalog = json.loads((root / 'library/catalog.json').read_text())
    if only:
        catalog = [book for book in catalog if book['id'] in only]
        if not catalog:
            raise ValueError('Nessun libro corrispondente')
    output.mkdir(parents=True)
    for name in ['index.html', 'app.js', 'style.css', 'ipod.css', 'ipod.js', 'book-storage.js', 'prepared-book.js',
                 'book-navigation.js', 'sw.js', 'manifest.webmanifest', '.nojekyll',
                 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'icon-maskable.png']:
        if (root / name).exists():
            shutil.copy2(root / name, output / name)
    (output / 'library').mkdir()
    built, report = [], []
    for book in catalog:
        if not re.fullmatch(r'[a-zA-Z0-9_-]+', book['id']):
            raise ValueError('Identificativo libro non valido')
        book_section_pages = book.get('sectionPages', section_pages)
        if type(book_section_pages) is not int or not 1 <= book_section_pages <= 32:
            raise ValueError('Dimensione sezioni non valida')
        # Reassemble split sources on disk, never as one large Python bytes object.
        with tempfile.TemporaryDirectory(prefix='scaffale-source-') as tmp:
            if book.get('parts'):
                source = Path(tmp) / 'source.pdf'
                with source.open('wb') as out:
                    for part in book['parts']:
                        with local_path(root, part).open('rb') as stream:
                            shutil.copyfileobj(stream, out, 1024 * 1024)
            else:
                source = local_path(root, book['url'])
            digest = hashlib.sha256()
            with source.open('rb') as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    digest.update(block)
            reviewed_bytes = local_path(root, book['navigationUrl']).read_bytes() if book.get('navigationUrl') else b''
            nav_digest = hashlib.sha256(reviewed_bytes).hexdigest()
            revision = hashlib.sha256(f'{digest.hexdigest()}:format7-lossless-objects:{book_section_pages}:{pymupdf.VersionBind}:{nav_digest}'.encode()).hexdigest()[:16]
            relative = Path('prepared') / book['id'] / revision
            folder = output / relative
            folder.mkdir(parents=True)
            with pymupdf.open(source) as doc:
                if doc.needs_pass:
                    raise ValueError(f"PDF protetto: {book['title']}")
                navigation = (reviewed_navigation(json.loads(reviewed_bytes), len(doc), digest.hexdigest())
                              if reviewed_bytes else contents(doc))
                make_cover(doc[0], folder / 'cover.jpg')
                previews = [{'width': page.rect.width, 'height': page.rect.height} for page in doc]
                turn_sheets, turn_tiles = make_turn_sheets(folder, previews, doc)
                sections = []
                for first in range(0, len(doc), book_section_pages):
                    count = min(book_section_pages, len(doc) - first)
                    name = f'{first + 1:05d}.pdf'
                    with pymupdf.open() as section:
                        section.insert_pdf(doc, from_page=first, to_page=first + count - 1,
                                           links=False, annots=True)
                        preserve_page_properties(doc, section, first, count)
                        section.save(folder / name, garbage=4, deflate=True, use_objstms=1)
                    sections.append({'first': first + 1, 'count': count, 'url': name,
                                     'bytes': (folder / name).stat().st_size})
                write_json(folder / 'search.json', [page.get_text(sort=True) for page in doc])
                write_json(folder / 'manifest.json', {'version': 1, 'pages': len(doc),
                           'sourceSha256': digest.hexdigest(), 'sections': sections,
                           'navigation': navigation, 'search': 'search.json', 'previews': previews,
                           'turnSheets': turn_sheets, 'turnTiles': turn_tiles})
                # Original page order, IDs and page geometry are preserved for notes and ink.
                entry = {key: value for key, value in book.items()
                         if key not in ('url', 'parts', 'chunkSize', 'prepared', 'navigationUrl')}
                entry.update(prepared=str(relative / 'manifest.json'), pages=len(doc),
                             coverUrl=str(relative / 'cover.jpg'), sourceSha256=digest.hexdigest())
                built.append(entry)
                report.append({'id': book['id'], 'pages': len(doc), 'sourceBytes': source.stat().st_size,
                               'preparedBytes': sum(p.stat().st_size for p in folder.iterdir()),
                               'maxSectionBytes': max(s['bytes'] for s in sections),
                               'printedLabels': bool(navigation['labels']),
                               'indexCandidates': len(navigation['candidates'])})
                print(json.dumps(report[-1], ensure_ascii=False), flush=True)
    write_json(output / 'library/catalog.json', built)
    total = sum(path.stat().st_size for path in output.rglob('*') if path.is_file())
    write_json(output / 'build-report.json', {'totalBytes': total, 'books': report})
    if total > max_mib * 1024 * 1024:
        raise ValueError(f'Sito da {total / 1024**2:.0f} MiB: supera il budget di {max_mib} MiB. Non pubblicare su Pages.')
    print(f'Sito pronto: {output} ({total / 1024**2:.1f} MiB)', flush=True)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--section-pages', type=int, default=8, choices=range(1, 33))
    parser.add_argument('--only', nargs='+', help='IDs del catalogo da includere nel sito di prova')
    parser.add_argument('--max-mib', type=int, default=1200)
    args = parser.parse_args()
    prepare(args.root, args.output, args.section_pages, args.only, args.max_mib)
