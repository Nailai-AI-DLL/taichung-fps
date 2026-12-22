# 0004 Weapon models built in Blender

Date: 2026-12-22
Status: all four weapons done. Moving parts and later triangle counts: 0005

## Context
Three of the four weapon models had no texture coordinates or maps, and each was a single fused mesh. The repository is public, so every asset in it is redistributed. The M24 was the trial. The M16, Beretta 92 and Desert Eagle followed with the same tools.

## Decisions

| # | Decision | Reason | Rejected alternatives |
|---|---|---|---|
| 1 | Model every weapon from scratch with Blender scripts that share `scripts/blender/kit.py` and `bake.py` | Reproducible, reviewable and free of licence questions | Refining the generated meshes: fused parts. Buying models: many licences forbid redistribution in a public repository |
| 2 | Keep the overall box and layout of the old models | Hand poses, sight heights and muzzle positions in `src/weapons.js` stay valid | A new layout with retuned poses |
| 3 | Bake colour, normal and occlusion/roughness/metalness maps at 2048 pixels into one atlas per weapon | Edge wear, dust and grip texture need no extra geometry or draw calls | Procedural shaders at run time, which cost every frame |
| 4 | Export the bolt or slide and the magazine as separate nodes | They can be animated later without a new model | One mesh |
| 5 | Embed WebP textures | Smaller than PNG and supported by the bundled loader | KTX2: less graphics memory, but needs another decoder |
| 6 | Put a 5,000-triangle copy named `lod` in `M16.glb` for the soldiers | Up to 14 soldiers hold one. They had 10,053 triangles each before | The detailed rifle in every hand. A second file with its own maps |
| 7 | Shrink the maps to 1024 on touch devices, LOW and CLASSIC (`src/weapon-maps.js`) | Twelve 2K maps are estimated at 260 MB of graphics memory with mipmaps, against 65 MB at 1K | Separate small files: they would also cut the download, at the cost of two versions of each weapon |
| 8 | Give the Desert Eagle's nickel only 0.62 metalness | The dusk sky is dim, and fully metallic nickel looked like dark gunmetal | A brighter environment, which changes the whole scene |
| 9 | Make the M16 finish rougher than the first version | Its flat top reflected the low sun straight into the eye while aiming | Lower sun intensity |

## Result

| | Triangles before | Triangles after | File before | File after |
|---|---:|---:|---:|---:|
| M16 | 10,053 | 40,892 + 5,000 | 0.87 MB | 2.99 MB |
| Beretta 92 | 9,976 | 28,622 | 0.19 MB | 1.94 MB |
| M24 | 4,596 | 37,554 | 0.09 MB | 2.37 MB |
| Desert Eagle | 10,924 | 26,836 | 0.21 MB | 1.75 MB |

The first load grows from about 10.2 MB to about 17.9 MB, on desktop and on phones.

Median frame on HIGH, Apple M1 Pro, 1600 x 900 at 2x, old and new pages measured in turns:

| Scene | Before | After |
|---|---:|---:|
| M16 | 20.3 / 22.8 ms | 20.5 / 24.0 ms |
| Beretta 92 | 22.1 ms | 21.9 ms |
| M24 | 21.7 / 20.5 ms | 23.2 / 20.9 ms |
| Desert Eagle | 21.2 ms | 21.8 ms |
| 14 soldiers | 22.4 ms | 22.7 ms |

Two values are two separate runs. The spread between runs is as large as the difference. Real phones were not measured.

`tests/weapon-model.test.mjs` guards the boxes, parts, maps, triangle counts, file sizes and map shrinking.

## Adding or changing a weapon
1. Measure the old model's box and barrel height. Model with the muzzle along -X, 1 unit long.
2. Run the script with `--draft` and compare side views.
3. Run it without `--draft` (about 90 seconds at 2K on an M1 Pro) and look at it in the game: at the hip, turned away from the sun, and aiming towards the sun.
4. Run `npm run stamp` and `npm test`.
