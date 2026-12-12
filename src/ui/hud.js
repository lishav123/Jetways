import * as THREE from 'three';
import { getTerrainHeight, LANDMARKS, WORLD_SIZE } from '../world/noise.js';
import { MAX_HP, RADAR_RANGE } from '../combat/battleManager.js';

export class FlightHUD {
  constructor() {
    this.elKnots = document.getElementById('hud-knots');
    this.elThrPct = document.getElementById('hud-thr-pct');
    this.elThrFill = document.getElementById('hud-thr-fill');
    this.elAbBadge = document.getElementById('hud-ab-badge');
    this.elAlt = document.getElementById('hud-alt');
    this.elAgl = document.getElementById('hud-agl');
    this.elGForce = document.getElementById('hud-gforce');
    this.elJetName = document.getElementById('hud-jet-name');
    this.elHeading = document.getElementById('hud-heading');
    this.elRingInfo = document.getElementById('hud-ring-info');
    this.elAlert = document.getElementById('hud-alert');
    this.elToast = document.getElementById('toast-banner');
    this.elHorizon = document.getElementById('horizon-group');
    this.elMouseRing = document.getElementById('mouse-cursor-ring');
    this.elHitMarker = document.getElementById('hud-hitmarker');
    this.elFoxBadge = document.getElementById('hud-fox-badge');
    this.elThreatArrow = document.getElementById('threat-arrow');
    this.elDamageVignette = document.getElementById('damage-vignette');
    this.elBoostVignette = document.getElementById('boost-vignette');
    this.elLeadPip = document.getElementById('cannon-lead-pip');

    this.elScoreBlue = document.getElementById('score-blue');
    this.elScoreRed = document.getElementById('score-red');
    this.elMatchTimer = document.getElementById('match-timer');
    this.elKd = document.getElementById('hud-kd');
    this.elMissilePips = Array.from(document.querySelectorAll('#hud-missile-pips .pip'));
    this.elLockStatus = document.getElementById('hud-lock-status');
    this.elFlareStatus = document.getElementById('hud-flare-status');
    this.elArmorSegs = Array.from(document.querySelectorAll('#hud-armor-pips .armor-seg'));
    this.elHpPct = document.getElementById('hud-hp-pct');
    this.elKillFeed = document.getElementById('kill-feed');
    this.elRespawnBanner = document.getElementById('respawn-banner');
    this.elRespawnKiller = document.getElementById('respawn-killer');
    this.elRespawnSecs = document.getElementById('respawn-secs');

    this.markersLayer = document.getElementById('target-markers-layer');
    this.markerPool = [];
    for (let i = 0; i < 20; i++) {
      const el = document.createElement('div');
      el.className = 'tgt-bracket hidden';
      el.innerHTML = `
        <div class="tgt-shape"></div>
        <div class="tgt-hp-bar">
          <span class="tgt-hp-pip"></span><span class="tgt-hp-pip"></span><span class="tgt-hp-pip"></span><span class="tgt-hp-pip"></span><span class="tgt-hp-pip"></span>
        </div>
        <div class="tgt-label"></div>
      `;
      this.markersLayer.appendChild(el);
      this.markerPool.push({
        root: el,
        shape: el.querySelector('.tgt-shape'),
        hpBar: el.querySelector('.tgt-hp-bar'),
        pips: Array.from(el.querySelectorAll('.tgt-hp-pip')),
        label: el.querySelector('.tgt-label')
      });
    }

    this.radarCanvas = document.getElementById('radar-canvas');
    this.radarCtx = this.radarCanvas.getContext('2d');
    this.radarBg = this._buildTerrainMinimap();

    this._toastTimer = null;
    this._hitTimer = null;
    this._foxTimer = null;
    this._lastKiller = 'ENEMY';
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
  }

  _buildTerrainMinimap() {
    const size = 96;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const ctx = off.getContext('2d');
    const img = ctx.createImageData(size, size);

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const wx = ((px / size) - 0.5) * WORLD_SIZE;
        const wz = ((py / size) - 0.5) * WORLD_SIZE;
        const h = getTerrainHeight(wx, wz);
        const idx = (py * size + px) * 4;

        if (h <= 0) {
          img.data[idx] = 8;
          img.data[idx + 1] = 35;
          img.data[idx + 2] = 58;
        } else if (h < 120) {
          img.data[idx] = 44;
          img.data[idx + 1] = 96;
          img.data[idx + 2] = 62;
        } else if (h < 300) {
          img.data[idx] = 98;
          img.data[idx + 1] = 104;
          img.data[idx + 2] = 102;
        } else {
          img.data[idx] = 205;
          img.data[idx + 1] = 220;
          img.data[idx + 2] = 235;
        }
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return off;
  }

