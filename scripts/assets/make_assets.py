"""Render Cordon's landing artwork with headless Chrome. Each asset is HTML/SVG drawn here, written over the
file name the landing already references, at the original pixel size, so layout never moves.
Usage: python3 scripts/assets/make_assets.py            (writes into site/static/images)
       python3 scripts/assets/make_assets.py --only coins"""
import argparse, pathlib, subprocess, tempfile, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
IMAGES = ROOT / "site" / "static" / "images"
FONTS = ROOT / "site" / "static" / "assets"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

FONT_CSS = f"""
@font-face {{ font-family: Jokker; src: url("file://{FONTS}/titenLuGocWoKtfsJtx6dXLuioM.woff2"); font-weight: 600; }}
@font-face {{ font-family: Jokker; src: url("file://{FONTS}/MIJfOnqlX0RU6hcUu7Aq1Lh6rI.woff2"); font-weight: 500; }}
@font-face {{ font-family: Matter; src: url("file://{FONTS}/3121Tsk68mHZwJJf1twQpB418.woff2"); font-weight: 400; }}
@font-face {{ font-family: Matter; src: url("file://{FONTS}/zhl7xb7lRo26db3SQvE84y4ccA0.woff2"); font-weight: 500; }}
html, body {{ margin: 0; padding: 0; background: transparent; }}
"""

# The mark: two posts and a rope, knocked out of a rounded tile. 32-unit grid.
MARK_CUTOUTS = """
  <rect x="7.2" y="11" width="3.2" height="12.4" rx="1.6" fill="#000"/>
  <rect x="21.6" y="11" width="3.2" height="12.4" rx="1.6" fill="#000"/>
  <circle cx="8.8" cy="9.6" r="2.3" fill="#000"/>
  <circle cx="23.2" cy="9.6" r="2.3" fill="#000"/>
  <path d="M 10 13.6 Q 16 21 22 13.6" fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="5.6" y="22.2" width="6.4" height="2.4" rx="1.2" fill="#000"/>
  <rect x="20" y="22.2" width="6.4" height="2.4" rx="1.2" fill="#000"/>
"""


def tile_svg(size, tile, mark, page_bg="transparent", inset=0, radius=10):
    """Rounded tile in `tile` colour with the mark drawn in `mark` colour (the cut-outs of the brand path)."""
    import sys
    sys.path.insert(0, str(pathlib.Path(__file__).parent))
    from brand_marks import MARK
    cut = MARK.split("Z", 1)[1]  # everything after the tile outline
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 32 32">
  <rect x="-1" y="-1" width="34" height="34" fill="{page_bg}"/>
  <rect width="32" height="32" rx="{radius}" fill="{tile}"/>
  <path d="{cut}" fill="{mark}"/>
</svg>"""


def _unused_tile_svg(size, tile, mark, page_bg="transparent", inset=0, radius=10):
    s = 32 / (size - 2 * inset) * size
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="{-inset*32/(size-2*inset)} {-inset*32/(size-2*inset)} {s} {s}">
  <rect x="-100" y="-100" width="400" height="400" fill="{page_bg}"/>
  <defs><mask id="m"><rect width="32" height="32" rx="{radius}" fill="#fff"/>{MARK_CUTOUTS}</mask></defs>
  <rect width="32" height="32" rx="{radius}" fill="{tile}"/>
  <g mask="url(#m)"><rect width="32" height="32" rx="{radius}" fill="{tile}"/></g>
  <g>{MARK_CUTOUTS.replace('#000', mark)}</g>
</svg>"""


def page(body, w, h, extra_css=""):
    return f"<!doctype html><html><head><meta charset=utf-8><style>{FONT_CSS} body{{width:{w}px;height:{h}px;overflow:hidden}} {extra_css}</style></head><body>{body}</body></html>"


def render(html, w, h, out, scale=1):
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as f:
        f.write(html)
        path = f.name
    tmp = pathlib.Path(tempfile.gettempdir()) / f"render-{out.stem}.png"
    subprocess.run(
        [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
         f"--force-device-scale-factor={scale}", f"--window-size={w},{h}", "--virtual-time-budget=3000",
         f"--screenshot={tmp}", f"file://{path}"],
        check=True, capture_output=True,
    )
    from PIL import Image
    im = Image.open(tmp).convert("RGBA")
    if im.size != (w * scale, h * scale):
        im = im.crop((0, 0, w * scale, h * scale))
    im.save(out, optimize=True)
    print("wrote", out.name, im.size)


# ------------------------------------------------------------------------------------------- logos

def logos():
    # 180 px app icon: white page, blue tile, white mark.
    render(page(tile_svg(180, "#1c6cff", "#ffffff", page_bg="#ffffff", inset=0, radius=9), 180, 180), 180, 180, IMAGES / "Ee1b14M1PJ0JDxNUK6Dz8dnBgQ.png")
    # 64 px favicons: light and dark.
    render(page(tile_svg(64, "#ffffff", "#7f7f7f", radius=9), 64, 64), 64, 64, IMAGES / "JuhL8Gb94fhXFg5KZFra0EA64o.png")
    render(page(tile_svg(64, "#000814", "#8a8f98", radius=9), 64, 64), 64, 64, IMAGES / "m93QAHWDlItFE6RTq2HObn20xs.png")


