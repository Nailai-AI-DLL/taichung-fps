// Independent visual layer. Navigation, physics and game rules always use MAP.
import * as THREE from '../vendor/three.module.min.js';
import { assetUrl, buildAtmosphere } from './world.js';
import { bakeGroundLight } from './irradiance.js';
import { canopyLight } from './canopy.js';
import { buildProps } from './props.js';
import { buildCity } from './city.js';
import { buildFires, buildWreckage, fireSites } from './wreckage.js';
import { buildStreets, parkLanterns } from './streets.js';
import { buildTerrain } from './terrain.js';
import { buildTrees } from './trees.js';
import { animateFlag, buildBreeze } from './breeze.js';
import { loadSky } from './sunset.js';
export { createSky } from './sunset.js';
export { createLighting } from './lighting.js';

export function buildPark(view, MAP, profile) {
  const {scene, sky, camera, renderer} = view;
  const loader = new THREE.TextureLoader();
  // Begin the panorama request before the CPU builds the city.
  const pending = [loadSky(view)], essential = [];
  function loadTexture(path, linear = false) {
    const texture = new THREE.Texture();
    texture.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    const color = linear ? [128,128,255] : path.includes('grass') ? [99,110,57] : [91,90,87];
    const placeholder = document.createElement('canvas');
    placeholder.width = placeholder.height = 1;
    const ctx = placeholder.getContext('2d');
    ctx.fillStyle = 'rgb(' + color + ')'; ctx.fillRect(0,0,1,1);
    texture.image = placeholder; texture.needsUpdate = true;
    const task = loader.loadAsync(assetUrl(path)).then(result => {
      // WebGL2 allocates immutable storage for the temporary one-pixel map.
      texture.dispose();
      texture.image = result.image; texture.needsUpdate = true;
    }).catch(err => console.warn('Using fallback for ' + path,err));
    if (!linear && path.includes('grass')) essential.push(task);
    pending.push(task);
    return texture;
  }
  const wetSky = { value: null };
  const probeReady = { value: false };
  const street = buildStreets(scene, MAP, profile);
  const park = parkLanterns(scene);
  const groundLight = {value:bakeGroundLight(MAP,street,park,profile.quality)};
  const canopy = canopyLight(MAP,profile.quality,view.bounce);
  const bounceLight = profile.quality==='low' ? null : {value:null};
  const options = {...profile, assetUrl, loadTexture, sky, wetSky, probeReady, groundLight, canopy, bounceLight};
  const updateGrass = buildTerrain(scene, MAP, options);
  const {rubble, wallAt} = buildCity(scene, MAP, options);
  buildWreckage(scene, MAP, {...options, rubble, sunOffset: view.sunOffset});
  buildProps(scene, MAP, options);
  const updateTrees = buildTrees(scene, MAP, options);
  // The camera, particles and actors can already be moving when textures arrive.
  const staticWorld = new Set(scene.children.filter(child => child !== camera));
  const {updateEnvironment: updateSmoke, flag} = buildAtmosphere(scene, true);
  const rippleFlag = animateFlag(flag);
  // Fires stay out of the reflections, which are captured once.
  const updateFires = buildFires(scene,MAP,profile,view.sunOffset);
  const updateBreeze = buildBreeze(scene,MAP,profile.quality);

  const detailed = Promise.all(pending).then(() => {
    if (profile.quality !== 'low') {
      // Capture the city once, before assigning the cubemap to the water.
      // Keep the first-person layer and current player out of the reflections.
      const probe = new THREE.WebGLCubeRenderTarget(profile.probe ?? (profile.quality === 'high' ? 512 : 256));
      const cube = new THREE.CubeCamera(.2, 1600, probe);
      const hidden = scene.children.filter(child => child.visible && !staticWorld.has(child));
      const target = renderer.getRenderTarget();
      const autoUpdate = renderer.shadowMap.autoUpdate;
      const time = sky.material.uniforms.cloudTime.value;
      try {
        for (const child of hidden) child.visible = false;
        renderer.shadowMap.autoUpdate = false;
        cube.position.set(MAP.playerStart.x, 1.67, MAP.playerStart.z);
        updateTrees(time,cube);
        view.farShadow?.bake(renderer);
        canopy?.update(renderer,time,cube.position);
        sky.position.copy(cube.position);
        cube.update(renderer, scene);
        wetSky.value = probe.texture;
        probeReady.value = true;
      } catch (err) {
        probe.dispose();
        console.warn('Using sky tint for water reflections', err);
      } finally {
        renderer.setRenderTarget(target);
        renderer.shadowMap.autoUpdate = autoUpdate;
        for (const child of hidden) child.visible = true;
        updateTrees(time,camera);
        sky.position.copy(camera.position);
      }
    }
  });
  return {
    ready: Promise.all(essential),
    detailed, canopy, wallAt, fires: fireSites(MAP), foregroundLight: {canopy,wetSky,probeReady},
    updateEnvironment(time) {
      sky.material.uniforms.cloudTime.value=time;
      updateSmoke(time);
      rippleFlag(time);
      updateBreeze(camera,time);
      updateFires(time);
      updateGrass(camera, time);
      updateTrees(time,camera);
      canopy?.update(renderer,time,camera.position);
    }
  };
}
