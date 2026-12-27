"""Makes the logo and the icons in public/assets/ui/ from brand/. Needs Pillow: python3 scripts/brand.py"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BRAND = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'brand'  # or a folder of drafts
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'public/assets/ui'
NIGHT, GOLD = '#170a3c', '#ffd27a'
OUT.mkdir(parents=True, exist_ok=True)

# The logo: the lettering, the tagline under it, and a dark edge round both, so that it reads on any picture.
art = Image.open(BRAND / 'lettering.webp').convert('RGBA')
art = art.resize((2600, round(2600 * art.height / art.width)), Image.LANCZOS)
box = art.getchannel('A').getbbox()
flat = Image.new('RGBA', (2600, 3000))
flat.paste(art, (0, 100))
font = ImageFont.truetype(ROOT / 'node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff2', 146)
ImageDraw.Draw(flat).text(((box[0] + box[2]) / 2, box[3] + 100 + 60), 'Every spring has its own rhythm.', GOLD, font, 'ma')
edge = flat.getchannel('A').filter(ImageFilter.GaussianBlur(17)).point(lambda v: max(0, min(255, (v - 8) * 28)))
logo = Image.new('RGBA', flat.size, NIGHT)
logo.putalpha(edge)
logo.alpha_composite(flat)
logo = logo.crop(logo.getchannel('A').getbbox())  # trimmed, so that it sits dead centre
height = round(1200 * logo.height / logo.width)
logo.resize((1200, height), Image.LANCZOS).save(OUT / 'logo.webp', quality=88, method=6)
print(f'logo.webp is 1200 x {height}: use that width and height on both logo <img> tags in index.html')

# Square, full-bleed and opaque: iOS and Android cut their own corners.
icon = Image.open(BRAND / 'icon.png')
if icon.width != icon.height or icon.convert('RGBA').getchannel('A').getextrema()[0] < 255:
    raise SystemExit('brand/icon.png has to be square, with no transparency.')
for name, size in (('favicon-32', 32), ('apple-touch-icon', 180), ('icon-192', 192), ('icon-512', 512)):
    icon.convert('RGB').resize((size, size), Image.LANCZOS).save(OUT / f'{name}.png', optimize=True)
