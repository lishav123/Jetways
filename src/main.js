import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './style.css';
import { LANDMARKS, getTerrainHeight } from './world/noise.js';
import { ATMOSPHERE_PRESETS, createOceanMeshes, createSkyAndLighting, createTerrainMesh } from './world/terrain.js';
import { createWorldLandmarks } from './world/landmarks.js';
import { createFlyableJet, JET_CATALOG } from './jets/jetFactory.js';
import { FlightController } from './flight/flightController.js';
import { BattleManager } from './combat/battleManager.js';
import { FlightHUD } from './ui/hud.js';
import { HangarModal } from './ui/hangarModal.js';
import { SoundEngine } from './audio/soundEngine.js';

// -------------------------------------------------------
// 0. LOADER PROGRESS & DEVICE CONTROL MODE
// -------------------------------------------------------
const elLoader = document.getElementById('game-loader');
const elLoaderFill = document.getElementById('loader-bar-fill');
const elLoaderText = document.getElementById('loader-status-text');

function setLoaderProgress(pct, text) {
  if (elLoaderFill) elLoaderFill.style.width = `${pct}%`;
  if (elLoaderText) elLoaderText.textContent = text;
}

let controlPreference = 'auto'; // 'auto' | 'mobile' | 'desktop'
function detectIsMobile() {
  if (controlPreference === 'mobile') return true;
  if (controlPreference === 'desktop') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
  return Boolean(coarse || ('ontouchstart' in window && window.innerWidth <= 1024));
}

function applyControlModeClass() {
  const mobile = detectIsMobile();
  document.body.classList.toggle('is-mobile', mobile);
  document.body.classList.toggle('is-desktop', !mobile);
  const label = controlPreference === 'auto'
    ? `Controls: Auto (${mobile ? 'Touch' : 'PC'})`
    : `Controls: ${controlPreference === 'mobile' ? 'Mobile Touch' : 'Desktop PC'}`;
  const b1 = document.getElementById('btn-control-mode');
  const b2 = document.getElementById('menu-ctrl-btn');
  if (b1) b1.textContent = label;
  if (b2) b2.textContent = label;
}
applyControlModeClass();

setLoaderProgress(18, 'Initializing 3D Graphics & PBR Reflections...');

// -------------------------------------------------------
// 1. RENDERER, SCENE, ENVIRONMENT & CAMERA
// -------------------------------------------------------
const canvas = document.getElementById('scene-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.5, 22000);

// -------------------------------------------------------
// 2. BUILD OPEN WORLD, ISLANDS, FLEET & NANO BANANA TEXTURES
// -------------------------------------------------------
setLoaderProgress(48, 'Building 6.4km Open World & Nano Banana Textures...');
const skySystem = createSkyAndLighting(scene);
const terrainMesh = createTerrainMesh();
const { oceanMesh, horizonMesh, oceanMat, horizonMat, oceanTex, oceanBump, horizonTex } = createOceanMeshes();
const landmarks = createWorldLandmarks();

const worldRoot = new THREE.Group();
worldRoot.name = 'SkyForge_WorldRoot';
worldRoot.add(
  terrainMesh,
  oceanMesh,
  horizonMesh,
  landmarks.airbaseGroup,
  landmarks.bridgesGroup,
  landmarks.cityGroup,
  landmarks.carrierGroup,
  landmarks.fleetGroup,
  landmarks.outpostsGroup,
  landmarks.natureGroup,
  landmarks.cloudsGroup,
  landmarks.ringsGroup
);
scene.add(worldRoot);

const worldLayers = {
  terrainMesh,
  oceanMesh,
  airbaseGroup: landmarks.airbaseGroup,
  bridgesGroup: landmarks.bridgesGroup,
  cityGroup: landmarks.cityGroup,
  carrierGroup: landmarks.carrierGroup,
  fleetGroup: landmarks.fleetGroup,
  outpostsGroup: landmarks.outpostsGroup,
  natureGroup: landmarks.natureGroup,
  cloudsGroup: landmarks.cloudsGroup
};

// -------------------------------------------------------
// 3. PLAYER FIGHTER JET (BLUE LEADER LIVERY) & FLIGHT CONTROLLER
// -------------------------------------------------------
setLoaderProgress(74, 'Preparing Blue & Red Squadrons (10 vs 10)...');
const jetsHolder = new THREE.Group();
jetsHolder.name = 'Gameplay_PlayerJetHolder';
jetsHolder.userData.excludeFromObj = true;
scene.add(jetsHolder);

let currentJet = createFlyableJet('xf22', 'player');
jetsHolder.add(currentJet.container);

const flight = new FlightController(currentJet, camera);
flight.menuMode = true;

function switchJet(jetId) {
  if (currentJet?.spec.id === jetId) return;
  jetsHolder.remove(currentJet.container);
  currentJet.container.traverse((c) => {
    if (c.isMesh) {
      c.geometry?.dispose();
      if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
      else c.material?.dispose();
    }
  });

  currentJet = createFlyableJet(jetId, 'player');
  jetsHolder.add(currentJet.container);
  flight.setJet(currentJet);
  hangar.setActiveJet(jetId);
  renderMenuJetCards();
}

// -------------------------------------------------------
// 4. WINGTIP CONTRAILS (Gameplay only)
// -------------------------------------------------------
const contrailGroup = new THREE.Group();
contrailGroup.name = 'Gameplay_Contrails';
contrailGroup.userData.excludeFromObj = true;
scene.add(contrailGroup);

const trailMax = 90;
const trailPointsLeft = [];
const trailPointsRight = [];
const trailGeoL = new THREE.BufferGeometry();
const trailGeoR = new THREE.BufferGeometry();
const trailPosL = new Float32Array(trailMax * 3);
const trailPosR = new Float32Array(trailMax * 3);
trailGeoL.setAttribute('position', new THREE.BufferAttribute(trailPosL, 3));
trailGeoR.setAttribute('position', new THREE.BufferAttribute(trailPosR, 3));
const trailMat = new THREE.LineBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.48 });
const trailLineL = new THREE.Line(trailGeoL, trailMat);
const trailLineR = new THREE.Line(trailGeoR, trailMat);
trailLineL.frustumCulled = false;
trailLineR.frustumCulled = false;
contrailGroup.add(trailLineL, trailLineR);

