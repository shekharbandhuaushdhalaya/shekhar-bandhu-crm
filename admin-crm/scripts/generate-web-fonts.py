#!/usr/bin/env python3
"""Generate verified WOFF2 subsets for the web build; native continues using TTF."""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets" / "fonts"
OUTPUT = ROOT / "assets" / "fonts-web"
FONTS = (
    ("Inter_500.ttf", "Inter_500.woff2"),
    ("Inter_600.ttf", "Inter_600.woff2"),
    ("Inter_700.ttf", "Inter_700.woff2"),
    ("Manrope_500.ttf", "Manrope_500.woff2"),
    ("Manrope_600.ttf", "Manrope_600.woff2"),
    ("Manrope_700.ttf", "Manrope_700.woff2"),
    ("NotoSansDevanagari_Regular.ttf", "NotoSansDevanagari_Regular.woff2"),
    ("NotoSansDevanagari_Bold.ttf", "NotoSansDevanagari_Bold.woff2"),
)
UNICODE_RANGES = (
    (0x0020, 0x024F), (0x0300, 0x036F), (0x0900, 0x097F),
    (0x1CD0, 0x1CFF), (0x2000, 0x206F), (0x20A0, 0x20CF),
    (0x2100, 0x214F), (0x2190, 0x21FF), (0x2212, 0x22FF),
    (0xA8E0, 0xA8FF),
)
DEVANAGARI_RANGES = ((0x0900, 0x097F), (0x1CD0, 0x1CFF), (0xA8E0, 0xA8FF))
UNICODES = {cp for start, end in UNICODE_RANGES for cp in range(start, end + 1)}


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    source_total = 0
    output_total = 0
    report = []
    for source_name, output_name in FONTS:
        source_path = SOURCE / source_name
        output_path = OUTPUT / output_name
        if not source_path.is_file():
            raise FileNotFoundError(f"Required source font missing: {source_path}")
        original = TTFont(source_path)
        original_cmap = original.getBestCmap() or {}
        expected = set(original_cmap).intersection(UNICODES)
        devanagari = {
            cp for cp in expected
            if any(start <= cp <= end for start, end in DEVANAGARI_RANGES)
        }
        options = subset.Options()
        options.layout_features = ["*"]
        options.hinting = True
        options.recalc_timestamp = False
        subsetter = subset.Subsetter(options=options)
        subsetter.populate(unicodes=UNICODES)
        subsetter.subset(original)
        original.flavor = "woff2"
        original.save(output_path)

        result = TTFont(output_path)
        output_cmap = result.getBestCmap() or {}
        missing = expected.difference(output_cmap)
        if missing:
            raise RuntimeError(f"{output_name} lost {len(missing)} source glyph mappings")
        if source_name.startswith("NotoSansDevanagari") and (not devanagari or devanagari.difference(output_cmap)):
            raise RuntimeError(f"{output_name} failed the Devanagari glyph coverage check")

        source_size = source_path.stat().st_size
        output_size = output_path.stat().st_size
        source_total += source_size
        output_total += output_size
        report.append((source_name, source_size, output_name, output_size))
        result.close()
        original.close()

    for source_name, source_size, output_name, output_size in report:
        print(f"{source_name}: {source_size:,} -> {output_name}: {output_size:,} bytes")
    saved = source_total - output_total
    print(
        f"FONT_SUBSET_METRICS source_ttf={source_total}B "
        f"web_woff2={output_total}B saved={saved}B "
        f"reduction={(saved / source_total * 100):.1f}%"
    )


if __name__ == "__main__":
    main()
