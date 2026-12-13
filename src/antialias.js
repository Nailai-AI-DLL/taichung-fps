import * as THREE from '../vendor/three.module.min.js';

// Keep two unfiltered exposures. Camera movement supplies the subpixel
// offsets without vibrating the projection or accumulating a trail. A
// paused redraw must read and overwrite the same pair, even after a cut.
export function createHistory() {
  const world=new THREE.Matrix4(), projection=new THREE.Matrix4();
  const previousVP=new THREE.Matrix4(), viewToPrevious=new THREE.Matrix4();
  const offset=new THREE.Vector3(), eye=new THREE.Vector3();
  let lastTime, index=0, valid=false;
  return {
    viewToPrevious,
    reset() { lastTime=undefined; valid=false; index=0; },
    update(camera,time) {
      const pose=camera.matrixWorld, lens=camera.projectionMatrix;
      if(time!==lastTime || !world.equals(pose) || !projection.equals(lens)) {
        viewToPrevious.multiplyMatrices(previousVP,pose);
        offset.setFromMatrixPosition(pose);
        // The trace of the relative rotation is 1 + 2 cos(angle).
        const a=world.elements, b=pose.elements;
        let trace=0;
        for (const i of [0,4,8]) trace+=a[i]*b[i]+a[i+1]*b[i+1]+a[i+2]*b[i+2];
        valid=lastTime!==undefined && time>=lastTime && time-lastTime<=.2
          && projection.equals(lens) && trace>2.98 && offset.distanceToSquared(eye)<1;
        if(lastTime!==undefined) index=1-index;
        previousVP.multiplyMatrices(lens,camera.matrixWorldInverse);
        world.copy(pose);
        projection.copy(lens);
        eye.copy(offset);
        lastTime=time;
      }
      return {index,valid};
    }
  };
}

// The display-ready target stores logarithmic camera depth in alpha.
// Compute luma locally to keep history to one additional RGBA8 texture.
export const resolveEdges = `
  #include <common>
  #include <dithering_pars_fragment>
  varying vec2 uv0;
  uniform sampler2D graded, history, depthMap;
  uniform mat4 viewToPrevious;
  uniform vec2 pixel, clipPlanes, halfPlane;
  uniform float historyWeight;
  vec4 sampleGrade(vec2 st) {
    vec3 rgb=texture2D(graded,st).rgb;
    return vec4(rgb,dot(rgb,vec3(.2126,.7152,.0722)));
  }
  // A bilinear history fetch blurs blades of grass as the camera moves.
  // Combine the middle two Catmull-Rom taps and omit the four corners.
  // Only reconstruct colour. Negative weights would corrupt depth at edges.
  vec4 reconstruct(vec2 st) {
    vec2 t=st/pixel-.5;
    vec2 f=fract(t), base=(floor(t)+.5)*pixel;
    vec2 a=-.5*f*(1.-f)*(1.-f);
    vec2 d=-.5*f*f*(1.-f);
    vec2 bc=1.-a-d;
    vec2 c=f*(.5+f*(2.-1.5*f));
    vec2 mid=base+pixel*c/bc;
    vec4 sample0=textureLod(history,mid,0.);
    vec3 rgb=sample0.rgb*bc.x*bc.y;
    rgb+=textureLod(history,vec2(base.x-pixel.x,mid.y),0.).rgb*a.x*bc.y;
    rgb+=textureLod(history,vec2(base.x+2.*pixel.x,mid.y),0.).rgb*d.x*bc.y;
    rgb+=textureLod(history,vec2(mid.x,base.y-pixel.y),0.).rgb*bc.x*a.y;
    rgb+=textureLod(history,vec2(mid.x,base.y+2.*pixel.y),0.).rgb*bc.x*d.y;
    return vec4(rgb/(1.-(a.x+d.x)*(a.y+d.y)),sample0.a);
  }
  vec3 temporal(vec3 now, vec3 center, vec3 lower, vec3 upper) {
    if(historyWeight<=0.) return now;
    float d=texture2D(depthMap,uv0).r;
    float z=clipPlanes.x/(1.-d*(1.-clipPlanes.x/clipPlanes.y));
    // Screen-attached foreground and HUD have no world-space motion.
    if(z<1.15) return now;
    vec3 p=vec3((uv0*2.-1.)*halfPlane,-1.)*z;
    vec4 q=viewToPrevious*vec4(p,1.);
    if(q.w<=0.) return now;
    vec2 st=.5+.5*q.xy/q.w;
    vec2 motion=(st-uv0)/pixel;
    float speed=dot(motion,motion);
    if(speed>=400. || any(greaterThan(abs(st-.5),.5-.5*pixel))) return now;
    vec4 old=reconstruct(st);
    // Reject newly exposed surfaces. Allow for one half step of log
    // depth quantisation and some slope within the bilinear footprint.
    float dz=abs(old.a*11.-log2(1.+q.w));
    float trust=(1.-smoothstep(.028,.12,dz))*(1.-smoothstep(4.,400.,speed));
    // Moving foliage and reflections have no rigid motion vectors.
    // Constrain them to the new colour envelope and favour the new frame
    // when the old sample differs too much from the reconstructed edge.
    vec3 delta=old.rgb-now;
    trust*=1.-smoothstep(.012,.092,dot(delta,delta));
    float weight=historyWeight*trust;
    return mix(mix(now,center,1.64*weight),clamp(old.rgb,lower,upper),weight);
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
    vec3 lower=min(center.rgb,min(min(n.rgb,s.rgb),min(e.rgb,w.rgb)));
    vec3 upper=max(center.rgb,max(max(n.rgb,s.rgb),max(e.rgb,w.rgb)));
    return temporal(mix(center.rgb,result,smoothstep(threshold,threshold*2.,contrast)),center.rgb,lower,upper);
  }
  void main() {
    gl_FragColor=vec4(resolve(sampleGrade(uv0)),1.);
    #include <dithering_fragment>
  }`;
