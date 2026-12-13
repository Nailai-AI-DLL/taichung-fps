# The Last Block

A single-player first-person shooter for desktop browsers. In this fictional scenario, PLA airborne troops have landed in Taichung, Taiwan. You play a reserve infantryman holding the park in front of City Hall through six waves until reinforcements arrive.

> All characters and events are fictional. The streets and landmarks take inspiration from Taichung's 7th Redevelopment Zone. Their positions and dimensions are arranged for gameplay.

## Run

From the project root, start a local static server.

```bash
python3 -m http.server 5273 --bind 127.0.0.1
```

Open <http://localhost:5273/> in a desktop browser with WebGL enabled. Choose a preset under **GRAPHICS** on the main menu and click **DEPLOY** when it becomes available. The browser needs HTTP to load ES modules and assets. Three.js r160 and its loaders ship with the project. Playing locally requires no package installation or bundler.

## Graphics

**DUSK** opens in the park after rain. From the starting position, look through the gap between the sandbags toward the City Hall bridge. Turn around to see the theater. DUSK adds detailed buildings, foliage, wet surfaces, bilingual street signs, vehicles, park lighting, ambient sound and footsteps that change with the ground surface. **CLASSIC** keeps the original low-poly scenery and sound effects.

| Open directly | What changes |
|---|---|
| [DUSK · LOW](http://localhost:5273/?quality=low) | Direct rendering, simpler ground reflections, reduced geometry and lower shadow resolution |
| [DUSK · MEDIUM](http://localhost:5273/?quality=medium) | First-visit default. Adds terrain and fabric normals, softer ground shadows and a local reflection probe. HDR devices also add contact shadows, water reflections, bloom and a distance focus filter |
| [DUSK · HIGH](http://localhost:5273/?quality=high) | Denser grass, more detailed sandbags, longer foliage detail range, finer occlusion and higher resolution shadows and reflections |
| [CLASSIC](http://localhost:5273/?quality=classic) | Original procedural city. Skips the DUSK scene modules and terrain downloads |

Changing the menu selection saves it in this browser and reloads the page. A direct link overrides the saved setting for that visit. [`?look=classic`](http://localhost:5273/?look=classic) also selects CLASSIC. WebGL 1 devices automatically use CLASSIC with simplified characters and arms. The map, collision, navigation, starting position, controls, shop, waves and win conditions are shared across profiles.

The start button waits for the models and essential ground texture to load or fall back. Other details can finish loading while you play. If the HDR panorama is unavailable, DUSK keeps its procedural sky. See the [terrain asset notes](assets/terrain/README.md) for texture and panorama sources.

City Hall combines stone piers, inset glazing, a suspended gallery, raised lettering and entrance canopies. The interiors seen through the windows use view-dependent texture coordinates. The building remains exterior scenery. Each sandbag wall uses three staggered rows of cloth meshes with different shapes for loaded and exposed bags. The distant mesh shares their placements.

The neighbouring blocks use distinct retail, office and residential façades. Stepped towers beyond the playable district continue the skyline while leaving the view under the bridge open. The glass approximates nearby buildings and the sunset. It does not reflect live actors.

The two parks share an atlas generated at startup. It records water, wear, grass cover and light variation. Short grass, exposed soil, rain puddles and clusters of fallen leaves follow these values. The worn tracks are static. Walking never changes the collision surface. Foliage and tree shadows follow the same wind. As the camera moves, new cells of litter replace distant ones in two reusable draw buffers.

DUSK uses the simulation clock for passing gusts, drifting clouds, the flag, falling leaves and ripples on the Maple Garden pond. Pausing freezes the scene. Leaves start near tree crowns and settle into the ground cover. MEDIUM and HIGH also show backlit dust and rings from residual drops on puddles. The wind, cloth and water use procedural motion. Individual particles have no collision response.

The first-person jacket has gathered cuffs, double stitching and a twill weave. The gloves have a leather grain, padded fingers and separate wrist straps. Turn right at the starting position to inspect the green utility cabinet. Its doors, vents and concrete plinth occupy the two adjacent tall crate cells, retaining the original step heights. Along the street, look for corrugated containers, weathered barriers, cars and city buses. Seats and reflections in vehicle windows are simulated in the glass shader. Vehicle plates and route signs are fictional.

The sandbags show interwoven fibres, compression folds and patches of damp fabric. The same jacket and glove geometry responds differently to light through roughness stored in the fabric textures. City Hall uses packed stone grain, rain streaks and panel joints. A shared drainage texture adds grit and worn paint edges to wet roads.

All DUSK presets bake light from the street and park fixtures and ground shading from nearby objects into a two-channel texture at startup. The sun casts live shadows. On MEDIUM and HIGH, the ground shadow filter widens with the distance between the surface and the casting object. A static cubemap captured inside the park supplies the local city reflection for windows and puddles.

On WebGL 2 with `EXT_color_buffer_float`, MEDIUM and HIGH render an HDR frame with depth and water coverage. Short rays towards the sun add contact shadows. Puddles and the pond trace reflected rays through that same frame. Soft sunset light follows gaps in the buildings and trees. Distant scenery towards the edges of the view gradually softens beyond 37 metres. The centre and foreground stay in focus, and the HTML HUD remains separate. Multisampling of the HDR target is disabled above 3.5 million pixels or when the attachments have no shared sample count. Without float rendering support, the game draws directly to the canvas.

## Controls

| Key | Action | Key | Action |
|---|---|---|---|
| W A S D | Move | Left mouse | Fire |
| Shift | Sprint | Right mouse | Aim down sights |
| Ctrl or C (hold) | Crouch | R | Reload |
| Space | Jump (you can get onto car roofs and sandbags) | 1 / 2 / 3 / 4 / wheel | M16 / Beretta 92 / M24 / Desert Eagle |
| G | Grenade | B | Armory (shop) |
| Esc | Pause (resume or return to the main menu) | | |

Use C on Windows and Linux to avoid the browser's Ctrl+W shortcut. Without Pointer Lock, moving the cursor turns the view and holding it near either side keeps turning. [`?nolock=1`](http://localhost:5273/?nolock=1) also enables this mode.

## What is in the game

- **Map** — A 400 × 400 m outdoor district with eight roads and 25 blocks. Landmarks include Taichung City Hall, the National Taichung Theater and Maple Garden.
- **Waves** — Six waves contain 120 units in total. Up to 14 can be alive at once. Three ground unit types share a rigged character model. Drones use a separate procedural model. Some ground units can briefly seek cover after taking damage.
- **Supplies and rewards** — Earn credits during play. Press B to pause and shop from anywhere. A supply crate is available at the command post between waves.
- **Settings** — Graphics, mouse sensitivity, volume and mute preferences persist locally when browser storage is available. Returning to the main menu discards the current run.

## Project structure

The browser loads `src/main.js` through the import map in `index.html`. The entry module builds the map and navigation grid once, then passes the same map data to the selected scene builder. DUSK and CLASSIC share one WebGL rendering pipeline. The frame loop updates the simulation during play and draws the scene even when paused.

| Location | Responsibility |
|---|---|
| `index.html` | Menu, settings, HUD, styles, module import map and asset hashes |
| `src/main.js` | Startup, input, player movement, shared state, pickups, wave transitions and frame loop |
| `src/config.js` | Gameplay values, unit definitions, shop inventory, rewards, waves and radio lines |
| `src/map.js`, `src/core.js` | Seeded map layout, collision boxes, spatial index, ray queries and flow-field navigation |
| `src/graphics.js` | Graphics profiles, URL selection and saved preference |
| `src/world.js` | Shared WebGL renderer, camera, lighting, effects and CLASSIC scenery |
| `src/park.js`, `src/sunset.js` | DUSK scene assembly, phased asset loading, sky lighting and reflection maps |
| `src/irradiance.js` | Ground light map and variable shadow softness for soil, grass and asphalt |
| `src/lighting.js`, `src/optics.js` | Linear HDR targets, contact shadows, screen-space water reflections, distance focus, sunset glow and output colour |
| `src/terrain.js`, `src/weather.js`, `src/turf.js` | Wet surfaces, shoreline, road paint, tileable noise and the two parks' local terrain data |
| `src/meadow.js`, `src/litter.js` | Pooled grass patches, blades bending in the wind, fallen leaves, branches and pebbles |
| `src/city.js`, `src/skyline.js`, `src/streets.js` | Building façades, landmarks, perimeter buildings, street signs, traffic signals and lighting |
| `src/trees.js`, `src/breeze.js` | Tree detail levels, shared wind, flag movement, falling leaves and dust |
| `src/props.js`, `src/prop-model.js` | Instanced scenery, shared mesh construction, and sandbags with distance-based detail |
| `src/fixtures.js`, `src/vehicles.js` | Cabinet, barriers, cargo, cars and buses with procedural materials |
| `src/enemies.js`, `src/weapons.js` | NPCs, skeleton animation, first-person rendering and game interactions |
| `src/arms.js` | DUSK sleeve and glove geometry, procedural cloth and leather maps, 34-bone rig, pose blending and first-person motion |
| `src/hud.js`, `src/shop.js`, `src/audio.js` | HUD, minimap, shop, Web Audio effects and DUSK ambience |
| `assets/models/`, `assets/terrain/` | GLB models, ground textures and sky panorama |
| `vendor/` | Three.js r160, GLTF and RGBE loaders and supporting utilities |
| `tools/viewer.html` | [Local model viewer](http://localhost:5273/tools/viewer.html?m=soldier,soldier&anim=1&t=0,0.5&lock=1) for comparing animation frames |
| `scripts/stamp.mjs`, `tests/` | Content versioning and automated checks |
| `docs/decisions/` | Historical design decisions for the original game |

## Tests

```bash
npm test
```

The Node.js checks include collision, cover occlusion, spatial indexing, map reachability, wave and shop data, the version stamp, first-person skin weights, frame-rate independence and repeat visits to the same grass patches. They also check sandbag bounds at both detail levels, light falloff, graphics fallbacks and render target sizing. The walking simulation exercises 15 spawn points against 60 player positions with collision enabled.

The optional desktop browser check uses Playwright and its Chromium build. Keep the local server running on port 5273 or set `GAME_URL` to its address. To run without installing test dependencies inside the project, point `PLAYWRIGHT_PATH` at an existing Playwright package. Otherwise install the test dependency locally.

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:browser
```

For a one-minute camera route and matching screenshots use `ROUTE_SECONDS=60 CAPTURES=/tmp/last-block npm run test:browser`. The suite checks all four presets, standing spawn coordinates and field of view, pose changes, keyboard movement, shop, paused and resumed weather, ten restarts, character culling, resizing and a scripted six-wave win. Captures include `high-spawn.jpg` and closer views of City Hall, the park, street furniture and vehicles. Look for `high-cabinet.jpg`, `high-container.jpg`, `high-vehicle.jpg`, `high-bus.jpg`, `high-flag.jpg` and `high-pond.jpg`.

The HIGH check also inspects the contact shadow buffer and compares the same pond frame with reflections or distance filtering disabled when HDR is supported. `high-gallery.jpg` shows the stone and glazing at the entrance. `high-road.jpg` shows road wear and aggregate.

The two five-second 14-character samples (MEDIUM and HIGH) and the optional MEDIUM camera path use real animation frames with pointer lock disabled. Setup and the initial frame interval are reported separately from steady-state frame times. The camera path defers wave spawning. The scripted win advances simulation time and removes opponents programmatically. Separate cases enable pointer lock and test missing terrain, a missing NPC model, unavailable float targets and a simulated WebGL 1 device.

## Releasing a change

After editing `index.html`, JavaScript modules or runtime assets, regenerate the version stamp.

```bash
npm run stamp
```

The stamp script finds JavaScript files recursively under `src/` and `vendor/`, and supported asset types under `assets/`. It skips names beginning with a dot or underscore, including `assets/_wip/`. It writes hashed module URLs and asset versions into `index.html`. The menu build ID also reflects changes to the HTML and inline styles. Publish the refreshed HTML together with the files it references. The browser will request updated URLs once it receives the new HTML.

## Development notes

- Tune gameplay in `src/config.js`. Change map footprints, spawns and collision in `src/map.js`. Keep visual detail in the scenery modules so both graphics modes share the same navigation grid.
- The character model and animation mapping live in `SOLDIER` in `src/enemies.js`. First-person model and pose settings live in `VIEW`, `ARMS` and `FP` in `src/weapons.js`. Missing GLB files fall back to simple shapes.
- DUSK builds its own first-person rig before any character GLB loads. Its skinned mesh uses two sleeves, two wrists and three joints per finger. The same mesh survives view changes and restarts. CLASSIC retains the original arms extracted from the character on WebGL 2.
- To inspect the spawn view, open [DUSK](http://localhost:5273/?quality=medium&nolock=1) and [CLASSIC](http://localhost:5273/?quality=classic&nolock=1) and click **DEPLOY** in each. The main menu cameras differ. Compare the views from the same in-game position.
- In the browser console, `__game.profile` shows the active settings and `__game.S` shows the current run. Await `__game.assetsReady` for the start button and `__game.sceneryReady` for the remaining scenery work. During play, `__game.step(600)` simulates up to ten seconds and renders once at the end. Use live frames for performance measurements.

## Known limitations

- Desktop keyboard and mouse only. There are no touch controls or saved runs.
- The map has an invisible outer boundary and a single navigation layer. Building interiors are visual effects. Trees, signs and lamps are decorative and have no colliders.
- Window reflections combine the sky, a simulated skyline and a fixed local capture. Moving objects can appear in water reflections within the current frame. Occluded surfaces and objects beyond the screen edge rely on the material's fallback reflections. Thin silhouettes can disappear or change at shallow angles.
- The first-person hands use authored pose targets and short blends. They have no per-finger collision simulation. Ground units can seek cover but lack a dedicated crouch animation.
- The tree canopy uses curved, alpha-tested leaf clusters. Individual sheets can be visible from close up. Mud and puddles are shaded on the existing ground plane and do not change navigation.
