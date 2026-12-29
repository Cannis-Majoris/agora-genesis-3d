import * as THREE from 'three';

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createTerrainDetailTexture(maxAniso = 4) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry(1101);

  ctx.fillStyle = '#EAE4D8';
  ctx.fillRect(0, 0, size, size);

  // Fine mineral paper / soil stippling for crisp non-flat albedo modulation
  for (let i = 0; i < 6500; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.6 + rng() * 1.8;
    const v = 212 + Math.floor(rng() * 34);
    ctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
    ctx.fillRect(x, y, r, r);
  }
  // Subtle organic meadow blades / pebble flecks
  for (let i = 0; i < 1600; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 1 + rng() * 3;
    const h = 1 + rng() * 2;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(92,86,74,0.08)' : 'rgba(255,250,238,0.12)';
    ctx.fillRect(x, y, w, h);
  }

  return finalizeTexture(canvas, { repeatX: 12, repeatY: 12, srgb: true, anisotropy: maxAniso });
}

export function createWaterBumpTexture(maxAniso = 4) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const w1 = Math.sin(u * 4 + Math.cos(v * 2) * 1.1);
      const w2 = Math.sin(v * 7 - u * 2);
      const w3 = Math.cos(u * 9 + v * 5) * 0.5;
      const val = Math.floor(128 + (w1 * 0.45 + w2 * 0.35 + w3 * 0.2) * 58);
      const idx = (y * size + x) * 4;
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = val;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, { repeatX: 5, repeatY: 9, srgb: false, anisotropy: maxAniso });
}

export function createPlasterTexture(maxAniso = 4) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry(2203);

  ctx.fillStyle = '#E1D7C4';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3200; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1 + rng() * 3;
    const light = rng() > 0.5;
    ctx.fillStyle = light ? 'rgba(255,250,240,0.16)' : 'rgba(130,118,98,0.09)';
    ctx.fillRect(x, y, s, s);
  }
  return finalizeTexture(canvas, { repeatX: 2, repeatY: 2, srgb: true, anisotropy: maxAniso });
}

export function createStoneMasonryTexture(maxAniso = 4) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry(3307);

  ctx.fillStyle = '#9E9686';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r += 1) {
    const cols = 4;
    const colW = size / cols;
    const offset = r % 2 === 0 ? 0 : colW * 0.5;
    for (let c = -1; c <= cols; c += 1) {
      const shade = 178 + Math.floor((rng() - 0.5) * 28);
      ctx.fillStyle = `rgb(${shade},${shade - 6},${shade - 18})`;
      ctx.fillRect(c * colW + offset + 2, r * rowH + 2, colW - 4, rowH - 4);
      ctx.fillStyle = 'rgba(255,248,234,0.16)';
      ctx.fillRect(c * colW + offset + 2, r * rowH + 2, colW - 4, 2);
    }
  }
  return finalizeTexture(canvas, { repeatX: 2, repeatY: 2, srgb: true, anisotropy: maxAniso });
}

export function createTimberTexture(maxAniso = 4) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry(4409);

  ctx.fillStyle = '#7A5638';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const tone = Math.floor((rng() - 0.5) * 22);
    ctx.fillStyle = `rgba(${104 + tone},${72 + tone},${46 + tone},0.48)`;
    ctx.fillRect(0, y, size, 2);
  }
  // Plank seams
  ctx.fillStyle = 'rgba(42,28,16,0.45)';
  for (let p = 1; p < 6; p += 1) {
    ctx.fillRect(0, Math.floor((p * size) / 6), size, 2);
  }
  return finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: maxAniso });
}

export function createRoofTileTexture(maxAniso = 4) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry(5513);

  ctx.fillStyle = '#7C3E2B';
  ctx.fillRect(0, 0, size, size);

  const rows = 10;
  const cols = 8;
  const rw = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r += 1) {
    const shift = r % 2 === 0 ? 0 : cw * 0.5;
    for (let c = -1; c <= cols; c += 1) {
      const d = Math.floor((rng() - 0.5) * 28);
      ctx.fillStyle = `rgb(${168 + d},${86 + Math.floor(d * 0.6)},${60 + Math.floor(d * 0.5)})`;
      ctx.fillRect(c * cw + shift + 1, r * rw + 2, cw - 2, rw - 3);
      ctx.fillStyle = 'rgba(60,26,18,0.32)';
      ctx.fillRect(c * cw + shift + 1, (r + 1) * rw - 2, cw - 2, 2);
    }
  }
  return finalizeTexture(canvas, { repeatX: 2, repeatY: 2, srgb: true, anisotropy: maxAniso });
}

