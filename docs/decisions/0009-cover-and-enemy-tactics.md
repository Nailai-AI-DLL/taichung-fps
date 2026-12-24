# 0009 Cover and enemy tactics

Status: done and reviewed. The difficulty numbers are provisional until the owner has played it.

## Decisions

| Area | Decision | Where |
| --- | --- | --- |
| Layout | Hand-placed groups of cover, added after the older layout so that it does not move | `src/positions.js`, `src/map.js` |
| New objects | Blast walls, planters, supplies, kiosks, bus stops, army trucks, drawn in code | `src/street-fixtures.js` |
| Trees | Trunks now stop bullets and people | `src/map.js` |
| Cover points | Worked out once from the colliders | `src/cover.js` |
| Behaviour | Squads of up to four: bounds from cover to cover, base of fire and flank, searching, pulling back, avoiding grenades | `src/tactics.js` |
| Senses | Sight, gunfire, sprinting and near misses. A squad shares what it knows; it does not know where a hidden player is. Two exceptions: anybody within 3.5 m is noticed, and the last three soldiers of a wave get the player's position rounded to 4 m, so that a wave always ends | `src/tactics.js` |
| No stalemates | A soldier who has seen nothing for 8 s must take cover closer to the player, or advance in the open (`impatient`) | `src/tactics.js` |
| Fairness | A limit on how many aim from cover at once: 4, 5 and 7 by difficulty. Provisional, for the owner to decide | `src/difficulty.js` |

## Measured

- `scripts/openness.mjs`: mean sight in the park 56 m before, 40 m after. Pieces of cover: 201 before, about 450 after.
- `scripts/bench.mjs`, old/new, ms per frame at the start, in the street and with fourteen soldiers: HIGH 17.3/17.8, 13.5/14.2, 21.7/22.3; MEDIUM 14.9/14.8, 11.7/12.6, 17.8/18.1.
- `scripts/check-tactics.mjs`, a scripted player who shoots back, waves 1, 2 and 4 (old: two rounds, new: three):

| | Seconds, old/new | Damage per wave, old/new | Time hidden, old/new |
| --- | --- | --- | --- |
| Wave 1 | 53/73 | 111/20 | 21%/65% |
| Wave 2 | 63/74 | 159/50 | 16%/58% |
| Wave 4 | 114/128 | 778/585 | 14%/45% |

The scripted player only compares two builds. It does not say how hard the game feels.

## Review

An independent review found three faults, all fixed with tests:

1. Squads settled behind cover without a view of the player and stopped advancing. Away from the park, soldiers went more than 25 s without seeing the player for 42-59% of the time in wave 2; it is now 0-8% at the same places.
2. Soldiers without a target kept a place to fire. Now they give it up after a second.
3. The flanking test passed with flanking switched off. It now compares the two: 24 s after contact the halves of a squad stand 80-98 degrees apart, against 36-53 without.

Checks run on the final build: `npm test` and `check-soldiers`, `check-browser`, `check-mobile`, `check-difficulty`, `check-launch`. `check-browser` timed out once while loading, on a machine under heavy load, and passed the next two times; eight further loads did not reproduce it.

## Rejected

- Enemy grenades: a new source of damage nobody asked for.

## Open

- The owner decides `shooters` and `TACTICS`. For more pressure raise `bursts` or `shooters`; for less, lengthen `hide`.
- `not_stated`: speed on real phones, Safari and Firefox.
