![One Step Beyond: a rainbow spring walking down the stairs of a castle turret at night.](public/assets/img/og-image.jpg)

# One Step Beyond

> **Every spring has its own rhythm.**

[![Play One Step Beyond](play-the-game.svg)](https://one-step-beyond.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/one-step-beyond/)

A calm game about pushing a spring down the stairs, built with three.js. Flick it off the top step and watch it walk down, end over end. It might stop on a stair. Give it another push. There's no score, no timer and no way to fail.

You start with one spring. Another is waiting at the bottom of each staircase, and it's yours when you get there.

| | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Push | Flick the spring | Flick the spring | Hold Space, then let go |
| Nudge it as it lands | Tap anywhere | Click anywhere | Space |
| Look up and down the stairs, once it has stopped | Drag | Drag | ↑ / ↓ |
| Pause / take a screenshot | Buttons, top right | Buttons, top right | P or Escape / C |
| Mute | Button, top left | Button, top left | M |

A nudge just as the spring lands keeps it going. At any other moment it only wobbles, so a wrong tap never hurts. A firm push takes it furthest: too hard, and it skips a stair and lands untidily. No two pushes go quite as far, and some springs are harder to predict than others. However well you nudge it, it stops every so often, so you get a rest.

| Spring | | Where it is |
| --- | --- | --- |
| Steel | The one everybody had. Steady | Yours from the start |
| Rainbow | Light plastic. Slow and floaty | Home: 26 stairs, with carpet |
| Pocket | Tiny and quick. Needs you most | Garden: 36, old stone and not quite even |
| Brass | Heavy. Hard to stop | Town hall: 44, marble, wide and shallow |
| Long | Takes two stairs at a time | Seaside: 70, down the cliff to the beach |
| Wonky | Has a kink in it, so it limps | Turret: 60, round and round a castle tower |

Any spring comes in any of eight colours. The game remembers what you've found on this device.

## Development

Use Node 24 (`.nvmrc`). Run `npm ci`, then `npm run dev`. `npm test` checks the walk, the coils and the staircases, including that every spring can reach the bottom of every staircase with gentle pushes. `npm run build` type-checks and builds `dist/`.

Add these to the URL to jump to a view:

- `?spring=steel|rainbow|pocket|brass|long|wonky`, `?colour=silver|gold|orange|red|pink|violet|blue|green` and `?stairs=home|garden|hall|seaside|turret` choose for you, whether you've found them or not.
- `?unlock` lets you choose every spring and every staircase.
- `?at=20` starts on that stair, without the opening screen.
- `?speed=0.25` is slow motion.
- `?touch` shows the hints for touch, and `?stats` shows the frame rate.

`window.game` is available in development.

## How it works

There's no physics engine. A walking spring only ever does one thing: one end stays planted while the other lifts off, passes over the top and lands two stairs further on, and then the coils pour across. So the game keeps one number, how much energy the spring has, and draws the coils to match. Each push has some luck in it, more for some springs than others.

- `src/sim/`: the springs, the stairs, the walk and the shape of the coils. It doesn't use three.js and runs on a fixed step, so tests can replay it exactly.
- `src/game/`: the spring as one long tube (`SpringView.ts`), the five places (`Rooms.ts`, built with `Kit.ts`), the night sky, the synthesised sound, the controls, and the camera and game loop (`Game.ts`).

The turret is the same list of stairs as the others, bent into a spiral only when it's drawn. If a device can't keep up, the game draws fewer pixels.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` tests, builds and deploys the game. Set the repository's Pages source to **GitHub Actions**. It gets the public URL and base path from GitHub, so it works at a repository path and at a custom domain. To build for a particular URL by hand:

```sh
VITE_SITE_URL=https://example.com/one-step-beyond/ npm run build -- --base=/one-step-beyond/
```

The build also emits `sw.js`, which stores the whole game so that it plays offline after the first visit (on https or localhost).

## Assets

The springs, the stairs and the places are built in code, and the sound is synthesised, so there are no models, textures or recordings to download. The logo, icons, launch images and social card are described in [docs/artwork.md](docs/artwork.md).

The lettering is [Fredoka](https://github.com/hafontia/Fredoka-One) (SIL Open Font License), and the game is drawn with [three.js](https://threejs.org) (MIT).
