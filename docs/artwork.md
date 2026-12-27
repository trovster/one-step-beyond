# Artwork

A rainbow spring walking down the stairs of a castle turret at night: violet stone, torchlight and a moonlit window. In the logo, the three words are the stairs.

`scripts/render.py` models and lights all of it, so there are no source files to keep. It needs [Blender](https://www.blender.org) 5, and `npm ci` for the font.

| Command | Makes |
| --- | --- |
| `npm run render` | `brand/lettering.webp`, `brand/icon.png` and `brand/scene.webp` |
| `npm run render -- draft icon out=/tmp/drafts` | A quick, small version of one or more of them (`logo`, `icon`, `scene`), in another folder |
| `npm run artwork` | The logo and icons in `public/assets/ui/`, from `brand/`. Needs Python with Pillow |
| `npm run card` | The social card, from the running game. Needs Playwright's headless Chromium or Chrome, and Python with Pillow |
| `npm run startup` | The launch images |

- **The logo** (`public/assets/ui/logo.webp`) is the lettering with the tagline and a dark edge added, trimmed and made 1200 px wide. The script prints its height, which goes on both logo `<img>` tags in `index.html`.
- **Icons** (`public/assets/ui/`) are square and full-bleed, because iOS and Android cut their own corners.
- **The scene** (`brand/scene.webp`, 2400 × 1200) has no logo on it. It shows how the game should look, and isn't part of the download.
- **Launch images** (`public/assets/startup/`) aren't committed: the workflow makes them before each build. The matching `<link>` tags are in `index.html`, so add new devices to both.
- **The social card** (`public/assets/img/og-image.jpg`, 1200 × 630) is the logo beside Rainbow, half way over a stair of the turret. `scripts/card.mjs` sets up the scene and comes out the same every time, so run it again if the spring or the turret changes.
- **The font** is [Fredoka](https://github.com/hafontia/Fredoka-One) (SIL Open Font License), in the logo and in the game.

The page background, `#splash`, the launch images, the manifest and `theme-color` all use `#2b1a63`. The logo is the same size on the loading screen and in the launch images. If you change one, change them all.
