// DUSK post-processing. The scene is submitted once, and all subsequent
// passes read the resolved linear colour / camera depth. No HUD pixels enter
// these passes. Classic, LOW and devices without the required targets render
// directly, using the same world-space light sources.
import * as THREE from '../vendor/three.module.min.js';

const vertex = `
  varying vec2 uv0;
  void main() {
    uv0 = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
  }`;

const common = `
  varying vec2 uv0;
  uniform sampler2D radiance, depthMap;
  uniform vec2 pixel, clipPlanes, halfPlane;
  float eyeDepth(vec2 st) {
    float d = texture2D(depthMap, st).r;
    return clipPlanes.x / (1. - d * (1. - clipPlanes.x / clipPlanes.y));
  }
  vec3 viewAt(vec2 st) {
    st = (floor(st / pixel) + .5) * pixel;
    return vec3((st * 2. - 1.) * halfPlane, -1.) * eyeDepth(st);
  }
  float logDepth(float z) {
    return log2(1. + z) / 9.;
  }
`;

// Use the gentler depth difference on each axis to avoid importing a wall's
// normal into the sky, or the ground normal onto the edge of a glove.
const occlusion = common + `
  vec3 tangent(vec2 st, vec3 p, vec2 offset) {
    vec3 a = viewAt(st + offset) - p;
    vec3 b = p - viewAt(st - offset);
    return abs(a.z) < abs(b.z) ? a : b;
  }
  void main() {
    // Choose a full-resolution texel centre, never the boundary of a 2x2
    // group. Otherwise precision differences turn the depth slope into bands.
    vec2 st = (floor(uv0/pixel-.25)+.5)*pixel;
    vec3 p = viewAt(st);
    float z = -p.z;
    if (z > 155.) { gl_FragColor = vec4(0.,1.,0.,1.); return; }
    vec3 n = normalize(cross(tangent(st,p,vec2(pixel.x,0.)),tangent(st,p,vec2(0.,pixel.y))));
    float radius = clamp(.13*z, .028, 2.35);
    vec2 span = .5 * radius / (halfPlane * z);
    float angle = 6.283185 * fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec2 dir = vec2(cos(angle),sin(angle));
    float sum = 0.;
    for (int i=0; i<TAPS; i++) {
      float t = (float(i)+.65)/float(TAPS);
      vec2 coord = st + dir * span * (.069+.931*t*t);
      vec3 delta = viewAt(coord) - p;
      float d2 = max(1.e-9,dot(delta,delta));
      float elevation = dot(n,delta)*inversesqrt(d2);
      float falloff = max(0.,1. - d2 / (radius*radius));
      sum += max(0.,elevation-.115) * falloff * falloff;
      dir = mat2(-.737369, .675490, -.675490, -.737369)*dir;
    }
    float fade = smoothstep(.16,.68,z) * (1.-smoothstep(92.,155.,z));
    float ao = min(.71,sum*(3.8/float(TAPS)))*(.49+.51*fade);
    gl_FragColor = vec4(ao,logDepth(z),0.,1.);
  }`;

// A soft shoulder separates lit windows and the bright rim of the clouds from
// matte stone. Sample before downsampling to preserve tiny sources such as bulbs.
const highlights = common + `
  vec3 light(vec2 st) {
    vec3 c = min(texture2D(radiance,st).rgb,vec3(5.));
    float peak = max(c.r,max(c.g,c.b));
    return c * smoothstep(.34,.88,peak);
  }
  void main() {
    vec2 d = pixel * vec2(1.,-1.);
    gl_FragColor = vec4(.25 * (light(uv0+d) + light(uv0-d)
        + light(uv0+pixel) + light(uv0-pixel)), 1.);
  }`;

const diffuseGlow = `
  varying vec2 uv0;
  uniform sampler2D source;
  uniform vec2 strideUV;
  void main(){
    vec2 a=strideUV, b=vec2(a.x,-a.y);
    vec3 c=texture2D(source,uv0).rgb*4.;
    c+=texture2D(source,uv0+a).rgb+texture2D(source,uv0-a).rgb;
    c+=texture2D(source,uv0+b).rgb+texture2D(source,uv0-b).rgb;
    c+=2.*(texture2D(source,uv0+vec2(a.x,0.)).rgb+texture2D(source,uv0-vec2(a.x,0.)).rgb
          +texture2D(source,uv0+vec2(0.,a.y)).rgb+texture2D(source,uv0-vec2(0.,a.y)).rgb);
    gl_FragColor=vec4(c/16.,1.);
  }`;

