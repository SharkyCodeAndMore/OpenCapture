"""Draws the OpenCapture icon: black rounded square, white viewfinder corners and a record dot.
Same family as OpenClips and OpenRack: white shapes on a black tile.

Usage: py tools/make-icon.py   (needs Pillow)
Creates build/icon.png (1024), build/icon.ico (Windows), src/assets/icon.png and icon.ico (window)
and build/icon-discord.png (full square for the Discord portal).
"""
import os
from PIL import Image, ImageDraw

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 4096  # drawn large and scaled down so the edges stay smooth
BLACK, WHITE = (11, 11, 12, 255), (255, 255, 255, 255)


def draw(size, full=False):
    small = size <= 24  # thicker strokes so the shapes survive at small sizes
    img = Image.new('RGBA', (S, S), BLACK if full else (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if not full:
        m = 0 if small else round(S * 0.03125)
        d.rounded_rectangle((m, m, S - m, S - m), radius=round(S * 0.207), fill=BLACK)

    # Viewfinder corners (four "L" shapes with rounded ends).
    inset, arm, w = round(S * 0.23), round(S * 0.15), round(S * (0.1 if small else 0.072))
    a, b = inset, S - inset
    r = w // 2
    for cx, cy, dx, dy in ((a, a, 1, 1), (b, a, -1, 1), (a, b, 1, -1), (b, b, -1, -1)):
        hx = sorted((cx, cx + dx * arm)); vy = sorted((cy, cy + dy * arm))
        d.rectangle((hx[0], cy - r, hx[1], cy + r), fill=WHITE)
        d.rectangle((cx - r, vy[0], cx + r, vy[1]), fill=WHITE)
        for px, py in ((cx, cy), (cx + dx * arm, cy), (cx, cy + dy * arm)):
            d.ellipse((px - r, py - r, px + r, py + r), fill=WHITE)

    # Record dot in the middle.
    c, rr = S // 2, round(S * 0.145)
    d.ellipse((c - rr, c - rr, c + rr, c + rr), fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


os.makedirs(os.path.join(root, 'build'), exist_ok=True)
draw(1024).save(os.path.join(root, 'build', 'icon.png'))
draw(256).save(os.path.join(root, 'src', 'assets', 'icon.png'))
sizes = [16, 20, 24, 32, 48, 64, 128, 256]
imgs = [draw(n) for n in sizes]
for ico in (os.path.join(root, 'build', 'icon.ico'), os.path.join(root, 'src', 'assets', 'icon.ico')):
    imgs[-1].save(ico, sizes=[(n, n) for n in sizes], append_images=imgs[:-1])
# For Discord: full square, Discord rounds the corners.
draw(1024, full=True).convert('RGB').save(os.path.join(root, 'build', 'icon-discord.png'))
print('done')
