import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';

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