function resetContrails() {
  trailPointsLeft.length = 0;
  trailPointsRight.length = 0;
  trailGeoL.setDrawRange(0, 0);
  trailGeoR.setDrawRange(0, 0);
}

function updateContrails() {
  const showTrail = battle.playerAlive && (flight.speed > 130 || flight.gForce > 1.75 || flight.isBoosting);
  if (!showTrail) {
    if (trailPointsLeft.length > 0) {
      trailPointsLeft.shift();
      trailPointsRight.shift();
    }
  } else {
    const wl = new THREE.Vector3(-6.4, 0, 3.2).applyQuaternion(flight.quaternion).add(flight.position);
    const wr = new THREE.Vector3(6.4, 0, 3.2).applyQuaternion(flight.quaternion).add(flight.position);
    trailPointsLeft.push(wl);
    trailPointsRight.push(wr);
    if (trailPointsLeft.length > trailMax) trailPointsLeft.shift();
    if (trailPointsRight.length > trailMax) trailPointsRight.shift();
  }

  for (let i = 0; i < trailPointsLeft.length; i++) {
    const pL = trailPointsLeft[i];
    const pR = trailPointsRight[i];
    trailPosL[i * 3] = pL.x;
    trailPosL[i * 3 + 1] = pL.y;
    trailPosL[i * 3 + 2] = pL.z;
    trailPosR[i * 3] = pR.x;
    trailPosR[i * 3 + 1] = pR.y;
    trailPosR[i * 3 + 2] = pR.z;
  }
  trailGeoL.attributes.position.needsUpdate = true;
  trailGeoR.attributes.position.needsUpdate = true;
  trailGeoL.setDrawRange(0, trailPointsLeft.length);
  trailGeoR.setDrawRange(0, trailPointsRight.length);
}

// -------------------------------------------------------
// 5. HUD, SOUND, 10v10 BATTLE, KILL-CAM & MENUS
// -------------------------------------------------------
const hud = new FlightHUD();
const sound = new SoundEngine();

const matchModal = document.getElementById('match-end-modal');
const elMatchTitle = document.getElementById('match-result-title');
const elFinalBlue = document.getElementById('final-blue-score');
const elFinalRed = document.getElementById('final-red-score');
const elFinalKd = document.getElementById('final-player-stats');

let slowMoTimer = 0;

