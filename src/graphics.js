// The classic renderer is also a safe boot option on devices without HDR support.
const profiles = {
  low:     { pixelRatio: 1,    shadow: 1024, span: 40, samples: 2 },
  medium:  { pixelRatio: 1.25, shadow: 2048, span: 48, samples: 4 },
  high:    { pixelRatio: 2,    shadow: 3072, span: 60, samples: 8 },
  classic: { pixelRatio: 2,    shadow: 1024, span: 55, samples: 4 },
};

export function graphicsProfile(search, saved) {
  const params = new URLSearchParams(search);
  const requested = params.get('look') === 'classic' ? 'classic' : params.get('quality') || saved;
  const quality = Object.hasOwn(profiles, requested) ? requested : 'medium';
  return { ...profiles[quality], quality, classic: quality === 'classic' };
}

export function setupGraphics(select, webgl2) {
  let saved;
  try { saved = localStorage.getItem('lastblock_quality'); } catch {}
  // The DUSK skinning shaders require WebGL 2.
  const profile = webgl2 ? graphicsProfile(location.search, saved) : graphicsProfile('', 'classic');
  if (!webgl2) {
    select.disabled = true;
    select.title = 'DUSK requires WebGL 2';
  }
  select.value = profile.quality;
  select.addEventListener('change', () => {
    try { localStorage.setItem('lastblock_quality', select.value); } catch {}
    const url = new URL(location.href);
    url.searchParams.delete('look');
    url.searchParams.set('quality', select.value);
    location.replace(url);
  });
  return profile;
}
