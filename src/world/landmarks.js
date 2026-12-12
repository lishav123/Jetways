import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  LANDMARKS,
  WORLD_HALF,
  getTerrainHeight,
  getTerrainSlope,
  seededRandom
} from './noise.js';
import { loadWorldTexture } from './terrain.js';

function bakeGeometry(geo, matrix) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(matrix);
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep uniform attribute set so mergeGeometries never fails
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  return g;
}

function mergeGroupGeos(geos, material, name) {
  if (!geos.length) return null;
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeTransform(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
  return m;
}

export function createWorldLandmarks() {
  const materials = {
    asphalt: new THREE.MeshStandardMaterial({
      name: 'AirbaseAsphalt',
      color: 0xffffff,
      map: loadWorldTexture('./textures/runway-asphalt.jpg', 2, 18, true),
      bumpMap: loadWorldTexture('./textures/runway-asphalt.jpg', 2, 18, false),
      bumpScale: 0.45,
      roughness: 0.85
    }),
    markingWhite: new THREE.MeshStandardMaterial({ name: 'RunwayMarkings', color: 0xedf2f7, roughness: 0.6 }),
    hangarMetal: new THREE.MeshStandardMaterial({ name: 'HangarSteel', color: 0x73808c, roughness: 0.5, metalness: 0.35 }),
    towerConcrete: new THREE.MeshStandardMaterial({ name: 'TowerConcrete', color: 0xcbd5e1, roughness: 0.72 }),
    glassCyan: new THREE.MeshStandardMaterial({ name: 'ControlGlass', color: 0x38bdf8, roughness: 0.15, metalness: 0.75 }),
    runwayLight: new THREE.MeshStandardMaterial({
      name: 'RunwayBeacons',
      color: 0xfbbf24,
      emissive: 0xffaa00,
      emissiveIntensity: 0.9,
      roughness: 0.3
    }),
    bridgeRed: new THREE.MeshStandardMaterial({ name: 'SuspensionBridgeSteel', color: 0xc8432b, roughness: 0.45, metalness: 0.35 }),
    concreteDeck: new THREE.MeshStandardMaterial({ name: 'ConcreteDeck', color: 0x848c94, roughness: 0.8 }),
    canyonStone: new THREE.MeshStandardMaterial({ name: 'CanyonArchStone', color: 0xa65c3b, roughness: 0.82 }),
    cityFacade: new THREE.MeshStandardMaterial({
      name: 'CityTowers',
      color: 0xcbd5e1,
      map: loadWorldTexture('./textures/city-building.jpg', 1, 3, true),
      roughness: 0.28,
      metalness: 0.58,
      emissive: 0x1e3a5f,
      emissiveMap: loadWorldTexture('./textures/city-building.jpg', 1, 3, true),
      emissiveIntensity: 0.35
    }),
    carrierHull: new THREE.MeshStandardMaterial({ name: 'CarrierHullGray', color: 0x475569, roughness: 0.52, metalness: 0.42 }),
    carrierDeck: new THREE.MeshStandardMaterial({
      name: 'CarrierFlightDeck',
      color: 0xffffff,
      map: loadWorldTexture('./textures/carrier-deck.jpg', 1, 2.4, true),
      roughness: 0.72,
      metalness: 0.18
    }),
    shipAccentRed: new THREE.MeshStandardMaterial({ name: 'ShipHullCrimson', color: 0x991b1b, roughness: 0.58, metalness: 0.25 }),
    cargoBlue: new THREE.MeshStandardMaterial({ name: 'CargoContainerBlue', color: 0x0369a1, roughness: 0.6 }),
    cargoAmber: new THREE.MeshStandardMaterial({ name: 'CargoContainerAmber', color: 0xd97706, roughness: 0.6 }),
    wakeFoam: new THREE.MeshStandardMaterial({
      name: 'ShipWakeFoam',
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.58,
      roughness: 0.35
    }),
    lighthouseWhite: new THREE.MeshStandardMaterial({ name: 'LighthouseWhite', color: 0xf1f5f9, roughness: 0.6 }),
    pineTrunk: new THREE.MeshStandardMaterial({ name: 'PineBark', color: 0x5c3c24, roughness: 0.92 }),
    pineLeaf: new THREE.MeshStandardMaterial({ name: 'PineFoliage', color: 0x255c36, roughness: 0.85 }),
    boulderRock: new THREE.MeshStandardMaterial({ name: 'CoastalBoulders', color: 0x70757a, roughness: 0.92 }),
    cloudMat: new THREE.MeshStandardMaterial({
      name: 'StylizedClouds',
      color: 0xf8fafc,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.88
    }),
    radarWhite: new THREE.MeshStandardMaterial({ name: 'RadarDomeWhite', color: 0xe2e8f0, roughness: 0.4 })
  };

  // -------------------------------------------------------
  // 1. VALKYRIE AIRBASE (0, 28, 0)
  // -------------------------------------------------------
  const airbaseGroup = new THREE.Group();
  airbaseGroup.name = 'World_Airbase';
  const abY = LANDMARKS.airbase.elevation;

  const runwayMesh = new THREE.Mesh(new THREE.BoxGeometry(52, 0.8, 1080), materials.asphalt);
  runwayMesh.name = 'Airbase_Runway';
  runwayMesh.position.set(0, abY + 0.1, 0);
  runwayMesh.receiveShadow = true;
  airbaseGroup.add(runwayMesh);

  // Taxiway + apron
  const apronMesh = new THREE.Mesh(new THREE.BoxGeometry(110, 0.7, 340), materials.asphalt);
  apronMesh.name = 'Airbase_Apron';
  apronMesh.position.set(82, abY + 0.08, 40);
  apronMesh.receiveShadow = true;
  airbaseGroup.add(apronMesh);

  // Runway dashed centerline + threshold stripes merged
  const stripeGeos = [];
  const dashBase = new THREE.BoxGeometry(2.2, 0.18, 22);
  for (let z = -470; z <= 470; z += 44) {
    stripeGeos.push(bakeGeometry(dashBase, makeTransform(0, abY + 0.5, z)));
  }
  const threshBase = new THREE.BoxGeometry(2.4, 0.18, 34);
  for (let x = -18; x <= 18; x += 6) {
    if (Math.abs(x) < 1) continue;
    stripeGeos.push(bakeGeometry(threshBase, makeTransform(x, abY + 0.5, -510)));
    stripeGeos.push(bakeGeometry(threshBase, makeTransform(x, abY + 0.5, 510)));
  }
  dashBase.dispose();
  threshBase.dispose();
  const stripesMesh = mergeGroupGeos(stripeGeos, materials.markingWhite, 'Airbase_RunwayMarkings');
  if (stripesMesh) airbaseGroup.add(stripesMesh);

  // Edge beacons along runway
  const lightGeos = [];
  const beaconBox = new THREE.BoxGeometry(1.4, 1.4, 1.4);
  for (let z = -520; z <= 520; z += 65) {
    lightGeos.push(bakeGeometry(beaconBox, makeTransform(-28, abY + 0.8, z)));
    lightGeos.push(bakeGeometry(beaconBox, makeTransform(28, abY + 0.8, z)));
  }
  beaconBox.dispose();
  const beaconsMesh = mergeGroupGeos(lightGeos, materials.runwayLight, 'Airbase_RunwayLights');
  if (beaconsMesh) airbaseGroup.add(beaconsMesh);

  // 3 Arched Hangars
  const hangarGeos = [];
  const cylHangar = new THREE.CylinderGeometry(20, 20, 44, 14, 1, false, 0, Math.PI);
  cylHangar.rotateZ(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    hangarGeos.push(bakeGeometry(cylHangar, makeTransform(96, abY + 0.3, -95 + i * 70, 0, Math.PI / 2, 0)));
  }
  cylHangar.dispose();
  const hangarsMesh = mergeGroupGeos(hangarGeos, materials.hangarMetal, 'Airbase_Hangars');
  if (hangarsMesh) airbaseGroup.add(hangarsMesh);

  // Control Tower
  const towerShaft = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 8.5, 42, 8), materials.towerConcrete);
  towerShaft.name = 'Airbase_ControlTowerShaft';
  towerShaft.position.set(78, abY + 21, 160);
  towerShaft.castShadow = true;
  airbaseGroup.add(towerShaft);

  const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(11, 8, 9, 8), materials.glassCyan);
  towerCab.name = 'Airbase_ControlTowerCab';
  towerCab.position.set(78, abY + 45, 160);
  airbaseGroup.add(towerCab);

  const towerRoof = new THREE.Mesh(new THREE.CylinderGeometry(11.8, 11.8, 2.2, 8), materials.hangarMetal);
  towerRoof.name = 'Airbase_ControlTowerRoof';
  towerRoof.position.set(78, abY + 50.5, 160);
  airbaseGroup.add(towerRoof);

  // Airbase radar dome + fuel tanks
  const abRadar = new THREE.Mesh(new THREE.SphereGeometry(9, 14, 10), materials.radarWhite);
  abRadar.name = 'Airbase_RadarDome';
  abRadar.position.set(-68, abY + 11, -40);
  airbaseGroup.add(abRadar);

  // -------------------------------------------------------
  // 2. BRIDGES (Bay Suspension Bridge & Canyon Arch Bridge)
  // -------------------------------------------------------
  const bridgesGroup = new THREE.Group();
  bridgesGroup.name = 'World_Bridges';

  // 2A: Golden Bay Suspension Bridge spanning X across (-510, 520)
  const bb = LANDMARKS.bayBridge;
  const bayDeck = new THREE.Mesh(new THREE.BoxGeometry(360, 4.5, 22), materials.concreteDeck);
  bayDeck.name = 'BayBridge_RoadDeck';
  bayDeck.position.set(bb.x, bb.elevation, bb.z);
  bayDeck.castShadow = true;
  bridgesGroup.add(bayDeck);

  const towerSteelGeos = [];
  const legGeo = new THREE.BoxGeometry(6, 138, 6);
  const crossGeo = new THREE.BoxGeometry(6, 5, 22);
  const cableGeo = new THREE.CylinderGeometry(0.9, 0.9, 1, 6);

  for (const offsetX of [-95, 95]) {
    towerSteelGeos.push(bakeGeometry(legGeo, makeTransform(bb.x + offsetX, 68, bb.z - 10)));
    towerSteelGeos.push(bakeGeometry(legGeo, makeTransform(bb.x + offsetX, 68, bb.z + 10)));
    towerSteelGeos.push(bakeGeometry(crossGeo, makeTransform(bb.x + offsetX, 130, bb.z)));
    towerSteelGeos.push(bakeGeometry(crossGeo, makeTransform(bb.x + offsetX, 92, bb.z)));
  }

  // Catenary suspension cable segments
  for (const zSide of [-10, 10]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const px = bb.x - 175 + t * 350;
      let py;
      if (px < bb.x - 95) {
        const u = (px - (bb.x - 175)) / 80;
        py = bb.elevation + u * u * (135 - bb.elevation);
      } else if (px > bb.x + 95) {
        const u = ((bb.x + 175) - px) / 80;
        py = bb.elevation + u * u * (135 - bb.elevation);
      } else {
        const u = (px - bb.x) / 95;
        py = bb.elevation + 10 + u * u * (135 - bb.elevation - 10);
      }
      pts.push(new THREE.Vector3(px, py, bb.z + zSide));
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const dir = b.clone().sub(a);
      const len = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      const mat = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, len, 1));
      towerSteelGeos.push(bakeGeometry(cableGeo, mat));
    }
  }
  legGeo.dispose();
  crossGeo.dispose();
  cableGeo.dispose();
  const baySteelMesh = mergeGroupGeos(towerSteelGeos, materials.bridgeRed, 'BayBridge_TowersAndCables');
  if (baySteelMesh) bridgesGroup.add(baySteelMesh);

  // 2B: Redrock Canyon Arch Bridge at (-1350, 195, -1050)
  const cb = LANDMARKS.canyonBridge;
  const canyonDeck = new THREE.Mesh(new THREE.BoxGeometry(310, 5, 20), materials.concreteDeck);
  canyonDeck.name = 'CanyonBridge_Deck';
  canyonDeck.position.set(cb.x, cb.elevation, cb.z);
  bridgesGroup.add(canyonDeck);

  const archGeos = [];
  const segGeo = new THREE.BoxGeometry(22, 10, 16);
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    const angle = Math.PI * (0.12 + t * 0.76);
    const ax = cb.x - Math.cos(angle) * 140;
    const ay = 40 + Math.sin(angle) * 145;
    archGeos.push(bakeGeometry(segGeo, makeTransform(ax, ay, cb.z, 0, 0, angle - Math.PI / 2)));
  }
  // Vertical piers between arch and deck
  const pierGeo = new THREE.BoxGeometry(6, 1, 14);
  for (let px = cb.x - 105; px <= cb.x + 105; px += 35) {
    const normX = Math.max(-0.95, Math.min(0.95, (px - cb.x) / 140));
    const archY = 40 + Math.sqrt(1 - normX * normX) * 145;
    const h = Math.max(4, cb.elevation - archY);
    archGeos.push(bakeGeometry(pierGeo, makeTransform(px, archY + h / 2, cb.z, 0, 0, 0, 1, h, 1)));
  }
  segGeo.dispose();
  pierGeo.dispose();
  const canyonArchMesh = mergeGroupGeos(archGeos, materials.canyonStone, 'CanyonBridge_StoneArch');
  if (canyonArchMesh) bridgesGroup.add(canyonArchMesh);

  // -------------------------------------------------------
  // 3. PORT MERIDIAN CITY (-1050, 12, 1050)
  // -------------------------------------------------------
  const cityGroup = new THREE.Group();
  cityGroup.name = 'World_City';
  const rand = seededRandom(4207);
  const cityGeos = [];
  const boxUnit = new THREE.BoxGeometry(1, 1, 1);
  const cy = LANDMARKS.city.elevation;

  for (let gx = -3; gx <= 3; gx++) {
    for (let gz = -3; gz <= 3; gz++) {
      if (Math.abs(gx) + Math.abs(gz) > 5) continue;
      if (gx === 0 && gz === 0) continue; // central plaza
      const bx = LANDMARKS.city.x + gx * 56 + (rand() - 0.5) * 14;
      const bz = LANDMARKS.city.z + gz * 56 + (rand() - 0.5) * 14;
      const distCenter = Math.hypot(gx, gz);
      const height = 42 + (3.6 - distCenter) * 34 * (0.55 + rand() * 0.9);
      const w = 22 + rand() * 14;
      const d = 22 + rand() * 14;
      cityGeos.push(bakeGeometry(boxUnit, makeTransform(bx, cy + height / 2, bz, 0, 0, 0, w, height, d)));
      // Stepped spire or penthouse on taller buildings
      if (height > 105) {
        cityGeos.push(bakeGeometry(boxUnit, makeTransform(bx, cy + height + 10, bz, 0, 0, 0, w * 0.55, 20, d * 0.55)));
        cityGeos.push(bakeGeometry(boxUnit, makeTransform(bx, cy + height + 32, bz, 0, 0, 0, 1.8, 28, 1.8)));
      }
    }
  }
  boxUnit.dispose();
  const cityMesh = mergeGroupGeos(cityGeos, materials.cityFacade, 'City_Skyscrapers');
  if (cityMesh) cityGroup.add(cityMesh);

  // Waterfront concrete dock platform
  const dock = new THREE.Mesh(new THREE.BoxGeometry(440, 4, 440), materials.concreteDeck);
  dock.name = 'City_WaterfrontPad';
  dock.position.set(LANDMARKS.city.x, cy - 1.5, LANDMARKS.city.z);
  cityGroup.add(dock);

  // -------------------------------------------------------
  // 4. USS VANGUARD AIRCRAFT CARRIER & NAVAL FLEET (Ships & Islands)
  // -------------------------------------------------------
  const carrierGroup = new THREE.Group();
  carrierGroup.name = 'World_Carrier';
  const cx = LANDMARKS.carrier.x;
  const cz = LANDMARKS.carrier.z;

  const hull = new THREE.Mesh(new THREE.BoxGeometry(58, 16, 290), materials.carrierHull);
  hull.name = 'Carrier_Hull';
  hull.position.set(cx, 6, cz);
  carrierGroup.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(34, 65, 4), materials.carrierHull);
  bow.name = 'Carrier_Bow';
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1.2, 1, 0.35);
  bow.position.set(cx, 8, cz - 172);
  carrierGroup.add(bow);

  const deckBase = new THREE.Mesh(new THREE.BoxGeometry(74, 2.8, 315), materials.carrierHull);
  deckBase.name = 'Carrier_FlightDeckBase';
  deckBase.position.set(cx - 4, 15.2, cz - 6);
  carrierGroup.add(deckBase);

  const deckSurface = new THREE.Mesh(new THREE.PlaneGeometry(72, 312), materials.carrierDeck);
  deckSurface.name = 'Carrier_FlightDeckSurface';
  deckSurface.rotation.x = -Math.PI / 2;
  deckSurface.position.set(cx - 4, 16.75, cz - 6);
  deckSurface.receiveShadow = true;
  carrierGroup.add(deckSurface);

  const island = new THREE.Mesh(new THREE.BoxGeometry(14, 28, 52), materials.carrierHull);
  island.name = 'Carrier_IslandTower';
  island.position.set(cx + 25, 30, cz + 14);
  carrierGroup.add(island);

  const islandBridge = new THREE.Mesh(new THREE.BoxGeometry(15.2, 4.5, 18), materials.glassCyan);
  islandBridge.name = 'Carrier_IslandBridgeGlass';
  islandBridge.position.set(cx + 25, 39, cz + 4);
  carrierGroup.add(islandBridge);

  const carrierMast = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.1, 24, 6), materials.hangarMetal);
  carrierMast.name = 'Carrier_RadarMast';
  carrierMast.position.set(cx + 25, 52, cz + 22);
  carrierGroup.add(carrierMast);

  const carrierWake = new THREE.Mesh(new THREE.ConeGeometry(42, 180, 4), materials.wakeFoam);
  carrierWake.name = 'Carrier_Wake';
  carrierWake.rotation.x = Math.PI / 2;
  carrierWake.scale.set(1.1, 1, 0.05);
  carrierWake.position.set(cx, 0.35, cz + 215);
  carrierGroup.add(carrierWake);

  // Naval Fleet Escort Destroyers & Harbor Cargo Ships
  const fleetGroup = new THREE.Group();
  fleetGroup.name = 'World_Fleet';

  function addDestroyer(name, dx, dz, yaw = 0) {
    const ship = new THREE.Group();
    ship.name = name;
    ship.position.set(dx, 0, dz);
    ship.rotation.y = yaw;

    const dHull = new THREE.Mesh(new THREE.BoxGeometry(18, 9, 138), materials.carrierHull);
    dHull.name = `${name}_Hull`;
    dHull.position.y = 3.5;
    ship.add(dHull);

    const dBow = new THREE.Mesh(new THREE.ConeGeometry(12, 34, 4), materials.carrierHull);
    dBow.name = `${name}_Bow`;
    dBow.rotation.x = -Math.PI / 2;
    dBow.rotation.z = Math.PI / 4;
    dBow.scale.set(1.05, 1, 0.55);
    dBow.position.set(0, 4.2, -82);
    ship.add(dBow);

    const dBridge = new THREE.Mesh(new THREE.BoxGeometry(13, 13, 36), materials.hangarMetal);
    dBridge.name = `${name}_Superstructure`;
    dBridge.position.set(0, 13.5, -14);
    ship.add(dBridge);

    const dMast = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.5, 19, 6), materials.towerConcrete);
    dMast.name = `${name}_RadarMast`;
    dMast.position.set(0, 26, -12);
    ship.add(dMast);

    const dTurret = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3.2, 6), materials.towerConcrete);
    dTurret.name = `${name}_Turret`;
    dTurret.position.set(0, 9.5, -52);
    ship.add(dTurret);

    const dWake = new THREE.Mesh(new THREE.ConeGeometry(16, 95, 4), materials.wakeFoam);
    dWake.name = `${name}_Wake`;
    dWake.rotation.x = Math.PI / 2;
    dWake.scale.set(1, 1, 0.05);
    dWake.position.set(0, 0.3, 108);
    ship.add(dWake);

    fleetGroup.add(ship);
  }

  function addCargoShip(name, sx, sz, yaw = 0) {
    const ship = new THREE.Group();
    ship.name = name;
    ship.position.set(sx, 0, sz);
    ship.rotation.y = yaw;

    const cHull = new THREE.Mesh(new THREE.BoxGeometry(24, 11, 165), materials.shipAccentRed);
    cHull.name = `${name}_Hull`;
    cHull.position.y = 4.5;
    ship.add(cHull);

    const cDeck = new THREE.Mesh(new THREE.BoxGeometry(23, 2, 160), materials.asphalt);
    cDeck.name = `${name}_Deck`;
    cDeck.position.y = 10.5;
    ship.add(cDeck);

    const cBridge = new THREE.Mesh(new THREE.BoxGeometry(20, 18, 22), materials.lighthouseWhite);
    cBridge.name = `${name}_AftBridge`;
    cBridge.position.set(0, 19.5, 58);
    ship.add(cBridge);

    const boxMats = [materials.cargoBlue, materials.cargoAmber, materials.bridgeRed];
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col <= 1; col++) {
        const cont = new THREE.Mesh(new THREE.BoxGeometry(6.2, 6.5, 22), boxMats[(row + col + 3) % 3]);
        cont.name = `${name}_Container_${row}_${col + 1}`;
        cont.position.set(col * 6.8, 14.5, -48 + row * 26);
        ship.add(cont);
      }
    }
    fleetGroup.add(ship);
  }

  // Carrier Strike Group escorts
  addDestroyer('Destroyer_Aegis_North', cx - 235, cz - 165, 0.14);
  addDestroyer('Destroyer_Aegis_South', cx + 245, cz + 175, -0.1);
  // Bay & Harbor ships
  addDestroyer('PatrolCorvette_Bay', -430, 740, 0.62);
  addCargoShip('CargoShip_Pacific', -730, 1460, -0.35);
  addCargoShip('CargoShip_Meridian', -1460, 1640, 0.42);

  // -------------------------------------------------------
  // 5. ALPINE PEAK RADAR OUTPOST & ISLAND LIGHTHOUSES
  // -------------------------------------------------------
  const outpostsGroup = new THREE.Group();
  outpostsGroup.name = 'World_MountainOutposts';

  // Island Lighthouses & Coral Atoll Pier
  for (const [isleName, isle] of [
    ['EmeraldIsle', LANDMARKS.emeraldIsle],
    ['BeaconReef', LANDMARKS.beaconIsle]
  ]) {
    const iy = getTerrainHeight(isle.x, isle.z);
    const lhTower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 5.2, 28, 10), materials.lighthouseWhite);
    lhTower.name = `${isleName}_Lighthouse`;
    lhTower.position.set(isle.x, iy + 13, isle.z);
    outpostsGroup.add(lhTower);

    const lhLamp = new THREE.Mesh(new THREE.SphereGeometry(4, 10, 8), materials.runwayLight);
    lhLamp.name = `${isleName}_LighthouseBeacon`;
    lhLamp.position.set(isle.x, iy + 28, isle.z);
    outpostsGroup.add(lhLamp);
  }

  const coralPier = new THREE.Mesh(new THREE.BoxGeometry(14, 2.5, 68), materials.pineTrunk);
  coralPier.name = 'CoralAtoll_WoodenPier';
  coralPier.position.set(LANDMARKS.coralAtoll.x + 85, 2.2, LANDMARKS.coralAtoll.z);
  outpostsGroup.add(coralPier);

  const ap = LANDMARKS.alpinePeak;
  const apY = getTerrainHeight(ap.x, ap.z);
  const outpostBase = new THREE.Mesh(new THREE.CylinderGeometry(18, 22, 10, 10), materials.concreteDeck);
  outpostBase.name = 'AlpineOutpost_Base';
  outpostBase.position.set(ap.x, apY + 4, ap.z);
  outpostsGroup.add(outpostBase);

  const outpostDome = new THREE.Mesh(new THREE.SphereGeometry(13, 16, 12), materials.radarWhite);
  outpostDome.name = 'AlpineOutpost_Radome';
  outpostDome.position.set(ap.x, apY + 14, ap.z);
  outpostsGroup.add(outpostDome);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 2.2, 46, 6), materials.hangarMetal);
  spire.name = 'AlpineOutpost_Antenna';
  spire.position.set(ap.x + 20, apY + 23, ap.z - 12);
  outpostsGroup.add(spire);

  // -------------------------------------------------------
  // 6. MERGED FORESTS & BOULDERS (600+ trees, 100% OBJ-safe!)
  // -------------------------------------------------------
  const natureGroup = new THREE.Group();
  natureGroup.name = 'World_Nature';

  const trunkGeos = [];
  const leafGeos = [];
  const boulderGeos = [];

  const unitTrunk = new THREE.CylinderGeometry(0.9, 1.4, 8, 6);
  const unitCone1 = new THREE.ConeGeometry(5.2, 13, 7);
  const unitCone2 = new THREE.ConeGeometry(3.8, 10, 7);
  const unitRock = new THREE.DodecahedronGeometry(4.5, 0);

  let treesPlaced = 0;
  let attempts = 0;
  while (treesPlaced < 540 && attempts < 3500) {
    attempts++;
    const tx = (rand() * 2 - 1) * (WORLD_HALF - 320);
    const tz = (rand() * 2 - 1) * (WORLD_HALF - 320);

    // Avoid airbase runway & city & volcano crater
    if (Math.abs(tx) < 165 && Math.abs(tz) < 620) continue;
    if (Math.hypot(tx - LANDMARKS.city.x, tz - LANDMARKS.city.z) < 300) continue;
    if (Math.hypot(tx - LANDMARKS.volcano.x, tz - LANDMARKS.volcano.z) < 420) continue;

    const ty = getTerrainHeight(tx, tz);
    if (ty < 8 || ty > 255) continue;
    const slope = getTerrainSlope(tx, tz);
    if (slope > 0.45) continue;

    const scale = 0.85 + rand() * 0.95;
    const rot = rand() * Math.PI * 2;
    trunkGeos.push(bakeGeometry(unitTrunk, makeTransform(tx, ty + 3.5 * scale, tz, 0, rot, 0, scale, scale, scale)));
    leafGeos.push(bakeGeometry(unitCone1, makeTransform(tx, ty + 11 * scale, tz, 0, rot, 0, scale, scale, scale)));
    leafGeos.push(bakeGeometry(unitCone2, makeTransform(tx, ty + 17 * scale, tz, 0, rot + 0.5, 0, scale, scale, scale)));
    treesPlaced++;
  }

  // Coastal & canyon boulders
  for (let i = 0; i < 120; i++) {
    const rx = (rand() * 2 - 1) * (WORLD_HALF - 350);
    const rz = (rand() * 2 - 1) * (WORLD_HALF - 350);
    if (Math.abs(rx) < 150 && Math.abs(rz) < 600) continue;
    const ry = getTerrainHeight(rx, rz);
    if (ry < 2 || ry > 360) continue;
    const s = 0.8 + rand() * 2.2;
    boulderGeos.push(bakeGeometry(unitRock, makeTransform(rx, ry + s * 1.1, rz, rand() * 3, rand() * 3, 0, s * 1.2, s * 0.75, s)));
  }

  unitTrunk.dispose();
  unitCone1.dispose();
  unitCone2.dispose();
  unitRock.dispose();

  const trunksMesh = mergeGroupGeos(trunkGeos, materials.pineTrunk, 'Forest_Trunks');
  const leavesMesh = mergeGroupGeos(leafGeos, materials.pineLeaf, 'Forest_Canopies');
  const bouldersMesh = mergeGroupGeos(boulderGeos, materials.boulderRock, 'World_Boulders');
  if (trunksMesh) natureGroup.add(trunksMesh);
  if (leavesMesh) natureGroup.add(leavesMesh);
  if (bouldersMesh) natureGroup.add(bouldersMesh);

  // -------------------------------------------------------
  // 7. STYLIZED CLOUDS (Separate toggleable group for OBJ)
  // -------------------------------------------------------
  const cloudsGroup = new THREE.Group();
  cloudsGroup.name = 'World_Clouds';
  const cloudGeos = [];
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);

  for (let c = 0; c < 42; c++) {
    const clX = (rand() * 2 - 1) * (WORLD_HALF - 400);
    const clZ = (rand() * 2 - 1) * (WORLD_HALF - 400);
    const clY = 480 + rand() * 320;
    const puffs = 3 + Math.floor(rand() * 4);
    for (let p = 0; p < puffs; p++) {
      const px = clX + (rand() - 0.5) * 140;
      const py = clY + (rand() - 0.5) * 24;
      const pz = clZ + (rand() - 0.5) * 110;
      const sx = 45 + rand() * 55;
      const sy = 18 + rand() * 18;
      const sz = 40 + rand() * 45;
      cloudGeos.push(bakeGeometry(puffGeo, makeTransform(px, py, pz, 0, rand() * Math.PI, 0, sx, sy, sz)));
    }
  }
  puffGeo.dispose();
  const cloudsMesh = mergeGroupGeos(cloudGeos, materials.cloudMat, 'Clouds_Cluster');
  if (cloudsMesh) {
    cloudsMesh.castShadow = false;
    cloudsMesh.receiveShadow = false;
    cloudsGroup.add(cloudsMesh);
  }

  // -------------------------------------------------------
  // 8. GAMEPLAY FLIGHT SLALOM RINGS (Excluded from OBJ!)
  // -------------------------------------------------------
  const ringsGroup = new THREE.Group();
  ringsGroup.name = 'Gameplay_FlightRings';
  ringsGroup.userData.excludeFromObj = true;

  const ringCoords = [
    { x: 0, y: 120, z: -760, label: 'Runway Departure' },
    { x: -260, y: 110, z: -320, label: 'Coast Turn' },
    { x: LANDMARKS.bayBridge.x, y: 34, z: LANDMARKS.bayBridge.z, label: 'Bay Bridge Underpass' },
    { x: LANDMARKS.city.x, y: 185, z: LANDMARKS.city.z, label: 'Port Meridian Flyover' },
    { x: -1220, y: 210, z: -120, label: 'Canyon Approach' },
    { x: LANDMARKS.canyonBridge.x, y: 115, z: LANDMARKS.canyonBridge.z, label: 'Redrock Arch Thread' },
    { x: -120, y: 320, z: -1650, label: 'Highland Climb' },
    { x: LANDMARKS.alpinePeak.x, y: 585, z: LANDMARKS.alpinePeak.z, label: 'Sentinel Peak Summit' },
    { x: 1950, y: 390, z: 320, label: 'East Coast Descent' },
    { x: LANDMARKS.volcano.x, y: 420, z: LANDMARKS.volcano.z, label: 'Caldera Rim' },
    { x: LANDMARKS.carrier.x, y: 85, z: LANDMARKS.carrier.z, label: 'Carrier Deck Flyby' },
    { x: 0, y: 125, z: 680, label: 'Airbase Final Approach' }
  ];

  const ringGeo = new THREE.TorusGeometry(32, 2.2, 10, 32);
  const flightRings = ringCoords.map((rc, idx) => {
    const mat = new THREE.MeshBasicMaterial({
      color: idx === 0 ? 0x22d3ee : 0xf59e0b,
      transparent: true,
      opacity: idx === 0 ? 0.92 : 0.45
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.set(rc.x, rc.y, rc.z);
    // Point ring roughly toward next waypoint
    const next = ringCoords[(idx + 1) % ringCoords.length];
    mesh.lookAt(next.x, next.y, next.z);
    mesh.userData.excludeFromObj = true;
    ringsGroup.add(mesh);
    return {
      index: idx,
      mesh,
      position: new THREE.Vector3(rc.x, rc.y, rc.z),
      label: rc.label,
      cleared: false
    };
  });

  return {
    airbaseGroup,
    bridgesGroup,
    cityGroup,
    carrierGroup,
    fleetGroup,
    outpostsGroup,
    natureGroup,
    cloudsGroup,
    ringsGroup,
    flightRings,
    materials
  };
}
