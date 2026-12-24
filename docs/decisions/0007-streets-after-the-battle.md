# 0007 Streets after the battle

Goal: bring the whole scene closer to a big-budget look without a paid service, and without losing speed.

## Decisions

| Area | Decision | Where |
| --- | --- | --- |
| Speed | Draw the scene at 72 % (HIGH) or 77 % (MEDIUM) and rebuild full size over 16 jittered frames | `src/antialias.js`, `src/lighting.js` |
| Phones | Separate lighter copies of the large files, picked at start | `assets/phone/`, `scripts/phone-assets.py` |
| Distant shadows | One extra shadow map for the whole district, drawn once because the sun does not move | `src/far-shadow.js` |
| Cars | One continuous surface per body, in two shapes. Paint, glass and lamps are cells of the same grid, so they meet without gaps | `src/car-body.js`, `src/vehicles.js` |
| Damage | Shell hits, craters, rubble, glass, paper, burnt cars and standing fires, all placed from the map alone | `src/wreckage.js`, `src/city.js` |

Rules that hold for all of it:

- Looks only. Colliders, paths, spawn points, prices and difficulty are the same as before. The seeded random numbers of `buildMap` are not touched.
- Loose pieces stay below 0.62 m, so nothing looks like cover that is not.
- Smoke starts thin at eye level and gets dense above it, so it hides nobody for long.
- Fires cost no per-frame work on the CPU. Each particle is a function of time.
- No blood.

## Measured

Frame cost in `scripts/bench.mjs`, HIGH, 2458 x 1382, both builds in alternation on an M1 Pro under other load:

| View | Before (`b1e3ed0`) | After |
| --- | --- | --- |
| Spawn | 22.1 ms | 19.6 ms |
| Street | 15.8 ms | 15.2 ms |
| 14 soldiers | 24.6 ms | 21.9 ms |

These figures include a forced wait for the GPU. They compare builds and are not the frame rate players see. Speed on a real phone: `not_stated`.

## Rejected

- Mesh craters with a raised rim: a thin skin over the road looked like a sticker. Real broken slabs around a dark stain read better.
- Muzzle-flash shapes for the flames: they looked like candles. Stretched smoke shapes with a burning colour work.
- A real light at each fire: every light adds cost to every material. A soft glow on the road is enough at dusk.
- Holes cut in the facades: they would need new collision for bullets. Broken panes and soot are drawn in the glass shader.
- WebGPU and a different engine: a rewrite with no gain on the browsers players use.
- Compressed geometry (meshopt) and loading weapons later: phone copies already brought the download below the 15 MB limit.

## Adding damage elsewhere

1. Return new places from `blastSites`, `craterSites` or `fireSites`. Use positions from `MAP`, never `Math.random`.
2. Run `npm test`. `tests/wreckage.test.mjs` checks repeatability, height and distance from cover.
3. Run `scripts/views.mjs` and `scripts/bench.mjs` against the previous build.
