"""Swap the landing's inline brand marks (the icon mask and the wordmark mask) for Cordon's.
Both live as CSS mask data-URIs in index.html and as SVG strings in the page modules.
Usage: python3 scripts/assets/brand_marks.py <old mark path d> (reads/writes site/)"""
import pathlib, re, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = pathlib.Path(__file__).resolve().parents[2]
SITE = ROOT / "site"
FONT = SITE / "static" / "assets" / "zhl7xb7lRo26db3SQvE84y4ccA0.woff2"  # Matter Medium

# Cordon's mark on the 32-unit grid as ONE path: the tile runs clockwise and every cut-out counter-clockwise,
# and cut-outs touch but never overlap, so it renders the same under nonzero and even-odd fill rules.
def circle(cx, cy, r):
    return f"M {cx + r} {cy} A {r} {r} 0 0 0 {cx - r} {cy} A {r} {r} 0 0 0 {cx + r} {cy} Z"

def pill(x0, x1, y0, y1):
    r = (y1 - y0) / 2
    return f"M {x0 + r} {y0} A {r} {r} 0 0 0 {x0 + r} {y1} L {x1 - r} {y1} A {r} {r} 0 0 0 {x1 - r} {y0} Z"

TILE = ("M 21.76 0 C 25.344 0 27.137 0 28.506 0.697 C 29.71 1.311 30.689 2.29 31.303 3.494 C 32 4.863 32 6.656 32 10.24 "
        "L 32 21.76 C 32 25.344 32 27.137 31.303 28.506 C 30.689 29.71 29.71 30.689 28.506 31.303 C 27.137 32 25.344 32 21.76 32 "
        "L 10.24 32 C 6.656 32 4.863 32 3.494 31.303 C 2.29 30.689 1.311 29.71 0.697 28.506 C 0 27.137 0 25.344 0 21.76 "
        "L 0 10.24 C 0 6.656 0 4.863 0.697 3.494 C 1.311 2.29 2.29 1.311 3.494 0.697 C 4.863 0 6.656 0 10.24 0 Z")
MARK = " ".join([
    TILE,
    "M 7.2 11 L 7.2 22.2 L 10.4 22.2 L 10.4 11 Z",
    "M 21.6 11 L 21.6 22.2 L 24.8 22.2 L 24.8 11 Z",
    circle(8.8, 8.3, 2.2),
    circle(23.2, 8.3, 2.2),
    "M 10.4 12.6 L 10.4 14.8 Q 16 22.2 21.6 14.8 L 21.6 12.6 Q 16 19.8 10.4 12.6 Z",
    pill(5.6, 12, 22.2, 24.6),
    pill(20, 26.4, 22.2, 24.6),
])


def _glyph_shapes():
    """The mark's cut-outs as plain filled shapes (for places that draw the glyph without its tile)."""
    return [
        ("rect", 7.2, 11, 10.4, 22.2), ("rect", 21.6, 11, 24.8, 22.2),
        ("circle", 8.8, 8.3, 2.2), ("circle", 23.2, 8.3, 2.2),
        ("rope",), ("pill", 5.6, 12, 22.2, 24.6), ("pill", 20, 26.4, 22.2, 24.6),
    ]

GLYPH_BOX = (5.6, 6.1, 26.4, 24.6)  # x0, y0, x1, y1 of the cut-outs on the 32 grid


def glyph(box):
    """Cordon's glyph fitted into `box` (x0, y0, x1, y1): uniform scale, centred, up to 20% wider than the box."""
    gx0, gy0, gx1, gy1 = GLYPH_BOX
    x0, y0, x1, y1 = box
    k = min((y1 - y0) / (gy1 - gy0), 1.2 * (x1 - x0) / (gx1 - gx0))
    ox = (x0 + x1) / 2 - k * (gx0 + gx1) / 2
    oy = (y0 + y1) / 2 - k * (gy0 + gy1) / 2
    f = lambda v: f"{v:.3f}".rstrip("0").rstrip(".")
    X = lambda x: f(ox + k * x)
    Y = lambda y: f(oy + k * y)
    out = []
    for sh in _glyph_shapes():
        if sh[0] == "rect":
            _, a, b, c, d = sh
            out.append(f"M {X(a)} {Y(b)} L {X(c)} {Y(b)} L {X(c)} {Y(d)} L {X(a)} {Y(d)} Z")
        elif sh[0] == "circle":
            _, cx, cy, r = sh
            out.append(f"M {X(cx + r)} {Y(cy)} A {f(k*r)} {f(k*r)} 0 0 1 {X(cx - r)} {Y(cy)} A {f(k*r)} {f(k*r)} 0 0 1 {X(cx + r)} {Y(cy)} Z")
        elif sh[0] == "rope":
            out.append(f"M {X(10.4)} {Y(12.6)} Q {X(16)} {Y(19.8)} {X(21.6)} {Y(12.6)} L {X(21.6)} {Y(14.8)} Q {X(16)} {Y(22.2)} {X(10.4)} {Y(14.8)} Z")
        elif sh[0] == "pill":
            _, a, c, b, d = sh
            r = (d - b) / 2
            out.append(f"M {X(a + r)} {Y(b)} L {X(c - r)} {Y(b)} A {f(k*r)} {f(k*r)} 0 0 1 {X(c - r)} {Y(d)} L {X(a + r)} {Y(d)} A {f(k*r)} {f(k*r)} 0 0 1 {X(a + r)} {Y(b)} Z")
    return " ".join(out)


