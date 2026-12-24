# The Last Block

A single-player first-person shooter for desktop and mobile browsers. In **Last Bus Out**, the Rooks are closing in on the Civic District at dusk. Hold the park outside City Hall for six waves while Bus 6 makes the final evacuation run. Dispatch follows the bus over the radio. The bus is part of the story and needs no escort.

> All characters, factions and events are fictional. The streets and landmarks take inspiration from Taichung's 7th Redevelopment Zone. Their positions and dimensions are arranged for gameplay. The park flag carries the game's amber City Hall emblem in every graphics preset.

## Run

From the project root, start a local static server.

```bash
python3 -m http.server 5273 --bind 127.0.0.1
```

Open <http://localhost:5273/> in a desktop browser with WebGL enabled. Choose a preset under **GRAPHICS** on the main menu and click **START**, select a difficulty (Standard by default), then click **DEPLOY**. The browser needs HTTP to load ES modules and assets. Three.js r160 and its loaders ship with the project. Playing locally requires no package installation or bundler.

## Install and play offline

Open the game over HTTPS or localhost. On touch devices, use **Install** from the main menu or pause screen. When a native prompt is unavailable the game shows browser instructions. Use **Fullscreen** for an immersive session where supported. The in-app hint for X depends on browser identification and always allows continuing.

Startup percentages mark engine, city, asset and view milestones. They do not measure bytes. After the initial scene loads, the service worker caches the release under the current repository scope. Wait for **OFFLINE READY** before disconnecting. Browser storage clearing or eviction requires another online visit. Navigation checks the network first and falls back to the saved page. A replacement cache becomes active when older clients close.

Run `node scripts/check-launch.mjs` against the same local server and Playwright installation as the browser checks. It tests manifest parsing, fullscreen, an offline launch and a simulated X browser hint. Publish the manifest, worker, app artwork, modules and refreshed HTML together. If deploying to a different site, update the absolute social image and canonical URLs in `index.html`.

## Mobile controls

