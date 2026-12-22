# 0005 Moving bolts, slides and magazines

Date: 2026-12-22
Status: done for all four weapons

## Context
Since 0004 the bolt or slide and the magazine are nodes of their own, but nothing moved them. A reload lowered the gun and the left hand reached for an invisible magazine.

## Decisions

| # | Decision | Reason | Rejected alternatives |
|---|---|---|---|
| 1 | Compute the motion in `src/weapon-action.js` from the reload fraction and the time since the last shot | It always matches the reload time in `src/config.js`, works at any frame rate, and can be tested without a browser | Animation clips baked in Blender: a second copy of every timing, and the hands would still need fitting in the game |
| 2 | Presentation only. Ammunition, fire rate, damage and reload time stay with the simulation | Balance must not depend on graphics | Waiting for the bolt before allowing a shot |
| 3 | Leave the bolt or slide open on an empty magazine, and close it only in that reload | It shows at a glance that the weapon is empty | One reload for both cases |
| 4 | Close the M16 with the bolt catch and the pistols with the slide stop | Quick, and the weapon stays in view | Pulling the M16's charging handle: longer than the end of the reload allows. Racking a pistol by hand: tried, and the forearm hid the weapon and a third of the picture |
| 5 | Let the old magazine fall from the M16 and the pistols. The left hand takes it out of the M24 | Matches how quick each reload is | Taking every magazine out by hand |
| 6 | Work the M24 bolt with the right hand after each shot, finished 1.10 s after the shot | The next shot is possible after 1.25 s | A bolt that moves by itself |
| 7 | Throw the M24 case when the bolt is back. Nothing is thrown while looking through the scope | The case leaves when the bolt opens. The weapon is hidden while scoped | A fixed delay after the shot |
| 8 | Raise the weapon while the magazine is changed (`lift`) | At the hip the M16 magazine sits at the bottom edge of the picture | A new resting position, which changes aiming |
| 9 | CLASSIC raises the weapon too, and its older arms get their own offset on the bolt handle | Its old reload tipped the muzzle down, which hid the magazine, and its hand missed the handle | Leaving CLASSIC without hand motion |
| 10 | Add a visible top cartridge as the node `round` | A full magazine can be told from an empty one | A second magazine model |
| 11 | Bake the magazine, cartridge and bolt away from the body | The body's shade was baked onto them and made them black once they moved out | Lighter materials alone |

## Result

| | Triangles before | Triangles after | File before | File after |
|---|---:|---:|---:|---:|
| M16, without the soldiers' copy | 40,892 | 42,076 | 2.99 MB | 3.03 MB |
| Beretta 92 | 28,622 | 30,294 | 1.94 MB | 2.03 MB |
| M24 | 37,554 | 38,266 | 2.37 MB | 2.39 MB |
| Desert Eagle | 26,836 | 28,352 | 1.75 MB | 1.83 MB |

The download grows by about 0.2 MB. There are no new textures.

Known limits: the M24's stock and the left hand hide most of its magazine change. The hands have no finger collision, so a grip can overlap a magazine slightly. In CLASSIC, the seam at the left elbow shows briefly in the corner during the M24's reload from empty.

## Tuning a weapon
1. All timings, distances and hand poses are in `MECHANISMS` in `src/weapon-action.js`. Resting grips are in `src/weapon-hands.js`.
2. Reload keys are fractions of the reload time. M24 shot keys are seconds and must end before the fire interval.
3. Check single frames with `__game.step(n, dt)`: a reload with rounds left, a reload from empty, and a shot. Look for jumps, a hand away from its magazine, and a forearm across the picture.
4. Run `npm run stamp` and `npm test`. `tests/weapon-action.test.mjs` guards rest positions, jumps, locking, timing and sounds.
