// One sun for direct light, the HDR panorama, reflections and atmospheric
// scattering. Distance also sets the centre of the directional depth range.
export const duskSun = Object.freeze({x:-7.8,y:22.6,z:-106});

// The orthographic shadow camera follows the player. Snap in the camera's
// own right/up basis so diagonal motion never moves a static edge through
// the shadow texels. Retain the centre's distance along the light axis.
export function shadowGrid(direction, texel) {
  const right=direction.clone().set(direction.z,0,-direction.x).normalize();
  const up=direction.clone().cross(right).normalize();
  function correction(basis,x,z) {
    const s=basis.x*x+basis.z*z;
    return Math.round(s/texel)*texel-s;
  }
  return (target,x,z)=>target.set(x,0,z)
    .addScaledVector(right,correction(right,x,z))
    .addScaledVector(up,correction(up,x,z));
}
const azimuth = Math.atan2(-duskSun.x,-duskSun.z);
const elevation = Math.atan2(duskSun.y,Math.hypot(duskSun.x,duskSun.z));

// The disc in sunset.hdr sits at u=.600, elevation 6 degrees. Raise the
// low sky without exposing the photographic landscape below the horizon.
export const panoramaGLSL = `
  float skyAngle(vec3 dir) { return atan(dir.x,-dir.z)+${azimuth.toFixed(7)}; }
  vec2 panoramaUV(float angle, float height) {
    const float sunHeight=${elevation.toFixed(7)};
    const float sourceHeight=.10472;
    float alt=asin(clamp(height,0.,1.));
    float shift=(sunHeight-sourceHeight)*(1.-smoothstep(sunHeight,.63,alt));
    float horizon=mix(alt*sourceHeight/sunHeight,alt-shift,smoothstep(sunHeight-.035,sunHeight+.035,alt));
    float facing=smoothstep(.58,.993,cos(angle));
    return vec2(fract(.600+angle*.159155),.5+.31831*mix(alt,horizon,facing));
  }
`;
