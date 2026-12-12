// Deterministic procedural noise & open-world heightfield/landmark registry

export const WORLD_SIZE = 6400;
export const WORLD_HALF = WORLD_SIZE / 2;

export const LANDMARKS = {
  airbase: { name: 'Valkyrie Airbase', x: 0, z: 0, elevation: 28 },
  bayBridge: { name: 'Golden Bay Bridge', x: -510, z: 520, elevation: 58 },
  city: { name: 'Port Meridian City', x: -1050, z: 1050, elevation: 12 },
  canyonBridge: { name: 'Redrock Gorge Arch', x: -1350, z: -1050, elevation: 195 },
  alpinePeak: { name: 'Sentinel Alpine Peak', x: 1450, z: -1450, elevation: 520 },
  carrier: { name: 'USS Vanguard Carrier', x: 1550, z: 1450, elevation: 18 },
  volcano: { name: 'Caldera Island', x: 2250, z: 1750, elevation: 340 },
  coralAtoll: { name: 'Coral Cove Atoll', x: 520, z: 1950, elevation: 42 },
  emeraldIsle: { name: 'Emerald Twin Peaks', x: -1950, z: 2050, elevation: 145 },
  beaconIsle: { name: 'Beacon Reef Isle', x: 2350, z: -480, elevation: 115 }
};

function fract(v) {
  return v - Math.floor(v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hash2(ix, iz) {
  const h = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return fract(h);
}

export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm(x, z, octaves = 5, lacunarity = 2.04, gain = 0.5) {
  let value = 0;
  let amplitude = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amplitude * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    norm += amplitude;
    freq *= lacunarity;
    amplitude *= gain;
  }
  return value / norm;
}

export function ridgedNoise(x, z, octaves = 4) {
  let value = 0;
  let amplitude = 0.5;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(valueNoise2D(x * freq, z * freq) * 2 - 1);
    n = n * n * weight;
    weight = Math.max(0.25, Math.min(1, n * 1.4));
    value += n * amplitude;
    norm += amplitude;
    freq *= 2.12;
    amplitude *= 0.5;
  }
  return value / norm;
}

/**
 * Deterministic world terrain height at (x, z) in meters.
 * Sea level is y = 0.
 */
