// Static incident light on the ground. Bake in map coordinates so a lamp
// continues to light the grass even after its bulb has left the screen.
import * as THREE from '../vendor/three.module.min.js';

const span = 416; // 400 m district with an unlit margin

export function bakeGroundLight(map, street, park, quality) {
  const size = quality === 'low' ? 512 : 1024;
  const scale = size/span, half = size/2;
  const bytes = new Uint8Array(size*size*2);
  // R = fraction of blocked skylight. G = diffuse light from warm fixtures.
  // Only touch the texels inside each light or shadow's bounding rectangle.
  function paint(x,z,w,d,r,channel,strength) {
    const cx = x*scale+half-.5, cz = z*scale+half-.5;
    const rx = w*.5*scale, rz = d*.5*scale, range = r*scale;
    const lastX = Math.min(size-1,Math.floor(cx+rx+range));
    const lastZ = Math.min(size-1,Math.floor(cz+rz+range));
    const firstX = Math.max(0,Math.ceil(cx-rx-range));
    for (let j=Math.max(0,Math.ceil(cz-rz-range));j<=lastZ;j++) {
      const dz = Math.max(0,Math.abs(j-cz)-rz);
      for (let i=firstX;i<=lastX;i++) {
        const dx = Math.max(0,Math.abs(i-cx)-rx);
        const t = (dx*dx+dz*dz)/(range*range);
        if (t>=1) continue;
        const k = 2*(j*size+i)+channel;
        const energy = strength*(1-t)*(1-t)/(1+4*t);
        bytes[k] += Math.round((255-bytes[k])*energy);
      }
    }
  }
  for (const {x,z,w,d,style} of map.buildings) {
    paint(x,z,w,d,9,0,.47);
    if (style==='gov') {
      // Recessed entrance canopies on each face of the two wings.
      for (const side of [-1,1]) {
        paint(x,z+side*(d/2+1.7),w*.34,1,7,1,.79);
        paint(x+side*(w/2+1.7),z,1,d*.34,7,1,.79);
      }
    } else paint(x,z,w,d,3.8,1,.17);
  }
  for (const {x,z,w,d,h} of map.props) {
    paint(x,z,w*.92,d*.92,Math.min(2.6,.63+.64*h),0,.65);
  }
  for (const {x,z,s} of map.trees) {
    paint(x,z,0,0,6.2*s,0,.32);
    paint(x,z,0,0,1.9*s,0,.57);
  }
  for (const [x,z] of street) paint(x,z,0,0,10,1,.52);
  for (const [x,z] of park) paint(x,z,0,0,4.9,1,.95);
  const texture = new THREE.DataTexture(bytes,size,size,THREE.RGFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export const groundGLSL = `
  uniform sampler2D groundLight;
  vec2 illumination(vec2 xz) {
    return texture2D(groundLight,xz/${span}. + .5).rg;
  }
  vec3 litSurface(vec3 lit, vec3 base, vec2 light) {
    return lit*(1.-light.r*vec3(.89,.83,.73)) + base*light.g*vec3(1.08,.49,.145);
  }
`;