const battle = new BattleManager({
  scene,
  camera,
  sound,
  onNotify: (msg) => hud.showToast(msg),
  onKillFeed: (entry) => hud.pushKillFeed(entry),
  onHitMarker: (info) => hud.flashHitMarker(info),
  onFoxLaunch: (msg) => hud.flashFoxLaunch(msg),
  onPerfectShot: ({ pos }) => {
    slowMoTimer = 1.05;
    flight.triggerKillCam(pos);
  },
  onMatchEnd: ({ winner, blueKills, redKills, playerKills, playerDeaths }) => {
    elFinalBlue.textContent = String(blueKills);
    elFinalRed.textContent = String(redKills);
    elFinalKd.textContent = `Your Score: ${playerKills} Kills · ${playerDeaths} Deaths`;
    if (winner === 'blue') {
      elMatchTitle.textContent = 'BLUE SQUADRON VICTORY!';
      elMatchTitle.style.color = '#60a5fa';
    } else if (winner === 'red') {
      elMatchTitle.textContent = 'RED TEAM VICTORY';
      elMatchTitle.style.color = '#f87171';
    } else {
      elMatchTitle.textContent = '5:00 DRAW MATCH';
      elMatchTitle.style.color = '#fde047';
    }
    matchModal.classList.remove('hidden');
  }
});
battle.menuActive = true;

const hangar = new HangarModal({
  worldLayers,
  onSelectJet: (jetId) => switchJet(jetId),
  onNotify: (msg) => hud.showToast(msg),
  onToggleOpen: (open) => {
    flight.paused = open;
  }
});

// -------------------------------------------------------
// 6. GAME START MENU (AIRCRAFT SELECTION & LAUNCH)
// -------------------------------------------------------
const gameMenu = document.getElementById('game-menu');
const menuJetGrid = document.getElementById('menu-jet-grid');

function renderMenuJetCards() {
  if (!menuJetGrid) return;
  menuJetGrid.innerHTML = '';
  for (const jet of JET_CATALOG) {
    const selected = currentJet.spec.id === jet.id;
    const card = document.createElement('div');
    card.className = `menu-jet-card${selected ? ' selected' : ''}`;
    card.innerHTML = `
      <h3>${jet.name}</h3>
      <div class="menu-jet-role">${jet.role}</div>
      <div class="menu-jet-desc">${jet.description}</div>
      <div class="stat-bar-row"><span>SPEED</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${jet.statBars.speed}%"></div></div></div>
      <div class="stat-bar-row"><span>AGILITY</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${jet.statBars.agility}%"></div></div></div>
      <div class="stat-bar-row"><span>STEALTH</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${jet.statBars.stealth}%"></div></div></div>
    `;
    card.addEventListener('click', () => {
      unlockSoundOnce();
      sound.playUiClick();
      switchJet(jet.id);
    });
    menuJetGrid.appendChild(card);
  }
}
renderMenuJetCards();

function openGameMenu() {
  flight.menuMode = true;
  battle.menuActive = true;
  gameMenu.classList.remove('hidden');
  document.getElementById('settings-popover').classList.add('hidden');
}

function launchBattleFromMenu() {
  unlockSoundOnce();
  sound.playUiClick();
  gameMenu.classList.add('hidden');
  flight.menuMode = false;
  battle.menuActive = false;
  if (battle.timeRemaining >= 299 && battle.blueKills === 0 && battle.redKills === 0) {
    sound.playMatchCue('start');
  }
  hud.showToast(`✈ Blue Squadron Airborne — Defeat Red Jets!`);
}

document.getElementById('btn-launch-battle').addEventListener('click', launchBattleFromMenu);
document.getElementById('btn-open-menu').addEventListener('click', () => {
  unlockSoundOnce();
  sound.playUiClick();
  openGameMenu();
});
document.getElementById('menu-obj-btn').addEventListener('click', () => {
  unlockSoundOnce();
  sound.playUiClick();
  hangar.open();
});

// -------------------------------------------------------
// 7. RINGS, CONTROLS, MOBILE TOUCH JOYSTICK & SETTINGS
// -------------------------------------------------------
let activeRingIndex = 0;
let ringsClearedCount = 0;

function updateRings(dt) {
  const rings = landmarks.flightRings;
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    r.mesh.rotation.z += dt * 0.7;

    if (i === activeRingIndex && battle.playerAlive && !flight.menuMode) {
      const d = flight.position.distanceTo(r.position);
      if (d < 44) {
        r.cleared = true;
        r.mesh.material.color.setHex(0x34d399);
        r.mesh.material.opacity = 0.32;
        ringsClearedCount++;
        activeRingIndex = (activeRingIndex + 1) % rings.length;

        const nextRing = rings[activeRingIndex];
        nextRing.mesh.material.color.setHex(0x22d3ee);
        nextRing.mesh.material.opacity = 0.92;
        hud.showToast(`✓ Ring Cleared → ${nextRing.label}`);
      }
    }
  }
  return rings[activeRingIndex];
}

