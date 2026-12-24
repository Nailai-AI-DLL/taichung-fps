import * as THREE from '../vendor/three.module.min.js';

// Subpixel offsets for the projection, in pixels (Halton 2,3). A scene drawn at 70% of the output size needs
// about 8/.7^2 = 16 frames to place a sample near the centre of every output pixel.
const halton=(i,base)=>{ let f=1,r=0; for(;i>0;i=Math.floor(i/base)) { f/=base; r+=f*(i%base); } return r; };
export const jitter=Array.from({length:16},(_,i)=>[halton(i+1,2)-.5,halton(i+1,3)-.5]);

// Alternate between two resolved images. The camera is offset by less than a
// pixel each frame and the results accumulate. A paused redraw repeats the
// same offset and overwrites the same image, even after a cut.
export function createHistory() {
  const world=new THREE.Matrix4(), projection=new THREE.Matrix4();
  const previousVP=new THREE.Matrix4(), viewToPrevious=new THREE.Matrix4();
  const offset=new THREE.Vector3(), eye=new THREE.Vector3();
  let lastTime, index=0, valid=false, step=0;
  return {
    viewToPrevious,
    reset() { lastTime=undefined; valid=false; index=0; step=0; },
    update(camera,time) {
      const pose=camera.matrixWorld, lens=camera.projectionMatrix;
      let advanced=false;
      if(time!==lastTime || !world.equals(pose) || !projection.equals(lens)) {
        viewToPrevious.multiplyMatrices(previousVP,pose);
        offset.setFromMatrixPosition(pose);
        // The trace of the relative rotation is 1 + 2 cos(angle).
        const a=world.elements, b=pose.elements;
        let trace=0;
        for (const i of [0,4,8]) trace+=a[i]*b[i]+a[i+1]*b[i+1]+a[i+2]*b[i+2];
        valid=lastTime!==undefined && time>=lastTime && time-lastTime<=.2
          && Math.abs(projection.elements[5]/lens.elements[5]-1)<.06 && trace>2.98 && offset.distanceToSquared(eye)<1;
        if(lastTime!==undefined) { index=1-index; step=(step+1)%jitter.length; }
        // Each pose keeps its own lens, so the slow part of a zoom still lines up.
        previousVP.multiplyMatrices(lens,camera.matrixWorldInverse);
        world.copy(pose);
        projection.copy(lens);
        eye.copy(offset);
        lastTime=time;
        advanced=true;
      }
      return {index,valid,advanced,offset:jitter[step]};
    }
  };
}

// How far each character moved since the previous frame. Their pixels follow
// them, which avoids a velocity output in every material. Limbs swinging
// inside that outline are left to the colour limit.
export const maxActors=16;
export function trackActors() {
  const centres=Array.from({length:maxActors},()=>new THREE.Vector3());
  const shifts=Array.from({length:maxActors},()=>new THREE.Vector3());
  const seen=new WeakMap();
  const tracker={centres,shifts,count:0,update(actors) {
    tracker.count=0;
    for(const {alive,drone,group} of actors) {
      if(!alive || tracker.count===maxActors) continue;
      const now=group.position, i=tracker.count++;
      let last=seen.get(group);
      if(!last) seen.set(group,last=now.clone());
      centres[i].copy(now);
      if(!drone) centres[i].y+=1;
      shifts[i].subVectors(now,last);
      // A spawn or a teleport is not motion.
      if(shifts[i].lengthSq()>.25) shifts[i].set(0,0,0);
      last.copy(now);
    }
  }};
  return tracker;
}

