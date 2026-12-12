import * as THREE from 'three';
import { loadWorldTexture } from '../world/terrain.js';

let cachedJetMetalMap = null;
let cachedJetMetalBump = null;
function getJetMetalTextures() {
  if (!cachedJetMetalMap) {
    cachedJetMetalMap = loadWorldTexture('./textures/jet-metal.jpg', 2, 2, true);
    cachedJetMetalBump = loadWorldTexture('./textures/jet-metal.jpg', 2, 2, false);
  }
  return { map: cachedJetMetalMap, bumpMap: cachedJetMetalBump };
}

const LIVERY_THEMES = {
  player: {
    primary: 0x3b82f6,
    secondary: 0xbfdbfe,
    dark: 0x1e293b,
    accent: 0x10b981,
    canopy: 0xfbbf24,
    abInner: 0x6ee7b7,
    abOuter: 0x38bdf8
  },
  blue: {
    primary: 0x2563eb,
    secondary: 0x93c5fd,
    dark: 0x1e293b,
    accent: 0x06b6d4,
    canopy: 0x38bdf8,
    abInner: 0x7dd3fc,
    abOuter: 0x0284c7
  },
  red: {
    primary: 0xdc2626,
    secondary: 0x7f1d1d,
    dark: 0x18181b,
    accent: 0xf97316,
    canopy: 0xfca5a5,
    abInner: 0xfef08a,
    abOuter: 0xef4444
  }
};

export const JET_CATALOG = [
  {
    id: 'xf22',
    name: 'XF-22 Raptor',
    role: 'Stealth Air Superiority',
    description: 'Chined stealth airframe with canted twin tails, diamond wings, and rectangular vectoring nozzles.',
    specs: { maxSpeed: 395, accel: 118, rollRate: 2.85, pitchRate: 1.7, yawRate: 0.72, wingSweep: false },
    statBars: { speed: 88, agility: 86, stealth: 98 }
  },
  {
    id: 'vf14',
    name: 'VF-14 Tomcat',
    role: 'Variable-Sweep Interceptor',
    description: 'Twin-engine fleet interceptor with dynamic variable-sweep wings and twin vertical stabilizers.',
    specs: { maxSpeed: 435, accel: 132, rollRate: 2.55, pitchRate: 1.52, yawRate: 0.65, wingSweep: true },
    statBars: { speed: 98, agility: 78, stealth: 64 }
  },
  {
    id: 'ef2000',
    name: 'EF-2000 Typhoon',
    role: 'Agile Delta-Canard',
    description: 'Lightweight cropped-delta fighter with forward active canards and razor-sharp roll rate.',
    specs: { maxSpeed: 370, accel: 124, rollRate: 3.35, pitchRate: 1.98, yawRate: 0.84, wingSweep: false },
    statBars: { speed: 82, agility: 98, stealth: 76 }
  }
];

