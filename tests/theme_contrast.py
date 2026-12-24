"""Contrast of the "Hot gas path" palette (docs/UI_THEME.json), WCAG 2 relative luminance.

Text pairs used in the page need 4.5:1. Plot lines and marks need 3:1 (non-text contrast).
Run as a script to print the table, or with pytest.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PALETTE = json.loads((ROOT / 'docs/UI_THEME.json').read_text(encoding='utf-8'))

# (text token, background token) pairs that the page draws.
TEXT_PAIRS = [(t, b) for b in ('bg', 'panel') for t in ('ink', 'muted', 'accent', 'signal', 'ok', 'warn', 'error', 'subtext')]
TEXT_PAIRS += [('ink', 'chrome'), ('muted', 'chrome'), ('signal', 'chrome'), ('error', 'chrome'), ('ink', 'hover'),
               ('ink', 'soft'), ('muted', 'soft'), ('accent', 'soft'), ('ink', 'warn-bg'), ('ink', 'plot'), ('muted', 'plot'),
               ('primary-ink', 'accent'), ('on-strong', 'signal'), ('on-strong', 'error')]
SPLASH_PAIRS = [('ink', 'ground'), ('muted', 'ground'), ('accent', 'ground')]


def luminance(hex_colour):
    c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a, b):
    lo, hi = sorted([luminance(a), luminance(b)])
    return (hi + 0.05) / (lo + 0.05)


def rows():
    out = []
    for mode, s in PALETTE['schemes'].items():
        for t, b in TEXT_PAIRS:
            out.append((mode, 'text', t, b, ratio(s[t], s[b]), 4.5))
        for i, c in enumerate(PALETTE['series'][mode]):
            out.append((mode, 'line', 's%d' % (i + 1), 'plot', ratio(c, s['plot']), 3.0))
    sp = PALETTE['splash']
    for t, b in SPLASH_PAIRS:
        out.append(('splash', 'text', t, b, ratio(sp[t], sp[b]), 4.5))
    return out


def test_contrast():
    bad = [r for r in rows() if r[4] < r[5]]
    assert not bad, bad


def test_series_distinct():
    # Neighbouring series must not be the same colour in either theme.
    for mode, series in PALETTE['series'].items():
        assert len(set(series)) == len(series), mode


if __name__ == '__main__':
    low = None
    for mode, kind, t, b, r, need in rows():
        print('%-6s %-4s %-12s on %-8s %5.2f %s' % (mode, kind, t, b, r, 'ok' if r >= need else 'FAIL < %.1f' % need))
        if kind == 'text':
            low = r if low is None else min(low, r)
    test_contrast()
    test_series_distinct()
    test_no_third_party_source()
    print('PASS lowest text ratio %.2f' % low)
