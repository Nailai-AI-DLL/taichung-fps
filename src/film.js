// A small centre-weighted light meter. Reduce log luminance in the mip
// chain on the GPU and retain only the previous frame's mean for adaptation.
// The HUD and post-processed bloom never enter the measurement.
export const meterSize = 32;
const lastMip = Math.log2(meterSize).toFixed(1);

export function meterResponse(time, previous) {
  // Use the simulation clock. A new game, a cut or a long jump should not
  // inherit the exposure of the menu or a previous view.
  if (previous===undefined || time<previous || time-previous>.35) return 1;
  return 1-Math.exp(-(time-previous)/.43);
}

const readMeter = `
  uniform sampler2D meter;
  float meanEV() {
    vec2 total=textureLod(meter,vec2(.5),${lastMip}).rg;
    return total.x/max(total.y,.001);
  }
`;

export const measureLight = readMeter + `
  varying vec2 uv0;
  uniform sampler2D radiance;
  uniform float response;
  float stops(vec2 st) {
    vec3 colour=texture2D(radiance,st).rgb;
    // Keep single lamps and black seams from dominating the average.
    return log2(clamp(dot(colour,vec3(.2126,.7152,.0722)),.008,.48));
  }
  void main() {
    vec2 d=vec2(.32,.16)/${meterSize.toFixed(1)};
    vec2 e=vec2(-d.y,d.x);
    float ev=.25*(stops(uv0-d)+stops(uv0+d)+stops(uv0-e)+stops(uv0+e));
    vec2 r=uv0-vec2(.5,.55);
    float weight=.12+exp2(-9.*dot(r,r));
    if (response<1.) ev=mix(meanEV(),ev,response);
    gl_FragColor=vec4(weight*ev,weight,0.,1.);
  }
`;

// The three vertices of the grading pass use the same exposure. Keep the
// sunset legible even when the player looks down into the shaded grass.
export const gradeVertex = readMeter + `
  varying vec2 uv0;
  varying float exposure;
  void main() {
    uv0=position.xy*.5+.5;
    gl_Position=vec4(position.xy,0.,1.);
    exposure=exp2(clamp((log2(.058)-meanEV())*.31,-.34,.30));
  }
`;

export const film = `
  varying float exposure;
  vec3 printColour(vec3 c, float depth) {
    c=max(c,vec3(0.))*exposure;
    float y=dot(c,vec3(.2126,.7152,.0722));
    float gold=smoothstep(.032,.21,c.r-c.b);
    float leaf=smoothstep(.004,.055,c.g-c.b)*smoothstep(-.004,.017,c.g-c.r*.72);
    // Split tone. Cool the shaded city while keeping olive and amber in
    // transmitted foliage. Neutralise the brightest window reflections.
    c=mix(vec3(y),c,1.01+.09*gold-.16*smoothstep(.43,1.28,y));
    c*=mix(vec3(.972,.998,1.048),vec3(1.075,1.028,.951),smoothstep(.043,.34,y));
    c+=vec3(.017,.014,-.012)*leaf*min(1.,y*5.);
    // Shape the toe using luminance to preserve the hue of dark fabrics.
    // Bring out nearby stitching without lifting all the shadows in town.
    float toe=.685+.69*y/(.088+y);
    c*=toe+(.33-.12*gold)*(1.-smoothstep(.45,1.55,depth));
    const float knee=.45;
    vec3 over=max(c-knee,vec3(0.));
    c=min(c,vec3(knee))+over/(1.+over/(1.-knee));
    vec2 corner=uv0-.5;
    return max(c,vec3(0.))*(1.-.37*dot(corner,corner))+vec3(.0018,.00195,.00245);
  }
`;