let rightMouseCannonHeld = false;
let touchCannonHeld = false;
let wasBoostPressed = false;

function unlockSoundOnce() {
  if (!sound.unlocked) sound.unlock();
}

canvas.addEventListener('mousedown', (e) => {
  if (hangar.isOpen || flight.menuMode || !matchModal.classList.contains('hidden')) return;
  unlockSoundOnce();
  if (e.button === 0) {
    battle.firePlayerMissile(flight);
  } else if (e.button === 2) {
    rightMouseCannonHeld = true;
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 2) rightMouseCannonHeld = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Virtual Joystick & Touch Buttons
const joyBase = document.getElementById('touch-joystick-base');
const joyKnob = document.getElementById('touch-joystick-knob');
let joyPointerId = null;

function updateJoystickFromPoint(clientX, clientY) {
  const rect = joyBase.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = rect.width * 0.38;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR) {
    dx = (dx / dist) * maxR;
    dy = (dy / dist) * maxR;
  }
  joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  flight.touchInput.roll = dx / maxR;
  flight.touchInput.pitch = dy / maxR;
}

joyBase.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockSoundOnce();
  joyPointerId = e.pointerId;
  joyBase.setPointerCapture(e.pointerId);
  updateJoystickFromPoint(e.clientX, e.clientY);
});

joyBase.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyPointerId) return;
  updateJoystickFromPoint(e.clientX, e.clientY);
});

function resetJoystick(e) {
  if (e.pointerId !== joyPointerId) return;
  joyPointerId = null;
  joyKnob.style.transform = 'translate(0px, 0px)';
  flight.touchInput.roll = 0;
  flight.touchInput.pitch = 0;
}
joyBase.addEventListener('pointerup', resetJoystick);
joyBase.addEventListener('pointercancel', resetJoystick);

document.getElementById('touch-btn-missile').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockSoundOnce();
  battle.firePlayerMissile(flight);
});
document.getElementById('touch-btn-flare').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockSoundOnce();
  battle.deployPlayerFlares(flight);
});
const touchGunBtn = document.getElementById('touch-btn-cannon');
touchGunBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockSoundOnce();
  touchCannonHeld = true;
});
function releaseTouchHoldButtons() {
  touchCannonHeld = false;
  flight.touchInput.boost = false;
}
window.addEventListener('pointerup', releaseTouchHoldButtons);
window.addEventListener('pointercancel', releaseTouchHoldButtons);
const touchBoostBtn = document.getElementById('touch-btn-boost');
touchBoostBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockSoundOnce();
  if (!flight.touchInput.boost) sound.playAfterburnerBoom();
  flight.touchInput.boost = true;
});

// Sky, Camera, Settings & Match Actions
const timeOrder = ['noon', 'golden', 'sunset', 'night'];
const timeIcons = { noon: '☀ Noon', golden: '🌅 Dawn', sunset: '🌇 Dusk', night: '🌙 Night' };
let timeIdx = 0;

function cycleAtmosphere() {
  timeIdx = (timeIdx + 1) % timeOrder.length;
  const key = timeOrder[timeIdx];
  skySystem.applyAtmosphere(key, {
    oceanMat,
    horizonMat,
    cityWindowMat: landmarks.materials.cityFacade,
    runwayLightMat: landmarks.materials.runwayLight
  });
  document.getElementById('btn-time').textContent = `Sky: ${ATMOSPHERE_PRESETS[key].label.split(' ')[1] || key} [T]`;
  document.getElementById('menu-sky-btn').textContent = timeIcons[key];
  hud.showToast(`Sky: ${ATMOSPHERE_PRESETS[key].label}`);
}

const camLabels = { chase: 'Cam: Chase [C]', close: 'Cam: Tail [C]', cockpit: 'Cam: Cockpit [C]', orbit: 'Cam: Orbit [C]' };
function handleCycleCam() {
  const m = flight.cycleCamera();
  document.getElementById('btn-cam').textContent = camLabels[m];
}

