import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';

// The material's probe and the screen-space ray must bend together. Evaluate
// both in metres, on the simulation clock, even when the camera is turning.
export const waterGLSL = `
  vec3 dropWave(vec2 rel, float age) {
    if (age<=0. || age>=1.) return vec3(0.);
    float r=max(.001,length(rel));
    float offset=r-.273*age;
    float front=smoothstep(-.174,-.031,offset)*(1.-smoothstep(.0,.041,offset));
    float envelope=front*smoothstep(.0,.09,age)*(1.-smoothstep(.28,1.,age));
    envelope*=smoothstep(.001,.019,r);
    // The leading crest opens out as it travels away from the impact.
    float phase=offset*(112.-31.*age);
    return vec3(.053*rel/r*cos(phase),max(0.,sin(phase)))*envelope;
  }
  vec3 capillary(vec2 xz,float seconds,float distanceToEye) {
    float range=1.-smoothstep(4.8,12.,distanceToEye);
    if (range<=0.) return vec3(0.);
    vec2 p=xz+vec2(0.,.5), cell=floor(p);
    float seed=fract(dot(cell,fract(cell.yx*vec2(.1227,.1179)+vec2(.629,.395))));
    float rate=.25+.28*seed;
    float cycle=seconds*rate+seed*17.1;
    float age=fract(cycle)/rate;
    if (age>=1.31) return vec3(0.);
    vec2 shift=fract((floor(cycle)+seed*32.)*vec2(.537,.713))-.5;
    // Both centres stay at least .34 m from the tile boundary. Even the
    // outer crest dies inside the cell, so neighbouring cells cost no taps.
    vec2 rel=fract(p)-.5;
    vec3 wave=dropWave(rel-.31*shift,age);
    if (shift.x>0.) wave+=.59*dropWave(rel-.23*shift.yx,age-.31);
    return wave*range;
  }
  vec3 waterSlope(sampler2D field,vec2 xz,float seconds,float distanceToEye) {
    float lod=smoothstep(3.,29.,distanceToEye)*3.;
    vec2 flow=textureLod(field,xz*vec2(.061,.153)-seconds*vec2(.012,.007),.45+lod).gb;
    vec2 chop=textureLod(field,xz*.27-seconds*vec2(.025,.012),1.+lod).gb;
    vec2 tilt=(flow-.5)*vec2(.048,.074)+(chop-.5)*.044;
    vec3 rings=capillary(xz,seconds,distanceToEye);
    rings.xy+=tilt*(.49+1.08*gustAt(xz,seconds));
    return rings;
  }
`;

// Tileable, low-frequency elevation shared by clouds, wetness and the tuft placement.
export function createField() {
  const rng = mulberry32(27), res = 512, data = new Uint8Array(res * res);
  const fields = [8, 16, 32, 64, 128, 256].map(n => Float32Array.from({length:n*n}, rng));
  const smooth = x => x*x*(3-2*x);
  const mix = (a,b,t) => a + (b-a)*t;
  function sample(field, n, x, z) {
    const ix = Math.floor(x), iz = Math.floor(z), fx = smooth(x-ix), fz = smooth(z-iz);
    const a = (ix & (n-1)), b = (ix+1) & (n-1), r = (iz & (n-1))*n, s = ((iz+1) & (n-1))*n;
    return mix(mix(field[r+a],field[r+b],fx),mix(field[s+a],field[s+b],fx),fz);
  }
  for (let z=0;z<res;z++) for(let x=0;x<res;x++) {
    let v=0, sum=0;
    for (let i=0;i<fields.length;i++) {
      const n = 8 << i, weight = 1/(1+i);
      v += weight * sample(fields[i], n, x*n/res, z*n/res);
      sum += weight;
    }
    data[z*res+x] = Math.round(255*v/sum);
  }
  // Keep the CPU height field identical to R for meadow placement and clouds.
  // GB are periodic slopes sampled by wet surfaces and A is fine soil grain.
  const pixels = new Uint8Array(data.length * 4), mask = res - 1;
  const slope = d => Math.max(0, Math.min(255, 128 + d * 4));
  for (let z=0;z<res;z++) for(let x=0;x<res;x++) {
    const i=z*res+x;
    pixels[i*4] = data[i];
    pixels[i*4+1] = slope(data[z*res+((x+1)&mask)]-data[z*res+((x-1)&mask)]);
    pixels[i*4+2] = slope(data[((z+1)&mask)*res+x]-data[((z-1)&mask)*res+x]);
    pixels[i*4+3] = Math.floor(256*rng());
  }
  const texture = new THREE.DataTexture(pixels, res, res, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
  return { texture, at: (x,z) => sample(data,res,x*res/27,z*res/20)/255 };
}
