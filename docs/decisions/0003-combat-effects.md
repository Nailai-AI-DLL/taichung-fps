# 0003 Combat effects

Date: 2026-12-22
Status: accepted

## Context
Muzzle flashes, tracers, impacts, explosions and pickups were still glow sprites and thin lines, well below the detail of the DUSK scenery. The stage had a budget of 2 ms per frame at the heaviest moment and no external assets.

## Decisions

| # | Decision | Reason | Rejected alternatives |
|---|---|---|---|
| 1 | Hits on people show dust, torn cloth and helmet sparks, never blood | Product decision | Blood marks or red mist |
| 2 | Draw every particle in one instanced call with premultiplied alpha | Fire adds light and smoke covers in the same draw without sorting, with one material | Separate additive and alpha systems: two draws, and fire always lands on top of smoke |
| 3 | Fixed pools for particles, marks, chips and casings, sized by preset. Every touch preset uses the LOW sizes | Memory and cost stay constant in a long fight. The oldest marks are reused | Creating objects on demand |
| 4 | One shared point light for all effects. The brighter event wins | Each extra light adds cost to every lit material, even when it is off | A light per explosion |
| 5 | Generate the smoke, flame and mark textures at load | No download and no licences | Photographic flipbooks: better fire, revisit together with the asset stage |
| 6 | Put marks only on flat faces: concrete, buildings, roads and containers | Collision boxes do not match the curved surface of sandbags, cars and barriers, so marks would float | Projected decals, which need another depth read for each mark |
| 7 | Leave the scene target's alpha channel untouched | It stores how dry the ground is, which later passes read | |
| 8 | View shake falls off with distance, applies only while a frame is drawn, and is off when the system asks for reduced motion | Shots and grenades take their direction from the camera. The first version turned the camera itself and moved shots by up to 3.4 degrees | Turning the camera during the simulation |
| 9 | Replace the pickup glow with a thin ring on the ground, and mark the medical case with a green cross | The glow hid the model. The red cross is a protected emblem | |
| 10 | CLASSIC keeps its original effects behind the same interface | It is the low-cost fallback and has its own look | |

## Verification
Two builds measured in turn on an Apple M1 Pro (MEDIUM, 1600 x 900 at 2x pixel density). Values are median milliseconds per frame, two runs each:

| Moment | Before | After |
|---|---:|---:|
| Idle | 16.9, 14.4 | 15.2, 13.7 |
| Sustained fire | 16.8, 14.2 | 15.1, 13.7 |
| Explosion 6 m away (the old build had no explosion in this run) | 16.2, 14.2 | 14.8, 13.9 |

The differences are within the noise between runs, so the effects have no measurable cost here. Phones were not measured.

`tests/effects.test.mjs` covers the pool limits, surface lookup, mark placement, the absence of blood, view shake and the supply models.
