"""Dibuja el ícono de OpenCapture: cuadro rojo redondeado, esquinas de visor y punto de grabación.

Uso: py tools/make-icon.py   (requiere Pillow)
Genera build/icon.png (1024), build/icon.ico (Windows), src/assets/icon.png (ventana)
y build/icon-discord.png (cuadrado completo para el portal de Discord).
"""
import os
from PIL import Image, ImageDraw

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 4096  # se dibuja grande y se reduce para que los bordes queden suaves
TOP, BOTTOM = (255, 84, 98), (196, 24, 48)


def draw(full=False):
    # Fondo: degradado vertical recortado en un cuadro con esquinas redondeadas.
    grad = Image.new('RGB', (1, S))
    for y in range(S):
        t = y / (S - 1)
        grad.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))
    grad = grad.resize((S, S))
    mask = Image.new('L', (S, S), 0)
    m = 0 if full else round(S * 0.04)
    ImageDraw.Draw(mask).rounded_rectangle((m, m, S - m, S - m), radius=0 if full else round(S * 0.22), fill=255)
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    img.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(img)
    white = (255, 255, 255, 255)

    # Esquinas de visor (cuatro "L" con puntas redondeadas).
    inset, arm, w = round(S * 0.25), round(S * 0.15), round(S * 0.055)
    a, b = inset, S - inset
    r = w // 2
    for cx, cy, dx, dy in ((a, a, 1, 1), (b, a, -1, 1), (a, b, 1, -1), (b, b, -1, -1)):
        hx = sorted((cx, cx + dx * arm)); vy = sorted((cy, cy + dy * arm))
        d.rectangle((hx[0], cy - r, hx[1], cy + r), fill=white)
        d.rectangle((cx - r, vy[0], cx + r, vy[1]), fill=white)
        for px, py in ((cx, cy), (cx + dx * arm, cy), (cx, cy + dy * arm)):
            d.ellipse((px - r, py - r, px + r, py + r), fill=white)

    # Punto de grabación al centro.
    c, rr = S // 2, round(S * 0.12)
    d.ellipse((c - rr, c - rr, c + rr, c + rr), fill=white)
    return img


img = draw()
os.makedirs(os.path.join(root, 'build'), exist_ok=True)
big = img.resize((1024, 1024), Image.LANCZOS)
big.save(os.path.join(root, 'build', 'icon.png'))
img.resize((256, 256), Image.LANCZOS).save(os.path.join(root, 'src', 'assets', 'icon.png'))
for ico in (os.path.join(root, 'build', 'icon.ico'), os.path.join(root, 'src', 'assets', 'icon.ico')):
    big.save(ico, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
# Para Discord: cuadrado completo, Discord le redondea las esquinas.
draw(full=True).resize((1024, 1024), Image.LANCZOS).convert('RGB').save(os.path.join(root, 'build', 'icon-discord.png'))
print('listo')
