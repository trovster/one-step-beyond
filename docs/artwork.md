# Artwork

Add these two pictures, then run `npm run artwork`. It needs Python with Pillow.

| File | What it has to be |
| --- | --- |
| `brand/logo.png` | The lettering with the tagline, on a transparent background, at least 2400 px wide |
| `brand/icon.png` | A square with no transparency and no rounded corners, at least 1024 px. A picture, not lettering: it has to be recognisable at 32 px |

- **The logo** (`public/assets/ui/logo.webp`) is trimmed to its edges and made 1200 px wide. The script prints its height, which goes on both logo `<img>` tags in `index.html`.
- **Icons** (`public/assets/ui/`) are square and full-bleed, because iOS and Android cut their own corners.
- **Launch images** (`public/assets/startup/`) aren't committed: the workflow makes them before each build, and `npm run startup` makes them here. The matching `<link>` tags are in `index.html`, so add new devices to both.
- **The social card** (`public/assets/img/og-image.jpg`, 1200 × 630) comes last, from the running game.

The page background, `#splash`, the launch images, the manifest and `theme-color` all use `#34466a` until the artwork settles the colour. The logo is the same size on the loading screen and in the launch images. If you change one, change them all.
