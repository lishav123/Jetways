import * as THREE from 'three';
import { createFlyableJet } from '../jets/jetFactory.js';
import { getTerrainHeight, WORLD_HALF } from '../world/noise.js';

export const MATCH_DURATION = 300; // 5 minutes in seconds
export const MAX_HP = 100;
export const MISSILE_DAMAGE = 20; // 5 missile hits = 100 damage (complete destruction)
export const CANNON_DAMAGE = 4;

const JET_TYPES = ['xf22', 'vf14', 'ef2000'];

export const RADAR_RANGE = 2250; // stealth / fog-of-war radar range in meters

export class BattleManager {
  constructor({ scene, camera, sound, onNotify, onKillFeed, onMatchEnd, onHitMarker, onFoxLaunch, onPerfectShot }) {
    this.scene = scene;
    this.camera = camera;
    this.sound = sound;
    this.onNotify = onNotify;
    this.onKillFeed = onKillFeed;
    this.onMatchEnd = onMatchEnd;
    this.onHitMarker = onHitMarker;
    this.onFoxLaunch = onFoxLaunch;
    this.onPerfectShot = onPerfectShot;
    this.menuActive = false;

    this.lastIncomingHit = null; // { attackerCallsign, weapon, dirWorld, timer }
    this.threatLockSource = null;

    this.combatGroup = new THREE.Group();
    this.combatGroup.name = 'Gameplay_Combat';
    this.combatGroup.userData.excludeFromObj = true;
    this.scene.add(this.combatGroup);

    // Match state
    this.timeRemaining = MATCH_DURATION;
    this.matchEnded = false;
    this.blueKills = 0;
    this.redKills = 0;
    this.playerKills = 0;
    this.playerDeaths = 0;

    // Player combat state
    this.playerHp = MAX_HP;
    this.playerAlive = true;
    this.playerRespawnTimer = 0;
    this.playerMissileAmmo = 4;
    this.playerMissileMax = 4;
    this.playerMissileReload = 0;
    this.playerFireCooldown = 0;
    this.playerCannonCooldown = 0;
    this.playerFlareCooldown = 0;
    this.autopilotPlayer = false;

    this.lockedTarget = null;
    this.lockTimer = 0;
    this.incomingMissileAlert = false;

    // Entity collections
    this.units = []; // 19 AI units + player wrapper
    this.missiles = [];
    this.missileTrails = []; // lingering smoke ribbon lines after missile impact
    this.bullets = [];
    this.explosions = [];
    this.flares = [];

    // Reusable geometries & materials for detailed multi-part missiles & VFX
    this._missileBodyGeo = new THREE.CylinderGeometry(0.22, 0.22, 3.9, 8);
    this._missileBodyGeo.rotateX(Math.PI / 2);
    this._missileNoseGeo = new THREE.ConeGeometry(0.22, 0.85, 8);
    this._missileNoseGeo.rotateX(-Math.PI / 2);
    this._missileFinHGeo = new THREE.BoxGeometry(1.15, 0.05, 0.78);
    this._missileFinVGeo = new THREE.BoxGeometry(0.05, 1.15, 0.78);
    this._missileFlameOuterGeo = new THREE.ConeGeometry(0.46, 5.4, 8);
    this._missileFlameOuterGeo.rotateX(Math.PI / 2);
    this._missileFlameCoreGeo = new THREE.ConeGeometry(0.22, 3.2, 8);
    this._missileFlameCoreGeo.rotateX(Math.PI / 2);

    this._missileBodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.25 });
    this._missileNoseBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3 });
    this._missileNoseRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3 });
    this._missileFinMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
    this._flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this._flameCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this._bulletGeo = new THREE.BoxGeometry(0.26, 0.26, 5.8);
    this._bulletMatBlue = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this._bulletMatRed = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

    this._smokeGeo = new THREE.SphereGeometry(0.85, 6, 6);
    this._smokeMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.48 });
    this._damageSmokeMat = new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.62 });
    this._flareGeo = new THREE.SphereGeometry(0.9, 6, 6);
    this._flareMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });

    this._initTeams();
  }

  _initTeams() {
    // Clear previous AI meshes if resetting
    for (const u of this.units) {
      if (!u.isPlayer && u.rig) {
        this.combatGroup.remove(u.rig.container);
      }
    }
    this.units = [];

    // 1. Player slot (Blue-01)
    this.units.push({
      id: 'blue-1',
      callsign: 'BLUE-01 (YOU)',
      team: 'blue',
      isPlayer: true,
      hp: MAX_HP,
      alive: true,
      respawnTimer: 0,
      position: new THREE.Vector3(0, 105, 380),
      quaternion: new THREE.Quaternion(),
      speed: 145,
      kills: 0,
      deaths: 0
    });

    // 2. 9 Blue AI Wingmen (total 10 Blue)
    for (let i = 2; i <= 10; i++) {
      this.units.push(this._createAIUnit('blue', i));
    }

    // 3. 10 Red AI Enemies (total 10 Red)
    for (let i = 1; i <= 10; i++) {
      this.units.push(this._createAIUnit('red', i));
    }
  }

  _createAIUnit(team, num) {
    const jetId = JET_TYPES[(num + (team === 'red' ? 1 : 0)) % JET_TYPES.length];
    const rig = createFlyableJet(jetId, team);
    rig.container.userData.excludeFromObj = true;
    rig.container.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = false;
        c.receiveShadow = false;
      }
    });

    this.combatGroup.add(rig.container);

    const unit = {
      id: `${team}-${num}`,
      callsign: `${team.toUpperCase()}-${String(num).padStart(2, '0')}`,
      team,
      isPlayer: false,
      jetId,
      rig,
      hp: MAX_HP,
      alive: true,
      respawnTimer: 0,
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      speed: 158 + (num % 4) * 16,
      missileCooldown: 2.2 + Math.random() * 4.0,
      cannonCooldown: 0.4 + Math.random() * 1.2,
      flareCooldown: 0,
      evadeTimer: 0,
      evadeSign: num % 2 === 0 ? 1 : -1,
      damageSmokeTick: 0,
      radarPingTimer: 0,
      orbitBias: (Math.random() - 0.5) * 0.4,
      kills: 0,
      deaths: 0
    };

    this._spawnUnitPosition(unit, num);
    return unit;
  }

  _spawnUnitPosition(unit, indexHint = 1) {
    const pairIdx = Math.floor((indexHint - 1) / 2);
    const wingSide = indexHint % 2 === 0 ? 75 : -75;
    if (unit.team === 'blue') {
      const sectors = [
        [-220, 260],
        [-780, 460],
        [240, -320],
        [-520, -280],
        [480, 380]
      ];
      const [sx, sz] = sectors[pairIdx % sectors.length];
      unit.position.set(sx + wingSide, 220 + (indexHint % 3) * 55, sz + (Math.random() - 0.5) * 110);
      unit.quaternion.setFromEuler(new THREE.Euler(0, -0.65, 0, 'YXZ'));
    } else {
      const sectors = [
        [1350, 1180],
        [1720, 620],
        [980, -780],
        [-1150, -920],
        [1950, 1550]
      ];
      const [sx, sz] = sectors[pairIdx % sectors.length];
      unit.position.set(sx + wingSide, 240 + (indexHint % 3) * 60, sz + (Math.random() - 0.5) * 110);
      unit.quaternion.setFromEuler(new THREE.Euler(0, Math.PI * 0.78, 0, 'YXZ'));
    }
    const ground = Math.max(0, getTerrainHeight(unit.position.x, unit.position.z));
    if (unit.position.y < ground + 95) unit.position.y = ground + 105;

    unit.hp = MAX_HP;
    unit.alive = true;
    unit.respawnTimer = 0;
    unit.speed = 155;
    if (unit.rig) {
      unit.rig.container.visible = true;
      unit.rig.container.position.copy(unit.position);
      unit.rig.container.quaternion.copy(unit.quaternion);
    }
  }

  resetMatch(flightController) {
    // Clear projectiles, smoke trails & explosions
    for (const m of this.missiles) {
      this.combatGroup.remove(m.mesh);
      this.combatGroup.remove(m.trailLine);
      m.trailLine.geometry?.dispose();
      m.trailLine.material?.dispose();
    }
    for (const t of this.missileTrails) {
      this.combatGroup.remove(t.line);
      t.line.geometry?.dispose();
      t.line.material?.dispose();
    }
    for (const b of this.bullets) this.combatGroup.remove(b.mesh);
    for (const f of this.flares) this.combatGroup.remove(f.mesh);
    for (const e of this.explosions) this.combatGroup.remove(e.group);
    this.missiles = [];
    this.missileTrails = [];
    this.bullets = [];
    this.flares = [];
    this.explosions = [];

    this.timeRemaining = MATCH_DURATION;
    this.matchEnded = false;
    this.blueKills = 0;
    this.redKills = 0;
    this.playerKills = 0;
    this.playerDeaths = 0;

    this.playerHp = MAX_HP;
    this.playerAlive = true;
    this.playerRespawnTimer = 0;
    this.playerMissileAmmo = this.playerMissileMax;
    this.playerMissileReload = 0;
    this.lockedTarget = null;
    this.lockTimer = 0;

    let idx = 1;
    for (const u of this.units) {
      u.kills = 0;
      u.deaths = 0;
      if (u.isPlayer) {
        u.hp = MAX_HP;
        u.alive = true;
        u.respawnTimer = 0;
      } else {
        this._spawnUnitPosition(u, idx++);
      }
    }

    if (flightController) {
      flightController.resetAirborne();
    }
    this.sound.playMatchCue('start');
    this.onNotify('⚔ 10v10 Dogfight Match Started! 05:00 on the clock!');
  }

  firePlayerMissile(flight) {
    if (this.matchEnded || !this.playerAlive) return false;
    if (this.playerFireCooldown > 0) return false;
    if (this.playerMissileAmmo <= 0) {
      this.onNotify('Missiles reloading...');
      return false;
    }

    this.playerMissileAmmo--;
    this.playerFireCooldown = 0.34;

    const playerUnit = this.units[0];
    const target = this.lockedTarget && this.lockedTarget.alive ? this.lockedTarget : null;
    const wingSide = (this.playerMissileAmmo % 2 === 0 ? 1 : -1) * 3.8;
    const spawnPos = new THREE.Vector3(wingSide, -0.85, 0.2)
      .applyQuaternion(flight.quaternion)
      .add(flight.position);

    this._spawnMissile({
      owner: playerUnit,
      team: 'blue',
      position: spawnPos,
      quaternion: flight.quaternion.clone(),
      initialSpeed: Math.max(flight.speed * 0.96, 135),
      target,
      dropTime: 0.13
    });

    flight.triggerShake(0.68);
    this.sound.playMissileLaunch();
    this.onFoxLaunch?.(target ? `FOX-2! LOCKED ON ${target.callsign}` : 'FOX-2! DUMBFIRE LAUNCH');
    return true;
  }

  firePlayerCannon(flight) {
    if (this.matchEnded || !this.playerAlive) return false;
    if (this.playerCannonCooldown > 0) return false;
    this.playerCannonCooldown = 0.085;

    const playerUnit = this.units[0];
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(flight.quaternion);
    const spawnPos = new THREE.Vector3((Math.random() - 0.5) * 1.4, -0.35, -7.2)
      .applyQuaternion(flight.quaternion)
      .add(flight.position);

    this._spawnBullet({
      owner: playerUnit,
      team: 'blue',
      position: spawnPos,
      direction: forward.add(new THREE.Vector3((Math.random() - 0.5) * 0.015, (Math.random() - 0.5) * 0.015, 0)).normalize(),
      speed: flight.speed + 640
    });

    this.sound.playCannonShot();
    return true;
  }

  deployPlayerFlares(flight) {
    if (this.matchEnded || !this.playerAlive) return false;
    if (this.playerFlareCooldown > 0) return false;
    this.playerFlareCooldown = 7.5;

    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dir = new THREE.Vector3(side * (0.4 + Math.random() * 0.4), -0.45, 0.85)
        .applyQuaternion(flight.quaternion)
        .normalize();
      const mesh = new THREE.Mesh(this._flareGeo, this._flareMat);
      mesh.position.copy(flight.position).addScaledVector(dir, 3);
      this.combatGroup.add(mesh);
      this.flares.push({
        team: 'blue',
        mesh,
        velocity: dir.multiplyScalar(45 + Math.random() * 25),
        life: 3.2
      });
    }

    // Break lock of incoming enemy missiles near player
    for (const m of this.missiles) {
      if (m.target?.isPlayer && m.position.distanceTo(flight.position) < 260) {
        m.target = null;
      }
    }
    this.onNotify('✨ Flares Deployed! Incoming locks disrupted');
    return true;
  }

  _createMissileRig(team) {
    const group = new THREE.Group();

    const body = new THREE.Mesh(this._missileBodyGeo, this._missileBodyMat);
    group.add(body);

    const nose = new THREE.Mesh(
      this._missileNoseGeo,
      team === 'blue' ? this._missileNoseBlue : this._missileNoseRed
    );
    nose.position.z = -2.35;
    group.add(nose);

    const finH = new THREE.Mesh(this._missileFinHGeo, this._missileFinMat);
    finH.position.z = 1.45;
    group.add(finH);

    const finV = new THREE.Mesh(this._missileFinVGeo, this._missileFinMat);
    finV.position.z = 1.45;
    group.add(finV);

    const flameGroup = new THREE.Group();
    flameGroup.position.z = 2.05;

    const flameOuter = new THREE.Mesh(this._missileFlameOuterGeo, this._flameOuterMat);
    flameOuter.position.z = 2.65;
    flameGroup.add(flameOuter);

    const flameCore = new THREE.Mesh(this._missileFlameCoreGeo, this._flameCoreMat);
    flameCore.position.z = 1.55;
    flameGroup.add(flameCore);

    group.add(flameGroup);
    return { group, flameGroup };
  }

  _spawnMissile({ owner, team, position, quaternion, initialSpeed, target, dropTime = 0.08 }) {
    const { group, flameGroup } = this._createMissileRig(team);
    group.position.copy(position);
    group.quaternion.copy(quaternion);
    flameGroup.visible = dropTime <= 0;
    this.combatGroup.add(group);

    // Continuous smoke contrail ribbon
    const maxPts = 44;
    const positions = new Float32Array(maxPts * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    trailGeo.setDrawRange(0, 0);
    const trailMat = new THREE.LineBasicMaterial({
      color: team === 'blue' ? 0xf8fafc : 0xfecdd3,
      transparent: true,
      opacity: owner.isPlayer ? 0.85 : 0.45
    });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    trailLine.frustumCulled = false;
    this.combatGroup.add(trailLine);

    this.missiles.push({
      owner,
      team,
      mesh: group,
      flameGroup,
      trailLine,
      trailPoints: [],
      trailPositions: positions,
      maxTrailPts: maxPts,
      position: position.clone(),
      quaternion: quaternion.clone(),
      speed: initialSpeed,
      maxSpeed: owner.isPlayer ? 580 : 445,
      turnRate: owner.isPlayer ? 4.2 : 1.9,
      target,
      age: 0,
      dropTime,
      ignited: dropTime <= 0,
      life: 7.5,
      smokeTick: 0
    });
  }

  _spawnBullet({ owner, team, position, direction, speed }) {
    const mat = team === 'blue' ? this._bulletMatBlue : this._bulletMatRed;
    const mesh = new THREE.Mesh(this._bulletGeo, mat);
    mesh.position.copy(position);
    mesh.lookAt(position.clone().add(direction));
    this.combatGroup.add(mesh);

    this.bullets.push({
      owner,
      team,
      mesh,
      position: position.clone(),
      velocity: direction.clone().multiplyScalar(speed),
      life: 1.5
    });
  }

  _spawnExplosion(pos, size = 6, withAudio = true) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(size, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.95 })
    );
    group.add(core);

    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(size * 1.45, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.72, wireframe: true })
    );
    group.add(flash);

    this.combatGroup.add(group);
    this.explosions.push({
      group,
      core,
      flash,
      age: 0,
      maxAge: size >= 8 ? 1.2 : 0.65
    });

    if (withAudio) {
      const dist = this.camera.position.distanceTo(pos);
      this.sound.playExplosion(dist);
    }
  }

  _applyDamage(targetUnit, attackerUnit, damage, weaponLabel, flight) {
    if (!targetUnit.alive || this.matchEnded) return;
    targetUnit.hp = Math.max(0, targetUnit.hp - damage);

    const killed = targetUnit.hp <= 0;
    const remainingHits = Math.ceil((targetUnit.hp / MAX_HP) * 5);

    if (attackerUnit?.isPlayer) {
      this.sound.playHitConfirm(killed);
      this.onHitMarker?.({
        damage,
        remainingHits,
        killed,
        callsign: targetUnit.callsign,
        weapon: weaponLabel
      });
    }
    if (targetUnit.isPlayer) {
      this.playerHp = targetUnit.hp;
      flight.triggerShake(1.15);
      this.sound.playDamageAlarm();
      this.lastIncomingHit = {
        attackerCallsign: attackerUnit?.callsign || 'ENEMY',
        weapon: weaponLabel,
        dirWorld: attackerUnit ? attackerUnit.position.clone().sub(flight.position).normalize() : new THREE.Vector3(0, 0, 1),
        timer: 1.85
      };
    }

    if (killed) {
      targetUnit.alive = false;
      targetUnit.respawnTimer = 3.0;
      targetUnit.deaths++;
      this._spawnExplosion(targetUnit.position, 11.5, true);

      if (targetUnit.isPlayer) {
        this.playerAlive = false;
        this.playerRespawnTimer = 3.0;
        this.playerDeaths++;
        flight.paused = true;
      } else if (targetUnit.rig) {
        targetUnit.rig.container.visible = false;
      }

      if (attackerUnit) {
        attackerUnit.kills++;
        if (attackerUnit.isPlayer) {
          this.playerKills++;
          this.sound.playPerfectShotFanfare();
          this.onPerfectShot?.({
            pos: targetUnit.position.clone(),
            callsign: targetUnit.callsign,
            weapon: weaponLabel
          });
        }
        if (attackerUnit.team === 'blue') this.blueKills++;
        else this.redKills++;

        this.onKillFeed?.({
          attacker: attackerUnit.callsign,
          attackerTeam: attackerUnit.team,
          victim: targetUnit.callsign,
          victimTeam: targetUnit.team,
          weapon: weaponLabel
        });
      }
    }
  }

  update(dt, flight, cannonHeld) {
    const clampedDt = Math.min(dt, 0.05);

    if (this.lastIncomingHit) {
      this.lastIncomingHit.timer -= clampedDt;
      if (this.lastIncomingHit.timer <= 0) this.lastIncomingHit = null;
    }

    if (!this.matchEnded && !this.menuActive) {
      this.timeRemaining = Math.max(0, this.timeRemaining - clampedDt);
      if (this.timeRemaining <= 0) {
        this.matchEnded = true;
        const winner = this.blueKills > this.redKills ? 'blue' : this.redKills > this.blueKills ? 'red' : 'draw';
        this.sound.playMatchCue(winner === 'blue' ? 'victory' : 'defeat');
        this.onMatchEnd?.({
          winner,
          blueKills: this.blueKills,
          redKills: this.redKills,
          playerKills: this.playerKills,
          playerDeaths: this.playerDeaths
        });
        return;
      }
    }

    // Sync player unit state
    const playerUnit = this.units[0];
    if (this.playerAlive) {
      playerUnit.position.copy(flight.position);
      playerUnit.quaternion.copy(flight.quaternion);
      playerUnit.speed = flight.speed;
      playerUnit.hp = this.playerHp;
    } else {
      this.playerRespawnTimer -= clampedDt;
      if (this.playerRespawnTimer <= 0 && !this.matchEnded) {
        this.playerHp = MAX_HP;
        this.playerAlive = true;
        playerUnit.hp = MAX_HP;
        playerUnit.alive = true;
        flight.paused = false;
        flight.resetAirborne();
        this.onNotify('✈ Back in the Sky! (5/5 Armor Restored)');
      }
    }

    // Player weapon timers & held cannon
    if (this.playerFireCooldown > 0) this.playerFireCooldown -= clampedDt;
    if (this.playerCannonCooldown > 0) this.playerCannonCooldown -= clampedDt;
    if (this.playerFlareCooldown > 0) this.playerFlareCooldown -= clampedDt;

    if (this.playerMissileAmmo < this.playerMissileMax) {
      this.playerMissileReload += clampedDt;
      if (this.playerMissileReload >= 2.2) {
        this.playerMissileReload = 0;
        this.playerMissileAmmo++;
      }
    }

    if (cannonHeld && this.playerAlive && !this.matchEnded) {
      this.firePlayerCannon(flight);
    }

    // Update target lock-on for player
    this._updatePlayerLock(clampedDt, flight);

    // Update all 19 AI units (9 Blue + 10 Red)
    for (const u of this.units) {
      if (u.isPlayer) continue;
      this._updateAIUnit(u, clampedDt);
    }

    // Optional AI autopilot if user toggles [P]
    if (this.autopilotPlayer && this.playerAlive && !this.matchEnded) {
      this._assistAutopilot(flight, clampedDt);
    }

    // Update missiles
    this._updateMissiles(clampedDt, flight);

    // Update cannon tracers
    this._updateBullets(clampedDt, flight);

    // Update flares & explosions
    this._updateFlaresAndExplosions(clampedDt);
  }

  _updatePlayerLock(dt, flight) {
    if (!this.playerAlive || this.matchEnded) {
      this.lockedTarget = null;
      this.lockTimer = 0;
      return;
    }
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(flight.quaternion);
    let best = null;
    let bestScore = Infinity;

    for (const u of this.units) {
      if (u.team === 'blue' || !u.alive) continue;
      const toEnemy = u.position.clone().sub(flight.position);
      const dist = toEnemy.length();
      if (dist > 2800 || dist < 15) continue;
      const dot = forward.dot(toEnemy.normalize());
      if (dot > 0.84) {
        // Prefer closest to boresight & distance
        const score = (1 - dot) * 1800 + dist * 0.15;
        if (score < bestScore) {
          bestScore = score;
          best = u;
        }
      }
    }

    if (best) {
      if (this.lockedTarget === best) {
        this.lockTimer += dt;
      } else {
        this.lockedTarget = best;
        this.lockTimer = 0.25;
      }
      this.sound.playLockChirp(this.lockTimer > 0.45);
    } else {
      this.lockedTarget = null;
      this.lockTimer = 0;
    }
  }

  _updateAIUnit(u, dt) {
    if (!u.alive) {
      u.respawnTimer -= dt;
      if (u.respawnTimer <= 0 && !this.matchEnded) {
        const num = parseInt(u.id.split('-')[1], 10) || 1;
        this._spawnUnitPosition(u, num);
      }
      return;
    }

    // Check if an enemy missile is homing on this AI unit -> smart defensive jink & flares
    if (u.flareCooldown > 0) u.flareCooldown -= dt;
    if (u.radarPingTimer > 0) u.radarPingTimer -= dt;
    if (u.evadeTimer > 0) u.evadeTimer -= dt;

    let incomingThreat = false;
    for (const m of this.missiles) {
      if (m.target === u && m.position.distanceToSquared(u.position) < 850 * 850) {
        incomingThreat = true;
        if (u.evadeTimer <= 0) {
          u.evadeTimer = 1.65;
          u.evadeSign = Math.random() > 0.5 ? 1 : -1;
          if (u.flareCooldown <= 0 && Math.random() < 0.34) {
            u.flareCooldown = 11.0;
            m.target = null; // AI breaks lock with countermeasure flare!
            const fMesh = new THREE.Mesh(this._flareGeo, this._flareMat);
            fMesh.position.copy(u.position);
            this.combatGroup.add(fMesh);
            this.flares.push({ team: u.team, mesh: fMesh, velocity: new THREE.Vector3(0, -14, 0), life: 2.0 });
          }
        }
        break;
      }
    }

    // Trailing dark damage smoke when crippled (<= 40% HP)
    if (u.hp <= 40) {
      u.damageSmokeTick += dt;
      if (u.damageSmokeTick > 0.14 && this.explosions.length < 70) {
        u.damageSmokeTick = 0;
        const puff = new THREE.Mesh(this._smokeGeo, this._damageSmokeMat);
        puff.position.copy(u.position);
        this.combatGroup.add(puff);
        this.explosions.push({ group: puff, core: puff, flash: null, age: 0, maxAge: 0.9, isSmoke: true });
      }
    }

    // Find nearest live opponent
    let target = null;
    let minDist = Infinity;
    for (const other of this.units) {
      if (other.team === u.team || !other.alive) continue;
      if (this.menuActive && other.isPlayer) continue;
      const d = u.position.distanceToSquared(other.position);
      if (d < minDist) {
        minDist = d;
        target = other;
      }
    }

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(u.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(u.quaternion);
    const desiredDir = new THREE.Vector3();

    // Terrain & arena boundary avoidance first
    const groundY = Math.max(0, getTerrainHeight(u.position.x, u.position.z));
    const bound = WORLD_HALF - 420;

    if (u.position.y < groundY + 100) {
      desiredDir.set(forward.x, 0.72, forward.z).normalize();
    } else if (u.position.y > 950) {
      desiredDir.set(forward.x, -0.45, forward.z).normalize();
    } else if (Math.abs(u.position.x) > bound || Math.abs(u.position.z) > bound) {
      desiredDir.set(-u.position.x, 150 - u.position.y, -u.position.z).normalize();
    } else if (incomingThreat || u.evadeTimer > 0) {
      // Sharp barrel-roll break turn to evade incoming missile
      desiredDir.copy(forward)
        .addScaledVector(right, u.evadeSign * 0.95)
        .add(new THREE.Vector3(0, Math.sin(u.evadeTimer * 4) * 0.45, 0))
        .normalize();
    } else if (target) {
      const distT = Math.sqrt(minDist);
      const tFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(target.quaternion);
      const leadDist = Math.min(180, distT * 0.25);
      const leadPos = target.position.clone().addScaledVector(tFwd, leadDist);
      desiredDir.subVectors(leadPos, u.position).normalize();
    } else {
      desiredDir.copy(forward);
    }

    // Smooth steering toward desired direction
    const turnResponsiveness = u.evadeTimer > 0 ? 2.45 : 1.75;
    const targetQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), desiredDir);
    u.quaternion.slerp(targetQuat, Math.min(1, dt * turnResponsiveness));

    // Visual banking angle proportional to turn rate
    const crossY = forward.x * desiredDir.z - forward.z * desiredDir.x;
    const bankEuler = new THREE.Euler().setFromQuaternion(u.quaternion, 'YXZ');
    bankEuler.z = THREE.MathUtils.clamp(crossY * 2.1 + (u.evadeTimer > 0 ? u.evadeSign * 0.8 : u.orbitBias * 0.25), -1.15, 1.15);
    u.quaternion.setFromEuler(bankEuler);

    const updatedFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(u.quaternion);
    u.position.addScaledVector(updatedFwd, u.speed * dt);

    // Clamp above ground safety
    const floor = Math.max(0, getTerrainHeight(u.position.x, u.position.z)) + 28;
    if (u.position.y < floor) u.position.y = floor;

    u.rig.container.position.copy(u.position);
    u.rig.container.quaternion.copy(u.quaternion);
    u.rig.updateVisuals(u.speed, u.evadeTimer > 0 ? 0.96 : 0.78, 0, dt);

    // AI Weapon firing when aligned on target
    if (!this.matchEnded && !this.menuActive && target) {
      const tFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(target.quaternion);
      const leadAim = target.position.clone().addScaledVector(tFwd, 24).sub(u.position);
      const dist = leadAim.length();
      const align = updatedFwd.dot(leadAim.normalize());

      u.missileCooldown -= dt;
      u.cannonCooldown -= dt;

      if (u.missileCooldown <= 0 && dist > 180 && dist < 1950 && align > 0.91) {
        u.missileCooldown = 4.2 + Math.random() * 4.0;
        u.radarPingTimer = 2.5; // Firing missile briefly pings enemy on player radar!
        this._spawnMissile({
          owner: u,
          team: u.team,
          position: u.position.clone().addScaledVector(updatedFwd, 8),
          quaternion: u.quaternion.clone(),
          initialSpeed: u.speed + 95,
          target
        });
      } else if (u.cannonCooldown <= 0 && dist < 740 && align > 0.95) {
        u.cannonCooldown = 0.24 + Math.random() * 0.18;
        this._spawnBullet({
          owner: u,
          team: u.team,
          position: u.position.clone().addScaledVector(updatedFwd, 9),
          direction: leadAim.normalize(),
          speed: u.speed + 560
        });
      }
    }
  }

  _assistAutopilot(flight, dt) {
    const target = this.lockedTarget || this.units.find((u) => u.team === 'red' && u.alive);
    if (!target) return;
    const desired = target.position.clone().sub(flight.position).normalize();
    const targetQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), desired);
    flight.quaternion.slerp(targetQuat, dt * 1.8);
    flight.throttle = 0.85;
    if (this.lockedTarget && this.lockTimer > 0.4 && this.playerMissileAmmo > 0) {
      this.firePlayerMissile(flight);
    }
  }

  _retireMissile(m, index) {
    this.combatGroup.remove(m.mesh);
    // Keep contrail ribbon lingering and fading in sky
    this.missileTrails.push({ line: m.trailLine, life: 1.5, maxLife: 1.5 });
    this.missiles.splice(index, 1);
  }

  _updateMissiles(dt, flight) {
    this.incomingMissileAlert = false;
    this.threatLockSource = null;

    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt;
      m.life -= dt;

      // Phase 1: Rail drop off wing pylon before rocket ignition
      if (!m.ignited) {
        m.position.y -= 9.5 * dt;
        if (m.age >= m.dropTime) {
          m.ignited = true;
          m.flameGroup.visible = true;
          this._spawnExplosion(m.position, 2.2, false);
        }
      } else {
        // Phase 2: Solid rocket boost & flickering exhaust cone
        m.speed = Math.min(m.maxSpeed, m.speed + 460 * dt);
        const flicker = 0.85 + Math.random() * 0.45;
        m.flameGroup.scale.set(1 + Math.random() * 0.18, 1 + Math.random() * 0.18, flicker * 1.25);

        // Proportional lead-intercept guidance
        if (m.target && m.target.alive) {
          if (m.target.isPlayer) {
            const dPlayer = m.position.distanceTo(flight.position);
            if (dPlayer < 1700) {
              this.incomingMissileAlert = true;
              this.threatLockSource = m.position.clone().sub(flight.position).normalize();
            }
          }
          const dist = m.position.distanceTo(m.target.position);
          const leadTime = Math.min(1.4, dist / Math.max(220, m.speed));
          const targetFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(m.target.quaternion);
          const leadPos = m.target.position.clone().addScaledVector(targetFwd, (m.target.speed || 150) * leadTime * 0.55);

          const toLead = leadPos.sub(m.position).normalize();
          const desiredQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), toLead);
          m.quaternion.slerp(desiredQ, Math.min(1, dt * m.turnRate));
        }
      }

      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(m.quaternion);
      m.position.addScaledVector(fwd, m.speed * dt);
      m.mesh.position.copy(m.position);
      m.mesh.quaternion.copy(m.quaternion);

      // Update continuous smoke contrail ribbon
      if (m.ignited) {
        const tailPos = m.position.clone().addScaledVector(fwd, -2.5);
        m.trailPoints.push(tailPos);
        if (m.trailPoints.length > m.maxTrailPts) m.trailPoints.shift();
        for (let k = 0; k < m.trailPoints.length; k++) {
          const p = m.trailPoints[k];
          m.trailPositions[k * 3] = p.x;
          m.trailPositions[k * 3 + 1] = p.y;
          m.trailPositions[k * 3 + 2] = p.z;
        }
        m.trailLine.geometry.attributes.position.needsUpdate = true;
        m.trailLine.geometry.setDrawRange(0, m.trailPoints.length);

        // Periodic smoke puff beads for extra volumetric feel
        m.smokeTick += dt;
        if (m.smokeTick > 0.08 && this.explosions.length < 60 && m.owner.isPlayer) {
          m.smokeTick = 0;
          const puff = new THREE.Mesh(this._smokeGeo, this._smokeMat);
          puff.position.copy(tailPos);
          this.combatGroup.add(puff);
          this.explosions.push({ group: puff, core: puff, flash: null, age: 0, maxAge: 0.55, isSmoke: true });
        }
      }

      // Check terrain impact
      const ground = Math.max(0, getTerrainHeight(m.position.x, m.position.z));
      if (m.position.y <= ground + 1.5 || m.life <= 0) {
        if (m.position.y <= ground + 1.5) this._spawnExplosion(m.position, 4.5, m.owner.isPlayer);
        this._retireMissile(m, i);
        continue;
      }

      // Check proximity detonation against opposing jets
      let hit = false;
      for (const u of this.units) {
        if (!u.alive || u.team === m.team) continue;
        const hitRadius = u.isPlayer ? 13 : 18;
        if (m.position.distanceTo(u.position) < hitRadius) {
          this._spawnExplosion(m.position, 5.8, m.owner.isPlayer);
          this._applyDamage(u, m.owner, MISSILE_DAMAGE, 'MISSILE', flight);
          hit = true;
          break;
        }
      }

      if (hit) {
        this._retireMissile(m, i);
      }
    }

    if (this.incomingMissileAlert && this.playerAlive) {
      this.sound.playWarningAlarm();
    }
  }

  _updateBullets(dt, flight) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      b.position.addScaledVector(b.velocity, dt);
      b.mesh.position.copy(b.position);

      let remove = b.life <= 0 || b.position.y < Math.max(0, getTerrainHeight(b.position.x, b.position.z));

      if (!remove) {
        for (const u of this.units) {
          if (!u.alive || u.team === b.team) continue;
          if (b.position.distanceTo(u.position) < 12) {
            this._applyDamage(u, b.owner, CANNON_DAMAGE, 'CANNON', flight);
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.combatGroup.remove(b.mesh);
        this.bullets.splice(i, 1);
      }
    }
  }

  _updateFlaresAndExplosions(dt) {
    for (let i = this.missileTrails.length - 1; i >= 0; i--) {
      const tr = this.missileTrails[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.combatGroup.remove(tr.line);
        tr.line.geometry?.dispose();
        tr.line.material?.dispose();
        this.missileTrails.splice(i, 1);
      } else {
        tr.line.material.opacity = 0.75 * (tr.life / tr.maxLife);
      }
    }

    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.life -= dt;
      f.velocity.y -= 18 * dt;
      f.mesh.position.addScaledVector(f.velocity, dt);
      if (f.life <= 0) {
        this.combatGroup.remove(f.mesh);
        this.flares.splice(i, 1);
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.age += dt;
      const t = e.age / e.maxAge;
      if (t >= 1) {
        this.combatGroup.remove(e.group);
        if (!e.isSmoke) {
          e.core.geometry?.dispose();
          e.core.material?.dispose();
          e.flash?.geometry?.dispose();
          e.flash?.material?.dispose();
        }
        this.explosions.splice(i, 1);
        continue;
      }
      if (e.isSmoke) {
        e.group.scale.setScalar(1 + t * 2.4);
      } else {
        const s = 1 + t * 4.8;
        e.core.scale.setScalar(s);
        e.core.material.opacity = 1 - t;
        if (e.flash) {
          e.flash.scale.setScalar(1 + t * 6.5);
          e.flash.material.opacity = (1 - t) * 0.7;
        }
      }
    }
  }

  /**
   * Projects visible enemy & nearby ally units to 2D screen coordinates (with stealth radar range).
   */
  getProjectedTargets() {
    const out = [];
    const v = new THREE.Vector3();
    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const u of this.units) {
      if (u.isPlayer || !u.alive) continue;
      const dist = this.camera.position.distanceTo(u.position);
      // Allies only show when close (<1300m); enemies show inside radar range or briefly when firing
      if (u.team === 'blue' && dist > 1300) continue;
      if (u.team === 'red' && dist > RADAR_RANGE && u.radarPingTimer <= 0 && this.lockedTarget !== u) continue;

      v.copy(u.position).project(this.camera);
      if (v.z >= 1) continue;

      const sx = (v.x * 0.5 + 0.5) * w;
      const sy = (-v.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;

      out.push({
        id: u.id,
        callsign: u.callsign,
        team: u.team,
        hp: u.hp,
        dist: Math.round(dist),
        sx,
        sy,
        isLocked: this.lockedTarget === u,
        lockReady: this.lockedTarget === u && this.lockTimer > 0.35
      });
    }
    return out;
  }

  /**
   * Projects cannon lead aiming pip for the currently locked enemy target.
   */
  getCannonLeadScreenPos(flight) {
    const u = this.lockedTarget;
    if (!u || !u.alive || !this.playerAlive) return null;
    const dist = flight.position.distanceTo(u.position);
    if (dist > 1400) return null;
    const bulletSpeed = flight.speed + 640;
    const tFlight = dist / bulletSpeed;
    const enemyFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(u.quaternion);
    const leadPos = u.position.clone().addScaledVector(enemyFwd, (u.speed || 150) * tFlight);
    const v = leadPos.project(this.camera);
    if (v.z >= 1) return null;
    return {
      sx: (v.x * 0.5 + 0.5) * window.innerWidth,
      sy: (-v.y * 0.5 + 0.5) * window.innerHeight
    };
  }
}