function createWingGeometry(pointsXZ, thickness = 0.22, bevel = 0.05) {
  // Build flat 2D shape in XY, extrude along +Z, then rotate so wing lies horizontally in XZ.
  // Always ensure counter-clockwise winding for outward normals.
  const shape = new THREE.Shape();
  shape.moveTo(pointsXZ[0][0], -pointsXZ[0][1]);
  for (let i = 1; i < pointsXZ.length; i++) {
    shape.lineTo(pointsXZ[i][0], -pointsXZ[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2
  });
  // Center extrusion around y=0 after rotating -PI/2 around X
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thickness / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

function createVerticalFinGeometry(pointsZY, thickness = 0.16, bevel = 0.04) {
  // Points are [z, y] where -Z is forward, +Y is up
  const shape = new THREE.Shape();
  shape.moveTo(pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i++) {
    shape.lineTo(pointsZY[i][0], pointsZY[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2
  });
  // Rotate +PI/2 around Y so shape's X becomes -Z and extrusion Z becomes +X
  // Wait: simpler -> leave shape in (Z, Y) by rotating +PI/2 around Y?
  // Let's map cleanly: shape X -> world Z, shape Y -> world Y, extrude Z -> world X
  geo.rotateY(-Math.PI / 2);
  geo.translate(thickness / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function makeMaterialSet(theme, livery = 'neutral') {
  const { map, bumpMap } = getJetMetalTextures();
  const ov = LIVERY_THEMES[livery];
  const primaryCol = ov ? ov.primary : theme.primary;
  const secondaryCol = ov ? ov.secondary : theme.secondary;
  const darkCol = ov ? ov.dark : theme.dark;
  const accentCol = ov ? ov.accent : theme.accent;
  const canopyCol = ov ? ov.canopy : theme.canopy;

  return {
    primary: new THREE.MeshStandardMaterial({
      name: `${theme.prefix}_PrimaryAirframe`,
      color: primaryCol,
      map,
      bumpMap,
      bumpScale: 0.08,
      roughness: 0.34,
      metalness: 0.66
    }),
    secondary: new THREE.MeshStandardMaterial({
      name: `${theme.prefix}_SecondaryPanel`,
      color: secondaryCol,
      map,
      bumpMap,
      bumpScale: 0.06,
      roughness: 0.38,
      metalness: 0.58
    }),
    dark: new THREE.MeshStandardMaterial({
      name: `${theme.prefix}_DarkCarbon`,
      color: darkCol,
      roughness: 0.5,
      metalness: 0.72
    }),
    accent: new THREE.MeshStandardMaterial({
      name: `${theme.prefix}_SquadronAccent`,
      color: accentCol,
      roughness: 0.36,
      metalness: 0.42
    }),
    canopy: new THREE.MeshStandardMaterial({
      name: `${theme.prefix}_CanopyGlass`,
      color: canopyCol,
      roughness: 0.1,
      metalness: 0.9,
      transparent: true,
      opacity: 0.84
    }),
    missile: new THREE.MeshStandardMaterial({
      name: `${theme.prefix}_OrdnanceWhite`,
      color: 0xe2e8f0,
      roughness: 0.35,
      metalness: 0.25
    })
  };
}

function buildMissileMesh(name, mats) {
  const group = new THREE.Group();
  group.name = name;

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.7, 8), mats.missile);
  body.name = `${name}_Body`;
  body.rotation.x = Math.PI / 2;
  group.add(body);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.45, 8), mats.dark);
  nose.name = `${name}_Seeker`;
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -1.57;
  group.add(nose);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.03, 0.35), mats.accent);
  fin.name = `${name}_FinsH`;
  fin.position.z = 1.05;
  group.add(fin);

  const finV = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.45, 0.35), mats.accent);
  finV.name = `${name}_FinsV`;
  finV.position.z = 1.05;
  group.add(finV);

  return group;
}

/**
 * Builds pure clean airframe geometry centered at (0,0,0), facing -Z,
 * with positive-determinant winding on every mesh so OBJ export is spotless.
 */
