import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';

// Each lawn has a separate tile in the same atlas. The tiled drainage noise
// alone would repeat every 27 m. Add broad contours, wear at actual tree
// roots and prop bases, and compacted paths through the park. Grass, loose
// leaves and the surface shader all sample these same four quantities.
export function createTurf(map, field, quality) {
  const plots = map.blocks.filter(b => b.green);
  const width = quality==='low' ? 512 : 1024, rows = width/2;
  const height = rows*plots.length, border = 3;
  const pixels = new Uint8Array(width*height*4);
  const clamp = x => Math.max(0,Math.min(1,x));
  const byte = value => Math.round(255*clamp(value));
  const sample = field.at;
  const {x:cx,z:cz} = map.playerStart;
  const tiles = plots.map(({x0,x1,z0,z1},i) => ({
    x0,x1,z0,z1, top:i*rows,
    sx:(width-2*border-1)/(x1-x0), sz:(rows-2*border-1)/(z1-z0)
  }));

  for (const {x0,x1,z0,z1,sx,sz,top} of tiles) {
    // Painted falloffs are evaluated only over the relevant texels. Extend
    // the atlas beyond each lawn by a few texels for oblique filtering.
    const pressure = new Float32Array(width*rows);
    const pools = new Float32Array(width*rows);
    function press(buffer,x,z,w,d,rx,rz,strength) {
      const xMid = border+(x-x0)*sx, zMid = border+(z-z0)*sz;
      const ax = Math.floor(xMid-(w*.5+rx)*sx), bx = Math.ceil(xMid+(w*.5+rx)*sx);
      const az = Math.floor(zMid-(d*.5+rz)*sz), bz = Math.ceil(zMid+(d*.5+rz)*sz);
      for (let j=Math.max(0,az);j<=Math.min(rows-1,bz);j++) {
        const dz = Math.max(0,Math.abs(j-zMid)/sz-d*.5)/rz;
        for (let i=Math.max(0,ax);i<=Math.min(width-1,bx);i++) {
          const dx = Math.max(0,Math.abs(i-xMid)/sx-w*.5)/rx;
          const t = Math.max(0,1-dx*dx-dz*dz);
          buffer[j*width+i] += t*t*strength;
        }
      }
    }
    for (const {x,z,s} of map.trees) press(pressure,x,z,0,0,1.48*s,1.33*s,1.06);
    for (const {x,z,w,d} of map.props) press(pressure,x,z,w,d,.97,.89,.52);
    const park = cx>x0 && cx<x1 && cz>z0 && cz<z1;
    if (park) {
      // Scuffs accumulate where the walk narrows between the two low walls.
      // Broken patches span several strides. A second, smaller depression
      // at the toe overlaps the heel and catches rain on compacted soil.
      // Work in metres so the LOW atlas follows the same paths.
      const rand=mulberry32(8675);
      function traffic(x,z,dx,dz,strength) {
        const len=Math.hypot(dx,dz), tx=dx/len, tz=dz/len;
        let side=1;
        for (let t=.2;t<len;t+=.47+rand()*.34) {
          side=-side;
          const bend=.31*Math.sin(.83*t)+side*(.09+.16*rand());
          const px=cx+x+t*tx+tz*bend, pz=cz+z+t*tz-tx*bend;
          const load=strength*(.26+.74*rand());
          if (rand()<.19) continue;
          press(pressure,px,pz,0,0,.39+.21*rand(),.4+.28*rand(),.45*load);
          press(pressure,px,pz,0,0,.18,.18,.83*load);
          press(pressure,px+.15*tx,pz+.15*tz,0,0,.21,.21,load);
        }
      }
      traffic(-.75,4.8,1.49,-25,.54);
      traffic(-2.35,.37,2.28,-7.56,.46);
      traffic(-5.18,-4.44,10.36,-.19,.45);
      // Local hollows in the trodden ground on either side of the footpath.
      press(pools,cx-4.56,cz-4.63,.16,0,.84,.53,.165);
      press(pools,cx-4.98,cz-4.32,0,0,.47,.28,.088);
      press(pools,cx-1.52,cz-3.14,.25,0,.88,.54,.224);
      press(pools,cx-1.13,cz-2.94,0,.04,.59,.31,.074);
      press(pools,cx+.57,cz-6.5,0,0,1.1,.72,.076);
    }
    for (let j=0;j<rows;j++) {
      const z = z0+(j-border)/sz;
      const path = cx+1.17*Math.sin((z-cz)*.39)+.75*Math.sin((z-cz)*.16);
      for (let i=0;i<width;i++) {
        const x = x0+(i-border)/sx;
        const k = j*width+i, dst = (k+width*top)*4;
        const slope = sample(x*.34+13,z*.42+4)-.5;
        const rough = sample(x*2.63-z*.41,z*2.04+x*.33)-.5;
        const growth = sample(x*1.14+4.8,z*1.66)-.5;
        const base = sample(x,z);
        const stripe = sample(x*.51-z*.21,z*1.76+3)-.5;
        const trail = park ? clamp(1-Math.abs(x-path+rough*1.06)/1.03) : 0;
        const wear = clamp(pressure[k]+trail*(.28+.57*stripe)+.21+1.39*rough-.76*growth+.49*slope);
        // Shallow water follows the small furrows in compacted earth.
        // Leave occasional humps of coarse grass above the water line.
        const hollow = pools[k];
        const retention = clamp(2.3*(base-.45)+wear*.58+hollow*4);
        const furrow = retention*(.126*stripe-.079*growth+.061*rough);
        const wet = .429+.67*(base-.5)+.245*slope+.18*rough+.102*wear+hollow+furrow;
        pixels[dst] = byte(wet);
        pixels[dst+1] = byte(wear);
        pixels[dst+2] = byte(.64+1.01*growth-.78*wear-.5*slope+rough*.58);
        pixels[dst+3] = byte(.5+stripe*1.41+.76*slope+.33*rough);
      }
    }
  }
  const texture = new THREE.DataTexture(pixels,width,height);
  texture.generateMipmaps = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  function tileAt(x,z) {
    return tiles.find(b=>x>=b.x0 && x<=b.x1 && z>=b.z0 && z<=b.z1);
  }
  // Vertex attributes refer to texel centres. The thin street median has
  // no atlas tile and uses the original drainage texture.
  function uv(x,z) {
    const b=tileAt(x,z);
    return b ? [(border+.5+(x-b.x0)*b.sx)/width,
      (b.top+border+.5+(z-b.z0)*b.sz)/height] : [-1,-1];
  }
  function at(x,z) {
    const b=tileAt(x,z);
    if (!b) return {wet:sample(x,z),wear:0,cover:.5,light:.5};
    const u=border+(x-b.x0)*b.sx, v=b.top+border+(z-b.z0)*b.sz;
    const i=Math.floor(u), j=Math.floor(v), dx=u-i, dz=v-j;
    const k=(j*width+i)*4, step=width*4;
    function read(n) {
      const p=k+n;
      return ((pixels[p]*(1-dx)+pixels[p+4]*dx)*(1-dz)
        +(pixels[p+step]*(1-dx)+pixels[p+step+4]*dx)*dz)/255;
    }
    return {wet:read(0),wear:read(1),cover:read(2),light:read(3)};
  }
  return {texture,at,uv};
}
