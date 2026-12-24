# 0009 Cover and enemy tactics

Status: work in progress on branch `tactics`. Not reviewed, not live.

## Decisions

| Area | Decision | Where |
| --- | --- | --- |
| Layout | Hand-placed groups of cover, added after the older layout so that it does not move | `src/positions.js`, `src/map.js` |
| New objects | Blast walls, planters, supplies, kiosks, bus stops, army trucks, drawn in code | `src/street-fixtures.js` |
| Trees | Trunks now stop bullets and people | `src/map.js` |
| Cover points | Worked out once from the colliders | `src/cover.js` |
| Behaviour | Squads of up to four: bounds from cover to cover, base of fire and flank, searching, pulling back, avoiding grenades | `src/tactics.js` |
| Senses | Sight, gunfire, sprinting and near misses. A squad shares what it knows; it does not know where a hidden player is | `src/tactics.js` |
| Fairness | A limit on how many aim from cover at once: 4, 5 and 7 by difficulty. Provisional, for the owner to decide | `src/difficulty.js` |

## Measured

- `scripts/openness.mjs`: mean sight in the park 56 m before, 40 m after. Pieces of cover: 201 before, about 450 after.
- `scripts/bench.mjs`, old against new, ms: HIGH 17.2/17.4, 12.7/13.2, 20.6/21.2; MEDIUM 13.9/14.5, 11.0/11.5, 16.7/17.4.
- `scripts/check-tactics.mjs`, scripted player, before the last tuning: time spent hidden rose from 15% to 50-69%, waves took 1.3 to 1.8 times as long, damage per wave was lower. After the tuning: `not_stated`.

## Rejected

- Enemy grenades: a new source of damage nobody asked for.

## Open

- Run `check-tactics` again and settle the numbers in `TACTICS` and `shooters`.
- Run `check-soldiers` (edited, not run), `check-browser`, `check-mobile`, `check-difficulty` and `check-launch`.
- Independent review, README, then going live.