const develop = common + `
  uniform sampler2D obscurance, glow, haze;
  uniform mat3 eyeToWorld;
  vec2 gather(vec2 offset, float depth) {
    vec2 s=texture2D(obscurance,uv0+offset*pixel).rg;
    float weight=1./(1.+abs(depth-s.g)*260.);
    return vec2(s.r,1.)*weight;
  }
  void main(){
    vec3 c=texture2D(radiance,uv0).rgb;
    float z=eyeDepth(uv0);
    if (z<155.) {
      float depth=logDepth(z);
      vec2 weighted=gather(vec2(0.),depth)*1.8
          +gather(vec2(1.6,.83),depth)+gather(vec2(-1.6,-.83),depth)
          +gather(vec2(-.83,1.6),depth)+gather(vec2(.83,-1.6),depth);
      float ao=weighted.x/max(.28,weighted.y);
      c*=1.-ao*vec3(.89,.92,.96);
    }
    // A thin warm layer towards the sunset, fading into cool skylight
    // overhead. Limit extinction on silhouettes at play distances.
    vec3 dir=normalize(eyeToWorld*vec3((uv0*2.-1.)*halfPlane,-1.));
    float forward=pow(max(0.,dot(dir,normalize(vec3(-.11,.13,-1.)))),9.);
    float horizon=exp(-abs(dir.y-.035)*5.);
    float air=(1.-exp(-max(0.,min(z,200.)-8.)*.00112))*horizon;
    vec3 mist=mix(vec3(.115,.143,.216),vec3(.41,.205,.114),forward);
    c=mix(c,mist,air*(1.-smoothstep(480.,920.,z)));
    vec3 nearGlow=texture2D(glow,uv0).rgb;
    vec3 farGlow=texture2D(haze,uv0).rgb;
    c+=.112*nearGlow+.136*farGlow;

    // Grade in linear light. Cool shaded stone, preserve the orange rim
    // on lit surfaces, and roll bright sources off gradually.
    float luma=dot(c,vec3(.2126,.7152,.0722));
    c=mix(vec3(luma),c,1.015);
    c*=mix(vec3(.97,.985,1.07),vec3(1.075,1.012,.945),smoothstep(.068,.45,luma));
    c=max(c,vec3(0.));
    c=pow(c,vec3(1.073))*1.24;
    const float knee=.60;
    vec3 over=max(c-knee,vec3(0.));
    c=min(c,vec3(knee))+over/(1.+over/(1.-knee));
    vec2 corner=uv0-.5;
    c=c*(1.-.36*dot(corner,corner))+vec3(.0018,.0022,.0031);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    #include <dithering_fragment>
  }`;

export function createLighting(renderer,profile) {
  if (profile.classic || profile.quality==='low' || !renderer.capabilities.isWebGL2
    || !renderer.extensions.has('EXT_color_buffer_float')) return null;
  const gl=renderer.getContext();
  const high=profile.quality==='high';
  // A multisampled framebuffer must support the same sample count for both
  // attachments. Some drivers offer 4x but no 2x for half-float colour.
  const counts=format=>gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES);
  const colors=counts(gl.RGBA16F), depths=counts(gl.DEPTH_COMPONENT24);
  const samples=(high ? [4,2] : [2,4]).find(n=>colors?.includes(n) && depths?.includes(n)) || 0;
  const size=new THREE.Vector2();
  const sceneColor=new THREE.WebGLRenderTarget(1,1,{
    type:THREE.HalfFloatType,depthTexture:new THREE.DepthTexture(1,1,THREE.UnsignedIntType),
  });
  const target=type=>new THREE.WebGLRenderTarget(1,1,{type,depthBuffer:false});
  const ao=target(THREE.UnsignedByteType);
  const bright=target(THREE.HalfFloatType), glow=target(THREE.HalfFloatType), haze=target(THREE.HalfFloatType);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3));
  const screen=new THREE.Mesh(geometry,null);
  screen.frustumCulled=false;
  const ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const uniform=value=>({value});
  const uniforms={
    pixel:uniform(new THREE.Vector2()),clipPlanes:uniform(new THREE.Vector2()),halfPlane:uniform(new THREE.Vector2()),
    eyeToWorld:uniform(new THREE.Matrix3()),
    radiance:uniform(sceneColor.texture), depthMap:uniform(sceneColor.depthTexture),
    obscurance:uniform(ao.texture), glow:uniform(glow.texture), haze:uniform(haze.texture),
  };
  function pass(fragmentShader,extra={}) {
    return new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader,uniforms:{...uniforms,...extra},
      depthWrite:false,depthTest:false,blending:THREE.NoBlending,toneMapped:false});
  }
  const contact=pass('#define TAPS '+(high ? 18 : 10)+'\n'+occlusion);
  const threshold=pass(highlights);
  const near=pass(diffuseGlow,{source:uniform(bright.texture),strideUV:uniform(new THREE.Vector2())});
  const wide=pass(diffuseGlow,{source:uniform(glow.texture),strideUV:uniform(new THREE.Vector2())});
  const finish=pass('#include <common>\n#include <dithering_pars_fragment>\n'+develop);
  finish.dithering=true;
  function draw(material,destination) {
    screen.material=material;
    renderer.setRenderTarget(destination);
    renderer.render(screen,ortho);
  }
  function resize() {
    const {x:w,y:h}=renderer.getDrawingBufferSize(size);
    if(sceneColor.width===w && sceneColor.height===h) return;
    // Cap MSAA memory at high device pixel ratios. Depth is resolved together
    // with colour, so occlusion and the colour silhouette use the same frame.
    sceneColor.samples=w*h<=3500000 ? samples : 0;
    sceneColor.setSize(w,h);
    ao.setSize(Math.ceil(w/2),Math.ceil(h/2));
    bright.setSize(Math.ceil(w/4),Math.ceil(h/4));
    glow.setSize(bright.width,bright.height);
    haze.setSize(Math.ceil(w/10),Math.ceil(h/10));
    uniforms.pixel.value.set(1/w,1/h);
    near.uniforms.strideUV.value.set(1.35/bright.width,1.35/bright.height);
    wide.uniforms.strideUV.value.set(3.2/glow.width,3.2/glow.height);
  }
  return {
    begin() {
      resize();
      renderer.setRenderTarget(sceneColor);
    },
    finish(camera) {
      const m=camera.projectionMatrix.elements;
      uniforms.clipPlanes.value.set(camera.near,camera.far);
      uniforms.halfPlane.value.set(1/m[0],1/m[5]);
      uniforms.eyeToWorld.value.setFromMatrix4(camera.matrixWorld);
      draw(contact,ao);
      draw(threshold,bright);
      draw(near,glow);
      draw(wide,haze);
      draw(finish,null);
    },
    dispose() {
      geometry.dispose();
      for (const resource of [contact,threshold,near,wide,finish,sceneColor,ao,bright,glow,haze]) resource.dispose();
    }
  };
}
