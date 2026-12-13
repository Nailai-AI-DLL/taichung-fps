// Read the resolved HDR image before bloom, tone mapping and the HTML HUD.
// Alpha holds the dry fraction of the opaque surface. Only water pixels trace
// rays, and misses retain the material's local cubemap or sky reflection.
export const optics = `
  uniform vec3 eyeWorld;
  uniform sampler2D slopes;
  uniform float windTime;
  uniform float lensScale;

  vec3 reflectedScene(vec3 base, float wet, float depth) {
    if (wet<.045 || depth<.85 || depth>62.) return base;
    vec3 p=vec3((uv0*2.-1.)*halfPlane,-1.)*depth;
    vec3 world=eyeWorld+eyeToWorld*p;
    // Reject mixed silhouette samples, including the first-person layer.
    if(abs(world.y-.045)>.12) return base;
    float lod=smoothstep(4.,36.,depth)*2.8;
    vec2 flow=textureLod(slopes,world.xz*vec2(.061,.153)-windTime*vec2(.012,.007),.5+lod).gb;
    vec2 ripple=textureLod(slopes,world.xz*.27-windTime*vec2(.025,.012),1.+lod).gb;
    vec2 tilt=(flow-.5)*vec2(.032,.049)+(ripple-.5)*.026;
    vec3 normal=normalize(vec3(tilt.x,1.,tilt.y)*eyeToWorld);
    vec3 ray=normalize(p);
    float grazing=clamp(1.+dot(ray,normal),0.,1.);
    vec3 direction=reflect(ray,normal);
    if(direction.z>-.03) return base;
    // Short steps for puddles, with a longer tail to reach the opposite
    // bank at grazing angles. Refine the first depth crossing and reject
    // rays passing behind a foreground silhouette.
    float reach=105.*smoothstep(.3,.73,grazing);
    // Near the horizon a short step can project back into its own pixel.
    // Skip that footprint or the water would reflect itself at the far bank.
    float last=.07;
    for(int i=1;i<=RAY_STEPS;i++) {
      float t=float(i)/float(RAY_STEPS);
      float travel=.07+1.2*t+32.*t*t+reach*t*t*t*t*t;
      vec3 q=p+direction*travel;
      vec2 uv=screenAt(q);
      if(any(lessThan(uv,vec2(.001)))||any(greaterThan(uv,vec2(.999)))) break;
      vec2 offset=abs(uv-uv0)/pixel;
      if(max(offset.x,offset.y)<1.6) continue;
      float gap=-q.z-eyeDepth(uv);
      if(gap>0.) {
        for(int j=0;j<6;j++) {
          float mid=(last+travel)*.5;
          vec3 testPoint=p+direction*mid;
          if(-testPoint.z>eyeDepth(screenAt(testPoint))) travel=mid;
          else last=mid;
        }
        q=p+direction*travel;
        uv=screenAt(q);
        gap=-q.z-eyeDepth(uv);
        vec2 edge=min(uv,1.-uv);
        float confidence=smoothstep(.008,.087,min(edge.x,edge.y));
        confidence*=1.-smoothstep(.06+.009*travel,.26+.033*travel,abs(gap));
        confidence*=smoothstep(.14,.68,travel)*(1.-smoothstep(21.+.7*reach,33.+reach,travel));
        confidence*=1.-smoothstep(34.,62.,depth);
        vec3 hit=min(texture2D(radiance,uv).rgb,vec3(2.7));
        // Fresnel weighting keeps the thin film translucent when looking down.
        float strength=(.19+.39*grazing*grazing)*confidence*wet;
        return mix(base,hit*vec3(.85,.88,.94),strength);
      }
      last=travel;
    }
    return base;
  }

  // A deep focus range covers the park, sleeves and central line of sight.
  // Weight distant samples by relative depth to keep silhouettes intact.
  vec4 lensSample(vec2 offset, float z) {
    vec2 st=uv0+offset;
    float weight=1.-smoothstep(.032,.17,abs(eyeDepth(st)-z)/z);
    return vec4(texture2D(radiance,st).rgb*weight,weight);
  }
  vec3 distantLens(vec3 c,float z) {
    float offAxis=length((uv0-.5)*vec2(1.32,1.));
    float softness=smoothstep(37.,148.,z)*smoothstep(.035,.45,offAxis)*lensScale;
    if(softness<.025 || z>clipPlanes.y*.99) return c;
    vec2 d=pixel*min(2.2,.46+.99*softness);
    vec2 a=d*vec2(.91,.415), b=d*vec2(-.415,.91);
    vec4 s=lensSample(a,z)+lensSample(-a,z)+lensSample(b,z)+lensSample(-b,z);
    return mix(c,(c+s.rgb)/(1.+s.w),min(.9,softness));
  }
`;
