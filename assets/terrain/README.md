# DUSK environment assets

These files ship locally. The source assets are available under [CC0 1.0 from Poly Haven](https://polyhaven.com/license).

| File | Source | Use |
| --- | --- | --- |
| `sunset.hdr` | [Qwantani Sunset (Pure Sky)](https://polyhaven.com/a/qwantani_sunset_puresky) by Greg Zaal and Jarod Guest | 2K RGBE panorama for the sky, ambient light and reflections |
| `grass.webp`, `grass-n.webp` | [Leafy Grass](https://polyhaven.com/a/leafy_grass) | 1K base color and OpenGL tangent-space normals |
| `asphalt.webp`, `asphalt-n.webp` | [Asphalt Floor](https://polyhaven.com/a/asphalt_floor) | 1K base color and OpenGL tangent-space normals |

The 1K JPG texture downloads were re-encoded as WebP, keeping their dimensions. Color maps use sRGB and normal maps use linear data. The panorama retains its original HDR encoding. The game adds the cloud bank, soil variation and puddles procedurally.

The [RGBE loader](../../vendor/loaders/RGBELoader.js) is from [Three.js r160](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/loaders/RGBELoader.js) under the [MIT license](../../vendor/LICENSE.three). Existing character and prop model rights are separate from the terrain assets.
