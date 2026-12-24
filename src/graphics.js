import { presets } from './mobile-performance.js';

// The classic renderer is also a safe boot option on devices without HDR support.
const profiles = {
  low:     { pixelRatio: 1,    shadow: 1024, span: 40, samples: 2 },
  // The pixel ceilings stay below temporalLimit in lighting.js, where accumulated antialiasing switches off.
  medium:  { pixelRatio: 1.25, pixels: 3400000, scale: .77, shadow: 2048, span: 48, samples: 4, far: 2048 },
  high:    { pixelRatio: 2,    pixels: 3400000, scale: .72, shadow: 3072, span: 60, samples: 8, far: 4096 },
  classic: { pixelRatio: 2,    shadow: 1024, span: 55, samples: 4 },
};

// MEDIUM and HIGH draw into their own HDR target and only copy the result to the canvas.
export function usesHDR(profile, webgl2, floatTargets) {
  return !profile.classic && profile.quality !== 'low' && !!webgl2 && !!floatTargets;
}

// Canvas antialiasing is fixed when the context is created, so look before creating the renderer.
export function probeWebGL() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const result = { webgl2: !!gl, floatTargets: !!gl?.getExtension('EXT_color_buffer_float') };
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return result;
}

export function graphicsProfile(search, saved) {
  const params = new URLSearchParams(search);
  const requested = params.get('look') === 'classic' ? 'classic' : params.get('quality') || saved;
  const quality = Object.hasOwn(profiles, requested) ? requested : 'medium';
  return { ...profiles[quality], quality, classic: quality === 'classic' };
}

export function setupGraphics(select, webgl2, touch=false) {
  const key=touch?'lastblock_mobile_quality':'lastblock_quality';
  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  // The DUSK skinning shaders require WebGL 2.
  const params=new URLSearchParams(location.search);
  const requested=params.get('look')==='classic'?'classic':params.get('quality')||saved;
  const profile=webgl2 ? graphicsProfile(location.search,saved) : graphicsProfile('', 'classic');
  if(touch && webgl2) {
    for(const id of Object.keys(presets).reverse()) select.prepend(new Option(id.replace('-',' ').toUpperCase(),id));
    const id=Object.hasOwn(presets,requested)?requested: Object.hasOwn(profiles,requested)?null:'mobile';
    if(id) Object.assign(profile,presets[id],{preset:id});
  }
  if (!webgl2) {
    select.disabled = true;
    select.title = 'DUSK requires WebGL 2';
  }
  // One more texture lookup per lit pixel, which phones spend elsewhere.
  if(touch) profile.far=0;
  if(touch && !profile.preset) profile.pixelRatio=Math.min(profile.pixelRatio,1.25);
  select.value = profile.preset || profile.quality;
  select.addEventListener('change', () => {
    try { localStorage.setItem(key, select.value); } catch {}
    const url = new URL(location.href);
    url.searchParams.delete('look');
    url.searchParams.set('quality', select.value);
    location.replace(url);
  });
  return profile;
}
