# 0008 Drone, impacts and sound

## Decisions

| Area | Decision | Where |
| --- | --- | --- |
| Drone | A frame, motors, blades, battery, camera and charge drawn in code. It leans as it flies while its hit box stays level | `src/drone.js` |
| Windows | A bullet that meets glass leaves a crack on the pane itself, throws splinters and rings. Marks on walls now sit on the real wall behind the flat collider | `wallAt` in `src/city.js`, `src/effects.js` |
| Shots | Each shot is a crack, a gas burst, a thump and the action, plus an echo off the towers | `gunshot` in `src/audio.js` |
| Distance | Sounds from further away are quieter, duller, later and hold more echo. Shots, blasts, drones and hits come from their side | `reach`, `bearing` |
| Materials | Stone, glass, metal, and sand or earth each have their own sound | `sfx.impact` |
| Loudness | A limiter in front of the speakers | `initAudio` |

Everything is synthesised. No sound files were added, so the download does not grow.

Unchanged: hit boxes, damage, accuracy, timing, prices and controls.

## Checks

- `tests/drone.test.mjs`, `tests/movement-audio.test.mjs`.
- Every sound rendered offline in Chromium at the default volume: a sniper shot, a rifle shot, a near explosion and 14 enemy shots at once peak at 0.89, so nothing clips.
- How it sounds to a person: `not_stated`. Nobody has listened to it yet.

## Rejected

- Recorded gunshots: they would add several megabytes, and each needs its own licence.
- Bullet marks on cars, barriers and sandbags: their colliders are plain boxes, so a mark would float beside the rounded surface.

## Corrections after the first review

A reviewer who had not built the streets rejected them. What changed:

| Fault | Cause | Fix |
| --- | --- | --- |
| Shade on distant walls changed as the player walked | The near shadow map began 10 m from the light and dropped towers further towards the sun | It now reaches 160 m further back. Bias and blur thresholds are rescaled to the deeper map |
| A burnt bus was a closed box | It reused the intact body and its lid | `gutted` in `src/vehicles.js`: floor, seat frames, roof hoops, bare rims |
| Rust smeared on roofs and bonnets | One slanted projection for all faces | Three projections, weighted by the direction of the face |
| Burning cars seemed to float | The firelight was brightest below the car | The body now shades the ground under and beside it |
| Broken panes had castle-like edges | Stepped noise along the frame | Straight breaks between uneven points around the hole |
| Rubble looked like striped pebbles | Rounded lumps with the joints of the wall | Clipped solids with flat faces, and a grain without joints |
| Craters were flat stains | They only darkened the road | The shader looks into a bowl below the road and covers its paint |

A second reviewer found one more: soot ended in a straight line across road markings, and the line moved with the
player. The markings lie at 12 mm and the soot lay at 8 mm. Soot now lies at 17 mm and craters at 21 mm; a test
compares them with `PAINT` in `src/terrain.js`. Burnt rims also reach the road now, and firelight starts further out.

Frame cost, old build (`b1e3ed0`) against this one, alternating, two rounds, in ms with a GPU readback per frame.
Use it to compare the builds, not as a frame rate.

| Quality | Spawn | Street | Fourteen enemies |
| --- | --- | --- | --- |
| HIGH | 26.3 → 22.2 | 16.8 → 15.0 | 28.1 → 25.5 |
| MEDIUM | 17.5 → 15.9 | 12.5 → 13.0 | 20.8 → 19.3 |

MEDIUM is 0.5 ms slower in the open street.
