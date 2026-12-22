// Shrinks decoded images to a maximum side. Four 2K guns would take about 260 MB of graphics memory with mipmaps.
export function limitMaps(root, size, canvas = () => document.createElement('canvas')) {
  const seen = new Set();
  root.traverse((o) => {
    for (const mat of [o.material].flat()) for (const tex of Object.values(mat || {})) {
      if (!tex?.isTexture || seen.has(tex.source)) continue;
      seen.add(tex.source);
      const image = tex.source.data, scale = size / Math.max(image?.width || 0, image?.height || 0);
      if (!(scale < 1)) continue;
      const small = canvas();
      small.width = Math.round(image.width * scale); small.height = Math.round(image.height * scale);
      small.getContext('2d').drawImage(image, 0, 0, small.width, small.height);
      tex.source.data = small; image.close?.();
    }
  });
}
