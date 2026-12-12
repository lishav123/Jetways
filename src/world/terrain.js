import * as THREE from 'three';
import {
  WORLD_SIZE,
  LANDMARKS,
  getTerrainHeight,
  fbm
} from './noise.js';

const textureLoader = typeof document !== 'undefined' ? new THREE.TextureLoader() : null;

export function loadWorldTexture(url, repeatX = 1, repeatY = 1, isSRGB = true) {
  if (!textureLoader) return null;
  const tex = textureLoader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

export const ATMOSPHERE_PRESETS = {
  noon: {
    label: 'Tactical Noon',
    skyTop: 0x1a5fb4,
    skyHorizon: 0x9bd2f5,
    sunColor: 0xfff6e5,
    sunIntensity: 2.35,
    sunPos: [1900, 2200, 1400],
    hemiSky: 0x99d1ff,
    hemiGround: 0x3b4d3b,
    hemiIntensity: 0.9,
    fogColor: 0xaad4ee,
    fogDensity: 0.00024,
    nightFactor: 0.0
  },
  golden: {
    label: 'Golden Dawn',
    skyTop: 0x1d3f7a,
    skyHorizon: 0xf7b277,
    sunColor: 0xffba73,
    sunIntensity: 2.5,
    sunPos: [2600, 720, -1400],
    hemiSky: 0xffcda0,
    hemiGround: 0x3a3240,
    hemiIntensity: 0.85,
    fogColor: 0xe8b58a,
    fogDensity: 0.00027,
    nightFactor: 0.15
  },
  sunset: {
    label: 'Amber Dusk',
    skyTop: 0x151e45,
    skyHorizon: 0xeb6b56,
    sunColor: 0xff7a4d,
    sunIntensity: 2.2,
    sunPos: [-2800, 420, -1100],
    hemiSky: 0xf08a6c,
    hemiGround: 0x262134,
    hemiIntensity: 0.78,
    fogColor: 0xc96c60,
    fogDensity: 0.00029,
    nightFactor: 0.45
  },
  night: {
    label: 'Night Ops',
    skyTop: 0x040814,
    skyHorizon: 0x132442,
    sunColor: 0x8db4ff,
    sunIntensity: 1.05,
    sunPos: [-1400, 1900, 1600],
    hemiSky: 0x27406b,
    hemiGround: 0x0c1320,
    hemiIntensity: 0.55,
    fogColor: 0x0d1b33,
    fogDensity: 0.00032,
    nightFactor: 1.0
  }
};

export function createTerrainMesh() {
  const segments = 160;
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const posAttr = geometry.attributes.position;
  const count = posAttr.count;
  const cols = segments + 1;
  const step = WORLD_SIZE / segments;
  const heights = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    heights[i] = y;
    posAttr.setY(i, y);
  }

  const cSeabed = new THREE.Color(0x1b4554);
  const cSand = new THREE.Color(0xd8c38e);
  const cGrassLow = new THREE.Color(0x3f7a47);
  const cGrassHigh = new THREE.Color(0x558447);
  const cRedrock = new THREE.Color(0xb8623d);
  const cRock = new THREE.Color(0x696f75);
  const cVolcano = new THREE.Color(0x343136);
  const cSnow = new THREE.Color(0xf2f6fa);
  const tempColor = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = heights[i];

    const gx = i % cols;
    const gz = Math.floor(i / cols);
    const hL = heights[gz * cols + Math.max(0, gx - 1)];
    const hR = heights[gz * cols + Math.min(segments, gx + 1)];
    const hD = heights[Math.max(0, gz - 1) * cols + gx];
    const hU = heights[Math.min(segments, gz + 1) * cols + gx];
    const slope = Math.hypot((hR - hL) / (2 * step), (hU - hD) / (2 * step));
    const n = fbm(x * 0.006, z * 0.006, 2) * 0.5 + 0.5;

    const canyonDist = Math.hypot(x - LANDMARKS.canyonBridge.x, (z - LANDMARKS.canyonBridge.z) * 0.65);
    const volcDist = Math.hypot(x - LANDMARKS.volcano.x, z - LANDMARKS.volcano.z);
    const airbaseDist = Math.max(Math.abs(x), Math.abs(z) * 0.35);

    if (y < -2.5) {
      tempColor.copy(cSeabed);
    } else if (y < 5.5) {
      const t = (y + 2.5) / 8.0;
      tempColor.copy(cSeabed).lerp(cSand, Math.min(1, t * 1.4));
    } else if (volcDist < 420) {
      tempColor.copy(cVolcano).lerp(cRock, n * 0.35);
      if (volcDist < 78 && y > 130) {
        tempColor.lerp(new THREE.Color(0x7c2d1d), 0.5);
      }
    } else if (airbaseDist < 145) {
      tempColor.setHex(0x4c584c);
    } else {
      tempColor.copy(cGrassLow).lerp(cGrassHigh, n);

      // Redrock canyon biome
      if (canyonDist < 540) {
        const canyonFactor = 1 - Math.min(1, canyonDist / 540);
        const mesaTint = slope > 0.35 || y > 120 ? 0.92 : 0.45;
        tempColor.lerp(cRedrock, canyonFactor * mesaTint);
      }

      // Steep granite cliff faces
      if (slope > 0.52 && canyonDist >= 540) {
        const rockMix = Math.min(1, (slope - 0.52) * 2.1);
        tempColor.lerp(cRock, rockMix);
      }

      // High altitude rock transition
      if (y > 195) {
        const altRock = Math.min(1, (y - 195) / 110);
        tempColor.lerp(cRock, altRock * 0.85);
      }

      // Snow-capped alpine peaks
      if (y > 320 && slope < 0.85) {
        const snowMix = Math.min(1, (y - 320) / 85) * (1 - Math.max(0, slope - 0.35));
        tempColor.lerp(cSnow, Math.max(0, Math.min(1, snowMix)));
      }
    }

    colors[i * 3] = tempColor.r;
    colors[i * 3 + 1] = tempColor.g;
    colors[i * 3 + 2] = tempColor.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const terrainDetailTex = loadWorldTexture('./textures/terrain-detail.jpg', 42, 42, true);
  const terrainBumpTex = loadWorldTexture('./textures/terrain-detail.jpg', 42, 42, false);

  const material = new THREE.MeshStandardMaterial({
    name: 'TerrainSurface',
    vertexColors: true,
    map: terrainDetailTex,
    bumpMap: terrainBumpTex,
    bumpScale: 1.6,
    roughness: 0.88,
    metalness: 0.04,
    flatShading: false
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'World_Terrain';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

export function createOceanMeshes() {
  // Primary bounded ocean inside exportable world bounds
  const oceanGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 40, 40);
  oceanGeo.rotateX(-Math.PI / 2);

  const oceanTex = loadWorldTexture('./textures/ocean-water.jpg', 34, 34, true);
  const oceanBump = loadWorldTexture('./textures/ocean-water.jpg', 34, 34, false);

  const oceanMat = new THREE.MeshStandardMaterial({
    name: 'OceanWater',
    color: 0xbfe7ff,
    map: oceanTex,
    bumpMap: oceanBump,
    bumpScale: 1.35,
    roughness: 0.16,
    metalness: 0.48,
    transparent: true,
    opacity: 0.92
  });

  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.name = 'World_Ocean';
  oceanMesh.position.y = 0;
  oceanMesh.receiveShadow = true;

  // Extended distant horizon ocean (gameplay visual only, excluded from OBJ export)
  const horizonGeo = new THREE.RingGeometry(WORLD_SIZE * 0.495, 20000, 64, 1);
  horizonGeo.rotateX(-Math.PI / 2);
  const horizonTex = loadWorldTexture('./textures/ocean-water.jpg', 105, 105, true);
  const horizonMat = new THREE.MeshStandardMaterial({
    name: 'HorizonOcean',
    color: 0xaad8f5,
    map: horizonTex,
    roughness: 0.22,
    metalness: 0.4
  });
  const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
  horizonMesh.name = 'Gameplay_HorizonOcean';
  horizonMesh.position.y = -0.15;
  horizonMesh.userData.excludeFromObj = true;

  return { oceanMesh, horizonMesh, oceanMat, horizonMat, oceanTex, oceanBump, horizonTex };
}

export function createSkyAndLighting(scene) {
  const preset = ATMOSPHERE_PRESETS.noon;

  const skyGeo = new THREE.SphereGeometry(18500, 32, 20);
  const skyUniforms = {
    topColor: { value: new THREE.Color(preset.skyTop) },
    bottomColor: { value: new THREE.Color(preset.skyHorizon) },
    sunDirection: { value: new THREE.Vector3(...preset.sunPos).normalize() },
    sunColor: { value: new THREE.Color(preset.sunColor) }
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDirection;
      uniform vec3 sunColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(bottomColor, topColor, pow(h, 0.55));
        float sunAmt = max(dot(dir, sunDirection), 0.0);
        col += sunColor * pow(sunAmt, 36.0) * 0.45;
        col += sunColor * smoothstep(0.9982, 0.9994, sunAmt) * 1.4;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'Gameplay_SkyDome';
  skyMesh.userData.excludeFromObj = true;
  scene.add(skyMesh);

  const hemiLight = new THREE.HemisphereLight(preset.hemiSky, preset.hemiGround, preset.hemiIntensity);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(preset.sunColor, preset.sunIntensity);
  sunLight.position.set(...preset.sunPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 100;
  sunLight.shadow.camera.far = 5200;
  const d = 1400;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);
  scene.fog = fog;

  function applyAtmosphere(presetKey, refs = {}) {
    const p = ATMOSPHERE_PRESETS[presetKey] || ATMOSPHERE_PRESETS.noon;
    skyUniforms.topColor.value.setHex(p.skyTop);
    skyUniforms.bottomColor.value.setHex(p.skyHorizon);
    skyUniforms.sunDirection.value.set(...p.sunPos).normalize();
    skyUniforms.sunColor.value.setHex(p.sunColor);

    sunLight.color.setHex(p.sunColor);
    sunLight.intensity = p.sunIntensity;
    sunLight.position.set(...p.sunPos);

    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;

    fog.color.setHex(p.fogColor);
    fog.density = p.fogDensity;

    if (refs.oceanMat) {
      refs.oceanMat.color.setHex(presetKey === 'night' ? 0x3b6588 : presetKey === 'sunset' ? 0xe5b19c : 0xbfe7ff);
    }
    if (refs.horizonMat) {
      refs.horizonMat.color.setHex(presetKey === 'night' ? 0x2f5370 : presetKey === 'sunset' ? 0xd29d89 : 0xaad8f5);
    }
    if (refs.cityWindowMat) {
      refs.cityWindowMat.emissiveIntensity = 0.25 + p.nightFactor * 1.65;
    }
    if (refs.runwayLightMat) {
      refs.runwayLightMat.emissiveIntensity = 0.6 + p.nightFactor * 2.2;
    }
  }

  return { skyMesh, hemiLight, sunLight, fog, applyAtmosphere };
}