_U_GLYPH = re.compile(r"M (-?[\d.]+) (-?[\d.]+) L [^MZ]*?C [^MZ]*Z M (-?[\d.]+) (-?[\d.]+) A (-?[\d.]+) [\d.]+ 0 0 0 (-?[\d.]+) (-?[\d.]+) A [\d.]+ [\d.]+ 0 0 0 -?[\d.]+ -?[\d.]+ Z")


def swap_u_glyphs(text):
    """Replace every tile-less copy of the old glyph (a U with a dot above it) with Cordon's, in the same box."""
    def repl(m):
        nums = [float(x) for x in re.findall(r"-?\d+\.?\d*", m.group(0))]
        x0 = float(m.group(1))
        r = float(m.group(5))
        dot_cy = float(m.group(4))
        xs = [nums[i] for i in range(0, len(nums) - 16, 2)]
        ys = [nums[i] for i in range(1, len(nums) - 16, 2)]
        box = (min(xs + [x0]), dot_cy - r, max(xs), max(ys))
        return glyph(box)
    return _U_GLYPH.subn(repl, text)


def wordmark(text="Cordon", cap=15.68, x0=0.9):
    """Text outlines in y-down units, cap height `cap`, baseline at y = cap + top offset of the old mark."""
    f = TTFont(str(FONT))
    gs = f.getGlyphSet()
    cmap = f.getBestCmap()
    upm = f["head"].unitsPerEm
    capH = getattr(f["OS/2"], "sCapHeight", 0) or 700
    s = cap / capH
    base = 0.86 + cap  # old C top was at ~0.86
    pen = SVGPathPen(gs)
    x = 0.0
    hmtx = f["hmtx"]
    for ch in text:
        g = cmap[ord(ch)]
        tp = TransformPen(pen, (s, 0, 0, -s, x0 + x * s, base))
        gs[g].draw(tp)
        x += hmtx[g][0]
    width = x0 + x * s
    return pen.getCommands(), width


def main():
    old_mark = ("M 21.76 0 C 25.344 0 27.137 0 28.506 0.697 C 29.71 1.311 30.689 2.29 31.303 3.494 C 32 4.863 32 6.656 32 10.24 L 32 21.76 C 32 25.344 32 27.137 31.303 28.506 C 30.689 29.71 29.71 30.689 28.506 31.303 C 27.137 32 25.344 32 21.76 32 L 10.24 32 C 6.656 32 4.863 32 3.494 31.303 C 2.29 30.689 1.311 29.71 0.697 28.506 C 0 27.137 0 25.344 0 21.76 L 0 10.24 C 0 6.656 0 4.863 0.697 3.494 C 1.311 2.29 2.29 1.311 3.494 0.697 C 4.863 0 6.656 0 10.24 0 Z M 8 14 L 8 19 C 8 23.4 11.6 26 16 26 C 20.4 26 24 23.4 24 19 L 24 14 L 20.8 14 L 20.8 19 C 20.8 21.6 18.6 22.8 16 22.8 C 13.4 22.8 11.2 21.6 11.2 19 L 11.2 14 Z M 18.5 9 A 2.5 2.5 0 0 0 13.5 9 A 2.5 2.5 0 0 0 18.5 9 Z")
    word, _ = wordmark()
    html = SITE / "index.html"
    t = html.read_text()
    # the old wordmark path: first d inside the .framer-Rivdi mask
    i = t.find(".framer-Rivdi{")
    m = re.search(r'd=\\"(M8\.664[^\\]+)\\"', t[i:]) if i >= 0 else None
    old_word = m.group(1) if m else None
    files = [html] + list((SITE / "static" / "sites").rglob("*.mjs"))
    for f in files:
        s = f.read_text()
        n = s.replace(old_mark, MARK)
        if old_word:
            n = n.replace(old_word, word)
        n, k = swap_u_glyphs(n)
        if k:
            print("glyphs ->", f.name, k)
        if n != s:
            f.write_text(n)
            print("marks ->", f.name, s.count(old_mark), s.count(old_word) if old_word else 0)


if __name__ == "__main__":
    main()
