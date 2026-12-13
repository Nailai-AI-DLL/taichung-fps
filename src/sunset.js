// The same radiance function drives the visible sky and the prefiltered reflection probe.
import * as THREE from '../vendor/three.module.min.js';
import { RGBELoader } from '../vendor/loaders/RGBELoader.js';
import { assetUrl } from './world.js';
import { panoramaGLSL } from './daylight.js';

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
      ${panoramaGLSL}
      void main() {
        vec3 ray = normalize(direction);
        float angle = skyAngle(ray);
        float h = max(ray.y, 0.);
        float forward = pow(max(0.,cos(angle)), 5.);
        float twilight = forward * exp(-abs(h - .2) * 5.);
        vec3 c = mix(vec3(.58,.35,.23), vec3(.062,.105,.22), smoothstep(0.,.7,h));
        if (loaded) {
          vec3 raw = texture2D(panorama, panoramaUV(angle,h)).rgb;
          // A higher deck seen through breaks in the low, receding bank.
          // Project both in world space so neither rotates with the camera.
          vec2 wind=vec2(.00063,.00017)*cloudTime;
          vec2 upper=ray.xz*(.28/(h+.23))-wind*.49;
          vec2 lower=ray.xz*(.43/(h+.15))-wind;
          float deck=texture2D(clouds,upper,1.6).r;
          float billow=texture2D(clouds,lower*.51+.13,1.3).r;
          float fringe=texture2D(clouds,lower*1.27,.69).r;
          float wisp=texture2D(clouds,lower*3.76+wind*.31,.67).r;
          float mass=(billow-.5)*.74+(fringe-.5)*.5+(wisp-.5)*.19;
          // Keep detail within the bright slit on the horizon. The tiny
          // solar core stays above display white for the bloom and probe.
          vec3 gain=mix(vec3(.076,.036,.048),vec3(.034,.042,.074),smoothstep(.13,.44,h));
          vec3 clear=1.-exp(-raw*gain);
          float veil=smoothstep(.4,.67,deck+.09*mass);
          vec3 slate=mix(vec3(.119,.138,.19),vec3(.026,.038,.077),smoothstep(.31,.69,deck));
          clear=mix(clear,slate+twilight*vec3(.46,.159,.064),.48*veil);
          float distanceToEdge=mass+.46*smoothstep(.07,.36,h)-.196;
          float shade=smoothstep(-.057,.086,distanceToEdge);
          float ridge=smoothstep(.035,.37,distanceToEdge+.32*(deck-.5));
          vec3 storm=mix(vec3(.105,.112,.163),vec3(.024,.034,.061),ridge);
          storm*=.77+.46*fringe;
          float copper=exp(-12.*abs(distanceToEdge))*twilight*(1.-smoothstep(.23,.43,h));
          storm+=vec3(.47,.156,.086)*copper;
          c=mix(clear,storm,shade);
          c+=vec3(.71,.256,.107)*copper*exp(-19.*abs(distanceToEdge));
          c+=min(raw*.00076,vec3(2.2,1.21,.58))*(1.-shade)*(.94-.55*veil);
          // Extinction through the deepest band of humid air, below the
          // sun. It obscures the panoramic highlight at the skyline.
          vec3 horizon=mix(vec3(.132,.135,.18),vec3(.44,.199,.14),forward);
          c=mix(c,horizon,.92*(1.-smoothstep(.044,.175,h)));
        }
        c += vec3(.046,.018,.015)*twilight*(1.-smoothstep(.16,.39,h));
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
