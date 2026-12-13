// The same radiance function drives the visible sky and the prefiltered reflection probe.
import * as THREE from '../vendor/three.module.min.js';
import { RGBELoader } from '../vendor/loaders/RGBELoader.js';
import { assetUrl } from './world.js';

export function createSky() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { clouds: { value: null }, panorama: { value: null }, loaded: { value: false }, cloudTime:{value:0} },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform sampler2D panorama;
      uniform bool loaded;
      uniform sampler2D clouds;
      uniform float cloudTime;
      void main() {
        vec3 ray = normalize(direction);
        // Align the HDR sun (u=.600, elevation 6°) with the opening beneath the bridge.
        float angle = atan(ray.x, -ray.z) + 0.105;
        float h = max(ray.y, 0.);
        float skyV = asin(h) * .31831 + .5;
        float forward = pow(max(0.,cos(angle)), 5.);
        float twilight = forward * exp(-abs(h - .2) * 5.);
        vec3 c = mix(vec3(.58,.35,.23), vec3(.062,.105,.22), smoothstep(0.,.7,h));
        if (loaded) {
          vec3 raw = texture2D(panorama, vec2(fract(.600 + angle * .159155), skyV)).rgb;
          // Keep the sunset's dynamic range for reflections, and retain detail in the blue hour sky.
          vec3 gain = mix(vec3(.125,.093,.092),vec3(.04,.046,.078),smoothstep(.10,.42,h));
          c = 1. - exp(-raw * gain);
          // Ragged bottom edge of a retreating cloud bank, with a copper rim.
          vec2 uv = ray.xz / (h + .15) * .39 - cloudTime*vec2(.00069,.00021);
          // Break the mottled cloud texture into broad cooler masses,
          // retaining the narrow backlit front at the underside of the bank.
          float cover = texture2D(clouds, uv,1.24).r + .16*texture2D(clouds, uv*3.51,.75).r + .075;
          float bank = texture2D(clouds, uv*.64 + .13).r;
          // Shadow the high part of the skyline while retaining a narrow
          // break in the cloud along the sunlit rooflines.
          float distanceToEdge = cover + .40*smoothstep(.026,.365,h) + .37*(bank-.5) - .771;
          distanceToEdge += forward*.082*smoothstep(.142,.29,h);
          float shade = smoothstep(-.021,.125,distanceToEdge);
          vec3 storm = mix(vec3(.102,.118,.17),vec3(.009,.015,.04),smoothstep(.5,.91,cover+.41*(bank-.5)));
          storm += vec3(.46,.14,.054)*twilight*exp(-abs(distanceToEdge)*12.);
          c = mix(c,storm,shade);
          c += vec3(1.26,.49,.18)*twilight*smoothstep(.13,.72,forward)*exp(-abs(distanceToEdge)*28.);
          c += min(raw * .0015,vec3(.64,.36,.16)) * (1.-shade);
        }
        c += vec3(.076,.021,.012) * twilight * (1.-.72*smoothstep(.2,.44,h));
        c = mix(c, vec3(.080,.069,.062), smoothstep(0.,.38,-ray.y));
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}

export async function loadSky({renderer, sky, bakeSky}) {
  if (!renderer.capabilities.isWebGL2) return;
  try {
    const texture = await new RGBELoader().loadAsync(assetUrl('assets/terrain/sunset.hdr'));
    texture.wrapS = THREE.RepeatWrapping;
    sky.material.uniforms.panorama.value = texture;
    sky.material.uniforms.loaded.value = true;
    bakeSky();
  } catch (err) { console.warn('Using the procedural dusk sky', err); }
}
