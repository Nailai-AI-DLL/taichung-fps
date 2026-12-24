// DUSK post-processing. The scene is submitted once, and all subsequent
// passes read the resolved linear colour / camera depth. No HUD pixels enter
// these passes. Classic, LOW and devices without the required targets render
// directly, using the same world-space light sources.
import * as THREE from '../vendor/three.module.min.js';
import { optics } from './optics.js';
import { createHistory, trackActors, maxActors, resolveEdges, present } from './antialias.js';
import { usesHDR } from './graphics.js';
import { film, gradeVertex, measureLight, meterResponse, meterSize } from './film.js';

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
  uniform mat3 eyeToWorld;
  uniform vec3 sunDirection;
  float eyeDepth(vec2 st) {
    float d = texture2D(depthMap, st).r;
    return clipPlanes.x / (1. - d * (1. - clipPlanes.x / clipPlanes.y));
  }
  vec3 viewAt(vec2 st) {
    st = (floor(st / pixel) + .5) * pixel;
    return vec3((st * 2. - 1.) * halfPlane, -1.) * eyeDepth(st);
  }
  vec2 screenAt(vec3 p) {
    return .5 - .5*p.xy/(p.z*halfPlane);
  }
  float logDepth(float z) {
    return log2(1. + z) / 9.;
  }
