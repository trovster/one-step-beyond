"""Makes the logo and the icons in public/assets/ui/ from brand/. Needs Pillow: python3 scripts/brand.py"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/assets/ui'
missing = [f for f in ('brand/logo.png', 'brand/icon.png') if not (ROOT / f).exists()]
if missing:
    raise SystemExit(f'Add {" and ".join(missing)} first. See docs/artwork.md.')
OUT.mkdir(parents=True, exist_ok=True)

logo = Image.open(ROOT / 'brand/logo.png').convert('RGBA')
logo = logo.crop(logo.getchannel('A').getbbox())  # trimmed, so that it sits dead centre
height = round(1200 * logo.height / logo.width)
logo.resize((1200, height), Image.LANCZOS).save(OUT / 'logo.webp', quality=88, method=6)
print(f'logo.webp is 1200 x {height}: use that width and height on both logo <img> tags in index.html')

# Square, full-bleed and opaque: iOS and Android cut their own corners.
icon = Image.open(ROOT / 'brand/icon.png')
if icon.width != icon.height or icon.convert('RGBA').getchannel('A').getextrema()[0] < 255:
    raise SystemExit('brand/icon.png has to be square, with no transparency.')
for name, size in (('favicon-32', 32), ('apple-touch-icon', 180), ('icon-192', 192), ('icon-512', 512)):
    icon.convert('RGB').resize((size, size), Image.LANCZOS).save(OUT / f'{name}.png', optimize=True)
