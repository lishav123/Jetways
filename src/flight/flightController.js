import * as THREE from 'three';
import { getTerrainHeight, WORLD_HALF } from '../world/noise.js';

export class FlightController {
  constructor(jetObj, camera) {
    this.jet = jetObj;
    this.camera = camera;

    // Flight state
    this.position = new THREE.Vector3(0, 95, 360);
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3(0, 0, -140);
    this.speed = 140; // m/s (~272 knots)
    this.throttle = 0.68; // 0..1
    this.gForce = 1.0;

    // Assist & mode flags
    this.invertPitch = false; // false = Arcade (W/Up = climb), true = Sim stick (W/Up = dive)
    this.autoLevel = true;
    this.mouseControl = false;
    this.cameraMode = 'chase'; // chase | close | cockpit | orbit
    this.paused = false;

    // Input state
    this.keys = new Set();
    this.mouseNorm = { x: 0, y: 0 };
    this.touchInput = { pitch: 0, roll: 0, boost: false };
    this.menuMode = false;

    // Camera smoothing state
    this.camPos = new THREE.Vector3(0, 105, 390);
    this.camLook = new THREE.Vector3(0, 95, 250);
    this.orbitAngle = 0.45;
    this.orbitPitch = 0.22;
    this.camShake = 0;
    this.killCam = { active: false, targetPos: new THREE.Vector3(), timer: 0 };

    // Warning flags for HUD
    this.terrainWarning = false;
    this.stallWarning = false;
    this.onGround = false;

    this._bindEvents();
    this.syncJetTransform();
  }

  setJet(jetObj) {
    this.jet = jetObj;
    this.syncJetTransform();
  }

  resetAirborne() {
    this.position.set(0, 105, 380);
    this.quaternion.identity();
    this.speed = 145;
    this.throttle = 0.7;
    this.onGround = false;
    this.camPos.set(0, 113, 408);
    this.camLook.set(0, 105, 280);
    this.syncJetTransform();
  }

  resetRunway() {
    this.position.set(0, 29.8, 450);
    this.quaternion.identity();
    this.speed = 18;
    this.throttle = 0.35;
    this.onGround = true;
    this.camPos.set(0, 36, 476);
    this.camLook.set(0, 31, 360);
    this.syncJetTransform();
  }

  teleportTo(x, y, z, headingRad = 0) {
    this.position.set(x, y, z);
    this.quaternion.setFromEuler(new THREE.Euler(0, headingRad, 0, 'YXZ'));
    this.speed = Math.max(this.speed, 145);
    this.throttle = Math.max(this.throttle, 0.65);
    this.onGround = false;
    const back = new THREE.Vector3(0, 6, 26).applyQuaternion(this.quaternion);
    this.camPos.copy(this.position).add(back);
    this.syncJetTransform();
  }

  triggerShake(amount = 0.6) {
    this.camShake = Math.min(1.6, Math.max(this.camShake, amount));
  }

  triggerKillCam(targetPos) {
    this.killCam.active = true;
    this.killCam.targetPos.copy(targetPos);
    this.killCam.timer = 1.35;
  }

  cycleCamera() {
    const modes = ['chase', 'close', 'cockpit', 'orbit'];
    const next = (modes.indexOf(this.cameraMode) + 1) % modes.length;
    this.cameraMode = modes[next];
    return this.cameraMode;
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        if (document.activeElement?.tagName !== 'INPUT') {
          e.preventDefault();
        }
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
    window.addEventListener('mousemove', (e) => {
      this.mouseNorm.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseNorm.y = (e.clientY / window.innerHeight) * 2 - 1;
    });
  }

  syncJetTransform() {
    if (!this.jet) return;
    this.jet.container.position.copy(this.position);
    this.jet.container.quaternion.copy(this.quaternion);
  }