def mark3d():
    """Glossy 3D posts and rope, for the tag-pill cloud (427 px, transparent)."""
    svg = """<svg xmlns="http://www.w3.org/2000/svg" width="427" height="427" viewBox="0 0 427 427">
  <defs>
    <linearGradient id="post" x1="0" x2="1"><stop offset="0" stop-color="#0b3fb0"/><stop offset=".35" stop-color="#3b8bff"/><stop offset=".6" stop-color="#1c6cff"/><stop offset="1" stop-color="#0a2f8a"/></linearGradient>
    <linearGradient id="base" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3b8bff"/><stop offset="1" stop-color="#0a2f8a"/></linearGradient>
    <linearGradient id="rope" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffb37a"/><stop offset=".5" stop-color="#ff6a2b"/><stop offset="1" stop-color="#c2410c"/></linearGradient>
    <radialGradient id="ball" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ffe7a3"/><stop offset=".45" stop-color="#ffc533"/><stop offset="1" stop-color="#d48806"/></radialGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#000" flood-opacity=".35"/></filter>
  </defs>
  <g filter="url(#sh)">
    <path d="M 140 178 Q 213 300 287 178" fill="none" stroke="url(#rope)" stroke-width="30" stroke-linecap="round"/>
    <path d="M 143 174 Q 213 287 284 174" fill="none" stroke="#ffd2b0" stroke-opacity=".55" stroke-width="7" stroke-linecap="round"/>
    <rect x="95" y="118" width="52" height="230" rx="26" fill="url(#post)"/>
    <rect x="280" y="118" width="52" height="230" rx="26" fill="url(#post)"/>
    <rect x="105" y="128" width="12" height="200" rx="6" fill="#ffffff" opacity=".35"/>
    <rect x="290" y="128" width="12" height="200" rx="6" fill="#ffffff" opacity=".35"/>
    <rect x="70" y="330" width="102" height="34" rx="17" fill="url(#base)"/>
    <rect x="255" y="330" width="102" height="34" rx="17" fill="url(#base)"/>
    <circle cx="121" cy="104" r="26" fill="url(#ball)"/>
    <circle cx="306" cy="104" r="26" fill="url(#ball)"/>
  </g>
</svg>"""
    render(page(svg, 427, 427), 427, 427, IMAGES / "7JNsSt1aONzipSjlFmivhpQgVrQ.png")


# ------------------------------------------------------------------------------------------- coins

def coin_svg(w, h, face_a, face_b, rim_a, rim_b, glyph):
    r = min(w, h * 0.92) * 0.44
    cx, cy = w / 2, h / 2 - r * 0.06
    t = r * 0.13  # edge thickness
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
  <defs>
    <radialGradient id="face" cx=".35" cy=".28" r=".85"><stop offset="0" stop-color="{face_a}"/><stop offset="1" stop-color="{face_b}"/></radialGradient>
    <linearGradient id="edge" x1="0" x2="1"><stop offset="0" stop-color="{rim_b}"/><stop offset=".5" stop-color="{rim_a}"/><stop offset="1" stop-color="{rim_b}"/></linearGradient>
    <radialGradient id="inner" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="{face_a}"/><stop offset="1" stop-color="{face_b}"/></radialGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="{r*0.08}" stdDeviation="{r*0.08}" flood-color="#000" flood-opacity=".35"/></filter>
  </defs>
  <g filter="url(#sh)">
    <circle cx="{cx}" cy="{cy + t}" r="{r}" fill="url(#edge)"/>
    <circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#face)"/>
    <circle cx="{cx}" cy="{cy}" r="{r*0.8}" fill="none" stroke="{rim_a}" stroke-opacity=".55" stroke-width="{r*0.05}"/>
    <ellipse cx="{cx - r*0.25}" cy="{cy - r*0.45}" rx="{r*0.42}" ry="{r*0.18}" fill="#fff" opacity=".22" transform="rotate(-25 {cx - r*0.25} {cy - r*0.45})"/>
    {glyph(cx, cy, r)}
  </g>
