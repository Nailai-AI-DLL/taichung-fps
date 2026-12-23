# 0006 Soldiers: surfaces, kit and movement

Date: 2026-12-22
Status: done

## Context
All three enemy types shared one body with a single colour map, one fall, and no reaction to a hit. The brief was to improve them without new outside assets.

## Decisions

| # | Decision | Reason | Rejected alternatives |
|---|---|---|---|
| 1 | Keep the body, skeleton and four clips. Derive colour, normal and roughness maps from the existing painting (`scripts/blender/soldier.py`) | No new licence, and the first-person arms and the clips keep working | A new character model: the owner decides after seeing this version |
| 2 | Give each type its own kit, modelled in `scripts/blender/soldier_gear.py`: night vision and field pack, goggles, scarf and radio, or face shield and armour plates | The silhouette tells the types apart at a distance | Tints alone, which disappear at dusk |
| 3 | Bind each piece of kit to one bone and merge a type's pieces at load (`src/soldier-gear.js`) | One extra draw call per soldier | One object per piece |
| 4 | Add movement in code on top of the clips (`src/soldier-motion.js`) | No new clips needed, any direction works, and it can be tested without a browser | Buying or recording clips |
| 5 | Take the additions off before the mixer runs (`restore()`) | The mixer skips bones whose value did not change, so additions piled up on a soldier standing still and tore the mesh apart | Rewriting every bone each frame |
| 6 | Solve falls with 13 points and fixed lengths, starting from the current pose | Direction, headshots, blasts and walls all change the result | Several fixed clips |
| 7 | Slide the legs out when a fallen body stays arched | 39 of 432 simulated falls came to rest with the hips in the air, now none | Accepting it |
| 8 | Presentation only: hit points, damage, accuracy and timing stay as they were | Balance must not depend on graphics | Real ammunition for enemies |
| 9 | The hit boxes follow a kneeling soldier | A shot must hit what the player sees | Leaving them standing, or only lowering them: the head leans forward and shots at it missed |
| 10 | CLASSIC keeps flat lighting and drops the new surface maps | It is the fallback for weak devices | One look for all |
| 11 | Stop culling a soldier once it falls | A blast can throw the body out of the sphere used for culling, and it vanished in view | Moving the sphere every frame |
| 12 | Kneel only within 1 m of the cover spot | Soldiers knelt in the open on the way there | |

## Result

| | Before | After |
|---|---:|---:|
| `soldier.glb` | 1.04 MB | 1.68 MB |
| `soldier-gear.glb` | none | 0.94 MB |
| HIGH, 14 soldiers, ms per frame | 38.2 | 38.2 |
| HIGH, street, ms per frame | 19.3 | 20.0 |

Frame costs are from `scripts/bench.mjs`, two rounds on one desktop computer. Compare them with each other only. Low, medium and high share the files; phones, LOW and CLASSIC shrink the maps to half after loading.

## Checks
- `tests/soldier.test.mjs`: files, kit, reactions, kneeling, loading, and falls in 8 directions for each size and cause.
- `scripts/check-soldiers.mjs`: hit boxes while kneeling and after, fallen bodies, CLASSIC materials, and a missing kit file.
- Old and new builds with the same random numbers, 12 soldiers, six runs of 1800 frames: positions, hit points, shots, player damage and money are identical.
- Not tested: a real phone, falls at a low frame rate.

## Rebuild
```
blender -b --factory-startup -P scripts/blender/soldier.py -- <original soldier.glb> assets/models/soldier.glb
blender -b --factory-startup -P scripts/blender/soldier_gear.py -- assets/models/soldier-gear.glb
```
The original is `assets/models/soldier.glb` in commit `5a7ba09`.
