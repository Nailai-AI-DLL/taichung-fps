// Static incident light on the ground. Bake in map coordinates so a lamp
// continues to light the grass even after its bulb has left the screen.
import * as THREE from '../vendor/three.module.min.js';

export const lightSpan = 416; // 400 m district with an unlit margin

export function bakeGroundLight(map, street, park, quality) {
  const size = quality === 'low' ? 512 : 1024;
  const scale = size/lightSpan, half = size/2;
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
    paint(x,z,w,d,1.45,0,.57);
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
    // A narrow umbra anchors the base even outside the live shadow atlas.
    // Leave the broad penumbra around it for the taller walls.
    paint(x,z,w*.99,d*.99,.53,0,.54);
  }
  for (const {x,z,s} of map.trees) {
    paint(x,z,0,0,6.2*s,0,.32);
    paint(x,z,0,0,1.9*s,0,.57);
  }
  for (const [x,z] of street) paint(x,z,0,0,10,1,.52);
  for (const [x,z] of park) {
    paint(x,z,.19,.19,.62,0,.79);
    paint(x,z,0,0,4.9,1,.84);
  }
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
    return texture2D(groundLight,xz/${lightSpan}. + .5).rg;
  }
  vec3 litSurface(vec3 lit, vec3 base, vec2 light) {
    return lit*(1.-light.r*vec3(.89,.83,.73)) + base*light.g*vec3(1.08,.49,.145);
  }
`;

// The park receives both very close shadows (bag seams, stems) and the long
// silhouette of City Hall. Search the directional depth atlas for blockers.
// The further the blocker is from the receiver, the wider the sun disk looks
// on the ground. No additional scene pass or shadow texture is needed.
export function softenGroundSun(shader,quality) {
  if(quality==='low') return;
  const samples=quality==='high' ? 15 : 9;
  shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',`
    #define getShadow originalShadow
    #include <shadowmap_pars_fragment>
    #undef getShadow
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      float getShadow(sampler2D atlas, vec2 size, float bias, float radius, vec4 coord) {
        vec3 p=coord.xyz/coord.w;
        p.z+=bias;
        vec2 border=min(p.xy,1.-p.xy);
        float edge=min(border.x,border.y);
        if(edge<=0. || p.z<=0. || p.z>=1.) return 1.;
        float fade=smoothstep(.005,.073,edge);
        vec2 tap=vec2(.004,0.);
        float blocker=0.;
        float weight=0.;
        for(int i=0;i<5;i++) {
          vec2 st=p.xy+(i==0 ? vec2(0.) : tap);
          float delta=p.z-unpackRGBAToDepth(texture2D(atlas,st));
          float present=smoothstep(.001,.013,delta);
          blocker+=max(0.,delta)*present;
          weight+=present;
          tap=vec2(-tap.y,tap.x);
        }
        float width=.018*blocker/max(1.,weight);
        if (width<1.45/size.x) {
          return mix(1.,originalShadow(atlas,size,bias,radius,coord),fade);
        }
        // Fixed disk in light space avoids swimming at distant edges.
        vec2 dir=vec2(1.,0.);
        float sun=0.;
        for(int i=0;i<${samples};i++) {
          float r=sqrt((float(i)+.5)/${samples}.);
          vec2 st=p.xy+dir*width*r;
          sun+=texture2DCompare(atlas,st,p.z);
          dir=mat2(-.737369,.675490,-.675490,-.737369)*dir;
        }
        return mix(1.,sun/${samples}.,fade);
      }
    #endif
  `);
}