export function buildJetAirframe(jetId, livery = 'neutral') {
  const root = new THREE.Group();
  const rigRefs = { leftWingPivot: null, rightWingPivot: null, canards: [], nozzles: [] };

  if (jetId === 'xf22') {
    root.name = 'FighterJet_XF22_Raptor';
    const mats = makeMaterialSet({
      prefix: 'XF22',
      primary: 0x4b5563,
      secondary: 0x64748b,
      dark: 0x1e293b,
      accent: 0x334155,
      canopy: 0xd99b26
    }, livery);

    // Fuselage spine & stealth chined body
    const fuseBody = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.95, 10.6), mats.primary);
    fuseBody.name = 'XF22_FuselageCore';
    fuseBody.position.set(0, 0, 0.5);
    root.add(fuseBody);

    // Upper stealth chine deck
    const chineGeo = createWingGeometry([
      [0, -8.8],
      [1.35, -3.2],
      [1.85, 2.2],
      [1.4, 5.8],
      [-1.4, 5.8],
      [-1.85, 2.2],
      [-1.35, -3.2]
    ], 0.42, 0.14);
    const chineDeck = new THREE.Mesh(chineGeo, mats.secondary);
    chineDeck.name = 'XF22_StealthChineDeck';
    chineDeck.position.set(0, 0.05, 0);
    root.add(chineDeck);

    // Nose cone (faceted stealth radome)
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.15, 5.2, 6), mats.primary);
    nose.name = 'XF22_NoseCone';
    nose.rotation.x = -Math.PI / 2;
    nose.scale.set(1.18, 1, 0.62);
    nose.position.set(0, -0.02, -7.2);
    root.add(nose);

    // Gold-tinted stealth cockpit canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), mats.canopy);
    canopy.name = 'XF22_Canopy';
    canopy.scale.set(0.68, 0.65, 2.35);
    canopy.position.set(0, 0.68, -3.4);
    root.add(canopy);

    // Twin caret stealth air intakes
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.72, 4.6), mats.dark);
      intake.name = side < 0 ? 'XF22_LeftIntake' : 'XF22_RightIntake';
      intake.position.set(side * 1.25, -0.14, -1.6);
      intake.rotation.y = side * -0.06;
      root.add(intake);
    }

    // Diamond main wings (explicit left & right positive winding)
    const rightWingGeo = createWingGeometry([
      [1.4, -1.8],
      [6.85, 1.85],
      [6.85, 3.6],
      [1.4, 4.1]
    ], 0.16, 0.04);
    const rightWing = new THREE.Mesh(rightWingGeo, mats.primary);
    rightWing.name = 'XF22_RightMainWing';
    root.add(rightWing);

    const leftWingGeo = createWingGeometry([
      [-1.4, -1.8],
      [-1.4, 4.1],
      [-6.85, 3.6],
      [-6.85, 1.85]
    ], 0.16, 0.04);
    const leftWing = new THREE.Mesh(leftWingGeo, mats.primary);
    leftWing.name = 'XF22_LeftMainWing';
    root.add(leftWing);

    // Horizontal diamond tailplanes
    const rightTailH = new THREE.Mesh(createWingGeometry([
      [1.1, 4.2],
      [3.95, 5.95],
      [3.95, 7.1],
      [1.1, 6.85]
    ], 0.12, 0.03), mats.secondary);
    rightTailH.name = 'XF22_RightStabilizer';
    root.add(rightTailH);

    const leftTailH = new THREE.Mesh(createWingGeometry([
      [-1.1, 4.2],
      [-1.1, 6.85],
      [-3.95, 7.1],
      [-3.95, 5.95]
    ], 0.12, 0.03), mats.secondary);
    leftTailH.name = 'XF22_LeftStabilizer';
    root.add(leftTailH);

    // Twin canted vertical tails
    const finGeo = createVerticalFinGeometry([
      [2.8, 0.25],
      [4.95, 2.75],
      [6.45, 2.75],
      [5.9, 0.25]
    ], 0.14, 0.03);
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(finGeo.clone(), mats.secondary);
      fin.name = side < 0 ? 'XF22_LeftVerticalTail' : 'XF22_RightVerticalTail';
      fin.position.set(side * 1.18, 0.25, 0);
      fin.rotation.z = side * -0.42;
      root.add(fin);
    }
    finGeo.dispose();

    // Twin rectangular stealth nozzles
    for (const side of [-1, 1]) {
      const noz = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.56, 1.2), mats.dark);
      noz.name = side < 0 ? 'XF22_LeftNozzle' : 'XF22_RightNozzle';
      noz.position.set(side * 0.65, 0, 6.3);
      root.add(noz);
      rigRefs.nozzles.push(new THREE.Vector3(side * 0.65, 0, 6.9));
    }

    // Wing-mounted missiles
    for (const side of [-1, 1]) {
      const m = buildMissileMesh(side < 0 ? 'XF22_LeftMissile' : 'XF22_RightMissile', mats);
      m.position.set(side * 4.1, -0.26, 1.9);
      root.add(m);
    }
  } else if (jetId === 'vf14') {
    root.name = 'FighterJet_VF14_Tomcat';
    const mats = makeMaterialSet({
      prefix: 'VF14',
      primary: 0xcbd5e1,
      secondary: 0x94a3b8,
      dark: 0x1e293b,
      accent: 0xc83e2b,
      canopy: 0x38bdf8
    }, livery);

    // Wide twin-engine lifting fuselage
    const centerBody = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.9, 10.2), mats.primary);
    centerBody.name = 'VF14_FuselageCore';
    centerBody.position.set(0, 0.05, 0.4);
    root.add(centerBody);

    // Forward cockpit fuselage & radome
    const fwdFuse = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 1.05, 5.2, 12), mats.primary);
    fwdFuse.name = 'VF14_ForwardFuselage';
    fwdFuse.rotation.x = Math.PI / 2;
    fwdFuse.scale.set(1.1, 1, 0.82);
    fwdFuse.position.set(0, 0.14, -4.6);
    root.add(fwdFuse);

    const radome = new THREE.Mesh(new THREE.ConeGeometry(0.76, 3.6, 12), mats.dark);
    radome.name = 'VF14_NoseRadome';
    radome.rotation.x = -Math.PI / 2;
    radome.position.set(0, 0.1, -8.9);
    root.add(radome);

    // Tandem twin-seat bubble canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), mats.canopy);
    canopy.name = 'VF14_TwinSeatCanopy';
    canopy.scale.set(0.66, 0.65, 2.75);
    canopy.position.set(0, 0.72, -4.4);
    root.add(canopy);

    // Wing glove strakes
    const rightGlove = new THREE.Mesh(createWingGeometry([
      [0.95, -3.5],
      [2.65, -0.4],
      [2.65, 1.9],
      [0.95, 1.9]
    ], 0.2, 0.04), mats.secondary);
    rightGlove.name = 'VF14_RightWingGlove';
    root.add(rightGlove);

    const leftGlove = new THREE.Mesh(createWingGeometry([
      [-0.95, -3.5],
      [-0.95, 1.9],
      [-2.65, 1.9],
      [-2.65, -0.4]
    ], 0.2, 0.04), mats.secondary);
    leftGlove.name = 'VF14_LeftWingGlove';
    root.add(leftGlove);

    // Variable-Sweep Pivot Wings (default 28 deg cruise sweep, sweeps in flight)
    const rightPivot = new THREE.Group();
    rightPivot.name = 'VF14_RightSwingWingPivot';
    rightPivot.position.set(2.05, 0.08, -0.1);
    const rightSwingWing = new THREE.Mesh(createWingGeometry([
      [0, -0.75],
      [6.4, 0.75],
      [6.4, 1.85],
      [0, 1.5]
    ], 0.16, 0.04), mats.primary);
    rightSwingWing.name = 'VF14_RightSwingWing';
    rightPivot.add(rightSwingWing);
    rightPivot.rotation.y = -0.18;
    root.add(rightPivot);
    rigRefs.rightWingPivot = rightPivot;

    const leftPivot = new THREE.Group();
    leftPivot.name = 'VF14_LeftSwingWingPivot';
    leftPivot.position.set(-2.05, 0.08, -0.1);
    const leftSwingWing = new THREE.Mesh(createWingGeometry([
      [0, -0.75],
      [0, 1.5],
      [-6.4, 1.85],
      [-6.4, 0.75]
    ], 0.16, 0.04), mats.primary);
    leftSwingWing.name = 'VF14_LeftSwingWing';
    leftPivot.add(leftSwingWing);
    leftPivot.rotation.y = 0.18;
    root.add(leftPivot);
    rigRefs.leftWingPivot = leftPivot;

    // Twin engine nacelles + intakes + circular nozzles
    for (const side of [-1, 1]) {
      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 8.6, 12), mats.secondary);
      nacelle.name = side < 0 ? 'VF14_LeftNacelle' : 'VF14_RightNacelle';
      nacelle.rotation.x = Math.PI / 2;
      nacelle.position.set(side * 1.15, -0.15, 1.6);
      root.add(nacelle);

      const intakeBox = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.85, 2.2), mats.dark);
      intakeBox.name = side < 0 ? 'VF14_LeftIntake' : 'VF14_RightIntake';
      intakeBox.position.set(side * 1.18, -0.22, -2.5);
      root.add(intakeBox);

      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 1.3, 12), mats.dark);
      nozzle.name = side < 0 ? 'VF14_LeftNozzle' : 'VF14_RightNozzle';
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(side * 1.15, -0.15, 6.4);
      root.add(nozzle);
      rigRefs.nozzles.push(new THREE.Vector3(side * 1.15, -0.15, 7.05));
    }

    // Twin vertical tail fins with squadron red tip accent
    const finGeo = createVerticalFinGeometry([
      [3.3, 0.3],
      [5.1, 2.95],
      [6.35, 2.95],
      [6.1, 0.3]
    ], 0.15, 0.03);
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(finGeo.clone(), mats.primary);
      fin.name = side < 0 ? 'VF14_LeftVerticalFin' : 'VF14_RightVerticalFin';
      fin.position.set(side * 1.35, 0.3, 0);
      fin.rotation.z = side * -0.1;

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, 1.25), mats.accent);
      stripe.name = side < 0 ? 'VF14_LeftTailStripe' : 'VF14_RightTailStripe';
      stripe.position.set(0, 2.77, 5.72);
      fin.add(stripe);

      root.add(fin);
    }
    finGeo.dispose();

    // Horizontal tailplanes
    const rightTail = new THREE.Mesh(createWingGeometry([
      [1.4, 4.1],
      [4.2, 5.7],
      [4.2, 6.75],
      [1.4, 6.45]
    ], 0.12, 0.03), mats.secondary);
    rightTail.name = 'VF14_RightStabilizer';
    root.add(rightTail);

    const leftTail = new THREE.Mesh(createWingGeometry([
      [-1.4, 4.1],
      [-1.4, 6.45],
      [-4.2, 6.75],
      [-4.2, 5.7]
    ], 0.12, 0.03), mats.secondary);
    leftTail.name = 'VF14_LeftStabilizer';
    root.add(leftTail);

    // Belly missiles
    for (const side of [-1, 1]) {
      const m = buildMissileMesh(side < 0 ? 'VF14_LeftPhoenixMissile' : 'VF14_RightPhoenixMissile', mats);
      m.position.set(side * 0.55, -0.58, 0.2);
      root.add(m);
    }
  } else {
    // EF-2000 TYPHOON (Agile Delta-Canard)
    root.name = 'FighterJet_EF2000_Typhoon';
    const mats = makeMaterialSet({
      prefix: 'EF2000',
      primary: 0x7c8ea3,
      secondary: 0x5b6d82,
      dark: 0x1e293b,
      accent: 0x2563eb,
      canopy: 0x34d399
    }, livery);

    // Sleek central fuselage tube + dorsal spine
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.96, 11.4, 12), mats.primary);
    fuse.name = 'EF2000_Fuselage';
    fuse.rotation.x = Math.PI / 2;
    fuse.scale.set(1.06, 1, 0.92);
    fuse.position.set(0, 0.05, 0.1);
    root.add(fuse);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.84, 3.8, 12), mats.dark);
    nose.name = 'EF2000_NoseCone';
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 0.03, -7.45);
    root.add(nose);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.52, 6.8), mats.accent);
    spine.name = 'EF2000_DorsalSpine';
    spine.position.set(0, 0.72, 1.0);
    root.add(spine);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.86, 16, 12), mats.canopy);
    canopy.name = 'EF2000_TeardropCanopy';
    canopy.scale.set(0.68, 0.72, 2.45);
    canopy.position.set(0, 0.78, -3.55);
    root.add(canopy);

    // Ventral split box air intake
    const intake = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.65, 5.4), mats.dark);
    intake.name = 'EF2000_VentralIntake';
    intake.position.set(0, -0.7, -0.5);
    root.add(intake);

    // Forward active delta canards
    const rightCanard = new THREE.Mesh(createWingGeometry([
      [0.72, -5.2],
      [2.35, -4.35],
      [2.35, -3.7],
      [0.72, -3.8]
    ], 0.1, 0.03), mats.secondary);
    rightCanard.name = 'EF2000_RightCanard';
    rightCanard.position.y = 0.18;
    root.add(rightCanard);
    rigRefs.canards.push(rightCanard);

    const leftCanard = new THREE.Mesh(createWingGeometry([
      [-0.72, -5.2],
      [-0.72, -3.8],
      [-2.35, -3.7],
      [-2.35, -4.35]
    ], 0.1, 0.03), mats.secondary);
    leftCanard.name = 'EF2000_LeftCanard';
    leftCanard.position.y = 0.18;
    root.add(leftCanard);
    rigRefs.canards.push(leftCanard);

    // Cropped delta main wings
    const rightDelta = new THREE.Mesh(createWingGeometry([
      [0.82, -1.6],
      [6.5, 3.1],
      [6.5, 4.75],
      [0.82, 4.9]
    ], 0.15, 0.04), mats.primary);
    rightDelta.name = 'EF2000_RightDeltaWing';
    root.add(rightDelta);

    const leftDelta = new THREE.Mesh(createWingGeometry([
      [-0.82, -1.6],
      [-0.82, 4.9],
      [-6.5, 4.75],
      [-6.5, 3.1]
    ], 0.15, 0.04), mats.primary);
    leftDelta.name = 'EF2000_LeftDeltaWing';
    root.add(leftDelta);

    // Single tall swept vertical tail fin
    const fin = new THREE.Mesh(createVerticalFinGeometry([
      [2.1, 0.55],
      [4.95, 3.6],
      [6.25, 3.6],
      [5.9, 0.55]
    ], 0.16, 0.04), mats.secondary);
    fin.name = 'EF2000_VerticalTailFin';
    root.add(fin);

    // Single large circular afterburner nozzle
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 1.35, 14), mats.dark);
    nozzle.name = 'EF2000_MainNozzle';
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.05, 6.2);
    root.add(nozzle);
    rigRefs.nozzles.push(new THREE.Vector3(0, 0.05, 6.9));

    // Wingtip missiles + underwing pylons
    for (const side of [-1, 1]) {
      const m = buildMissileMesh(side < 0 ? 'EF2000_LeftWingtipMissile' : 'EF2000_RightWingtipMissile', mats);
      m.position.set(side * 6.55, 0, 3.7);
      root.add(m);
    }
  }

  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return { root, rigRefs };
}

