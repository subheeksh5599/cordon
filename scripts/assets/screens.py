"""Capture the real dashboard and put it into the landing's device artwork and social card.
Needs the built site served locally (python3 -m http.server -d dist 8812).
Usage: python3 scripts/assets/screens.py [--page /] [--base http://127.0.0.1:8812]"""
import argparse, pathlib, subprocess, tempfile
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[2]
IMAGES = ROOT / "site" / "static" / "images"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def shot(url, w, h, scale):
    """Capture `url` at a w x h CSS-pixel viewport. Headless Chrome won't make a window narrower than about
    500 px, so phone widths render inside an iframe of the exact size and the capture is cropped to it."""
    out = pathlib.Path(tempfile.gettempdir()) / f"shot-{w}x{h}@{scale}.png"
    target, win_w = url, w
    if w < 640:
        wrap = pathlib.Path(tempfile.gettempdir()) / f"wrap-{w}x{h}.html"
        wrap.write_text(f'<html><body style="margin:0;background:#020b19"><iframe src="{url}" width="{w}" height="{h}" '
                        f'style="border:0;display:block"></iframe></body></html>')
        target, win_w = f"file://{wrap}", 800
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--window-size={win_w},{h}",
                    f"--force-device-scale-factor={scale}", "--virtual-time-budget=20000", f"--screenshot={out}", target],
                   check=True, capture_output=True)
    im = Image.open(out).convert("RGBA")
    return im.crop((0, 0, round(w * scale), round(h * scale)))


def rounded(im, r):
    m = Image.new("L", im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, fill=255)
    out = im.copy()
    out.putalpha(m)
    return out


def paste_into(name, box, shot_img, radius):
    base = Image.open(IMAGES / name).convert("RGBA")
    x0, y0, x1, y1 = box
    s = shot_img.resize((x1 - x0, y1 - y0), Image.LANCZOS)
    base.alpha_composite(rounded(s, radius), (x0, y0))
    base.save(IMAGES / name, optimize=True)
    print("composited", name, box)


def full(name, shot_img):
    base = Image.open(IMAGES / name)
    s = shot_img.resize(base.size, Image.LANCZOS)
    s.save(IMAGES / name, optimize=True)
    print("replaced", name, base.size)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--page", default="/")
    ap.add_argument("--base", default="http://127.0.0.1:8812")
    a = ap.parse_args()
    url = f"{a.base}/app/#{a.page}"

    desk = shot(url, 1360, 840, 2)
    full("bnh1jc4bUXLlA25zPSSCyBHvc.png", desk)                       # flat dashboard (2720x1680)
    paste_into("aeflu28Zi6wfXoYgt9OwIFEInk.png", (156, 110, 750, 476), shot(url, 1300, 801, 1), 8)       # laptop window
    paste_into("j9jWLqatfwMMoFEuXYLQmoSZnZs.png", (150, 140, 1488, 1012), shot(url, 1338, 872, 1), 14)  # tablet window

    phone = shot(url, 402, 874, 2)
    full("GS6bAr5Nqr5wILZXp19y1EglI8.png", phone)                       # mobile screen (804x1748)
    full("TSSZT8Sujjw3HLmzKHdaoeZl78.png", shot(url, 393, 851, 2.6))     # mobile screen (1021x2212)
    paste_into("wW2umLwEzvTUUd99UzNWJAc.png", (686, 462, 1326, 1858), shot(url, 390, 851, 2), 92)       # phone in frame

    desk.save(pathlib.Path(tempfile.gettempdir()) / "cordon-desk.png")


if __name__ == "__main__":
    main()
