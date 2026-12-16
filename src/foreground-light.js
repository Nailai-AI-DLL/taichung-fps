import { canopyGLSL } from './canopy.js';

// Share the park's existing capture. No additional scene render or history.
export function finishForeground(shader, light) {
  if (!light) return;
  const { canopy, wetSky, probeReady } = light;
  Object.assign(shader.uniforms,{wetSky,probeReady},canopy?.uniforms);
  shader.fragmentShader=(canopy?canopyGLSL:'')+`
    uniform samplerCube wetSky;
    uniform bool probeReady;
  `+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    // Widen specular lobes where normals change faster than a pixel.
    vec3 nx=dFdx(normal), ny=dFdy(normal);
    float variance=min(.13,.26*(dot(nx,nx)+dot(ny,ny)));
    roughnessFactor=min(1.,sqrt(roughnessFactor*roughnessFactor+variance));
  `).replace('#include <opaque_fragment>',`
    vec3 fpView=normalize(vViewPosition);
    vec3 fpWorld=cameraPosition-inverseTransformDirection(fpView,viewMatrix)*length(vViewPosition);
    float cover=0.;
    ${canopy?`
      vec2 lightAtHand=parkSun(fpWorld.xz+castSlope*max(0.,fpWorld.y),2.);
      cover=lightAtHand.x-lightAtHand.y;
    `:''}
    float grazing=pow(1.-clamp(dot(normal,fpView),0.,1.),4.);
    float shine=1.-roughnessFactor;
    if(probeReady){
      vec3 r=inverseTransformDirection(reflect(-fpView,normal),viewMatrix);
      vec3 skyColor=textureCube(wetSky,r).rgb;
      outgoingLight+=min(skyColor,vec3(1.25))*shine*shine*
        (.026+.16*metalnessFactor+.21*grazing);
    }
    outgoingLight*=mix(vec3(1.045,1.,.953),vec3(.48,.58,.72),cover);
    #include <opaque_fragment>
  `);
}