</svg>"""


def usdt_glyph(cx, cy, r):
    s = r / 100
    return f"""<g fill="#ffffff" transform="translate({cx} {cy}) scale({s})">
    <rect x="-46" y="-52" width="92" height="20" rx="6"/>
    <rect x="-11" y="-52" width="22" height="104" rx="6"/>
    <ellipse cx="0" cy="-6" rx="54" ry="15" fill="none" stroke="#ffffff" stroke-width="9"/>
  </g>"""


def eth_glyph(cx, cy, r):
    s = r / 100
    return f"""<g transform="translate({cx} {cy}) scale({s})">
    <path d="M 0 -70 L 42 2 L 0 26 L -42 2 Z" fill="#ffffff"/>
    <path d="M 0 -70 L 0 26 L -42 2 Z" fill="#dfe6f3"/>
    <path d="M 0 36 L 42 12 L 0 72 L -42 12 Z" fill="#ffffff"/>
    <path d="M 0 36 L 0 72 L -42 12 Z" fill="#dfe6f3"/>
  </g>"""


def coins():
    render(page(coin_svg(703, 710, "#5fd3a8", "#1a8a63", "#8fe6c6", "#0f5e43", usdt_glyph), 703, 710), 703, 710, IMAGES / "70jJcFOLbmKf3pzUzKzLnv0NFM.png")
    render(page(coin_svg(576, 637, "#9aa6ba", "#4b5568", "#d2d9e4", "#2e3646", eth_glyph), 576, 637), 576, 637, IMAGES / "E1DGjGYexi6aWoH8FPfNFfFNzc.png")


# ------------------------------------------------------------------------------------------- minute waffle

def waffle():
    """One square per minute from the first sign of the drain (20:16 UTC) to the last manual freeze (23:04)."""
    first, borrow, first_freeze, last = 0, 42, 86, 168  # minutes after 20:16
    cells = []
    for i in range(last):
        if i < first_freeze:
            cls = "open"
        else:
            cls = "freezing"
        if i == borrow:
            cls += " borrow"
        cells.append(f'<div class="c {cls}"></div>')
    body = f"""
<div class="card">
  <div class="t">168 minutes</div>
  <div class="s">from the first sign of the drain to the last manual freeze, one square per minute</div>
  <div class="grid">{''.join(cells)}</div>
  <div class="legend">
    <span><i class="open"></i>all open, 20:16 to 21:42</span>
    <span><i class="freezing"></i>freezing by hand, 21:42 to 23:04</span>
    <span><i class="open borrow"></i>the $44.6M borrow, 20:58</span>
  </div>
</div>"""
    css = """
.card{width:2223px;height:1545px;box-sizing:border-box;padding:250px 156px 0;background:radial-gradient(1200px 700px at 25% 0%,#0d2a5c 0%,#05132b 55%,#020b19 100%);font-family:Matter;color:#fff}
.t{font-family:Jokker;font-weight:600;font-size:118px;letter-spacing:-2px;line-height:1}
.s{margin-top:56px;font-size:46px;color:#8ea3c2}
.grid{margin-top:84px;display:grid;grid-template-columns:repeat(28,1fr);gap:12px;width:1910px}
.c{height:52px;border-radius:9px}
.open{background:#ff4a3d}
.freezing{background:#f5a524}
.borrow{outline:7px solid #ffffff;outline-offset:-7px}
.legend{margin-top:72px;display:flex;gap:72px;font-size:40px;color:#c9d4e6;white-space:nowrap}
.legend i{display:inline-block;width:34px;height:34px;border-radius:7px;margin-right:18px;vertical-align:-5px}
"""
    render(page(body, 2223, 1545, css), 2223, 1545, IMAGES / "ox9FAZp19EOu47uF8a5iKOsA.png")


def og():
    """Social card (1200x630): headline, mark and a capture of the real dashboard (from screens.py)."""
    import sys
    sys.path.insert(0, str(pathlib.Path(__file__).parent))
    from brand_marks import MARK, wordmark
    word, _ = wordmark()
    desk = pathlib.Path(tempfile.gettempdir()) / "cordon-desk.png"
    body = f"""
<div class="og">
  <div class="brand"><svg width="44" height="44" viewBox="0 0 32 32"><path fill="#fff" fill-rule="evenodd" d="{MARK}"/></svg>
  <svg width="130" height="29" viewBox="0 0 143 32"><path fill="#fff" transform="translate(0 7.6)" d="{word}"/></svg></div>
  <h1>Drained on one chain,<br>frozen on all.</h1>
  <p>When an exchange hot wallet is drained, lending markets on every chain freeze in seconds.</p>
  <img src="file://{desk}">
</div>"""
    css = """
.og{position:relative;width:1200px;height:630px;overflow:hidden;background:radial-gradient(900px 500px at 20% 0%,#0d2a5c 0%,#05132b 55%,#020b19 100%);font-family:Matter;color:#fff}
.brand{position:absolute;left:64px;top:56px;display:flex;align-items:center;gap:14px}
h1{position:absolute;left:64px;top:150px;margin:0;font-family:Jokker;font-weight:600;font-size:52px;line-height:1.08;letter-spacing:-1px;width:600px}
p{position:absolute;left:64px;top:300px;margin:0;font-size:24px;line-height:1.35;color:#9fb2cf;width:470px}
img{position:absolute;left:680px;top:90px;width:820px;border-radius:14px;border:1px solid #1f3355;box-shadow:0 30px 80px rgba(0,0,0,.5)}
"""
    render(page(body, 1200, 630, css), 1200, 630, IMAGES / "6R8aNZPKF0dsZXvptpAfjjpWzk.png")


JOBS = {"logos": logos, "mark3d": mark3d, "coins": coins, "waffle": waffle, "og": og}

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=list(JOBS))
    a = ap.parse_args()
    for k, f in JOBS.items():
        if a.only in (None, k):
            f()