  update(dt) {
    if (this.paused || !this.jet) return;
    const clampedDt = Math.min(dt, 0.05);
    const specs = this.jet.spec.specs;

    // 1. Read inputs
    let pitchIn = 0;
    let rollIn = 0;
    let yawIn = 0;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pitchIn += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pitchIn -= 1;
    if (this.invertPitch) pitchIn = -pitchIn;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rollIn += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rollIn -= 1;

    if (this.keys.has('KeyQ')) yawIn += 1;
    if (this.keys.has('KeyE')) yawIn -= 1;

    if (this.mouseControl) {
      const mx = Math.abs(this.mouseNorm.x) > 0.06 ? this.mouseNorm.x : 0;
      const my = Math.abs(this.mouseNorm.y) > 0.06 ? this.mouseNorm.y : 0;
      rollIn -= mx * 1.15;
      pitchIn += (this.invertPitch ? my : -my) * 1.15;
    }

    // Mobile virtual joystick input
    if (Math.abs(this.touchInput.pitch) > 0.04 || Math.abs(this.touchInput.roll) > 0.04) {
      rollIn -= this.touchInput.roll * 1.05;
      pitchIn += (this.invertPitch ? this.touchInput.pitch : -this.touchInput.pitch) * 1.05;
    }

    pitchIn = THREE.MathUtils.clamp(pitchIn, -1, 1);
    rollIn = THREE.MathUtils.clamp(rollIn, -1, 1);

    // Throttle & airbrake
    const boost = this.keys.has('Space') || this.touchInput.boost;
    this.isBoosting = boost;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
      this.throttle = Math.min(1, this.throttle + clampedDt * 0.55);
    }
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyX')) {
      this.throttle = Math.max(0, this.throttle - clampedDt * 0.65);
    }
    const effectiveThrottle = boost ? 1.0 : this.throttle;

    // 2. Speed dynamics (thrust vs aerodynamic drag + gravity climb/dive effect)
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion);

    const minAirSpeed = this.onGround ? 0 : 48;
    const targetSpeed = minAirSpeed + effectiveThrottle * (specs.maxSpeed - minAirSpeed);
    const climbSlope = forward.y; // positive = climbing
    const gravityAccel = -climbSlope * 32;
    const brakeDrag = (this.keys.has('KeyX') || this.keys.has('ControlLeft')) ? 65 : 0;

    const speedDiff = targetSpeed - this.speed;
    const thrustRate = speedDiff > 0 ? specs.accel * 0.72 : 34 + brakeDrag;
    this.speed += Math.sign(speedDiff) * Math.min(Math.abs(speedDiff), thrustRate * clampedDt);
    this.speed += gravityAccel * clampedDt;
    this.speed = THREE.MathUtils.clamp(this.speed, this.onGround ? 0 : 42, specs.maxSpeed * 1.08);

    this.stallWarning = !this.onGround && this.speed < 62;

    // 3. Rotational aerodynamics
    const authority = THREE.MathUtils.clamp(this.speed / 95, 0.25, 1.15);
    const pitchRate = pitchIn * specs.pitchRate * authority * clampedDt;
    const rollRate = (this.onGround ? rollIn * 0.15 : rollIn * specs.rollRate * authority) * clampedDt;

    // Coordinated bank-to-turn yaw: banking left gently turns heading left in world Y
    const worldRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quaternion);
    const bankAngle = Math.asin(THREE.MathUtils.clamp(worldRight.y, -1, 1));
    const bankTurnYaw = Math.sin(bankAngle) * (this.onGround ? 0 : 0.72) * authority * clampedDt;
    const totalYaw = (yawIn * specs.yawRate * authority * clampedDt) + bankTurnYaw;

    // Apply local pitch & roll
    const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchRate);
    const qRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rollRate);
    const qLocalYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawIn * specs.yawRate * authority * clampedDt);
    const qWorldBankYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bankTurnYaw);

    this.quaternion.premultiply(qWorldBankYaw);
    this.quaternion.multiply(qPitch).multiply(qRoll).multiply(qLocalYaw);
    this.quaternion.normalize();

    // Auto-level & comfort envelope when Auto-Level assist is enabled
    if (this.autoLevel && !this.onGround) {
      const euler = new THREE.Euler().setFromQuaternion(this.quaternion, 'YXZ');
      euler.x = THREE.MathUtils.clamp(euler.x, -0.95, 0.95);
      euler.z = THREE.MathUtils.clamp(euler.z, -1.25, 1.25);
      if (Math.abs(rollIn) < 0.05 && Math.abs(euler.x) < 1.2) {
        euler.z = THREE.MathUtils.lerp(euler.z, 0, Math.min(1, clampedDt * 1.45));
      }
      this.quaternion.setFromEuler(euler);
    }

    // Compute G-force approximation for HUD & camera feel
    this.gForce = 1.0 + Math.abs(pitchIn * 4.2 + Math.abs(Math.sin(bankAngle)) * 2.5) * (this.speed / 180);

    // 4. Advance position + terrain/world boundary handling
    const updatedForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion);
    this.velocity.copy(updatedForward).multiplyScalar(this.speed);
    this.position.addScaledVector(this.velocity, clampedDt);

    // Softly turn back if flying past open-world boundary
    const bound = WORLD_HALF - 160;
    if (Math.abs(this.position.x) > bound || Math.abs(this.position.z) > bound) {
      const toCenter = new THREE.Vector3(-this.position.x, 0, -this.position.z).normalize();
      const targetQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), toCenter);
      this.quaternion.slerp(targetQuat, clampedDt * 1.6);
      this.position.x = THREE.MathUtils.clamp(this.position.x, -bound - 40, bound + 40);
      this.position.z = THREE.MathUtils.clamp(this.position.z, -bound - 40, bound + 40);
    }

    // Terrain & Runway / Carrier height check
    let floorY = Math.max(0, getTerrainHeight(this.position.x, this.position.z));
    // Check carrier deck height around (1550, 1450)
    if (Math.abs(this.position.x - 1546) < 38 && Math.abs(this.position.z - 1444) < 158) {
      floorY = Math.max(floorY, 17.2);
    }

    const clearance = this.position.y - floorY;
    this.terrainWarning = !this.onGround && clearance < 38 && updatedForward.y < -0.05;

    if (clearance < 1.8) {
      const isRunwayOrDeck =
        (Math.abs(this.position.x) < 28 && Math.abs(this.position.z) < 540) ||
        (Math.abs(this.position.x - 1546) < 38 && Math.abs(this.position.z - 1444) < 158);

      if (isRunwayOrDeck && Math.abs(updatedForward.y) < 0.25 && Math.abs(bankAngle) < 0.35) {
        // Smooth runway/carrier rolling
        this.position.y = floorY + 1.8;
        this.onGround = this.speed < 78 || pitchIn <= 0.05;
        if (this.onGround) {
          const euler = new THREE.Euler().setFromQuaternion(this.quaternion, 'YXZ');
          euler.x = Math.max(0, Math.min(0.18, euler.x));
          euler.z *= 0.85;
          this.quaternion.setFromEuler(euler);
        }
      } else {
        // Protective terrain pull-up bounce so user never gets stuck underground
        this.position.y = floorY + 3.2;
        const euler = new THREE.Euler().setFromQuaternion(this.quaternion, 'YXZ');
        euler.x = Math.max(0.24, euler.x);
        euler.z *= 0.5;
        this.quaternion.setFromEuler(euler);
        this.speed = Math.max(85, this.speed * 0.86);
        this.onGround = false;
      }
    } else {
      this.onGround = false;
    }

    // Altitude ceiling
    if (this.position.y > 2200) {
      this.position.y = 2200;
    }

    // Update jet visual rig & sync transform
    this.jet.updateVisuals(this.speed, effectiveThrottle, pitchIn, clampedDt);
    this.syncJetTransform();

    // 5. Update Camera
    this._updateCamera(clampedDt, updatedForward, up, effectiveThrottle);
  }

  _updateCamera(dt, forward, up, throttle) {
    const speedNorm = THREE.MathUtils.clamp(this.speed / 380, 0, 1);

    // 1. Cinematic Kill-Cam (Perfect Shot angle)
    if (this.killCam.active) {
      this.killCam.timer -= dt;
      if (this.killCam.timer <= 0) {
        this.killCam.active = false;
      } else {
        const dirToTarget = this.killCam.targetPos.clone().sub(this.position);
        const dist = dirToTarget.length();
        if (dist > 10) {
          dirToTarget.normalize();
          const sideOffset = new THREE.Vector3(14, 5.5, 18).applyQuaternion(this.quaternion);
          const camTarget = dist < 420
            ? this.killCam.targetPos.clone().add(new THREE.Vector3(24, 10, 32))
            : this.position.clone().add(sideOffset);
          this.camPos.lerp(camTarget, 1 - Math.exp(-dt * 9));
          this.camera.position.copy(this.camPos);
          this.camera.up.set(0, 1, 0);
          this.camera.lookAt(this.killCam.targetPos);
          this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 52, dt * 8);
          this.camera.updateProjectionMatrix();
          return;
        }
      }
    }

    // 2. Main Menu Showcase Orbit
    if (this.menuMode || this.cameraMode === 'orbit') {
      this.orbitAngle += dt * (this.menuMode ? 0.42 : 0.35);
      const dist = this.menuMode ? 19 : 24;
      const ox = Math.sin(this.orbitAngle) * dist;
      const oz = Math.cos(this.orbitAngle) * dist;
      const desired = new THREE.Vector3(ox, this.menuMode ? 4.2 : 6.5, oz).applyQuaternion(this.quaternion).add(this.position);
      this.camPos.lerp(desired, 1 - Math.exp(-dt * 8));
      this.camera.position.copy(this.camPos);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.position);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 56, dt * 5);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.cameraMode === 'cockpit') {
      const eyeOffset = new THREE.Vector3(0, 1.38, -3.8).applyQuaternion(this.quaternion);
      this.camera.position.copy(this.position).add(eyeOffset);
      const lookTarget = this.camera.position.clone().addScaledVector(forward, 120);
      this.camera.up.copy(up);
      this.camera.lookAt(lookTarget);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 68 + speedNorm * 14, dt * 5);
      this.camera.updateProjectionMatrix();
      return;
    }

    const isClose = this.cameraMode === 'close';
    const followDist = isClose ? 13.5 : 21.5 + speedNorm * 4.5;
    const followHeight = isClose ? 3.4 : 5.4;

    const localOffset = new THREE.Vector3(0, followHeight, followDist);
    const desiredCamPos = localOffset.applyQuaternion(this.quaternion).add(this.position);

    // Prevent camera from dipping below terrain
    const camGround = Math.max(0, getTerrainHeight(desiredCamPos.x, desiredCamPos.z)) + 3.5;
    if (desiredCamPos.y < camGround) desiredCamPos.y = camGround;

    // Subtle high-speed afterburner rumble + missile launch/hit camera kick
    if (this.camShake > 0.01) {
      desiredCamPos.x += (Math.random() - 0.5) * this.camShake * 1.1;
      desiredCamPos.y += (Math.random() - 0.5) * this.camShake * 1.1;
      this.camShake = Math.max(0, this.camShake - dt * 3.4);
    } else if (throttle > 0.85) {
      desiredCamPos.x += (Math.random() - 0.5) * 0.14;
      desiredCamPos.y += (Math.random() - 0.5) * 0.14;
    }

    const stiffness = isClose ? 14 : 9.5;
    this.camPos.lerp(desiredCamPos, 1 - Math.exp(-dt * stiffness));

    const aheadTarget = this.position.clone().addScaledVector(forward, 38).addScaledVector(up, 1.4);
    this.camLook.lerp(aheadTarget, 1 - Math.exp(-dt * 15));

    // Gently blend camera up vector toward jet up for exhilarating banking sensation
    const blendedUp = new THREE.Vector3(0, 1, 0).lerp(up, isClose ? 0.65 : 0.42).normalize();
    this.camera.position.copy(this.camPos);
    this.camera.up.copy(blendedUp);
    this.camera.lookAt(this.camLook);

    const targetFov = (isClose ? 64 : 60) + speedNorm * 18;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, dt * 4);
    this.camera.updateProjectionMatrix();
  }
}