function cycleControlPreference() {
  const modes = ['auto', 'mobile', 'desktop'];
  controlPreference = modes[(modes.indexOf(controlPreference) + 1) % modes.length];
  applyControlModeClass();
  sound.playUiClick();
}

const btnMouse = document.getElementById('btn-mouse-steer');
const btnAutoLvl = document.getElementById('btn-auto-level');
const btnInvert = document.getElementById('btn-invert-pitch');
const btnAutopilot = document.getElementById('btn-autopilot');
const btnSound = document.getElementById('btn-sound');
const settingsPop = document.getElementById('settings-popover');

function toggleMouseSteer() {
  flight.mouseControl = !flight.mouseControl;
  btnMouse.textContent = `Mouse Steer: ${flight.mouseControl ? 'ON' : 'OFF'} [M]`;
  btnMouse.classList.toggle('active', flight.mouseControl);
}
function toggleAutoLevel() {
  flight.autoLevel = !flight.autoLevel;
  btnAutoLvl.textContent = `Auto-Level: ${flight.autoLevel ? 'ON' : 'OFF'} [F]`;
  btnAutoLvl.classList.toggle('active', flight.autoLevel);
}
function toggleInvertPitch() {
  flight.invertPitch = !flight.invertPitch;
  btnInvert.textContent = `Pitch: ${flight.invertPitch ? 'Sim Stick' : 'Arcade'} [I]`;
  btnInvert.classList.toggle('active', flight.invertPitch);
}
function toggleAutopilot() {
  battle.autopilotPlayer = !battle.autopilotPlayer;
  btnAutopilot.textContent = `AI Pilot: ${battle.autopilotPlayer ? 'ON' : 'OFF'} [P]`;
  btnAutopilot.classList.toggle('active', battle.autopilotPlayer);
  hud.showToast(battle.autopilotPlayer ? 'AI Pilot Engaged' : 'Manual Control Active');
}

function restartFiveMinuteMatch() {
  matchModal.classList.add('hidden');
  settingsPop.classList.add('hidden');
  resetContrails();
  battle.resetMatch(flight);
}

document.getElementById('btn-toggle-settings').addEventListener('click', () => {
  unlockSoundOnce();
  sound.playUiClick();
  settingsPop.classList.toggle('hidden');
});
document.getElementById('btn-control-mode').addEventListener('click', cycleControlPreference);
document.getElementById('menu-ctrl-btn').addEventListener('click', cycleControlPreference);
document.getElementById('menu-sky-btn').addEventListener('click', () => {
  unlockSoundOnce();
  sound.playUiClick();
  cycleAtmosphere();
});

document.getElementById('landmark-select').addEventListener('change', (e) => {
  const key = e.target.value;
  if (!key || !LANDMARKS[key]) return;
  const lm = LANDMARKS[key];
  const ground = Math.max(0, getTerrainHeight(lm.x, lm.z));
  const targetY = Math.max(ground + 115, lm.elevation + 95);
  flight.teleportTo(lm.x, targetY, lm.z + 320, 0);
  resetContrails();
  hud.showToast(`Approaching ${lm.name}`);
  e.target.value = '';
});

document.getElementById('btn-time').addEventListener('click', cycleAtmosphere);
document.getElementById('btn-cam').addEventListener('click', handleCycleCam);
btnSound.addEventListener('click', () => {
  const active = sound.toggleMute();
  btnSound.textContent = active ? '🔊' : '🔇';
  btnSound.classList.toggle('active', active);
});
document.getElementById('btn-open-export').addEventListener('click', () => {
  settingsPop.classList.add('hidden');
  hangar.open();
});
btnAutopilot.addEventListener('click', toggleAutopilot);
btnMouse.addEventListener('click', toggleMouseSteer);
btnAutoLvl.addEventListener('click', toggleAutoLevel);
btnInvert.addEventListener('click', toggleInvertPitch);
document.getElementById('btn-runway').addEventListener('click', () => {
  settingsPop.classList.add('hidden');
  flight.resetRunway();
  resetContrails();
  hud.showToast('Positioned on Valkyrie Runway — Hold Shift/Space to take off!');
});
document.getElementById('btn-restart-match').addEventListener('click', restartFiveMinuteMatch);
document.getElementById('btn-play-again').addEventListener('click', restartFiveMinuteMatch);
document.getElementById('btn-close-match-modal').addEventListener('click', () => {
  matchModal.classList.add('hidden');
});

