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
  function paint(x,z,w,d,r,channel,strength,wall=false) {
    const cx = x*scale+half-.5, cz = z*scale+half-.5;
    const rx = w*.5*scale, rz = d*.5*scale, range = r*scale;
    const lastX = Math.min(size-1,Math.floor(cx+rx+range));
    const lastZ = Math.min(size-1,Math.floor(cz+rz+range));
    const firstX = Math.max(0,Math.ceil(cx-rx-range));
    for (let j=Math.max(0,Math.ceil(cz-rz-range));j<=lastZ;j++) {
      const insetZ = rz-Math.abs(j-cz), dz = Math.max(0,-insetZ);
      for (let i=firstX;i<=lastX;i++) {
        const insetX = rx-Math.abs(i-cx), dx = Math.max(0,-insetX);
        const t = (dx*dx+dz*dz)/(range*range);
        if (t>=1) continue;
        const k = 2*(j*size+i)+channel;
        let energy = strength*(1-t)*(1-t)/(1+4*t);
        if (wall && t>0) {
          // A long facade blocks less sky at its ends. Estimate the
          // projected extent of the nearer end around a convex corner.
          const along=Math.max(0,insetX,insetZ);
          energy *= .5+.5*along/Math.sqrt(along*along+dx*dx+dz*dz+.25);
        }
        bytes[k] += Math.round((255-bytes[k])*energy);
      }
    }
  }
  for (const {x,z,w,d,style} of map.buildings) {
    paint(x,z,w,d,10.5,0,.49,true);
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
    paint(x,z,w*.92,d*.92,Math.min(3,.69+.91*h),0,.61,true);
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

// Reuse the same depth comparisons for estimating caster distance and
// filtering the shadow. Three nested footprints keep the sample positions
// fixed in light space as a different leaf or branch becomes the blocker.
export function softenGroundSun(shader,quality) {
  if(quality==='low') return;
  const samples=quality==='high' ? 6 : 4;
  shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',`
    #define getShadow originalShadow
    #include <shadowmap_pars_fragment>
    #undef getShadow
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      // x = blocked fraction, y = blocker separation in light depth.
      vec2 obstruction(sampler2D atlas, vec2 st, float depth) {
        float gap=depth-unpackRGBAToDepth(texture2D(atlas,st));
        return vec2(1.-step(gap,0.),max(0.,gap));
      }
      // Two filters share the same 4 x 4 neighbourhood. Linear weights
      // keep the shadow continuous when the footprint crosses a texel.
      vec4 contactWeights(float f) {
        return vec4(1.-f,2.-f,1.+f,f)*.25;
      }
      vec4 spreadWeights(float f) {
        return vec4(1.-f,1.,1.,f)/3.;
      }
      float getShadow(sampler2D atlas, vec2 size, float bias, float radius, vec4 coord) {
        vec3 p=coord.xyz/coord.w;
        p.z+=bias;
        vec2 border=min(p.xy,1.-p.xy);
        float edge=min(border.x,border.y);
        if(edge<=0. || p.z<=0. || p.z>=1.) return 1.;
        float fade=smoothstep(.005,.073,edge);
        vec2 centre=floor(p.xy*size-.5)+.5, f=p.xy*size-centre;
        vec4 wx=contactWeights(f.x), wy=contactWeights(f.y);
        vec4 sx=spreadWeights(f.x), sy=spreadWeights(f.y);
        float contact=0.;
        vec2 middle=vec2(0.), outer=vec2(0.);
        for(int j=0;j<4;j++) for(int i=0;i<4;i++) {
          vec2 st=(centre+vec2(float(i)-1.,float(j)-1.))/size;
          vec2 hit=obstruction(atlas,st,p.z);
          contact+=hit.x*wx[i]*wy[j];
          middle+=hit*sx[i]*sy[j];
        }
        // A wider spiral reaches onto the lit side of a distant edge,
        // where searching only the central footprint misses the caster.
        vec2 dir=vec2(.91,.415);
        for(int i=0;i<${samples};i++) {
          float t=(float(i)+.5)/${samples}.;
          outer+=obstruction(atlas,p.xy+dir*(.00071+.00182*t),p.z);
          dir=mat2(-.737369,.675490,-.675490,-.737369)*dir;
        }
        outer/=${samples}.;
        vec2 search=middle+outer;
        // The thresholds below are fractions of 210 m; the map is 370 m deep.
        float gap=1.762*search.y/max(.35,search.x);
        float shade=mix(contact,middle.x,smoothstep(.003,.044,gap));
        shade=mix(shade,outer.x,.62*smoothstep(.028,.16,gap));
        return 1.-shade*fade;
      }
    #endif
  `);
}
