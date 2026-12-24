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
