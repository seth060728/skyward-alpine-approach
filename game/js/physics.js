// SKYWARD: Alpine Approach — Arcade-authentic jet flight model, ring scoring, skimming, and RWY 07 landing grading.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;
  const TERRAIN = global.SKYWARD_TERRAIN;

  function createInitialState(presetId) {
    const p = CFG.PRESETS[presetId] || CFG.PRESETS[1];
    return {
      presetId: presetId || 1,
      time: 0,
      sortieTime: 0,
      pos: [p.pos[0], p.pos[1], p.pos[2]],
      prevPos: [p.pos[0], p.pos[1], p.pos[2]],
      yaw: p.yaw,
      pitch: p.pitch,
      roll: p.roll,
      speed: p.speed,
      vsi: Math.sin(p.pitch) * p.speed,
      agl: 50,
      gLoad: 1.0 / Math.max(Math.cos(p.roll), 0.36),
      throttle: p.throttle,
      gearDown: p.gearDown,
      gearDeploy: p.gearDown ? 1 : 0,
      airbrake: p.airbrake,
      airbrakeDeploy: p.airbrake ? 1 : 0,
      cameraMode: p.cameraMode,
      autopilot: p.autopilot,
      controlPitch: 0,
      controlRoll: 0,
      controlYaw: 0,
      nextRing: p.nextRing,
      ringsCleared: p.nextRing,
      perfectRings: Math.max(0, p.nextRing - 1),
      score: p.score,
      combo: p.combo,
      fuel: p.fuel,
      integrity: p.integrity,
      skimTime: p.skimTime,
      skimming: false,
      stalling: false,
      onGround: false,
      landed: false,
      landingGrade: null,
      landingSummary: '',
      crashed: false,
      crashReason: '',
      bannerText: '',
      bannerSub: '',
      bannerTimer: 0,
      bannerColor: '#48f0c8',
      events: [],
    };
  }

  function pushBanner(state, text, sub, color, duration) {
    state.bannerText = text;
    state.bannerSub = sub || '';
    state.bannerColor = color || '#48f0c8';
    state.bannerTimer = duration || 2.2;
  }

  // Compute active navigation target (next holographic ring, or RWY 07 touchdown zone once all rings cleared).
  function getActiveTarget(state) {
    if (state.nextRing < CFG.RINGS.length) {
      const r = CFG.RINGS[state.nextRing];
      return { kind: 'ring', pos: r.pos, label: r.label, radius: r.radius };
    }
    const td = TERRAIN.runwayLocalToWorld(-CFG.RUNWAY.length * 0.5 + 85, 0, 2.0);
    return { kind: 'runway', pos: td, label: 'RWY 07 TOUCHDOWN', radius: 18 };
  }

  // Smooth autopilot guidance along the fjord course and stabilized RWY 07 approach.
  function computeAutopilot(state) {
    const target = getActiveTarget(state);
    const toTarget = M.vec3Sub(target.pos, state.pos);
    const horizDist = Math.hypot(toTarget[0], toTarget[2]) || 1;
    const desiredYaw = Math.atan2(toTarget[0], -toTarget[2]);
    const yawErr = M.wrapAngle(desiredYaw - state.yaw);

    // Preset 3 intentionally holds a scenic high-bank alpine turn briefly before tracking Gate 05.
    const desiredRoll = state.presetId === 3 && state.time < 1.2
      ? 38 * CFG.DEG
      : M.clamp(yawErr * 1.85, -36 * CFG.DEG, 36 * CFG.DEG);

    let desiredPitch;
    let desiredThrottle = 0.80;
    if (state.nextRing >= CFG.RINGS.length) {
      // Stabilized flare & approach to RWY 07 (gentle sink into touchdown zone).
      const rwyInfo = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
      if (state.agl < 8 && rwyInfo.distToThreshold > -45) {
        desiredPitch = -1.2 * CFG.DEG;
        desiredThrottle = 0.24;
        state.gearDown = true;
        state.airbrake = true;
      } else {
        desiredPitch = M.clamp(Math.atan2(toTarget[1], horizDist), -7 * CFG.DEG, 6 * CFG.DEG);
        desiredThrottle = 0.42;
        state.gearDown = horizDist < 420;
      }
    } else {
      desiredPitch = M.clamp(Math.atan2(toTarget[1], horizDist), -12 * CFG.DEG, 14 * CFG.DEG);
      desiredThrottle = state.nextRing >= 6 ? 0.50 : 0.84;
      if (state.nextRing >= 7) state.gearDown = true;
    }

    const rollCmd = M.clamp((desiredRoll - state.roll) * 2.4, -1, 1);
    const pitchCmd = M.clamp((desiredPitch - state.pitch) * 3.0, -1, 1);
    const yawCmd = M.clamp(yawErr * 0.65, -0.4, 0.4);
    state.throttle = M.lerp(state.throttle, desiredThrottle, 0.04);
    return { pitch: pitchCmd, roll: rollCmd, yaw: yawCmd };
  }

  // Evaluate RWY 07 landing grade once aircraft slows cleanly on the runway deck.
  function finalizeLanding(state, touchdownSinkFpm, touchdownAcross) {
    state.landed = true;
    state.autopilot = false;
    const sinkScore = Math.abs(touchdownSinkFpm) < 260 ? 2 : Math.abs(touchdownSinkFpm) < 480 ? 1 : 0;
    const alignScore = Math.abs(touchdownAcross) < 6.5 ? 2 : Math.abs(touchdownAcross) < 13.0 ? 1 : 0;
    const total = sinkScore + alignScore;
    const grade = total >= 4 ? 'S' : total >= 2 ? 'A' : 'B';
    const bonus = grade === 'S' ? 2500 : grade === 'A' ? 1600 : 900;
    state.landingGrade = grade;
    state.score += bonus;
    state.landingSummary = `TOUCHDOWN ${Math.round(Math.abs(touchdownSinkFpm))} FPM · OFFSET ${Math.abs(touchdownAcross).toFixed(1)}m · +${bonus}`;
    pushBanner(state, `RWY 07 LANDING — GRADE ${grade}`, state.landingSummary, grade === 'S' ? '#ffd166' : '#48f0c8', 10);
    state.events.push({ type: 'landed', grade });
  }

  function stepPhysics(state, input, dt) {
    state.events.length = 0;
    state.time += dt;
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);

    if (state.crashed || state.landed) {
      state.throttle = Math.max(0, state.throttle - dt * 1.4);
      state.speed = Math.max(0, state.speed - dt * 18);
      return;
    }

    state.sortieTime += dt;
    state.prevPos[0] = state.pos[0];
    state.prevPos[1] = state.pos[1];
    state.prevPos[2] = state.pos[2];

    // Smooth gear & airbrake actuators.
    state.gearDeploy = M.lerp(state.gearDeploy, state.gearDown ? 1 : 0, M.clamp(dt * 3.8, 0, 1));
    state.airbrakeDeploy = M.lerp(state.airbrakeDeploy, state.airbrake ? 1 : 0, M.clamp(dt * 6.0, 0, 1));

    // Resolve pilot controls vs autopilot.
    let cmdPitch = input.pitch;
    let cmdRoll = input.roll;
    let cmdYaw = input.yaw;

    if (state.autopilot) {
      const ap = computeAutopilot(state);
      cmdPitch = ap.pitch;
      cmdRoll = ap.roll;
      cmdYaw = ap.yaw;
    } else {
      state.throttle = M.clamp(state.throttle + input.throttleDelta * dt * 0.62, 0, 1);
    }

    state.controlPitch = M.lerp(state.controlPitch, cmdPitch, M.clamp(dt * 9, 0, 1));
    state.controlRoll = M.lerp(state.controlRoll, cmdRoll, M.clamp(dt * 10, 0, 1));
    state.controlYaw = M.lerp(state.controlYaw, cmdYaw, M.clamp(dt * 8, 0, 1));

    // Fuel consumption (afterburner burns faster, rewarding throttle discipline).
    const ac = CFG.AIRCRAFT;
    const isAB = state.throttle > ac.afterburnerThreshold;
    const burnRate = (ac.baseFuelRate + (isAB ? ac.abFuelRate : 0)) * (0.25 + state.throttle * 0.75);
    state.fuel = Math.max(0, state.fuel - burnRate * dt);
    const effectiveThrottle = state.fuel > 0 ? state.throttle : 0;

    // Control authority scales gently with airspeed so jet responds smoothly at every speed.
    const authority = M.clamp(state.speed / 78, 0.55, 1.15);
    if (!state.onGround) {
      const rollRate = state.controlRoll * 1.65 * authority;
      state.roll = M.clamp(state.roll + rollRate * dt, -68 * CFG.DEG, 68 * CFG.DEG);
      // Gentle wings-level self-stabilization when stick is neutral.
      if (Math.abs(cmdRoll) < 0.05) {
        state.roll *= Math.exp(-dt * 1.15);
      }

      const pitchRate = state.controlPitch * 1.08 * authority;
      state.pitch = M.clamp(state.pitch + pitchRate * dt, -42 * CFG.DEG, 46 * CFG.DEG);
      if (Math.abs(cmdPitch) < 0.05 && !state.autopilot) {
        state.pitch = M.lerp(state.pitch, 0, dt * 0.35);
      }

      // Coordinated banking turn: banking smoothly swings heading.
      const bankTurn = Math.sin(state.roll) * (CFG.GRAVITY / Math.max(state.speed, 45)) * 4.4;
      const rudderTurn = state.controlYaw * 0.58 * authority;
      state.yaw = M.wrapAngle(state.yaw + (bankTurn + rudderTurn) * dt);
      state.gLoad = 1.0 / Math.max(Math.cos(state.roll), 0.36) + state.controlPitch * 1.15;
    } else {
      // On-runway nosewheel steering & rollout deceleration.
      state.roll = M.lerp(state.roll, 0, dt * 8);
      state.pitch = M.lerp(state.pitch, 0.6 * CFG.DEG, dt * 6);
      state.yaw = M.wrapAngle(state.yaw + (state.controlYaw + state.controlRoll * 0.5) * 0.55 * dt);
      state.gLoad = 1.0;
    }

    // Longitudinal thrust, drag, airbrake, gear drag, and gravity exchange.
    const abBoost = effectiveThrottle > ac.afterburnerThreshold ? 1.28 : 1.0;
    const thrust = effectiveThrottle * ac.maxThrust * abBoost;
    const baseDrag = 0.00145 * state.speed * state.speed;
    const brakeDrag = state.airbrakeDeploy * (14.5 + 0.0018 * state.speed * state.speed);
    const gearDrag = state.gearDeploy * 3.8;
    const turnDrag = Math.abs(Math.sin(state.roll)) * 4.2;
    const groundRollDrag = state.onGround ? (11.5 + state.airbrakeDeploy * 18.0 + (effectiveThrottle < 0.15 ? 9.0 : 0)) : 0;
    const gravityAccel = state.onGround ? 0 : -CFG.GRAVITY * Math.sin(state.pitch) * 1.45;

    const accel = thrust - baseDrag - brakeDrag - gearDrag - turnDrag - groundRollDrag + gravityAccel;
    const minSpd = state.onGround ? 0 : ac.minSpeed;
    state.speed = M.clamp(state.speed + accel * dt, minSpd, ac.maxSpeed);

    // Stall detection & nose drop below stall speed in flight.
    state.stalling = !state.onGround && state.speed < ac.stallSpeed && state.agl > 8;
    if (state.stalling) {
      state.pitch = M.lerp(state.pitch, -14 * CFG.DEG, dt * 1.4);
    }

    // Advance aircraft position along flight vector.
    const basis = M.basisFromEuler(state.yaw, state.pitch, state.roll);
    const prevY = state.pos[1];
    state.pos[0] += basis.forward[0] * state.speed * dt;
    state.pos[1] += basis.forward[1] * state.speed * dt;
    state.pos[2] += basis.forward[2] * state.speed * dt;

    // Gentle sink when stalling.
    if (state.stalling) {
      state.pos[1] -= (ac.stallSpeed - state.speed) * 0.35 * dt;
    }

    state.vsi = (state.pos[1] - prevY) / Math.max(dt, 0.001);

    // Terrain & fjord surface height queries.
    const terrainH = TERRAIN.sampleTerrainHeight(state.pos[0], state.pos[2]);
    const rwy = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
    const groundY = rwy.onDeck ? CFG.RUNWAY.elevation + 0.25 : Math.max(terrainH, CFG.WATER_LEVEL);
    const overWater = !rwy.onDeck && terrainH <= CFG.WATER_LEVEL + 0.5;
    state.agl = Math.max(0, state.pos[1] - groundY);

    // Low-altitude sea/canyon skimming bonus!
    if (!state.onGround && overWater && state.agl < ac.skimMaxAgl && state.agl > 2.0 && state.speed > 75) {
      state.skimming = true;
      state.skimTime += dt;
      state.score += Math.round(110 * dt);
    } else {
      state.skimming = false;
    }

    // Holographic ring gate passage check.
    if (state.nextRing < CFG.RINGS.length) {
      const ring = CFG.RINGS[state.nextRing];
      const rBasis = M.basisFromEuler(ring.yaw, 0, 0);
      const dPrev = M.vec3Dot(M.vec3Sub(state.prevPos, ring.pos), rBasis.forward);
      const dCurr = M.vec3Dot(M.vec3Sub(state.pos, ring.pos), rBasis.forward);
      if (dPrev <= 0 && dCurr >= 0) {
        const t = dPrev === dCurr ? 0.5 : -dPrev / (dCurr - dPrev);
        const crossPt = [
          M.lerp(state.prevPos[0], state.pos[0], t),
          M.lerp(state.prevPos[1], state.pos[1], t),
          M.lerp(state.prevPos[2], state.pos[2], t),
        ];
        const radial = M.vec3Len(M.vec3Sub(crossPt, ring.pos));
        if (radial <= ring.radius * 1.12) {
          const isPerfect = radial <= ring.radius * 0.48;
          state.ringsCleared++;
          state.nextRing++;
          if (isPerfect) {
            state.combo++;
            state.perfectRings++;
            const pts = 600 + state.combo * 150;
            state.score += pts;
            pushBanner(state, `PERFECT RING x${state.combo}`, `${ring.label} · +${pts}`, '#ffd166', 2.0);
            state.events.push({ type: 'ring', perfect: true, combo: state.combo });
          } else {
            state.combo = 1;
            state.score += 350;
            pushBanner(state, 'RING CLEARED', `${ring.label} · +350`, '#48f0c8', 1.7);
            state.events.push({ type: 'ring', perfect: false, combo: 1 });
          }
        }
      }
    }

    // Contact, Touchdown, Rollout, and Crash Evaluation.
    const wheelClearance = state.gearDeploy > 0.75 ? ac.gearHeight : 0.95;
    if (state.pos[1] <= groundY + wheelClearance) {
      if (rwy.onDeck) {
        const sinkFpm = -state.vsi * CFG.M_TO_FT * 60;
        const hdgErrDeg = Math.abs(M.wrapAngle(state.yaw - CFG.RUNWAY.headingRad)) * CFG.RAD_TO_DEG;

        if (!state.onGround) {
          // Initial touchdown evaluation.
          if (state.gearDeploy < 0.75) {
            state.crashed = true;
            state.integrity = 0;
            state.crashReason = 'GEAR UP IMPACT ON RWY 07 — PRESS G BEFORE LANDING';
            pushBanner(state, 'CRASH · GEAR UP', state.crashReason, '#ff5c5c', 12);
            state.events.push({ type: 'crash' });
            return;
          }
          if (sinkFpm > 780 || Math.abs(state.roll) > 18 * CFG.DEG || hdgErrDeg > 28) {
            state.crashed = true;
            state.integrity = 0;
            state.crashReason = sinkFpm > 780
              ? `HARD IMPACT (${Math.round(sinkFpm)} FPM SINK) — FLARE BEFORE TOUCHDOWN`
              : 'UNSTABLE RUNWAY ALIGNMENT — WINGS LEVEL ON RWY 07';
            pushBanner(state, 'CRASH · HARD TOUCHDOWN', state.crashReason, '#ff5c5c', 12);
            state.events.push({ type: 'crash' });
            return;
          }
          // Clean touchdown!
          state.onGround = true;
          state.touchdownSinkFpm = sinkFpm;
          state.touchdownAcross = rwy.across;
          if (sinkFpm > 420) {
            state.integrity = Math.max(45, state.integrity - Math.round((sinkFpm - 400) * 0.08));
          }
          pushBanner(state, 'TOUCHDOWN RWY 07', 'HOLD B FOR AIRBRAKE · DECELERATE TO STOP', '#48f0c8', 2.6);
          state.events.push({ type: 'touchdown' });
        }

        state.pos[1] = groundY + ac.gearHeight;
        // Complete landing once rolled out below 18 m/s (35 KTS).
        if (state.onGround && state.speed < 18) {
          finalizeLanding(state, state.touchdownSinkFpm || 180, state.touchdownAcross || 0);
        }
      } else {
        // Off-runway impact (water or mountain terrain).
        state.crashed = true;
        state.integrity = 0;
        state.pos[1] = groundY + 0.9;
        state.crashReason = state.onGround
          ? 'RUNWAY OVERRUN OFF ISLAND TERRACE'
          : overWater
            ? 'FJORD WATER IMPACT — WATCH AGL RADAR'
            : 'ALPINE TERRAIN IMPACT — PULL UP OVER RIDGES';
        pushBanner(state, 'AIRFRAME LOST', `${state.crashReason} · PRESS R TO RESTART`, '#ff5c5c', 12);
        state.events.push({ type: 'crash' });
      }
    } else if (state.onGround && state.pos[1] > groundY + ac.gearHeight + 1.5) {
      state.onGround = false;
    }

    // Soft world boundary turnback nudge so pilot stays in the alpine fjord arena.
    if (state.pos[0] > CFG.WORLD.maxX - 80 || state.pos[0] < CFG.WORLD.minX + 80 ||
        state.pos[2] > CFG.WORLD.maxZ - 80 || state.pos[2] < CFG.WORLD.minZ + 80) {
      const toCenter = Math.atan2(-state.pos[0], state.pos[2]);
      const turn = M.wrapAngle(toCenter - state.yaw);
      state.yaw = M.wrapAngle(state.yaw + M.clamp(turn, -1.2, 1.2) * dt);
    }
  }

  global.SKYWARD_PHYSICS = {
    createInitialState,
    getActiveTarget,
    stepPhysics,
  };
})(window);