/**
 * Wraps the clean airframe in a flyable rig with dynamic afterburner cones,
 * navigation strobes, and wingtip trails (excluded from OBJ exports).
 */
export function createFlyableJet(jetId, livery = 'player') {
  const container = new THREE.Group();
  container.name = `PlayerJet_${jetId}`;

  const { root: airframe, rigRefs } = buildJetAirframe(jetId, livery);
  container.add(airframe);

  // Flight-only FX (marked excludeFromObj so exports stay pure geometry)
  const fxGroup = new THREE.Group();
  fxGroup.name = 'FlightFX';
  fxGroup.userData.excludeFromObj = true;

  const livTheme = LIVERY_THEMES[livery] || LIVERY_THEMES.player;
  const afterburners = [];
  const innerMat = new THREE.MeshBasicMaterial({
    color: livTheme.abInner,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const outerMat = new THREE.MeshBasicMaterial({
    color: livTheme.abOuter,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  for (const pos of rigRefs.nozzles) {
    const abGroup = new THREE.Group();
    abGroup.position.copy(pos);

    const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.48, 3.6, 10), outerMat);
    outerCone.rotation.x = Math.PI / 2;
    outerCone.position.z = 1.6;
    abGroup.add(outerCone);

    const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.2, 10), innerMat);
    innerCone.rotation.x = Math.PI / 2;
    innerCone.position.z = 0.9;
    abGroup.add(innerCone);

    fxGroup.add(abGroup);
    afterburners.push(abGroup);
  }

  // Wingtip strobe markers
  const navLeft = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  navLeft.position.set(-6.4, 0.05, 3.1);
  fxGroup.add(navLeft);

  const navRight = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  navRight.position.set(6.4, 0.05, 3.1);
  fxGroup.add(navRight);

  container.add(fxGroup);

  const spec = JET_CATALOG.find((j) => j.id === jetId) || JET_CATALOG[0];

  function updateVisuals(speed, throttle, pitchInput, dt) {
    const speedRatio = Math.min(1, speed / spec.specs.maxSpeed);
    const burn = Math.max(0.08, throttle * 0.8 + (throttle > 0.85 ? 0.55 : 0));

    for (const ab of afterburners) {
      const flicker = 0.92 + Math.random() * 0.22;
      ab.scale.set(0.75 + burn * 0.45, 0.75 + burn * 0.45, (0.25 + burn * 1.45) * flicker);
      ab.visible = throttle > 0.05;
    }

    // Dynamic VF-14 swing-wing sweep at high speed
    if (rigRefs.leftWingPivot && rigRefs.rightWingPivot) {
      const targetSweep = 0.14 + speedRatio * 0.62;
      rigRefs.leftWingPivot.rotation.y += (targetSweep - rigRefs.leftWingPivot.rotation.y) * Math.min(1, dt * 4);
      rigRefs.rightWingPivot.rotation.y += (-targetSweep - rigRefs.rightWingPivot.rotation.y) * Math.min(1, dt * 4);
    }

    // Dynamic EF-2000 canards pitch deflection
    for (const canard of rigRefs.canards) {
      const targetRot = pitchInput * 0.24;
      canard.rotation.x += (targetRot - canard.rotation.x) * Math.min(1, dt * 10);
    }
  }

  return { container, airframe, spec, updateVisuals };
}
