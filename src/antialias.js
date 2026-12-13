// A spatial resolve for fine silhouettes and shader detail left over after
// MSAA. The graded buffer stores perceptual brightness in its spare channel.
// No previous frame is sampled during pans, camera cuts or zooms.
export const resolveEdges = `
  #include <common>
  #include <dithering_pars_fragment>
  varying vec2 uv0;
  uniform sampler2D graded;
  uniform vec2 pixel;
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
    vec4 ne=texture2D(graded,uv0+pixel), sw=texture2D(graded,uv0-pixel);
    vec4 nw=texture2D(graded,uv0+(y-x)*pixel), se=texture2D(graded,uv0+(x-y)*pixel);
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
    gl_FragColor=vec4(resolve(texture2D(graded,uv0)),1.);
    #include <dithering_fragment>
  }`;
