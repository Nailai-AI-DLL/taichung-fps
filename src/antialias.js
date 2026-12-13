// A spatial resolve for fine silhouettes and shader detail left over after
// MSAA. The graded buffer stores perceptual brightness in its spare channel.
// No previous frame is sampled during pans, camera cuts or zooms.
export const resolveEdges = `
  #include <common>
  #include <dithering_pars_fragment>
  varying vec2 uv0;
  uniform sampler2D graded;
  uniform vec2 pixel;
  float lumaAt(vec2 offset) {
    return texture2D(graded, uv0 + offset*pixel).a;
  }
  vec3 resolve(vec4 center) {
    vec2 x=vec2(1.,0.), y=vec2(0.,1.);
    vec4 n=texture2D(graded,uv0+y*pixel), s=texture2D(graded,uv0-y*pixel);
    vec4 e=texture2D(graded,uv0+x*pixel), w=texture2D(graded,uv0-x*pixel);
    float lo=min(center.a,min(min(n.a,s.a),min(e.a,w.a)));
    float hi=max(center.a,max(max(n.a,s.a),max(e.a,w.a)));
    float contrast=hi-lo;
    float threshold=max(.011,.046*hi);
    if(contrast<=threshold) return center.rgb;

    // A continuous Sobel tangent avoids switching directions abruptly
    // as a diagonal crosses a pixel centre. Reconstruct along this edge
    // so smoothing a stair step leaves the opposite side of a line alone.
    float ne=lumaAt(x+y), nw=lumaAt(y-x), se=lumaAt(x-y), sw=lumaAt(-x-y);
    vec2 tangent=vec2(2.*(s.a-n.a)+se+sw-ne-nw,2.*(e.a-w.a)+ne+se-nw-sw);
    float gradient=length(tangent);
    vec2 stepUV=pixel*tangent*(.79/max(gradient,contrast));
    vec3 along=.5*(texture2D(graded,uv0+stepUV).rgb+texture2D(graded,uv0-stepUV).rgb);
    // Isolated highlights have no reliable tangent. Limit the contrast
    // of these one-pixel peaks without spreading them beyond the cross.
    vec3 mean=.25*(n.rgb+s.rgb+e.rgb+w.rgb);
    float alignment=smoothstep(.5,3.2,gradient/contrast);
    vec3 result=mix(center.rgb,along,.23*alignment);
    result=mix(result,mean,mix(.128,.071,alignment));
    return mix(center.rgb,result,smoothstep(threshold,threshold*2.,contrast));
  }
  void main() {
    gl_FragColor=vec4(resolve(texture2D(graded,uv0)),1.);
    #include <dithering_fragment>
  }`;
