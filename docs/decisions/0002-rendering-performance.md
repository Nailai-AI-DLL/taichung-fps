# 0002 Rendering performance and antialiasing

Date: 2026-12-22
Status: accepted

## Context
MEDIUM used its whole 60 fps budget with 14 enemies on an Apple M1 Pro, and HIGH went over it. Combat effects and better assets need room, so the frame had to get cheaper first. Turning individual parts off in alternation showed where the time went (MEDIUM, 2000 x 1125, machine under load, about 19 ms in total):

| Part | Saved when off |
|---|---:|
| 2x multisampling of the HDR target | 5.6 ms |
| Ground shader | up to 6.1 ms |
| City | 3.1 ms |
| Ambient occlusion, light shafts, bloom | 0 to 0.2 ms each |

## Decisions

| # | Decision | Reason | Rejected alternatives |
|---|---|---|---|
| 1 | Replace multisampling with accumulated subpixel offsets | It was the largest single cost. Accumulation also smooths shader detail and leaf edges, which multisampling turned into stipple | Keep the previous two-frame filter without offsets: cheaper still, but edges stay jagged. Multisampling at a lower resolution: blurrier for the same cost |
| 2 | Cap both desktop presets at 3.4 million pixels | HIGH on a Retina display drew 5.76 million, crossed two limits, and ended up with less antialiasing than MEDIUM | Raise the limits: memory and cost grow with the pixels |
| 3 | Adapt the resolution on desktop | The mobile controller already existed. Repeated failed recoveries now back off, and it gives up when pixels are not the bottleneck | A fixed resolution: slower machines have no way out |
| 4 | Pass each character's displacement to the filter, which shifts the pixels inside a cylinder around them | Limiting history to neighbouring colours alone left a faint ghost on running enemies in side-by-side captures | A velocity target: exact for limbs too, but another output in every material or a second pass over every skinned mesh |
| 5 | No temporal upscaling for now | Decisions 1 to 3 met the target without the added blur | Render at about 70% and reconstruct: revisit if later stages need more room |
| 6 | Create the canvas without multisampling when the HDR path is active | It only copies a finished image. No measurable time saved, but it frees memory | |
| 7 | Sharpen after accumulating and read ground textures about half a mip level sharper | Against a supersampled reference the first version lost 15 to 20% of the local contrast of the earlier filter. This restored it | Accept the softness. The touch preset without accumulation keeps the old levels, since it would shimmer |
| 8 | Place the muzzle light ahead of the barrel | At the camera origin the inverse-square falloff burned out the hands and weapon on every shot | Exclude the hands from the light: Three.js has no per-object lights, so it needs a shader change |

## Verification
`scripts/bench.mjs` compares builds in alternation. `tests/temporal.test.mjs`, `tests/graphics.test.mjs` and `tests/mobile-performance.test.mjs` cover the offsets, the size limit and the controller.