export function createPlazaMosaicTexture(maxAniso = 4) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#C8BFA9';
  ctx.fillRect(0, 0, size, size);

  const rings = [
    { r: 245, color: '#9D9482' },
    { r: 222, color: '#D3CAB7' },
    { r: 170, color: '#B4AA96' },
    { r: 152, color: '#DCD4C3' },
    { r: 90, color: '#B27C37' },
    { r: 76, color: '#D6CCB7' },
    { r: 34, color: '#8F6A30' },
  ];
  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.fillStyle = ring.color;
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(66,58,46,0.42)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
    ctx.lineTo(cx + Math.cos(a) * 245, cy + Math.sin(a) * 245);
    ctx.stroke();
  }

  return finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: maxAniso });
}

export function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(18,16,13,0.46)');
  g.addColorStop(0.55, 'rgba(18,16,13,0.2)');
  g.addColorStop(1, 'rgba(18,16,13,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createFootpathTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData = { canvas, ctx, size };
  return tex;
}

export function updateFootpathTexture(tex, trafficGrid, fertilityGrid, gridRes, showFertility = false) {
  const meta = tex?.userData;
  if (!meta || !Array.isArray(trafficGrid)) return;
  const { canvas, ctx, size } = meta;
  ctx.clearRect(0, 0, size, size);
  const cell = size / gridRes;

  for (let gz = 0; gz < gridRes; gz += 1) {
    for (let gx = 0; gx < gridRes; gx += 1) {
      const idx = gz * gridRes + gx;
      const tr = trafficGrid[idx] || 0;
      const fert = Array.isArray(fertilityGrid) ? (fertilityGrid[idx] || 0.5) : 0.5;
      const cx = (gx + 0.5) * cell;
      const cy = (gz + 0.5) * cell;

      if (showFertility && fert > 0.52) {
        const fa = Math.min(0.45, (fert - 0.52) * 0.9);
        ctx.fillStyle = `rgba(94, 143, 110, ${fa.toFixed(3)})`;
        ctx.fillRect(gx * cell, gz * cell, cell + 0.5, cell + 0.5);
      }

      if (tr > 0.04) {
        const alpha = Math.min(0.62, tr * 0.72);
        ctx.fillStyle = `rgba(176, 152, 112, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * (0.36 + tr * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  tex.needsUpdate = true;
}

export function createGlassFacadeTexture(maxAniso = 4) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry(6619);

  // Warm bronze-tinted architectural curtain wall
  ctx.fillStyle = '#5E5548';
  ctx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 8;
  const cw = size / cols;
  const rh = size / rows;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const shade = 102 + Math.floor((rng() - 0.5) * 32);
      ctx.fillStyle = `rgb(${shade + 12},${shade + 4},${shade - 10})`;
      ctx.fillRect(c * cw + 2, r * rh + 2, cw - 4, rh - 4);
      // Warm diagonal architectural sheen strip (solid fill, no gradients)
      ctx.fillStyle = 'rgba(244,230,204,0.16)';
      ctx.fillRect(c * cw + 3, r * rh + 3, cw - 6, 4);
    }
  }
  // Crisp bronze mullions
  ctx.fillStyle = '#332E27';
  for (let c = 0; c <= cols; c += 1) ctx.fillRect(c * cw - 1, 0, 2, size);
  for (let r = 0; r <= rows; r += 1) ctx.fillRect(0, r * rh - 1, size, 2);

  return finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: maxAniso });
}

export function createWindowEmissiveTexture(maxAniso = 4) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry(7727);

  ctx.fillStyle = '#3B342B';
  ctx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 4;
  const cw = size / cols;
  const rh = size / rows;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const lit = rng();
      if (lit > 0.28) {
        const v = 212 + Math.floor(rng() * 38);
        ctx.fillStyle = `rgb(${v},${Math.round(v * 0.78)},${Math.round(v * 0.44)})`;
      } else {
        ctx.fillStyle = '#564C3F';
      }
      ctx.fillRect(c * cw + 3, r * rh + 6, cw - 6, rh - 12);
    }
  }
  return finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: maxAniso });
}

export function createTextureBundle(maxAniso = 4) {
  return {
    terrain: createTerrainDetailTexture(maxAniso),
    waterBump: createWaterBumpTexture(maxAniso),
    plaster: createPlasterTexture(maxAniso),
    stone: createStoneMasonryTexture(maxAniso),
    timber: createTimberTexture(maxAniso),
    roof: createRoofTileTexture(maxAniso),
    plaza: createPlazaMosaicTexture(maxAniso),
    glassFacade: createGlassFacadeTexture(maxAniso),
    windowGrid: createWindowEmissiveTexture(maxAniso),
    shadow: createContactShadowTexture(),
    footpath: createFootpathTexture(),
  };
}
