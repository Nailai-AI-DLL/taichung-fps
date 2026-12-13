// Diffuse colour transfer in map space. Each half of the atlas represents a
// different set of emitters. Ground radiance reaches the sides and undersides
// of objects, while upright surfaces can also illuminate the ground itself.
import * as THREE from '../vendor/three.module.min.js';
import { lightSpan } from './irradiance.js';

const size = 512, scale = size/lightSpan, mid = size/2;
const clamp = x => Math.min(1,Math.max(0,x));
const byte = x => Math.round(255*clamp(x));

export function bakeBounce(map,turf,ground) {
  const layer = size*size*4, data = new Uint8Array(2*layer);
  const {data:light,width} = ground.image;
  // Fractional coverage keeps narrow objects in the bake even when their
  // centre is between texels. Geometry and light share the same map origin.
  function stamp(x,z,w,d,write) {
    const x0 = mid+(x-w/2)*scale, x1 = x0+w*scale;
    const z0 = mid+(z-d/2)*scale, z1 = z0+d*scale;
    for(let j=Math.max(0,Math.floor(z0));j<Math.min(size,z1);j++) {
      const dz = Math.min(j+1,z1)-Math.max(j,z0);
      for(let i=Math.max(0,Math.floor(x0));i<Math.min(size,x1);i++) {
        const coverage = dz*(Math.min(i+1,x1)-Math.max(i,x0));
        write(4*(i+size*j),(i+.5-mid)/scale,(j+.5-mid)/scale,coverage);
      }
    }
  }
  // Linear reflectance of asphalt, pale paving, grass and exposed wet earth.
  // The same turf values drive the painted soil and the physical grass tufts.
  for(let k=0;k<layer;k+=4) {
    data[k]=24; data[k+1]=26; data[k+2]=33;
  }
  for(const {x0,x1,z0,z1,green} of map.blocks) {
    stamp((x0+x1)/2,(z0+z1)/2,x1-x0,z1-z0,(k,x,z)=>{
      if(!green) {
        data[k]=88; data[k+1]=79; data[k+2]=70;
        return;
      }
      const {wet,wear,cover,light}=turf.at(x,z);
      const growth=clamp(cover+.24-wear*.51);
      const energy=(.66+.76*light)*(1-.45*THREE.MathUtils.smoothstep(wet,.46,.68));
      data[k]=byte((.26-.083*growth)*energy);
      data[k+1]=byte((.14+.15*growth)*energy);
      data[k+2]=byte((.081-.036*growth)*energy);
    });
  }
  // The high-resolution light grid has four samples under each texel.
  // Average all four so the falloff stays centred on the actual fixture.
  const stride=width/size;
  function incident(p) {
    return stride===1 ? light[p] :
      .25*(light[p]+light[p+2]+light[p+width*2]+light[p+width*2+2]);
  }
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const k=4*(i+size*j);
    const p=2*stride*(i+width*j);
    const sky=1-.81*incident(p)/255, lamp=incident(p+1)/255;
    data[k]=byte(data[k]/255*(sky+lamp*1.64));
    data[k+1]=byte(data[k+1]/255*(sky+lamp*.78));
    data[k+2]=byte(data[k+2]/255*(sky+lamp*.23));
    data[k+3]=byte(lamp);
  }
  // The upper layer stores diffuse returns from canopies and walls. Each
  // receiver picks a mip level matching the width of its sampling cone.
  function emitter(x,z,w,d,tint,power,round=false,height=0) {
    const {r,g,b}=new THREE.Color(tint).multiplyScalar(power);
    stamp(x,z,w,d,(k,px,pz,a)=>{
      if(round) a*=clamp(1-4*((px-x)**2/(w*w)+(pz-z)**2/(d*d)));
      k+=layer;
      data[k]=byte(data[k]/255+r*a);
      data[k+1]=byte(data[k+1]/255+g*a);
      data[k+2]=byte(data[k+2]/255+b*a);
      // Keep building height separate from foliage and low props. Filtered
      // across a street it estimates the obstruction of the bright horizon.
      data[k+3]=Math.max(data[k+3],byte(a*height/128));
    });
  }
  for(const {x,z,w,d,h,style} of map.buildings) {
    const glass=style==='office'||style==='gov';
    emitter(x,z,w,d,glass ? 0xaebfd3 : 0xdfbf9f,.86,false,h);
    // The low western sun lights the west elevation more strongly.
    emitter(x-w*.5,z,1.55,d,0xffa455,.81);
  }
  for(const {x,z,s,red} of map.trees) {
    emitter(x,z,7.6*s,7.6*s,red ? 0xd97832 : 0x829745,.9,true);
  }
  for(const {x,z,w,d,h,color} of map.props) {
    emitter(x,z,w,d,color,Math.min(1.52,.74+.49*h));
  }
  const texture=new THREE.DataTexture(data,size,2*size);
  texture.name='park/diffuse-bounce';
  texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

export const bounceGLSL = `
  uniform sampler2D bounceLight;
  // Keep even the coarsest sample (16 texels across) inside its tile.
  vec2 bounceUV(vec2 xz) {
    return clamp(xz/${lightSpan}. + .5,.016,.984)*vec2(1.,.5);
  }
  vec3 lateralBounce(vec2 xz) {
    vec2 uv=bounceUV(xz)+vec2(0.,.5);
    return .87*textureLod(bounceLight,uv,2.).rgb;
  }
  vec3 facadeBounce(vec3 p,vec3 n) {
    // A broad cone samples the opposite side of the street. The colour
    // transitions to the dusk sky as the receiver clears the opposite roof.
    vec2 uv=bounceUV(p.xz+n.xz*24.)+vec2(0.,.5);
    vec4 opposite=textureLod(bounceLight,uv,4.);
    float wall=smoothstep(.01,.18,opposite.a)*(1.-smoothstep(-7.,13.,p.y-128.*opposite.a));
    float west=max(0.,-n.x);
    vec3 sky=mix(vec3(.11,.115,.16),vec3(.32,.18,.085),west);
    vec3 lit=mix(sky,opposite.rgb*vec3(.81,.52,.32),wall);
    return lit*(1.-.9*abs(n.y))*smoothstep(0.,12.,p.y);
  }
`;

// Compose after each material's weathering and normal mapping. Project the
// sampling cone out from the surface, not from the centre of its instance.
export function receiveBounce(material,light,facade=false) {
  if(!light) return;
  const compile=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+(facade?'/facade':'/bounce');
  material.onBeforeCompile=function(shader,renderer) {
    compile.call(this,shader,renderer);
    shader.uniforms.bounceLight=light;
    shader.fragmentShader=bounceGLSL+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 worldP=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      vec3 worldN=inverseTransformDirection(normal,viewMatrix);
      float h=max(worldP.y-.06,0.);
      float lift=1.-smoothstep(.1,4.5,h);
      vec2 uv=bounceUV(worldP.xz+worldN.xz*(.76+min(2.6,h*.69)));
      vec4 soil=textureLod(bounceLight,uv,clamp(.24+h*.79,.4,3.));
      vec3 side=textureLod(bounceLight,uv+vec2(0.,.5),2.45).rgb;
      vec3 indirect=soil.rgb*lift*(.63-.55*worldN.y);
      indirect+=side*(.34-.23*abs(worldN.y))*(1.-smoothstep(2.,15.,h));
      indirect+=vec3(.21,.095,.026)*soil.a*lift;
      ${facade ? 'indirect+=facadeBounce(worldP,worldN);' : ''}
      outgoingLight+=diffuseColor.rgb*indirect*.52;
      #include <opaque_fragment>
    `);
  };
}