// The graded and resolved images are display-ready colour with logarithmic
// camera depth in alpha.
export const resolveEdges = `
  #include <common>
  #include <dithering_pars_fragment>
  varying vec2 uv0;
  uniform sampler2D graded, history, depthMap;
  uniform mat4 viewToPrevious;
  uniform vec2 pixel, outPixel, offset, clipPlanes, halfPlane;
  uniform float historyWeight;
  uniform mat3 eyeToWorld;
  uniform vec3 eyeWorld;
  uniform vec3 centres[ACTORS], shifts[ACTORS];
  uniform int actorCount;
  vec4 sampleGrade(vec2 st) {
    vec3 rgb=texture2D(graded,st).rgb;
    return vec4(rgb,dot(rgb,vec3(.2126,.7152,.0722)));
  }
  // A bilinear history fetch blurs blades of grass as the camera moves.
  // Combine the middle two Catmull-Rom taps and omit the four corners.
  // Only reconstruct colour. Negative weights would corrupt depth at edges.
  vec4 reconstruct(vec2 st) {
    vec2 t=st/outPixel-.5;
    vec2 f=fract(t), base=(floor(t)+.5)*outPixel;
    vec2 a=-.5*f*(1.-f)*(1.-f);
    vec2 d=-.5*f*f*(1.-f);
    vec2 bc=1.-a-d;
    vec2 c=f*(.5+f*(2.-1.5*f));
    vec2 mid=base+outPixel*c/bc;
    vec4 sample0=textureLod(history,mid,0.);
    vec3 rgb=sample0.rgb*bc.x*bc.y;
    rgb+=textureLod(history,vec2(base.x-outPixel.x,mid.y),0.).rgb*a.x*bc.y;
    rgb+=textureLod(history,vec2(base.x+2.*outPixel.x,mid.y),0.).rgb*d.x*bc.y;
    rgb+=textureLod(history,vec2(mid.x,base.y-outPixel.y),0.).rgb*bc.x*a.y;
    rgb+=textureLod(history,vec2(mid.x,base.y+2.*outPixel.y),0.).rgb*bc.x*d.y;
    return vec4(rgb/(1.-(a.x+d.x)*(a.y+d.y)),sample0.a);
  }
  vec3 toYCC(vec3 c) { return vec3(.25*c.r+.5*c.g+.25*c.b,.5*(c.r-c.b),.5*c.g-.25*(c.r+c.b)); }
  vec3 fromYCC(vec3 c) { float t=c.x-c.z; return vec3(t+c.y,c.x+c.z,t-c.y); }
  float sceneDepth(vec2 st) {
    float d=texture2D(depthMap,st).r;
    return clipPlanes.x/(1.-d*(1.-clipPlanes.x/clipPlanes.y));
  }
  // Blend the new sample into the accumulated image. Returns false in the
  // last argument when there is nothing usable to accumulate.
  vec3 accumulate(vec4 center, inout float depth, out bool usable) {
    usable=false;
    // Follow the nearest surface around the pixel, so the outline of an
    // object moves with the object instead of with the background.
    vec2 source=uv0-offset*pixel;
    vec2 near=uv0;
    float z=sceneDepth(source);
    for(int i=0;i<4;i++) {
      vec2 step=pixel*vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.);
      float d=sceneDepth(source+step);
      if(d<z*.97) { z=d; near=uv0+step; }
    }
    // Store this nearest depth too. Comparing it with the depth of a single
    // sample would reject every outline, where the offset alternates between
    // the object and the background.
    depth=log2(1.+z)/11.;
    vec2 st=uv0;
    // The hands and weapon are attached to the screen and stay in place.
    if(z>=1.15) {
      vec3 p=vec3((near*2.-1.)*halfPlane,-1.)*z;
      if(actorCount>0) {
        vec3 world=eyeWorld+eyeToWorld*p;
        // Leave out the ground under their feet.
        if(world.y>.13) for(int i=0;i<ACTORS;i++) {
          if(i>=actorCount) break;
          vec3 d=world-centres[i];
          if(dot(d.xz,d.xz)<.72 && abs(d.y)<1.3) { p-=shifts[i]*eyeToWorld; break; }
        }
      }
      vec4 q=viewToPrevious*vec4(p,1.);
      if(q.w<=0.) return center.rgb;
      st+=.5+.5*q.xy/q.w-near;
    }
    if(any(greaterThan(abs(st-.5),.5-.5*pixel))) return center.rgb;
    // Keep the accumulated colour within the spread of its new neighbours.
    // This removes trails behind characters and leaves, which move on their
    // own and have no motion vectors.
    // The scene may be smaller than the output. Its closest sample counts in
    // proportion to how near it lands to the centre of this output pixel.
    vec2 texel=(floor(source/pixel)+.5)*pixel;
    vec2 miss=(source-texel)/outPixel;
    float close=exp2(-2.2*dot(miss,miss));
    vec3 now=toYCC(texture2D(graded,texel).rgb), mean=now, square=now*now;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) {
      if(x==0 && y==0) continue;
      vec3 c=toYCC(texture2D(graded,texel+vec2(float(x),float(y))*pixel).rgb);
      mean+=c; square+=c*c;
    }
    mean/=9.;
    vec3 spread=sqrt(max(square/9.-mean*mean,vec3(0.)))*1.1+.0015;
    now=mix(toYCC(center.rgb),now,close);
    vec4 old=reconstruct(st);
    vec3 delta=toYCC(max(old.rgb,vec3(0.)))-mean;
    vec3 ratio=abs(delta)/spread;
    float excess=max(ratio.x,max(ratio.y,ratio.z));
    vec3 held=mean+delta/max(1.,excess);
    vec2 motion=(st-uv0)/outPixel;
    // A newly exposed surface starts over with more of the current frame.
    float gap=abs(old.a*11.-log2(1.+z));
    // Something that moved by itself falls outside the spread. Trust the new
    // frame more there to keep walking characters crisp.
    float moved=.28*smoothstep(1.15,3.2,excess);
    float fresh=max(max(smoothstep(.25,.8,gap)*.5,moved),min(.12,.006*length(motion)));
    usable=true;
    return fromYCC(mix(held,now,clamp(historyWeight*mix(.35,1.45,close)+fresh,0.,1.)));
  }
  vec3 resolve(vec4 center) {
    vec2 x=vec2(1.,0.), y=vec2(0.,1.);
    vec4 n=sampleGrade(uv0+y*pixel), s=sampleGrade(uv0-y*pixel);
    vec4 e=sampleGrade(uv0+x*pixel), w=sampleGrade(uv0-x*pixel);
    float lo=min(center.a,min(min(n.a,s.a),min(e.a,w.a)));
    float hi=max(center.a,max(max(n.a,s.a),max(e.a,w.a)));
    float contrast=hi-lo;
    float threshold=max(.011,.046*hi);
    if(contrast<=threshold) return center.rgb;

    // A continuous Sobel tangent avoids switching directions abruptly
    // as a diagonal crosses a pixel centre. Reconstruct along this edge
    // so smoothing a stair step leaves the opposite side of a line alone.
    vec4 ne=sampleGrade(uv0+pixel), sw=sampleGrade(uv0-pixel);
    vec4 nw=sampleGrade(uv0+(y-x)*pixel), se=sampleGrade(uv0+(x-y)*pixel);
    vec2 tangent=vec2(2.*(s.a-n.a)+se.a+sw.a-ne.a-nw.a,
                      2.*(e.a-w.a)+ne.a+se.a-nw.a-sw.a);
    float gradient=length(tangent);
    // Both offsets are less than one texel. Reuse the same neighbourhood
    // for the two symmetric bilinear samples instead of dependent reads.
    vec2 f=abs(tangent)*(.79/max(gradient,contrast));
    vec3 diag=tangent.x*tangent.y>=0. ? ne.rgb+sw.rgb : nw.rgb+se.rgb;
    vec3 along=mix(mix(center.rgb,.5*(e.rgb+w.rgb),f.x),
                   mix(.5*(s.rgb+n.rgb),.5*diag,f.x),f.y);
    // Isolated highlights have no reliable tangent. Limit the contrast
    // of these one-pixel peaks without spreading them beyond the cross.
    vec3 mean=.25*(n.rgb+s.rgb+e.rgb+w.rgb);
    float alignment=smoothstep(.5,3.2,gradient/contrast);
    vec3 result=mix(center.rgb,along,.23*alignment);
    float peak=abs(center.a-.25*(n.a+s.a+e.a+w.a))/contrast;
    result=mix(result,mean,mix(.132,.092,alignment)+.062*smoothstep(.55,.9,peak));
    return mix(center.rgb,result,smoothstep(threshold,threshold*2.,contrast));
  }
  void main() {
    vec4 center=texture2D(graded,uv0-offset*pixel);
    vec3 colour;
    float depth=center.a;
    bool usable=false;
    // historyWeight is the share of the new frame. Zero means no history:
    // the first frame, a cut, or a size without storage for it.
    if(historyWeight>0.) colour=accumulate(center,depth,usable);
    if(!usable) colour=resolve(sampleGrade(uv0));
    gl_FragColor=vec4(colour,depth);
    #ifdef TO_SCREEN
      gl_FragColor.a=1.;
      #include <dithering_fragment>
    #endif
  }`;

// Averaging offset frames softens the image slightly. Restore local contrast
// but limit the overshoot past the values already present around the pixel.
export const present = `
  #include <common>
  #include <dithering_pars_fragment>
  varying vec2 uv0;
  uniform sampler2D resolved;
  uniform vec2 outPixel;
  void main() {
    vec3 c=texture2D(resolved,uv0).rgb;
    vec3 n=texture2D(resolved,uv0+vec2(0.,outPixel.y)).rgb, s=texture2D(resolved,uv0-vec2(0.,outPixel.y)).rgb;
    vec3 e=texture2D(resolved,uv0+vec2(outPixel.x,0.)).rgb, w=texture2D(resolved,uv0-vec2(outPixel.x,0.)).rgb;
    vec3 lo=min(c,min(min(n,s),min(e,w))), hi=max(c,max(max(n,s),max(e,w)));
    vec3 room=.18*(hi-lo);
    gl_FragColor=vec4(clamp(c+.95*(c-.25*(n+s+e+w)),lo-room,hi+room),1.);
    #include <dithering_fragment>
  }`;
