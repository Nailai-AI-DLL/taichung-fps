// Shadows of the whole district, for everything beyond the moving shadow map around the player.
// The sun never moves and neither do the buildings, so one rendering lasts for the session.
import * as THREE from '../vendor/three.module.min.js';

// The far map belongs to a second directional light with no brightness of its own. three.js then supplies the
// texture and the matrix to every material. The first light takes the far result where its own map ends.
const start = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
let patched = false;
export function patchFarShadow(chunks = THREE.ShaderChunk) {
  if (patched && chunks === THREE.ShaderChunk) return;
  const source = chunks.lights_fragment_begin, at = source.indexOf(start);
  const loop = source.lastIndexOf('directionalLight = directionalLights[ i ];', at);
  const lit = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const end = source.indexOf(lit, at);
  if (at < 0 || loop < 0 || end < 0) throw new Error('three.js changed its light loop');
  const body = source.slice(loop, end + lit.length);
  const stop = body.indexOf(': 1.0;') + 6;
  chunks.lights_fragment_begin = source.slice(0, loop) + `#if NUM_DIR_LIGHT_SHADOWS < 2 || UNROLLED_LOOP_INDEX != 1
		` + body.slice(0, stop) + `
		#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
		if ( directLight.visible && receiveShadow ) {
			vec2 rim = min( vDirectionalShadowCoord[ 0 ].xy, 1. - vDirectionalShadowCoord[ 0 ].xy );
			float inside = smoothstep( 0., .073, min( rim.x, rim.y ) );
			if ( inside < 1. ) directLight.color *= max( inside, farSun( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, vDirectionalShadowCoord[ 1 ].xyz ) );
		}
		#endif` + body.slice(stop) + `
		#endif` + source.slice(end + lit.length);
  chunks.shadowmap_pars_fragment += `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
	// Four comparisons, weighted by the position inside the texel.
	float farSun( sampler2D atlas, vec2 size, vec3 p ) {
		if ( p.x <= 0. || p.y <= 0. || p.x >= 1. || p.y >= 1. || p.z >= 1. ) return 1.;
		vec2 t = p.xy * size - .5, f = fract( t ), base = ( floor( t ) + .5 ) / size, d = 1. / size;
		float z = p.z - .0011;
		vec4 open = vec4( step( z, unpackRGBAToDepth( texture2D( atlas, base ) ) ),
			step( z, unpackRGBAToDepth( texture2D( atlas, base + vec2( d.x, 0. ) ) ) ),
			step( z, unpackRGBAToDepth( texture2D( atlas, base + vec2( 0., d.y ) ) ) ),
			step( z, unpackRGBAToDepth( texture2D( atlas, base + d ) ) ) );
		return mix( mix( open.x, open.y, f.x ), mix( open.z, open.w, f.x ), f.y );
	}
#endif`;
  if (chunks === THREE.ShaderChunk) patched = true;
}

// Bounds of the district as seen from the sun: [left, right, bottom, top] in metres around the origin.
export function farBounds(direction, half, height) {
  const d = new THREE.Vector3().copy(direction).normalize(), right = new THREE.Vector3(0, 1, 0).cross(d).normalize();
  const up = d.clone().cross(right), out = [Infinity, -Infinity, Infinity, -Infinity], p = new THREE.Vector3();
  for (const x of [-half, half]) for (const y of [0, height]) for (const z of [-half, half]) {
    p.set(x, y, z);
    const a = p.dot(right), b = p.dot(up);
    out[0] = Math.min(out[0], a); out[1] = Math.max(out[1], a); out[2] = Math.min(out[2], b); out[3] = Math.max(out[3], b);
  }
  return out;
}

export function createFarShadow(scene, direction, size) {
  patchFarShadow();
  const sun = new THREE.DirectionalLight(0x000000, 1), camera = sun.shadow.camera, reach = 420;
  sun.name = 'far-sun'; sun.castShadow = true;
  sun.position.copy(direction).normalize().multiplyScalar(reach);
  [camera.left, camera.right, camera.bottom, camera.top] = farBounds(direction, 206, 125);
  camera.near = 1; camera.far = reach * 2;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.autoUpdate = false;
  // A first map for the opening frames. bake() replaces it once every tree is in place.
  sun.shadow.needsUpdate = true;
  scene.add(sun, sun.target);
  return {
    light: sun,
    // Draw the map once more. The caller hides whatever moves.
    bake(renderer) {
      const main = scene.children.filter((o) => o.isDirectionalLight && o.castShadow && o !== sun);
      const held = main.map((o) => o.shadow.autoUpdate);
      for (const o of main) o.shadow.autoUpdate = false;
      sun.shadow.needsUpdate = true;
      const target = renderer.getRenderTarget(), automatic = renderer.shadowMap.autoUpdate, pixel = new THREE.WebGLRenderTarget(1, 1), eye = new THREE.PerspectiveCamera();
      eye.position.y = 900; eye.updateMatrixWorld();
      renderer.shadowMap.autoUpdate = true;
      renderer.setRenderTarget(pixel);
      renderer.render(scene, eye);
      renderer.setRenderTarget(target); pixel.dispose();
      renderer.shadowMap.autoUpdate = automatic;
      main.forEach((o, i) => { o.shadow.autoUpdate = held[i]; });
    },
  };
}
