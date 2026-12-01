# jellyfish

A full-bleed **deep-water bloom of jellyfish** for
[Tesserae](https://github.com/dmellok/tesserae) e-ink panels, drawn with the
line of a natural-history plate. Each animal has a translucent bell with
radial canals and a scalloped margin, frilled oral arms, and long fine
tentacles that trail and curl behind it. Moon jellies, sea nettles, small
crystal jellies and lion's manes drift upward at varied depths: near ones large
and fully drawn, far ones small and faint. Behind them, light shafts come down
from the surface, marine snow sinks, a few copepods hang in the water and a
small school of fish crosses.

![Jellyfish](screenshots/lg.png)

## Persistent, but alive

The scene is fully deterministic, with no stored state and no simulation:

- The **seed** option fixes its identity: which animals, how large, the lanes
  they keep, which stretch is left as calmer open water for dashboard text, and
  where the light comes from (over that open water).
- Every jelly is a **closed-form function of wall-clock time** (served by
  `server.py`, so the bloom follows the render host's clock). A bell's pulse
  (squeeze, glide, relax) is periodic; the distance swum is that pulse's surge
  integrated by hand, so the animal speeds up as it squeezes and coasts as it
  opens. Tentacles are not a rope simulation: each point of a tentacle sits
  where the animal's path was a little earlier, displaced by waves anchored in
  the water it left behind, so they follow the path through its turns and the
  squeeze travels down them late.
- Each animal climbs a lap that starts below the cell and ends only when its
  last tentacle tip has cleared the top, so the wrap is never seen. Animals of
  one depth share a lap time, which keeps them spread up the water column, and
  the lap is eased so an animal lingers while its bell is in the cell and
  hurries through the part spent out of sight.
- The width is cut into lanes: the large near animals take one each, clear of
  the cell's sides, middle-water animals are spread over the whole width, and
  a run of lanes is left as the calmer open water.

Same seed and same minute give the same picture, pixel for pixel. A still
needs no warm-up, and every refresh finds each jelly a little further along.

## Live movement

On a display driven by a browser (Tesserae's live mode, `?live=1`), the same
bloom swims: bells pulse on their own rhythms, tentacles and oral arms trail
and ripple, snow sinks and the fish cross. It is the still set in motion, drawn
from the same state function with the clock running continuously and faster
(0.6 scene-minutes per second), so the `motion` option sets the pace here too.
A data refresh does not make the jellies jump.

Only the moving layer is redrawn, about 20 times a second; the water, its light
and its depth are painted once on their own canvas. While live the moving
layer's backing store is capped at about 3 megapixels.

Everywhere else (a frame sent to an e-ink panel, a preview) the widget is a
still. Viewers who ask for reduced motion get the still as well.

## Palettes

Ten schemes, each a whole water, light and animal picture:

`abyss` (default: deep blue, luminous jellies) · `lagoon` (teal) · `biolume`
(near-black, glowing cyan and magenta) · `coral` · `aquarium` (cobalt tank,
amber jellies) · `plate` (cream paper, coloured engraving) · `ink` (pure black
line on white, 1-bit friendly) · `negative` (the same plate in pure white line
on solid black) · `gray` · `bwry` (black/white/red/yellow tag
panels)

`ink`, `negative` and `bwry` are flat by design and drawn with an engraver's
weight so they read from across a room: bell outlines thicken with the animal's
size, bells are opaque and modelled as domes with stipple and contour hatching,
a sea nettle's stripes are ruled lines, oral arms are pleated, and tentacles
taper from a heavy root to a hair. Their water is left clean: the light is a
very few fine rules under the surface and the marine snow a handful of flecks.
`gray` keeps the surface glow but no shafts; `plate` stipples its shafts and
its deep. Turn `gradients` off to flatten
any other palette for panels that dither gradients badly: flat water, flat
shafts, solid tones in place of translucency and no glow.

## Sizes

The cell is filled at any shape. Animal sizes follow the shorter side, the
bloom thins out in small cells, and each animal is drawn at one of three levels
of detail by its size on screen, so a far jelly is a few strokes and a near one
carries canals, gonads, stipple and every tentacle. Wide cells get a bigger
bloom and a second school of fish.

## Options (per cell)

| Option      | Default  | Meaning                                                              |
| ----------- | -------- | -------------------------------------------------------------------- |
| `palette`   | `abyss`  | One of the ten schemes above.                                        |
| `count`     | `some`   | Size of the bloom: `few` 6 / `some` 11 / `many` 18 animals in a 3:2 cell, scaled with the cell's aspect (a 21:9 cell gets about half as many again) and thinned in small cells. |
| `species`   | `mixed`  | `mixed` bloom, or all `moon` jellies, sea `nettle`s or lion's `mane`s. |
| `motion`    | `gentle` | Pace: `calm` / `gentle` / `lively`. Match your refresh rate; in live mode it sets the swimming pace. |
| `seed`      | `""`     | Scene identity. Same seed = same bloom.                              |
| `snow`      | `true`   | Marine snow and drifting copepods.                                   |
| `rays`      | `true`   | Light shafts from the surface (dimmer at night, by the local hour).  |
| `gradients` | `true`   | Off = flat fills only: flat water, no glow, no translucency.         |

A `tile` fragment (240×240) is declared for small canvas placements.

## License

AGPL-3.0 — see [LICENSE](LICENSE).
