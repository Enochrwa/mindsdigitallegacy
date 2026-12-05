#!/usr/bin/env python3
"""
Renders the link-preview cards in frontend/public/og/ (1200 x 630, the size WhatsApp, LinkedIn, Facebook and X
all accept). Run it again when a course is added or renamed:

    pip install pillow
    python3 frontend/scripts/make-og-cards.py [--fonts DIR]

Fonts (Unbounded for headings, Onest for text; both SIL Open Font License) are fetched from the Google Fonts
repository on first run, or read from --fonts. Nothing from the network is used at runtime: the PNGs are
committed and served as static files.
"""
import argparse
import os
import sys
import textwrap
import urllib.request

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT = os.path.join(ROOT, "public", "og")
LOGO = os.path.join(ROOT, "src", "assets", "mdl-wordmark.png")
W, H = 1200, 630
NAVY = (14, 29, 77)        # --primary, oklch(0.25 0.085 264)
NAVY_2 = (24, 45, 110)
GOLD = (245, 176, 31)      # --accent, oklch(0.77 0.16 75)
WHITE = (255, 255, 255)
SOFT = (205, 214, 238)

BASE = "https://raw.githubusercontent.com/google/fonts/main/ofl"
FONT_FILES = {
    "Unbounded[wght].ttf": f"{BASE}/unbounded/Unbounded%5Bwght%5D.ttf",
    "Onest[wght].ttf": f"{BASE}/onest/Onest%5Bwght%5D.ttf",
}

# One card per launch course (slug -> title, one-line promise), plus the general and invitation cards.
CARDS = {
    "default": ("Free digital skills for Rwanda", "Practical courses, internships and real projects from Minds Digital Legacy."),
    "invite": ("A friend invited you to learn", "Create a free account and start with practical digital skills."),
    "course-introduction-to-computers": ("Introduction to Computers", "Learn how a computer works and use one with confidence. Free to start."),
    "course-internet-and-email": ("Internet and Email", "Search safely, set up email and write a professional message. Free to start."),
}


def fonts_dir(arg):
    d = arg or os.path.join(os.path.expanduser("~"), ".cache", "mdl-og-fonts")
    os.makedirs(d, exist_ok=True)
    for name, url in FONT_FILES.items():
        path = os.path.join(d, name)
        if not os.path.exists(path):
            print("fetching", name, file=sys.stderr)
            urllib.request.urlretrieve(url, path)
    return d


def font(d, family, size, weight):
    f = ImageFont.truetype(os.path.join(d, f"{family}[wght].ttf"), size)
    f.set_variation_by_axes([weight])
    return f


def wrap(draw, text, fnt, width):
    lines, line = [], ""
    for word in text.split():
        trial = f"{line} {word}".strip()
        if draw.textlength(trial, font=fnt) <= width:
            line = trial
        else:
            lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines


def pattern(draw):
    """The site's stepped tile motif, faint, on the right."""
    cell = 54
    for gx in range(0, 9):
        for gy in range(0, 8):
            x = W - 470 + gx * cell
            y = -20 + gy * cell
            strength = (gx / 8) * 0.9
            if (gx * 3 + gy * 5) % 4 == 0:
                col = tuple(int(NAVY[i] + (GOLD[i] - NAVY[i]) * 0.55 * strength) for i in range(3))
            else:
                col = tuple(int(NAVY[i] + (NAVY_2[i] - NAVY[i]) * (0.4 + strength * 0.6)) for i in range(3))
            draw.rounded_rectangle([x, y, x + cell - 8, y + cell - 8], radius=8, fill=col)


def render(name, title, sub, d):
    img = Image.new("RGB", (W, H), NAVY)
    draw = ImageDraw.Draw(img)
    pattern(draw)
    # fade the pattern into the text side
    fade = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fade)
    for x in range(0, 760):
        a = int(255 * max(0.0, 1 - x / 760) ** 1.2)
        fd.line([(x, 0), (x, H)], fill=NAVY + (a,))
    img.paste(fade, (0, 0), fade)
    draw = ImageDraw.Draw(img)

    draw.rectangle([72, 96, 72 + 84, 96 + 8], fill=GOLD)
    h = font(d, "Unbounded", 60, 650)
    lines = wrap(draw, title, h, 700)
    while len(lines) > 3 and h.size > 40:
        h = font(d, "Unbounded", h.size - 4, 650)
        lines = wrap(draw, title, h, 700)
    y = 140
    for line in lines:
        draw.text((72, y), line, font=h, fill=WHITE)
        y += int(h.size * 1.22)
    t = font(d, "Onest", 30, 420)
    y += 16
    for line in wrap(draw, sub, t, 640):
        draw.text((72, y), line, font=t, fill=SOFT)
        y += 44

    logo = Image.open(LOGO).convert("RGBA")
    lh = 62
    logo = logo.resize((int(logo.width * lh / logo.height), lh), Image.LANCZOS)
    pad = 16
    plate = Image.new("RGBA", (logo.width + pad * 2, lh + pad * 2), (255, 255, 255, 255))
    mask = Image.new("L", plate.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, *plate.size], radius=14, fill=255)
    plate.paste(logo, (pad, pad), logo)
    img.paste(plate, (72, H - 72 - plate.height), mask)
    nm = font(d, "Unbounded", 24, 560)
    draw.text((72 + plate.width + 22, H - 72 - plate.height + 8), "Minds Digital", font=nm, fill=WHITE)
    draw.text((72 + plate.width + 22, H - 72 - plate.height + 40), "Legacy", font=nm, fill=GOLD)

    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{name}.png")
    img.save(path, optimize=True)
    print(path, os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--fonts")
    a = ap.parse_args()
    fd = fonts_dir(a.fonts)
    for key, (title, sub) in CARDS.items():
        render(key, title, sub, fd)
