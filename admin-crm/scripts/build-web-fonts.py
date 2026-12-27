"""Convert the bundled .ttf faces to the woff2 files fontAssets.web.ts requires.

Run from admin-crm: `python3 scripts/build-web-fonts.py`. Needs `pip install fonttools brotli`.
"""
import pathlib

from fontTools.ttLib import TTFont

FACES = [
    'Manrope_500', 'Manrope_600', 'Manrope_700',
    'Inter_500', 'Inter_600', 'Inter_700',
    'NotoSansDevanagari_Regular', 'NotoSansDevanagari_Bold',
]

root = pathlib.Path(__file__).resolve().parent.parent
out = root / 'assets' / 'fonts-web'
out.mkdir(exist_ok=True)

for face in FACES:
    source = root / 'assets' / 'fonts' / f'{face}.ttf'
    if not source.exists():
        raise SystemExit(f'{source} is missing; fontAssets.web.ts would fail to bundle')
    font = TTFont(source)
    font.flavor = 'woff2'
    font.save(out / f'{face}.woff2', reorderTables=True)
    print(f'{face}: {source.stat().st_size // 1024} kB -> {(out / f"{face}.woff2").stat().st_size // 1024} kB')