Phones with a coarse primary pointer and touch support use the landscape layout. Rotate to landscape before tapping **DEPLOY**. Use [touch preview](http://localhost:5273/?controls=touch) or [desktop controls](http://localhost:5273/?controls=desktop) to override detection. New WebGL 2 touch sessions default to MOBILE. Existing explicit quality choices take priority. The menu saves desktop and touch preferences separately.

| Touch preset | Target | Pixel ceiling | Shadow map | Detail |
|---|---:|---:|---:|---|
| [MOBILE LITE](http://localhost:5273/?controls=touch&quality=mobile-lite) | 30 fps | 360,000 | 768 | Direct rendering and reduced grass |
| [MOBILE](http://localhost:5273/?controls=touch&quality=mobile) | 30 fps | 490,000 | 1024 | Compact reflection probe and spatial filtering |
| [MOBILE HIGH](http://localhost:5273/?controls=touch&quality=mobile-high) | 60 fps | 760,000 | 1536 | Longer foliage range and temporal filtering |

Targets depend on hardware. The mobile presets reduce drawing-buffer dimensions in 10% steps down to 70% after sustained slow frames. Recovery takes three stable windows per step. The HUD stays at browser resolution. Menu and pause screens run at reduced cadence. The desktop presets remain available for comparison.

Drag on the left to move. Push forward past 86% to sprint. Drag on the right to look. In Hybrid mode tap the crouch icon to toggle or hold it for at least 260 ms to crouch temporarily. Jumping or sprinting clears the crouch. The bag opens the shop. Rotating to portrait pauses play.

**Touch Controls** is available from the menu and pause screen. Choose a two-, three- or four-finger layout. Left-handed mode mirrors the buttons and swaps the move and look areas. Look X and Look Y multiply the main sensitivity. The dead zone sets the first part of stick travel to ignore. Sprint at sets the required forward input after the dead zone.

In **Edit Layout**, drag a button or tap it to adjust size and opacity. Move Bar uncovers controls behind the toolbar. Separate overlapping buttons before tapping Done. Reset restores the current layout. Save applies all changes, Cancel discards the draft, and Defaults resets all three layouts when saved. Layouts use the safe viewport and fall back to their preset if a resize causes overlap. The first deployment shows a short tutorial. Reopen it from Quick Guide.

Run `node scripts/check-difficulty.mjs` to verify all three campaigns, prices, damage and retries.

Run `node scripts/check-tactics.mjs <old url> <new url>` to let a scripted player fight whole waves in two builds. It compares duration, damage, time spent behind cover and the arc the enemies cover. `node scripts/openness.mjs` measures how open the map is.

Run `node scripts/check-soldiers.mjs` with the same setup to check kneeling hit boxes, fallen soldiers and the CLASSIC materials.

Run `node scripts/check-mobile.mjs` with the same server and Playwright setup as the desktop check. It uses Chromium touch emulation and scripted wave progression. Use `ENGINE=webkit node scripts/check-mobile.mjs` with Playwright WebKit installed to run the tap and orientation cases. The two- and four-finger CDP tests is Chromium-only. Physical device performance and browser-specific gestures need separate testing.

## Graphics

**DUSK** opens in the park after rain. From the starting position, look through the gap between the sandbags toward the City Hall bridge. Turn around to see the theater. DUSK adds detailed buildings, foliage, wet surfaces, bilingual street signs, vehicles, park lighting, ambient sound and footsteps that change with the ground surface. Gunfire and explosions leave smoke, dust, sparks, chips, casings and bullet marks that depend on the surface. Hits on people show dust and no blood. **CLASSIC** keeps the original low-poly scenery, flashes and sound effects.

| Open directly | What changes |
|---|---|
| [DUSK · LOW](http://localhost:5273/?quality=low) | Direct rendering, simpler ground reflections, reduced geometry and lower shadow resolution |
| [DUSK · MEDIUM](http://localhost:5273/?quality=medium) | First-visit default. Adds individual foreground leaves, deformed scenery, terrain and fabric normals, softer ground shadows and a local reflection probe. HDR devices also add contact shadows, water reflections, bloom, distant focus and edge smoothing |
| [DUSK · HIGH](http://localhost:5273/?quality=high) | Denser grass and leaf clusters, finer sandbag folds, longer foliage detail range, finer occlusion and higher resolution shadows and reflections |
| [CLASSIC](http://localhost:5273/?quality=classic) | Original procedural city. Skips the DUSK scene modules and terrain downloads |

Changing the menu selection saves it in this browser and reloads the page. A direct link overrides the saved setting for that visit. [`?look=classic`](http://localhost:5273/?look=classic) also selects CLASSIC. WebGL 1 devices automatically use CLASSIC with simplified characters and arms. The map, collision, navigation, starting position, controls, shop, waves and win conditions are shared across profiles.

The start button waits for the models and essential ground texture to load or fall back. Other details can finish loading while you play. If the HDR panorama is unavailable, DUSK keeps its procedural sky. See the [terrain asset notes](assets/terrain/README.md) for texture and panorama sources.

City Hall combines stone piers, inset glazing, a suspended gallery, raised lettering and entrance canopies. The glass shader uses each bay's dimensions to project the view onto simulated side walls, ceilings and back walls. The lobby and gallery span multiple bays. On MEDIUM and HIGH a second layer of desks, plants, railings and counters moves against the back wall as you walk past. Reflections strengthen at grazing angles. The buildings remain exterior scenery.

Each sandbag wall has three staggered rows. The lower bags spread out under load, and the top row follows the slope of the bags beneath it. The fabric gathers at tied corners and sags along the stitched edge. Both detail levels share the same placements. On MEDIUM and HIGH, concrete corners have chipped edges, the grid on each filled basket follows its bowed liner, and the cabinet doors and corrugated container walls catch the light on shallow dents.

The neighbouring blocks use distinct retail, office and residential façades. Stepped towers beyond the playable district continue the skyline while leaving the view under the bridge open. Office suites share a light temperature, with individual desk lights and downlights in the entrance halls. On MEDIUM and HIGH the glass projects the local reflection probe onto the surrounding frontages and adds drifting clouds from the sky field. The probe is static and excludes live actors. The park lanterns share one batch of camera-facing glows.

The two parks share an atlas generated at startup. It records water, wear, grass cover and light variation. Short grass, exposed soil, rain puddles and clusters of fallen leaves follow these values. The worn tracks are static. Walking never changes the collision surface. Foliage and tree shadows follow the same wind. As the camera moves, new cells of litter replace distant ones in two reusable draw buffers.

Compacted soil holds water in small irregular hollows. On MEDIUM and HIGH, clumps of soil break up the waterline. A damp film around each pool picks up soft sky light, while the standing water can reflect nearby scenery. Broken leaves and small stones collect in patches near the wet margins. Wet leaves sit flatter, and forked twigs occur more often under trees.

Trees have four branching patterns on MEDIUM and HIGH, and two on LOW. The main limbs fork at different heights. All detail levels keep the same 36 branch tips per tree. The closest trees add 360 individually shaped leaves per tree on MEDIUM and 1,440 on HIGH. Their shoots retract into the canopy as the camera approaches the 17 m or 25 m transition. A small overlap between the two switching distances prevents repeated mesh swaps.

On MEDIUM and HIGH, asymmetric leaves twist around their veins and the outer shoots droop. On HIGH, the closest trees have 80 forked shoots each. The two unequal twigs carry nine leaves apiece and a small tuft grows behind the leading leaves. The twigs and their leaves retreat towards the same branch junction at the detail transition. Light transmission depends on the estimated path through the crown towards the sun and the west windows. A wider texture filter reduces flickering along narrow edges, with softer highlights on partly covered pixels. HIGH uses segmented root flares and stores bark relief in the alpha channel of the existing texture. Changes in height perturb the surface normal where the bark is close enough to resolve.

The close grass layer adds clusters of folded broad leaves. Some blades arch back towards the ground, exposing a pale edge and a shaded underside. Taller stands have bowed seed heads. Grass thins and flattens along the path and puddle margins. Thin blades widen slightly and their highlights soften as they approach one screen pixel, accounting for resolution and zoom. Fine grains break up the exposed soil around the waterline.

The streets show the fighting. Shells have broken windows and stained facades, craters and rubble lie on the roads, and burnt cars smoke at several crossings. Their places come from the map, so they are the same in every game. None of it changes cover, collision or enemy routes.

Windows crack where a bullet meets the glass. Stone, glass, metal and earth each answer with their own dust and sound. Shots and blasts are synthesised in layers, echo off the towers, and grow duller and later with distance.

DUSK uses the simulation clock for passing gusts, drifting clouds, the flag, falling leaves and ripples on the Maple Garden pond. Pausing freezes the scene. Leaves start near tree crowns and settle into the ground cover. On MEDIUM and HIGH, dry leaves on the lawn rock around their stems and their contact shadows follow. Moisture and foot traffic damp this movement. Tall grass bends farther in the same gust. The wind, cloth and water use procedural motion. Individual particles have no collision response.

On MEDIUM and HIGH, isolated drops sometimes arrive in pairs. A shared slope function bends the local reflection and the screen-space rays as the rings spread across the wet ground. Shallow pools on the grass reflect the positions of the park lanterns even when the lights leave the screen. This narrow highlight approximates shelter with the baked ground map. It does not trace visibility to each fixture.

The first-person jacket has gathered cuffs, double stitching and a twill weave. The gloves have a leather grain, padded fingers and separate wrist straps. Turn right at the starting position to inspect the green utility cabinet. Its doors, vents and concrete plinth occupy the two adjacent tall crate cells, retaining the original step heights. Along the street, look for corrugated containers, weathered barriers, cars and city buses. Seats and reflections in vehicle windows are simulated in the glass shader. Vehicle plates and route signs are fictional.

The sandbags show raised hems, loose fibres at the ties and damp fabric near the ground. Short gathers fan out from the seams. The jacket cuffs have folded edges and the leather creases at the knuckles. The green cabinet collects rust around vents and chipped edges. Look for runoff under stone joints at City Hall and dust along the lower window seals. Short tracks cut through the wet lawn between the starting position and the park paths. The drainage texture breaks up the paint across the wider pedestrian crossings as well as along the edges.

With the HDR panorama loaded, two cloud layers move at different speeds. The lower bank picks up copper light around breaks in the clouds. Haze softens the skyline below the sun. The sky and the initial reflection bake share the same shader and noise texture. The reflection probe stays fixed as the clouds drift.

All DUSK presets bake light from the street and park fixtures and ground shading from nearby objects into a two-channel texture at startup. One sun direction aligns the sky panorama, window reflections, atmospheric glow and direct shadows. As the player walks, the shadow camera advances by whole texels along its own axes. On MEDIUM and HIGH, the ground shadow filter widens with the distance between the surface and the casting object. A static cubemap captured in all six directions inside the park supplies the local city reflection for windows and puddles.

On MEDIUM and HIGH, warm light from the west windows passes through the trees onto the starting lawn. An extra pass projects the trunks and moving leaves onto the lawn plane. It uses fixed middle-distance tree meshes so off-screen trees can still cast shadows. The grass and soil sample the same single-channel texture (1024 × 512 on MEDIUM, 1536 × 768 on HIGH). This approximates reflected light on the lawn only. The pass skips updates when simulation time is frozen or the player is far from the park.

MEDIUM and HIGH also approximate diffuse colour transfer with one 512 × 1024 RGBA8 texture baked at startup (about 2.67 MiB with mipmaps). One half stores ground colour under ambient and lamp light. The other records local colour from upright surfaces and foliage, with building heights in the alpha channel. Surface normals steer the sampling direction. Tree bark, fabric, paving, grass and façades pick up colour from their surroundings. The bake is static and excludes moving actors.

On WebGL 2 with `EXT_color_buffer_float`, MEDIUM and HIGH render an HDR frame with depth and water coverage. Short rays towards the sun add contact shadows. Puddles and the pond trace reflected rays through that same frame. Soft sunset light follows gaps in the buildings and trees. Distant scenery towards the edges of the view gradually softens beyond 37 metres. The centre and foreground stay in focus, and the HTML HUD remains separate. Without float rendering support, the game draws directly to the canvas.

The HDR highlight pass estimates single scattering in the damp air. It marches from the camera towards the first visible surface, checking the sun's shadow map at 12 points over at most 44 m on MEDIUM and 24 points over at most 46 m on HIGH. Air density falls with height. This runs at a quarter of the drawing buffer width and height, reusing the alpha channel of the bloom buffers. The final step applies the path length from full-resolution depth to protect nearby silhouettes. Beyond that range the city retains height-dependent atmospheric haze.

On MEDIUM and HIGH the lawn, roads, paint, kerbs and plazas share a shadow filter. The closest samples retain the contact edge. A wider footprint softens the shadow as the blocker gets farther away. The HDR pass estimates ambient occlusion over two distances from the same set of depth samples. A depth-aware filter keeps the narrow shadows in creases separate from broader shading at the foot of a wall.

The HDR camera meters the scene before bloom, with a little more weight near the centre. It averages log luminance on the GPU using two alternating 32 × 32 half-float targets with mipmaps. Exposure changes gradually with simulation time, limited to −0.34 to +0.30 stops. Pausing holds the reading. A clock reset or a jump of more than 0.35 seconds replaces it. The tone curve preserves detail in shaded fabrics and compresses bright reflections before the final sRGB conversion.

MEDIUM and HIGH antialias by accumulation. Each frame shifts the projection by less than one pixel, following an eight-step pattern, and blends 10% of the new image into the previous result. Up to 4,194,304 drawing-buffer pixels this replaces multisampling, which cost more than all other fullscreen passes together. Two half-float targets hold the accumulated colour and logarithmic depth (about 32 MiB at 1080p). Both desktop presets cap the drawing buffer at 3.4 million pixels, so a Retina display never loses antialiasing by choosing HIGH. Above the limit, and on the first frame after a cut, a spatial filter works along edges in a 3 × 3 neighbourhood instead.

The accumulated image is reprojected with camera motion and the nearest depth around each pixel, then limited to the colour spread of the new 3 × 3 neighbourhood. A five-tap Catmull–Rom reconstruction preserves detail and a mild sharpening pass restores local contrast. Hands and weapon stay fixed to the screen. New views, large lens changes and restarts exclude history. Pausing repeats the same offset and the same image. Each character's displacement is passed to the filter so that their pixels follow them. Swinging limbs and leaves have no motion vectors: where they leave the expected colour range, the new frame counts for more.

All DUSK desktop presets adapt the resolution like the mobile ones, in 10% steps down to 70%, when frames stay slower than 60 fps. A recovery that fails straight away waits longer before the next attempt. If fewer pixels do not help, the full size returns. Add `adaptive=0` to the address to pin the resolution for screenshots and measurements.

City Hall's upper windows project narrow bronze frames onto the glass and weight them by pixel coverage. This reduces shimmer at a distance at the cost of some relief when viewed from below. Opaque scenery writes depth before the wet lawn and road render. Fully transparent leaf texels and grass blades that have completely faded skip their remaining lighting work.

## Controls

| Key | Action | Key | Action |
|---|---|---|---|
| W A S D | Move | Left mouse | Fire |
| Shift + W | Sprint forward and exit crouch | Right mouse | Aim down sights |
| C / Ctrl | Toggle / hold crouch in Hybrid mode | R | Reload |
| Space | Jump once from standing or crouching | 1 / 2 / 3 / 4 / wheel | M16 / Beretta 92 / M24 / Desert Eagle |
| G | Grenade | B | Armory (shop) |
| Esc | Pause (resume or return to the main menu) | | |

**Crouch mode** is available on the main menu and pause screen. Hybrid is the default. Tap C to stay low while moving with WASD, then tap C again to stand. Hold either Ctrl for a temporary crouch. Releasing Ctrl preserves any crouch already toggled with C. Toggle makes both bindings switches. Hold makes both temporary. Use C on Windows and Linux to avoid the browser's Ctrl+W shortcut.

Forward sprint and a grounded jump clear the crouch, including a held Ctrl. Press the crouch key again to crouch during a sprint. Pausing or opening the shop releases held keys while retaining a toggled crouch. Changing the mode or starting a new game clears the toggle. A small figure beside health indicates crouching or sprinting on the ground.

The view lowers over 0.22 seconds, rises over 0.28 seconds and rises faster when running or jumping. Crouch movement tops out at 2.6 m/s with a shorter stride and less camera motion. Footsteps follow ground travel. DUSK adds quieter contact sounds, jacket movement and a landing sound. CLASSIC retains its original sound palette.

In DUSK, the hands shift slightly with each breath. Walking moves the elbows out of phase, crouching tucks them in and sprinting carries the arms lower across the view. The walking rhythm fades during a jump. The hands follow the body down on landing and rebound once before settling. These animations read the movement state without changing the camera, collision or controls.

Slides and the M16 bolt cycle with each shot and stay open on an empty magazine. In a reload the left hand brings a new magazine, and a reload from empty also closes the action. The right hand works the M24 bolt after each shot. These are visual only: ammunition, reload times and fire rates are unchanged.

Without Pointer Lock, moving the cursor turns the view and holding it near either side keeps turning. [`?nolock=1`](http://localhost:5273/?nolock=1) also enables this mode.

## What is in the game

- **Map** — A 400 × 400 m outdoor district with eight roads and 25 blocks. Landmarks include Taichung City Hall, the National Taichung Theater and Maple Garden.
- **Waves** — Six waves contain 80 units on Casual, 120 on Standard and 156 on Hardcore. The active limit is 10 on Casual and 14 otherwise. Three ground unit types share a rigged character model. Drones use a separate procedural model.
- **Enemy tactics** — Soldiers form squads of up to four. They run from cover to cover in turns, kneel or stand behind it and step out to fire. Part of a squad keeps the player busy while the rest goes round the side. They react to what they see and hear, tell nearby squads, and search behind cover when they lose the player. Near misses pin them, a wounded soldier falls back once and grenades scatter them. The settings are `TACTICS` in `src/config.js` and `shooters` in `src/difficulty.js`.
- **Retry Wave** — Casual grants two retries per run, Standard one and Hardcore none. A retry restores the wave start, including credits, loadout and pickups. Redeploy starts a fresh run on the same difficulty. Returning to the menu resets selection to Standard.
- **Supplies and rewards** — Earn credits during play. Press B to pause and shop from anywhere. A supply crate is available at the command post between waves.
- **Settings** — Graphics, crouch mode, mouse sensitivity, volume and mute preferences persist locally when browser storage is available. Returning to the main menu discards the current run.

## Project structure

The browser loads `src/main.js` through the import map in `index.html`. The entry module builds the map and navigation grid once, then passes the same map data to the selected scene builder. DUSK and CLASSIC share one WebGL rendering pipeline. The frame loop updates the simulation during play and draws the scene even when paused.

| Location | Responsibility |
|---|---|
| `index.html` | Menu, settings, HUD, styles, module import map and asset hashes |
| `src/main.js` | Startup, input, shared state, pickups, wave transitions and frame loop |
| `src/movement.js` | Crouch preferences, sprint and jump transitions, player movement, grounded gait and camera movement |
| `src/difficulty.js` | Difficulty profiles, wave budgets, pacing and checkpoint snapshots |
| `src/config.js` | Gameplay values, unit definitions, shop inventory, rewards, waves and radio lines |
| `src/map.js`, `src/core.js` | Seeded map layout, collision boxes, spatial index, ray queries and flow-field navigation |
| `src/graphics.js` | Graphics profiles, URL selection and saved preference |
| `src/world.js` | Shared WebGL renderer, camera, lighting, CLASSIC effects and CLASSIC scenery |
| `src/park.js`, `src/sunset.js`, `src/daylight.js` | DUSK scene assembly, phased asset loading, sun alignment, sky lighting and reflection maps |
| `src/canopy.js` | Moving tree shadows for the reflected light on the starting lawn |
| `src/bounce.js` | Local diffuse colour transfer between the ground, scenery and building façades |
| `src/irradiance.js` | Ground light map and variable shadow softness for soil, grass and asphalt |
| `src/lighting.js`, `src/optics.js`, `src/film.js`, `src/antialias.js` | HDR targets, ambient occlusion, contact shadows, water reflections, distance focus, sunset glow, exposure, colour grading and spatial and temporal anti-aliasing |
| `src/terrain.js`, `src/weather.js`, `src/turf.js` | Wet surfaces, shoreline, road paint, tileable noise and the two parks' local terrain data |
| `src/meadow.js`, `src/litter.js` | Pooled grass patches, blades bending in the wind, fallen leaves, branches and pebbles |
| `src/city.js`, `src/skyline.js`, `src/streets.js` | Building façades, landmarks, perimeter buildings, street signs, traffic signals and lighting |
| `src/trees.js`, `src/breeze.js` | Tree detail levels, shared wind, flag movement, falling leaves and dust |
| `src/props.js`, `src/prop-model.js` | Instanced scenery, shared mesh construction, and sandbags with distance-based detail |
| `src/fixtures.js`, `src/vehicles.js`, `src/car-body.js` | Cabinet, barriers, cargo, buses, and cars built from one continuous surface, intact or burnt out |
| `src/wreckage.js` | Broken facades, craters, rubble, glass, paper, standing fires and smoke. Looks only |
| `src/drone.js` | The attack drone |
| `src/far-shadow.js` | One fixed shadow map for the streets beyond the detailed one |
| `src/positions.js`, `src/street-fixtures.js` | Fighting positions: groups of cover on the map, and the models they add |
| `src/tactics.js`, `src/cover.js`, `src/npc-motion.js` | How enemies decide, where they can hide, and how they find their way |
| `src/enemies.js`, `src/weapons.js` | NPCs, skeleton animation, first-person rendering and game interactions |
| `src/effects.js` | DUSK muzzle flashes, tracers, casings, surface impacts, marks, explosions and view shake, all in fixed-size pools |
| `src/supplies.js` | DUSK ammo can, medical case and supply crate, with their ground rings |
| `src/arms.js` | DUSK sleeve and glove geometry, cloth and leather maps, 34-bone rig, pose blending and independent sleeve folds |
| `src/soldier-motion.js`, `src/soldier-gear.js` | Enemy hit reactions, kneeling, reloading and falls; kit for each soldier type |
| `src/weapon-action.js`, `src/weapon-hands.js` | Bolts, slides, magazines and the hands that work them; resting grips |
| `src/view-motion.js` | First-person breathing, stride, stance and sprint animation, airborne motion and landing recovery |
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

The Node.js checks include collision, cover occlusion, spatial indexing, map reachability, wave and shop data, the version stamp, first-person skin weights, frame-rate independence and repeat visits to the same grass patches. They also check branch tips across detail levels, sandbag placement and contact between rows, the gallery openings, light falloff, graphics fallbacks and render target sizing. The walking simulation exercises 15 spawn points against 60 player positions with collision enabled.

The optional desktop browser check uses Playwright and its Chromium build. Keep the local server running on port 5273 or set `GAME_URL` to its address. To run without installing test dependencies inside the project, point `PLAYWRIGHT_PATH` at an existing Playwright package. Otherwise install the test dependency locally. The suite includes `scripts/check-stance.mjs` for keyboard transitions, HUD state, pause and shop behaviour, mode switching and jump recovery. It also verifies preference persistence across a quality reload. The `scripts/check-view-motion.mjs` sequence checks wrist attachment, sleeve compression, pose changes, landing recovery and restart behaviour in camera space.

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:browser
```

For a one-minute camera route and matching screenshots use `ROUTE_SECONDS=60 CAPTURES=/tmp/last-block npm run test:browser`. The suite checks all four presets, standing spawn coordinates and field of view, pose changes, keyboard movement, shop, paused and resumed weather, ten restarts, character culling, resizing and a scripted six-wave win. Captures include `high-spawn.jpg` and closer views of City Hall, the park, street furniture and vehicles. Look for `high-cabinet.jpg`, `high-container.jpg`, `high-vehicle.jpg`, `high-bus.jpg`, `high-flag.jpg` and `high-pond.jpg`.

The MEDIUM and HIGH checks read back the tree shadow texture. They verify that the lawn has lit and shaded areas, that turning at frozen simulation time reuses the texture, and that wind changes the pattern. The HIGH check also inspects the contact shadow buffer and compares the same pond frame with reflections or distance filtering disabled when HDR is supported. Compare `high-canopy.jpg`, `high-sacks.jpg`, `high-basket.jpg`, `high-barrier.jpg` and `high-block.jpg` for foliage and prop geometry.

On both HDR presets the browser check compares the spawn view against fully blocked and fully exposed sunlight in the air, holding surface shading fixed. It then repeats the original frame to check for flicker at a fixed time. A separate probe reads the meter while looking down at the grass and up at the sky. It checks the initial response, the settled level and a frame with time held still.

On the HIGH HDR path, `scripts/check-motion.mjs` pans through 24 frames at a fixed simulation time. Each step shifts the middle of the image by a quarter pixel. The probe compares the mean absolute second difference of pixel luma before and after edge smoothing in three regions (tree canopy, windows and grass). It also checks the ratio of horizontal neighbour contrast to guard against excessive blur. The metric includes genuine edge motion. Use it with the screenshots and the separate frame-time samples. A second probe replays the final draw with history disabled. It checks that slow motion and settling use history, while a fast turn, a cut and a restart match the spatial filter alone.

The two five-second 14-character samples (MEDIUM and HIGH) and the optional MEDIUM camera path use real animation frames with pointer lock disabled. Setup and the initial frame interval are reported separately from steady-state frame times. The camera path defers wave spawning. The scripted win advances simulation time and removes opponents programmatically. Separate cases enable pointer lock and test missing terrain, a missing NPC model, unavailable float targets and a simulated WebGL 1 device.

To compare the frame cost of two builds, serve each on its own port and run `node scripts/bench.mjs <old url> <new url>`. It alternates between them so that background load affects both, and waits for the GPU after every frame. Read it as a comparison, not as a frame rate.

## Releasing a change

After editing `index.html`, JavaScript modules or runtime assets, regenerate the version stamp.

```bash
npm run stamp
```

The stamp script finds JavaScript files recursively under `src/` and `vendor/`, and supported asset types under `assets/`. It skips names beginning with a dot or underscore, including `assets/_wip/`. It writes hashed module URLs and asset versions into `index.html`. The menu build ID also reflects changes to the HTML and inline styles. Publish the refreshed HTML together with the files it references. The browser will request updated URLs once it receives the new HTML.

## Development notes

- Tune gameplay in `src/config.js`. Change map footprints, spawns and collision in `src/map.js`. Keep visual detail in the scenery modules so both graphics modes share the same navigation grid.
- Weapon models are built by `scripts/blender/m16.py`, `beretta92.py`, `m24.py` and `deserteagle.py`. For example, run `blender -b --factory-startup -P scripts/blender/m24.py -- assets/models/M24.glb`, then the stamp script. Add `--draft` to check shapes without baking the maps. Tested with Blender 5.2.
- The character model and animation mapping live in `SOLDIER` in `src/enemies.js`. First-person model and pose settings live in `VIEW` in `src/weapons.js` and in `ARMS` and `FP` in `src/weapon-hands.js`. Missing GLB files fall back to simple shapes.
- DUSK builds its own first-person rig before any character GLB loads. Its skinned mesh uses two sleeves, two wrists and three joints per finger. Two relative morph targets deform the fabric and normals independently, with the glove edges pinned at each wrist. The folds and finger flex are procedural and have no collision simulation. The same mesh survives view changes and restarts. CLASSIC retains the original arms extracted from the character on WebGL 2.
- To inspect the spawn view, open [DUSK](http://localhost:5273/?quality=medium&nolock=1) and [CLASSIC](http://localhost:5273/?quality=classic&nolock=1) and click **DEPLOY** in each. The main menu cameras differ. Compare the views from the same in-game position.
- In the browser console, `__game.profile` shows the active settings and `__game.S` shows the current run. Await `__game.assetsReady` for the start button and `__game.sceneryReady` for the remaining scenery work. During play, `__game.step(600)` simulates up to ten seconds and renders once at the end. Use live frames for performance measurements.

## Known limitations

- Desktop keyboard and mouse only. There are no touch controls or saved runs.
- The map has an invisible outer boundary and a single navigation layer. Building interiors are visual effects. Tree trunks stop bullets and people. Signs and lamps are decorative and have no colliders.
- Window reflections combine the sky, a simulated skyline and a fixed local capture. Moving objects can appear in water reflections within the current frame. Occluded surfaces and objects beyond the screen edge rely on the material's fallback reflections. Thin silhouettes can disappear or change at shallow angles.
- The first-person hands use authored pose targets and short blends. They have no per-finger collision simulation. Enemies kneel behind low cover but do not lean round corners: they step out.
- The tree canopy uses curved, alpha-tested leaf clusters. Individual sheets can be visible from close up. Mud and puddles are shaded on the existing ground plane and do not change navigation.