`;

// Use the gentler depth difference on each axis to avoid importing a wall's
// normal into the sky, or the ground normal onto the edge of a glove.
const occlusion = common + `
  // Bridge the gap left by the shadow-map bias. Test only the short stretch
  // between this receiver and a nearby blocker, fading at depth breaks.
  float contactShadow(vec3 p, vec3 n, float jitter) {
    vec3 light = sunDirection * eyeToWorld;
    float incidence = smoothstep(-.08,.25,dot(light,n));
    float fade = smoothstep(.9,2.,-p.z)*(1.-smoothstep(24.,43.,-p.z));
    if (incidence*fade<=0.) return 0.;
    float span = clamp(-p.z*.11,.19,.86);
    float bias = .009-.0027*p.z;
    float shade = 0.;
    for(int i=0;i<STEPS;i++) {
      float t=(float(i)+.6+.42*jitter)/float(STEPS);
      vec3 q=p+n*bias+light*(span*t);
      vec2 uv=screenAt(q);
      if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) break;
      float gap=-q.z-eyeDepth(uv);
      float hit=smoothstep(bias,2.8*bias,gap)*(1.-smoothstep(.19,.37,gap));
      shade=max(shade,hit*(1.-t*t));
      // Later samples have strictly smaller maximum weight.
      if (shade>=1.-t*t) break;
    }
    return shade*incidence*fade;
  }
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
    if (z > 155.) { gl_FragColor = vec4(0.,1.,0.,0.); return; }
    vec3 n = normalize(cross(tangent(st,p,vec2(pixel.x,0.)),tangent(st,p,vec2(0.,pixel.y))));
    // One spiral measures both ambient shelter and shallow creases. Keep
    // the inner taps clear of the centre even with a low resolution lens.
    float radius = clamp(.18*z, .038, 3.4);
    float texel = 2.*z*halfPlane.y*pixel.y;
    float inner = min(radius,max(3.5*texel,min(.26,radius*.28)));
    float start = min(.38,1.65*texel/radius);
    vec2 span = .5 * radius / (halfPlane * z);
    float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float angle = 6.283185 * jitter;
    vec2 dir = vec2(cos(angle),sin(angle));
    vec2 sum = vec2(0.);
    vec2 invRadius2=1./vec2(radius*radius,inner*inner);
    for (int i=0; i<TAPS; i++) {
      float t = (float(i)+.35+.43*jitter)/float(TAPS);
      vec2 coord = st + dir * span * mix(start,1.,t*t*(.41+.59*t));
      vec3 delta = viewAt(coord) - p;
      float d2 = max(1.e-9,dot(delta,delta));
      float elevation = dot(n,delta)*inversesqrt(d2);
      vec2 falloff=max(vec2(0.),1.-d2*invRadius2);
      sum += max(0.,elevation-.105)*falloff*falloff;
      dir = mat2(-.737369, .675490, -.675490, -.737369)*dir;
    }
    float fade = smoothstep(.16,.68,z) * (1.-smoothstep(92.,155.,z));
    vec2 ao=1.-exp2(-sum*(vec2(5.8,10.)/float(TAPS)));
    ao*=.47+.53*fade;
    gl_FragColor=vec4(ao.x,logDepth(z),contactShadow(p,n,jitter),ao.y);
  }`;

// A soft shoulder separates lit windows and the bright rim of the clouds from
// matte stone. Sample before downsampling to preserve tiny sources such as bulbs.
const highlights = common + `
  #include <packing>
  uniform vec3 eyeWorld;
  uniform mat4 worldToSun;
  uniform sampler2D sunDepth;
  uniform float scatterRange;
  vec3 light(vec2 st) {
    vec3 c = min(texture2D(radiance,st).rgb,vec3(5.));
    float peak = max(c.r,max(c.g,c.b));
    return c * smoothstep(.34,.88,peak);
  }
  // Integrate sunlit air in front of the first surface, using the same
  // orthographic depth map as the lawn. Work in metres along the ray.
  // Alpha carries the average per metre so an upsampled background ray
  // cannot impose its full path length on a nearby leaf or a sleeve.
  float sunlitAir() {
    if(scatterRange<=0.) return 0.;
    vec3 viewRay=eyeToWorld*vec3((uv0*2.-1.)*halfPlane,-1.);
    float scale=length(viewRay);
    vec3 dir=viewRay/scale;
    float cosine=dot(dir,sunDirection);
    float travel=min(eyeDepth(uv0)*scale,scatterRange);
    if(cosine<.32 || travel<1. || dir.y<-.66) return 0.;
    vec3 origin=(worldToSun*vec4(eyeWorld,1.)).xyz;
    vec3 slope=mat3(worldToSun)*dir;
    float stride=travel/float(AIR_STEPS);
    // Interleave samples spatially. No frame index or camera-history
    // input, so pausing and revisiting a pose reproduce the same light.
    float shift=fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float sum=0.;
    for(int i=0;i<AIR_STEPS;i++) {
      float s=(float(i)+shift)*stride;
      vec3 q=origin+s*slope;
      float closest=unpackRGBAToDepth(textureLod(sunDepth,q.xy,0.));
      float lit=smoothstep(-.00046,.00012,closest-q.z);
      float height=max(0.,eyeWorld.y+s*dir.y-1.);
      // Damp air stays close to the lawn. Extinction along both light
      // paths makes the closest gaps contribute the sharpest shafts.
      sum+=lit*exp2(-.247*height-.033*s);
    }
    float phase=.060/(1.060-cosine);
    return (sum/float(AIR_STEPS))*phase*sqrt(phase)*smoothstep(.32,.69,cosine);
  }
  void main() {
    vec2 d = pixel * vec2(1.,-1.);
    vec3 highlights=.25 * (light(uv0+d) + light(uv0-d)
        + light(uv0+pixel) + light(uv0-pixel));
    gl_FragColor = vec4(highlights,sunlitAir());
  }`;

const diffuseGlow = `
  varying vec2 uv0;
  uniform sampler2D source;
  uniform vec2 strideUV;
  void main(){
    // Four bilinear taps integrate the [1 2 1] tent in both axes at
    // half-texel offsets. Spread those taps for the lower resolution halo.
    vec2 a=strideUV, b=vec2(a.x,-a.y);
    gl_FragColor=.25*(texture2D(source,uv0+a)+texture2D(source,uv0-a)
                     +texture2D(source,uv0+b)+texture2D(source,uv0-b));
  }`;

const develop = common + optics + film + `
  uniform sampler2D obscurance, glow, haze;
  uniform float scatterRange;
  vec4 gather(vec2 offset, float depth) {
    vec4 s=texture2D(obscurance,uv0+offset*pixel);
    float difference=abs(depth-s.g)*145.;
    float weight=1./(1.+difference*difference);
    return vec4(s.rba,1.)*weight;
  }
  void main(){
    vec4 material=texture2D(radiance,uv0);
    float z=eyeDepth(uv0);
    vec3 c=reflectedScene(material.rgb,1.-material.a,z);
    c=distantLens(c,z);
    if (z<155.) {
      float depth=logDepth(z);
      // A wider reconstruction for diffuse occlusion, a tighter one for
      // fabric folds and contact edges. Both reject depth discontinuities.
      vec4 centre=gather(vec2(0.),depth);
      vec4 taps=gather(vec2(2.,.9),depth)+gather(vec2(-2.,-.9),depth)
          +gather(vec2(-.9,2.),depth)+gather(vec2(.9,-2.),depth);
      vec4 tight=centre*2.6+taps;
      vec4 wide=centre*.85+taps;
      vec2 detail=tight.yz/max(.35,tight.w);
      float shade=wide.x/max(.26,wide.w);
      float shelter=1.-(1.-.92*shade)*(1.-.60*detail.y);
      c*=1.-shelter*vec3(1.,.965,.868);
      c*=1.-detail.x*vec3(.36,.29,.20);
    }
    // Cooler diffuse skylight over the roofline, warmer haze near the
    // ground. The sky shader already includes the distant atmosphere.
    vec3 ray=eyeToWorld*vec3((uv0*2.-1.)*halfPlane,-1.);
    float scale=length(ray);
    vec3 dir=ray/scale;
    float path=z*scale;
    float forward=pow(max(0.,dot(dir,sunDirection)),7.);
    float dist=clamp(path-5.,0.,205.);
    float layer=exp2(-.067*max(0.,eyeWorld.y+.45*dir.y*dist-1.));
    float air=1.-exp(-dist*(.00016+.00082*layer));
    vec3 mist=mix(vec3(.091,.122,.185),vec3(.188,.121,.115),forward);
    c=mix(c,mist,air*(1.-smoothstep(480.,920.,z)));
    vec4 nearGlow=texture2D(glow,uv0);
    vec4 farGlow=texture2D(haze,uv0);
    c+=.082*nearGlow.rgb+.116*farGlow.rgb;
    float shafts=mix(farGlow.a,nearGlow.a,.77)*min(path,scatterRange);
    c+=vec3(.0044,.00195,.00082)*shafts*smoothstep(1.,6.,path);

    c=printColour(c,z);
    // Encode once before quantising to the display-ready RGBA8 buffer.
    // Store camera depth for reprojection, covering the 1600 m far plane.
    vec3 display=sRGBTransferOETF(vec4(c,1.)).rgb;
    gl_FragColor=vec4(display,log2(1.+z)/11.);
  }`;

export const temporalLimit=4194304;

export function createLighting(renderer,profile,view) {
  if (!usesHDR(profile,renderer.capabilities?.isWebGL2,renderer.extensions?.has('EXT_color_buffer_float'))) return null;
  const high=profile.quality==='high';
  const size=new THREE.Vector2();
  const sceneColor=new THREE.WebGLRenderTarget(1,1,{
    type:THREE.HalfFloatType,depthTexture:new THREE.DepthTexture(1,1,THREE.UnsignedIntType),
  });
  const target=type=>new THREE.WebGLRenderTarget(1,1,{type,depthBuffer:false});
  const ao=target(THREE.UnsignedByteType);
  const graded=target(THREE.UnsignedByteType);
  // Half float: an 8-bit accumulation would stop short of its final value and leave bands.
  const resolved=[target(THREE.HalfFloatType),target(THREE.HalfFloatType)];
  const history=createHistory(), actors=trackActors();
  // Share of the output width and height at which the scene is drawn. Accumulation restores the rest.
  const reduced=profile.scale ?? 1;
  let temporal=false, scale=1;
  const bright=target(THREE.HalfFloatType), glow=target(THREE.HalfFloatType), haze=target(THREE.HalfFloatType);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3));
  const screen=new THREE.Mesh(geometry,null);
  screen.frustumCulled=false;
  const ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const uniform=value=>({value});
  const sky=view?.sky.material.uniforms;
  const uniforms={
    pixel:uniform(new THREE.Vector2()),outPixel:uniform(new THREE.Vector2()),offset:uniform(new THREE.Vector2()),clipPlanes:uniform(new THREE.Vector2()),halfPlane:uniform(new THREE.Vector2()),
    eyeToWorld:uniform(new THREE.Matrix3()),
    eyeWorld:uniform(new THREE.Vector3()),
    sunDirection:uniform(view ? view.sunOffset.clone().normalize() : new THREE.Vector3(0,1,0)),
    scatterRange:uniform(0),
    slopes:sky?.clouds ?? uniform(null), windTime:sky?.cloudTime ?? uniform(0),
    lensScale:uniform(1),
    radiance:uniform(sceneColor.texture), depthMap:uniform(sceneColor.depthTexture),
    obscurance:uniform(ao.texture), glow:uniform(glow.texture), haze:uniform(haze.texture),
  };
  function pass(fragmentShader,extra={}) {
    return new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader,uniforms:{...uniforms,...extra},
      depthWrite:false,depthTest:false,blending:THREE.NoBlending,toneMapped:false});
  }
  const contact=pass('#define TAPS '+(high ? 18 : 10)+'\n#define STEPS '+(high ? 8 : 5)+'\n'+occlusion);
  const threshold=pass('#define AIR_STEPS '+(high ? 24 : 12)+'\n'+highlights,{
    sunDepth:uniform(null), worldToSun:uniform(new THREE.Matrix4())
  });
  const near=pass(diffuseGlow,{source:uniform(bright.texture),strideUV:uniform(new THREE.Vector2())});
  const wide=pass(diffuseGlow,{source:uniform(glow.texture),strideUV:uniform(new THREE.Vector2())});
  const meters=Array.from({length:2},()=>new THREE.WebGLRenderTarget(meterSize,meterSize,{
    type:THREE.HalfFloatType, depthBuffer:false, generateMipmaps:true,
    minFilter:THREE.LinearMipmapLinearFilter
  }));
  const measure=pass(measureLight,{meter:uniform(null),response:uniform(1)});
  const grade=pass('#define RAY_STEPS '+(high ? 18 : 10)+'\n'+develop,{meter:uniform(null)});
  grade.vertexShader=gradeVertex;
  let lastTime, current=0;
  const smoothing='#define ACTORS '+maxActors+'\n'+resolveEdges;
  const moving={centres:uniform(actors.centres),shifts:uniform(actors.shifts),actorCount:uniform(0)};
  const finish=pass(smoothing,{...moving,
    graded:uniform(graded.texture),history:uniform(null),historyWeight:uniform(0),
    viewToPrevious:uniform(history.viewToPrevious)
  });
  finish.defines={TO_SCREEN:''};
  finish.dithering=true;
  // The same filter without dithering, writing the image that the next frame continues from.
  const settle=pass(smoothing,{...moving,graded:uniform(graded.texture),history:uniform(null),historyWeight:uniform(0),
    viewToPrevious:uniform(history.viewToPrevious)});
  const show=pass(present,{resolved:uniform(null)});
  show.dithering=true;
  let frame={index:0,valid:false}, jittered;
  const output=new THREE.Vector2();
  function draw(material,destination) {
    screen.material=material;
    renderer.setRenderTarget(destination);
    renderer.render(screen,ortho);
  }
  function resize() {
    let {x:w,y:h}=renderer.getDrawingBufferSize(size);
    if(output.x===w && output.y===h) return;
    output.set(w,h);
    // Accumulated offsets replace multisampling, which cost more than all
    // other fullscreen passes together. They need two half-float images, at
    // most 64 MiB. Above that the spatial filter works alone.
    temporal=profile.preset!=='mobile' && w*h<=temporalLimit;
    for(const t of resolved) t.setSize(temporal?w:1,temporal?h:1);
    uniforms.outPixel.value.set(1/w,1/h);
    scale=temporal?reduced:1;
    w=Math.round(w*scale); h=Math.round(h*scale);
    sceneColor.setSize(w,h);
    graded.setSize(w,h);
    history.reset();
    ao.setSize(Math.ceil(w/2),Math.ceil(h/2));
    bright.setSize(Math.ceil(w/4),Math.ceil(h/4));
    glow.setSize(bright.width,bright.height);
    haze.setSize(Math.ceil(w/10),Math.ceil(h/10));
    uniforms.pixel.value.set(1/w,1/h);
    near.uniforms.strideUV.value.set(.5/bright.width,.5/bright.height);
    wide.uniforms.strideUV.value.set(1.85/glow.width,1.85/glow.height);
  }
  return {
    reset() {
      history.reset();
      lastTime=undefined;
    },
    begin(camera,characters=[]) {
      resize();
      if(temporal) {
        camera.updateMatrixWorld();
        // Compare the poses before adding the offset.
        frame=history.update(camera,uniforms.windTime.value);
        if(frame.advanced) { actors.update(characters); moving.actorCount.value=actors.count; }
        const e=camera.projectionMatrix.elements;
        jittered=[e[8],e[9]];
        e[8]+=2*frame.offset[0]/sceneColor.width;
        e[9]+=2*frame.offset[1]/sceneColor.height;
        // At full size the offset stays part of the sample, as it always was.
        uniforms.offset.value.fromArray(frame.offset).multiplyScalar(scale<1?1:0);
      } else { frame={index:0,valid:false}; uniforms.offset.value.set(0,0); }
      renderer.setRenderTarget(sceneColor);
    },
    finish(camera) {
      const m=camera.projectionMatrix.elements;
      if(jittered) { [m[8],m[9]]=jittered; jittered=null; }
      uniforms.clipPlanes.value.set(camera.near,camera.far);
      uniforms.halfPlane.value.set(1/m[0],1/m[5]);
      uniforms.eyeToWorld.value.setFromMatrix4(camera.matrixWorld);
      uniforms.eyeWorld.value.setFromMatrixPosition(camera.matrixWorld);
      // Three allocates the shadow target during the scene draw. Read it
      // afterwards so this pass sees the current wind and snapped light.
      const shadow=view?.sunShadow;
      const {sunDepth,worldToSun}=threshold.uniforms;
      sunDepth.value=shadow?.map?.texture ?? null;
      // Keep every sample inside the shadow box even with an elevated eye.
      uniforms.scatterRange.value=sunDepth.value ? Math.min(46,profile.span-4) : 0;
      if (sunDepth.value) worldToSun.value.copy(shadow.matrix);
      uniforms.lensScale.value=Math.min(1.8,sceneColor.height/1080)*(high ? 1.04 : .72);
      draw(contact,ao);
      draw(threshold,bright);
      draw(near,glow);
      draw(wide,haze);
      const time=uniforms.windTime.value;
      const response=meterResponse(time,lastTime);
      if (response>0) {
        measure.uniforms.response.value=response;
        measure.uniforms.meter.value=lastTime===undefined ? null : meters[current].texture;
        current=1-current;
        draw(measure,meters[current]);
        grade.uniforms.meter.value=meters[current].texture;
        lastTime=time;
      }
      draw(grade,graded);
      if(!temporal) { draw(finish,null); return; }
      const {index,valid}=frame;
      settle.uniforms.history.value=valid ? resolved[1-index].texture : null;
      settle.uniforms.historyWeight.value=valid ? .1 : 0;
      draw(settle,resolved[index]);
      show.uniforms.resolved.value=resolved[index].texture;
      draw(show,null);
    },
    dispose() {
      geometry.dispose();
      for (const resource of [contact,threshold,near,wide,measure,...meters,grade,finish,settle,show,sceneColor,ao,bright,glow,haze,graded,...resolved]) resource.dispose();
    }
  };
}