  showToast(message, durationMs = 3000) {
    this.elToast.textContent = message;
    this.elToast.classList.remove('hidden');
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.elToast.classList.add('hidden');
    }, durationMs);
  }

  flashFoxLaunch(text) {
    if (!this.elFoxBadge) return;
    this.elFoxBadge.textContent = text;
    this.elFoxBadge.style.color = '#fde047';
    this.elFoxBadge.style.borderColor = 'rgba(251, 191, 36, 0.65)';
    this.elFoxBadge.classList.remove('hidden');
    if (this._foxTimer) clearTimeout(this._foxTimer);
    this._foxTimer = setTimeout(() => {
      this.elFoxBadge.classList.add('hidden');
    }, 1000);
  }

  flashHitMarker({ killed, remainingHits, callsign }) {
    if (this.elHitMarker) {
      this.elHitMarker.classList.remove('hidden');
      this.elHitMarker.classList.toggle('kill', Boolean(killed));
      if (this._hitTimer) clearTimeout(this._hitTimer);
      this._hitTimer = setTimeout(() => {
        this.elHitMarker.classList.add('hidden');
      }, killed ? 600 : 250);
    }
    if (this.elFoxBadge) {
      this.elFoxBadge.textContent = killed
        ? `★ PERFECT SHOT! ${callsign} DOWN! (+1 BLUE)`
        : `✦ HIT ${callsign} · ${remainingHits}/5 ARMOR LEFT`;
      this.elFoxBadge.style.color = killed ? '#fde047' : '#34d399';
      this.elFoxBadge.style.borderColor = killed ? '#fbbf24' : '#34d399';
      this.elFoxBadge.classList.remove('hidden');
      if (this._foxTimer) clearTimeout(this._foxTimer);
      this._foxTimer = setTimeout(() => {
        this.elFoxBadge.classList.add('hidden');
      }, killed ? 1900 : 1100);
    }
  }

  pushKillFeed({ attacker, attackerTeam, victim, victimTeam }) {
    const isPlayerAtk = attacker.includes('YOU');
    const isPlayerVic = victim.includes('YOU');
    if (isPlayerVic) this._lastKiller = attacker;

    const item = document.createElement('div');
    item.className = `kill-item${isPlayerAtk ? ' you' : ''}`;
    const atkName = isPlayerAtk ? '★ YOU' : attackerTeam === 'blue' ? 'BLUE ALLY' : attacker;
    const vicName = isPlayerVic ? '★ YOU' : victimTeam === 'blue' ? 'BLUE ALLY' : victim;
    const atkCls = isPlayerAtk ? 'k-you' : attackerTeam === 'blue' ? 'k-blue' : 'k-red';
    const vicCls = isPlayerVic ? 'k-you' : victimTeam === 'blue' ? 'k-blue' : 'k-red';

    item.innerHTML = `<span class="${atkCls}">${atkName}</span> 💥 <span class="${vicCls}">${vicName}</span>`;
    this.elKillFeed.prepend(item);
    while (this.elKillFeed.children.length > 3) {
      this.elKillFeed.removeChild(this.elKillFeed.lastChild);
    }
    setTimeout(() => {
      item.remove();
    }, 5500);
  }

  update(flight, activeRing, totalRings, battle) {
    // 1. Speed & Throttle
    const knots = Math.round(flight.speed * 1.94384);
    const thrPct = Math.round(flight.throttle * 100);
    const boosting = flight.isBoosting || flight.throttle > 0.88;

    this.elKnots.textContent = String(knots);
    this.elThrPct.textContent = `${thrPct}%`;
    this.elThrFill.style.width = `${thrPct}%`;
    this.elAbBadge.classList.toggle('active', boosting);
    this.elBoostVignette.classList.toggle('active', Boolean(flight.isBoosting) && !flight.menuMode);

    // 2. Altitude & AGL
    const alt = Math.max(0, Math.round(flight.position.y));
    const groundY = Math.max(0, getTerrainHeight(flight.position.x, flight.position.z));
    const agl = Math.max(0, Math.round(flight.position.y - groundY));

    this.elAlt.textContent = String(alt);
    this.elAgl.textContent = String(agl);
    this.elGForce.textContent = flight.gForce.toFixed(1);
    this.elJetName.textContent = flight.jet.spec.name;

    // 3. Heading & Artificial Horizon SVG
    this._euler.setFromQuaternion(flight.quaternion, 'YXZ');
    const headingDeg = (Math.round((-this._euler.y * 180) / Math.PI) % 360 + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cardinal = dirs[Math.round(headingDeg / 45) % 8];
    this.elHeading.textContent = `${String(headingDeg).padStart(3, '0')}° ${cardinal}`;

    const pitchPx = THREE.MathUtils.clamp((this._euler.x * 180) / Math.PI * 1.9, -65, 65);
    const rollDeg = (-this._euler.z * 180) / Math.PI;
    this.elHorizon.setAttribute('transform', `rotate(${rollDeg.toFixed(1)}) translate(0, ${pitchPx.toFixed(1)})`);

    // 4. Ring Waypoint Tracker
    if (activeRing) {
      const dist = Math.round(flight.position.distanceTo(activeRing.position));
      this.elRingInfo.textContent = `RING ${activeRing.index + 1}/${totalRings} (${dist}m)`;
    }

    // 5. Combat Scoreboard, Weapons, 5-Hit Armor & Threat Feedback
    if (battle) {
      this.elScoreBlue.textContent = String(battle.blueKills);
      this.elScoreRed.textContent = String(battle.redKills);
      this.elKd.textContent = `${battle.playerKills} KILLS`;

      const secsTotal = Math.ceil(battle.timeRemaining);
      const mins = Math.floor(secsTotal / 60);
      const secs = secsTotal % 60;
      this.elMatchTimer.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      this.elMissilePips.forEach((pip, idx) => {
        pip.classList.toggle('ready', idx < battle.playerMissileAmmo);
      });

      if (battle.lockedTarget) {
        const lockDist = Math.round(flight.position.distanceTo(battle.lockedTarget.position));
        this.elLockStatus.textContent = battle.lockTimer > 0.35
          ? `LOCKED (${lockDist}m)`
          : `LOCKING...`;
        this.elLockStatus.style.color = battle.lockTimer > 0.35 ? '#f87171' : '#fbbf24';
      } else {
        this.elLockStatus.textContent = 'SCANNING';
        this.elLockStatus.style.color = '';
      }

      this.elFlareStatus.textContent = battle.playerFlareCooldown > 0
        ? `${Math.ceil(battle.playerFlareCooldown)}s`
        : 'READY';

      const hitsLeft = Math.ceil((battle.playerHp / MAX_HP) * 5);
      this.elArmorSegs.forEach((seg, idx) => {
        seg.classList.remove('ok', 'warn', 'crit');
        if (idx < hitsLeft) {
          seg.classList.add(hitsLeft >= 4 ? 'ok' : hitsLeft >= 2 ? 'warn' : 'crit');
        }
      });
      this.elHpPct.textContent = `${hitsLeft} / 5 INTACT`;

      // Respawn banner
      if (!battle.playerAlive && !battle.matchEnded) {
        this.elRespawnBanner.classList.remove('hidden');
        this.elRespawnKiller.textContent = this._lastKiller;
        this.elRespawnSecs.textContent = String(Math.max(1, Math.ceil(battle.playerRespawnTimer)));
      } else {
        this.elRespawnBanner.classList.add('hidden');
      }

      // Projected target markers + cannon lead pip
      if (!flight.menuMode) {
        this._updateTargetMarkers(battle.getProjectedTargets());
        const leadPos = battle.getCannonLeadScreenPos(flight);
        if (leadPos) {
          this.elLeadPip.classList.remove('hidden');
          this.elLeadPip.style.transform = `translate3d(${leadPos.sx.toFixed(1)}px, ${leadPos.sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        } else {
          this.elLeadPip.classList.add('hidden');
        }
      } else {
        this._updateTargetMarkers([]);
        this.elLeadPip.classList.add('hidden');
      }

      // Clear "Who Is Shooting You" damage vignette & threat arrow
      const hitInfo = battle.lastIncomingHit;
      this.elDamageVignette.classList.toggle('active', Boolean(hitInfo) && hitInfo.timer > 1.25);

      const threatDir = hitInfo?.dirWorld || battle.threatLockSource;
      if (threatDir && battle.playerAlive && !flight.menuMode) {
        const localDir = threatDir.clone().applyQuaternion(flight.quaternion.clone().invert());
        const angleDeg = (Math.atan2(localDir.x, -localDir.y) * 180) / Math.PI;
        this.elThreatArrow.setAttribute('transform', `rotate(${angleDeg.toFixed(1)})`);
        this.elThreatArrow.classList.remove('hidden');
      } else {
        this.elThreatArrow.classList.add('hidden');
      }

      // Priority Alert text
      if (hitInfo && battle.playerAlive) {
        this.elAlert.textContent = `⚠ HIT BY ${hitInfo.attackerCallsign} (${hitInfo.weapon}) · ${hitsLeft}/5 ARMOR`;
        this.elAlert.classList.remove('hidden');
      } else if (battle.incomingMissileAlert && battle.playerAlive) {
        this.elAlert.textContent = '🚨 MISSILE INBOUND // DEPLOY FLARES [V]';
        this.elAlert.classList.remove('hidden');
      } else if (flight.terrainWarning && !flight.menuMode) {
        this.elAlert.textContent = 'PULL UP // TERRAIN';
        this.elAlert.classList.remove('hidden');
      } else {
        this.elAlert.classList.add('hidden');
      }
    }

    // 6. Mouse Steer Ring
    if (flight.mouseControl && !flight.menuMode) {
      this.elMouseRing.classList.remove('hidden');
      this.elMouseRing.style.left = `${(flight.mouseNorm.x * 0.5 + 0.5) * window.innerWidth}px`;
      this.elMouseRing.style.top = `${(flight.mouseNorm.y * 0.5 + 0.5) * window.innerHeight}px`;
    } else {
      this.elMouseRing.classList.add('hidden');
    }

    // 7. Stealth Radar Minimap
    this._drawRadar(flight, activeRing, headingDeg, battle);
  }

  _updateTargetMarkers(targets) {
    for (let i = 0; i < this.markerPool.length; i++) {
      const slot = this.markerPool[i];
      if (i >= targets.length) {
        slot.root.classList.add('hidden');
        continue;
      }
      const t = targets[i];
      slot.root.className = `tgt-bracket ${t.team}${t.isLocked ? ' locked' : ''}`;
      slot.root.style.transform = `translate3d(${t.sx.toFixed(1)}px, ${t.sy.toFixed(1)}px, 0) translate(-50%, -50%)`;

      if (t.team === 'blue') {
        slot.shape.className = 'tgt-ally-chevron';
        slot.hpBar.classList.add('hidden');
        slot.label.textContent = '';
      } else {
        slot.shape.className = 'tgt-box';
        slot.hpBar.classList.remove('hidden');
        const hpBars = Math.ceil((t.hp / MAX_HP) * 5);
        slot.pips.forEach((p, idx) => p.classList.toggle('on', idx < hpBars));
        slot.label.textContent = t.lockReady
          ? `LOCKED · ${t.dist}m`
          : t.isLocked
            ? `TARGET · ${t.dist}m`
            : `${t.dist}m`;
      }
    }
  }

  _drawRadar(flight, activeRing, headingDeg, battle) {
    const ctx = this.radarCtx;
    const size = 136;
    const toRadar = (wx, wz) => ({
      x: ((wx / WORLD_SIZE) + 0.5) * size,
      y: ((wz / WORLD_SIZE) + 0.5) * size
    });

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.radarBg, 0, 0, size, size);

    const pp = toRadar(flight.position.x, flight.position.z);
    const radarPxRadius = (RADAR_RANGE / WORLD_SIZE) * size;

    // Player stealth radar sweep circle
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, radarPxRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Active ring marker
    if (activeRing) {
      const rp = toRadar(activeRing.position.x, activeRing.position.z);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Units (Blue allies always visible; Red enemies ONLY within radar range or pinging)
    if (battle) {
      for (const u of battle.units) {
        if (u.isPlayer || !u.alive) continue;
        if (u.team === 'red') {
          const dist = flight.position.distanceTo(u.position);
          if (dist > RADAR_RANGE && u.radarPingTimer <= 0 && battle.lockedTarget !== u) continue;
        }
        const ap = toRadar(u.position.x, u.position.z);
        ctx.fillStyle = u.team === 'blue' ? '#60a5fa' : '#f43f5e';
        ctx.beginPath();
        ctx.arc(ap.x, ap.y, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Active missiles
      ctx.fillStyle = '#fde047';
      for (const m of battle.missiles) {
        const mp = toRadar(m.position.x, m.position.z);
        ctx.fillRect(mp.x - 1, mp.y - 1, 2, 2);
      }
    }

    // Player jet emerald arrow
    ctx.save();
    ctx.translate(pp.x, pp.y);
    ctx.rotate((headingDeg * Math.PI) / 180);
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.2, 4.2);
    ctx.lineTo(0, 1.8);
    ctx.lineTo(-4.2, 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