window.addEventListener('keydown', (e) => {
  unlockSoundOnce();
  if (e.code === 'Tab') {
    e.preventDefault();
    hangar.toggle();
    return;
  }
  if (e.code === 'Escape') {
    if (hangar.isOpen) hangar.close();
    else if (!settingsPop.classList.contains('hidden')) settingsPop.classList.add('hidden');
    else if (!flight.menuMode) openGameMenu();
    else launchBattleFromMenu();
    return;
  }
  if (hangar.isOpen || flight.menuMode) return;

  if (e.code === 'Digit1') switchJet('xf22');
  else if (e.code === 'Digit2') switchJet('vf14');
  else if (e.code === 'Digit3') switchJet('ef2000');
  else if (e.code === 'KeyJ' || e.code === 'Enter') battle.firePlayerMissile(flight);
  else if (e.code === 'KeyV') battle.deployPlayerFlares(flight);
  else if (e.code === 'KeyP') toggleAutopilot();
  else if (e.code === 'KeyC') handleCycleCam();
  else if (e.code === 'KeyT') cycleAtmosphere();
  else if (e.code === 'KeyM') toggleMouseSteer();
  else if (e.code === 'KeyF') toggleAutoLevel();
  else if (e.code === 'KeyI') toggleInvertPitch();
  else if (e.code === 'KeyG') {
    flight.resetRunway();
    resetContrails();
  } else if (e.code === 'KeyR') {
    flight.resetAirborne();
    resetContrails();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  applyControlModeClass();
  if (hangar.isOpen) hangar._resizePreview();
});

// -------------------------------------------------------
// 8. BOOT LOADER FINISH & MAIN ANIMATION LOOP
// -------------------------------------------------------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();

  // Subtle slow-mo dilation during Perfect Shot Kill-Cam
  let dt = rawDt;
  if (slowMoTimer > 0) {
    slowMoTimer = Math.max(0, slowMoTimer - rawDt);
    dt = rawDt * 0.35;
  }

  if (!hangar.isOpen) {
    const cannonHeld = rightMouseCannonHeld || touchCannonHeld || flight.keys.has('KeyK') || flight.keys.has('KeyB');

    currentJet.container.visible = battle.playerAlive;
    if (battle.playerAlive) {
      if (flight.menuMode) {
        // Cruise gently over bay while menu showcases aircraft
        flight.keys.clear();
        flight.throttle = 0.72;
      }
      flight.update(dt);
    }

    if (flight.isBoosting && !wasBoostPressed && !flight.menuMode) {
      sound.playAfterburnerBoom();
    }
    wasBoostPressed = Boolean(flight.isBoosting);

    battle.update(dt, flight, cannonHeld);
    updateContrails();
    const activeRing = updateRings(dt);

    if (oceanTex) {
      oceanTex.offset.x = (oceanTex.offset.x + rawDt * 0.012) % 1;
      oceanTex.offset.y = (oceanTex.offset.y + rawDt * 0.006) % 1;
    }
    if (oceanBump) {
      oceanBump.offset.x = (oceanBump.offset.x + rawDt * 0.012) % 1;
      oceanBump.offset.y = (oceanBump.offset.y + rawDt * 0.006) % 1;
    }
    if (horizonTex) {
      horizonTex.offset.x = (horizonTex.offset.x + rawDt * 0.012) % 1;
      horizonTex.offset.y = (horizonTex.offset.y + rawDt * 0.006) % 1;
    }

    skySystem.sunLight.target.position.set(flight.position.x, 0, flight.position.z);
    skySystem.sunLight.target.updateMatrixWorld();
    const sunPresetPos = ATMOSPHERE_PRESETS[timeOrder[timeIdx]].sunPos;
    skySystem.sunLight.position.set(
      flight.position.x + sunPresetPos[0] * 0.65,
      sunPresetPos[1],
      flight.position.z + sunPresetPos[2] * 0.65
    );

    sound.updateEngine(flight.throttle, flight.speed / currentJet.spec.specs.maxSpeed);
    hud.update(flight, activeRing, landmarks.flightRings.length, battle);
  } else {
    hangar.renderPreview();
  }

  renderer.render(scene, camera);
}

setLoaderProgress(100, 'Ready for Launch!');
animate();

// Smooth transition from Boot Loader into Game Start Hangar Menu
setTimeout(() => {
  elLoader?.classList.add('fade-out');
  gameMenu?.classList.remove('hidden');
  setTimeout(() => elLoader?.classList.add('hidden'), 500);
}, 550);