export function getTerrainHeight(x, z) {
  // Base continental elevation + rolling hills + ridged mountains
  const nx = x * 0.00055;
  const nz = z * 0.00055;

  const continent = fbm(nx + 3.1, nz - 1.7, 4);
  const detail = fbm(x * 0.0024 - 5.2, z * 0.0024 + 2.8, 3);
  const ridges = ridgedNoise(x * 0.00095 + 1.4, z * 0.00095 + 4.2, 4);

  // Island/peninsula radial falloff near outer map boundary so edges meet open ocean
  const edgeDist = Math.max(Math.abs(x), Math.abs(z)) / WORLD_HALF;
  const edgeMask = 1 - smoothstep(0.76, 0.98, edgeDist);

  let h = continent * 125 + detail * 28;

  // Amplify mountains mostly in northern/western/eastern highlands
  const mountainMask = smoothstep(-0.15, 0.55, continent + 0.15);
  h += ridges * 360 * mountainMask;

  // Apply edge ocean falloff
  h = lerp(-36, h, edgeMask);

  // 1. Home Airbase Plateau at (0, 0) -> flat 28m for runway & hangars
  const abDx = Math.max(0, Math.abs(x) - 110);
  const abDz = Math.max(0, Math.abs(z) - 560);
  const abDist = Math.hypot(abDx, abDz);
  const abBlend = 1 - smoothstep(0, 260, abDist);
  h = lerp(h, 28, abBlend);

  // 2. Bay City Waterfront Plateau at (-1050, 1050) -> flat 12m
  const cityDist = Math.hypot(x - LANDMARKS.city.x, z - LANDMARKS.city.z);
  const cityBlend = 1 - smoothstep(230, 410, cityDist);
  h = lerp(h, 12, cityBlend);

  // 3. Bay Channel under Suspension Bridge (-510, 520)
  const bayDist = Math.hypot((x - LANDMARKS.bayBridge.x) * 0.85, (z - LANDMARKS.bayBridge.z) * 0.55);
  const bayBlend = 1 - smoothstep(95, 220, bayDist);
  h = lerp(h, -20, bayBlend);

  // 4. Redrock Canyon Gorge around (-1350, -1050)
  const canyonCenterX = LANDMARKS.canyonBridge.x + Math.sin(z * 0.0035) * 95;
  const canyonDistX = Math.abs(x - canyonCenterX);
  const canyonExtentZ = 1 - smoothstep(320, 680, Math.abs(z - LANDMARKS.canyonBridge.z));
  if (canyonExtentZ > 0.001) {
    // Mesa plateau around canyon
    const mesaMask = (1 - smoothstep(140, 420, canyonDistX)) * canyonExtentZ;
    h = lerp(h, 245, mesaMask * 0.85);
    // Deep gorge carved straight through the mesa
    const gorgeCut = (1 - smoothstep(45, 130, canyonDistX)) * canyonExtentZ;
    h = lerp(h, 16, gorgeCut);
  }

  // 5. Sentinel Alpine Mountain Range around (1450, -1450)
  const alpDist = Math.hypot(x - LANDMARKS.alpinePeak.x, z - LANDMARKS.alpinePeak.z);
  if (alpDist < 950) {
    const peakEnvelope = Math.pow(1 - smoothstep(0, 950, alpDist), 1.6);
    const alpineRidge = ridgedNoise(x * 0.0022 + 9.2, z * 0.0022 - 3.4, 4);
    h += peakEnvelope * (260 + alpineRidge * 280);
    // Small flat pad right at peak for radar dome
    const padBlend = 1 - smoothstep(22, 65, alpDist);
    h = lerp(h, 510, padBlend);
  }

  // 6. Carrier Deep Ocean Basin around (1550, 1450)
  const seaDist = Math.hypot(x - LANDMARKS.carrier.x, z - LANDMARKS.carrier.z);
  const seaBlend = 1 - smoothstep(360, 720, seaDist);
  h = lerp(h, -34, seaBlend);

  // 7. Caldera Volcanic Island at (2250, 1750)
  const volcDist = Math.hypot(x - LANDMARKS.volcano.x, z - LANDMARKS.volcano.z);
  if (volcDist < 420) {
    const cone = (1 - smoothstep(40, 420, volcDist)) * 390;
    const crater = (1 - smoothstep(0, 95, volcDist)) * 185;
    h = Math.max(h, -18 + cone - crater);
  }

  // 8. Coral Cove Atoll (ring island with sandy lagoon) at (520, 1950)
  const atollDist = Math.hypot(x - LANDMARKS.coralAtoll.x, z - LANDMARKS.coralAtoll.z);
  if (atollDist < 340) {
    const ring = Math.exp(-Math.pow((atollDist - 175) / 68, 2)) * 54;
    const islet = (1 - smoothstep(0, 62, atollDist)) * 24;
    h = Math.max(h, -12 + ring + islet + detail * 8);
  }

  // 9. Emerald Twin Peaks Island at (-1950, 2050)
  const emDist = Math.hypot(x - LANDMARKS.emeraldIsle.x, z - LANDMARKS.emeraldIsle.z);
  if (emDist < 430) {
    const base = (1 - smoothstep(30, 430, emDist)) * 125;
    const peakA = (1 - smoothstep(0, 140, Math.hypot(x - (LANDMARKS.emeraldIsle.x - 95), z - LANDMARKS.emeraldIsle.z))) * 95;
    const peakB = (1 - smoothstep(0, 130, Math.hypot(x - (LANDMARKS.emeraldIsle.x + 110), z - (LANDMARKS.emeraldIsle.z + 40)))) * 72;
    h = Math.max(h, -14 + base + peakA + peakB);
  }

  // 10. Beacon Reef Isle at (2350, -480)
  const brDist = Math.hypot(x - LANDMARKS.beaconIsle.x, z - LANDMARKS.beaconIsle.z);
  if (brDist < 310) {
    const dome = (1 - smoothstep(15, 310, brDist)) * 130;
    h = Math.max(h, -12 + dome + detail * 14);
  }

  return h;
}

/**
 * Returns approximate terrain slope [0..1+] at (x, z) for biome coloring & tree placement.
 */
export function getTerrainSlope(x, z) {
  const e = 8;
  const hL = getTerrainHeight(x - e, z);
  const hR = getTerrainHeight(x + e, z);
  const hD = getTerrainHeight(x, z - e);
  const hU = getTerrainHeight(x, z + e);
  const dx = (hR - hL) / (2 * e);
  const dz = (hU - hD) / (2 * e);
  return Math.hypot(dx, dz);
}
